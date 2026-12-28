// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { allBlurred, judgeFocus } from '../public/focus.js';
import { ScreenTracker, findMarks } from '../public/tracker.js';
import { ADVICE, Coach } from '../public/coach.js';
import { photograph } from './photo.js';

const grey = (v) => ({ type: 'solid', rgb: [v, v, v] });
const rog = (v) => ({ spec: { kind: 'split', left: grey(v), right: grey(v) }, w: 3180, h: 2160, ref: false, mm: [-0.243, -0.165, 0.486] });
const wide = { width: 1600, height: 900 };

/** Blurs like a lens out of focus (three box passes), or in one direction like movement. */
function blurred(gray, w, h, radius, { across = true, down = true } = {}) {
  let a = Float32Array.from(gray);
  const pass = (step, n, stride, lines) => {
    const out = new Float32Array(a.length);
    for (let l = 0; l < lines; l++) {
      const at = l * stride;
      let sum = 0;
      const get = (i) => a[at + Math.min(n - 1, Math.max(0, i)) * step];
      for (let i = -radius; i <= radius; i++) sum += get(i);
      for (let i = 0; i < n; i++) { out[at + i * step] = sum / (2 * radius + 1); sum += get(i + radius + 1) - get(i - radius); }
    }
    a = out;
  };
  for (let i = 0; i < 3; i++) { if (across) pass(1, w, w, h); if (down) pass(w, h, 1, w); }
  let seed = 5; // the sensor's own noise comes after the lens
  return Uint8Array.from(a, (v) => { seed = (seed * 16807) % 2147483647; return Math.min(255, Math.max(0, v + 6 * (seed / 2147483647 - 0.5))); });
}
function look(v, pose, size, opts) {
  const shot = photograph([rog(v)], pose, { ...size, ...opts });
  return { w: shot.width, h: shot.height, gray: Uint8Array.from({ length: shot.width * shot.height }, (_, i) => shot.data[i * 4 + 1]) };
}
function score({ gray, w, h }) {
  const marks = findMarks(gray, w, h), here = new ScreenTracker(false).update(marks);
  return { marks, here, soft: judgeFocus(gray, w, h, here ? [here] : [], marks), w, h };
}
const fine = { L: { clipped: 0, uneven: 0 }, R: { clipped: 0, uneven: 0 } };
const view = (r) => ({ look: 'split', marks: r.marks, here: r.here, there: null, width: r.w, height: r.h, areas: r.here ? fine : null, soft: r.soft });

for (const [name, pose, size] of [['close', { distance: 0.46 }, wide], ['further back', { distance: 0.9 }, wide], ['tilted and off to one side', { distance: 0.62, roll: 0.13, yaw: 0.25 }, wide], ['upright phone', { distance: 1.3 }, {}]]) {
  test(`sharp pictures pass and soft ones don't: ${name}`, () => {
    for (const v of [0.2, 0.73]) {
      const shot = look(v, pose, size), sharp = score(shot).soft;
      const m = score(shot).here[0].size / 7;
      const mild = score({ ...shot, gray: blurred(shot.gray, shot.w, shot.h, Math.max(3, Math.round(m * 0.22))) }).soft;
      const heavy = score({ ...shot, gray: blurred(shot.gray, shot.w, shot.h, Math.round(m * 1.6)) }).soft;
      console.log(name, 'level', v, 'module', m.toFixed(1), 'sharp', sharp.toFixed(2), 'soft', mild.toFixed(2), 'very soft', heavy);
      assert.ok(sharp < 0.8, 'sharp');
      assert.ok(mild > 1, 'soft');
      assert.ok(heavy > 1, 'very soft');
    }
  });
}

test('movement blur counts too', () => {
  const shot = look(0.73, { distance: 0.5 }, wide);
  assert.ok(score({ ...shot, gray: blurred(shot.gray, shot.w, shot.h, 5, { down: false }) }).soft > 1);
  assert.ok(score({ ...shot, gray: blurred(shot.gray, shot.w, shot.h, 5, { across: false }) }).soft > 1);
});

test('losing focus part-way pauses, and says when it is sharp again', () => {
  const shot = look(0.73, { distance: 0.5 }, wide);
  const sharp = view(score(shot)), soft = view(score({ ...shot, gray: blurred(shot.gray, shot.w, shot.h, 5) }));
  const c = new Coach();
  let t = 0;
  const run = (v, ms) => { for (const end = t + ms; t < end; t += 40) c.update(v, t); return c.code; };
  assert.equal(run(sharp, 1500), 'ok');
  assert.equal(run(soft, 80), 'ok', 'one bad frame is only dropped');
  assert.equal(run(sharp, 200), 'ok');
  assert.equal(c.moves, 0);
  assert.equal(run(soft, 900), 'focus');
  assert.equal(c.moves, 1, 'the reading in progress is taken again');
  assert.match(ADVICE[c.code][0], /focus/);
  assert.equal(run(sharp, 1500), 'ok');
  const gone = view(score({ ...shot, gray: blurred(shot.gray, shot.w, shot.h, 26) }));
  assert.equal(gone.here, null);
  assert.equal(run(gone, 900), 'focus', 'even when it is too soft to see the marks');
});

test('a wall or an empty scene is not mistaken for bad focus', () => {
  const w = 1600, h = 900;
  assert.equal(allBlurred(new Uint8Array(w * h).fill(40), w, h), false);
  const shot = look(0.73, { distance: 0.5, aim: [1.4, 0] }, wide);
  assert.equal(new Coach().update(view(score(shot)), 0), 'find');
});
