// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Pretend displays and a pretend phone, wired to the real server.
import { request } from 'node:https';
import { SimMonitor, SimCamera } from './sim.js';
import { mulMV, srgbEncode } from '../lib/color.js';
import { areaStats, lumaCells } from '../public/sampling.js';
import { VCP } from '../lib/osd.js';

const ramp16 = (curves) => curves.flat().map((v) => Math.round(v * 65535));
const IDENTITY = ramp16([0, 1, 2].map(() => Array.from({ length: 256 }, (_, i) => i / 255)));

export class SimDisplays {
  kind = 'windows';
  canReadMonitor = true;
  encodePatch = (v) => v;
  /**
   * Two ROGs, unless `other` describes a different main monitor:
   * { name, maker, primaries, monitor: SimMonitor options, extra, tops, caps, locked: names it ignores, pretends: names it ignores but reports as changed, stale: names it changes but reports as before, missing: names it lacks, dead: no control at all }
   */
  constructor(other = null) {
    this.other = other;
    this.log = [];
    this.mons = {
      A: new SimMonitor({ gamma: [2.38, 2.3, 2.22], native: [1, 0.95, 0.9], brightness: 30, space: 'srgb', saturation: 75 }),
      B: new SimMonitor({ gamma: [2.2, 2.2, 2.2], bump: 0, brightness: 70, space: 'srgb' }),
    };
    this.extra = { A: { temp: 5, gamma: 120, saturation: 75, contrast: 80 }, B: { temp: 5, gamma: 120, saturation: 50, contrast: 80 } };
    this.ramps = { A: IDENTITY.map((v) => Math.round((v / 65535) ** 1.4 * 65535)), B: IDENTITY };
    this.profiles = { A: 'Old.icc', B: null };
    if (other) {
      this.mons.A = new SimMonitor(other.monitor);
      this.extra.A = { temp: 5, gamma: 120, saturation: 50, contrast: 70, ...other.extra };
    }
    for (const id of ['A', 'B']) this.loadRamp(id);
  }
  loadRamp(id) { this.mons[id].ramp = [0, 1, 2].map((c) => this.ramps[id].slice(c * 256, c * 256 + 256).map((v) => v / 65535)); }
  async list() {
    const d = (id, x, primary) => ({ id, name: 'PG27UCDM', monitorId: id, x, y: 0, width: 3840, height: 2160, primary, hdr: false, autoColor: false, primaries: null, profile: this.profiles[id], ...(id === 'A' && this.other ? { name: this.other.name, maker: this.other.maker, primaries: this.other.primaries } : {}) });
    return { displays: [d('B', -3840, false), d('A', 0, true)], nightLight: false, loadsAtLogin: true, otherTools: ['TruHu Desktop'] };
  }
  async probe(id, codes) {
    this.probed = id;
    const now = await this.readMonitor(id, codes), tops = {};
    for (const c of Object.keys(now)) if (now[c] !== undefined) tops[c] = this.other?.tops?.[c] ?? 100;
    return { tops, caps: this.other?.caps ?? null };
  }
  async readMonitor(id, codes) {
    const o = id === 'A' ? this.other : null;
    if (o?.dead) throw new Error('Windows can\'t reach the monitor\'s controls');
    const m = this.mons[id], e = this.extra[id];
    const all = { [VCP.brightness]: m.brightness, [VCP.contrast]: e.contrast, [VCP.colorTemp]: e.temp, [VCP.red]: m.gain[0], [VCP.green]: m.gain[1], [VCP.blue]: m.gain[2], [VCP.gamma]: e.gamma, [VCP.saturation]: e.saturation };
    for (const name of o?.missing ?? []) delete all[VCP[name]];
    if (o) for (const [code, value] of Object.entries(o.reports ?? {})) if (code in all) all[code] = value;
    return Object.fromEntries(codes.filter((c) => c in all).map((c) => [c, all[c]]));
  }
  async writeMonitor(id, code, value) {
    this.log.push([id, code, value]);
    const o = id === 'A' ? this.other : null;
    if (o?.dead) throw new Error('The monitor refused that change');
    if ([...(o?.locked ?? []), ...(o?.missing ?? [])].some((n) => VCP[n] === code)) return true; // says yes, does nothing
    if (o?.pretends?.some((n) => VCP[n] === code)) { (o.reports ??= {})[code] = value; return true; }
    if (o?.stale?.some((n) => VCP[n] === code)) { o.reports ??= {}; o.reports[code] ??= (await this.readMonitor(id, [code]))[code]; }
    const m = this.mons[id], e = this.extra[id];
    if (code === VCP.brightness) m.brightness = value;
    if (code === VCP.colorTemp) e.temp = value;
    if (code === VCP.saturation) { e.saturation = value; m.saturation = value; }
    if (code === VCP.contrast) e.contrast = value;
    if (code === VCP.gamma) { m.gamma = m.gamma.map((g) => g + (value - e.gamma) / 100); e.gamma = value; }
    const c = [VCP.red, VCP.green, VCP.blue].indexOf(code);
    if (c >= 0) m.gain = m.gain.map((g, i) => (i === c ? value : g));
    return true;
  }
  async getRamp(id) { return this.ramps[id]; }
  async setRamp(id, ramp) { this.ramps[id] = ramp; this.loadRamp(id); return true; }
  setCurves(id, curves) { return this.setRamp(id, ramp16(curves)); }
  async installProfile(d, path) { this.profiles[d.id] = path.split(/[\\/]/).pop(); return this.profiles[d.id]; }
  async restoreProfile(d, previous) { this.profiles[d.id] = previous; }
}

