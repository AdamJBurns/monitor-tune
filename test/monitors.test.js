// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// The same calibration on pretend monitors from other makers, each awkward in a different way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../server.js';
import { makerFromEdid, parseCapabilities } from '../lib/ddc.js';
import { controls, describe } from '../lib/monitors.js';
import { ANY, FAMILIES } from '../lib/menus.js';
import { BrightnessModel, VCP, suggestWhite } from '../lib/osd.js';
import { PRIMARIES } from '../lib/color.js';
import { SimDisplays, Scene, simPhone } from './sim-app.js';
import { trueGreyError } from './sim.js';
import { CAPS, OTHERS } from './others.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Start the real server around a pretend monitor and phone. */
async function rig(t, port, other, setup = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mt-other-'));
  const displays = new SimDisplays(structuredClone(other));
  setup(displays);
  const { session, stop } = await start({ displays, settleMs: 5, pace: 0.02, dataDir: join(dir, 'data'), profileDir: join(dir, 'profiles'), localPort: port, lanPort: port + 1, windows: false });
  t.after(stop);
  const st = session.state;
  session.on('change', () => { const { seq } = st.stage; session.ack('desk', seq); session.ack('ref', seq); });
  const scene = new Scene(displays, session);
  t.after(simPhone(st.links, scene));
  const until = async (what, f, ms = 20000) => {
    const end = Date.now() + ms;
    while (!f()) { if (Date.now() > end) throw new Error(`Timed out: ${what} ${JSON.stringify({ step: st.step, white: st.white, colours: st.colours, error: st.error, busy: st.busy, menu: st.monitor, turns: session.autoTurns })}`); await wait(10); }
    assert.equal(st.error, null, what);
  };
  await until('phone', () => session.phone.connected);
  const page = () => scene.guides.at(-1);
  const said = (re) => scene.guides.some((g) => re.test(`${(g.path ?? []).join(' › ')} | ${g.title} | ${g.text}`));
  return { dir, displays, session, st, scene, until, page, said, A: displays.mons.A, B: displays.mons.B };
}
const match = ({ A, B, st }) => {
  const b = B.linear([1, 1, 1]), r = A.linear(st.white.code).map((v, i) => v / b[i]);
  return Math.max(...r) / Math.min(...r);
};
/** No screen may name another monitor's menu. */
const noRog = ({ scene, session }) => assert.doesNotMatch(JSON.stringify([scene.guides, session.state.checks, session.view().device]), /\bROG\b|GameVisual|Wide Gamut|Racing/);

test('reads what a monitor says about itself', () => {
  const caps = parseCapabilities(CAPS);
  assert.deepEqual(caps.get(0x14), [5, 8, 11]);
  assert.ok(caps.has(0x1a) && caps.has(0xdf) && !caps.has(0x72) && !caps.has(0x0f), 'values in brackets are not controls');
  for (const odd of [null, '', 'vcp', 'vcp(', '(vcp(10 12', 'vcp()']) assert.ok(parseCapabilities(odd) instanceof Map);
  const edid = Buffer.alloc(128);
  edid.writeUInt16BE(0x10ac, 8);
  assert.equal(makerFromEdid(edid), 'DEL');
  assert.equal(makerFromEdid(Buffer.alloc(128)), null);
});

test('uses only controls the monitor has, and never guesses what a code means', () => {
  const dell = describe({ name: 'Some Monitor', maker: 'XXX', primaries: PRIMARIES.wide });
  const tops = Object.fromEntries(Object.values(VCP).map((c) => [c, 100]));
  assert.deepEqual(Object.keys(controls(dell, { tops, caps: parseCapabilities(CAPS) })).sort(), ['blue', 'brightness', 'colorTemp', 'contrast', 'green', 'red']);
  assert.deepEqual(controls(dell, { tops: { [VCP.brightness]: 80 }, caps: new Map() }), { brightness: { code: 0x10, top: 80 } });
  assert.deepEqual([dell.known, dell.range], [false, 'wide']);
  assert.equal(describe({ name: 'X', primaries: PRIMARIES.srgb }).range, 'standard');
  assert.equal(describe({ name: 'X', primaries: null }).range, 'unknown');
  assert.equal(describe({ name: 'Generic PnP Monitor' }).word, 'monitor');
});

