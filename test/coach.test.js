// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { ADVICE, Coach } from '../public/coach.js';
import { ScreenTracker, findMarks } from '../public/tracker.js';
import { photograph } from './photo.js';

const grey = { type: 'solid', rgb: [0.73, 0.73, 0.73] };
const rog = { spec: { kind: 'split', left: grey, right: grey }, w: 3180, h: 2160, ref: false, mm: [-0.243, -0.165, 0.486] };
const twin = { spec: { kind: 'full', fill: grey }, w: 3840, h: 2160, ref: true, mm: [0.29, -0.165, 0.59] };
const wide = { width: 1600, height: 900 }, tall = {};
const deg = Math.PI / 180;
const fine = { L: { clipped: 0, uneven: 0.05 }, R: { clipped: 0, uneven: 0.05 } };

function view(pose, size, { look = 'split', screens = [rog], areas = fine } = {}) {
  const shot = photograph(screens, pose, size);
  const gray = new Uint8Array(shot.width * shot.height).map((_, i) => shot.data[i * 4 + 1]);
  const marks = findMarks(gray, shot.width, shot.height);
  const here = new ScreenTracker(false).update(marks), there = look === 'side' ? new ScreenTracker(true).update(marks) : null;
  return { look, marks, here, there, width: shot.width, height: shot.height, areas: here ? areas : null };
}
/** What the coach says after the phone has been held like this for two seconds. */
function says(v, coach = new Coach(), from = 0) {
  let code;
  for (let t = 0; t <= 2000; t += 50) code = coach.update(v, from + t);
  return code;
}

const cases = [
  ['good, sideways', { distance: 0.5 }, wide, 'ok'],
  ['good, upright', { distance: 1.3 }, tall, 'ok'],
  ['good, rotation lock on', { distance: 0.78, roll: 90 * deg }, tall, 'ok'],
  ['pointing at the wall', { distance: 0.68, aim: [1.4, 0] }, wide, 'find'],
  ['far too close', { distance: 0.33 }, wide, 'find'],
  ['marks touching the edge of the picture', { distance: 0.4 }, wide, 'back'],
  ['too far', { distance: 1.2 }, wide, 'closer'],
  ['aimed too far left', { distance: 0.55, aim: [-0.36, 0] }, wide, 'right'],
  ['aimed too far right', { distance: 0.55, aim: [0.36, 0] }, wide, 'left'],
  ['aimed too high', { distance: 0.55, aim: [0, -0.2] }, wide, 'down'],
  ['aimed too low', { distance: 0.55, aim: [0, 0.2] }, wide, 'up'],
  ['leaning anticlockwise', { distance: 0.6, roll: 14 * deg }, wide, 'clockwise'],
  ['leaning clockwise', { distance: 0.6, roll: -14 * deg }, wide, 'anticlockwise'],
];
for (const [name, pose, size, want] of cases) test(`advice: ${name} -> ${ADVICE[want][0]}`, () => assert.equal(says(view(pose, size)), want));

test('advice: names the side the missing marks are on, however far off it is', () => {
  // A plain drawing of the marks, so many positions can be checked quickly.
  const [W, H] = [1280, 720];
  const seen = (scale, x, y, turn = 0) => {
    const m = scale, c = Math.cos(turn), s = Math.sin(turn);
    return [[-32, -20], [32, -20], [32, 20], [-32, 20]].map(([a, b], i) => ({ x: W / 2 + x + m * (c * a - s * b), y: H / 2 + y + m * (s * a + c * b), size: 7 * m, kind: i ? 'solid' : 'hollow' }))
      .filter((k) => k.x > 3.5 * m && k.y > 3.5 * m && k.x < W - 3.5 * m && k.y < H - 3.5 * m);
  };
  const ask = (marks) => says({ look: 'split', marks, here: null, there: null, width: W, height: H, areas: null });
  let checked = 0;
  for (const m of [8, 10, 12]) for (const turn of [-0.08, 0, 0.08]) for (let off = 40; off <= 900; off += 20) {
    for (const [want, x, y] of [['right', off, 0], ['left', -off, 0], ['down', 0, off], ['up', 0, -off]]) {
      const marks = seen(m, x, y, turn);
      if (marks.length === 4 || !marks.length) continue;
      checked++;
      assert.equal(ask(marks), want, `size ${m}, turned ${turn}, moved ${x},${y}, ${marks.length} marks`);
    }
  }
  assert.ok(checked > 200);
  assert.equal(ask(seen(10, 0, 0).slice(1)), 'covered');
  assert.equal(ask(seen(10, 0, 0).slice(0, 3)), 'covered');
});

test('advice: looking from the side names the correct direction', () => {
  // Whichever side looks longer is the nearer one, so move away from it.
  for (const [pose, axis] of [[{ yaw: 30 * deg }, ['goLeft', 'goRight']], [{ yaw: -30 * deg }, ['goLeft', 'goRight']], [{ pitch: 28 * deg }, ['goUp', 'goDown']], [{ pitch: -28 * deg }, ['goUp', 'goDown']]]) {
    const shot = photograph([rog], { distance: 0.58, ...pose }, wide);
    const [tl, tr, br, bl] = shot.screens[0].marks, d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const nearFirst = pose.yaw ? d(tl, bl) > d(tr, br) : d(tl, tr) > d(bl, br);
    assert.equal(says(view({ distance: 0.58, ...pose }, wide)), axis[nearFirst ? 1 : 0]);
  }
});

test('advice: brightness, reflections and a second screen', () => {
  const v = view({ distance: 0.5 }, wide);
  assert.equal(says({ ...v, areas: { L: { clipped: 0.2, uneven: 0 }, R: fine.R } }), 'bright');
  assert.equal(says({ ...v, areas: { L: fine.L, R: { clipped: 0, uneven: 0.9 } } }), 'blocked');
  assert.equal(says(view({ distance: 1.35 }, wide, { look: 'side' })), 'other');
  assert.equal(says(view({ distance: 1.35, aim: [0.3, 0] }, wide, { look: 'side', screens: [rog, twin] })), 'ok');
});

test('it waits for stillness, forgives a wobble and notices a knock', () => {
  const v = view({ distance: 0.5 }, wide);
  const at = (dx) => ({ ...v, here: v.here.map((c) => ({ ...c, x: c.x + dx })) });
  const c = new Coach();
  let t = 0;
  for (; t < 1500; t += 50) c.update(at((t / 50) % 2 ? 14 : 0), t); // hand-held
  assert.equal(c.code, 'settling');
  assert.equal(says(v, c, t), 'ok');
  t += 2050;
  c.update(at(5), t); // wobble
  assert.equal(c.code, 'ok');
  assert.equal(c.moves, 0);
  c.update(at(60), t + 50);
  assert.equal(c.code, 'settling');
  assert.equal(c.moves, 1);
  assert.equal(says(at(60), c, t + 100), 'ok', 'happy again once it is still');
});
