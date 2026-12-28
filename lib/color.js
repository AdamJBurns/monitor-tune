// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Small colour-maths toolbox. Matrices are arrays of rows.

export const srgbDecode = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const srgbEncode = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export const mulMV = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
export const mulMM = (a, b) => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
export const det = (m) =>
  m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
  m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
  m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

export function inverse(m) {
  const d = det(m);
  if (!Number.isFinite(d) || Math.abs(d) < 1e-9) throw new Error('Matrix cannot be inverted');
  const [[a, b, c], [e, f, g], [h, i, j]] = m;
  return [
    [(f * j - g * i) / d, (c * i - b * j) / d, (b * g - c * f) / d],
    [(g * h - e * j) / d, (a * j - c * h) / d, (c * e - a * g) / d],
    [(e * i - f * h) / d, (b * h - a * i) / d, (a * f - b * e) / d],
  ];
}

export const D65 = [0.3127, 0.329];
export const D50_XYZ = [0.9642, 1, 0.8249];
export const xyToXYZ = ([x, y]) => [x / y, 1, (1 - x - y) / y];

export const PRIMARIES = {
  srgb: { r: [0.64, 0.33], g: [0.3, 0.6], b: [0.15, 0.06] },
  p3: { r: [0.68, 0.32], g: [0.265, 0.69], b: [0.15, 0.06] },
  // Read from the PG27UCDM's own EDID; used only if the live EDID can't be read.
  wide: { r: [0.6855, 0.3047], g: [0.25, 0.7148], b: [0.1475, 0.0615] },
};

/** Linear RGB -> XYZ (Y of white = 1). */
export function rgbToXyz(primaries, white = D65) {
  const cols = [primaries.r, primaries.g, primaries.b].map(xyToXYZ);
  const m = [0, 1, 2].map((i) => cols.map((c) => c[i]));
  const s = mulMV(inverse(m), xyToXYZ(white));
  return m.map((row) => row.map((v, j) => v * s[j]));
}

const BRADFORD = [[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]];
export function adaptation(fromXYZ, toXYZ = D50_XYZ) {
  const a = mulMV(BRADFORD, fromXYZ);
  const b = mulMV(BRADFORD, toXYZ);
  return mulMM(inverse(BRADFORD), BRADFORD.map((row, i) => row.map((v) => (v * b[i]) / a[i])));
}

export function xyzToLab(xyz, white) {
  const f = xyz.map((v, i) => {
    const t = Math.max(0, v) / white[i];
    return t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;
  });
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}

/** CIE76 colour difference between two linear-RGB colours on the same display. */
export function deltaE(linA, linB, matrix) {
  const white = mulMV(matrix, [1, 1, 1]);
  const a = xyzToLab(mulMV(matrix, linA), white);
  const b = xyzToLab(mulMV(matrix, linB), white);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** CIEDE2000: needed for strong colours, where the simple distance above overstates differences. */
export function deltaE2000([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180;
  const c7 = ((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) ** 7;
  const g = 0.5 * (1 - Math.sqrt(c7 / (c7 + 25 ** 7)));
  const A1 = a1 * (1 + g), A2 = a2 * (1 + g);
  const C1 = Math.hypot(A1, b1), C2 = Math.hypot(A2, b2);
  const hue = (a, b) => (a || b ? (Math.atan2(b, a) / rad + 360) % 360 : 0);
  const h1 = hue(A1, b1), h2 = hue(A2, b2);
  let dh = C1 * C2 ? h2 - h1 : 0;
  if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dL = L2 - L1, dC = C2 - C1, dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad);
  const L = (L1 + L2) / 2, C = (C1 + C2) / 2;
  let H = h1 + h2;
  if (C1 * C2) { if (Math.abs(h1 - h2) > 180) H += H < 360 ? 360 : -360; H /= 2; }
  const T = 1 - 0.17 * Math.cos((H - 30) * rad) + 0.24 * Math.cos(2 * H * rad) + 0.32 * Math.cos((3 * H + 6) * rad) - 0.2 * Math.cos((4 * H - 63) * rad);
  const SL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2), SC = 1 + 0.045 * C, SH = 1 + 0.015 * C * T;
  const RT = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * rad * Math.exp(-(((H - 275) / 25) ** 2)));
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}