test('learns how far a brightness step goes', () => {
  const lum = (b) => 90 + 2.6 * b; // an LCD that is still bright at 0
  const model = new BrightnessModel();
  let brightness = 90, turns = 0;
  for (; turns < 6; turns++) {
    const level = Math.log(130 / lum(brightness));
    model.observe(brightness, level, 'same');
    const a = suggestWhite({ gains: [50, 50, 50], ceiling: 50, brightness, need: [level, level, level], power: [1, 1, 1], darkest: model.darkest });
    if (a.brightnessOk) break;
    brightness = a.brightness;
  }
  assert.ok(turns <= 3 && Math.abs(lum(brightness) / 130 - 1) < 0.05, `${turns} turns, brightness ${brightness}`);
});

test('a wide LCD whose modes differ and whose colours are neutral at 50', async (t) => {
  const r = await rig(t, 4750, OTHERS.lcd);
  const { displays, session, st, until, said, A } = r;
  assert.equal(st.target, 'B', 'a monitor that is known starts first');
  await session.selectDisplay('A', false);
  assert.equal(session.view().device.word, 'WIDE 27');
  const menuBefore = await displays.readMonitor('A', Object.values(VCP));
  await session.go('ready');
  assert.ok(st.checks.some((c) => c.id === 'colorSpace' && c.label === 'sRGB'));
  await session.begin();
  await session.setRefKind('twin');
  void session.startWhite();
  await until('white', () => st.white.phase === 'locked' || st.error);
  console.log('wide LCD: gains', A.gain, 'brightness', A.brightness, 'match', match(r).toFixed(3));
  assert.ok(displays.log.every(([, code]) => code === VCP.brightness), 'nothing that could knock it out of its sRGB mode');
  assert.match(st.white.how, /in software/);
  assert.equal(r.scene.guides.findLast((g) => g.meters).meters.length, 1, 'only Brightness is shown');
  assert.ok(match(r) < 1.03);
  await session.finishWhite();
  void session.startGreys();
  await until('greys', () => st.colours.phase === 'wide' || st.error, 30000);
  assert.ok(trueGreyError(A, 2.2).mean < 1.3);
  await until('says what to look for', () => said(/Picture mode \| Set it to its most colourful mode/));
  A.space = 'wide';
  await until('learned', () => st.colours.phase === 'back' || st.error);
  A.space = 'srgb';
  await until('colours done', () => st.step === 'result' || st.error);
  console.log('wide LCD: colours', st.colours.items.map((i) => `${i.id} ${i.after.toFixed(1)}`).join(', '));
  assert.ok(st.colours.ok || st.colours.unclear);
  await session.keep();
  assert.match(readdirSync(join(r.dir, 'profiles'))[0], /WIDE 27/);
  await session.putBack();
  assert.deepEqual(await displays.readMonitor('A', Object.values(VCP)), menuBefore);
  noRog(r);
});

test('an sRGB office monitor: skips colours and says why', async (t) => {
  const r = await rig(t, 4752, OTHERS.office);
  const { session, st, until, A } = r;
  await session.selectDisplay('A', false);
  await session.go('ready');
  assert.ok(!st.checks.some((c) => c.id === 'colorSpace'), 'nothing to switch');
  await session.begin();
  await session.setRefKind('twin');
  void session.startWhite();
  await until('white', () => st.white.phase === 'locked' || st.error);
  assert.ok(match(r) < 1.03);
  await session.finishWhite();
  void session.startGreys();
  await until('result', () => st.step === 'result' || st.error, 30000);
  assert.ok(trueGreyError(A, 2.2).mean < 1.3);
  await session.keep();
  assert.match(readdirSync(join(r.dir, 'profiles'))[0], /OFFICE-24/, 'a slash in the name is fine');
  noRog(r);
});

test('a picture mode that ignores red, green and blue: says so, then finishes in software', async (t) => {
  const r = await rig(t, 4754, OTHERS.locked);
  const { session, st, until, A, displays } = r;
  await session.selectDisplay('A', false);
  await session.go('ready');
  await session.begin();
  await session.setRefKind('twin');
  void session.startWhite();
  await until('white', () => st.white.phase === 'locked' || st.error);
  assert.match(st.white.how, /ignores changes to red, green and blue/);
  assert.ok(displays.log.filter(([, code]) => code === VCP.colorTemp).length <= 2, 'soon stops asking');
  assert.ok(match(r) < 1.03, `software made up the difference: ${match(r)}`);
  noRog(r);
});

