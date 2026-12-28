// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// The calibration session: one state object the PC screen draws, plus the actions its buttons call.

import { EventEmitter } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { PRIMARIES, rgbToXyz } from './color.js';
import { Engine, MeasureError, MovedError, buildCurves, solid, tooClose } from './engine.js';
import { guide } from '../public/guide.js';
import { COLOURS, COLOUR_OK, ColourMatcher, SaturationModel, colourAdvice, MODE_DOUBT } from './colours.js';
import { averageGrids, findRegion } from './locate.js';
import { PhoneLink, averageAreas } from './phone.js';
import { buildProfile } from './icc.js';
import { isIdentity } from './windows.js';
import { parseCapabilities } from './ddc.js';
import { controls, describe, userTempFor } from './monitors.js';
import {
  BrightnessModel, COLOR_TEMP, GainModel, VCP, gammaFromVcp, suggestGamma, suggestWhite, vcpFromGamma,
} from './osd.js';

const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(signal.reason); }, { once: true });
});
const STEPS = ['phone', 'ready', 'white', 'greys', 'colours', 'result'];
const IDENTITY = [0, 1, 2].map(() => Array.from({ length: 256 }, (_, i) => i / 255));
const WHITE = [1, 1, 1];
const AUTO_TURNS = 10;
const plain = (v) => String(v);
const MENU = {
  brightness: ['Brightness', plain], contrast: ['Contrast', plain], saturation: ['Saturation', plain],
  red: ['Red', plain], green: ['Green', plain], blue: ['Blue', plain],
  colorTemp: ['Color Temp.', (v) => COLOR_TEMP[v] ?? plain(v)], gamma: ['Gamma', (v) => gammaFromVcp(v).toFixed(1)],
};
const COVERED = 'Something is over the test area, probably the monitor’s menu. Reading resumes when it closes.';
class Cancelled extends Error {}

export class Session extends EventEmitter {
  /**
   * @param {{displays: object, dataDir: string, profileDir: string, settleMs?: number, pace?: number, openWindows?: boolean}} o
   */
  constructor({ displays, dataDir, profileDir, settleMs = 450, pace = 1, openWindows = true }) {
    super();
    this.displays = displays;
    this.dataDir = dataDir;
    this.profileDir = profileDir;
    this.settleMs = settleMs; // shortest wait; raised to suit the phone once its lag is known
    this.settle = settleMs;
    this.pace = pace; // tests shrink the waits for the monitor to react
    this.openWindows = openWindows;
    this.backupFile = join(dataDir, 'before-tuning.json');
    this.phone = new PhoneLink(() => this.changed());
    this.surfaces = { desk: 0, ref: 0 };
    this.refSeen = 0;
    this.stageSeq = 0;
    this.engine = new Engine({ capture: (stage, opts) => this.capture(stage, opts), recover: () => this.reposition() });
    this.confirmed = new Set();
    this.device = describe({ name: '' });
    this.controls = {}; // what this monitor lets the PC read and set
    this.probes = {};
    this.menuAtStart = {}; // each monitor's menu values as we found them
    this.sent = {}; // which of each monitor's controls we have written
    this.assumed = {}; // values the camera saw take effect although the monitor still reports the old ones
    this.trimBase = WHITE;
    this.autoTurns = 0; // changes the app may still make in this step
    this.state = {
      platform: displays.kind,
      step: 'phone',
      displays: [],
      target: null,
      monitor: null, // last values read from the monitor's own menu
      goal: 'everyday',
      gamma: 2.2,
      refKind: null,
      checks: [],
      stage: { seq: 0, kind: 'idle' },
      busy: null,
      error: null,
      white: { phase: 'idle', code: WHITE, trim: { warm: 0, tint: 0 }, live: null, note: null },
      greys: null,
      colours: { phase: 'idle' },
      auto: true, // change the monitor's menu for the user while measuring
      did: null, // the last change the app made to the monitor
      canForce: false, // offer to measure although the phone's position isn't ideal
      result: null,
      links: {},
    };
  }

  // ---------- state ----------
  changed() {
    this.phone.guide = guide(this.view());
    this.emit('change');
  }
  set(patch) { Object.assign(this.state, patch); this.changed(); }
  view() {
    return { ...this.state, device: this.device, twin: this.twin ? { label: this.twin.label, same: this.twin.name === this.target?.name } : null, canAuto: this.canAuto, adjusting: this.autoOn && this.autoTurns > 0, phone: { connected: this.phone.connected, info: this.phone.info, advice: this.phone.advice }, refConnected: Date.now() - this.refSeen < 3000 };
  }
  get canAuto() { return !!this.displays.canReadMonitor && this.state.monitor?.brightness !== undefined; }
  get autoOn() { return this.state.auto && this.canAuto; }
  get target() { return this.state.displays.find((d) => d.id === this.state.target); }
  /** The other screen to compare with: the same model if there is one. */
  get twin() { const rest = this.state.displays.filter((d) => d.id !== this.state.target); return rest.find((d) => d.name === this.target?.name) ?? rest[0]; }
  get primaries() { return this.state.goal === 'everyday' && this.device.space ? PRIMARIES.srgb : (this.device.native ?? PRIMARIES.srgb); }
  get matrix() { return rgbToXyz(this.primaries); }
  /**
   * The person has put this monitor in an sRGB mode. On many makes that is one choice in the same list as
   * the user colours, so writing colour settings could silently leave it. Then only software corrects colour.
   */
  get guarded() { return !this.device.checked && this.state.goal === 'everyday' && this.device.range !== 'standard' && Boolean(this.device.space); }
  get userTemp() { return this.guarded ? null : this.device.userTemp; }

  async init() {
    await this.refresh();
    const pick = this.state.displays.find((d) => d.known && d.primary) ?? this.state.displays.find((d) => d.known) ?? this.state.displays.find((d) => d.primary) ?? this.state.displays[0];
    if (pick) await this.selectDisplay(pick.id, false);
    await this.undoInterrupted();
    setInterval(() => {
      const now = Date.now() - this.refSeen < 3000;
      if (now !== this.refWas) { this.refWas = now; this.changed(); }
    }, 1000).unref();
  }

