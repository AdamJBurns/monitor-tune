// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { AREAS } from '../public/stage.js';
import { ScreenTracker, areaIn, findMarks, mapper, pickScreen } from '../public/tracker.js';
import { photograph } from './photo.js';

const grey = (v) => ({ type: 'solid', rgb: [v, v, v] });
const split = (a, b = a) => ({ kind: 'split', left: grey(a), right: grey(b) });
const W = 3180, H = 2160; // the patch beside the panel, in monitor pixels
const rog = (spec, mm = [-0.243, -0.165, 0.486]) => ({ spec, w: W, h: H, ref: false, mm });
const toGray = ({ data }) => { const g = new Uint8Array(data.length / 4); for (let i = 0; i < g.length; i++) g[i] = data[i * 4 + 1]; return g; };
const look = (shot) => findMarks(toGray(shot), shot.width, shot.height);
const deg = Math.PI / 180;

/** Worst distance between where a corner was found and where it really is, in picture pixels. */
function miss(shot, k = 0, ref = false) {
  const got = pickScreen(look(shot), ref);
  if (!got) return Infinity;
  return Math.max(...got.map((c, i) => Math.hypot(c.x - shot.screens[k].marks[i].x, c.y - shot.screens[k].marks[i].y)));
}

const poses = {
  'phone sideways, straight on': [{ distance: 0.62 }, { width: 1600, height: 900 }],
  'phone upright, straight on': [{ distance: 1.15 }, {}],
  'phone upright, tilted 8°': [{ distance: 1.25, roll: 8 * deg }, {}],
  'held off to one side': [{ distance: 0.8, yaw: 25 * deg, pitch: -8 * deg }, { width: 1600, height: 900 }],
  'looking up from the desk': [{ distance: 0.85, pitch: 24 * deg, aim: [0.05, 0.02] }, { width: 1600, height: 900 }],
  'rotation lock on, picture sideways': [{ distance: 0.75, roll: 90 * deg }, {}],
  'upside down': [{ distance: 0.75, roll: 180 * deg }, { width: 1600, height: 900 }],
  'far away': [{ distance: 1.5 }, { width: 1600, height: 900 }],
};
for (const [name, [pose, size]] of Object.entries(poses)) {
  test(`squares land on the patch: ${name}`, () => {
    for (const [seed, spec] of [[1, split(0.73)], [2, split(1, 0.53)], [3, split(0.2)]]) {
      const shot = photograph([rog(spec)], pose, { ...size, seed });
      const off = miss(shot);
      assert.ok(off < 2.5, `corners off by ${off.toFixed(1)} px with patch ${JSON.stringify(spec.left.rgb[0])}`);
      // Every pixel read must lie on its own half, clear of the edges.
      const corners = pickScreen(look(shot));
      const truth = mapper(shot.screens[0].marks);
      for (const side of ['left', 'right']) {
        const { box: [x, y, w, h] } = areaIn(corners, AREAS[side]);
        assert.ok(w > 24 && h > 24, 'area big enough to average');
        const [mx, my] = truth((AREAS[side][0] + AREAS[side][2]) / 2, (AREAS[side][1] + AREAS[side][3]) / 2);
        assert.ok(Math.hypot(x + w / 2 - mx, y + h / 2 - my) < 6 + w * 0.12, 'centred on its half');
        for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
          const [ax, ay] = shot.screens[0].solve(px, py);
          assert.ok(side === 'left' ? ax < 0.48 : ax > 0.52, 'on the correct half');
          assert.ok(ay > 0.17 && ay < 0.83 && ax > 0.01 && ax < 0.99, 'inside the patch');
        }
      }
    }
  });
}

test('two ROGs side by side are told apart', () => {
  const shot = photograph([rog(split(1), [-0.53, -0.165, 0.486]), { spec: { kind: 'full', fill: grey(1) }, w: 3840, h: 2160, ref: true, mm: [0.06, -0.165, 0.59] }], { distance: 1.35 }, { width: 1600, height: 900 });
  assert.ok(miss(shot, 0, false) < 2.5);
  assert.ok(miss(shot, 1, true) < 2.5);
});

test('squares follow a moving phone, and wait when the screen leaves the picture', () => {
  const t = new ScreenTracker();
  for (const [i, aim] of [[0, 0], [0.03, 0.01], [0.06, -0.02], [0.02, 0.04]].entries()) {
    const shot = photograph([rog(split(0.6))], { distance: 0.72, aim }, { width: 1600, height: 900, seed: i });
    const got = t.update(look(shot));
    assert.ok(got && Math.hypot(got[0].x - shot.screens[0].marks[0].x, got[0].y - shot.screens[0].marks[0].y) < 2.5, `frame ${i}`);
  }
  assert.equal(t.update(look(photograph([rog(split(0.6))], { distance: 0.72, aim: [0.9, 0] }, { width: 1600, height: 900 }))), null);
});

test('the monitor’s own menu can cover two marks without losing the squares', () => {
  const t = new ScreenTracker();
  const shot = photograph([rog(split(0.6))], { distance: 0.72 }, { width: 1600, height: 900 });
  const marks = look(shot);
  const before = t.update(marks);
  assert.ok(before);
  assert.equal(t.update(marks.filter((m) => m.x < 800)), before, 'still, two marks covered: keep');
  assert.equal(t.update(marks.filter((m) => m.x < 800).map((m) => ({ ...m, x: m.x + 30 }))), null, 'moved: let go');
});

test('nothing is found when no marks are in view', () => {
  const shot = photograph([], {}, { width: 1600, height: 900, exposure: 40, noise: 0.05 });
  assert.equal(pickScreen(look(shot)), null);
});
