// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// A pretend monitor, reference screen and phone camera, each imperfect in the ways real ones are.
import { PRIMARIES, D65, rgbToXyz, inverse, mulMV, mulMM, srgbEncode, srgbDecode, deltaE } from '../lib/color.js';

import { areaStats } from '../public/sampling.js';

export function rng(seed = 1) {
  let s = seed >>> 0;
  const u = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  return () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u());
}

export class SimMonitor {
  constructor({ gamma = [2.35, 2.2, 2.1], bump = 0.04, gain = [100, 100, 100], native = [1, 1, 1], gainPower = 2.0, brightness = 80, primaries = PRIMARIES.wide, white = D65, space = 'wide', saturation = 50, axis = {}, fault = {}, neutral = 100, light = [14, 2.49], wideMode = null } = {}) {
    Object.assign(this, { gamma, bump, gain, native, gainPower, brightness, space, saturation, axis, fault, neutral, light, wideMode });
    this.toNative = mulMM(inverse(rgbToXyz(primaries, white)), rgbToXyz(PRIMARIES.srgb, white));
    this.matrix = rgbToXyz(primaries, white);
    this.ramp = null;
  }
  /** On many monitors the full range is a whole picture mode, with a gamma, white and brightness of its own. */
  get mode() { return this.space === 'wide' && this.wideMode ? this.wideMode : this; }
  lum() { return (this.light[0] + this.light[1] * (this.mode.brightness ?? this.brightness)) / 100; }
  curve(c, v) {
    const r = this.ramp ? this.ramp[c][Math.round(v * 255)] : v;
    return r <= 0 ? 0 : r ** (this.mode.gamma[c] + this.bump * Math.sin(r * 5 + c));
  }
  /** Light from the raw red, green and blue once the monitor's own colour processing has run. */
  linear(rgb) {
    let l = rgb.map((v, c) => this.curve(c, v));
    const lum = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2], top = Math.max(...l), low = Math.min(...l);
    if (top - low > 1e-6) {
      const hue = l.map((v) => ((v - low) / (top - low) > 0.5 ? 1 : 0)).join('');
      const name = { 100: 'red', '010': 'green', '001': 'blue', '011': 'cyan', 101: 'magenta', 110: 'yellow' }[hue];
      // axis: the user's Six-axis Saturation, on in every mode. fault: a factory error in sRGB mode only.
      const own = (this.axis[name] ?? 0) + (this.space === 'srgb' ? this.fault[name] ?? 0 : 0);
      const k = 1 + (this.saturation - 50) * 0.008 + own;
      l = l.map((v) => lum + k * (v - lum));
      if (this.space === 'srgb') l = mulMV(this.toNative, l);
      l = l.map((v) => Math.min(1, Math.max(0, v)));
    }
    return l.map((v, c) => Math.min(1, this.mode.native[c] * (this.gain[c] / this.neutral) ** this.gainPower * v)); // too much gain clips
  }
  fillLinear(fill) {
    if (fill.type === 'solid') return this.linear(fill.rgb);
    const a = this.linear(fill.a), b = this.linear(fill.b);
    return a.map((v, i) => (v + b[i]) / 2);
  }
  xyz(fill) { return mulMV(this.matrix, this.fillLinear(fill)).map((v) => v * this.lum()); }
}

export class SimCamera {
  constructor({ seed = 1, noise = 0.004, contrast = 0.12, wander = 0.08 } = {}) {
    this.n = rng(seed);
    Object.assign(this, { noise, contrast, wander });
    const xyzToSrgb = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.204, 1.057]];
    this.m = mulMM([[0.86, 0.1, 0.04], [0.07, 0.87, 0.06], [0.03, 0.12, 0.85]], xyzToSrgb);
  }
  // Tone curve that is deliberately not sRGB, then 8-bit storage, then the app's naive sRGB decode.
  develop(v) {
    const e = srgbEncode(Math.min(1, Math.max(0, v)));
    const bent = e + this.contrast * (e - 0.5) * e * (1 - e) * 4;
    return srgbDecode(Math.round(Math.min(1, Math.max(0, bent)) * 255) / 255);
  }
  shoot(xyzL, xyzR) {
    const a = mulMV(this.m, xyzL), b = mulMV(this.m, xyzR);
    const wb = [1 + this.wander * this.n(), 1, 1 + this.wander * this.n()]; // new guess every shot
    const mean = (a[1] + b[1]) / 2;
    const exposure = (0.3 * (1 + this.wander * this.n())) / Math.max(mean, 1e-5);
    const area = (v, shade) => ({
      rgb: v.map((x, i) => {
        let sum = 0;
        for (let k = 0; k < 40; k++) sum += this.develop(x * wb[i] * exposure * shade * (1 + this.noise * 5 * this.n()));
        return sum / 40;
      }),
    });
    return { L: area(a, 1.0), R: area(b, 0.91) }; // the lens darkens one side
  }
}