test('a screen with no controls at all: the person sets the menu, the app measures', async (t) => {
  const r = await rig(t, 4756, OTHERS.none);
  const { session, st, until, page, A, displays } = r;
  await session.selectDisplay('A', false);
  assert.equal(session.view().canAuto, false);
  await session.go('ready');
  assert.ok(st.checks.filter((c) => c.path).every((c) => c.set === undefined));
  assert.ok(st.checks.some((c) => c.id === 'ddc'));
  await session.begin();
  assert.equal(displays.log.length, 0);
  await session.setRefKind('twin');
  void session.startWhite();
  await until('advice', () => st.white.live || st.error);
  session.setKnown({ red: 50 });
  session.setKnown({ brightness: 40 });
  assert.deepEqual(session.menuValues().gains, [50, 50, 50]);
  // A person following whatever the phone says.
  for (let n = 0; n < 14 && !(st.white.live.colourOk && st.white.live.brightnessOk); n++) {
    await wait(500);
    const [, what, value] = /^Set (Red|Green|Blue|Brightness) to (\d+)$/.exec(page().title) ?? [];
    if (!what) continue;
    if (what === 'Brightness') A.brightness = +value; else A.gain = A.gain.map((g, i) => (['Red', 'Green', 'Blue'][i] === what ? +value : g));
    session.setKnown({ [what.toLowerCase()]: +value });
  }
  assert.ok(st.white.live.colourOk && st.white.live.brightnessOk, JSON.stringify(st.white.live));
  assert.ok(Math.max(...A.gain) <= 50);
  await session.lockWhite();
  assert.ok(match(r) < 1.03);
  await session.finishWhite();
  void session.startGreys();
  await until('result', () => st.step === 'result' || st.error, 30000);
  assert.ok(trueGreyError(A, 2.2).mean < 1.3);
  noRog(r);
});

test('User mode with values of its own: starts from them and puts them back', async (t) => {
  const r = await rig(t, 4758, OTHERS.user, (displays) => {
    // In a preset the monitor reports 100 for each, whatever User mode holds.
    const read = displays.readMonitor.bind(displays);
    displays.readMonitor = async (id, codes) => {
      const v = await read(id, codes);
      if (id === 'A' && displays.extra.A.temp !== 11) for (const c of [VCP.red, VCP.green, VCP.blue]) if (c in v) v[c] = 100;
      return v;
    };
  });
  const { session, st, until, A, displays } = r;
  await session.selectDisplay('A', false);
  await session.go('ready');
  await session.begin();
  await session.setRefKind('twin');
  void session.startWhite();
  await until('white', () => st.white.phase === 'locked' || st.error);
  assert.ok(Math.max(...A.gain) <= 50 && match(r) < 1.03, `${A.gain} ${match(r)}`);
  assert.equal(displays.extra.A.temp, 11);
  await session.putBack();
  assert.deepEqual([A.gain, displays.extra.A.temp, A.brightness], [[50, 50, 50], 5, 60]);
});

for (const [kind, says] of [['pretends', 'reports changes it never makes'], ['stale', 'makes changes it never reports']]) {
  test(`a monitor that ${says}: the camera decides what is true`, async (t) => {
    const r = await rig(t, kind === 'stale' ? 4760 : 4762, OTHERS[kind]);
    const { session, st, until, A, displays } = r;
    await session.selectDisplay('A', false);
    await session.go('ready');
    await session.begin();
    await session.setRefKind('twin');
    void session.startWhite();
    await until('white', () => st.white.phase === 'locked' || st.error);
    console.log(kind, 'gains', A.gain, 'brightness', A.brightness, 'match', match(r).toFixed(3), 'writes', displays.log.length, st.white.how ?? '');
    assert.ok(match(r) < 1.03);
    assert.equal(!!st.white.how, kind === 'pretends');
    assert.equal(A.gain.some((g) => g < 100), kind === 'stale');
    await session.putBack();
    assert.deepEqual([A.gain, A.brightness], [[100, 100, 100], 40], 'put back even though it never admits to the change');
  });
}

