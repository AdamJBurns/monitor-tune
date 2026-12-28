// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../server.js';
import { SimDisplays, Scene, simPhone } from './sim-app.js';
import { trueGreyError } from './sim.js';

test('a phone that lags behind the screen still measures correctly', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mt-lag-'));
  const displays = new SimDisplays();
  const { session, stop } = await start({ displays, settleMs: 5, pace: 0.1, dataDir: join(dir, 'data'), profileDir: join(dir, 'profiles'), localPort: 4712, lanPort: 4713, windows: false });
  t.after(stop);
  session.on('change', () => session.ack('desk', session.state.stage.seq));
  t.after(simPhone(session.state.links, new Scene(displays, session, { lag: 60 })));
  while (!session.phone.connected) await new Promise((r) => setTimeout(r, 5));
  await session.go('greys');
  await session.startGreys();
  assert.equal(session.state.error, null);
  assert.ok(session.settle > 60, `waited only ${session.settle} ms`);
  const real = trueGreyError(displays.mons.A, 2.2);
  console.log('settle', Math.round(session.settle), 'ms, true error', real.mean.toFixed(2));
  assert.ok(real.mean < 1.3);
});