export function simIO(monitor, camera, reference) {
  let shots = 0;
  return {
    get shots() { return shots; },
    capture: async (stage) => {
      shots++;
      if (stage.kind === 'split') return camera.shoot(monitor.xyz(stage.left), monitor.xyz(stage.right));
      // Side by side the shading cannot be swapped out, so this camera gets an even lens.
      const s = camera.shoot(monitor.xyz(stage.fill), reference.xyz(stage.ref));
      s.R.rgb = s.R.rgb.map((v) => v / 0.91 ** 1.0);
      return s;
    },
  };
}

/** Ground truth the app never sees: worst and mean grey error of a monitor against a target gamma. */
export function trueGreyError(monitor, targetGamma, shares = [0.7, 0.45, 0.3, 0.18, 0.1, 0.05]) {
  const white = monitor.linear([1, 1, 1]);
  const des = shares.map((s) => {
    const d = Math.round(s ** (1 / targetGamma) * 255) / 255;
    const want = d ** targetGamma;
    return deltaE(monitor.linear([d, d, d]).map((v, i) => v / white[i]), [want, want, want], monitor.matrix);
  });
  return { mean: des.reduce((a, b) => a + b) / des.length, worst: Math.max(...des) };
}

/**
 * Photographs a patch pixel by pixel: lens blur, sensor pixels, tone curve, then shrinking to video.
 * `scale` is sensor pixels per monitor pixel: about 1.6 from 40 cm, 0.7 to 1.2 with all marks in view.
 */
export class LensCamera extends SimCamera {
  constructor({ scale = 1, blur = 0.55, panelLoss = 0, ...rest } = {}) { super(rest); Object.assign(this, { scale, blur, panelLoss }); }
  area(monitor, fill, gain) {
    const cam = (rgb) => mulMV(this.m, mulMV(monitor.matrix, monitor.linear(rgb)));
    const N = 20, BIN = 3, S = N * BIN;
    const out = new Uint8ClampedArray(N * N * 4);
    let share; // how much of colour a each sensor pixel sees
    if (fill.type === 'mix') {
      const taps = [-1.6, -0.8, 0, 0.8, 1.6].map((t) => [t * this.blur, Math.exp((-t * t) / 2)]);
      const sum = taps.reduce((t, [, w]) => t + w, 0) ** 2;
      share = (x, y) => {
        let t = 0;
        for (const [dx, wx] of taps) for (const [dy, wy] of taps) {
          const px = Math.floor((x + 0.5 + dx) / this.scale + 40.31), py = Math.floor((y + 0.5 + dy) / this.scale + 40.17);
          if (!((fill.pattern === 'columns' ? px : px ^ py) & 1)) t += wx * wy;
        }
        return t / sum;
      };
    }
    const a = cam(fill.type === 'mix' ? fill.a : fill.rgb), b = fill.type === 'mix' ? cam(fill.b) : a;
    // A panel that can't switch fast enough down a column loses light on checkerboards only.
    const loss = fill.type === 'mix' && fill.pattern !== 'columns' ? 1 - this.panelLoss * Math.max(...a.map((v, i) => Math.abs(v - b[i]) / Math.max(v, b[i], 1e-6))) : 1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 3; c++) {
      let e = 0;
      for (let j = 0; j < BIN; j++) for (let i = 0; i < BIN; i++) {
        const k = share ? share(x * BIN + i, y * BIN + j) : 1;
        e += srgbEncode(Math.min(1, Math.max(0, (k * a[c] + (1 - k) * b[c]) * loss * gain[c])));
      }
      out[(y * N + x) * 4 + c] = (e / BIN ** 2 + this.contrast * 0.05 * (e / BIN ** 2 - 0.5) + 0.004 * this.n()) * 255;
    }
    return areaStats(out, N, N);
  }
  shootStage(monitor, stage) {
    const mean = [stage.left, stage.right].reduce((s, f) => s + mulMV(this.m, mulMV(monitor.matrix, monitor.fillLinear(f)))[1], 0) / 2;
    const e = (0.3 * (1 + this.wander * this.n())) / Math.max(mean, 1e-5);
    const gain = [e * (1 + this.wander * this.n()), e, e * (1 + this.wander * this.n())];
    return { L: this.area(monitor, stage.left, gain), R: this.area(monitor, stage.right, gain.map((v) => v * 0.93)) };
  }
}
