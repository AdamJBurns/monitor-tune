// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// The measuring engine.
//
// A phone camera is not a colorimeter: it re-exposes, re-balances white and bends tones
// whenever it likes. So nothing here trusts an absolute camera value. Every reading is a
// comparison of two areas in the SAME frame, and we steer one until the camera can no longer
// tell them apart. At that point the camera's own quirks cancel out.
//
// Tone: alternate pixels of two known greys emit exactly their average, whatever the monitor's
// gamma is. White and black give 50% light; the solid grey that matches it is therefore the code
// that really produces 50%, with white's exact tint. That grey and black give 25%, and so on down.
// Halving keeps the pattern as fine as the panel allows and never brighter than twice its average.
// Sparse white dots would be simpler, but a phone resolves them and clips them, so they read dark.

import { deltaE, det, inverse, mulMV } from './color.js';

/** Nominal exponent used only to size steps; errors in it are absorbed by iterating. */
const STEP_GAMMA = 2.2;
export const LEVELS = [0.75, 0.5, 0.25, 0.125, 0.0625, 0.03125];
const TOLERANCE = 0.012; // ~1% of light
const MAX_ROUNDS = 6;
/** How far the pattern may disagree with itself (log light) before the readings can't be trusted. */
const CLOSURE_LIMIT = 0.03;

const quant = (code) => code.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255);
const toX = (code) => code.map((v) => STEP_GAMMA * Math.log(Math.max(v, 1 / 510)));
const fromX = (x) => x.map((v) => Math.exp(v / STEP_GAMMA));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sub = (a, b) => a.map((v, i) => v - b[i]);
const add = (a, b) => a.map((v, i) => v + b[i]);
const largest = (v) => Math.max(...v.map(Math.abs));

export const solid = (rgb) => ({ type: 'solid', rgb: quant(rgb) });
/** Two colours on alternate pixels. 'checker' is the finest; 'columns' is easier for the panel to drive. */
export const mix = (a, b, pattern = 'checker') => ({ type: 'mix', a: quant(a), b: quant(b), pattern });

/** Extra speckle in a pattern, compared with plain grey, means the camera is seeing single pixels. */
const SPECKLE = { checker: 0.12, columns: 0.35 };
export function tooClose(stage, { L, R }) {
  const [a, b] = [stage.left, stage.right];
  if (!a || !b || (a.type === 'mix') === (b.type === 'mix')) return false;
  const [pattern, grain] = a.type === 'mix' ? [a.pattern, L.grain - R.grain] : [b.pattern, R.grain - L.grain];
  return grain > SPECKLE[pattern];
}

export class MeasureError extends Error {}
/** The phone shifted or something covered the patch; find it again and repeat the reading. */
export class MovedError extends MeasureError {}

const logRatio = (a, b) => a.rgb.map((v, i) => Math.log(Math.max(v, 1e-4) / Math.max(b.rgb[i], 1e-4)));

/**
 * @param {object} io
 * @param {(stage: object, opts?: object) => Promise<{L: {rgb:number[]}, R: {rgb:number[]}}>} io.capture
 *   shows a stage, waits for it to settle and returns averaged linear camera RGB for both areas
 */
export class Engine {
  constructor(io) {
    this.io = io;
    this.J = null;
  }

