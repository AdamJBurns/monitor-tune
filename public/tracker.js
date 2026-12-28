// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Finds the corner marks in every camera frame, so the areas being read stay glued to the screen
// however the phone is held. Runs on the phone; the tests feed it drawn photographs.

import { markKinds } from './stage.js';

const RATIOS = { solid: [1, 1, 3, 1, 1], hollow: [1, 1, 1, 1, 1, 1, 1] };

/** Light or dark compared with the surroundings, so uneven lighting doesn't matter. */
function threshold(gray, w, h) {
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.max(8, Math.round(Math.min(w, h) / 26));
  const bin = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const mean = (sums[y1 * (w + 1) + x1] - sums[y0 * (w + 1) + x1] - sums[y1 * (w + 1) + x0] + sums[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      bin[y * w + x] = gray[y * w + x] > mean + 8 ? 1 : 0;
    }
  }
  return bin;
}

/**
 * Do these run lengths, light first, match a mark? Glare and blur fatten every light run and thin
 * every dark one by the same amount, so that growth is worked out and allowed for.
 */
function fits(runs, ratios) {
  let lit = 0, dark = 0;
  for (let i = 0; i < runs.length; i++) i % 2 ? (dark += runs[i]) : (lit += runs[i]);
  const grow = ratios.length === 5 ? (2 * lit - 5 * dark) / 16 : (3 * lit - 4 * dark) / 24;
  const unit = ratios.length === 5 ? (lit - 3 * grow) / 5 : (lit - 4 * grow) / 4;
  if (!(unit >= 1.8) || Math.abs(grow) > unit * 0.62) return false;
  return runs.every((r, i) => Math.abs(r - ratios[i] * unit - (i % 2 ? -grow : grow)) <= unit * 0.4 + 0.6);
}

/** Run lengths through (x, y) along one axis, if they look like a mark's middle. */
function cross(bin, w, h, x, y, dx, dy, kind) {
  const ratios = RATIOS[kind], arms = (ratios.length - 1) / 2;
  const at = (k) => {
    const px = x + dx * k, py = y + dy * k;
    return px < 0 || py < 0 || px >= w || py >= h ? -1 : bin[py * w + px];
  };
  const centre = kind === 'solid' ? 1 : 0;
  if (at(0) !== centre) return null;
  const arm = (sign) => {
    const runs = [];
    let k = sign, want = centre, n = 0;
    while (runs.length <= arms) {
      const v = at(k);
      if (v === want) { n++; k += sign; continue; }
      runs.push(n);
      if (v === -1) break;
      n = 0;
      want = 1 - want;
    }
    return runs.length > arms ? { runs, end: k } : null;
  };
  const a = arm(-1), b = arm(1);
  if (!a || !b) return null;
  const runs = [...a.runs.slice(1).reverse(), a.runs[0] + 1 + b.runs[0], ...b.runs.slice(1)];
  if (!fits(runs, ratios)) return null;
  const mid = (b.runs[0] - a.runs[0]) / 2;
  return { size: runs.reduce((s, v) => s + v, 0), at: (dx ? x : y) + mid + 0.5 };
}

/** Light squares must clearly outshine the dark ring between them; camera noise doesn't. */
function stands(gray, w, h, x, y, size) {
  const m = size / 7;
  const ring = (d) => {
    let sum = 0, n = 0;
    for (const [ox, oy] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d * 0.5], [-d, -d * 0.5], [d * 0.5, -d], [-d * 0.5, d]]) {
      const px = Math.round(x + ox * m - 0.5), py = Math.round(y + oy * m - 0.5);
      if (px >= 0 && py >= 0 && px < w && py < h) { sum += gray[py * w + px]; n++; }
    }
    return n ? sum / n : 0;
  };
  const dark = ring(2);
  return Math.min(ring(1), ring(3)) - dark > 24;
}

