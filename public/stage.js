// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Draws test patches pixel for pixel, with a mark in each corner for the phone to track.
// Used by the PC screen, the reference screen, the phone (geometry only) and the tests.

const css = (rgb) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(' ')})`;
const light = (rgb) => (0.25 * rgb[0] ** 2.2 + 0.65 * rgb[1] ** 2.2 + 0.1 * rgb[2] ** 2.2);

/** Rough brightness of a fill, 0..1. */
export const fillLight = (f) => (!f ? 0 : f.type === 'mix' ? (light(f.a) + light(f.b)) / 2 : light(f.rgb));

/**
 * Corner marks are nested squares. The top-left one has a dark centre so the phone knows which way
 * up the screen is; a reference screen swaps the two kinds so the phone can tell the screens apart.
 * Each entry is [size in modules, lit?], drawn largest first.
 */
export const MARKS = { solid: [[7, true], [5, false], [3, true]], hollow: [[7, true], [5, false], [3, true], [1, false]] };
export const markKinds = (ref) => (ref ? ['solid', 'hollow', 'hollow', 'hollow'] : ['hollow', 'solid', 'solid', 'solid']); // TL TR BR BL

/** Where the marks and the patch go on a screen of w x h real pixels. */
export function layout(w, h, ref = false) {
  const m = Math.max(4, Math.round(Math.min(w, h) * (ref ? 0.024 : 0.02)));
  const c = 5 * m;
  return { m, band: 10 * m, centres: [[c, c], [w - c, c], [w - c, h - c], [c, h - c]] };
}

// Read areas as fractions of the rectangle between the mark centres: [left, top, right, bottom].
// They sit in the upper half because the monitor's own menu opens at the bottom right.
export const AREAS = { left: [0.09, 0.16, 0.41, 0.56], right: [0.59, 0.16, 0.91, 0.56], full: [0.2, 0.16, 0.8, 0.56] };

/** Marks stay about twice as bright as the patch, so the camera's exposure suits both. */
export const markLevel = (mean) => Math.min(1, Math.max(0.06, mean * 2)) ** (1 / 2.2);

export function drawMarks(ctx, w, h, { ref = false, level = 1, paint = (v) => css([v, v, v]) } = {}) {
  const { m, centres } = layout(w, h, ref);
  markKinds(ref).forEach((kind, i) => {
    const [x, y] = centres[i];
    for (const [size, lit] of MARKS[kind]) {
      ctx.fillStyle = paint(lit ? level : 0);
      ctx.fillRect(x - (size * m) / 2, y - (size * m) / 2, size * m, size * m);
    }
  });
}

/** Two colours on alternate pixels: too fine for the camera to resolve, so it sees their average. */
function tile({ a, b, pattern }) {
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  const ctx = c.getContext('2d');
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    ctx.fillStyle = css((pattern === 'columns' ? x : x ^ y) ? b : a);
    ctx.fillRect(x, y, 1, 1);
  }
  return c;
}

function paint(ctx, fill, x, y, w, h) {
  ctx.fillStyle = fill.type === 'mix' ? ctx.createPattern(tile(fill), 'repeat') : css(fill.rgb);
  ctx.fillRect(x, y, w, h);
}

export class Stage {
  constructor(canvas, { ref = false } = {}) {
    this.canvas = canvas;
    this.ref = ref;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.spec = null;
    new ResizeObserver(([entry]) => {
      // Real device pixels, so one step of the pattern is exactly one monitor pixel at any Windows scale.
      const box = entry.devicePixelContentBoxSize?.[0];
      const width = box ? box.inlineSize : Math.round(entry.contentRect.width * devicePixelRatio);
      const height = box ? box.blockSize : Math.round(entry.contentRect.height * devicePixelRatio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        this.draw();
      }
    }).observe(canvas, box());
  }
  show(spec, done) {
    this.spec = spec;
    this.draw();
    if (done) requestAnimationFrame(() => requestAnimationFrame(done));
  }
  draw() {
    const { ctx, canvas, spec, ref } = this;
    if (!spec || !canvas.width) return;
    const { width: w, height: h } = canvas;
    const { band } = layout(w, h, ref);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    let mean;
    if (spec.kind === 'split') {
      const mid = Math.round(w / 2);
      paint(ctx, spec.left, 0, band, mid, h - 2 * band);
      paint(ctx, spec.right, mid, band, w - mid, h - 2 * band);
      mean = (fillLight(spec.left) + fillLight(spec.right)) / 2;
    } else {
      paint(ctx, spec.fill, 0, band, w, h - 2 * band);
      mean = fillLight(spec.fill);
    }
    drawMarks(ctx, w, h, { ref, level: markLevel(mean) });
  }
}

function box() {
  try {
    if (ResizeObserverEntry.prototype.hasOwnProperty('devicePixelContentBoxSize')) return { box: 'device-pixel-content-box' };
  } catch { /* older Safari */ }
  return {};
}

export async function keepAwake() {
  const ask = () => navigator.wakeLock?.request('screen').catch(() => {});
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && ask());
  await ask();
}