  async refresh() {
    const info = await this.displays.list();
    this.system = info;
    this.state.displays = info.displays.map((d) => {
      // Two of the same model are told apart by where they stand.
      const alike = info.displays.filter((o) => o.name === d.name).sort((a, b) => a.x - b.x), n = alike.indexOf(d);
      const place = { 1: [''], 2: ['Left', 'Right'], 3: ['Left', 'Middle', 'Right'] }[alike.length]?.[n] ?? `#${n + 1}`;
      const { word, known } = describe(d);
      return { ...d, known, label: place ? `${place} ${word}` : word === 'monitor' ? 'This monitor' : word };
    });
    // Someone may just have switched on control from the PC in the monitor's menu.
    if (this.state.target && !Object.keys(this.controls).length) await this.learnControls(this.state.target);
    await this.readMonitor().catch(() => {});
    this.updateChecks();
    this.changed();
  }

  /** Ask the monitor, once, which controls it accepts and how far they go. */
  async learnControls(id) {
    if (!this.probes[id] && !this.device.checked && this.displays.canReadMonitor) {
      const said = await this.displays.probe?.(id, Object.values(VCP)).catch(() => null);
      if (Object.keys(said?.tops ?? {}).length) this.probes[id] = { tops: said.tops, caps: parseCapabilities(said.caps) };
    }
    this.controls = controls(this.device, this.probes[id] ?? null);
    this.device.userTemp = userTempFor(this.device, this.probes[id] ?? null);
  }
  top(name) { return this.controls[name]?.top ?? 100; }

  async readMonitor(codes = Object.values(VCP)) {
    if (!this.displays.canReadMonitor || !this.state.target) return null;
    const allowed = new Set(Object.values(this.controls).map((c) => c.code));
    codes = codes.filter((c) => allowed.has(c));
    if (!codes.length) return this.state.monitor;
    const v = await this.displays.readMonitor(this.state.target, codes);
    const m = { ...(this.state.monitor ?? {}) };
    for (const [name, code] of Object.entries(VCP)) if (v[code] !== undefined) m[name] = v[code];
    this.state.monitor = Object.keys(m).length ? m : null;
    return this.state.monitor;
  }

  /** Change one of the monitor's own settings, and say so on both screens. */
  async setMenu(name, value) {
    const was = this.state.monitor?.[name];
    // Some monitors keep reporting the old value, so remember what was sent when putting things back.
    (this.sent[this.state.target] ??= new Set()).add(name);
    this.rememberSent();
    await this.displays.writeMonitor(this.state.target, VCP[name], value);
    const [label, show] = MENU[name];
    this.set({ did: `${label} ${was === undefined ? '' : `${show(was)} → `}${show(value)}` });
  }
  /** Let the app make the changes, or hand the menu back to the user. */
  setAuto(on) {
    this.state.auto = !!on;
    this.autoTurns = this.task ? AUTO_TURNS : 0;
    if (this.state.colours.phase === 'live') this.state.colours.note = null;
    this.updateChecks();
    this.changed();
  }

  // ---------- backup of what the user had ----------
  readBackup() { try { return JSON.parse(readFileSync(this.backupFile, 'utf8')); } catch { return {}; } }
  writeBackup(b) { mkdirSync(this.dataDir, { recursive: true }); writeFileSync(this.backupFile, JSON.stringify(b)); }

  /** Remember the current curves and profile, once, before touching anything. */
  async rememberBefore() {
    const b = this.readBackup();
    const d = this.target;
    // A finished run that wasn't kept leaves nothing of ours behind, so take a fresh copy.
    if (!b[d.id] || (!b[d.id].kept && !b[d.id].open)) b[d.id] = { profile: d.profile ?? null, ramp: await this.displays.getRamp(d.id), menu: this.menuAtStart[d.id] ?? null };
    b[d.id].open = true;
    this.writeBackup(b);
    this.rememberSent();
  }
  rememberSent() {
    const id = this.state.target, b = this.readBackup();
    if (!b[id] || !this.sent[id]) return;
    b[id].sent = [...new Set([...(b[id].sent ?? []), ...this.sent[id]])];
    this.writeBackup(b);
  }

  async clearCurves() {
    await this.rememberBefore();
    await this.displays.setCurves(this.state.target, IDENTITY);
    this.touched = true;
  }

  /** Curves to show when we are not measuring: the kept result if there is one, else the original. */
  async settleCurves(id = this.state.target) {
    const b = this.readBackup();
    const entry = b[id];
    if (!entry?.open) return;
    await this.displays.setRamp(id, entry.kept ?? entry.ramp);
    entry.open = false;
    this.writeBackup(b);
    this.touched = false;
  }

  /** If the app was closed mid-measurement, put the screen back the way it was. */
  async undoInterrupted() {
    for (const [id, entry] of Object.entries(this.readBackup())) {
      if (entry.open && this.state.displays.some((d) => d.id === id)) await this.settleCurves(id).catch(() => {});
    }
  }