  async steady(read) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await read();
      } catch (e) {
        if (!(e instanceof MovedError) || !this.io.recover || attempt === 5) throw e;
        await this.io.recover(e);
      }
    }
  }

  /** log(camera(a) / camera(b)), measured both ways round so lens shading cancels. */
  compare(a, b) {
    return this.steady(async () => {
      const s1 = await this.io.capture({ kind: 'split', left: a, right: b });
      const s2 = await this.io.capture({ kind: 'split', left: b, right: a });
      const y1 = logRatio(s1.L, s1.R);
      const y2 = logRatio(s2.R, s2.L);
      return y1.map((v, i) => (v + y2[i]) / 2);
    });
  }

  /** How this phone's R, G and B react when the monitor's R, G and B each move a little. */
  async learnCamera(measureChange) {
    const cols = [];
    for (let c = 0; c < 3; c++) {
      const { dx, dy } = await measureChange(c);
      cols.push(dy.map((v) => v / dx));
    }
    const J = [0, 1, 2].map((i) => cols.map((col) => col[i]));
    if (!(det(J) > 0.05) || J.some((row, i) => row[i] < 0.15)) {
      throw new MeasureError('The camera could not tell red, green and blue apart. Dim the room, check nothing covers the patch, then try again.');
    }
    this.J = J;
    return J;
  }

  learnFromSplit() {
    const base = quant([0.73, 0.73, 0.73]);
    return this.learnCamera(async (c) => {
      const moved = [...base];
      moved[c] = Math.round(base[c] * Math.exp(-0.3 / STEP_GAMMA) * 255) / 255;
      const dy = await this.compare(solid(moved), solid(base));
      return { dx: toX(moved)[c] - toX(base)[c], dy };
    });
  }

  /** Improve the camera model from what actually happened (only on moves big enough to beat noise). */
  refine(J, dx, dy) {
    const n = dx.reduce((s, v) => s + v * v, 0);
    if (n < 0.0025) return J;
    const miss = sub(dy, mulMV(J, dx));
    const next = J.map((row, i) => row.map((v, j) => v + (miss[i] * dx[j]) / n));
    return det(next) > 0.05 ? next : J;
  }

  /**
   * Finds the solid grey that looks the same as `goal`, whose light is known.
   * Returns the code for exactly `share` of white, plus the patch it ended on and that patch's light.
   */
  async solveLevel(share, goal, goalLight, white, targetGamma) {
    const start = white.map((w) => w * share ** (1 / targetGamma));
    const known = goalLight.map((l) => Math.log(l / share));
    let code = quant(start);
    let J = this.J;
    let first = null;
    let best = null;
    let prev = null;
    const tried = new Set(); // noise can make neighbouring codes take turns; once is enough for each
    for (let round = 0; round < MAX_ROUNDS; round++) {
      tried.add(String(code));
      const y = await this.compare(solid(code), goal);
      if (prev) J = this.refine(J, sub(toX(code), prev.x), sub(y, prev.y));
      const gap = mulMV(inverse(J), y); // log light of the patch over the goal, per monitor channel
      const error = add(gap, known); // ...and over the share we want
      const x = toX(code);
      // Undo 8-bit rounding of the starting patch so "before" describes the exact target.
      first ||= sub(error, sub(x, toX(start)));
      if (!best || largest(gap) < largest(best.gap)) best = { gap, patch: code, light: error.map((e) => share * Math.exp(e)), code: fromX(sub(x, error)) };
      if (largest(gap) < TOLERANCE) break;
      const next = quant(fromX(sub(x, gap.map((v) => clamp(v, -0.5, 0.5)))));
      if (tried.has(String(next))) break;
      prev = { x, y };
      code = next;
    }
    if (largest(best.gap) > 0.12) {
      throw new MeasureError('The reading would not settle. Rest the phone against something solid, keep it still, and try again.');
    }
    return { share, code: best.code, patch: best.patch, light: best.light, before: first };
  }

  /**
   * Both patterns emit half of white's light, and anything that goes wrong (the camera seeing single
   * pixels, the panel not switching fast enough) only ever loses light. So the brighter one is right.
   */
  async choosePattern(white) {
    const dark = [0, 0, 0];
    const y = mulMV(inverse(this.J), await this.compare(mix(white, dark, 'checker'), mix(white, dark, 'columns')));
    return y[1] < -0.01 ? 'columns' : 'checker';
  }

  /** Runs the halving chain. `solve(share, goal, light)` handles one level and returns { patch, light }. */
  async chain(white, pattern, solve) {
    const dark = [0, 0, 0];
    const got = {};
    got[0.5] = await solve(0.5, mix(white, dark, pattern), [0.5, 0.5, 0.5]);
    got[0.75] = await solve(0.75, mix(white, got[0.5].patch, pattern), got[0.5].light.map((l) => (1 + l) / 2));
    for (const share of [0.25, 0.125, 0.0625, 0.03125]) got[share] = await solve(share, mix(got[share * 2].patch, dark, pattern), got[share * 2].light.map((l) => l / 2));
    return LEVELS.map((share) => got[share]);
  }

  /**
   * 75% and 25% averaged must look like 50%. That pattern has half the contrast of the ones that
   * built the scale, so if the camera or panel mishandled those, the two disagree.
   */
  async checkClosure(levels, pattern) {
    const at = (share) => levels.find((l) => l.share === share);
    const hi = at(0.75), mid = at(0.5), lo = at(0.25);
    const y = mulMV(inverse(this.J), await this.compare(solid(mid.patch), mix(hi.patch, lo.patch, pattern)));
    const gap = y.map((v, i) => v - Math.log(mid.light[i] / ((hi.light[i] + lo.light[i]) / 2)));
    return 0.25 * gap[0] + 0.65 * gap[1] + 0.1 * gap[2];
  }

  /** How quickly each channel brightens in the monitor's current mode, from its halfway point. */
  async measureTone(gamma) {
    if (!this.J) await this.learnFromSplit();
    const white = [1, 1, 1];
    const { code } = await this.solveLevel(0.5, mix(white, [0, 0, 0], this.pattern ?? 'checker'), [0.5, 0.5, 0.5], white, gamma);
    return code.map((c) => Math.log(0.5) / Math.log(c));
  }

  async measureGreys({ white = [1, 1, 1], gamma = 2.2, matrix, onProgress = () => {} }) {
    const total = LEVELS.length + 2;
    let done = 0;
    onProgress({ done, total, note: 'Learning how your phone sees this screen' });
    await this.learnFromSplit();
    this.pattern = await this.choosePattern(white);
    const levels = await this.chain(white, this.pattern, (share, goal, light) => {
      onProgress({ done: ++done, total, note: `Matching ${formatShare(share)} grey` });
      return this.solveLevel(share, goal, light, white, gamma);
    });
    onProgress({ done: ++done, total, note: 'Checking the readings agree' });
    const closure = await this.checkClosure(levels, this.pattern);
    if (Math.abs(closure) > CLOSURE_LIMIT) {
      throw new MeasureError('These readings don’t agree with each other, so nothing was changed. Dim the room, move the phone a little further back with all four corner marks still in the picture, and measure again.');
    }
    for (const l of levels) l.beforeDE = errorDE(l.share, l.before, matrix);
    return { levels, closure, gamma: averageGamma(levels, gamma, matrix) };
  }

  /** One pass, no steering: how far each grey is from its target with the correction switched on. */
  async verifyGreys({ gamma = 2.2, matrix, encode = (v) => v, onProgress = () => {} }) {
    if (!this.J) await this.learnFromSplit();
    const inv = inverse(this.J);
    let done = 0;
    return this.chain([1, 1, 1], this.pattern ?? 'checker', async (share, goal, light) => {
      onProgress({ done: done++, total: LEVELS.length, note: `Checking ${formatShare(share)} grey` });
      const exact = [0, 1, 2].map(() => encode(share ** (1 / gamma)));
      const patch = quant(exact);
      const real = add(mulMV(inv, await this.compare(solid(patch), goal)), light.map((l) => Math.log(l / share)));
      const error = sub(real, sub(toX(patch), toX(exact)));
      return { share, patch, light: real.map((e) => share * Math.exp(e)), error, de: errorDE(share, error, matrix) };
    });
  }

  /** White comparison against a second screen: positive need = that channel needs more light. */
  async learnWhite(patch) {
    const base = quant(patch);
    const y0 = await this.sideBySide(base);
    return this.learnCamera(async (c) => {
      const moved = [...base];
      moved[c] = Math.round(base[c] * Math.exp(-0.3 / STEP_GAMMA) * 255) / 255;
      const y = await this.sideBySide(moved);
      return { dx: toX(moved)[c] - toX(base)[c], dy: sub(y, y0) };
    });
  }

  sideBySide(rgb, opts) {
    const read = async () => {
      const s = await this.io.capture({ kind: 'full', fill: solid(rgb), ref: solid([1, 1, 1]) }, opts);
      return logRatio(s.L, s.R);
    };
    return opts?.live ? read() : this.steady(read);
  }

  async readWhite(patch, opts) {
    const y = await this.sideBySide(patch, opts);
    return mulMV(inverse(this.J), y).map((v) => -v);
  }

  /** Software trim for whatever the monitor's whole-number steps could not reach. Only ever dims. */
  async trimWhite(start = [1, 1, 1]) {
    let code = quant(start);
    let best = null;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const need = await this.readWhite(code);
      const spread = Math.max(...need) - Math.min(...need);
      if (!best || spread < best.spread) best = { code, spread };
      if (spread < TOLERANCE) break;
      const x = add(toX(code), need);
      const top = Math.max(...x);
      const next = quant(fromX(x.map((v) => v - top)));
      if (next.every((v, i) => v === code[i])) break;
      code = next;
    }
    return best;
  }
}

