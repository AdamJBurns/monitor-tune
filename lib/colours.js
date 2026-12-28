// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Checks real colours, not just greys, without needing a colorimeter.
//
// A phone can't say what colour something is, but it can say whether two things look the same.
// In its full-range mode a monitor shows its raw red, green and blue, whose exact colours are known
// (the monitor reports them). So the app mixes them into perfect sRGB colours and remembers how
// the phone sees each one. Back in sRGB mode, the monitor's own version should look identical.
// Same screen, same light, same camera: the phone's colour errors are the same both times.

import { deltaE2000, inverse, mulMV, xyzToLab } from './color.js';
import { mix, solid } from './engine.js';

export const COLOURS = [
  { id: 'red', name: 'Red', code: [1, 0, 0] },
  { id: 'green', name: 'Green', code: [0, 1, 0] },
  { id: 'blue', name: 'Blue', code: [0, 0, 1] },
  { id: 'cyan', name: 'Cyan', code: [0, 1, 1] },
  { id: 'magenta', name: 'Magenta', code: [1, 0, 1] },
  { id: 'yellow', name: 'Yellow', code: [1, 1, 0] },
  { id: 'skin', name: 'Skin', code: [0.87, 0.67, 0.57] },
];
const AXES = COLOURS.slice(0, 6);
const WHITE = [1, 1, 1];
const BESIDE = 0.8; // constant grey neighbour in every picture; cancels exposure and white balance
const SWITCHED = 0.05; // change in the phone's reading that means the colour space really changed
export const COLOUR_OK = 2; // dE2000: hard to see even side by side
const REPEATS = 3; // looks at each true colour, because every later reading is compared with it
const WINDOW = 3; // recent looks to average while nothing changes
const SURE = 3; // act only on errors this many times bigger than chance
/** When full range and sRGB are separate picture modes, their whites can differ, and a phone can't tell by how much. */
export const MODE_DOUBT = 0.04;
const LIVELY = 1.3; // phones exaggerate colour by up to about this much

const mean = (list) => list[0].map((_, k) => list.reduce((s, v) => s + v[k], 0) / list.length);
const quant = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255) / 255;
const ratio = ({ L, R }) => L.rgb.map((v, i) => Math.max(v, 1e-4) / Math.max(R.rgb[i], 1e-4));

export class ColourMatcher {
  /**
   * @param {{capture: Function, native: number[][], target: number[][], gamma: number}} o
   *   native/target: linear RGB -> XYZ of the raw panel and of the colour space it should imitate
   *   doubt: how far off vividness could be for reasons repeated readings can't show
   */
  constructor({ capture, native, target, gamma, doubt = 0 }) {
    Object.assign(this, { capture, native, gamma, doubt });
    this.toNative = inverse(native);
    this.goal = COLOURS.map((c) => mulMV(this.toNative, mulMV(target, c.code.map((v) => v ** gamma))).map((v) => Math.min(1, Math.max(0, v))));
    this.white = mulMV(native, WHITE);
    // The faint part of a strong colour decides its hue, so the grey pixels beside it must not drown it.
    // Too dim, though, and the phone clips the faint part to nothing. This is just bright enough.
    const toSeen = inverse(target);
    this.grey = COLOURS.map((c) => {
      const xyz = mulMV(native, c.code);
      const faintest = xyz[1] + LIVELY * (Math.min(...mulMV(toSeen, xyz)) - xyz[1]);
      return Math.min(1, Math.max(0.25, 0.2 - faintest));
    });
  }

  /** Strong colours are mixed with grey pixels, because a camera clips them on their own. */
  stage(i, code) {
    return { kind: 'split', left: COLOURS[i].id === 'skin' ? solid(code) : mix(code, this.neutral(this.grey[i])), right: this.beside };
  }
  /** Codes for a grey with this much light, whatever mode the monitor is in. `tone` is that mode's gamma per channel. */
  neutral(light) { return this.gammas.map((g) => quant(light ** (1 / g))); }
  get gammas() { return this.tone ?? [this.gamma, this.gamma, this.gamma]; }
  get beside() { return solid(this.neutral(BESIDE ** this.gamma)); }
  async look(stage) { return ratio(await this.capture(stage)); }
  lookAt(i) { return this.look(this.stage(i, COLOURS[i].code)); }
  lookWhite() { return this.look({ kind: 'split', left: solid(WHITE), right: this.beside }); }