  // ---------- checks ----------
  updateChecks() {
    const s = this.state, sys = this.system ?? {}, d = this.target, m = s.monitor;
    if (!d) return;
    const auto = (id, ok, label, detail, extra = {}) => ({ id, ok, label, detail, auto: true, ...extra });
    const ask = (id, label, detail, path) => ({ id, ok: this.confirmed.has(id), label, detail, path, auto: false });
    const { menu, space, asks, set } = this.device;
    const checks = [];
    if (s.platform === 'windows') {
      checks.push(auto('hdr', !d.hdr, 'HDR off', d.hdr ? 'Windows Settings › System › Display › HDR. HDR bypasses the monitor’s colour controls.' : null));
      if (d.autoColor) checks.push(auto('autoColor', false, 'Automatic colour management off', 'Windows Settings › System › Display › Colour profile. It would fight the correction.'));
      if (sys.nightLight !== null && sys.nightLight !== undefined) checks.push(auto('nightLight', !sys.nightLight, 'Night light off', sys.nightLight ? 'Windows Settings › System › Display › Night light.' : null));
      if (sys.otherTools?.length) checks.push(auto('otherTools', false, `Close ${sys.otherTools.join(', ')}`, 'Other calibration tools can overwrite the correction while the app is measuring.'));
      if (s.existing) checks.push(auto('existing', true, 'Old correction found', s.existing));
    } else {
      checks.push(ask('macProfile', 'Colour profile set to “sRGB IEC61966-2.1”', 'System Settings › Displays › Colour profile. Turn off HDR, True Tone and Night Shift too.'));
    }
    const everyday = s.goal === 'everyday';
    for (const a of asks) {
      if (a.goal && a.goal !== s.goal) continue;
      if (a.id !== 'space') checks.push(ask(a.id, a.label, a.detail, a.path));
      else checks.push(ask('colorSpace', everyday ? space.srgb : space.wide, everyday ? 'Most Windows apps assume sRGB, so this stops colours looking neon.' : 'Full range, for colour-managed apps such as Photoshop and Resolve. Other apps will look over-saturated.', space.path));
    }
    if (m) {
      const want = vcpFromGamma(s.gamma);
      if (m.gamma !== undefined) checks.push(auto('gamma', m.gamma === want || !!s.greys, s.gamma.toFixed(1), `Monitor says ${gammaFromVcp(m.gamma).toFixed(1)}`, { path: menu.gamma, set: want }));
      for (const name of ['saturation', 'contrast']) if (m[name] !== undefined && set[name] !== undefined) checks.push(auto(name, m[name] === set[name], `${set[name]}`, `Monitor says ${m[name]}`, { path: menu[name], set: set[name] }));
    }
    const { gammaNumbers, gammaNote, known, ddc } = this.device;
    // sRGB modes often lock Gamma, and software corrects greys anyway, so ask only when it matters.
    if (m?.gamma === undefined && menu.gamma && (!this.guarded || gammaNote)) {
      checks.push(ask('gamma', gammaNumbers ? s.gamma.toFixed(1) : 'Its default', gammaNote ?? (known ? null : 'Skip this if your monitor has no Gamma option. The app corrects greys either way.'), menu.gamma));
    }
    for (const name of ['saturation', 'contrast']) if (menu[name] && (m?.[name] === undefined || set[name] === undefined)) checks.push(ask(name, set[name] === undefined ? 'Its default' : `${set[name]}`, null, menu[name]));
    if (this.displays.canReadMonitor && !this.canAuto) checks.push({ ...ask('ddc', 'On', 'Optional. It lets the app change Brightness and other settings for you. If you find it, switch it on, then press Check again.', ddc), ok: true });
    s.checks = checks;
  }

  // ---------- screens and camera ----------
  ack(surface, seq) {
    if (surface === 'ref') this.refSeen = Date.now();
    this.surfaces[surface] = Math.max(this.surfaces[surface], Number(seq) || 0);
    this.emit('painted');
  }

  async show(stage, signal = this.task?.signal) {
    const seq = ++this.stageSeq;
    this.set({ stage: { ...stage, seq } });
    const need = stage.ref ? ['desk', 'ref'] : ['desk'];
    const ready = () => need.every((s) => this.surfaces[s] >= seq);
    if (ready()) return;
    await new Promise((resolve, reject) => {
      const finish = (f, v) => { clearTimeout(timer); this.off('painted', check); signal?.removeEventListener('abort', stop); f(v); };
      const check = () => ready() && finish(resolve);
      const stop = () => finish(reject, signal.reason);
      const timer = setTimeout(() => finish(reject, new MeasureError(
        this.surfaces.desk < seq ? 'This window stopped responding. Keep it open and in front while measuring.' : 'The reference screen isn’t answering. Reopen its page and keep it visible.')), 6000);
      this.on('painted', check);
      signal?.addEventListener('abort', stop, { once: true });
    });
  }

  /** Ask the phone to look at the right screens, so it can coach the user before anything starts. */
  aim() {
    const { step, refKind } = this.state;
    this.phone.look = step === 'white' ? (refKind && refKind !== 'none' ? 'side' : null) : step === 'greys' || step === 'colours' ? 'split' : null;
  }

  /** Waits until the phone is happy with its own position. */
  async inPosition() {
    const signal = this.task?.signal;
    const since = Date.now();
    let gone = 0;
    try {
      while (!(this.phone.connected && this.phone.pose === 'ok' && this.phone.tracked)) {
        signal?.throwIfAborted();
        if (this.force) return;
        gone = this.phone.connected ? 0 : gone || Date.now();
        if (gone && Date.now() - gone > 20000) throw new MeasureError('The phone stopped answering. Open its page again, tap Start camera, then start this step again.');
        if (!this.state.canForce && Date.now() - since > 20000) this.set({ canForce: true });
        await sleep(60, signal);
      }
    } finally {
      if (this.state.canForce) this.set({ canForce: false });
    }
  }
  /** The user is happy with a position the app isn't. */
  measureAnyway() { this.force = true; }

  /** After a knock: wait for the phone to settle, then carry on from there. */
  async reposition() {
    if (this.phone.rois || this.force) return this.locate();
    this.liveKey = null;
    await this.inPosition();
    this.anchor = this.phone.moves;
  }

  async capture(stage, { live = false } = {}) {
    const same = live && this.liveKey === JSON.stringify(stage);
    if (!same) {
      await this.show(stage);
      await sleep(this.settle, this.task?.signal);
      this.liveKey = JSON.stringify(stage);
    }
    const reading = averageAreas(await this.phone.collect('areas', live ? 4 : 6, this.task?.signal));
    const { L, R } = reading;
    const watched = !this.phone.rois && !this.force;
    if (watched && this.phone.moves !== this.anchor) {
      if (!live) throw new MovedError('The phone moved.');
      await this.reposition();
      return this.capture(stage, { live });
    }
    if (L.clipped > 0.05 || R.clipped > 0.05) {
      throw Object.assign(new MovedError('The picture is too bright for the camera. Move the phone closer so the screen fills more of the picture.'), { bright: true });
    }
    if (tooClose(stage, reading)) throw new MeasureError('The phone is close enough to see single pixels, which spoils the reading. Move it back a little, then start again.');
    if (L.uneven > 0.6 || R.uneven > 0.6 || Math.min(L.rgb[1], R.rgb[1]) < 0.002) {
      throw new MovedError('Something is covering the test area.');
    }
    return reading;
  }

  async grid(stage) {
    await this.show(stage);
    await sleep(Math.max(this.settle, 900 * this.pace), this.task?.signal);
    const grids = await this.phone.collect('grid', 3, this.task?.signal);
    return { cols: grids[0].cols, rows: grids[0].rows, cells: averageGrids(grids.map((g) => g.cells)) };
  }

