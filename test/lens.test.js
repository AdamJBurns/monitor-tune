// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine, MeasureError, buildCurves, mix, solid, tooClose } from '../lib/engine.js';
import { LensCamera, SimMonitor, trueGreyError } from './sim.js';

const io = (mon, cam) => ({ capture: async (stage) => {
  const s = cam.shootStage(mon, stage);
  if (tooClose(stage, s)) throw new MeasureError('Too close');
  return s;
} });

// A monitor that is already right must stay right. The first version failed this from 40 cm.
for (const scale of [0.7, 0.95, 1.2]) {
  test(`a good monitor is left alone, seen pixel by pixel (${scale})`, async () => {
    const mon = new SimMonitor({ gamma: [2.2, 2.2, 2.2], bump: 0 });
    const engine = new Engine(io(mon, new LensCamera({ scale, seed: 3 })));
    const { levels, closure, gamma } = await engine.measureGreys({ matrix: mon.matrix });
    mon.ramp = buildCurves({ white: [1, 1, 1], levels, gamma: 2.2 });
    const after = trueGreyError(mon, 2.2);
    console.log(`scale ${scale}: pattern ${engine.pattern}, closure ${closure.toFixed(3)}, gamma ${gamma.toFixed(2)}, true error added ${after.mean.toFixed(2)}, worst ${after.worst.toFixed(2)}`);
    assert.ok(Math.abs(gamma - 2.2) < 0.06);
    assert.ok(after.worst < 1.5);
  });
}

test('a panel that smears checkerboards gets the easier pattern', async () => {
  const mon = new SimMonitor({ gamma: [2.3, 2.2, 2.15], bump: 0 });
  const engine = new Engine(io(mon, new LensCamera({ scale: 0.8, seed: 5, panelLoss: 0.12 })));
  const { levels } = await engine.measureGreys({ matrix: mon.matrix });
  assert.equal(engine.pattern, 'columns');
  mon.ramp = buildCurves({ white: [1, 1, 1], levels, gamma: 2.2 });
  const after = trueGreyError(mon, 2.2);
  console.log('panel loss: true error', after.mean.toFixed(2));
  assert.ok(after.mean < 1.2);
});

test('standing too close is refused, not turned into a wrong correction', async () => {
  const mon = new SimMonitor({ gamma: [2.2, 2.2, 2.2], bump: 0 });
  const cam = new LensCamera({ scale: 2.4, seed: 2 });
  const g = (scale) => { const s = new LensCamera({ scale, seed: 2 }).shootStage(mon, { left: mix([1, 1, 1], [0, 0, 0]), right: solid([0.73, 0.73, 0.73]) }); return `${scale}: light ${(s.L.rgb[1] / s.R.rgb[1] * 0.93).toFixed(2)} grain ${(s.L.grain - s.R.grain).toFixed(3)}`; };
  console.log([0.7, 0.95, 1.2, 1.6, 2, 2.4, 3].map(g).join('  |  '));
  await assert.rejects(new Engine(io(mon, cam)).measureGreys({ matrix: mon.matrix }), MeasureError);
});