  /** Red and green as the monitor shows them now: enough to notice a change of colour space. */
  async fingerprint() { return [...(await this.lookAt(0)), ...(await this.lookAt(1))]; }
  static changed(a, b) { return Math.max(...a.map((v, i) => Math.abs(Math.log(v / b[i])))) > SWITCHED; }

  /** Run while the monitor is in its full-range mode. */
  async learn(onProgress = () => {}) {
    const total = COLOURS.length * (3 + REPEATS) + 1 + REPEATS;
    let done = 0;
    const tick = (note) => onProgress({ done: done++, total, note });
    tick('Reading white');
    this.wide ??= await this.fingerprint();
    const g = this.gammas;
    const repeats = [[]];
    for (let n = 0; n < REPEATS; n++) {
      tick('Reading white');
      repeats[0].push(await this.lookWhite());
    }
    this.white0 = mean(repeats[0]);
    this.known = [];
    this.clear();
    for (const [i, c] of COLOURS.entries()) {
      const code = this.goal[i].map((v, k) => quant(v ** (1 / g[k])));
      const lit = code.map((v, k) => v ** g[k]);
      const look = (shown) => { tick(`Learning ${c.name.toLowerCase()}`); return this.look(this.stage(i, shown)); };
      // The true colour itself is read before, between and after its three variations.
      const same = [], varied = [];
      for (let k = 0; k < 3; k++) {
        const moved = [...code];
        moved[k] = quant((lit[k] > 0.5 ? lit[k] - 0.2 : lit[k] + 0.2) ** (1 / g[k]));
        same.push(await look(code));
        varied.push({ seen: await look(moved), by: moved[k] ** g[k] - lit[k] });
      }
      repeats.push(same);
      const base = mean(same);
      const cols = varied.map(({ seen, by }) => seen.map((v, j) => (v - base[j]) / by));
      this.known.push({ base, lit, inv: inverse([0, 1, 2].map((r) => cols.map((col) => col[r]))) });
    }
    // How much this phone's readings wander when nothing changes at all.
    let sum = 0;
    for (const same of repeats) { const m = mean(same); for (const v of same) for (let k = 0; k < 3; k++) sum += Math.log(v[k] / m[k]) ** 2; }
    this.wobble = Math.sqrt(sum / (repeats.length * (REPEATS - 1) * 3));
  }

  /** Forget earlier looks, because the monitor has been changed. */
  clear() { this.recent = {}; }

  /** Average of the last few looks. Starts again if the new one is clearly different from the others. */
  remember(id, seen) {
    const had = this.recent[id] ?? [];
    const limit = 4 * this.wobble * Math.sqrt(1 + 1 / Math.max(1, had.length));
    const moved = had.length && mean(had).some((v, k) => Math.abs(Math.log(seen[k] / v)) > limit);
    this.recent[id] = moved ? [seen] : [...had, seen].slice(-WINDOW);
    return mean(this.recent[id]);
  }

  async readWhite() { this.remember('white', await this.lookWhite()); }

  /** What the monitor really shows for colour i now, how far off that is, and how much of it could be chance. */
  async check(i) {
    const seen = this.remember(COLOURS[i].id, await this.lookAt(i));
    const white = mean(this.recent.white);
    const { base, lit, inv } = this.known[i];
    const light = mulMV(inv, seen.map((v, k) => (v * this.white0[k]) / white[k] - base[k])).map((d, k) => lit[k] + d);
    const item = this.describe(i, light);
    // The same reading with each of the phone's three channels one wobble higher.
    const swayed = [0, 1, 2].map((k) => light.map((v, r) => v + inv[r][k] * base[k] * this.wobble));
    const own = 1 / REPEATS + 1 / this.recent[COLOURS[i].id].length, shared = 1 / REPEATS + 1 / this.recent.white.length;
    const lab = (l) => xyzToLab(mulMV(this.native, l), this.white);
    const chance = Math.hypot(...swayed.map((l) => deltaE2000(lab(l), lab(light)))) * Math.sqrt(own + shared);
    return { ...item, chance, unclear: item.de > COLOUR_OK && item.de < SURE * chance + this.doubt * 50, doubt: this.doubt, sway: swayed.map((l) => this.describe(i, l).vivid - item.vivid), own, shared };
  }

