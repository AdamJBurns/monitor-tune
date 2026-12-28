// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// macOS side. A small Swift helper does the display work, so Apple's command line tools are needed.
// NOTE: written from Apple's ColorSync documentation and not yet run on a Mac.

import { execFile, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SOURCE = fileURLToPath(new URL('../mac/display-profile.swift', import.meta.url));
const LIBRARY = join(homedir(), 'Library/ColorSync/Profiles');

export class MacDisplays {
  kind = 'mac';
  canReadMonitor = false;

  constructor(dataDir) {
    this.dataDir = dataDir;
    this.binary = join(dataDir, 'display-profile');
    this.active = new Set();
  }

  /** The user picks the sRGB profile while measuring, so sRGB patch codes reach the screen unchanged. */
  encodePatch = (v) => v;

  async helper(...args) {
    if (!existsSync(this.binary) || statSync(this.binary).mtimeMs < statSync(SOURCE).mtimeMs) {
      mkdirSync(this.dataDir, { recursive: true });
      try {
        await run('swiftc', ['-O', SOURCE, '-o', this.binary]);
      } catch {
        throw new Error('Apple’s command line tools are needed for this. Run “xcode-select --install”, then start the app again.');
      }
    }
    const { stdout } = await run(this.binary, args);
    return JSON.parse(stdout);
  }

  async list() {
    return { displays: (await this.helper('list')).map((d) => ({ ...d, hdr: false, autoColor: false, primaries: null })), nightLight: null, otherTools: [], loadsAtLogin: true };
  }
  async getRamp(id) { return this.helper('ramp-get', id); }
  /** Live curves last until the app quits; the installed profile takes over from there. */
  async setRamp(id, ramp) {
    this.live ??= this.startLive();
    this.live.stdin.write(`${JSON.stringify({ id, ramp: ramp.map((v) => v / 65535) })}\n`);
  }
  startLive() {
    const p = spawn(this.binary, ['ramp-live'], { stdio: ['pipe', 'ignore', 'inherit'] });
    p.on('exit', () => { this.live = null; });
    return p;
  }
  setCurves(id, curves) { return this.setRamp(id, curves.flat().map((v) => Math.round(v * 65535))); }

  async installProfile(display, path) {
    mkdirSync(LIBRARY, { recursive: true });
    const target = join(LIBRARY, basename(path));
    copyFileSync(path, target);
    await this.helper('profile-set', display.id, target);
    return basename(path);
  }
  async restoreProfile(display, previous) {
    await this.helper(...(previous && existsSync(previous) ? ['profile-set', display.id, previous] : ['profile-reset', display.id]));
  }

  openWindow(url) { spawn('open', [url], { stdio: 'ignore' }); }
  stop() { this.live?.stdin.end(); }
}