/** What the camera would see: 8-bit colours for the areas of the picture. */
export class Scene {
  /** `lag` makes the camera show what was on screen that many milliseconds ago. */
  constructor(displays, session, { seed = 4, lag = 0 } = {}) {
    Object.assign(this, { displays, session, lag, cam: new SimCamera({ seed }) });
    this.pose = 'ok';
    this.moves = 0;
    this.guides = [];
    this.past = [{ at: 0, stage: session.state.stage }];
    session.on('change', () => {
      if (session.state.stage !== this.past.at(-1).stage) this.past.push({ at: performance.now(), stage: session.state.stage });
      if (this.past.length > 50) this.past.shift();
    });
  }
  /** Someone bumps the phone: everything shifts, then it is still again. */
  knock(ms = 60) { this.pose = 'settling'; this.moves++; setTimeout(() => { this.pose = 'ok'; }, ms); }
  /** The camera loses focus for a while: no usable readings until it is sharp again. */
  soften(ms = 60) { this.pose = 'focus'; this.moves++; setTimeout(() => { this.pose = 'ok'; }, ms); }
  get seen() { return this.past.findLast((p) => p.at <= performance.now() - this.lag)?.stage ?? this.past[0].stage; }
  colours() {
    const { target, white, step } = this.session.state;
    const stage = this.seen;
    const mon = this.displays.mons[target], ref = this.displays.mons[target === 'A' ? 'B' : 'A'];
    const full = { type: 'solid', rgb: [1, 1, 1] };
    const split = stage.kind === 'split';
    const areas = split
      ? [{ x: 0.08, w: 0.42, xyz: mon.xyz(stage.left), shade: 1 }, { x: 0.5, w: 0.42, xyz: mon.xyz(stage.right), shade: 0.91 }]
      : [{ x: 0.06, w: 0.38, xyz: mon.xyz(stage.fill ?? { type: 'solid', rgb: step === 'greys' ? [0.5, 0.5, 0.5] : white.code }), shade: 1 }, { x: 0.54, w: 0.38, xyz: ref.xyz(stage.ref ?? full), shade: 1 }];
    const lin = areas.map((a) => mulMV(this.cam.m, a.xyz));
    const mean = Math.max(1e-4, (lin[0][1] + lin[1][1]) / 2);
    const exposure = (0.27 * (1 + 0.05 * this.cam.n())) / mean;
    const wb = [1 + 0.05 * this.cam.n(), 1, 1 + 0.05 * this.cam.n()];
    return areas.map((a, i) => ({ x: a.x, w: a.w, y: 0.15, h: 0.7, lin: lin[i].map((v, c) => v * exposure * wb[c] * a.shade) }));
  }
  byte(v) { const e = srgbEncode(Math.min(1, Math.max(0, v))); return Math.max(0, Math.min(255, Math.round((e + 0.12 * (e - 0.5) * e * (1 - e) * 4) * 255 + 1.2 * this.cam.n()))); }
  /** `areas` is one camera frame; pass the same one to read several places from it. */
  pixels(cols, rows, at, areas = this.colours()) {
    const data = new Uint8ClampedArray(cols * rows * 4);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const [fx, fy] = at(x, y);
      const a = areas.find((r) => fx >= r.x && fx < r.x + r.w && fy >= r.y && fy < r.y + r.h);
      for (let c = 0; c < 3; c++) data[(y * cols + x) * 4 + c] = this.byte(a ? a.lin[c] : 0.004);
    }
    return data;
  }
}

export function simPhone(links, scene) {
  let next = { seq: 0, look: null, rois: null, grid: false }, on = true;
  const url = new URL(links.phone.replace(/\/phone$/, '/api/phone'));
  const post = (body) => new Promise((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port: url.port, path: url.pathname, method: 'POST', rejectUnauthorized: false, headers: { 'content-type': 'application/json' } }, (res) => {
      let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => { try { resolve(JSON.parse(t)); } catch (e) { reject(e); } });
    });
    r.on('error', reject); r.end(JSON.stringify(body));
  });
  (async () => {
    while (on) {
      const { seq, look, rois, grid } = next;
      const body = { seq, info: { width: 1920, height: 1080 } };
      if (grid) body.grid = { cols: 96, rows: 54, cells: lumaCells(scene.pixels(96, 54, (x, y) => [(x + 0.5) / 96, (y + 0.5) / 54])) };
      else if (rois) {
        const frame = scene.colours();
        const read = ([rx, ry, rw, rh]) => areaStats(scene.pixels(24, 24, (x, y) => [rx + (rw * (x + 0.5)) / 24, ry + (rh * (y + 0.5)) / 24], frame), 24, 24);
        body.areas = { L: read(rois.L), R: read(rois.R) };
      } else if (look) {
        // The corner marks tell the real phone where these areas are.
        const frame = scene.colours();
        const read = (a) => areaStats(scene.pixels(24, 24, () => [a.x + a.w / 2, a.y + a.h / 2], frame), 24, 24);
        const there = scene.pose !== 'find';
        Object.assign(body, { pose: scene.pose, moves: scene.moves, seen: { desk: there, ref: there && look === 'side' } });
        if (there && scene.pose !== 'focus') body.areas = { L: read(frame[0]), R: read(frame[1]) };
        if (scene.pose === 'settling') body.areas = { L: body.areas.R, R: body.areas.L }; // garbage while it moves
      }
      next = await post(body).catch(() => next);
      if (next.guide) scene.guides.push(next.guide); // what the phone's screen showed
      await new Promise((r) => setImmediate(r));
    }
  })();
  return () => { on = false; };
}