/** @returns {{x: number, y: number, size: number, kind: 'solid'|'hollow'}[]} */
export function findMarks(gray, w, h) {
  const bin = threshold(gray, w, h);
  const found = [];
  const runs = new Int32Array(w + 1), starts = new Int32Array(w + 1);
  for (let y = 0; y < h; y += 2) {
    let n = 0;
    for (let x = 0; x < w; ) {
      const v = bin[y * w + x], from = x;
      while (x < w && bin[y * w + x] === v) x++;
      starts[n] = from;
      runs[n++] = x - from;
    }
    const first = bin[y * w];
    for (const kind of ['hollow', 'solid']) {
      const len = RATIOS[kind].length;
      for (let i = first ? 0 : 1; i + len <= n; i += 2) {
        if (!fits(Array.from(runs.subarray(i, i + len)), RATIOS[kind])) continue;
        const c = i + (len - 1) / 2;
        const cx = Math.floor(starts[c] + runs[c] / 2);
        const v = cross(bin, w, h, cx, y, 0, 1, kind);
        if (!v) continue;
        const u = cross(bin, w, h, cx, Math.min(h - 1, Math.floor(v.at)), 1, 0, kind);
        if (!u || u.size > v.size * 2 || v.size > u.size * 2) continue;
        const size = (u.size + v.size) / 2;
        const near = found.find((f) => f.kind === kind && Math.hypot(f.x / f.n - u.at, f.y / f.n - v.at) < size * 0.4);
        if (near) { near.x += u.at; near.y += v.at; near.size += size; near.n++; } else found.push({ x: u.at, y: v.at, size, n: 1, kind });
      }
    }
  }
  return found.map((f) => ({ x: f.x / f.n, y: f.y / f.n, size: f.size / f.n, kind: f.kind })).filter((f) => stands(gray, w, h, f.x, f.y, f.size));
}

/** Picks the four marks that make one screen. Corners come back TL, TR, BR, BL as the screen sees them. */
export function pickScreen(marks, ref = false) {
  const [odd, other] = markKinds(ref);
  const rest = marks.filter((m) => m.kind === other).sort((a, b) => b.size - a.size).slice(0, 9);
  let best = null;
  for (const tl of marks.filter((m) => m.kind === odd)) {
    for (let i = 0; i < rest.length; i++) for (let j = 0; j < rest.length; j++) for (let k = 0; k < rest.length; k++) {
      if (i === j || j === k || i === k) continue;
      const tr = rest[i], br = rest[j], bl = rest[k];
      const ax = tr.x - tl.x, ay = tr.y - tl.y, bx = bl.x - tl.x, by = bl.y - tl.y;
      const area = ax * by - ay * bx;
      if (area <= 0) continue; // mirror image
      const sizes = [tl.size, tr.size, br.size, bl.size];
      const small = Math.min(...sizes), big = Math.max(...sizes);
      const sideA = Math.hypot(ax, ay), sideB = Math.hypot(bx, by);
      if (big > small * 2.2 || Math.min(sideA, sideB) < big * 2) continue;
      if (area < sideA * sideB * 0.6) continue; // too skewed to be a screen
      const skew = Math.hypot(tl.x + br.x - tr.x - bl.x, tl.y + br.y - tr.y - bl.y) / Math.hypot(sideA, sideB);
      if (skew > 0.28) continue;
      const score = skew + (big / small - 1) * 0.3;
      if (!best || score < best.score) best = { score, corners: [tl, tr, br, bl] };
    }
  }
  return best && best.corners;
}

/** Maps fractions of the screen (between mark centres) to camera pixels, perspective included. */
export function mapper([a, b, c, d]) {
  const dx1 = b.x - c.x, dx2 = d.x - c.x, sx = a.x - b.x + c.x - d.x;
  const dy1 = b.y - c.y, dy2 = d.y - c.y, sy = a.y - b.y + c.y - d.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  const m = [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y];
  return (u, v) => { const k = g * u + h * v + 1; return [(m[0] * u + m[1] * v + m[2]) / k, (m[3] * u + m[4] * v + m[5]) / k]; };
}

/** One read area: its outline in the picture, and the upright box inside it to average. */
export function areaIn(corners, [u0, v0, u1, v1]) {
  const at = mapper(corners);
  const outline = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  const xs = outline.map((p) => p[0]).sort((p, q) => p - q), ys = outline.map((p) => p[1]).sort((p, q) => p - q);
  const x = xs[1], y = ys[1], w = xs[2] - xs[1], h = ys[2] - ys[1];
  return { outline, box: w > 0 && h > 0 ? [x, y, w, h] : null };
}

/** Follows one screen between frames. */
export class ScreenTracker {
  constructor(ref = false) { this.ref = ref; this.corners = null; }
  /** Keeps the last position while something covers some marks, as long as the visible ones haven't moved. */
  update(marks) {
    const seen = pickScreen(marks, this.ref);
    if (seen) return (this.corners = seen);
    if (!this.corners) return null;
    const kinds = markKinds(this.ref);
    const same = this.corners.filter((c, i) => marks.some((m) => m.kind === kinds[i] && Math.hypot(m.x - c.x, m.y - c.y) < c.size * 0.25));
    if (same.length < 2) this.corners = null;
    return this.corners;
  }
}
