// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { makerFromEdid } from './ddc.js';
import { primariesFromEdid } from './edid.js';

const SCRIPT = fileURLToPath(new URL('../win/display-helper.ps1', import.meta.url));

/** Keeps one PowerShell helper running and turns its JSON lines into promises. */
export class WindowsDisplays {
  kind = 'windows';
  canReadMonitor = true;
  /** The app's own browser window ignores profiles, so patch codes reach the screen untouched. */
  encodePatch = (v) => v;

  constructor(dataDir) {
    this.dataDir = dataDir;
    this.pending = new Map();
    this.n = 0;
  }

  start() {
    this.child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let stderr = '';
    this.child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      const p = this.pending.get(msg.n);
      if (!p) return;
      this.pending.delete(msg.n);
      clearTimeout(p.timer);
      msg.error ? p.reject(new Error(msg.error)) : p.resolve(msg.result);
    });
    this.child.on('exit', () => {
      this.child = null;
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error(`The Windows display helper stopped. ${stderr}`)); }
      this.pending.clear();
    });
  }

  call(cmd, args = {}) {
    if (!this.child) this.start();
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(n); reject(new Error('The monitor took too long to answer')); }, 20000);
      this.pending.set(n, { resolve, reject, timer });
      this.child.stdin.write(`${JSON.stringify({ n, cmd, ...args })}\n`);
    });
  }

  async list() {
    const r = await this.call('list');
    r.displays = r.displays.map(({ edid, ...d }) => {
      const bytes = edid ? Buffer.from(edid, 'base64') : null;
      return { ...d, primaries: primariesFromEdid(bytes), maker: makerFromEdid(bytes) };
    });
    return r;
  }
  /** Which controls the monitor accepts and how far each one goes. Changes nothing. */
  probe(id, codes) { return this.call('probe', { id, codes }); }
  readMonitor(id, codes) { return this.call('vcpGet', { id, codes }); }
  writeMonitor(id, code, value) { return this.call('vcpSet', { id, code, value }); }
  getRamp(id) { return this.call('rampGet', { id }); }
  setRamp(id, ramp) { return this.call('rampSet', { id, ramp }); }
  setCurves(id, curves) { return this.setRamp(id, curves.flat().map((v) => Math.round(v * 65535))); }

  installProfile(display, path) { return this.call('install', { monitorId: display.monitorId, path }); }
  async restoreProfile(display, previous, ours) {
    if (previous) await this.call('setDefault', { monitorId: display.monitorId, name: previous });
    if (ours) await this.call('detach', { monitorId: display.monitorId, name: ours });
  }

  /** Opens a full-screen Edge (or Chrome) window on one monitor with colour conversion switched off. */
  openWindow(url, display) {
    const exe = [
      join(process.env['ProgramFiles(x86)'] ?? '', 'Microsoft/Edge/Application/msedge.exe'),
      join(process.env.ProgramFiles ?? '', 'Microsoft/Edge/Application/msedge.exe'),
      join(process.env.ProgramFiles ?? '', 'Google/Chrome/Application/chrome.exe'),
    ].find(existsSync);
    if (!exe) throw new Error('Microsoft Edge or Google Chrome is needed to show the test patches');
    const profile = join(this.dataDir, `browser-${display.id.replace(/\W/g, '')}`);
    mkdirSync(profile, { recursive: true });
    spawn(exe, [
      `--app=${url}`, `--user-data-dir=${profile}`, '--force-color-profile=srgb', '--no-first-run', '--no-default-browser-check',
      '--disable-features=Translate', `--window-position=${display.x},${display.y}`, `--window-size=${Math.round(display.width / 2)},${Math.round(display.height / 2)}`, '--start-fullscreen',
    ], { detached: true, stdio: 'ignore' }).unref();
  }

  stop() { this.child?.stdin.end(); }
}

export const isIdentity = (ramp) => ramp.every((v, i) => Math.abs(v / 65535 - (i % 256) / 255) < 0.012);