  /** Get the phone into position, then time how quickly it sees changes. */
  async locate() {
    const side = this.locating === 'side';
    const on = solid(WHITE), dim = solid([0.5, 0.5, 0.5]);
    this.liveKey = null;
    this.phone.rois = null;
    this.phone.look = side ? 'side' : 'split';
    await this.show(side ? { kind: 'full', fill: dim, ref: dim } : { kind: 'split', left: dim, right: dim });
    await this.inPosition();
    this.anchor = this.phone.moves;
    if (this.force && !this.phone.tracked) return this.locateByBlinking();
    await this.engine.steady(() => this.measureLag(
      side ? { kind: 'full', fill: dim, ref: on } : { kind: 'split', left: dim, right: on },
      side ? { kind: 'full', fill: on, ref: dim } : { kind: 'split', left: on, right: dim }));
  }

  /** Fallback when the corner marks can't be used: blink the two areas and see what changed. */
  async locateByBlinking() {
    const on = solid(WHITE), off = solid([0, 0, 0]);
    const side = this.locating === 'side';
    const left = side ? { kind: 'full', fill: on, ref: off } : { kind: 'split', left: on, right: off };
    const right = side ? { kind: 'full', fill: off, ref: on } : { kind: 'split', left: off, right: on };
    const a = await this.grid(left);
    const b = await this.grid(right);
    const L = findRegion(a.cells, b.cells, a.cols, a.rows);
    const R = findRegion(b.cells, a.cells, a.cols, a.rows);
    if (!L || !R) {
      throw new MeasureError(side
        ? `The camera can’t see ${!L ? 'this monitor' : 'the reference screen'}. Fit both screens in the picture and dim the room.`
        : 'The camera can’t find the test area. Point it at the middle of the grey area and dim the room.');
    }
    this.phone.rois = { L, R };
    this.changed();
    await this.measureLag(right, left);
  }

  /**
   * How long this phone takes to notice a new patch: light the right area, then swap and time it.
   * Reading sooner than this would measure the previous patch.
   */
  async measureLag(first, swapped) {
    const wait = async (stage, sure) => {
      await this.show(stage);
      const from = performance.now();
      let took;
      do {
        const [f] = await this.phone.collect('areas', 1, this.task?.signal);
        took = performance.now() - from;
        if (sure(f)) return took;
      } while (took < 4000);
      throw new MeasureError('The phone is reacting too slowly to measure. Close its other apps, move closer to the Wi-Fi router, and try again.');
    };
    await wait(first, (f) => f.R.rgb[1] > f.L.rgb[1] * 1.4);
    const lag = await wait(swapped, (f) => f.L.rgb[1] > f.R.rgb[1] * 1.4);
    this.settle = Math.max(this.settleMs, lag * 1.3 + 200 * this.pace);
  }

  // ---------- running tasks ----------
  async run(name, fn) {
    if (this.task) await this.cancel();
    const ctrl = new AbortController();
    const task = { name, signal: ctrl.signal, abort: () => ctrl.abort(new Cancelled('Cancelled')) };
    this.task = task;
    this.force = false;
    this.autoTurns = AUTO_TURNS;
    this.set({ error: null, did: null });
    task.done = (async () => {
      try {
        await fn(ctrl.signal);
      } catch (e) {
        if (!(e instanceof Cancelled)) {
          if (!(e instanceof MeasureError)) console.error(e);
          this.state.error = { text: e.message, during: name };
        }
      } finally {
        this.phone.rois = null;
        this.liveKey = null;
        this.aim();
        if (name === 'white' && this.state.white.phase !== 'locked') this.state.white.phase = this.lockNext ? 'trimming' : 'idle';
        if (name === 'colours' && this.state.colours.phase !== 'done') this.state.colours = { phase: 'idle' };
        if (this.task === task) this.task = null;
        this.autoTurns = 0;
        this.set({ busy: null, stage: { kind: 'idle', seq: ++this.stageSeq } });
      }
    })();
    return task.done;
  }
  async cancel() {
    const t = this.task;
    if (!t) return;
    t.abort();
    await t.done;
  }
  needPhone() { if (!this.phone.connected) throw new MeasureError('The phone isn’t connected. Open the link on it and tap Start camera.'); }

  // ---------- actions ----------
  async selectDisplay(id, move = true) {
    const d = this.state.displays.find((x) => x.id === id);
    if (!d) throw new Error('Unknown monitor');
    if (this.state.target === id) return;
    await this.cancel();
    if (this.state.target && this.touched) await this.settleCurves();
    this.confirmed.clear();
    this.device = describe(d);
    this.known = {};
    this.userGains = null;
    this.assumed = {};
    await this.learnControls(id);
    Object.assign(this.state, { target: id, monitor: null, refKind: null, greys: null, colours: { phase: 'idle' }, result: null, white: { phase: 'idle', code: WHITE, trim: { warm: 0, tint: 0 }, live: null, note: null } });
    await this.readMonitor().catch(() => {});
    if (this.state.monitor) this.menuAtStart[id] ??= { ...this.state.monitor };
    const ramp = await this.displays.getRamp(id).catch(() => null);
    this.state.existing = null;
    if (ramp && !isIdentity(ramp)) {
      const effect = Math.log(ramp[384] / 65535) / Math.log(128 / 255);
      const how = effect > 1.08 ? 'It darkens mid-greys, which hides shadow detail.' : effect < 0.92 ? 'It lightens mid-greys.' : 'It shifts greys slightly.';
      this.state.existing = `${d.profile ? `“${d.profile}”` : 'A correction'} is loaded. ${how} It’s switched off while measuring, and you can put it back at the end.`;
    }
    this.updateChecks();
    this.changed();
    if (move && this.openWindows && this.displays.openWindow) {
      this.surfaces.desk = 0;
      this.emit('moved', id);
      this.displays.openWindow(this.state.links.desk, d);
    }
  }

