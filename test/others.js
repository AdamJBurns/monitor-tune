// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Pretend monitors from other makers, each awkward in a different way.
import { PRIMARIES } from '../lib/color.js';

export const CAPS = '(prot(monitor)type(LCD)cmds(01 02 03 07 0C E3 F3)vcp(02 04 05 08 10 12 14(05 08 0B) 16 18 1A 52 60(0F 11 12) AC B2 DF)mccs_ver(2.1))';

export const OTHERS = {
  lcd: {
    name: 'WIDE 27', maker: 'XYZ', primaries: { r: [0.68, 0.31], g: [0.26, 0.68], b: [0.15, 0.055] }, caps: CAPS, missing: ['gamma', 'saturation'],
    monitor: { primaries: { r: [0.68, 0.31], g: [0.26, 0.68], b: [0.15, 0.055] }, neutral: 50, gain: [50, 50, 50], native: [0.93, 1, 0.9], gamma: [2.3, 2.25, 2.35], bump: 0.02, brightness: 75, light: [60, 2.4], space: 'srgb', gainPower: 1.2, wideMode: { gamma: [2.05, 2.1, 2.0], native: [0.95, 0.97, 1], brightness: 90 } },
  },
  office: {
    name: 'OFFICE/24', maker: 'XYZ', primaries: PRIMARIES.srgb, caps: CAPS.replace('14(05 08 0B)', '14(01 02)'), missing: ['gamma', 'saturation', 'colorTemp'],
    monitor: { primaries: PRIMARIES.srgb, neutral: 100, native: [1, 0.96, 0.88], gamma: [2.1, 2.15, 2.25], brightness: 40, light: [50, 2], space: 'wide' },
  },
  locked: {
    name: 'LOCKED 32', maker: 'XYZ', primaries: PRIMARIES.srgb, caps: CAPS, missing: ['gamma', 'saturation'], locked: ['red', 'green', 'blue', 'colorTemp'],
    monitor: { primaries: PRIMARIES.srgb, native: [1, 0.95, 0.88], brightness: 40, space: 'wide' },
  },
  none: {
    name: 'Generic PnP Monitor', maker: null, primaries: PRIMARIES.srgb, dead: true,
    monitor: { primaries: PRIMARIES.srgb, neutral: 50, gain: [50, 50, 50], native: [1, 0.95, 0.88], brightness: 40, space: 'wide', gainPower: 1.1 },
  },
  user: {
    name: 'USER 27', maker: 'XYZ', primaries: PRIMARIES.srgb, caps: CAPS, missing: ['gamma', 'saturation'],
    monitor: { primaries: PRIMARIES.srgb, neutral: 50, gain: [50, 50, 50], native: [0.9, 1, 0.95], brightness: 60, space: 'wide', gainPower: 1.3 },
  },
  pretends: {
    name: 'PRETENDS 27', maker: 'XYZ', primaries: PRIMARIES.srgb, caps: CAPS, missing: ['gamma', 'saturation', 'colorTemp'], pretends: ['red', 'green', 'blue'],
    monitor: { primaries: PRIMARIES.srgb, native: [1, 0.95, 0.88], brightness: 40, space: 'wide' },
  },
  stale: {
    name: 'STALE 27', maker: 'XYZ', primaries: PRIMARIES.srgb, caps: CAPS, missing: ['gamma', 'saturation', 'colorTemp'], stale: ['red', 'green', 'blue', 'brightness'],
    monitor: { primaries: PRIMARIES.srgb, native: [1, 0.95, 0.88], brightness: 40, space: 'wide' },
  },
  // A real range: LG says red, green and blue still work in its sRGB mode.
  lg: {
    name: 'LG ULTRAGEAR+', maker: 'GSM', primaries: { r: [0.68, 0.31], g: [0.26, 0.68], b: [0.15, 0.055] }, caps: CAPS, missing: ['gamma', 'saturation'],
    monitor: { primaries: { r: [0.68, 0.31], g: [0.26, 0.68], b: [0.15, 0.055] }, neutral: 50, gain: [50, 50, 50], native: [0.95, 1, 0.9], brightness: 60, space: 'srgb', fault: { green: 0.14 } },
  },
  // A real range whose manual lists no sRGB mode.
  noSrgb: {
    name: 'SDMU27M90*30', maker: 'SNY', primaries: { r: [0.68, 0.31], g: [0.26, 0.68], b: [0.15, 0.055] }, caps: CAPS, missing: ['gamma', 'saturation'],
    monitor: { primaries: { r: [0.68, 0.31], g: [0.26, 0.68], b: [0.15, 0.055] }, neutral: 50, gain: [50, 50, 50], native: [0.95, 1, 0.9], gamma: [2.3, 2.25, 2.35], brightness: 60, space: 'wide' },
  },
};