export const formatShare = (share) => `${+(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;

export function errorDE(share, logError, matrix) {
  return deltaE(logError.map((e) => share * Math.exp(e)), [share, share, share], matrix);
}

/** Average measured gamma, from how bright each uncorrected grey really was. */
export function averageGamma(levels, target, matrix) {
  const lum = matrix[1];
  const g = levels.map(({ share, before }) => {
    const light = before.reduce((s, e, i) => s + lum[i] * share * Math.exp(e), 0);
    return Math.log(light) / (Math.log(share) / target);
  });
  return g.reduce((s, v) => s + v, 0) / g.length;
}

/**
 * Turns measured levels into 256-entry correction curves (0..1 in, 0..1 out per channel).
 * Works on each channel's local gamma, which is nearly flat, so gaps fill in smoothly.
 */
export function buildCurves({ white, levels, gamma }) {
  const sorted = [...levels].sort((a, b) => a.share - b.share);
  return [0, 1, 2].map((c) => {
    const pts = sorted.map((l) => ({ u: Math.log(l.share), g: Math.log(l.share) / Math.log(l.code[c] / white[c]) }));
    const local = (u) => {
      if (u <= pts[0].u) return pts[0].g;
      for (let i = 1; i < pts.length; i++) {
        if (u <= pts[i].u) {
          const k = (u - pts[i - 1].u) / (pts[i].u - pts[i - 1].u);
          return pts[i - 1].g + k * (pts[i].g - pts[i - 1].g);
        }
      }
      return pts[pts.length - 1].g;
    };
    const curve = [0];
    for (let i = 1; i < 256; i++) {
      const u = gamma * Math.log(i / 255);
      const v = white[c] * Math.exp(u / local(u));
      curve.push(clamp(Math.max(v, curve[i - 1]), 0, 1));
    }
    return curve;
  });
}