  setGoal(goal) {
    if (!['everyday', 'creative'].includes(goal)) return;
    this.state.goal = goal;
    this.confirmed.delete('colorSpace');
    this.updateChecks();
    this.changed();
  }
  setGamma(gamma) {
    if (![2.2, 2.4].includes(gamma)) return;
    this.state.gamma = gamma;
    this.updateChecks();
    this.changed();
  }
  confirm(id, on) {
    on ? this.confirmed.add(id) : this.confirmed.delete(id);
    this.updateChecks();
    this.changed();
  }
  /** Change one menu value on the monitor itself, because the user pressed its button. */
  async fix(id) {
    const c = this.state.checks.find((x) => x.id === id);
    if (c?.set === undefined) return;
    await this.setMenu(id, c.set);
    await sleep(400 * this.pace);
    await this.readMonitor([VCP[id]]).catch(() => {});
    this.updateChecks();
    this.changed();
  }
  /** Leave the checklist, first setting whatever the monitor lets the PC set. */
  async begin() {
    if (this.autoOn) for (const c of this.state.checks.filter((x) => !x.ok && x.set !== undefined)) await this.fix(c.id);
    return this.go('white');
  }
  async go(step) {
    if (!STEPS.includes(step) || (['colours', 'result'].includes(step) && !this.state.result)) return;
    await this.cancel();
    this.set({ step, error: null, did: null });
    this.aim();
    if (step === 'phone' || step === 'ready') {
      if (this.touched) await this.settleCurves().catch(() => {});
      await this.refresh();
    }
  }

  async setRefKind(kind) {
    if (!['device', 'twin', 'none'].includes(kind)) return;
    await this.cancel();
    this.state.refKind = kind;
    this.aim();
    Object.assign(this.state.white, { phase: 'idle', live: null, note: null });
    if (kind === 'twin' && this.twin && this.openWindows && this.displays.openWindow) this.displays.openWindow(this.state.links.twin, this.twin);
    this.changed();
  }

  /** Live white and brightness guidance against the reference screen. */
  startWhite() {
    return this.run('white', async (signal) => {
      this.needPhone();
      const w = this.state.white;
      this.lockNext = false;
      Object.assign(w, { phase: 'finding', code: WHITE, live: null, note: null });
      this.changed();
      await this.clearCurves();
      this.locating = 'side';
      await this.locate();
      w.phase = 'learning';
      this.changed();
      await this.engine.learnWhite(WHITE);
      w.phase = 'live';
      this.changed();
      const model = new GainModel(), light = new BrightnessModel();
      const refused = { colour: 0, brightness: 0 }, fixed = new Set();
      let sent = null; // our last change, until the camera has seen what came of it
      w.how = null;
      if (this.guarded && !(this.device.space.keepsGains && this.controls.red)) {
        fixed.add('colour');
        w.how = 'The app corrects white in software here, because changing red, green or blue could knock the monitor out of its sRGB mode.';
      }
      let smooth = null, readAt = 0, badSince = 0, steady = 0, menu = '';
      while (true) {
        signal.throwIfAborted();
        if (Date.now() - readAt > 1200 * this.pace) {
          await this.readMonitor([VCP.brightness, VCP.colorTemp, VCP.red, VCP.green, VCP.blue]).catch(() => {});
          readAt = Date.now();
        }
        let need;
        try {
          need = await this.engine.readWhite(WHITE, { live: true });
        } catch (e) {
          if (!(e instanceof MovedError)) throw e;
          badSince ||= Date.now();
          w.note = e.bright ? e.message : COVERED;
          this.changed();
          if (Date.now() - badSince > 12000) { await this.reposition(); badSince = Date.now(); }
          continue;
        }
        badSince = 0;
        w.note = null;
        const jump = smooth && Math.max(...need.map((v, i) => Math.abs(v - smooth[i]))) > 0.08;
        smooth = smooth && !jump ? smooth.map((v, i) => 0.7 * v + 0.3 * need[i]) : need;
        const m = this.menuValues();
        const key = `${m.gains} ${m.brightness} ${m.userMode}`;
        steady = jump || key !== menu ? 0 : steady + 1;
        menu = key;
        const advice = suggestWhite({ ...m, need: smooth, power: model.power, matched: w.live?.colourOk, ceiling: this.ceiling, brightest: this.top('brightness'), darkest: light.darkest, colourFixed: fixed.has('colour'), brightnessFixed: fixed.has('brightness') });
        // Needles move at once; new numbers wait until the reading has settled.
        const held = !w.live || steady >= 4 ? {} : key === w.liveKey ? { wantGains: w.live.wantGains, wantBrightness: w.live.wantBrightness } : { wantGains: m.gains, wantBrightness: m.brightness };
        w.live = { need: smooth, ...m, ...prefix(advice), ...held };
        w.liveKey = key;
        if (steady >= 4) { model.observe(m.gains, smooth); light.observe(m.brightness, smooth.reduce((a, b) => a + b) / 3, `${m.gains}`); }
        this.changed();
        if (steady < 4) continue;
        if (sent) {
          for (const kind of this.ignored(sent, smooth)) {
            // Some picture modes lock these controls, and the monitor just ignores the request.
            if (++refused[kind] < 2) continue;
            fixed.add(kind);
            w.how = kind === 'colour'
              ? `The monitor ignores changes to red, green and blue in this picture mode, so the app corrects white in software.`
              : 'The monitor ignores changes to Brightness in this picture mode.';
          }
          sent = null;
          continue; // work out the next step from what is really possible
        }
        if (!this.autoOn) continue;
        if (w.live.colourOk && w.live.brightnessOk) { this.lockNext = true; return; }
        if (this.autoTurns <= 0) continue;
        const writes = await this.applySuggestion();
        if (!writes) {
          this.autoTurns = 0; // the app can't reach what's left, so the screens say what to set by hand
          this.changed();
          continue;
        }
        sent = { writes, need: smooth };
        smooth = null;
        steady = 0;
      }
    }).then(() => { if (this.lockNext) return this.lockWhite(); });
  }

  /** Values from the monitor, or the ones the user typed when it can't be read. */
  menuValues() {
    const m = { ...this.state.monitor, ...this.assumed }, k = this.known ?? {};
    return {
      gains: [m.red ?? k.red ?? this.ceiling, m.green ?? k.green ?? this.ceiling, m.blue ?? k.blue ?? this.ceiling],
      brightness: m.brightness ?? k.brightness ?? 80,
      userMode: m.colorTemp === undefined || this.userTemp === null ? null : m.colorTemp === this.userTemp,
      colorTemp: COLOR_TEMP[m.colorTemp] ?? null,
      readable: m.red !== undefined,
    };
  }
  setKnown(values) {
    const next = {}, rgb = ['red', 'green', 'blue'];
    for (const k of [...rgb, 'brightness']) if (Number.isFinite(values[k])) next[k] = Math.min(100, Math.max(0, Math.round(values[k])));
    // Menus start with all three equal, so the first one typed stands for the others too.
    const first = rgb.find((k) => k in next);
    const start = first && !rgb.some((k) => k in (this.known ?? {})) ? { red: next[first], green: next[first], blue: next[first] } : {};
    this.known = { ...start, ...this.known, ...next };
    this.changed();
  }

