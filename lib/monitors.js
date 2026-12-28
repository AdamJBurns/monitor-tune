// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Which monitor this is, what it calls things, and which of its controls the app may use.

import { PRIMARIES } from './color.js';
import { ANY, FAMILIES } from './menus.js';
import { VCP } from './osd.js';

const area = ({ r, g, b }) => Math.abs((r[0] - b[0]) * (g[1] - b[1]) - (g[0] - b[0]) * (r[1] - b[1])) / 2;
const nameless = (name) => !name || /^(generic|default)|pnp/i.test(name);

/** @param {{name: string, maker?: string, primaries?: object}} display  @returns everything the pages need, as plain data */
export function describe(display) {
  const f = FAMILIES.find((x) => x.match(display)) ?? ANY;
  const { match, exact, from, asks, ...rest } = { ...ANY, ...f };
  const native = display.primaries ?? rest.primaries;
  const range = !native ? 'unknown' : area(native) / area(PRIMARIES.srgb) > 1.12 ? 'wide' : 'standard';
  const space = f.space === null ? null : { ...ANY.space, ...f.space };
  const notes = [
    // Say where the names come from when this model isn't the one they were read from.
    from && !exact.test(display.name) && `Names are from ${from}, so yours may differ slightly.`,
    !space && range === 'wide' && 'Its manual lists no sRGB mode, so colours stay stronger than most apps expect. White and greys are still corrected.',
  ].filter(Boolean);
  return {
    ...rest,
    word: f.word ?? (nameless(display.name) ? 'monitor' : display.name),
    menu: { ...ANY.menu, ...f.menu },
    space,
    known: f !== ANY,
    source: notes.join(' ') || null,
    native, range,
    // True colours are learned from the full range, then checked in the sRGB mode, so it takes both.
    learns: range === 'wide' && Boolean(space),
    asks: asks.filter((a) => a.id !== 'space' || range !== 'standard'),
  };
}

/**
 * Which controls the app may read and write. A control counts only if the monitor answered for it, and
 * controls whose numbers differ between makes only on monitors where they were checked.
 * @param {{tops: object, caps: Map}|null} probe
 */
export function controls(device, probe) {
  const all = Object.fromEntries(Object.entries(VCP).map(([name, code]) => [name, { code, top: 100 }]));
  if (device.checked) return all;
  if (!probe) return {};
  const usable = {};
  for (const [name, { code }] of Object.entries(all)) {
    if (name === 'gamma' || name === 'saturation') continue;
    const top = probe.tops[code]; // some monitors answer 0 for controls they don't have
    if (top === undefined || (!top && name !== 'colorTemp')) continue;
    if (probe.caps.size && !probe.caps.has(code)) continue;
    usable[name] = { code, top: top || 100 };
  }
  return usable;
}

const USER = [11, 12, 13]; // User 1, 2 and 3 in the standard
/** The colour-temperature code that unlocks red, green and blue, if the monitor lists a standard one. */
export const userTempFor = (device, probe) => device.userTemp ?? USER.find((v) => probe?.caps.get(VCP.colorTemp)?.includes(v)) ?? null;
