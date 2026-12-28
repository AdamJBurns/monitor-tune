// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Receives numbers (never video) from the phone and hands the engine clean, settled readings.

import { MovedError } from './engine.js';
import { ADVICE } from '../public/coach.js';

const LOST_AFTER = 4000;
const NO_READING = 5000; // the marks left the picture, or something covers them

export class PhoneLink {
  constructor(onChange) {
    this.onChange = onChange;
    this.seq = 0;
    this.look = null; // 'split' reads both halves of the PC screen, 'side' reads one area on each of two screens
    this.seen = { desk: false, ref: false }; // which screens' corner marks are in the picture
    this.pose = 'find'; // what the phone thinks of its own position: a key of ADVICE
    this.moves = 0; // goes up when the phone gets knocked
    this.rois = null; // fixed places, only when the marks can't be tracked
    this.guide = null; // the instructions, readings and progress shown on the PC, for the phone to show too
    this.lastSeen = 0;
    this.connected = false;
    this.info = null;
    this.waiter = null;
    this.timer = setInterval(() => this.checkLost(), 1000);
    this.timer.unref();
  }

  checkLost() {
    if (this.connected && Date.now() - this.lastSeen > LOST_AFTER) {
      this.connected = false;
      this.onChange();
    }
  }

  get tracked() { return this.connected && this.seen.desk && (this.look !== 'side' || this.seen.ref); }
  /** Positioning advice for the PC screen, in the phone's own words. */
  get advice() { return !this.connected || !this.look || this.rois ? null : { code: this.pose, ok: this.pose === 'ok', title: ADVICE[this.pose][0], text: ADVICE[this.pose][1] }; }

  /** One post from the phone. Returns what the phone should do next. */
  receive(body) {
    this.lastSeen = Date.now();
    const info = body.info ? { width: Number(body.info.width) || 0, height: Number(body.info.height) || 0 } : this.info;
    const seen = { desk: !!body.seen?.desk, ref: !!body.seen?.ref };
    const pose = Object.hasOwn(ADVICE, body.pose) ? body.pose : this.pose;
    if (Number.isInteger(body.moves)) this.moves = body.moves;
    const turned = JSON.stringify(info) !== JSON.stringify(this.info);
    if (turned) this.rois = null; // the phone was rotated, so fixed places no longer fit
    if (!this.connected || turned || seen.desk !== this.seen.desk || seen.ref !== this.seen.ref || pose !== this.pose) {
      Object.assign(this, { connected: true, info, seen, pose });
      this.onChange();
    }
    const w = this.waiter;
    // The phone echoes the newest seq it knew when it grabbed the frame, so a matching echo
    // proves the picture was taken after the patch had been on screen long enough.
    if (w && body.seq === this.seq) {
      const item = w.kind === 'grid' ? cleanGrid(body.grid) : cleanAreas(body.areas);
      if (item) {
        w.items.push(item);
        if (w.items.length >= w.count) {
          this.waiter = null;
          w.resolve(w.items);
        }
      }
    }
    return { seq: this.seq, look: this.look, rois: this.rois, grid: !!this.waiter && this.waiter.kind === 'grid', guide: this.guide };
  }

  /** Waits for `count` fresh readings. Gives up if none arrive for a while. */
  collect(kind, count, signal) {
    this.waiter?.reject(new Error('Replaced'));
    this.seq++;
    return new Promise((resolve, reject) => {
      const stop = () => { if (this.waiter === w) this.waiter = null; w.reject(signal.reason); };
      let last = -1;
      const watch = setInterval(() => {
        if (w.items.length === last) { if (this.waiter === w) this.waiter = null; w.reject(new MovedError(this.connected ? 'The phone can’t see all four corner marks.' : 'The phone stopped answering. Open its page again and keep it on screen.')); }
        last = w.items.length;
      }, NO_READING);
      const done = (f) => (v) => { clearInterval(watch); signal?.removeEventListener('abort', stop); f(v); };
      const w = { kind, count, items: [], resolve: done(resolve), reject: done(reject) };
      this.waiter = w;
      if (signal?.aborted) stop();
      else signal?.addEventListener('abort', stop);
    });
  }
}

const num = (v) => (Number.isFinite(v) ? v : null);

function cleanAreas(areas) {
  const one = (a) => {
    if (!a || !Array.isArray(a.rgb) || a.rgb.length !== 3 || a.rgb.some((v) => num(v) === null)) return null;
    return { rgb: a.rgb, uneven: num(a.uneven) ?? 0, clipped: num(a.clipped) ?? 0, grain: num(a.grain) ?? 0 };
  };
  const L = one(areas?.L), R = one(areas?.R);
  return L && R ? { L, R } : null;
}

function cleanGrid(g) {
  if (!g || !Number.isInteger(g.cols) || !Number.isInteger(g.rows) || !Array.isArray(g.cells)) return null;
  if (g.cols < 8 || g.rows < 8 || g.cols * g.rows > 10000 || g.cells.length !== g.cols * g.rows) return null;
  return g.cells.every((v) => num(v) !== null) ? g : null;
}

/**
 * Averages frames after dropping the two whose halves compare most unusually, which removes refresh
 * banding. Both halves must keep the same frames: exposure and white balance drift from frame to
 * frame, and only cancel within one.
 */
export function averageAreas(frames) {
  const compare = (f) => Math.log(Math.max(f.L.rgb[1], 1e-6) / Math.max(f.R.rgb[1], 1e-6));
  const sorted = [...frames].sort((a, b) => compare(a) - compare(b));
  const kept = sorted.length > 4 ? sorted.slice(1, -1) : sorted;
  const side = (k) => {
    const mean = (f) => kept.reduce((s, frame) => s + f(frame[k]), 0) / kept.length;
    return { rgb: [0, 1, 2].map((i) => mean((a) => a.rgb[i])), uneven: mean((a) => a.uneven), clipped: mean((a) => a.clipped), grain: mean((a) => a.grain) };
  };
  return { L: side('L'), R: side('R') };
}