  /** Red, green and blue may go this high. Above where the monitor started, bright colours would clip. */
  get ceiling() {
    const was = this.userGains ?? this.menuAtStart[this.state.target] ?? {}, k = this.known ?? {};
    const from = (v) => Math.max(...['red', 'green', 'blue'].map((n) => v[n] ?? 0));
    return this.device.ceiling ?? (from(was) || from(k) || 100);
  }

  /** Make the suggested changes on the monitor. Returns them, or null if there was nothing the app can change. */
  async applySuggestion() {
    const { live } = this.state.white, writes = [];
    if (live.userMode === false && !live.brightnessFirst) writes.push(['colorTemp', this.userTemp]);
    else {
      if (!live.colourOk && !live.brightnessFirst) ['red', 'green', 'blue'].forEach((name, i) => { if (live.wantGains[i] !== live.gains[i] && this.controls[name]) writes.push([name, live.wantGains[i]]); });
      if (!live.brightnessOk && !live.brightnessFixed && this.controls.brightness && live.wantBrightness !== live.brightness) writes.push(['brightness', live.wantBrightness]);
    }
    if (!writes.length) return null;
    const before = { ...this.state.monitor, ...this.assumed };
    for (const [name, value] of writes) await this.setMenu(name, value);
    this.autoTurns--;
    await sleep((writes[0][0] === 'colorTemp' ? 1500 : 900) * this.pace, this.task?.signal);
    await this.readMonitor().catch(() => {});
    if (writes[0][0] === 'colorTemp') this.meetUserMode(before);
    return writes.map(([name, value]) => ({ name, value, was: before[name] }));
  }

  /**
   * Which of our changes did nothing. The camera decides, because some monitors report a new value
   * without using it, and others use it but keep reporting the old one.
   */
  ignored({ writes, need }, now) {
    const lost = [], reported = (w) => this.state.monitor?.[w.name] === w.value;
    const judge = (kind, list, expected, seen) => {
      if (!list.length) return;
      const worked = expected < 0.05 ? list.some(reported) : seen > 0.15 * expected;
      if (!worked) lost.push(kind);
      for (const w of list) if (worked && !reported(w)) this.assumed[w.name] = w.value; else delete this.assumed[w.name];
    };
    const spread = (v) => Math.max(...v) - Math.min(...v), mean = (v) => v.reduce((a, b) => a + b) / 3;
    const rgb = ['red', 'green', 'blue'], gains = writes.filter((w) => rgb.includes(w.name)), shift = need.map((v, i) => v - now[i]);
    const by = (n) => { const w = gains.find((g) => g.name === n); return w?.was ? Math.log(Math.max(1, w.value) / Math.max(1, w.was)) : 0; };
    judge('colour', gains, spread(rgb.map(by)), spread(shift));
    const b = writes.filter((w) => w.name === 'brightness');
    if (!gains.length && b.length) judge('brightness', b, Math.abs(Math.log((b[0].value + 30) / ((b[0].was ?? b[0].value) + 30))), Math.abs(mean(shift)));
    const temp = writes.find((w) => w.name === 'colorTemp');
    if (temp && !reported(temp)) lost.push('colour');
    return lost;
  }

  /** Red, green and blue can have values of their own in User mode. Start from those, and put those back. */
  meetUserMode(before) {
    const rgb = ['red', 'green', 'blue'], now = this.state.monitor ?? {};
    if (now.colorTemp !== this.userTemp || rgb.some((k) => now[k] === undefined)) return;
    this.userGains ??= Object.fromEntries(rgb.map((k) => [k, now[k]]));
    if (rgb.every((k) => now[k] === before?.[k])) return;
    const b = this.readBackup(), menu = b[this.state.target]?.menu;
    if (!menu || menu.colorTemp === this.device.userTemp || menu.userGains) return;
    Object.assign(menu, this.userGains, { userGains: true });
    this.writeBackup(b);
  }

  /** Finish white: trim the last fraction in software, then allow a nudge by eye. */
  lockWhite() {
    return this.run('white', async () => {
      const w = this.state.white;
      this.lockNext = false;
      w.phase = 'trimming';
      this.locating = 'side';
      this.changed();
      await this.locate();
      const best = await this.engine.trimWhite(WHITE);
      this.trimBase = best.code;
      Object.assign(w, { phase: 'locked', code: best.code, trim: { warm: 0, tint: 0 }, spread: best.spread });
    });
  }
  /** Show the finished white on both screens so the user can judge it by eye. */
  nudge({ warm = 0, tint = 0 }) {
    const w = this.state.white;
    const c = (v) => Math.min(10, Math.max(-10, Math.round(v)));
    w.trim = { warm: c(warm), tint: c(tint) };
    const light = [w.trim.warm * 0.006, w.trim.tint * 0.004, -w.trim.warm * 0.006];
    const code = this.trimBase.map((v, i) => v * Math.exp(light[i] / 2.2));
    const top = Math.max(...code);
    const scale = Math.max(...this.trimBase) / top;
    w.code = code.map((v) => Math.round(v * scale * 255) / 255);
    this.changed();
  }
  finishWhite() { return this.go('greys'); }
  async skipWhite() {
    await this.cancel();
    Object.assign(this.state.white, { phase: 'skipped', code: WHITE, live: null });
    this.set({ step: 'greys' });
    this.aim();
  }

