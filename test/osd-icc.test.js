// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GainModel, suggestWhite, suggestGamma, gammaFromVcp, vcpFromGamma } from '../lib/osd.js';
import { buildProfile, readCurves } from '../lib/icc.js';
import { PRIMARIES } from '../lib/color.js';
import { Engine } from '../lib/engine.js';
import { averageAreas } from '../lib/phone.js';
import { SimMonitor, SimCamera, simIO } from './sim.js';

test('gamma codes match the monitor menu', () => {
  assert.equal(gammaFromVcp(0x78), 2.2);
  assert.equal(vcpFromGamma(1.8), 0x50);
});

for (const gainPower of [1, 2.2, 2.8]) {
  test(`following the menu advice converges (gain response ${gainPower})`, async () => {
    const mon = new SimMonitor({ native: [1, 0.95, 0.88], gainPower, brightness: 30 });
    const ref = new SimMonitor({ gamma: [2.2, 2.2, 2.2], bump: 0, brightness: 62 });
    const engine = new Engine(simIO(mon, new SimCamera({ seed: 9 }), ref));
    await engine.learnWhite([1, 1, 1]);
    const model = new GainModel();
    let s;
    let turns = 0;
    for (; turns < 8; turns++) {
      const need = await engine.readWhite([1, 1, 1]);
      model.observe(mon.gain, need);
      s = suggestWhite({ gains: mon.gain, brightness: mon.brightness, need, power: model.power });
      if (s.colourOk && s.brightnessOk) break;
      mon.gain = s.gains;
      mon.brightness = s.brightness;
    }
    const lin = mon.linear([1, 1, 1]);
    console.log(`power ${gainPower}: ${turns} turns, gains ${mon.gain}, brightness ${mon.brightness}, white ${lin.map((v) => (v / Math.max(...lin)).toFixed(3))}`);
    assert.ok(turns <= 6);
    assert.ok(Math.max(...lin) / Math.min(...lin) < 1.045);
    assert.ok(Math.abs((mon.lum() * lin[1]) / ref.lum() - 1) < 0.09);
  });
}

test('gamma advice', () => {
  assert.equal(suggestGamma({ setting: 2.2, measured: 2.42, target: 2.2 }).best, 2.0);
  assert.equal(suggestGamma({ setting: 2.2, measured: 2.25, target: 2.2 }).change, false);
  assert.equal(suggestGamma({ setting: 2.4, measured: 2.4, target: 2.2 }).best, 2.2);
});

const curves = [0.98, 1, 0.95].map((k) => Array.from({ length: 256 }, (_, i) => k * (i / 255) ** 1.03));

test('profile keeps its curves', () => {
  const back = readCurves(buildProfile({ name: 'Test', primaries: PRIMARIES.wide, gamma: 2.2, curves }));
  back.forEach((c, i) => c.forEach((v, k) => assert.ok(Math.abs(v - curves[i][k]) < 2e-5)));
});

test('LittleCMS opens the profile and reads it correctly', (t) => {
  const file = join(mkdtempSync(join(tmpdir(), 'mt-')), 'p.icc');
  writeFileSync(file, buildProfile({ name: 'Monitor Tune test', primaries: PRIMARIES.srgb, gamma: 2.2, curves }));
  let out;
  try {
    out = execFileSync('python', ['-c', `
import sys, json
from PIL import Image, ImageCms
p = ImageCms.getOpenProfile(sys.argv[1]); s = ImageCms.createProfile('sRGB')
im = Image.new('RGB', (4, 1)); im.putdata([(255,255,255),(255,0,0),(188,188,188),(90,160,40)])
o = ImageCms.profileToProfile(im, s, p, renderingIntent=1)
print(json.dumps({'name': p.profile.profile_description, 'px': [o.getpixel((i,0)) for i in range(4)], 'r': p.profile.red_primary[1][:2], 'v': p.profile.version}))`, file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    return t.skip('Python with Pillow is not installed');
  }
  const r = JSON.parse(out);
  console.log(out.trim());
  assert.match(r.name, /Monitor Tune test/);
  assert.deepEqual(r.px[0], [255, 255, 255]);
  r.px[1].forEach((v, i) => assert.ok(Math.abs(v - [255, 0, 0][i]) <= 2));
  r.px[2].forEach((v) => assert.ok(Math.abs(v - 187) <= 3));
});

test('white is done when no whole menu step can improve it', () => {
  // Seen in rehearsal: just over the tolerance, but the best whole numbers were already set.
  const a = suggestWhite({ gains: [94, 96, 100], brightness: 76, need: [0.0425, 0.0575, 0.0338], power: [3.2, 3.2, 3.2] });
  assert.ok(a.spread > 0.02 && a.colourOk && a.brightnessOk);
  assert.deepEqual(a.gains, [94, 96, 100]);
});

test('automatic white settles on every monitor and never hops for ever', () => {
  let seed = 11;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 2000; n++) {
    const power = [0, 1, 2].map(() => 1.4 + 1.2 * r()), cast = [r(), r(), r()].map((v) => 0.25 * v);
    const light = (g) => g.map((v, i) => cast[i] + power[i] * Math.log(v / 100));
    let gains = [100, 100, 100], turns = 0, a;
    do {
      const l = light(gains), low = Math.min(...light([100, 100, 100]));
      const need = l.map((v) => low - v + 0.002 * (r() - 0.5));
      a = suggestWhite({ gains, brightness: 80, need: need.map((v) => v - (need[0] + need[1] + need[2]) / 3), power: power.map((p) => p * (0.9 + 0.2 * r())) });
      gains = a.gains;
    } while (!a.colourOk && ++turns < 9);
    assert.ok(a.colourOk, `never settled: ${gains}`);
    assert.ok(a.spread < 0.05);
  }
});

test('white balance drifting between frames does not leak into a reading', () => {
  let seed = 3;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let n = 0; n < 300; n++) {
    const frames = Array.from({ length: 6 }, () => {
      const drift = [1 + 0.2 * r(), 1, 1 + 0.2 * r()], light = 1 + 0.02 * r();
      const area = (v) => ({ rgb: v.map((x, i) => x * drift[i] * light * (1 + 0.004 * r())), uneven: 0, clipped: 0, grain: 0 });
      return { L: area([0.4, 0.3, 0.2]), R: area([0.2, 0.3, 0.4]) };
    });
    const { L, R } = averageAreas(frames);
    [2, 1, 0.5].forEach((want, i) => assert.ok(Math.abs(Math.log(L.rgb[i] / R.rgb[i] / want)) < 0.005));
  }
});