test('a known range: its own menu names, and control in sRGB mode where that works', async (t) => {
  const r = await rig(t, 4764, OTHERS.lg);
  const { session, st, until, said, A, displays } = r;
  await session.selectDisplay('A', false);
  const { device } = session.view();
  assert.deepEqual([device.word, device.space.wide], ['LG', 'Gamer 1']);
  assert.match(device.source, /27GR95QE manual/);
  await session.go('ready');
  assert.deepEqual(st.checks.find((c) => c.id === 'colorSpace').path, ['Game Mode']);
  await session.begin();
  await session.setRefKind('twin');
  void session.startWhite();
  await until('white', () => st.white.phase === 'locked' || st.error);
  assert.ok(match(r) < 1.03 && A.gain.some((g) => g < 50) && Math.max(...A.gain) <= 50);
  assert.ok(!displays.log.some(([, code]) => code === VCP.colorTemp), 'colour temperature is left alone in sRGB mode');
  await session.finishWhite();
  void session.startGreys();
  await until('colours', () => st.colours.phase === 'wide' || st.error, 30000);
  assert.equal(st.greys.advice.change, false, 'Gamma has no numbers in this menu');
  A.space = 'wide';
  await until('learned', () => st.colours.phase === 'back' || st.error);
  A.space = 'srgb';
  await until('names the colour', () => said(/Picture Adjust › Six Color \| Turn Green down a step/) || st.error);
  noRog(r);
});

test('a wide monitor with no sRGB mode: never asks for one, and skips the colour step', async (t) => {
  const r = await rig(t, 4766, OTHERS.noSrgb);
  const { session, st, until, A } = r;
  await session.selectDisplay('A', false);
  const { device } = session.view();
  assert.deepEqual([device.word, device.space, device.range, device.learns], ['INZONE', null, 'wide', false]);
  assert.match(device.source, /no sRGB mode/);
  assert.deepEqual(session.primaries, OTHERS.noSrgb.primaries, 'the profile describes what the screen really shows');
  await session.go('ready');
  assert.ok(!st.checks.some((c) => c.id === 'colorSpace'));
  await session.begin();
  await session.setRefKind('twin');
  void session.startWhite();
  await until('white', () => st.white.phase === 'locked' || st.error);
  assert.ok(match(r) < 1.03 && A.gain.some((g) => g < 50), 'no sRGB mode to protect, so its own controls are used');
  await session.finishWhite();
  void session.startGreys();
  await until('result', () => st.step === 'result' || st.error, 30000);
  assert.ok(trueGreyError(A, 2.2).mean < 1.3);
  await session.go('colours');
  await until('says why', () => r.page().title === 'Colours need no check here');
  assert.doesNotMatch(JSON.stringify([r.scene.guides, st.checks]), /sRGB/);
  noRog(r);
});

test('every entry is complete', () => {
  const ids = new Set();
  for (const f of FAMILIES) {
    assert.ok(!ids.has(f.id), f.id);
    ids.add(f.id);
    const d = { ...ANY, ...f, menu: { ...ANY.menu, ...f.menu }, space: { ...ANY.space, ...f.space } };
    for (const p of [d.menu.brightness, d.menu.temp, d.menu.gains, d.menu.modes, ...Object.values(d.menu).filter((x) => x !== null), d.space.path, d.ddc, ...d.asks.filter((a) => a.id !== 'space').map((a) => a.path)]) assert.ok(Array.isArray(p) && p.length && p.every((x) => typeof x === 'string' && x), `${f.id} ${JSON.stringify(p)}`);
    for (const a of d.asks) assert.ok(a.id === 'space' || (a.label && a.detail !== undefined), `${f.id} ${a.id}`);
    assert.ok(d.opener && d.space.srgb && d.space.wide && (f.id === 'rog-pg27ucdm' || (f.from && f.exact)), f.id);
    assert.equal(d.asks.some((a) => a.id === 'space'), f.space !== null, `${f.id} asks for sRGB only if it has it`);
    assert.equal(new Set(d.asks.map((a) => a.id)).size, d.asks.length, f.id);
  }
  assert.deepEqual(FAMILIES.filter((f) => f.checked).map((f) => f.id), ['rog-pg27ucdm']);
});

