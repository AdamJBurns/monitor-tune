// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Turns camera pixels into a few numbers. Shared by the phone page and the tests.

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** Average linear RGB of an area, how uneven it is, how much is blown out, and how speckled neighbouring pixels are. */
export function areaStats(data, width, height) {
  const block = Array.from({ length: 9 }, () => [0, 0]);
  let r = 0, g = 0, b = 0, clipped = 0, speckle = 0;
  for (let y = 0; y < height; y++) {
    const by = Math.min(2, Math.floor((y * 3) / height)) * 3;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lg = LINEAR[data[i + 1]];
      r += LINEAR[data[i]];
      g += lg;
      b += LINEAR[data[i + 2]];
      if (x > 0 && x < width - 1) speckle += Math.abs(2 * lg - LINEAR[data[i - 3]] - LINEAR[data[i + 5]]);
      if (data[i] > 251 || data[i + 1] > 251 || data[i + 2] > 251) clipped++;
      const cell = block[by + Math.min(2, Math.floor((x * 3) / width))];
      cell[0] += lg;
      cell[1]++;
    }
  }
  const n = width * height;
  const means = block.map(([sum, count]) => sum / Math.max(1, count));
  // Compare thirds, not pixels, so the fine dot pattern doesn't count as unevenness.
  return { rgb: [r / n, g / n, b / n], uneven: (Math.max(...means) - Math.min(...means)) / Math.max(g / n, 1e-4), clipped: clipped / n, grain: speckle / (2 * height * Math.max(1, width - 2)) / Math.max(g / n, 1e-4) };
}

/** Brightness of each pixel of an already shrunken frame. */
export function lumaCells(data) {
  const cells = [];
  for (let i = 0; i < data.length; i += 4) cells.push(+(0.25 * LINEAR[data[i]] + 0.65 * LINEAR[data[i + 1]] + 0.1 * LINEAR[data[i + 2]]).toFixed(4));
  return cells;
}