  startGreys() {
    return this.run('greys', async (signal) => {
      this.needPhone();
      this.state.greys = null;
      this.state.result = null;
      this.state.colours = { phase: 'idle' };
      const progress = (title) => (p) => this.set({ busy: { title, ...p } });
      progress('Getting ready')({ done: 0, total: 1, note: 'Measuring starts as soon as the phone is in position.' });
      await this.readMonitor().catch(() => {});
      await this.clearCurves();
      this.locating = 'split';
      await this.locate();
      const { gamma, matrix } = this;
      const target = this.state.gamma;
      const white = this.state.white.code;
      const measure = async () => {
        const m = await this.engine.measureGreys({ white, gamma: target, matrix, onProgress: progress('Measuring greys') });
        const setting = this.state.monitor?.gamma !== undefined ? gammaFromVcp(this.state.monitor.gamma) : target;
        const advice = suggestGamma({ setting, measured: m.gamma, target });
        const reachable = this.state.monitor?.gamma !== undefined || (!this.guarded && this.device.menu.gamma && this.device.gammaNumbers);
        return { ...m, advice: { ...advice, change: advice.change && !!reachable } };
      };
      const first = await measure();
      let measured = first;
      if (first.advice.change && this.autoOn && this.state.monitor.gamma !== undefined) {
        // Getting closer in the monitor leaves less for software to fix.
        const was = this.state.monitor.gamma;
        await this.setMenu('gamma', vcpFromGamma(first.advice.best));
        await sleep(900 * this.pace, signal);
        await this.readMonitor([VCP.gamma]).catch(() => {});
        if (this.state.monitor.gamma !== was) {
          const second = await measure();
          if (Math.abs(second.gamma - target) < Math.abs(first.gamma - target)) measured = { ...second, advice: { ...second.advice, change: false } };
          else {
            await this.setMenu('gamma', was);
            await sleep(900 * this.pace, signal);
            await this.readMonitor([VCP.gamma]).catch(() => {});
            measured = { ...first, advice: { ...first.advice, change: false } };
          }
        }
      }
      const curves = buildCurves({ white, levels: measured.levels, gamma: target });
      this.state.greys = { levels: first.levels.map((l) => ({ share: l.share, before: l.beforeDE })), gamma: measured.gamma, advice: measured.advice };
      await this.displays.setCurves(this.state.target, curves);
      const check = await this.engine.verifyGreys({ gamma: target, matrix, encode: this.displays.encodePatch, onProgress: progress('Checking the result') });
      check.forEach((c, i) => { this.state.greys.levels[i].after = c.de; });
      const mean = (k) => this.state.greys.levels.reduce((s, l) => s + l[k], 0) / this.state.greys.levels.length;
      this.curves = curves;
      this.state.result = { before: mean('before'), after: mean('after'), better: mean('after') < mean('before') - 0.1, showing: 'after', kept: null, note: null };
      this.state.step = 'colours';
    }).then(async () => {
      if (this.state.step === 'greys' && this.touched) await this.settleCurves().catch(() => {});
      // The phone is already in the right place, so carry straight on.
      if (this.state.step !== 'colours' || this.task || this.state.goal !== 'everyday') return;
      if (!this.device.learns) this.set({ step: 'result' });
      else if (this.autoOn) void this.startColours();
    });
  }

  /** Change the monitor's Gamma option, then measure again. */
  async useGammaAdvice() {
    const a = this.state.greys?.advice;
    if (!a?.change) return;
    if (this.displays.canReadMonitor && this.state.monitor?.gamma !== undefined) await this.setMenu('gamma', vcpFromGamma(a.best));
    await sleep(800 * this.pace);
    this.set({ step: 'greys' });
    return this.startGreys();
  }

  // ---------- colours ----------
  /** Learn true colours in Wide Gamut, then check the monitor's sRGB mode against them, live. */
  startColours() {
    return this.run('colours', async (signal) => {
      this.needPhone();
      if (!this.device.learns) throw new MeasureError(this.device.space ? 'This monitor has no wider colour range to learn true colours from.' : 'This monitor has no sRGB mode to check.');
      const neutral = this.device.set.saturation ?? null;
      const c = (this.state.colours = { phase: 'aiming', items: [], advice: null, setting: this.state.monitor?.saturation ?? null, note: null });
      const go = (patch) => { Object.assign(c, patch); this.changed(); };
      this.changed();
      // True colours can only be learned with the monitor's own colour processing out of the way.
      while (c.setting !== null && neutral !== null && c.setting !== neutral) {
        if (this.autoOn && c.phase === 'aiming') await this.setMenu('saturation', neutral);
        await sleep(900 * this.pace, signal);
        go({ setting: (await this.readMonitor([VCP.saturation]).catch(() => null))?.saturation ?? null });
        if (c.setting !== neutral) go({ phase: 'neutral' });
      }
      go({ phase: 'aiming' });
      this.locating = 'split';
      await this.locate();
      // The monitor's menu is open much of the time here, so wait for as long as it takes.
      const capture = async (stage) => {
        for (;;) {
          try {
            const reading = await this.capture(stage);
            if (c.note === COVERED) go({ note: null });
            return reading;
          } catch (e) {
            if (!(e instanceof MovedError)) throw e;
            go({ note: e.bright ? e.message : COVERED });
            await this.reposition();
            await sleep(300 * this.pace, signal);
          }
        }
      };
      const m = new ColourMatcher({ capture, native: rgbToXyz(this.device.native), target: rgbToXyz(PRIMARIES.srgb), gamma: this.state.gamma, doubt: this.device.checked ? 0 : MODE_DOUBT });

      // The monitor can't tell us its colour space, so watch for the colours to change.
      const switched = async (from) => {
        for (let last = null; ; ) {
          signal.throwIfAborted();
          if (this.colourNext) { this.colourNext = false; return true; }
          const now = await m.fingerprint();
          const steady = last && !ColourMatcher.changed(now, last);
          if (steady && ColourMatcher.changed(now, from)) return true;
          last = now;
        }
      };
      this.colourNext = false;
      const start = await m.fingerprint();
      go({ phase: 'wide' });
      await switched(start);
      go({ phase: 'learning', busy: { done: 0, total: 1, note: 'Checking this mode’s greys' } });
      m.wide = await m.fingerprint();
      // The full-range mode may be darker or lighter than the one the greys were measured in.
      m.tone = await this.engine.measureTone(this.state.gamma);
      await m.learn((busy) => go({ busy }));
      m.tone = null;
      go({ phase: 'back', busy: null });
      this.colourNext = false;
      await switched(m.wide);

      go({ phase: 'live' });
      const model = new SaturationModel();
      let round = 0, good = 0;
      this.autoTurns = AUTO_TURNS;
      while (true) {
        const menu = await this.readMonitor([VCP.saturation]).catch(() => null);
        const setting = menu?.saturation ?? null;
        if (setting !== c.setting) m.clear();
        await m.readWhite();
        const items = [];
        for (let i = 0; i < COLOURS.length; i++) {
          signal.throwIfAborted();
          const item = await m.check(i);
          items.push(item);
          const shown = [...c.items];
          shown[i] = { ...item, first: shown[i]?.first ?? item.de };
          go({ items: shown });
        }
        const after = (await this.readMonitor([VCP.saturation]).catch(() => null))?.saturation ?? null;
        if (after !== setting) { go({ setting: after }); continue; } // changed mid-round: read again
        round++;
        const advice = colourAdvice({ items, setting, neutral, step: model.step, matched: c.advice?.kind === 'ok' });
        model.observe(setting ?? 50, advice.mean);
        this.primariesSeen = m.primaries(items);
        go({ advice, setting, round });
        const { saturation, sixAxis } = this.device.menu;
        const nothingToDo = advice.kind === 'ok' || (advice.kind === 'saturation' && !saturation) || (advice.kind === 'axis' && !sixAxis);
        good = nothingToDo ? good + 1 : 0;
        if (!this.autoOn) continue;
        if (good === 2) { this.closeColours(); this.state.step = 'result'; return; } // confirmed by a second look
        if (advice.kind !== 'saturation' || setting === null || this.autoTurns <= 0) continue;
        this.autoTurns--;
        await this.setMenu('saturation', advice.want);
        await sleep(900 * this.pace, signal);
        const got = (await this.readMonitor([VCP.saturation]).catch(() => null))?.saturation;
        if (got === setting) { this.autoTurns = 0; go({ note: `The monitor won’t change Saturation in this mode. Leave it, or try another one under ${this.device.menu.modes.join(' › ')}.` }); }
      }
    });
  }
  /** For when the change was too small to notice, or the monitor was already set that way. */
  alreadySet() { if (this.state.colours.phase === 'wide') this.colourNext = true; }

