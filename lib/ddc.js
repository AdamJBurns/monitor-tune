// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// What a monitor says about itself: the controls it accepts over the cable, and who made it.

/** Reads "(prot(monitor)…vcp(02 10 12 14(05 08 0B) 16)mccs_ver(2.2))" into code -> allowed values (null = a range). */
export function parseCapabilities(text) {
  const codes = new Map();
  const at = typeof text === 'string' ? text.search(/vcp\s*\(/i) : -1;
  if (at < 0) return codes;
  let depth = 0, last = null;
  for (const [token] of text.slice(text.indexOf('(', at)).matchAll(/[()]|[0-9a-f]{2}/gi)) {
    if (token === '(') { depth++; if (depth === 2 && last !== null) codes.set(last, []); }
    else if (token === ')') { depth--; if (depth === 0) break; }
    else if (depth === 1) { last = parseInt(token, 16); codes.set(last, null); }
    else if (depth === 2 && last !== null) codes.get(last).push(parseInt(token, 16));
  }
  return codes;
}

/** The three-letter maker code every monitor carries (EDID bytes 8-9): AUS, GSM, DEL… */
export function makerFromEdid(e) {
  if (!e || e.length < 128) return null;
  const v = (e[8] << 8) | e[9];
  const letters = [(v >> 10) & 31, (v >> 5) & 31, v & 31];
  return letters.every((n) => n >= 1 && n <= 26) ? String.fromCharCode(...letters.map((n) => n + 64)) : null;
}
