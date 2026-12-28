// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Draws the photograph a phone would take of a test screen: perspective, blur, noise, clutter.
import { AREAS, MARKS, fillLight, layout, markKinds, markLevel } from '../public/stage.js';
import { mapper } from '../public/tracker.js';
import { inverse, srgbEncode } from '../lib/color.js';
import { rng } from './sim.js';

/** Colour of the screen at one pixel, as linear light. Patterns are drawn as their average. */
export function screenAt(spec, w, h, ref, x, y) {
  const { m, band, centres } = layout(w, h, ref);
  const mean = spec.kind === 'split' ? (fillLight(spec.left) + fillLight(spec.right)) / 2 : fillLight(spec.fill);
  const kinds = markKinds(ref);
  for (let i = 0; i < 4; i++) {
    const d = Math.max(Math.abs(x - centres[i][0]), Math.abs(y - centres[i][1])) / m;
    if (d >= 3.5) continue;
    const lit = MARKS[kinds[i]].filter(([size]) => d < size / 2).at(-1)[1];
    return lit ? markLevel(mean) ** 2.2 : 0;
  }
  if (y < band || y >= h - band) return 0;
  return fillLight(spec.kind === 'split' ? (x < w / 2 ? spec.left : spec.right) : spec.fill);
}

/** Camera position -> where each screen's corners land in the picture (fractions of its height). */
export function project({ yaw = 0, pitch = 0, roll = 0, distance = 1, aim = [0, 0], fov = 1.25 }, points) {
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
  return points.map(([X, Y]) => {
    let x = X - aim[0], y = Y - aim[1], z = 0;
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    [y, z] = [y * cp - z * sp, y * sp + z * cp];
    [x, y] = [x * cr - y * sr, x * sr + y * cr];
    const k = fov / (distance + z);
    return [x * k, y * k];
  });
}

/**
 * screens: [{ spec, w, h, ref, mm: [x, y, width] }] with positions in metres.
 * Returns RGBA plus the true position of every screen's read areas.
 */
export function photograph(screens, pose, { width = 900, height = 1600, seed = 1, noise = 0.012, blur = 0.8, exposure = null, room = 0.004 } = {}) {
  const n = rng(seed);
  const toPx = ([x, y]) => ({ x: width / 2 + x * height, y: height / 2 + y * height });
  const placed = screens.map((s) => {
    const [x, y, mw] = s.mm, mh = (mw * s.h) / s.w;
    const q = project(pose, [[x, y], [x + mw, y], [x + mw, y + mh], [x, y + mh]]).map(toPx);
    const at = mapper(q);
    // mapper gives fractions -> picture; invert it to ask what each picture pixel looks at.
    const e = 1e-3;
    const solve = (px, py) => {
      let u = 0.5, v = 0.5;
      for (let i = 0; i < 5; i++) {
        const [x0, y0] = at(u, v), [x1, y1] = at(u + e, v), [x2, y2] = at(u, v + e);
        const a = (x1 - x0) / e, b = (x2 - x0) / e, c = (y1 - y0) / e, d = (y2 - y0) / e, k = a * d - b * c;
        u += (d * (px - x0) - b * (py - y0)) / k;
        v += (a * (py - y0) - c * (px - x0)) / k;
      }
      return [u, v];
    };
    const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    const { centres } = layout(s.w, s.h, s.ref);
    const marks = centres.map(([cx, cy]) => { const [px, py] = at(cx / s.w, cy / s.h); return { x: px, y: py }; });
    return { ...s, solve, q, marks, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  let img = new Float32Array(width * height);
  let sum = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let v = room * (1 + 0.8 * Math.sin(x / 37) * Math.cos(y / 53)); // furniture
    for (const s of placed) {
      if (x < s.box[0] || y < s.box[1] || x > s.box[2] || y > s.box[3]) continue;
      let t = 0, hit = 0;
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const [u, w] = s.solve(x + ox, y + oy);
        if (u >= 0 && u < 1 && w >= 0 && w < 1) { t += screenAt(s.spec, s.w, s.h, s.ref, u * s.w, w * s.h); hit++; }
      }
      if (hit) v = t / 4 + 0.0005;
    }
    img[y * width + x] = v;
    sum += v;
  }
  for (let pass = 0; pass < (blur ? 2 : 0); pass++) {
    const out = new Float32Array(img.length), k = blur / 2;
    const step = pass ? width : 1;
    for (let i = 0; i < img.length; i++) out[i] = ((img[i - step] ?? img[i]) * k + img[i] + (img[i + step] ?? img[i]) * k) / (1 + 2 * k);
    img = out;
  }
  const gain = exposure ?? 0.2 / (sum / img.length);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < img.length; i++) {
    const e = srgbEncode(Math.min(1, Math.max(0, img[i] * gain))) + noise * n();
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = e * 255;
    data[i * 4 + 3] = 255;
  }
  return { data, width, height, screens: placed };
}
export { AREAS, inverse };
