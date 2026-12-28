// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// How to turn a camera reading into steps of a monitor's own menu. Names and quirks are in monitors.js.

export const VCP = { brightness: 0x10, contrast: 0x12, colorTemp: 0x14, red: 0x16, green: 0x18, blue: 0x1a, gamma: 0x72, saturation: 0x8a };
export const COLOR_TEMP = { 3: '4000K', 4: '5000K', 5: '6500K', 6: '7500K', 7: '8200K', 8: '9300K', 9: '10000K', 11: 'User Mode' };
export const USER_MODE = 11;
export const GAMMAS = [1.8, 2.0, 2.2, 2.4, 2.6];
export const gammaFromVcp = (v) => Math.round(v + 100) / 100;
export const vcpFromGamma = (g) => Math.round(g * 100 - 100);

/** Light at Brightness 0, counted in menu steps. TFTCentral measured the PG27UCDM at 14 nits, plus 2.49 a step. */
export const DARKEST = 14 / 2.49;
export const brightnessFor = (now, factor, darkest = DARKEST) => (now + darkest) * factor - darkest;

/** Learns how bright this monitor still is at Brightness 0, which decides how far each step goes. */
export class BrightnessModel {
  constructor() { this.darkest = DARKEST; this.last = null; }
  /** @param {number} brightness menu value  @param {number} level log light still needed  @param {string} gains */
  observe(brightness, level, gains) {
    const was = this.last;
    this.last = { brightness, level, gains };
    if (!was || was.gains !== gains || Math.abs(brightness - was.brightness) < 3) return;
    const grew = Math.exp(was.level - level);
    if (Math.abs(grew - 1) < 0.05 || (grew - 1) * (brightness - was.brightness) < 0) return;
    this.darkest = Math.min(200, Math.max(0.5, (brightness - grew * was.brightness) / (grew - 1)));
  }
}

export const WHITE_TOLERANCE = 0.02; // one menu step is about 2% of a channel's light
export const BRIGHTNESS_TOLERANCE = 0.05;
/** Past this gap the camera's tone curve skews colour, so brightness has to come first. */
const BRIGHTNESS_FIRST = 0.2;

/** Learns how much light one menu step is worth by watching the user (or the app) change it. */
export class GainModel {
  constructor() {
    this.power = [1.6, 1.6, 1.6];
    this.last = null;
  }
  /** @param {number[]} gains menu values  @param {number[]} need log light still needed */
  observe(gains, need) {
    if (this.last) {
      const moved = gains.map((g, i) => Math.log(Math.max(1, g) / Math.max(1, this.last.gains[i])));
      // Only differences between channels are used, so a brightness change can't confuse it.
      const still = moved.findIndex((m) => m === 0);
      if (still >= 0) {
        moved.forEach((m, i) => {
          if (Math.abs(m) < 0.02) return;
          const light = -(need[i] - need[still]) + (this.last.need[i] - this.last.need[still]);
          this.power[i] = Math.min(3.2, Math.max(0.25, 0.4 * this.power[i] + 0.6 * (light / m)));
        });
      }
    }
    if (!this.last || gains.some((g, i) => g !== this.last.gains[i])) this.last = { gains: [...gains], need: [...need] };
    else this.last.need = this.last.need.map((n, i) => 0.7 * n + 0.3 * need[i]);
  }
}

/**
 * Current menu values + what the camera says is missing -> the values to dial in.
 * `ceiling` is the highest red, green or blue may go. Many monitors are neutral at 50 of 100, and
 * anything above that clips bright colours, so channels are only ever turned down from where they were.
 * `colourFixed` / `brightnessFixed`: the monitor's own controls can't be used, so don't ask for them.
 */
export function suggestWhite({ gains, brightness, need, power, matched = false, ceiling = 100, brightest = 100, darkest = DARKEST, colourFixed = false, brightnessFixed = false }) {
  const exact = gains.map((g, i) => Math.max(1, g) * Math.exp(need[i] / power[i]));
  const top = Math.max(...exact);
  const want = exact.map((v) => Math.max(Math.round(ceiling / 2), Math.round((v / top) * ceiling)));
  const spread = Math.max(...need) - Math.min(...need);
  // Once matched, need a clearer miss before asking for another change.
  // Light left to find once the gains are set comes from Brightness.
  const lead = exact.indexOf(top);
  const rest = need[lead] - power[lead] * Math.log(ceiling / Math.max(1, gains[lead]));
  const mean = (need[0] + need[1] + need[2]) / 3;
  const brightnessFirst = Math.abs(mean) > BRIGHTNESS_FIRST;
  // The menu only has whole numbers. When the best ones would barely help, it has done its part
  // and software trims the rest; otherwise the advice hops between two equally good settings.
  const then = need.map((n, i) => n - power[i] * Math.log(want[i] / Math.max(1, gains[i])));
  const gain = spread - (Math.max(...then) - Math.min(...then));
  const colourOk = colourFixed || spread < WHITE_TOLERANCE * (matched ? 1.5 : 1) || (!brightnessFirst && spread < 0.05 && gain < 0.008);
  const level = colourOk || brightnessFirst ? mean : rest;
  const exactBrightness = brightnessFor(brightness, Math.exp(level), darkest);
  const brightnessOk = Math.abs(level) < BRIGHTNESS_TOLERANCE || Math.round(exactBrightness) === brightness;
  return {
    gains: colourOk || brightnessFirst ? [...gains] : want,
    colourOk,
    brightnessFirst,
    brightness: brightnessOk ? brightness : Math.min(brightest, Math.max(0, Math.round(exactBrightness))),
    brightnessOk,
    outOfRange: !brightnessOk && (brightnessFixed || exactBrightness > brightest * 1.02 || exactBrightness < -2),
    level,
    spread,
    colourFixed,
    brightnessFixed,
  };
}

/** Which Gamma menu option would land closest to the target, given what was measured. */
export function suggestGamma({ setting, measured, target }) {
  const wanted = setting + (target - measured);
  const best = GAMMAS.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a));
  const improves = Math.abs(measured + (best - setting) - target) < Math.abs(measured - target) - 0.03;
  return { setting, measured, target, best: improves ? best : setting, change: improves && best !== setting };
}
