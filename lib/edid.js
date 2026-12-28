// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
/** Red, green and blue chromaticities the monitor declares about itself (EDID bytes 25-34). */
export function primariesFromEdid(e) {
  if (!e || e.length < 128) return null;
  const at = (hi, lo, shift) => ((e[hi] << 2) | ((e[lo] >> shift) & 3)) / 1024;
  const p = { r: [at(27, 25, 6), at(28, 25, 4)], g: [at(29, 25, 2), at(30, 25, 0)], b: [at(31, 26, 6), at(32, 26, 4)] };
  const sane = p.r[0] > 0.55 && p.g[1] > 0.5 && p.b[0] < 0.2 && p.b[1] < 0.15;
  return sane ? p : null;
}