test('names monitors really report find the right entry, and only one', () => {
  // Maker code, then names as they appear in the public linuxhw/EDID collection.
  const wanted = {
    'rog-pg27ucdm': ['AUS', 'PG27UCDM'], rog: ['AUS', 'PG32UCDP', 'PG27AQDM', 'PG34WCDM', 'PG42UQ', 'XG27AQDMG', 'XG27ACDNG'], 'rog-strix': ['AUS', 'XG27AQMR', 'ROG XG27UQR', 'XG27WCS'],
    'asus-tuf': ['AUS', 'VG27AQ3A', 'VG279QM', 'VG27AQ1A'], 'asus-tuf-2019': ['AUS', 'VG27A', 'VG27B', 'VG27WQ', 'VG259', 'VG259QR', 'VG279'], 'asus-vg278': ['AUS', 'VG278'], 'asus-vg249': ['AUS', 'VG249'], 'asus-va24e': ['AUS', 'VA24E'], 'asus-va27d': ['AUS', 'VA27D'], 'rog-pg279qm': ['AUS', 'ROG PG279QM'], 'asus-splendid': ['AUS', 'VA24D', 'VA24DQLB'], 'rog-strix-2020': ['AUS', 'ROG XG27AQ', 'XG27AQV'], 'asus-proart': ['AUS', 'PA279CV'], 'asus-va': ['AUS', 'VA27VQSE'],
    'lg-ultragear': ['GSM', 'LG ULTRAGEAR', 'LG ULTRAGEAR+'], 'samsung-odyssey': ['SAM', 'Odyssey G60SD', 'Odyssey G93SC'], 'samsung-odyssey-57': ['SAM', 'Odyssey G95NC'], 'samsung-smart': ['SAM', 'Odyssey G80SD', 'Smart M80D'],
    'samsung-odyssey-2020': ['SAM', 'LC27G7xT', 'LC49G95T'], 'samsung-odyssey-g5-2020': ['SAM', 'LC27G5xT', 'LC34G55T'], 'samsung-chg90': ['SAM', 'C49HG9x', 'C32HG7x'], 'samsung-jg5': ['SAM', 'C27JG5x', 'C32JG5x'], 'samsung-crg5': ['SAM', 'LC24RG50'], 'samsung-u32r59': ['SAM', 'U32R59x'], 'samsung-t35': ['SAM', 'LF24T35', 'LF27T450F'], 'samsung-s60a': ['SAM', 'LS27A600U', 'LS24A600N', 'LS27A800U'], 'samsung-crg9': ['SAM', 'C49RG9x'], 'samsung-magic-bright': ['SAM', 'LU28R55', 'U32J59x', 'S34J55x', 'C32R50x', 'C27F390', 'C24F390', 'C32F391'], 'samsung-s34a650': ['SAM', 'LS34A650U'], 'samsung-odyssey-2021': ['SAM', 'Odyssey G50A', 'Odyssey G40B', 'LS28AG700N', 'LS49AG95'], 'samsung-viewfinity': ['SAM', 'S32B80P'],
    alienware: ['DEL', 'AW3225QF'], 'dell-ultrasharp': ['DEL', 'DELL U2723QE'], 'dell-p': ['DEL', 'DELL P3223QE', 'DELL P2423D', 'DELL P3421W', 'DELL P2422HE'], 'dell-buttons': ['DEL', 'DELL P2419H', 'DELL S2722DC', 'DELL P2419HC', 'DELL S2721D', 'DELL S2721DS', 'DELL S2421HN', 'DELL P2720DC', 'DELL U4320Q'], 'dell-s2722qc': ['DEL', 'DELL S2722QC'], 'dell-u3219q': ['DEL', 'DELL U3219Q'], 'dell-u2520d': ['DEL', 'DELL U2520D'], 'dell-s3422dwg': ['DEL', 'DELL S3422DWG', 'DELL S2721DGF'], 'dell-u4919dw': ['DEL', 'DELL U4919DW'], 'dell-u3421we': ['DEL', 'DELL U3421WE'], 'dell-s3221qs': ['DEL', 'DELL S3221QS'], 'dell-g2724d': ['DEL', 'DELL G2724D'], 'dell-g3223q': ['DEL', 'DELL G3223Q'], 'dell-s3222dgm': ['DEL', 'DELL S3222DGM'],
    'msi-2025': ['MSI', 'MPG271QR X50'], 'msi-qdoled': ['MSI', 'MPG321URX OLED', 'MAG 321CUP', 'MAG 271QP X28'], 'msi-mag': ['MSI', 'MAG 274UPF E2', 'MAG274QRF-QD', 'MAG 275QF', 'MPG 274URF QD'], 'msi-optix': ['MSI', 'G24C4', 'G27CQ4', 'G32C4', 'G241', 'G271'],
    'aorus-oled': ['GBT', 'AORUS FO32U2P'], 'gigabyte-m': ['GBT', 'M27Q', 'M28U', 'M32UC', 'M34WQ'], 'gigabyte-g27q': ['GBT', 'G27Q', 'G27F'], 'gigabyte-g24f-2': ['GBT', 'G24F 2'], 'aorus-fv43u': ['GBT', 'AORUS FV43U'], 'aorus-cv27q': ['GBT', 'AORUS CV27Q'], 'aorus-fi27q': ['GBT', 'AORUS FI27Q'], 'aorus-fi32u': ['GBT', 'AORUS FI32U'], 'aorus-fo48u': ['GBT', 'AORUS FO48U'],
    'aoc-g3': ['AOC', 'Q27G3XMN'], 'aoc-agon-oled': ['AOC', 'AG276QZD'], 'aoc-g4': ['AOC', '24G4', 'Q27G4', 'CQ27G4', 'Q27G4N'], 'aoc-g4x': ['AOC', '27G4X', 'Q27G4X'], 'aoc-g2': ['AOC', '24G2W1G4', '27G2G8', 'Q27G2SG4', 'CU34G2XP'], 'aoc-q2790': ['AOC', 'Q2790'],
    'acer-predator': ['ACR', 'Predator X27U'], 'acer-nitro': ['ACR', 'XV272U V3', 'VG270', 'XV275K P3', 'EI242QR P', 'XB273U'], 'acer-srgb-switch': ['ACR', 'KC242Y', 'KC242Y A', 'CB271', 'B247Y'], 'acer-lightsense': ['ACR', 'XV282K KV', 'XB283K KV'], 'acer-xv273k': ['ACR', 'XV273K'], 'acer-xz322qu': ['ACR', 'XZ322QU'],
    'benq-pd': ['BNQ', 'BenQ PD2725U'], 'benq-mobiuz': ['BNQ', 'BenQ EX2710Q', 'BenQ EX3210U'], 'benq-ew': ['BNQ', 'BenQ EW2790U'], 'benq-ew-2018': ['BNQ', 'BenQ EW3270U', 'BenQ EL2870U'], 'benq-gw': ['BNQ', 'BenQ GW2480', 'BenQ GL2580'], 'benq-ew-2019': ['BNQ', 'BenQ EW2480', 'BenQ EW3280U'], 'benq-pd2700u': ['BNQ', 'BenQ PD2700U'], 'benq-ex2780q': ['BNQ', 'BenQ EX2780Q'], 'benq-ma': ['BNQ', 'BenQ MA320U'],
    'viewsonic-vp': ['VSC', 'VP2756-4K'], 'viewsonic-xg-vx': ['VSC', 'XG2431', 'VX2780-2K', 'VX2728-QHD'], 'viewsonic-xg-oled': ['VSC', 'XG272-2K-OLED'], 'viewsonic-vx3276': ['VSC', 'VX3276-QHD', 'VX3276-FHD', 'VX3276-UHD'], 'viewsonic-xg2405': ['VSC', 'XG2405'], 'viewsonic-vx3211-4k': ['VSC', 'VX3211-4K'], 'viewsonic-vp-custom': ['VSC', 'VP2458', 'VP2768-4k'],
    'philips-evnia': ['PHL', '27M2N8500'], 'philips-momentum': ['PHL', 'PHL 279M1RV'], 'philips-business': ['PHL', '279P1', '241B8Q'], 'philips-e8': ['PHL', 'PHL 276E8F'], 'philips-v8-e1': ['PHL', 'PHL 241V8', 'PHL 322E1'], 'philips-e1-gaming': ['PHL', 'PHL 272E1GJ'], 'philips-b1': ['PHL', '243B1', '346B1C'],
    'hp-omen-27u': ['HPN', 'OMEN 27u'], 'hp-omen-2023': ['HPN', 'OMEN 27k', 'OMEN 27qs'], 'lenovo-legion': ['LEN', 'Legion R27fc-30'], 'lenovo-thinkvision': ['LEN', 'P27h-30', 'T27i-30'], 'lenovo-thinkvision-20': ['LEN', 'T27h-20', 'P27h-20', 'P27q-20'], 'lenovo-thinkvision-34': ['LEN', 'T34w-20', 'P34w-20'],
    'sony-inzone-m9': ['SNY', 'SDMU27M90*30'], 'sony-inzone-m10s': ['SNY', 'SDM27Q10S*10'], 'corsair-xeneon-oled': ['CRM', '27QHD240'], 'corsair-xeneon-lcd': ['CRM', '32UHD144'],
    'coolermaster-gp2711': ['CMI', 'GP2711'], 'eizo-cs2740': ['ENC', 'CS2740', 'CS2731', 'CS2420'], 'eizo-ev': ['ENC', 'EV2795', 'EV2456', 'EV2785', 'EV2451', 'EV3285'], 'iiyama-gmaster': ['IVM', 'PL2470H', 'PL2770QS'],
  };
  const hits = (maker, name) => FAMILIES.filter((f) => f.match({ maker, name })).map((f) => f.id);
  for (const [id, [maker, ...names]] of Object.entries(wanted)) for (const name of names) assert.deepEqual(hits(maker, name), [id], `${maker} ${name}`);
  assert.deepEqual(FAMILIES.map((f) => f.id).filter((id) => !wanted[id]), [], 'every entry is reached by a real name');
  // Older or different menus, shared names, and other makers: plain words, never a wrong name.
  const plain = {
    AUS: ['ROG PG278QR', 'ROG PG259QN', 'ROG XG27AQM', 'PG32UQ', 'XG49V', 'VG248QE', 'PA238Q', 'VA27EHE', 'VA24DCP', 'VA24EHF', 'VA27DQF', 'VG278QR', 'VG279QR', 'VG258QM', 'PG279QE'], GSM: ['27GL850', '24GM77', 'LG ULTRAWIDE', 'LG HDR 4K'], SAM: ['Odyssey G5', 'Odyssey G7', 'Odyssey G95C', 'U28E590', 'C34H89x', 'S24R65x', 'LF24T450G', 'LC27RG50'],
    DEL: ['DELL U2410', 'DELL S2722DGM', 'DELL P2422H', 'DELL P2720D', 'DELL S2721QS', 'DELL S2721HGF', 'DELL U2720Q', 'DELL U4021QW'], MSI: ['MAG241C', 'MAG274R', 'G27C4 E2', 'G27C4X', 'G241V', 'G271CQP', 'MAG321CURV'], GBT: ['G27QC A', 'G27F 2', 'G24F', 'M27F A', 'M27Q3', 'GS27QC', 'AORUS FI27Q-P', 'AORUS CV27F', 'AORUS FI32Q X'], AOC: ['Q27G4ZD', 'U27G4R', '24G42E', 'Q27G3Z', 'U2790B'],
    ACR: ['XB273U GX', 'XZ322QU S', 'B247Y E', 'B286HK', 'KG271', 'VG240Y', 'CB271HU', 'KA242Y'], BNQ: ['ZOWIE XL LCD', 'BenQ EX2710', 'BenQ EX271Q', 'BenQ GW2790', 'BenQ EW2880U', 'BenQ PD2700Q'], VSC: ['VX3211-2K', 'VX2758-SERIES', 'VP2768 Series', 'VX3276'], PHL: ['PHL 276E8V', '272B9', 'PHL 272E1GZ', '243B1JH', 'PHL 241V8LB'], IVM: ['PL2792Q', 'PL2792UH'],
    ENC: ['EV2360', 'EV2450', 'CS2730'], HPN: ['OMEN by HP 27', 'OMEN 27c'], LEN: ['T24i-20', 'T27p-30'], SNY: ['SDM-HX93'], XYZ: ['U2723QE', 'M27Q'],
  };
  for (const [maker, names] of Object.entries(plain)) for (const name of names) assert.deepEqual(hits(maker, name), [], `${maker} ${name}`);
});