  describe(i, light) {
    const lab = (l) => xyzToLab(mulMV(this.native, l), this.white);
    const want = lab(this.goal[i]), got = lab(light);
    const chroma = (v) => Math.hypot(v[1], v[2]);
    const { id, name } = COLOURS[i];
    return { id, name, light, de: deltaE2000(got, want), vivid: Math.log(Math.max(1, chroma(got)) / chroma(want)), lighter: got[0] - want[0] };
  }

  /** Chromaticities of the red, green and blue the monitor really shows, for the profile. */
  primaries(items) {
    const at = (id) => {
      const xyz = mulMV(this.native, items.find((i) => i.id === id).light);
      const sum = xyz[0] + xyz[1] + xyz[2];
      return [xyz[0] / sum, xyz[1] / sum];
    };
    return { r: at('red'), g: at('green'), b: at('blue') };
  }
}

/** Learns how much one step of the Saturation control does, from watching it move. */
export class SaturationModel {
  constructor() { this.step = 0.012; this.last = null; }
  observe(setting, vivid) {
    if (this.last && Math.abs(setting - this.last.setting) >= 2) {
      const step = (vivid - this.last.vivid) / (setting - this.last.setting);
      if (step > 0.001) this.step = Math.min(0.05, step);
    }
    this.last = { setting, vivid };
  }
}

/** One clear thing to do next, from a full round of readings. Never acts on what could be chance. */
export function colourAdvice({ items, setting, neutral = 50, step, matched = false }) {
  const axes = AXES.map((a) => items.find((i) => i.id === a.id));
  const n = axes.length;
  // One bad colour must not drag the rest with it, so the most and least vivid don't count here.
  const mean = axes.map((a) => a.vivid).sort((a, b) => a - b).slice(1, -1).reduce((s, v) => s + v, 0) / (n - 2);
  const slack = matched ? 1.4 : 1;
  const doubt = axes[0].doubt ?? 0;
  const alone = (a) => doubt + SURE * Math.hypot(...a.sway) * Math.sqrt(a.own + a.shared);
  const together = doubt + SURE * Math.hypot(
    ...axes.map((a) => (Math.hypot(...a.sway) * Math.sqrt(a.own)) / n),
    ...[0, 1, 2].map((k) => (axes.reduce((s, a) => s + a.sway[k], 0) * Math.sqrt(axes[0].shared)) / n),
  );
  const by = (id) => items.find((i) => i.id === id).vivid;
  // Without a Saturation reading, only a big excess in both can be told apart from Saturation being up.
  const wide = setting === null ? 0.12 : 0.06;
  if ((setting === null || setting === neutral) && by('red') > wide && by('green') > wide && mean > Math.max(wide - 0.01, together)) return { kind: 'space', mean };
  if (Math.abs(mean) > Math.max(0.03 * slack, together)) {
    const move = -mean / step;
    const want = setting === null ? null : Math.min(100, Math.max(0, Math.round(setting + (Math.abs(move) < 1 ? Math.sign(move) : move))));
    if (want === null || want !== setting) return { kind: 'saturation', want, down: mean > 0, mean };
  }
  const off = axes.filter((a) => a.de > COLOUR_OK && Math.abs(a.vivid) > Math.max(0.05 * slack, alone(a)));
  const worst = off.length && off.reduce((a, b) => (b.de > a.de ? b : a));
  if (worst) return { kind: 'axis', id: worst.id, name: worst.name, down: worst.vivid > 0, mean };
  return { kind: 'ok', mean };
}

