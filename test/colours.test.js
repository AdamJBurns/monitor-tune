// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../server.js';
import { VCP } from '../lib/osd.js';
import { PRIMARIES, rgbToXyz } from '../lib/color.js';
import { COLOURS, ColourMatcher, colourAdvice } from '../lib/colours.js';
import { SimCamera, SimMonitor, rng } from './sim.js';
import { SimDisplays, Scene, simPhone } from './sim-app.js';

test('colours: learns true colours, names what to change, and confirms the match', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mt-colour-'));
  const displays = new SimDisplays(), A = displays.mons.A;
  A.fault = { green: 0.1 }; // wrong from the factory, in sRGB mode only
  const { session, stop } = await start({ displays, settleMs: 5, pace: 0.02, dataDir: join(dir, 'data'), profileDir: join(dir, 'profiles'), localPort: 4714, lanPort: 4715, windows: false });
  t.after(stop);
  const st = session.state;
  const act = (type, extra) => fetch('http://localhost:4714/api/action', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, ...extra }) });
  const until = async (what, f, ms = 8000) => {
    const end = Date.now() + ms;
    while (!f()) { if (Date.now() > end) throw new Error(`Timed out: ${what} ${JSON.stringify({ colours: st.colours, error: st.error })}`); await new Promise((r) => setTimeout(r, 10)); }
  };
  session.on('change', () => session.ack('desk', st.stage.seq));
  const scene = new Scene(displays, session);
  t.after(simPhone(st.links, scene));
  await until('phone', () => session.phone.connected);
  await act('go', { step: 'greys' });
  await act('startGreys');
  await until('greys', () => st.step === 'colours' || st.error, 15000);
  assert.equal(st.error, null);

  // Colours: the app must notice both changes of colour space by itself, then find what is wrong.
  await until('asks for Wide Gamut', () => st.colours.phase === 'wide' || st.error);
  assert.equal(A.saturation, 50, 'neutral before learning');
  A.space = 'wide';
  await until('asks for sRGB', () => st.colours.phase === 'back' || st.error);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(st.colours.phase, 'back', 'does not move on until the colours change');
  await displays.writeMonitor('A', VCP.saturation, 64);
  A.space = 'srgb';
  await until('first advice', () => st.colours.advice || st.error);
  assert.equal(st.error, null);
  console.log('colours at saturation 64:', st.colours.items.map((i) => `${i.id} ${i.de.toFixed(1)}`).join(', '), JSON.stringify(st.colours.advice));
  assert.deepEqual([st.colours.advice.kind, st.colours.advice.down], ['saturation', true]);
  await until('saturation settles', () => st.error || (st.colours.advice.kind !== 'saturation' && st.colours.round > 2));
  console.log('saturation now', A.saturation, st.colours.items.map((i) => `${i.id} ${i.de.toFixed(1)}`).join(', '), JSON.stringify(st.colours.advice));
  assert.ok(Math.abs(A.saturation - 50) <= 3, 'one bad colour does not drag the rest with it');
  assert.deepEqual([st.colours.advice.kind, st.colours.advice.id, st.colours.advice.down], ['axis', 'green', true], 'then points at the one colour that is still off');
  await until('phone names the colour to change', () => scene.guides.at(-1).title === 'Turn Green down a step');
  assert.equal(scene.guides.at(-1).list.length, 7);
  A.axis = { green: -0.1 }; // turned down with the joystick
  await displays.writeMonitor('A', VCP.saturation, 50);
  await until('finishes by itself once colours match twice', () => st.error || st.step === 'result');
  assert.equal(st.error, null);
  assert.ok(st.colours.before > st.colours.after && st.colours.ok);
  for (const [k, [x, y]] of Object.entries(st.colours.measured)) assert.ok(Math.hypot(x - PRIMARIES.srgb[k][0], y - PRIMARIES.srgb[k][1]) < 0.012, `${k} measured as ${x.toFixed(3)}, ${y.toFixed(3)}`);
});

test('greys: moves the monitor\u2019s own Gamma first when that gets closer', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mt-gamma-'));
  const displays = new SimDisplays(), A = displays.mons.A;
  A.gamma = [1.98, 1.97, 1.99];
  const { session, stop } = await start({ displays, settleMs: 5, pace: 0.02, dataDir: join(dir, 'data'), profileDir: join(dir, 'profiles'), localPort: 4716, lanPort: 4717, windows: false });
  t.after(stop);
  session.on('change', () => session.ack('desk', session.state.stage.seq));
  t.after(simPhone(session.state.links, new Scene(displays, session)));
  while (!session.phone.connected) await new Promise((r) => setTimeout(r, 5));
  await session.go('greys');
  await session.startGreys();
  const { greys, result, error } = session.state;
  assert.equal(error, null);
  assert.deepEqual(displays.log.filter(([, c]) => c === VCP.gamma).map(([, , v]) => v), [140], 'Gamma 2.4 chosen once');
  assert.equal(greys.advice.change, false);
  assert.ok(Math.abs(greys.gamma - 2.2) < 0.06 && result.before > 1.5 && result.after < 0.6, JSON.stringify(result));
});

test('colours: a shaky phone never blames a good monitor, and real faults are still named', async () => {
  const play = async (seed, fault) => {
    const monitor = new SimMonitor({ gamma: [2.2, 2.2, 2.2], bump: 0, space: 'wide', fault }), camera = new SimCamera({ seed }), shake = rng(seed + 500);
    const capture = async (stage) => {
      const seen = camera.shoot(monitor.xyz(stage.left), monitor.xyz(stage.right));
      for (const side of [seen.L, seen.R]) side.rgb = side.rgb.map((v) => v * (1 + 0.004 * shake()));
      return seen;
    };
    const m = new ColourMatcher({ capture, native: rgbToXyz(PRIMARIES.wide), target: rgbToXyz(PRIMARIES.srgb), gamma: 2.2 });
    await m.learn();
    monitor.space = 'srgb';
    let advice;
    for (let round = 0; round < 2; round++) {
      await m.readWhite();
      const items = [];
      for (let i = 0; i < COLOURS.length; i++) items.push(await m.check(i));
      advice = colourAdvice({ items, setting: 50, step: 0.012, matched: advice?.kind === 'ok' });
    }
    return advice.kind + (advice.id ? ` ${advice.id} ${advice.down ? 'down' : 'up'}` : '');
  };
  const tally = async (fault) => { const all = []; for (let seed = 1; seed <= 20; seed++) all.push(await play(seed, fault)); return all; };
  const right = async (fault, want) => (await tally(fault)).filter((a) => a === want).length;
  assert.equal(await right({}, 'ok'), 20);
  assert.ok(await right({ green: 0.12 }, 'axis green down') >= 19);
  assert.ok(await right({ red: -0.15 }, 'axis red up') >= 19);
});
