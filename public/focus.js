// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Judges how sharp the picture is from the edges of the corner marks, which are perfectly crisp on screen.

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/** Pixels an edge takes to go from dark to light, seen walking out from the middle of a mark. */
function edge(gray, w, h, { x, y, size }, dx, dy) {
  const m = size / 7, widths = [];
  for (let side = -0.9; side <= 0.91; side += 0.3) {
    const line = [];
    for (let r = 0.75 * m; r <= 2.3 * m; r++) {
      let sum = 0;
      for (let k = -1; k <= 1; k++) { // three neighbours, to calm the noise
        const px = Math.round(x + dx * r + dy * (side * m + k)), py = Math.round(y + dy * r + dx * (side * m + k));
        if (px < 0 || py < 0 || px >= w || py >= h) return widths;
        sum += gray[py * w + px];
      }
      line.push(sum / 3);
    }
    let steepest = 0;
    for (let i = 2; i < line.length; i++) steepest = Math.max(steepest, Math.abs(line[i] - line[i - 2]) / 2);
    const range = Math.max(...line) - Math.min(...line);
    if (range > 12) widths.push(range / Math.max(steepest, 0.1));
  }
  return widths;
}

/**
 * How soft the picture is: under 1 is sharp enough to trust. Movement blurs one direction only,
 * so across and down are judged separately and the worse one counts.
 */
export function softness(gray, w, h, corners) {
  const marks = corners.map((c) => {
    const across = [...edge(gray, w, h, c, 1, 0), ...edge(gray, w, h, c, -1, 0)], down = [...edge(gray, w, h, c, 0, 1), ...edge(gray, w, h, c, 0, -1)];
    return across.length && down.length ? Math.max(median(across), median(down)) / (3 + 0.25 * (c.size / 7)) : null;
  }).filter((v) => v !== null);
  return marks.length ? median(marks) : null;
}

/** Softness from whatever is in the picture, whether or not the whole screen could be found. */
export const judgeFocus = (gray, w, h, screens, marks) => (screens.length
  ? Math.max(...screens.map((c) => softness(gray, w, h, c) ?? 0))
  : marks.length ? softness(gray, w, h, marks) ?? 0 : allBlurred(gray, w, h) ? 2 : 0);

/** With no marks to go by: a picture with light and dark areas but no crisp edge anywhere. */
export function allBlurred(gray, w, h) {
  let lo = 255, hi = 0, steepest = 0;
  for (let y = 4; y < h; y += 8) {
    for (let x = 4; x < w - 4; x += 2) {
      const i = y * w + x, v = (gray[i] + gray[i + 1] + gray[i + 2]) / 3, u = (gray[i - 1] + gray[i - 2] + gray[i - 3]) / 3;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      if (Math.abs(v - u) > steepest) steepest = Math.abs(v - u);
    }
  }
  return hi - lo > 50 && (3 * (hi - lo)) / Math.max(steepest, 0.1) > 7.5;
}
