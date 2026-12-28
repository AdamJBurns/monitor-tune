// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Finds the patches in the camera picture by blinking them and seeing which cells changed.

/** @returns {[number, number, number, number]|null} x, y, w, h as fractions of the frame */
export function findRegion(lit, unlit, cols, rows) {
  const diff = lit.map((v, i) => v - unlit[i]);
  const peak = [...diff].sort((a, b) => b - a)[Math.floor(diff.length * 0.01)];
  if (!(peak > 0.06)) return null;
  const on = diff.map((v) => v > peak * 0.45);
  const seen = new Uint8Array(on.length);
  let best = [];
  for (let start = 0; start < on.length; start++) {
    if (!on[start] || seen[start]) continue;
    const blob = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      blob.push(i);
      const x = i % cols;
      for (const j of [x > 0 ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) {
        if (j >= 0 && j < on.length && on[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (blob.length > best.length) best = blob;
  }
  if (best.length < 12) return null;
  const pick = (vals, q) => vals.sort((a, b) => a - b)[Math.round((vals.length - 1) * q)];
  const xs = best.map((i) => i % cols);
  const ys = best.map((i) => Math.floor(i / cols));
  // Trim the outer cells, then keep the middle: edges carry glare, bezels and blur.
  const x0 = pick(xs, 0.05), x1 = pick(xs, 0.95) + 1, y0 = pick(ys, 0.05), y1 = pick(ys, 0.95) + 1;
  const w = (x1 - x0) * 0.5, h = (y1 - y0) * 0.5;
  return [(x0 + (x1 - x0 - w) / 2) / cols, (y0 + (y1 - y0 - h) / 2) / rows, w / cols, h / rows];
}

export const averageGrids = (grids) => grids[0].map((_, i) => grids.reduce((s, g) => s + g[i], 0) / grids.length);