  /** Keep what was measured. */
  closeColours() {
    const c = this.state.colours;
    if (c.phase !== 'live' || !c.advice) return;
    const items = c.items.map(({ id, name, de, first, unclear }) => ({ id, name, before: first, after: de, unclear }));
    const mean = (k) => items.reduce((t, i) => t + i[k], 0) / items.length;
    this.state.colours = { phase: 'done', items, before: mean('before'), after: mean('after'), ok: items.every((i) => i.after <= COLOUR_OK), unclear: items.every((i) => i.after <= COLOUR_OK || i.unclear), measured: this.device.checked ? this.primariesSeen : null };
  }
  finishColours() { this.closeColours(); return this.go('result'); }

  async compare(which) {
    const r = this.state.result;
    if (!r || !this.curves) return;
    const b = this.readBackup()[this.state.target];
    if (which === 'before' && b) await this.displays.setRamp(this.state.target, b.ramp);
    else await this.displays.setCurves(this.state.target, this.curves);
    r.showing = which === 'before' ? 'before' : 'after';
    this.changed();
  }

  /** Save the profile and make it this monitor's default. */
  async keep() {
    const r = this.state.result, d = this.target;
    if (!r || !this.curves) return;
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const name = `Monitor Tune ${d.label} ${stamp}`.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
    mkdirSync(this.profileDir, { recursive: true });
    const file = join(this.profileDir, `${name}.icc`);
    writeFileSync(file, buildProfile({ name, primaries: (this.state.goal === 'everyday' && this.state.colours.measured) || this.primaries, gamma: this.state.gamma, curves: this.curves }));
    r.file = file;
    const active = await this.displays.installProfile(d, file);
    await this.displays.setCurves(d.id, this.curves);
    await sleep(1500 * this.pace);
    const ours = this.curves.flat().map((v) => Math.round(v * 65535));
    const now2 = await this.displays.getRamp(d.id);
    const held = now2.every((v, i) => Math.abs(v - ours[i]) < 700);
    const b = this.readBackup();
    b[d.id] = { ...b[d.id], kept: ours, keptProfile: basename(file), open: false };
    this.writeBackup(b);
    this.touched = false;
    r.showing = 'after';
    r.kept = name;
    r.note = !held ? 'Another program replaced the correction straight after it was applied. Close other calibration tools, then press Keep again.'
      : active && active !== basename(file) ? 'Windows still lists another profile as the default. Pick this one in Colour Management.'
      : this.system?.loadsAtLogin === false ? 'Windows isn’t set to reload corrections at sign-in. In Colour Management › Advanced › Change system defaults › Advanced, tick “Use Windows display calibration”.' : null;
    this.changed();
  }

  /** Return the monitor's own menu to earlier values, writing only what differs. */
  async restoreMenu(was, sent = []) {
    const now = await this.readMonitor();
    if (!was || !now) return;
    // Red, green and blue only apply in User Mode, so set them while it is on.
    const gains = ['red', 'green', 'blue'];
    const order = was.colorTemp === this.device.userTemp ? ['colorTemp', ...gains] : [...gains, 'colorTemp'];
    for (const name of ['gamma', 'saturation', 'contrast', 'brightness', ...order]) {
      if (was[name] === undefined || (was[name] === now[name] && (this.device.checked || !sent.includes(name)))) continue;
      await this.displays.writeMonitor(this.state.target, VCP[name], was[name]);
      await sleep((name === 'colorTemp' ? 1200 : 300) * this.pace);
    }
  }

  /** Back to the profile, curves and menu values from before the app first touched this monitor. */
  async putBack() {
    await this.cancel();
    const b = this.readBackup(), entry = b[this.state.target];
    if (!entry) return;
    await this.displays.setRamp(this.state.target, entry.ramp);
    if (entry.keptProfile) await this.displays.restoreProfile(this.target, entry.profile, entry.keptProfile);
    delete b[this.state.target];
    this.writeBackup(b);
    this.touched = false;
    this.assumed = {};
    delete this.sent[this.state.target];
    Object.assign(this.state, { result: null, greys: null, colours: { phase: 'idle' }, step: 'ready' });
    this.aim();
    const menu = await this.restoreMenu(entry.menu, entry.sent).then(() => null, () => 'Your Windows colours are back, but the monitor didn’t accept its old menu settings. Set them in its own menu.');
    await this.refresh();
    if (menu) this.set({ error: { text: menu, during: 'putBack' } });
  }

  /** The test window was closed: stop measuring and put the screen back. */
  async deskGone() {
    await this.cancel();
    if (this.touched) await this.settleCurves().catch(() => {});
  }

  async shutdown() {
    await this.cancel().catch(() => {});
    if (this.touched) await this.settleCurves().catch(() => {});
    this.displays.stop?.();
  }
}

const prefix = ({ gains, brightness, ...rest }) => ({ ...rest, wantGains: gains, wantBrightness: brightness });
