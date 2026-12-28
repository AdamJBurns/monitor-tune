// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../server.js';
import { readCurves } from '../lib/icc.js';
import { SimDisplays, Scene, simPhone } from './sim-app.js';
import { trueGreyError } from './sim.js';
import { VCP } from '../lib/osd.js';

const post = (path, body, headers = {}) => fetch(`http://localhost:4710${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const act = (type, extra) => post('/api/action', { type, ...extra });
let peek = () => '';
const until = async (what, f, ms = 8000) => {
  const end = Date.now() + ms;
  while (!f()) { if (Date.now() > end) throw new Error(`Timed out: ${what} ${peek()}`); await new Promise((r) => setTimeout(r, 10)); }
};

test('whole calibration through the real server', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mt-app-'));
  const displays = new SimDisplays();
  const before = [...displays.ramps.A];
  const menu = (id) => displays.readMonitor(id, Object.values(VCP));
  const menuBefore = await menu('A'), twinBefore = await menu('B');
  const { session, stop } = await start({ displays, settleMs: 5, pace: 0.02, dataDir: join(dir, 'data'), profileDir: join(dir, 'profiles'), localPort: 4710, lanPort: 4711, windows: false });
  t.after(stop);
  const st = session.state;
  peek = () => JSON.stringify({ step: st.step, white: st.white, colours: { ...st.colours, items: undefined }, error: st.error, busy: st.busy, menu: st.monitor, turns: session.autoTurns, pose: session.phone.pose });

  assert.equal(st.target, 'A', 'starts on the main monitor');
  assert.match(st.existing, /Old\.icc.*darkens mid-greys/);
  assert.equal((await post('/api/action', { type: 'refresh' }, { origin: 'https://evil.example' })).status, 403);
  const lan = (path) => new Promise((r) => request({ host: '127.0.0.1', port: 4711, path, rejectUnauthorized: false }, (res) => { res.resume(); r(res.statusCode); }).end());
  assert.equal(await lan('/phone'), 404, 'phone page needs the token');
  assert.equal(await lan(new URL(st.links.phone).pathname), 200);
  assert.equal(await lan(new URL(st.links.phone).pathname.replace('phone', 'desk.html')), 404, 'PC screen is not on the network');

  // A PC window and a reference screen that paint instantly.
  session.on('change', () => { const { seq } = st.stage; session.ack('desk', seq); session.ack('ref', seq); });
  const scene = new Scene(displays, session);
  const stopPhone = simPhone(st.links, scene);
  t.after(stopPhone);
  await until('phone', () => session.phone.connected);

  await act('go', { step: 'ready' });
  assert.equal(st.checks.find((c) => c.id === 'saturation').ok, false);
  await until('the phone says what to do on the PC', () => scene.guides.some((g) => /Check the monitor/.test(g.text)));
  await act('begin');
  assert.equal(st.step, 'white');
  assert.equal(displays.mons.A.saturation, 50, 'continuing sets what the monitor lets the PC set');

  await act('reference', { kind: 'twin' });
  await act('auto', { on: false });
  const writes = displays.log.length;
  await act('startWhite');
  await until('live reading', () => st.white.live || st.error);
  assert.equal(st.error, null);
  assert.equal(st.white.live.userMode, false);
  await until('manual advice on the phone', () => /^Set Brightness to \d+$/.test(scene.guides.at(-1).title));
  assert.equal(scene.guides.at(-1).meters.length, 4);
  assert.equal(displays.log.length, writes, 'with automatic changes off, the menu is left alone');
  await act('auto', { on: true });
  await until('adjusting shows on the phone', () => scene.guides.some((g) => /^Adjusting Brightness to/.test(g.title)));
  await until('white matched and locked by itself', () => st.white.phase === 'locked' || st.error);
  assert.ok(scene.guides.some((g) => /^Brightness 30 → \d+$/.test(g.did ?? '')), 'the phone lists what was changed');
  assert.ok(scene.guides.some((g) => /^Color Temp\. 6500K → User Mode$/.test(g.did ?? '')));
  console.log('menu now: gains', displays.mons.A.gain, 'brightness', displays.mons.A.brightness, 'writes', displays.log.length);
  assert.equal(st.error, null);
  const A = displays.mons.A, B = displays.mons.B;
  const a = A.linear(st.white.code), b = B.linear([1, 1, 1]);
  const ratio = a.map((v, i) => v / b[i]);
  console.log('white code', st.white.code, 'channel ratios', ratio.map((v) => (v / Math.max(...ratio)).toFixed(3)));
  assert.ok(Math.max(...ratio) / Math.min(...ratio) < 1.03);

  await act('finishWhite');
  await act('startGreys');
  await until('greys under way', () => st.busy?.done > 2);
  scene.knock(); // bumped twice part-way through
  await until('further on', () => st.busy?.done > 4);
  scene.soften();
  await until('greys', () => st.step === 'colours' || st.error, 30000);
  assert.equal(st.error, null);
  console.log('app reports', st.result.before.toFixed(2), '->', st.result.after.toFixed(2), 'gamma', st.greys.gamma.toFixed(2), 'advice', st.greys.advice.best);
  const real = trueGreyError(A, 2.2);
  console.log('true error after', real.mean.toFixed(2), 'worst', real.worst.toFixed(2));
  assert.ok(real.mean < 1.3);

  assert.ok(scene.guides.some((g) => g.title === 'Measuring greys' && g.bar.done > 0), 'progress reaches the phone');
  await until('carries on to colours by itself', () => st.colours.phase === 'wide' || st.error);
  await until('phone says what to do with the joystick', () => /Wide Gamut/.test(scene.guides.at(-1).title) && scene.guides.at(-1).path);
  await act('go', { step: 'result' });

  await act('compare', { which: 'before' });
  assert.deepEqual(displays.ramps.A, before, 'before shows exactly what was loaded');
  await act('keep');
  assert.ok(st.result.kept);
  assert.equal(st.result.note, null);
  const [file] = readdirSync(join(dir, 'profiles'));
  assert.ok(existsSync(st.result.file));
  assert.equal(displays.profiles.A, file);
  assert.equal(readCurves(readFileSync(st.result.file))[0].length, 256);

  // Starting another run and quitting half-way must return to the kept correction.
  const kept = [...displays.ramps.A];
  await act('go', { step: 'greys' });
  await act('startGreys');
  await until('second run under way', () => st.busy?.done > 0);
  assert.notDeepEqual(displays.ramps.A, kept);
  await act('cancel');
  await until('restored', () => JSON.stringify(displays.ramps.A) === JSON.stringify(kept), 3000);

  assert.notDeepEqual(await menu('A'), menuBefore);
  await act('putBack');
  assert.deepEqual(await menu('A'), menuBefore, 'the monitor menu is back too');
  assert.deepEqual(await menu('B'), twinBefore, 'the other monitor was never changed');
  const last = displays.log.filter(([id, code]) => id === 'A' && [VCP.red, VCP.green, VCP.blue, VCP.colorTemp].includes(code)).at(-1);
  assert.equal(last[1], VCP.colorTemp, 'gains are put back while User Mode is still on');
  assert.equal(st.error, null);
  assert.deepEqual(displays.ramps.A, before);
  assert.equal(displays.profiles.A, 'Old.icc');
});
