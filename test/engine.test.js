// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, buildCurves, LEVELS } from '../lib/engine.js';
import { SimMonitor, SimCamera, simIO, trueGreyError } from './sim.js';

const cases = {
  'uneven channels': { gamma: [2.35, 2.2, 2.1] },
  'too dark': { gamma: [2.5, 2.52, 2.48] },
  'too light': { gamma: [2.0, 1.95, 2.05] },
  'already good': { gamma: [2.2, 2.2, 2.2], bump: 0 },
};

for (const [name, opts] of Object.entries(cases)) {
  for (const seed of [1, 2, 3]) {
    test(`grey correction: ${name}, camera ${seed}`, async () => {
      const mon = new SimMonitor(opts);
      const cam = new SimCamera({ seed });
      const io = simIO(mon, cam);
      const engine = new Engine(io);
      const before = trueGreyError(mon, 2.2);
      const { levels, gamma } = await engine.measureGreys({ matrix: mon.matrix });
      assert.equal(levels.length, LEVELS.length);
      mon.ramp = buildCurves({ white: [1, 1, 1], levels, gamma: 2.2 });
      const after = trueGreyError(mon, 2.2);
      const verify = await engine.verifyGreys({ matrix: mon.matrix });
      console.log(`${name}/${seed}: dE mean ${before.mean.toFixed(2)} -> ${after.mean.toFixed(2)}, worst ${after.worst.toFixed(2)}, gamma ${gamma.toFixed(2)}, shots ${io.shots}, app says ${(verify.reduce((s, v) => s + v.de, 0) / verify.length).toFixed(2)}`);
      assert.ok(after.mean < 1.2, `mean dE ${after.mean}`);
      assert.ok(after.worst < 2.2, `worst dE ${after.worst}`);
      if (before.mean > 2) assert.ok(after.mean < before.mean / 2);
      mon.ramp.forEach((c) => c.forEach((v, i) => i && assert.ok(v >= c[i - 1])));
    });
  }
}

test('white match finds the trim that makes both screens equal', async () => {
  const mon = new SimMonitor({ native: [1.0, 0.94, 0.86] });
  const ref = new SimMonitor({ gamma: [2.2, 2.2, 2.2], bump: 0 });
  const engine = new Engine(simIO(mon, new SimCamera({ seed: 5 }), ref));
  await engine.learnWhite([1, 1, 1]);
  const need = await engine.readWhite([1, 1, 1]);
  assert.ok(need[2] > need[1] && need[1] > need[0], `blue needs the most light: ${need}`);
  const { code } = await engine.trimWhite();
  const lin = mon.linear(code);
  const top = Math.max(...lin);
  lin.forEach((v) => assert.ok(Math.abs(v / top - 1) < 0.03, `channel left at ${(v / top).toFixed(3)}`));
});
