// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Writes a small, standard ICC v2.4 display profile: primaries, tone curve and the
// calibration curves ('vcgt') that Windows and macOS load into the graphics card.

import { createHash } from 'node:crypto';
import { D50_XYZ, D65, adaptation, mulMM, rgbToXyz, xyToXYZ } from './color.js';

const s15 = (v) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(Math.round(v * 65536));
  return b;
};
const tag = (type, ...parts) => Buffer.concat([Buffer.from(type, 'latin1'), Buffer.alloc(4), ...parts]);
const xyzTag = (xyz) => tag('XYZ ', ...xyz.map(s15));
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; };
const u16 = (...vs) => { const b = Buffer.alloc(vs.length * 2); vs.forEach((v, i) => b.writeUInt16BE(v, i * 2)); return b; };

function descTag(text) {
  const ascii = Buffer.from(`${text.replace(/[^\x20-\x7e]/g, '-')}\0`, 'latin1');
  return tag('desc', u32(ascii.length), ascii, u32(0), u32(0), Buffer.alloc(2 + 1 + 67));
}

/**
 * @param {{name: string, primaries: {r:number[],g:number[],b:number[]}, gamma: number, curves: number[][], date?: Date}} o
 *   curves: three 256-entry arrays, 0..1
 */
export function buildProfile({ name, primaries, gamma, curves, date = new Date() }) {
  const chad = adaptation(xyToXYZ(D65));
  const m = mulMM(chad, rgbToXyz(primaries, D65));
  const col = (j) => xyzTag([m[0][j], m[1][j], m[2][j]]);
  const trc = tag('curv', u32(1), u16(Math.round(gamma * 256)));
  const vcgt = tag('vcgt', u32(0), u16(3, 256, 2), ...curves.map((c) => u16(...c.map((v) => Math.round(v * 65535)))));
  const tags = [
    ['desc', descTag(name)],
    ['cprt', tag('text', Buffer.from('No copyright, use freely\0', 'latin1'))],
    ['wtpt', xyzTag(xyToXYZ(D65))],
    ['chad', tag('sf32', ...chad.flat().map(s15))],
    ['rXYZ', col(0)], ['gXYZ', col(1)], ['bXYZ', col(2)],
    ['rTRC', trc], ['gTRC', trc], ['bTRC', trc],
    ['vcgt', vcgt],
  ];

  const table = Buffer.alloc(4 + tags.length * 12);
  table.writeUInt32BE(tags.length);
  const blocks = [];
  const placed = new Map();
  let offset = 128 + table.length;
  tags.forEach(([sig, data], i) => {
    if (!placed.has(data)) {
      placed.set(data, offset);
      const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
      blocks.push(padded);
      offset += padded.length;
    }
    table.write(sig, 4 + i * 12, 'latin1');
    table.writeUInt32BE(placed.get(data), 8 + i * 12);
    table.writeUInt32BE(data.length, 12 + i * 12);
  });

  const head = Buffer.alloc(128);
  head.writeUInt32BE(offset, 0);
  head.writeUInt32BE(0x02400000, 8);
  head.write('mntrRGB XYZ ', 12, 'latin1');
  [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()]
    .forEach((v, i) => head.writeUInt16BE(v, 24 + i * 2));
  head.write('acsp', 36, 'latin1');
  head.write(process.platform === 'darwin' ? 'APPL' : 'MSFT', 40, 'latin1');
  D50_XYZ.forEach((v, i) => s15(v).copy(head, 68 + i * 4));

  const icc = Buffer.concat([head, table, ...blocks]);
  // Profile ID: MD5 with the flags, intent and ID fields zeroed (they already are).
  createHash('md5').update(icc).digest().copy(icc, 84);
  return icc;
}

/** Reads the calibration curves back out of a profile (used by tests and the status page). */
export function readCurves(icc) {
  const count = icc.readUInt32BE(128);
  for (let i = 0; i < count; i++) {
    const at = 132 + i * 12;
    if (icc.toString('latin1', at, at + 4) !== 'vcgt') continue;
    const o = icc.readUInt32BE(at + 4);
    const n = icc.readUInt16BE(o + 14);
    return [0, 1, 2].map((c) => Array.from({ length: n }, (_, k) => icc.readUInt16BE(o + 18 + (c * n + k) * 2) / 65535));
  }
  return null;
}
