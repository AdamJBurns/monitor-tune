// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Menu names, by range of monitors. Every name here was read in the manual or review given beside it.
// To add a monitor: copy an entry, use only names you can see in its menu or manual, and leave out what
// you can't confirm. Anything left out is described in plain words instead; null means it has no such item.
//
// match(display)  which monitors an entry describes, by maker code and name from the monitor itself. Keep it to
//                 the models and years that share the menu: a wrong name is worse than a plain description
// word            what to call it in a sentence
// from, exact     whose manual the names came from, and which names that manual covers
// menu            menu paths by control
// user            the choice that unlocks red, green and blue
// gammaNumbers    the Gamma menu shows real numbers such as 2.2
// space           how to reach sRGB and the panel's full range; `keepsGains` if red, green and blue still work in sRGB.
//                 null means the manual lists no sRGB mode
// ddc             where to allow control from the PC
// checked         every control code was tried on a real one, so the app may use them all
// asks            settings only the person can change

import { PRIMARIES } from './color.js';
import { USER_MODE } from './osd.js';

const ask = (id, path, label, detail) => ({ id, path, label, detail });
const off = (id, path, detail) => ask(id, path, 'Off', detail);
const usual = (id, path, detail) => ask(id, path, 'Its default', detail);
const SPACE = { id: 'space' };
const YELLOW = 'It tints white yellow.';
const LIFTS = 'It lifts dark greys.';
const SHADOWS = 'It makes dark greys lighter or darker.'; // turning it up lifts them on most makes, but darkens them on Samsung's
const DIMS = 'It changes brightness by itself, so readings wouldn’t agree.';
const DIMMING = 'It changes brightness with the picture.';
const BLUR = 'It dims the screen.';
const EDGES = 'It exaggerates edges.';
const RECOLOURS = 'It recolours the picture.';
const ROOM = 'It follows the light in the room, so readings wouldn’t agree.';
const EVEN = 'Keeps white equally bright whatever is on screen, so readings stay comparable.';

const lgUltraGear = {
  // Older models report a number such as 27GL850, and had other menus. 27GR95QE/27GS95QE manual; opening, Gamer 1 and Brightness Level from TFTCentral's 39GX950B review.
  id: 'lg-ultragear', word: 'LG', match: (d) => d.maker === 'GSM' && /ULTRAGEAR/i.test(d.name), from: 'LG’s 27GR95QE manual', exact: /27G[RS]95QE/i,
  opener: 'Press the joystick under the screen to open it.',
  menu: {
    brightness: ['Picture Adjust', 'Brightness'], contrast: ['Picture Adjust', 'Contrast'], temp: ['Picture Adjust', 'Color Temp'], gains: ['Picture Adjust', 'R/G/B'],
    saturation: null, sixAxis: ['Picture Adjust', 'Six Color'], gamma: ['Picture Adjust', 'Gamma'], modes: ['Game Mode'],
  },
  user: 'Custom', gammaNumbers: false, space: { path: ['Game Mode'], srgb: 'sRGB', wide: 'Gamer 1', keepsGains: true },
  asks: [SPACE, usual('shadowBoost', ['Game Adjust', 'Black Stabilizer'], SHADOWS), off('energy', ['General', 'SMART ENERGY SAVING'], DIMS), ask('uniform', ['Brightness Level'], 'Uniform, if yours has it', EVEN)],
};

const samsungStandard = {
  // S27DG60*S, S27DG61*S, S27FG81*S and S27FG90*X manual, and the S49CG93*S one. Colour space options from reviews of the G80SD and G60SD.
  id: 'samsung-odyssey', word: 'Odyssey', match: (d) => d.maker === 'SAM' && /DG6[01]|G6[01]SD|G93SC|FG81|G81SF|FG90|G90XF/i.test(d.name), from: 'Samsung’s Odyssey manual', exact: /./,
  opener: 'Press the button behind the monitor, then choose Menu.',
  menu: {
    brightness: ['Picture', 'Brightness'], contrast: ['Picture', 'Contrast'], temp: ['Picture', 'Color Tone'], gains: ['Picture', 'White Balance'],
    saturation: ['Picture', 'Color'], sixAxis: null, gamma: ['Picture', 'Gamma'], modes: ['Picture', 'Picture Mode'],
  },
  user: null, gammaNumbers: false, space: { path: ['Picture', 'Color Space Settings'], srgb: 'Auto', wide: 'Native' },
  asks: [
    SPACE, off('blueLight', ['Picture', 'Eye Saver Mode'], 'It tints white yellow and locks the colour settings.'), off('dynamic', ['Picture', 'Contrast Enhancer'], 'It bends greys to suit the picture.'),
    usual('shadowBoost', ['Game', 'Black Equalizer'], SHADOWS), off('energy', ['System', 'Save Energy'], DIMS),
  ],
};

const samsungSmart = {
  // Samsung's Smart monitor e-Manual (M5, M7, M8, G9, Ark); Auto and Native from TFTCentral's G80SD review.
  id: 'samsung-smart', word: 'Samsung', match: (d) => d.maker === 'SAM' && /G80SD|G95S[CD]|\bARK\b|SMART ?M|\bM[578]\d?[A-D]?\b/i.test(d.name), from: 'Samsung’s Smart Monitor manual', exact: /./,
  opener: 'Press Settings on its remote or the joystick behind it, then choose All Settings.',
  menu: {
    brightness: ['Picture', 'Expert Settings', 'Brightness'], contrast: ['Picture', 'Expert Settings', 'Contrast'], temp: ['Picture', 'Expert Settings', 'Colour Tone'], gains: ['Picture', 'Expert Settings', 'White Balance'],
    saturation: ['Picture', 'Expert Settings', 'Colour'], sixAxis: null, gamma: ['Picture', 'Expert Settings', 'Gamma'], modes: ['Picture', 'Picture Mode'],
  },
  user: null, gammaNumbers: false, space: { path: ['Picture', 'Expert Settings', 'Colour Space Settings'], srgb: 'Auto', wide: 'Native' },
  asks: [
    SPACE, off('blueLight', ['Picture', 'Eye Care', 'Eye Saver Mode'], 'It tints white yellow and locks the colour settings.'), off('adaptive', ['Picture', 'Eye Care', 'Adaptive Picture'], DIMS),
    off('dynamic', ['Picture', 'Expert Settings', 'Contrast Enhancer'], 'It bends greys to suit the picture.'), off('energy', ['Brightness Optimisation'], DIMS),
  ],
};

const alienware = {
  // AW2725DF manual; what each mode allows from TFTCentral's AW3225QF review.
  id: 'alienware', word: 'Alienware', match: (d) => d.maker === 'DEL' && /\bAW\d\d2[2-9]/i.test(d.name), from: 'Dell’s AW2725DF manual', exact: /AW2725DF/i,
  opener: 'Press the joystick on the monitor, then choose Menu.',
  menu: {
    brightness: ['Brightness/Contrast', 'Brightness'], contrast: ['Brightness/Contrast', 'Contrast'], temp: ['Game', 'Preset Modes'], gains: ['Game', 'Preset Modes', 'Custom Color'],
    saturation: null, sixAxis: null, gamma: ['Game', 'Preset Modes', 'Creator'], modes: ['Game', 'Preset Modes'],
  },
  user: 'Custom Color', gammaNumbers: true, gammaNote: 'Creator can start at 1.8, which makes everything look washed out.', space: { path: ['Game', 'Preset Modes'], srgb: 'Creator, with Color Space on sRGB', wide: 'Custom Color' },
  asks: [SPACE, ask('shadowBoost', ['Game', 'Dark Stabilizer'], '0', LIFTS), off('vision', ['Game', 'AlienVision'], RECOLOURS), off('smartHdr', ['Display', 'Smart HDR'], 'HDR bypasses the colour controls.')],
};

const ultraSharp = {
  // U2725QE/U3225QE manual.
  id: 'dell-ultrasharp', word: 'Dell', match: (d) => d.maker === 'DEL' && /\bU\d\d2[2-9]|\bU3023E/i.test(d.name), from: 'Dell’s U2725QE manual', exact: /U(27|32)25QE/i,
  opener: 'Press the joystick behind the monitor, then push it up.',
  menu: {
    brightness: ['Brightness/Contrast', 'Brightness'], contrast: ['Brightness/Contrast', 'Contrast'], temp: ['Color', 'Preset Modes'], gains: ['Color', 'Preset Modes', 'Custom Color'],
    saturation: null, sixAxis: null, gamma: null, modes: ['Color', 'Preset Modes'],
  },
  user: 'Custom Color', space: { path: ['Color', 'Preset Modes'], srgb: 'Color Space, then sRGB', wide: 'Custom Color' },
  asks: [SPACE, off('autoBrightness', ['Auto Brightness'], DIMS), off('autoTemp', ['Auto Color Temp.'], 'It shifts white to match the room.'), off('smartHdr', ['Smart HDR'], 'HDR bypasses the colour controls.')],
};

const msiMode = {
  // MPG 271QR QD-OLED X50 manual. User as the full range from a Tom's Hardware review of the 271QRX.
  id: 'msi-2025', word: 'MSI', match: (d) => d.maker === 'MSI' && /X50/i.test(d.name), from: 'MSI’s MPG 271QR X50 manual', exact: /271QR/i,
  opener: 'Press the Navi Key to open it.',
  menu: {
    brightness: ['Mode', 'Brightness'], contrast: ['Mode', 'Contrast'], temp: ['Mode', 'Color Temperature'], gains: ['Mode', 'Color Temperature', 'Customize'],
    saturation: ['Mode', 'Saturation'], sixAxis: ['Mode', 'Six-Axis Color'], gamma: ['Mode', 'Gamma'], modes: ['Mode'],
  },
  user: 'Customize', gammaNumbers: true, space: { path: ['Mode'], srgb: 'sRGB', wide: 'User' },
  asks: [SPACE, off('blueLight', ['Low Blue Light'], YELLOW), off('vision', ['AI Vision'], 'It lifts dark greys and recolours the picture.'), off('sharpen', ['Image Enhancement'], EDGES), off('autoBrightness', ['AI Brightness'], DIMS)],
};

const msiPro = {
  // MAG 321CUP and MPG 321CURX QD-OLED manual.
  id: 'msi-qdoled', word: 'MSI', match: (d) => d.maker === 'MSI' && /OLED|321CU(P|RX)|(MAG|MPG) ?271QPX?\b|URX\b|(?<!C)QRX\b/i.test(d.name), from: 'MSI’s MPG 321CURX manual', exact: /321CU/i,
  opener: 'Press the Navi Key to open it.',
  menu: {
    brightness: ['Image', 'Brightness'], contrast: ['Image', 'Contrast'], temp: ['Image', 'Color Temperature'], gains: ['Image', 'Color Temperature', 'Customization'],
    saturation: null, sixAxis: null, gamma: null, modes: ['Professional', 'Pro Mode'],
  },
  user: 'Customization', space: { path: ['Professional', 'Pro Mode'], srgb: 'sRGB', wide: 'User' },
  asks: [SPACE, off('blueLight', ['Low Blue Light'], YELLOW), off('vision', ['AI Vision'], 'It lifts dark greys and recolours the picture.'), off('shadowBoost', ['Gaming', 'Night Vision'], LIFTS), off('sharpen', ['Image Enhancement'], EDGES)],
};

const aorusOled = {
  // FO32U2P/FO32U2/FO27Q3 manual; sRGB mode and APL Stabilize from TFTCentral's FO32U2P review.
  id: 'aorus-oled', word: 'AORUS', match: (d) => d.maker === 'GBT' && /FO32U2P?\b|FO27Q3/i.test(d.name), from: 'Gigabyte’s FO32U2 manual', exact: /./,
  opener: 'Press the Control button under the monitor, then push it up.',
  menu: { modes: ['Picture Mode'], saturation: null, sixAxis: null },
  space: { path: ['Picture Mode'], srgb: 'sRGB' },
  asks: [SPACE, ask('uniform', ['OLED Care', 'APL Stabilize'], 'Low', EVEN), usual('shadowBoost', ['Settings', 'Gaming', 'Black Equalizer 2.0'], SHADOWS), off('sharpen', ['Settings', 'Gaming', 'Super Resolution'], EDGES)],
};

const aocLcd = {
  // Q27G3XMN manual.
  id: 'aoc-g3', word: 'AOC', match: (d) => d.maker === 'AOC' && /Q27G3XMN/i.test(d.name), from: 'AOC’s Q27G3XMN manual', exact: /./,
  opener: 'Press the Menu button, then use < and >.',
  menu: {
    brightness: ['Luminance', 'Brightness'], contrast: ['Luminance', 'Contrast'], temp: ['Color Setup', 'Color Temp.'], gains: ['Color Setup', 'Color Temp.', 'User'],
    saturation: ['Game Setting', 'Game Color'], sixAxis: null, gamma: ['Luminance', 'Gamma'], modes: ['Luminance', 'Eco Mode'],
  },
  user: 'User', gammaNumbers: false, space: { path: ['Color Setup', 'Color Gamut'], srgb: 'sRGB', wide: 'Panel Native' },
  asks: [SPACE, ask('mode', ['Luminance', 'Eco Mode'], 'Standard', null), off('blueLight', ['Color Setup', 'LowBlue Mode'], YELLOW), off('dynamic', ['Luminance', 'DCR'], DIMS), off('dimming', ['Luminance', 'Local Dimming'], DIMMING), usual('shadowBoost', ['Game Setting', 'Shadow Control'], SHADOWS)],
};

const aocOled = {
  // AGON PRO AG276QZD manual.
  id: 'aoc-agon-oled', word: 'AGON', match: (d) => d.maker === 'AOC' && /AG276QZD\b/i.test(d.name), from: 'AOC’s AG276QZD manual', exact: /./,
  opener: 'Press the Menu button to open it.',
  menu: { ...aocLcd.menu, modes: ['Luminance', 'ECO Mode'] },
  user: 'User', gammaNumbers: false, space: { path: ['Color Setup', 'Color Gamut'], srgb: 'sRGB', wide: 'Panel Native' },
  asks: [SPACE, ask('mode', ['Luminance', 'ECO Mode'], 'Standard', null), off('blueLight', ['Color Setup', 'LowBlue Mode'], YELLOW), usual('shadowBoost', ['Game Setting', 'Shadow Control'], SHADOWS)],
};

const rogPg27ucdm = {
  // ASUS's PG27UCDM guide; control codes were read from the monitor itself.
  id: 'rog-pg27ucdm', word: 'ROG', match: (d) => /PG27UC/i.test(d.name),
  opener: 'Press the joystick behind the monitor to open it.', hand: 'the joystick',
  menu: {
    brightness: ['Image', 'Brightness'], contrast: ['Image', 'Contrast'], temp: ['Color', 'Color Temp.'], gains: ['Color', 'Color Temp.', 'User Mode'],
    saturation: ['Color', 'Saturation'], sixAxis: ['Color', 'Six-axis Saturation'], gamma: ['Color', 'Gamma'], modes: ['Gaming', 'GameVisual'],
  },
  user: 'User Mode', userTemp: USER_MODE, checked: true, gammaNumbers: true, ceiling: 100, set: { contrast: 80, saturation: 50 }, primaries: PRIMARIES.wide,
  space: { path: ['Color', 'Display Color Space'], srgb: 'sRGB', wide: 'Wide Gamut' },
  asks: [
    ask('gameVisual', ['Gaming', 'GameVisual'], 'Racing Mode', 'The monitor’s own default. The sRGB Cal mode locks the settings this app needs.'),
    SPACE,
    { ...ask('sixAxis', ['Color', 'Six-axis Saturation'], 'Default for all six colours', 'If you’ve ever changed one, put it back. The app learns true colours from there.'), goal: 'everyday' },
    ask('uniform', ['Image', 'Uniform Brightness'], 'On', EVEN),
    off('blueLight', ['Image', 'Blue Light Filter'], YELLOW),
    off('shadowBoost', ['Gaming', 'Shadow Boost'], LIFTS),
  ],
};

const rog = {
  // Other ROG OLEDs: the same names, but nothing about their codes is assumed.
  ...rogPg27ucdm, id: 'rog', match: (d) => d.maker === 'AUS' && /\b[PX]G\d\d[A-Z]{2}[DW]|\bPG4[28]UQ/i.test(d.name) && !rogPg27ucdm.match(d), from: 'ASUS’s PG27UCDM guide', exact: /PG27UC/i,
  opener: 'Press the joystick on the monitor to open it.', userTemp: null, checked: false, ceiling: null, set: {}, primaries: null,
};

const tuf = {
  // VG27AQ3A, VG279QM, VG259QM, VG27AC1A and VG279QM1A manuals. sRGB locks brightness too here.
  id: 'asus-tuf', word: 'TUF', match: (d) => d.maker === 'AUS' && /\bVG(\d{2,3}[A-Z]{1,4}\d[A-Z]|2[57]9QM)\b/i.test(d.name), from: 'ASUS’s VG27AQ3A manual', exact: /VG(27AQ3A|27AC1A|2[57]9QM)/i,
  opener: 'Press the 5-way button on the monitor to open it.', ddc: ['System Setup', 'OSD Setup'],
  menu: {
    brightness: ['Image', 'Brightness'], contrast: ['Image', 'Contrast'], temp: ['Color', 'Color Temp.'], gains: ['Color', 'Color Temp.', 'User Mode'],
    saturation: ['Color', 'Saturation'], sixAxis: null, gamma: null, modes: ['Gaming', 'GameVisual'],
  },
  user: 'User Mode', space: { path: ['Gaming', 'GameVisual'], srgb: 'sRGB Mode', wide: 'Racing Mode' },
  asks: [SPACE, ask('blueLight', ['Image', 'Blue Light Filter'], 'Level 0 or Off', YELLOW), off('dynamic', ['Image', 'ASCR'], DIMS), off('shadowBoost', ['Gaming', 'Shadow Boost'], LIFTS)],
};

const proArt = {
  // PA279CV manual. sRGB locks brightness too here.
  id: 'asus-proart', word: 'ProArt', match: (d) => d.maker === 'AUS' && /\bPA\d{2,3}[A-Z]+V\b/i.test(d.name), from: 'ASUS’s PA279CV manual', exact: /PA279CV/i,
  opener: 'Press the Menu button to open it.', ddc: ['System Setup', 'OSD Setup'],
  menu: {
    brightness: ['ProArt Palette', 'Brightness'], contrast: ['ProArt Palette', 'Contrast'], temp: ['ProArt Palette', 'Color Temp.'], gains: ['ProArt Palette', 'Color'],
    saturation: ['ProArt Palette', 'Saturation'], sixAxis: ['ProArt Palette', 'Color'], gamma: ['ProArt Palette', 'Gamma'], modes: ['ProArt Preset'],
  },
  user: null, gammaNumbers: true, space: { path: ['ProArt Preset'], srgb: 'sRGB', wide: 'Standard' },
  asks: [SPACE, ask('blueLight', ['Blue Light Filter'], 'Level 0', YELLOW), off('dynamic', ['Image', 'ASCR'], DIMS)],
};

const benqPd = {
  // PD3205U manual. Where it only gives an item's name, only the name is used.
  id: 'benq-pd', word: 'BenQ', match: (d) => d.maker === 'BNQ' && /\bPD\d\d(05|06|2[05])/i.test(d.name), from: 'BenQ’s PD3205U manual', exact: /PD3205U/i,
  opener: 'Press the controller on the monitor, then choose Color.',
  menu: {
    brightness: ['Color', 'Brightness'], contrast: ['Color', 'Contrast'], temp: ['Color', 'Color Temperature'], gains: ['Color', 'Color Temperature', 'User Define'],
    saturation: null, sixAxis: ['Saturation'], gamma: ['Gamma'], modes: ['Color', 'Color Mode'],
  },
  user: 'User Define', gammaNumbers: true, space: { path: ['Color', 'Color Mode'], srgb: 'sRGB' },
  asks: [SPACE],
};

const predator = {
  // Predator X27U manual.
  id: 'acer-predator', word: 'Predator', match: (d) => d.maker === 'ACR' && /\bX(27U|32|34 (S|GS|V|X)|39|45)/i.test(d.name), from: 'Acer’s X27U manual', exact: /X27U/i,
  opener: 'Press the joystick on the monitor, then choose Menu.', ddc: ['System', 'DDC/CI'],
  menu: {
    brightness: ['Picture', 'Brightness'], contrast: ['Picture', 'Contrast'], temp: ['Color', 'Color Temp'], gains: ['Color', 'Color Temp', 'User'],
    saturation: null, sixAxis: ['Color', '6-axis Saturate'], gamma: ['Color', 'Gamma'], modes: ['Color', 'Modes'],
  },
  user: 'User', gammaNumbers: true, space: { path: ['Color', 'Color Space'], srgb: 'sRGB', wide: 'General' },
  asks: [SPACE, ask('blueLight', ['Picture', 'Low Blue Light'], 'Standard', YELLOW), ask('uniform', ['Picture', 'Constant Brightness'], 'On', EVEN), usual('shadowBoost', ['Picture', 'Black Boost'], SHADOWS), off('sharpen', ['Picture', 'Super Sharpness'], EDGES)],
};

const viewSonicVp = {
  // VP2756-4K guide.
  id: 'viewsonic-vp', word: 'ViewSonic', match: (d) => d.maker === 'VSC' && /\bVP\d\d[5-8]6|\bVP\d{4}a\b/i.test(d.name), from: 'ViewSonic’s VP2756-4K guide', exact: /VP2756/i,
  opener: 'Press any button on the monitor, then choose the OSD Menu.',
  menu: {
    brightness: ['Color Adjust', 'Contrast/Brightness'], contrast: ['Color Adjust', 'Contrast/Brightness'], temp: ['Color Temperature'], gains: ['Gain'],
    saturation: null, sixAxis: ['Saturation'], gamma: ['Gamma'], modes: ['ViewMode'],
  },
  user: 'User', gammaNumbers: true, space: { path: ['Color Adjust', 'Standard Color'], srgb: 'sRGB', wide: 'its most colourful setting' },
  asks: [SPACE, off('mode', ['ViewMode'], 'Its presets change the colours.'), ask('dynamic', ['Advanced DCR'], '0', DIMS), usual('shadowBoost', ['Black Stabilization'], SHADOWS), ask('blueLight', ['Manual Image Adjust', 'Blue Light Filter'], '0', YELLOW)],
};

const evnia = {
  // Evnia 27M2N8500 manual.
  id: 'philips-evnia', word: 'Evnia', match: (d) => d.maker === 'PHL' && /\d\dM2N\d|EVNIA/i.test(d.name), from: 'the Philips 27M2N8500 manual', exact: /27M2N8500/i,
  opener: 'Press the joystick behind the monitor to open it.',
  menu: {
    brightness: ['SmartImage', 'Brightness'], contrast: ['SmartImage', 'Contrast'], temp: ['SmartImage', 'Color Temperature'], gains: ['SmartImage', 'R.G.B. Settings'],
    saturation: null, sixAxis: null, gamma: ['SmartImage', 'Gamma'], modes: ['SmartImage'],
  },
  user: null, gammaNumbers: true, space: { path: ['SmartImage', 'Color Space'], srgb: 'sRGB', wide: 'Native' },
  asks: [SPACE, off('blueLight', ['SmartImage', 'LowBlue Mode'], YELLOW), off('dynamic', ['SmartImage', 'SmartContrast'], DIMS), off('shadowBoost', ['Game Mode', 'Stark Shadow Boost'], LIFTS)],
};

const omen = {
  // OMEN 27u guide. Standard is its sRGB mode, and red, green and blue are kept separately for each choice.
  id: 'hp-omen-27u', word: 'OMEN', match: (d) => /OMEN 27u\b/i.test(d.name), from: 'HP’s OMEN 27u guide', exact: /./,
  opener: 'Press the middle of the controller behind the monitor.', ddc: ['Management', 'DDC/CI'],
  menu: {
    brightness: ['Image', 'Brightness'], contrast: ['Image', 'Contrast'], temp: ['Color'], gains: ['Color', 'RGB Gain Adjust'],
    saturation: null, sixAxis: null, gamma: null, modes: ['Color'],
  },
  user: null, space: { path: ['Color'], srgb: 'Standard', wide: 'Native', keepsGains: true },
  asks: [SPACE, off('dynamic', ['Image', 'Dynamic contrast'], DIMS), off('shadowBoost', ['Image', 'Black stretch'], LIFTS), off('vision', ['Gaming', 'Shadow vision'], LIFTS)],
};

const omen2023 = {
  // HP's 2023 OMEN guide names no models; the 27k and 27qs fit its sizes and refresh rates.
  ...omen, id: 'hp-omen-2023', match: (d) => /OMEN 27(k|qs)\b/i.test(d.name), from: 'HP’s 2023 OMEN guide', exact: /2023/,
  asks: omen.asks.filter((a) => a.id !== 'vision'),
};

const legion = {
  // Legion R27fc-30 manual. sRGB and User sit in the same list, so only one can be on.
  id: 'lenovo-legion', word: 'Legion', match: (d) => d.maker === 'LEN' && /\bR\d\d[a-z]{0,2}-30\b/i.test(d.name), from: 'Lenovo’s Legion R27fc-30 manual', exact: /R27fc-30/i,
  opener: 'Press the Menu button on the monitor.', ddc: ['Menu Settings', 'DDC/CI'],
  menu: {
    brightness: ['Screen Settings', 'Brightness'], contrast: ['Screen Settings', 'Contrast'], temp: ['Color Settings', 'Color Temp.'], gains: ['Color Settings', 'Color Temp.', 'User'],
    saturation: null, sixAxis: ['Color Settings', '6-axis Color', '6-axis Saturate'], gamma: ['Screen Settings', 'Relative Gamma'], modes: ['Game Settings', 'Game Mode'],
  },
  user: 'User', gammaNumbers: false, space: { path: ['Color Settings', 'Color Temp.'], srgb: 'sRGB', wide: 'User' },
  asks: [SPACE, off('dynamic', ['Screen Settings', 'DCR'], DIMS), off('shadowBoost', ['Screen Settings', 'Dark Boost'], LIFTS), off('blur', ['Game Settings', 'MPRT'], BLUR)],
};

const rogStrix = {
  // XG27AQMR manual.
  id: 'rog-strix', word: 'ROG', match: (d) => d.maker === 'AUS' && /\bXG27(AQMR|UQR|[AUW]CS|ACG)\b/i.test(d.name), from: 'ASUS’s XG27AQMR manual', exact: /XG27AQMR/i,
  opener: 'Press the Menu button on the monitor to open it.', ddc: ['System Setup', 'OSD Setup', 'DDC/CI'],
  menu: { ...rogPg27ucdm.menu, sixAxis: null },
  user: 'User Mode', gammaNumbers: true, space: { path: ['Color', 'Display Color Space'], srgb: 'sRGB', wide: 'Wide Gamut' },
  asks: [SPACE, off('dynamic', ['Image', 'ASCR'], DIMS)],
};

const asusVa = {
  // VA27VQSE manual. sRGB Mode locks brightness too here.
  id: 'asus-va', word: 'ASUS', match: (d) => d.maker === 'AUS' && /\bVA27VQSE/i.test(d.name), from: 'ASUS’s VA27VQSE manual', exact: /./,
  opener: 'Press the middle button under the monitor.', ddc: ['System Setup', 'OSD Setup', 'DDC/CI'],
  menu: {
    brightness: ['Color', 'Brightness'], contrast: ['Color', 'Contrast'], temp: ['Color', 'Color Temp.'], gains: ['Color', 'Color Temp.', 'User Mode'],
    saturation: ['Color', 'Saturation'], sixAxis: null, gamma: null, modes: ['Splendid'],
  },
  user: 'User Mode', space: { path: ['Splendid'], srgb: 'sRGB Mode' },
  asks: [SPACE, ask('blueLight', ['Eye Care', 'Blue Light Filter'], '0', YELLOW), off('dynamic', ['Image', 'ASCR'], DIMS)],
};

const odyssey2020 = {
  // C27G7*T, C32G7*T and C49G9*T manual. sRGB locks the whole Color menu.
  id: 'samsung-odyssey-2020', word: 'Odyssey', match: (d) => d.maker === 'SAM' && /C(27|32)G7|C49G9/i.test(d.name), from: 'Samsung’s 2020 Odyssey manual', exact: /./,
  opener: 'Press the button on the monitor, then choose Menu.',
  menu: {
    brightness: ['Picture', 'Brightness'], contrast: ['Picture', 'Contrast'], temp: ['Picture', 'Color', 'Color Tone'], gains: ['Picture', 'Color'],
    saturation: null, sixAxis: null, gamma: ['Picture', 'Color', 'Gamma'], modes: ['Picture', 'Picture Mode'],
  },
  user: 'Custom', gammaNumbers: false, space: { path: ['Picture', 'Picture Mode'], srgb: 'sRGB' },
  asks: [SPACE, off('autoBrightness', ['System', 'Dynamic Brightness'], DIMS), off('dimming', ['System', 'Local Dimming'], DIMMING), usual('shadowBoost', ['Game', 'Black Equalizer'], SHADOWS)],
};

const odyssey2021 = {
  // S27AG50*, S27AG52*, S28AG70* and S49AG95*N manual, and the S25BG40* and S27BG40* one.
  ...odyssey2020, id: 'samsung-odyssey-2021', match: (d) => d.maker === 'SAM' && /G5[02]A\b|G40B|AG70\d|S49AG95/i.test(d.name), from: 'Samsung’s 2021 Odyssey manual',
  menu: { ...odyssey2020.menu, saturation: ['Picture', 'Color', 'Saturation'] },
  asks: [SPACE, off('energy', ['System', 'Eco Saving Plus'], DIMS), usual('shadowBoost', ['Game', 'Black Equalizer'], SHADOWS)],
};

const viewFinity = {
  // S27B80* and S32B80* manual (ViewFinity S8, 2022).
  ...odyssey2021, id: 'samsung-viewfinity', word: 'Samsung', match: (d) => d.maker === 'SAM' && /S(27|32)B80/i.test(d.name), from: 'Samsung’s S80PB manual', exact: /B80[0P]/i,
  menu: { ...odyssey2021.menu, gains: ['Picture', 'Color', 'Color Tone'] },
  user: null,
  asks: [SPACE, off('blueLight', ['Eye Care', 'Eye Saver Mode'], 'It tints white yellow and locks the picture settings.'), off('energy', ['System', 'Eco Saving Plus'], DIMS)],
};

const dellP = {
  // P3223QE, P3421W and P2422HE/P2722HE manuals. They list no sRGB preset.
  id: 'dell-p', word: 'Dell', match: (d) => d.maker === 'DEL' && /\bP(\d\d23(DE?|QE)|3421W|2[47]22HE)\b/i.test(d.name), from: 'Dell’s P3223QE manual', exact: /P3223QE|P3421W|22HE/i,
  opener: 'Press the joystick on the monitor, then push it up.', ddc: ['Others', 'DDC/CI'],
  menu: { ...ultraSharp.menu },
  user: 'Custom Color', space: null, asks: [],
};

const msiMag = {
  // MAG 274UPF E2 and MAG 275QF E21 manuals.
  ...msiPro, id: 'msi-mag', match: (d) => d.maker === 'MSI' && /^(MAG|MPG) ?(27[45]|32[23])(Q|UPF|URF)/i.test(d.name) && !msiPro.match(d), from: 'MSI’s MAG 274UPF E2 manual', exact: /274UPF E2|275QF/i,
  space: { path: ['Professional', 'Pro Mode'], srgb: 'sRGB' },
  asks: [
    SPACE, off('blueLight', ['Professional', 'Low Blue Light'], YELLOW), off('dynamic', ['Professional', 'HDCR'], DIMS), off('shadowBoost', ['Gaming', 'Night Vision'], LIFTS),
    off('vision', ['Gaming', 'AI Vision'], 'It lifts dark greys and recolours the picture.'), off('sharpen', ['Professional', 'Image Enhancement'], EDGES), off('blur', ['Professional', 'MPRT Sync'], BLUR),
  ],
};

const gigabyteM = {
  // M27Q (rev. 2.0) and M27Q P manuals.
  id: 'gigabyte-m', word: 'Gigabyte', match: (d) => d.maker === 'GBT' && /^(GIGABYTE )?M\d\d(QC?|UC?|WQ)( [PX])?$/i.test(d.name), from: 'Gigabyte’s M27Q manual', exact: /M27Q P/i,
  opener: 'Press the Control button on the monitor, then push it up for Settings.',
  menu: {
    brightness: ['Settings', 'Picture', 'Brightness'], contrast: ['Settings', 'Picture', 'Contrast'], temp: ['Settings', 'Picture', 'Color Temp.'], gains: ['Settings', 'Picture', 'Color Temp.', 'User Define'],
    saturation: null, sixAxis: ['Settings', 'Picture', '6 axis Color'], gamma: ['Settings', 'Picture', 'Gamma'], modes: ['Settings', 'Picture'],
  },
  user: 'User Define', gammaNumbers: false, space: { path: ['Settings', 'Picture'], srgb: 'sRGB' },
  asks: [SPACE, ask('blueLight', ['Settings', 'Picture', 'Low Blue Light'], 'Level 0', YELLOW), usual('shadowBoost', ['Settings', 'Gaming', 'Black Equalizer'], SHADOWS)],
};

const aocG4 = {
  // Q27G4 manual. sRGB locks everything here but Brightness.
  ...aocLcd, id: 'aoc-g4', match: (d) => d.maker === 'AOC' && /^(CQ|C|Q)?2[47]G4N?$/i.test(d.name), from: 'AOC’s Q27G4 manual', exact: /^Q27G4$/i,
  ddc: ['Extra', 'DDC/CI'],
  asks: [
    SPACE, ask('mode', ['Luminance', 'Eco Mode'], 'Standard', null), off('blueLight', ['Color Setup', 'LowBlue Mode'], YELLOW), off('dynamic', ['Luminance', 'DCR'], DIMS), off('vision', ['Color Setup', 'DCB Mode'], RECOLOURS),
    off('fakeHdr', ['Luminance', 'HDR Mode'], 'It imitates HDR and locks the colour settings.'), ask('shadowBoost', ['Game Setting', 'Shadow Control'], '50', LIFTS), ask('blur', ['Game Setting', 'MBR'], '0', BLUR),
  ],
};

const aocG4X = {
  // 24G4X and 27G4X manual: other menus than the models without the X.
  id: 'aoc-g4x', word: 'AOC', match: (d) => d.maker === 'AOC' && /^Q?2[47]G4X\b/i.test(d.name), from: 'AOC’s 27G4X manual', exact: /^2[47]G4X/i,
  opener: 'Press the Menu button, then use the down and up buttons.', ddc: ['Settings', 'DDC/CI'],
  menu: {
    brightness: ['Picture', 'Brightness'], contrast: ['Picture', 'Contrast'], temp: ['Picture', 'Color Temp.'], gains: ['Picture', 'Color Temp.', 'User'],
    saturation: ['Game Setting', 'Game Color'], sixAxis: null, gamma: ['Picture', 'Gamma'], modes: ['Game Setting', 'Gaming Mode'],
  },
  user: 'User', gammaNumbers: true, space: { path: ['Picture', 'Color Space'], srgb: 'sRGB', wide: 'Panel Native' },
  asks: [
    SPACE, ask('mode', ['Picture', 'Eco Adjustment'], 'Standard', null), off('blueLight', ['Picture', 'LowBlue Mode'], YELLOW), off('dynamic', ['Picture', 'DCR'], DIMS),
    off('shadowBoost', ['Game Setting', 'Shadow Boost'], LIFTS), ask('shadowControl', ['Game Setting', 'Shadow Control'], '50', LIFTS), ask('blur', ['Game Setting', 'MBR'], '0', BLUR),
  ],
};

const aocG2 = {
  // 24G2 and 27G2 manual, and the CU34G2XP one. sRGB is one of its colour temperatures, so only sRGB or User can be on.
  ...aocLcd, id: 'aoc-g2', match: (d) => d.maker === 'AOC' && /^(2[47]G2|Q27G2S|CU34G2XP)/i.test(d.name), from: 'AOC’s 24G2 manual', exact: /^2[47]G2U?$|CU34G2XP/i,
  ddc: ['Extra', 'DDC/CI'], menu: { ...aocLcd.menu, modes: ['Luminance', 'Eco mode'] }, space: { path: ['Color Setup', 'Color Temp.'], srgb: 'sRGB', wide: 'User' },
  asks: [
    SPACE, ask('mode', ['Luminance', 'Eco mode'], 'Standard', null), off('blueLight', ['Game Setting', 'LowBlue Mode'], YELLOW), off('dynamic', ['Luminance', 'DCR'], DIMS), off('vision', ['Color Setup', 'DCB Mode'], RECOLOURS),
    ask('shadowBoost', ['Game Setting', 'Shadow Control'], '50', LIFTS), ask('blur', ['Game Setting', 'MBR'], '0', BLUR),
  ],
};

const nitro = {
  // XV272 (2019), XV272U (2022), EI242QR (2021) and XB273U (2020) manuals. They differ only in how they open and what the blue light filter is called.
  id: 'acer-nitro', word: 'Acer', match: (d) => d.maker === 'ACR' && /\b(XV27[125]|VG27[01]|EI242QR|XB273U$)/i.test(d.name), from: 'Acer’s XV272U manual', exact: /^XV272U?$|EI242QR|XB273U$/i,
  opener: 'Press the joystick or Menu button on the monitor.', ddc: ['System', 'DDC/CI'],
  menu: { ...predator.menu },
  user: 'User', gammaNumbers: true, space: { path: ['Color', 'Color Space'], srgb: 'sRGB' },
  asks: [SPACE, ask('blueLight', ['Picture', 'Blue Light'], 'Off or Standard', `${YELLOW} Newer models call it Low Blue Light.`), off('dynamic', ['Picture', 'ACM'], DIMS), usual('shadowBoost', ['Picture', 'Black Boost'], SHADOWS), off('sharpen', ['Picture', 'Super Sharpness'], EDGES)],
};

const mobiuz = {
  // EX2710Q manual. Each colour mode keeps its own settings, and sRGB locks colour and gamma.
  id: 'benq-mobiuz', word: 'MOBIUZ', match: (d) => d.maker === 'BNQ' && /\bEX(2[57]10[QRSU]|3210[RU]|3410R)/i.test(d.name), from: 'BenQ’s EX2710Q manual', exact: /EX2710Q/i,
  opener: 'Press the controller behind the monitor, then choose Menu.',
  menu: {
    brightness: ['Color Mode', 'Brightness'], contrast: ['Color Mode', 'Contrast'], temp: ['Color Mode', 'Color Temperature'], gains: ['Color Mode', 'Color Temperature', 'User Define'],
    saturation: null, sixAxis: null, gamma: ['Color Mode', 'Gamma'], modes: ['Color Mode'],
  },
  user: 'User Define', gammaNumbers: false, space: { path: ['Color Mode'], srgb: 'sRGB', wide: 'Custom' },
  asks: [SPACE, off('autoBrightness', ['Color Mode', 'B.I.+'], ROOM), ask('blueLight', ['Eye Care', 'Low Blue Light'], '0', YELLOW), off('duration', ['Eye Care', 'Adjust by duration'], 'It shifts white the longer the monitor is on.')],
};

const benqEw = {
  // EW2790U manual. sRGB locks colour and gamma.
  ...mobiuz, id: 'benq-ew', word: 'BenQ', match: (d) => d.maker === 'BNQ' && /\bEW(2790|3290)[QU]\b/i.test(d.name), from: 'BenQ’s EW2790U manual', exact: /./, ddc: ['System', 'Advanced', 'DDC/CI'],
  menu: { ...mobiuz.menu, saturation: ['Color Mode', 'Saturation'] }, space: { path: ['Color Mode'], srgb: 'sRGB', wide: 'User' },
  asks: [SPACE, off('autoBrightness', ['Eye Care', 'B.I.+ Gen2'], ROOM), ask('blueLight', ['Eye Care', 'Low Blue Light Plus'], '0', YELLOW), off('vision', ['Color Mode', 'AI Contrast'], 'It bends greys to suit the picture.')],
};

const benqGw = {
  // GW2480/GW2780 series manual. Low Blue Light is one of its picture modes, so sRGB turns it off.
  id: 'benq-gw', word: 'BenQ', match: (d) => d.maker === 'BNQ' && /\b(GW(2280|2283|2381|2480|2780)|GL(2480|2580|2780))/i.test(d.name), from: 'BenQ’s GW2480 manual', exact: /./,
  opener: 'Press any button on the monitor, then choose Menu.', ddc: ['System', 'DDC/CI'],
  menu: {
    brightness: ['Picture', 'Brightness'], contrast: ['Picture', 'Contrast'], temp: ['Picture', 'Color Temperature'], gains: ['Picture', 'Color Temperature', 'User Define'],
    saturation: ['Picture', 'Saturation'], sixAxis: null, gamma: ['Picture', 'Gamma'], modes: ['Picture Advanced', 'Picture Mode'],
  },
  user: 'User Define', gammaNumbers: false, space: { path: ['Picture Advanced', 'Picture Mode'], srgb: 'sRGB' },
  asks: [SPACE, ask('dynamic', ['Picture Advanced', 'Dynamic Contrast'], '0', DIMS), off('autoBrightness', ['Eye Care', 'Bright Intelligence'], ROOM)],
};

const benqEw2018 = {
  // EW3270U series manual.
  ...benqGw, id: 'benq-ew-2018', match: (d) => d.maker === 'BNQ' && /\b(EW3270(U|Z[EHL])|EW2775ZH|EW277HDR|EL2870U)/i.test(d.name), from: 'BenQ’s EW3270U manual',
  asks: [SPACE, ask('dynamic', ['Picture Advanced', 'Dynamic Contrast'], '0', DIMS), off('autoBrightness', ['Eye Care', 'B.I.+'], ROOM), ask('sharpen', ['Picture Advanced', 'Super Resolution'], '0', EDGES)],
};

const benqMa = {
  // MA series manual. The monitor's own menu has only Brightness.
  id: 'benq-ma', word: 'BenQ', match: (d) => d.maker === 'BNQ' && /\bMA(270|320)(S|U[GP]?)\b/i.test(d.name), from: 'BenQ’s MA series manual', exact: /./,
  opener: 'Press the controller on the monitor for Brightness. Everything else is in BenQ’s Display Pilot 2 app.',
  menu: {
    brightness: ['Brightness'], contrast: ['Display Pilot 2', 'Contrast'], temp: ['Display Pilot 2', 'Color Temperature'], gains: ['Display Pilot 2', 'Color Temperature', 'User Define'],
    saturation: null, sixAxis: ['Display Pilot 2', 'Saturation'], gamma: ['Display Pilot 2', 'Gamma'], modes: ['Display Pilot 2', 'Color Mode'],
  },
  user: 'User Define', gammaNumbers: true, space: { path: ['Display Pilot 2', 'Color Mode'], srgb: 'sRGB', wide: 'User, with Color Gamut on Native' }, asks: [SPACE],
};

const viewSonicTree = {
  // Menu trees for XG2431, VX2728-2K and VX2780-2K on ViewSonic's site. sRGB is one of its colour temperatures.
  id: 'viewsonic-xg-vx', word: 'ViewSonic', match: (d) => d.maker === 'VSC' && /^(XG2431|VX27\d\dA?-(2K|QHD))/i.test(d.name), from: 'ViewSonic’s VX2780-2K guide', exact: /XG2431|VX27(28|80)-2K/i,
  opener: 'Press key 2, 3 or 4 on the monitor to open it.', ddc: ['Setup Menu', 'DDC/CI'],
  menu: {
    brightness: ['Color Adjust', 'Contrast/Brightness', 'Brightness'], contrast: ['Color Adjust', 'Contrast/Brightness', 'Contrast'], temp: ['Color Adjust', 'Color Temperature'], gains: ['Color Adjust', 'User Color'],
    saturation: null, sixAxis: null, gamma: null, modes: ['ViewMode'],
  },
  user: null, space: { path: ['Color Adjust', 'Color Temperature'], srgb: 'sRGB', wide: 'Native' },
  asks: [
    SPACE, ask('blueLight', ['Manual Image Adjust', 'Blue Light Filter'], '0', YELLOW), ask('dynamic', ['Manual Image Adjust', 'Advanced DCR'], '0', DIMS),
    usual('shadowBoost', ['Manual Image Adjust', 'Black Stabilization'], SHADOWS), ask('energy', ['Setup Menu', 'ECO Mode'], 'Standard', DIMS),
  ],
};

const viewSonicOled = {
  // XG272-2K-OLED guide.
  id: 'viewsonic-xg-oled', word: 'ViewSonic', match: (d) => d.maker === 'VSC' && /XG272-2K-OLED/i.test(d.name), from: 'ViewSonic’s XG272-2K-OLED guide', exact: /./,
  opener: 'Open it with the buttons on the monitor.', ddc: ['Setup Menu', 'DDC/CI'],
  menu: {
    brightness: ['Display', 'Brightness'], contrast: ['Display', 'Contrast'], temp: ['Display', 'Color Temperature'], gains: ['Display', 'Full Color Control'],
    saturation: null, sixAxis: ['Display', 'Color Adjust', 'Color Saturation'], gamma: null, modes: ['Game Modes'],
  },
  user: null, space: { path: ['Display', 'Color Temperature'], srgb: 'sRGB', wide: 'Native' },
  asks: [SPACE, ask('blueLight', ['Display', 'Blue Light Filter'], '0', YELLOW), usual('shadowBoost', ['Display', 'Color Adjust', 'Black Stabilization'], SHADOWS), ask('energy', ['Setup Menu', 'ECO Mode'], 'Standard', DIMS)],
};

const philipsE = {
  // 276E8F manual. sRGB and User Define sit in the same list, so only one can be on.
  id: 'philips-e8', word: 'Philips', match: (d) => d.maker === 'PHL' && /\b2[47]6E8F/i.test(d.name), from: 'the Philips 276E8 manual', exact: /./,
  opener: 'Press the button behind the monitor to open it.',
  menu: {
    brightness: ['Picture', 'Brightness'], contrast: ['Picture', 'Contrast'], temp: ['Color', 'Color Temperature'], gains: ['Color', 'User Define'],
    saturation: null, sixAxis: null, gamma: ['Picture', 'Gamma'], modes: ['SmartImage'],
  },
  user: 'User Define', gammaNumbers: true, space: { path: ['Color'], srgb: 'sRGB', wide: 'User Define' },
  asks: [SPACE, off('blueLight', ['LowBlue Mode'], YELLOW), off('dynamic', ['Picture', 'SmartContrast'], DIMS)],
};

const philipsMomentum = {
  // 279M1RV manual.
  ...philipsE, id: 'philips-momentum', match: (d) => d.maker === 'PHL' && /\b[23][27]9M1RV/i.test(d.name), from: 'the Philips 279M1RV manual', exact: /279M1RV/i,
  menu: { ...philipsE.menu, saturation: ['Picture', 'Saturation'], modes: ['Picture', 'SmartImage'] },
  asks: [...philipsE.asks, off('mode', ['Picture', 'SmartImage'], 'Its presets change the colours.'), off('ambient', ['Ambiglow'], 'Its light tints the room, which the camera sees.')],
};

const philipsP = {
  // 279P1 and 241B8 manual.
  ...philipsMomentum, id: 'philips-business', match: (d) => d.maker === 'PHL' && /\b([23][27]9P1|2[47]\dB8Q)/i.test(d.name), from: 'the Philips 279P1 manual', exact: /279P1|241B8/i,
  opener: 'Press the menu button on the front of the monitor.', space: { path: ['Color', 'Color Space'], srgb: 'sRGB' },
  asks: [...philipsE.asks, off('mode', ['Picture', 'SmartImage'], 'Its presets change the colours.'), off('autoBrightness', ['LightSensor'], ROOM), off('presence', ['PowerSensor'], 'It dims the screen when it thinks nobody is there.')],
};

const inzoneM9 = {
  // INZONE M9 help guide. It lists no sRGB mode.
  id: 'sony-inzone-m9', word: 'INZONE', match: (d) => d.maker === 'SNY' && /SDM-?U27M90/i.test(d.name), from: 'Sony’s INZONE M9 guide', exact: /./,
  opener: 'Press the joystick behind the monitor to open it.', ddc: ['Others', 'DDC/CI'],
  menu: {
    brightness: ['Picture adjustment', 'Brightness'], contrast: ['Picture adjustment', 'Contrast'], temp: ['Picture adjustment', 'Color temperature'], gains: ['Picture adjustment', 'Color temperature', 'Custom'],
    saturation: ['Picture adjustment', 'Saturation'], sixAxis: null, gamma: ['Picture adjustment', 'Gamma'], modes: ['Picture mode', 'Preset mode'],
  },
  user: 'Custom', gammaNumbers: true, space: null,
  asks: [off('dimming', ['Picture adjustment', 'Local dimming'], DIMMING), ask('shadowBoost', ['Gaming assist', 'Black equalizer'], '0', LIFTS), off('energy', ['Others', 'Power saving'], DIMS), off('autoMode', ['Picture mode', 'Auto picture mode'], 'It switches picture mode by itself.')],
};

const inzoneOled = {
  // INZONE M10S help guide.
  ...inzoneM9, id: 'sony-inzone-m10s', match: (d) => d.maker === 'SNY' && /SDM-?27Q10S/i.test(d.name), from: 'Sony’s INZONE M10S guide',
  menu: { ...inzoneM9.menu, saturation: ['Picture adjustment', 'Saturation', 'Standard'], sixAxis: ['Picture adjustment', 'Saturation', 'Advanced'] },
  space: { path: ['Picture mode', 'Preset mode'], srgb: 'sRGB' },
  asks: [SPACE, ask('uniform', ['Picture adjustment', 'Brightness stabilizer'], 'High', EVEN), ask('shadowBoost', ['Gaming assist', 'Black equalizer'], '0', LIFTS), off('energy', ['Others', 'Power saving'], DIMS), off('autoMode', ['Picture mode', 'Auto picture mode'], 'It switches picture mode by itself.')],
};

const xeneonOled = {
  // XENEON 27QHD240 OLED guide.
  id: 'corsair-xeneon-oled', word: 'XENEON', match: (d) => /\b27QHD240/i.test(d.name), from: 'Corsair’s 27QHD240 guide', exact: /./,
  opener: 'Press the joystick on the monitor to open it.',
  menu: {
    brightness: ['Picture', 'Brightness'], contrast: ['Picture', 'Contrast'], temp: ['Picture', 'Color Temperature'], gains: ['Picture', 'Color Temperature', 'Custom'],
    saturation: ['Picture', 'Saturation'], sixAxis: null, gamma: ['Picture', 'Gamma'], modes: ['Picture', 'Preset'],
  },
  user: 'Custom', gammaNumbers: true, space: { path: ['Picture', 'Preset'], srgb: 'sRGB' },
  asks: [SPACE, ask('uniform', ['System Setting', 'Brightness Stabilizer'], 'On', EVEN)],
};

const xeneonLcd = {
  // XENEON 32UHD144 manual.
  ...xeneonOled, id: 'corsair-xeneon-lcd', match: (d) => /\b32UHD144/i.test(d.name), from: 'Corsair’s 32UHD144 manual',
  menu: { ...xeneonOled.menu, modes: ['Picture', 'Picture Mode'] }, space: { path: ['Picture', 'Picture Mode'], srgb: 'sRGB' },
  asks: [SPACE, off('blueLight', ['Picture', 'Eye Saver'], YELLOW), off('dimming', ['Picture', 'Local Dimming'], DIMMING), off('blur', ['Picture', 'MPRT'], BLUR)],
};

const tempest = {
  // Tempest GP2711 manual.
  id: 'coolermaster-gp2711', word: 'Tempest', match: (d) => /\bGP2711\b/i.test(d.name), from: 'Cooler Master’s GP2711 manual', exact: /./,
  opener: 'Press the joystick on the monitor to open it.',
  menu: {
    brightness: ['Picture Setting', 'Brightness'], contrast: ['Picture Setting', 'Contrast'], temp: ['Color Adjustment', 'Color Temperature'], gains: ['Color Adjustment', 'Color Temperature', 'User'],
    saturation: null, sixAxis: ['Color Adjustment', '6-axis Color'], gamma: ['Color Adjustment', 'Gamma'], modes: ['Picture Setting', 'Picture Mode'],
  },
  user: 'User', gammaNumbers: true, space: { path: ['Color Adjustment', 'Color Space'], srgb: 'sRGB', wide: 'Auto' },
  asks: [SPACE, off('dimming', ['Advanced Settings', 'Local Dimming'], DIMMING), off('boost', ['Advanced Settings', 'Max Brightness'], DIMS), off('blur', ['Gaming Setup', 'MPRT'], BLUR)],
};

const eizoCs = {
  // CS2740, CS2731 and CS2420 manuals. Gain works in sRGB too.
  id: 'eizo-cs2740', word: 'ColorEdge', match: (d) => d.maker === 'ENC' && /\bCS(27(31|40)|2420)\b/i.test(d.name), from: 'EIZO’s CS2740 manual', exact: /./,
  opener: 'Touch any switch on the front except power, then choose the menu.',
  menu: {
    brightness: ['Color', 'Brightness'], contrast: null, temp: ['Color', 'Temperature'], gains: ['Color', 'Advanced Settings', 'Gain'],
    saturation: ['Color', 'Advanced Settings', 'Saturation'], sixAxis: ['Color', 'Advanced Settings', '6 Colors'], gamma: ['Color', 'Gamma'], modes: ['Color', 'Color Mode'],
  },
  user: 'User', gammaNumbers: true, space: { path: ['Color', 'Color Gamut'], srgb: 'sRGB', wide: 'Native', keepsGains: true }, asks: [SPACE],
};

const eizoEv = {
  // EV2451, EV2456, EV2457, EV2460, EV2480, EV2490, EV2780, EV2781, EV2785, EV2795 and EV3285 manuals. Gain works only in User1 and User2.
  ...eizoCs, id: 'eizo-ev', word: 'FlexScan', match: (d) => d.maker === 'ENC' && /\bEV(24(51|56|57|60|80|85|90|95)|278[015]|2795|3285)\b/i.test(d.name), from: 'EIZO’s EV2795 manual', exact: /EV(24(5|6|80|90)|27[89]|3285)/i,
  menu: { ...eizoCs.menu, contrast: ['Color', 'Contrast'], sixAxis: null }, user: null, space: { path: ['Color', 'Color Mode'], srgb: 'sRGB', wide: 'User1' },
  asks: [SPACE, off('autoBrightness', ['EcoView Settings', 'Auto EcoView'], ROOM), off('dynamic', ['EcoView Settings', 'EcoView Optimizer 2'], DIMS), ask('sharpen', ['Color', 'Super Resolution'], 'Off, if yours has it', EDGES)],
};

const gMaster = {
  // GB2470HSU, GB2770HSU and GB2770QSU-B6 manual. It lists no sRGB mode. Older revisions report the same names.
  id: 'iiyama-gmaster', word: 'G-Master', match: (d) => d.maker === 'IVM' && /\bPL2(470H|770H|770QS?)$/i.test(d.name), from: 'iiyama’s GB2770QSU-B6 manual', exact: /-B6/i,
  opener: 'Press the Menu button on the monitor.', ddc: ['Setup Menu', 'DDC/CI'],
  menu: {
    brightness: ['Picture Adjust', 'Brightness'], contrast: ['Picture Adjust', 'Contrast'], temp: ['Color Settings', 'Color Temperature'], gains: ['Color Settings', 'User Preset'],
    saturation: null, sixAxis: ['Color Settings', '6-Axis', 'Saturation'], gamma: ['Picture Adjust', 'Gamma'], modes: ['Image Adjust', 'i-Style Color'],
  },
  user: 'User Preset', gammaNumbers: false, space: null,
  asks: [
    off('mode', ['Image Adjust', 'i-Style Color'], 'Its presets change the colours.'), off('dynamic', ['Picture Adjust', 'Adv. Contrast'], DIMS), off('energy', ['Picture Adjust', 'Eco'], DIMS),
    usual('shadowBoost', ['Picture Adjust', 'Black Tuner'], SHADOWS), off('blur', ['Picture Adjust', 'MBR'], BLUR), off('sharpen', ['Image Adjust', 'X-Res Technology'], EDGES),
  ],
};

const thinkVision = {
  // P27h-30 and T27h-30 guides. Custom unlocks red, green and blue, in the same list as sRGB.
  id: 'lenovo-thinkvision', word: 'ThinkVision', match: (d) => d.maker === 'LEN' && /\b[PT]2[47][hiq]-30\b/i.test(d.name), from: 'Lenovo’s P27h-30 guide', exact: /[PT]27h-30/i,
  opener: 'Press the Menu button on the monitor.',
  menu: {
    brightness: ['Monitor Controls', 'Brightness'], contrast: ['Monitor Controls', 'Contrast'], temp: ['Monitor Controls', 'Color Mode'], gains: ['Monitor Controls', 'Color Mode', 'Custom'],
    saturation: null, sixAxis: null, gamma: null, modes: ['Monitor Controls', 'Color Mode'],
  },
  user: 'Custom', space: { path: ['Monitor Controls', 'Color Mode'], srgb: 'sRGB', wide: 'Custom' },
  asks: [SPACE, off('dynamic', ['Monitor Controls', 'Dynamic Contrast'], DIMS)],
};

const dellButtons = {
  // P2219H/P2319H/P2419H/P2719H, P2219HC/P2419HC/P2719HC, P2720DC, S2421HN/S2721HN/S2421NX/S2721NX, S2721D/S2721DS, S2722DC and U4320Q manuals. They list no sRGB preset.
  ...dellP, id: 'dell-buttons', match: (d) => d.maker === 'DEL' && /\b(P2[1-7]19H|P2[247]19HC|P2720DC|S2[47]21(HN|NX)|S2721DS?|S2722DC|U4320Q)\b/i.test(d.name), from: 'Dell’s P2419H manual', exact: /./,
  opener: 'Press the Menu button on the monitor.',
};

const dellS2722qc = {
  // S2722QC manual.
  ...dellButtons, id: 'dell-s2722qc', match: (d) => d.maker === 'DEL' && /\bS2722QC\b/i.test(d.name), from: 'Dell’s S2722QC manual',
  asks: [ask('shadowBoost', ['Display', 'Dark Stabilizer'], '0', LIFTS), off('smartHdr', ['Display', 'Smart HDR'], 'HDR bypasses the colour controls.')],
};

const dellU3219q = {
  // U3219Q manual. Unlike newer UltraSharps it lists no colour space or sRGB preset.
  ...dellButtons, id: 'dell-u3219q', match: (d) => d.maker === 'DEL' && /\bU3219Q\b/i.test(d.name), from: 'Dell’s U3219Q manual',
  menu: { ...dellP.menu, gains: ['Color', 'Preset Modes', 'Custom Color', 'Gain'] },
  asks: [off('smartHdr', ['Display', 'Smart HDR'], 'HDR bypasses the colour controls.')],
};

const dellU2520d = {
  // U2520D manual.
  ...ultraSharp, id: 'dell-u2520d', match: (d) => d.maker === 'DEL' && /\bU2520DR?\b/i.test(d.name), from: 'Dell’s U2520D manual', exact: /./,
  opener: 'Press the Menu button on the monitor.', ddc: ['Others', 'DDC/CI'],
  asks: [SPACE, off('smartHdr', ['Display', 'Smart HDR'], 'HDR bypasses the colour controls.')],
};

const dellS3422dwg = {
  // S3422DWG and S2721DGF manuals. They list no sRGB preset.
  id: 'dell-s3422dwg', word: 'Dell', match: (d) => d.maker === 'DEL' && /\b(S3422DWG|S2721DGF)\b/i.test(d.name), from: 'Dell’s S3422DWG manual', exact: /./,
  opener: 'Press the joystick on the monitor.', ddc: ['Others', 'DDC/CI'],
  menu: {
    brightness: ['Brightness/Contrast', 'Brightness'], contrast: ['Brightness/Contrast', 'Contrast'], temp: ['Game', 'Preset Modes'], gains: ['Game', 'Preset Modes', 'Custom Color', 'Gain'],
    saturation: null, sixAxis: null, gamma: null, modes: ['Game', 'Preset Modes'],
  },
  user: 'Custom Color', space: null,
  asks: [ask('shadowBoost', ['Game', 'Dark Stabilizer'], '0', LIFTS), off('smartHdr', ['Display', 'Smart HDR'], 'HDR bypasses the colour controls.')],
};

const samsungMagic = {
  // U28R55*, U32J59*, S34J55*, C27R50*, C32R50* and C22/C24/C27/C32 F39* manuals. They list no sRGB mode.
  ...odyssey2020, id: 'samsung-magic-bright', word: 'Samsung', match: (d) => d.maker === 'SAM' && /U28R55|U32J59|S34J55|C(27|32)R50|C(22|24|27|32)F39\d/i.test(d.name), from: 'Samsung’s U28R55 manual', exact: /./,
  menu: { ...odyssey2020.menu, modes: ['Picture', 'SAMSUNG MAGIC Bright'] }, space: null,
  asks: [off('blueLight', ['Picture', 'Eye Saver Mode'], 'It tints white yellow and locks the picture settings.'), off('mode', ['Picture', 'Game Mode'], 'It locks the colour settings.'), off('energy', ['System', 'Eco Saving Plus'], DIMS)],
};

const samsungChg90 = {
  // C49HG90* and C27HG70*/C32HG70* manuals.
  ...odyssey2020, id: 'samsung-chg90', word: 'Samsung', match: (d) => d.maker === 'SAM' && /C49HG9|C(27|32)HG7/i.test(d.name), from: 'Samsung’s C49HG90 manual',
  asks: [
    SPACE, off('blueLight', ['Picture', 'Eye Saver Mode'], 'It tints white yellow and locks the picture settings.'), off('dimming', ['System', 'Local Dimming'], DIMMING), off('energy', ['System', 'Eco Saving Plus'], DIMS),
    ask('blur', ['Game', 'Response Time'], 'Standard', 'The faster settings dim the screen.'), usual('shadowBoost', ['Game', 'Black Equalizer'], SHADOWS),
  ],
};

const samsungCrg9 = {
  // C49RG90* manual.
  ...samsungChg90, id: 'samsung-crg9', match: (d) => d.maker === 'SAM' && /C49RG9/i.test(d.name), from: 'Samsung’s C49RG90 manual',
  asks: samsungChg90.asks.map((a) => (a.id === 'energy' ? off('energy', ['System', 'Smart ECO Saving+'], DIMS) : a.id === 'blur' ? { ...a, detail: 'The faster settings change how the backlight behaves.' } : a)),
};

const odysseyG5 = {
  // C27G5*T*, C32G5*T* and C34G5*T* manual. It lists no sRGB mode. Newer ones only report "Odyssey G5", a name several models share.
  ...odyssey2020, id: 'samsung-odyssey-g5-2020', match: (d) => d.maker === 'SAM' && /C(27|32|34)G5/i.test(d.name), from: 'Samsung’s 2020 Odyssey G5 manual', space: null,
  asks: [off('blueLight', ['Picture', 'Eye Saver Mode'], 'It tints white yellow and locks the picture settings.'), off('autoBrightness', ['System', 'Dynamic Brightness'], DIMS), usual('shadowBoost', ['Game', 'Black Equalizer'], SHADOWS)],
};

const samsungS34a650 = {
  // S34A65* manual. It lists no sRGB mode.
  ...odyssey2021, id: 'samsung-s34a650', word: 'Samsung', match: (d) => d.maker === 'SAM' && /S34A65/i.test(d.name), from: 'Samsung’s S34A650 manual', user: null, space: null,
  asks: [off('blueLight', ['Eye Care', 'Eye Saver Mode'], 'It tints white yellow and locks the picture settings.'), off('mode', ['Picture', 'Game Mode'], 'It locks the colour settings.'), off('energy', ['System', 'Eco Saving Plus'], DIMS)],
};

const asusSplendid = {
  // VA24DQ and VA24DQLB manual. sRGB Mode locks brightness too here. Later models also report "VA24D".
  ...asusVa, id: 'asus-splendid', match: (d) => d.maker === 'AUS' && /\bVA24D(QLB)?$/i.test(d.name), from: 'ASUS’s VA24DQ manual', exact: /VA24DQ/i,
  opener: 'Press any button on the monitor, then the Menu button.', ddc: ['System Setup', 'OSD Setup'],
  asks: [SPACE, ask('blueLight', ['Blue Light Filter'], 'Level 0', YELLOW), off('dynamic', ['Image', 'ASCR'], DIMS)],
};

const tuf2019 = {
  // VG27AQ/VG27BQ, VG27WQ, VG259Q/VG259QR and VG279Q manuals; most report shorter names. Later TUFs have other menus and longer names.
  id: 'asus-tuf-2019', word: 'TUF', match: (d) => d.maker === 'AUS' && /\bVG(27([AB]|WQ)|259(QR)?|279)$/i.test(d.name), from: 'ASUS’s VG27AQ manual', exact: /./,
  opener: 'Press the 5-way button on the monitor to open it.', ddc: ['System Setup', 'OSD Setup'],
  menu: { ...asusVa.menu, modes: ['GameVisual'] },
  user: 'User Mode', space: { path: ['GameVisual'], srgb: 'sRGB Mode', wide: 'Racing Mode' },
  asks: [SPACE, ask('blueLight', ['Blue Light Filter'], 'Level 0', YELLOW), off('dynamic', ['Image', 'ASCR'], DIMS), off('shadowBoost', ['Image', 'Shadow Boost'], LIFTS)],
};

const rogStrix2020 = {
  // XG27AQ and XG27AQV manuals. Its sRGB Mode locks the colour settings.
  ...rogStrix, id: 'rog-strix-2020', match: (d) => d.maker === 'AUS' && /\bXG27AQV?$/i.test(d.name), from: 'ASUS’s XG27AQ manual', exact: /./,
  opener: 'Press the 5-way button on the monitor to open it.', ddc: ['System Setup', 'OSD Setup'],
  space: { path: ['Gaming', 'GameVisual'], srgb: 'sRGB Mode', wide: 'Racing Mode' },
  asks: [
    SPACE, ask('blueLight', ['Image', 'Blue Light Filter'], 'Level 0', YELLOW), off('dynamic', ['Image', 'ASCR'], DIMS), off('shadowBoost', ['Gaming', 'Shadow Boost'], LIFTS),
    ask('dimming', ['Image', 'Dynamic Dimming'], 'Off, if yours has it', DIMMING),
  ],
};

const gigabyteG27q = {
  // G27Q and G27F manuals.
  ...gigabyteM, id: 'gigabyte-g27q', match: (d) => d.maker === 'GBT' && /^G27[QF]$/i.test(d.name), from: 'Gigabyte’s G27Q manual', exact: /./,
  menu: { ...gigabyteM.menu, contrast: ['Settings', 'Picture', 'Contrast Ratio'], temp: ['Settings', 'Picture', 'Color Temperature'], gains: ['Settings', 'Picture', 'Color Temperature', 'User Define'], sixAxis: null },
};

const aorusFv43u = {
  // FV43U manual.
  ...gigabyteM, id: 'aorus-fv43u', word: 'AORUS', match: (d) => d.maker === 'GBT' && /\bFV43U\b/i.test(d.name), from: 'Gigabyte’s FV43U manual', exact: /./,
  menu: { ...gigabyteM.menu, sixAxis: ['Settings', 'Picture', 'Color'] },
  asks: [...gigabyteM.asks, off('dimming', ['Settings', 'Picture', 'Local Dimming'], DIMMING), off('dynamic', ['Settings', 'Picture', 'DCR'], DIMS)],
};

const acerSwitch = {
  // KC242Y, CB271 (2022), BR277 and B247Y (2022) manuals. sRGB is a switch of its own. Older B247Ys may name the filter differently, so `exact` leaves them out.
  ...nitro, id: 'acer-srgb-switch', match: (d) => d.maker === 'ACR' && /^(KC242Y( [AH])?|CB271|BR277|B247Y)$/i.test(d.name), from: 'Acer’s KC242Y manual', exact: /^(KC242Y|CB271|BR277)$/i,
  space: { path: ['Color', 'sRGB Mode'], srgb: 'On', wide: 'Off' },
  asks: [SPACE, ask('blueLight', ['Picture', 'Low Blue Light'], 'Standard', YELLOW), off('dynamic', ['Picture', 'ACM'], DIMS), usual('shadowBoost', ['Picture', 'Black Boost'], SHADOWS), off('sharpen', ['Picture', 'Super Sharpness'], EDGES)],
};

const benqEw2019 = {
  // EW2480/EW2780 and EW2780Q/EW2780U/EW3280U manuals. They list no sRGB mode.
  id: 'benq-ew-2019', word: 'BenQ', match: (d) => d.maker === 'BNQ' && /\bEW(2480|2780[QU]?|3280U)\b/i.test(d.name), from: 'BenQ’s EW3280U manual', exact: /./,
  opener: 'Press any button on the monitor, then choose Menu.', ddc: ['System', 'DDC/CI'],
  menu: {
    brightness: ['Picture', 'Brightness'], contrast: ['Picture', 'Contrast'], temp: ['Color', 'Color Temperature'], gains: ['Color', 'Color Temperature', 'User Define'],
    saturation: ['Color', 'Advanced', 'Saturation'], sixAxis: null, gamma: ['Color', 'Advanced', 'Gamma'], modes: ['Color', 'Color Mode'],
  },
  user: 'User Define', gammaNumbers: true, space: null,
  asks: [off('autoBrightness', ['Eye Care', 'B.I.+'], ROOM), off('duration', ['Eye Care', 'Adjust by Duration'], 'It shifts white the longer the monitor is on.'), ask('dynamic', ['Picture', 'Advanced', 'Dynamic Contrast'], '0', DIMS)],
};

const benqPd2700u = {
  // PD2700U manual.
  ...benqGw, id: 'benq-pd2700u', match: (d) => d.maker === 'BNQ' && /\bPD2700U\b/i.test(d.name), from: 'BenQ’s PD2700U manual', gammaNumbers: true,
  asks: [SPACE, ask('dynamic', ['Picture Advanced', 'Dynamic Contrast'], '0', DIMS)],
};

const thinkVision20 = {
  // T27h-20, P27h-20 and P27q-20 guides. Custom unlocks red, green and blue, in the same list as sRGB.
  ...thinkVision, id: 'lenovo-thinkvision-20', match: (d) => d.maker === 'LEN' && /\b([PT]27h|P27q)-20\b/i.test(d.name), from: 'Lenovo’s P27h-20 guide', exact: /./,
  menu: { ...thinkVision.menu, temp: ['Advanced Settings', 'Color Mode'], gains: ['Advanced Settings', 'Color Mode', 'Custom'], modes: ['Advanced Settings', 'Color Mode'] },
  space: { path: ['Advanced Settings', 'Color Mode'], srgb: 'sRGB', wide: 'Custom' },
  asks: [SPACE, ask('blueLight', ['Advanced Settings', 'Scenario Modes'], 'Panel Native, if yours has it', 'One of the others is a low blue light mode, which tints white yellow.'), off('dynamic', ['Advanced Settings', 'Dynamic Contrast'], DIMS)],
};

const msiOptix = {
  // Optix G24C4, G27C4, G27C5, G27CQ4, G32C4 and G32CQ4 guide, and the G241/G271 one. They list no sRGB mode. Later editions (E2, E3) report longer names.
  ...msiPro, id: 'msi-optix', match: (d) => d.maker === 'MSI' && /^G(24C4|27C[45]|27CQ4|32CQ?4|2[47]1)$/i.test(d.name), from: 'MSI’s Optix G27C4 guide', exact: /./, space: null,
  asks: [
    ask('mode', ['Professional', 'Pro Mode'], 'User', 'Some of the others lock Brightness.'), off('blueLight', ['Professional', 'Eye Saver'], YELLOW), off('dynamic', ['Professional', 'HDCR'], DIMS), off('shadowBoost', ['Gaming', 'Night Vision'], LIFTS),
    off('sharpen', ['Professional', 'Image Enhancement'], EDGES), off('blur', ['Professional', 'Anti Motion Blur'], BLUR), ask('energy', ['Setting', 'ECO Mode'], 'Off, if yours has it', DIMS),
  ],
};

const viewSonicVx3276 = {
  // Menu trees for VX3276-mhd, VX3276-2K-mhd and VX3276-4K-mhd. They report VX3276-FHD, -QHD and -UHD, matched by size and resolution, so `exact` stays shut.
  ...viewSonicTree, id: 'viewsonic-vx3276', match: (d) => d.maker === 'VSC' && /^VX3276-([FQU])HD$/i.test(d.name), from: 'ViewSonic’s VX3276-2K-mhd guide', exact: /mhd/i,
  opener: 'Press key 2, 3, 4 or 5 on the monitor, then choose Main Menu.',
  asks: [
    SPACE, ask('blueLight', ['ViewMode', 'Standard', 'Blue Light Filter'], '0', YELLOW), ask('dynamic', ['ViewMode', 'Standard', 'Advanced DCR'], '0', DIMS),
    usual('shadowBoost', ['ViewMode', 'Standard', 'Black Stabilization'], SHADOWS), ask('energy', ['Setup Menu', 'ECO Mode'], 'Standard', DIMS), ask('smartHdr', ['Color Adjust', 'HDR'], 'Off, if yours has it', 'HDR bypasses the colour controls.'),
  ],
};

const philipsV8 = {
  // Manuals for 241V8/242V8, 241E1, 271E1/272E1/275E1/278E1 and 321E1/322E1/325E1/328E1. Longer names such as 272E1GJ are other models.
  ...philipsE, id: 'philips-v8-e1', match: (d) => d.maker === 'PHL' && /\b(24[12]V8|241E1|27[1258]E1|32[1258]E1)$/i.test(d.name), from: 'the Philips 241V8 manual',
  opener: 'Press the menu button on the front of the monitor.',
  asks: [...philipsE.asks, ask('energy', ['Picture', 'DPS'], 'Off, if yours has it', 'It dims the screen a little.')],
};

const dellU4919dw = {
  // U4919DW manual. It lists no sRGB preset.
  ...dellU3219q, id: 'dell-u4919dw', match: (d) => d.maker === 'DEL' && /\bU4919DW\b/i.test(d.name), from: 'Dell’s U4919DW manual', asks: [],
};

const dellU3421we = {
  // U3421WE manual.
  ...dellU2520d, id: 'dell-u3421we', match: (d) => d.maker === 'DEL' && /\bU3421WE\b/i.test(d.name), from: 'Dell’s U3421WE manual',
  opener: 'Press the joystick behind the monitor, then choose Menu.', asks: [SPACE],
};

const dellS3221qs = {
  // S3221QS manual.
  ...dellU2520d, id: 'dell-s3221qs', match: (d) => d.maker === 'DEL' && /\bS3221QS\b/i.test(d.name), from: 'Dell’s S3221QS manual',
  asks: [...dellU2520d.asks, ask('shadowBoost', ['Display', 'Dark Stabilizer'], '0', LIFTS)],
};

const dellG2724d = {
  // G2724D manual. sRGB is a preset of its own.
  ...dellS3422dwg, id: 'dell-g2724d', match: (d) => d.maker === 'DEL' && /\bG2724D\b/i.test(d.name), from: 'Dell’s G2724D manual',
  opener: 'Press the joystick behind the monitor, then choose Menu.', space: { path: ['Game', 'Preset Modes'], srgb: 'sRGB', wide: 'Custom Color' },
  asks: [SPACE, ...dellS3422dwg.asks, off('vision', ['Game', 'Vision Engine'], RECOLOURS), off('console', ['Game', 'Console Mode'], 'It locks the presets.')],
};

const dellG3223q = {
  // G3223Q manual. Creator holds the colour space and gamma, as on Alienware.
  ...dellS3422dwg, id: 'dell-g3223q', match: (d) => d.maker === 'DEL' && /\bG3223Q\b/i.test(d.name), from: 'Dell’s G3223Q manual',
  menu: { ...dellS3422dwg.menu, gamma: ['Game', 'Preset Modes', 'Creator', 'Gamma'] },
  gammaNumbers: true, space: { path: ['Game', 'Preset Modes'], srgb: 'Creator, with Color Space on sRGB', wide: 'Custom Color' },
  asks: [SPACE, ...dellS3422dwg.asks, off('console', ['Game', 'Console Mode'], 'It locks the presets.')],
};

const dellS3222dgm = {
  // S3222DGM manual. It lists no sRGB preset.
  ...dellS3422dwg, id: 'dell-s3222dgm', match: (d) => d.maker === 'DEL' && /\bS3222DGM\b/i.test(d.name), from: 'Dell’s S3222DGM manual',
  asks: [ask('shadowBoost', ['Game', 'Dark Stabilizer'], '0', LIFTS)],
};

const odysseyNeoG9 = {
  // S57CG95* manual. Auto and Native from Tom's Hardware's review.
  ...samsungStandard, id: 'samsung-odyssey-57', match: (d) => d.maker === 'SAM' && /G95NC/i.test(d.name), from: 'Samsung’s 57-inch Odyssey manual',
  asks: [
    SPACE, off('blueLight', ['Picture', 'Eye Care', 'Eye Saver Mode'], 'It tints white yellow and locks the colour settings.'), off('adaptive', ['Picture', 'Eye Care', 'Adaptive Picture'], DIMS),
    ask('dimming', ['Picture', 'Local Dimming'], 'Off, or its lowest setting', DIMMING), ...samsungStandard.asks.filter((a) => !['space', 'blueLight'].includes(a.id)),
  ],
};

const samsungJg5 = {
  // C27JG5* and C32JG5* manual. It lists no sRGB mode.
  ...odysseyG5, id: 'samsung-jg5', word: 'Samsung', match: (d) => d.maker === 'SAM' && /C(27|32)JG5/i.test(d.name), from: 'Samsung’s C32JG50 manual',
  asks: [...odysseyG5.asks.filter((a) => a.id !== 'autoBrightness'), off('energy', ['System', 'Eco Saving Plus'], `${DIMS} Some models call it Smart ECO Saving+.`)],
};

const samsungCrg5 = {
  // C24RG5* manual. It lists no sRGB mode.
  ...odysseyG5, id: 'samsung-crg5', word: 'Samsung', match: (d) => d.maker === 'SAM' && /C24RG5/i.test(d.name), from: 'Samsung’s C24RG50 manual',
  asks: [...odysseyG5.asks.filter((a) => a.id !== 'autoBrightness'), off('dynamic', ['System', 'Dynamic Contrast'], DIMS), off('energy', ['System', 'Smart ECO Saving+'], DIMS)],
};

const samsungU32r59 = {
  // U32R59* manual. It lists no sRGB mode.
  ...samsungMagic, id: 'samsung-u32r59', match: (d) => d.maker === 'SAM' && /U32R59/i.test(d.name), from: 'Samsung’s U32R59 manual',
  asks: samsungMagic.asks.map((a) => (a.id === 'energy' ? off('energy', ['System', 'Smart ECO Saving+'], DIMS) : a)),
};

const samsungT35 = {
  // F22/F24/F27 T35* and T45* manuals. They list no sRGB mode. The T45*G is another model.
  ...samsungMagic, id: 'samsung-t35', match: (d) => d.maker === 'SAM' && /LF2[247]T(35|450F)/i.test(d.name), from: 'Samsung’s F24T35 manual', user: null,
  menu: { ...samsungMagic.menu, modes: ['Picture', 'Picture Mode'] }, asks: [...samsungMagic.asks, off('autoBrightness', ['System', 'Dynamic Brightness'], DIMS)],
};

const samsungS60a = {
  // S24A60*, S27A60*, S32A60*, S27A80* and S32A80* manuals. sRGB locks the Color menu.
  ...samsungS34a650, id: 'samsung-s60a', match: (d) => d.maker === 'SAM' && /S(24|27|32)A[68]00[NU]/i.test(d.name), from: 'Samsung’s S27A600 manual', space: { path: ['Picture', 'Picture Mode'], srgb: 'sRGB' },
  asks: [SPACE, ...samsungS34a650.asks, off('adaptive', ['Eye Care', 'Adaptive Picture'], DIMS)],
};

const asusVg278 = {
  // VG278 series and VG278QF/QR manuals: no Shadow Boost.
  ...tuf2019, id: 'asus-vg278', word: 'ASUS', match: (d) => d.maker === 'AUS' && /\bVG278$/i.test(d.name), from: 'ASUS’s VG278 manual', asks: tuf2019.asks.filter((a) => a.id !== 'shadowBoost'),
};

const asusVg249 = {
  // VG249Q manual. The Q1A, Q1R, Q3A and QM1A report longer names.
  ...tuf2019, id: 'asus-vg249', match: (d) => d.maker === 'AUS' && /\bVG249$/i.test(d.name), from: 'ASUS’s VG249Q manual', opener: 'Press the Menu button on the monitor.',
  asks: tuf2019.asks.map((a) => (a.id === 'shadowBoost' ? off('shadowBoost', ['Image', 'More', 'Shadow Boost'], LIFTS) : a)),
};

const asusVa24e = {
  // VA24EHE, VA24EHEY, VA24EHLB, VA24EHEL and VA24EHL manual. The VA24EHF and VA24EQSB report longer names.
  ...asusSplendid, id: 'asus-va24e', match: (d) => d.maker === 'AUS' && /\bVA24E$/i.test(d.name), from: 'ASUS’s VA24EHE manual', exact: /./, opener: 'Press the Menu button on the monitor.',
};

const asusVa27d = {
  // VA27DQ, VA27DQSB and VA27DQSB-W manual.
  ...asusVa, id: 'asus-va27d', match: (d) => d.maker === 'AUS' && /\bVA27D$/i.test(d.name), from: 'ASUS’s VA27DQSB manual', opener: 'Press any button on the monitor, then the Menu button.', ddc: ['System Setup', 'OSD Setup'],
};

const rogPg279qm = {
  // PG279QM manual. GameVisual's sRGB Mode locks the colour settings, so its colour space setting is used instead.
  id: 'rog-pg279qm', word: 'ROG', match: (d) => d.maker === 'AUS' && /\bPG279QM$/i.test(d.name), from: 'ASUS’s PG279QM manual', exact: /./,
  opener: 'Press the 5-way button on the monitor to open it.',
  menu: { ...rogPg27ucdm.menu, saturation: null },
  user: 'User Mode', gammaNumbers: true, space: { path: ['Image', 'Display SDR Input'], srgb: 'sRGB', wide: 'Wide Gamut' },
  asks: [
    SPACE, ask('blueLight', ['Image', 'Blue Light Filter'], 'Level 0', YELLOW), off('dimming', ['Image', 'Variable Backlight'], DIMMING), off('autoBrightness', ['System Setup', 'Auto SDR Brightness'], ROOM),
    usual('shadowBoost', ['Gaming', 'Dark Boost'], LIFTS),
  ],
};

const acerSensor = {
  // XV282K and XB283K manuals.
  ...nitro, id: 'acer-lightsense', match: (d) => d.maker === 'ACR' && /\b(XV282K|XB283K)( KV)?$/i.test(d.name), from: 'Acer’s XV282K manual', exact: /./, opener: 'Press the joystick behind the monitor, then choose Menu.',
  asks: [...nitro.asks.map((a) => (a.id === 'blueLight' ? ask('blueLight', ['Picture', 'Low Blue Light'], 'Standard', YELLOW) : a)), off('autoBrightness', ['Picture', 'LightSense'], ROOM)],
};

const acerXv273k = {
  // XV273K manual.
  ...acerSensor, id: 'acer-xv273k', match: (d) => d.maker === 'ACR' && /\bXV273K$/i.test(d.name), from: 'Acer’s XV273K manual',
  asks: [...nitro.asks.map((a) => (a.id === 'blueLight' ? off('blueLight', ['Picture', 'Blue Light'], YELLOW) : a)), off('autoBrightness', ['Picture', 'Light Sensor'], ROOM)],
};

const acerXz322qu = {
  // XZ322QU manual. Its text and pictures disagree on the contrast and sharpness items, so those are left out.
  ...acerSensor, id: 'acer-xz322qu', match: (d) => d.maker === 'ACR' && /\bXZ322QU$/i.test(d.name), from: 'Acer’s XZ322QU manual', asks: [SPACE, off('blueLight', ['Picture', 'Blue Light'], YELLOW)],
};

const aorusCv27q = {
  // CV27Q manual.
  ...gigabyteM, id: 'aorus-cv27q', word: 'AORUS', match: (d) => d.maker === 'GBT' && /\bCV27Q$/i.test(d.name), from: 'Gigabyte’s CV27Q manual', exact: /./, menu: { ...gigabyteM.menu, sixAxis: null },
};

const aorusFi27q = {
  // FI27Q manual. The FI27Q-P and FI27Q-X are other models.
  ...gigabyteG27q, id: 'aorus-fi27q', word: 'AORUS', match: (d) => d.maker === 'GBT' && /\bFI27Q$/i.test(d.name), from: 'Gigabyte’s FI27Q manual', menu: { ...gigabyteG27q.menu, contrast: ['Settings', 'Picture', 'Contrast'] },
};

const gigabyteG24f2 = {
  // G24F 2 manual. It prints no Low Blue Light item.
  ...aorusFi27q, id: 'gigabyte-g24f-2', word: 'Gigabyte', match: (d) => d.maker === 'GBT' && /^G24F 2$/i.test(d.name), from: 'Gigabyte’s G24F 2 manual', asks: gigabyteM.asks.filter((a) => a.id !== 'blueLight'),
};

const aorusFi32u = {
  // FI32U manual. It prints no Low Blue Light item.
  ...gigabyteM, id: 'aorus-fi32u', word: 'AORUS', match: (d) => d.maker === 'GBT' && /\bFI32U$/i.test(d.name), from: 'Gigabyte’s FI32U manual', exact: /./, asks: aorusFv43u.asks.filter((a) => a.id !== 'blueLight'),
};

const aorusFo48u = {
  // FO48U manual. sRGB is only in the quick menu.
  ...gigabyteM, id: 'aorus-fo48u', word: 'AORUS', match: (d) => d.maker === 'GBT' && /\bFO48U$/i.test(d.name), from: 'Gigabyte’s FO48U manual', exact: /./,
  opener: 'Press the Control button on the monitor, then push it up for Settings. With no menu open, pushing it down opens Picture Mode.',
  space: { path: ['Picture Mode'], srgb: 'sRGB' }, asks: gigabyteM.asks.filter((a) => a.id !== 'blueLight'),
};

const philipsE1g = {
  // 242E1GSJ/GAJ and 272E1GSJ/GAJ manuals; they report 242E1GJ and 272E1GJ.
  ...philipsE, id: 'philips-e1-gaming', match: (d) => d.maker === 'PHL' && /\b2[47]2E1GJ$/i.test(d.name), from: 'the Philips 242E1G manual', opener: 'Press the menu button on the monitor.',
  asks: [...philipsE.asks, off('blur', ['Picture', 'MPRT'], 'It dims the screen and locks Brightness.')],
};

const philipsB1 = {
  // 243B1, 345B1C and 346B1C manuals. sRGB sits directly in Color here.
  ...philipsV8, id: 'philips-b1', match: (d) => d.maker === 'PHL' && /\b(243B1|34[56]B1CR?)$/i.test(d.name), from: 'the Philips 346B1C manual',
  asks: [...philipsV8.asks, off('mode', ['SmartImage'], 'Its presets change the colours.'), off('autoBrightness', ['LightSensor'], ROOM), off('presence', ['PowerSensor'], 'It dims the screen when it thinks nobody is there.')],
};

const benqEx2780q = {
  // EX2780Q manual. It lists no sRGB mode, and its menu isn't the later MOBIUZ one.
  ...benqEw2019, id: 'benq-ex2780q', match: (d) => d.maker === 'BNQ' && /\bEX2780Q\b/i.test(d.name), from: 'BenQ’s EX2780Q manual', opener: 'Press the controller behind the monitor, then choose Menu.', menu: { ...benqEw2019.menu, saturation: null },
  asks: [...benqEw2019.asks, off('fakeHdr', ['Color', 'HDR Mode'], 'It imitates HDR and follows the light in the room.'), usual('shadowBoost', ['Color', 'Black eQualizer'], SHADOWS)],
};

const thinkVision34 = {
  // T34w-20 and P34w-20 guides.
  ...thinkVision20, id: 'lenovo-thinkvision-34', match: (d) => d.maker === 'LEN' && /\b[PT]34w-20\b/i.test(d.name), from: 'Lenovo’s P34w-20 guide',
  asks: [SPACE, off('dynamic', ['Advanced Settings', 'Dynamic Contrast'], DIMS), ask('smartHdr', ['Advanced Settings', 'HDR10'], 'Off, if yours has it', 'HDR bypasses the colour controls.')],
};

const viewSonicXg2405 = {
  // XG2405 guide.
  ...viewSonicTree, id: 'viewsonic-xg2405', match: (d) => d.maker === 'VSC' && /^XG2405$/i.test(d.name), from: 'ViewSonic’s XG2405 guide', exact: /./, opener: 'Press key 2, 3, 4 or 5 on the monitor to open it.',
  menu: { ...viewSonicTree.menu, gains: ['Color Adjust', 'Color Temperature', 'User Color'] }, user: 'User Color', asks: [...viewSonicTree.asks, off('blur', ['Setup Menu', '1ms Mode'], BLUR)],
};

const viewSonicVx3211 = {
  // VX3211-4K-mhd guide. The VX3211-2K has its own.
  ...viewSonicXg2405, id: 'viewsonic-vx3211-4k', match: (d) => d.maker === 'VSC' && /^VX3211-4K$/i.test(d.name), from: 'ViewSonic’s VX3211-4K guide',
  menu: { ...viewSonicXg2405.menu, sixAxis: ['Color Adjust', '6-axis Color', 'Saturation'], gamma: ['Color Adjust', 'Gamma'] }, gammaNumbers: true, asks: [...viewSonicTree.asks, off('smartHdr', ['Color Adjust', 'HDR10'], 'HDR bypasses the colour controls.')],
};

const viewSonicVpCustom = {
  // VP2458 and VP2768-4K guides. As viewsonic-vp, with every item in Color Adjust > Custom.
  ...viewSonicVp, id: 'viewsonic-vp-custom', match: (d) => d.maker === 'VSC' && /^(VP2458|VP2768-4K)$/i.test(d.name), from: 'ViewSonic’s VP2458 guide', exact: /./, ddc: ['Setup Menu', 'DDC/CI'],
  opener: 'Press any button on the edge of the monitor, then choose Main Menu.',
  menu: {
    brightness: ['Color Adjust', 'Contrast/Brightness', 'Brightness'], contrast: ['Color Adjust', 'Contrast/Brightness', 'Contrast'], temp: ['Color Adjust', 'Custom', 'Color Temperature'], gains: ['Color Adjust', 'Custom', 'Gain'],
    saturation: null, sixAxis: ['Color Adjust', 'Custom', 'Saturation'], gamma: ['Color Adjust', 'Custom', 'Gamma'], modes: ['ViewMode'],
  },
  asks: [
    SPACE, off('mode', ['ViewMode'], 'Its presets change the colours.'), ask('dynamic', ['Color Adjust', 'Custom', 'Advanced DCR'], '0', DIMS), usual('shadowBoost', ['Color Adjust', 'Custom', 'Black Stabilization'], SHADOWS),
    ask('blueLight', ['Manual Image Adjust', 'Blue Light Filter'], '0', YELLOW), ask('energy', ['Setup Menu', 'ECO Mode'], 'Standard', DIMS),
  ],
};

const aoc90 = {
  // Q2790PQ and U2790PQU manuals. Several monitors may report "Q2790", so `exact` stays shut.
  ...aocG2, id: 'aoc-q2790', match: (d) => d.maker === 'AOC' && /^Q2790$/i.test(d.name), from: 'AOC’s Q2790PQ manual', exact: /PQ/i, menu: { ...aocG2.menu, saturation: null },
  asks: [SPACE, ask('mode', ['Luminance', 'Eco mode'], 'Standard', null), off('blueLight', ['Color Setup', 'LowBlue Mode'], YELLOW), off('dynamic', ['Luminance', 'DCR'], DIMS), off('vision', ['Color Setup', 'DCB Mode'], RECOLOURS)],
};

export const FAMILIES = [
  rogPg27ucdm, rog, tuf, proArt, lgUltraGear, samsungStandard, samsungSmart, alienware, ultraSharp, msiMode, msiPro, aorusOled, aocLcd, aocOled, benqPd, predator, viewSonicVp, evnia, omen, omen2023, legion,
  rogStrix, asusVa, odyssey2020, odyssey2021, viewFinity, dellP, msiMag, gigabyteM, aocG4, aocG4X, aocG2, nitro, mobiuz, benqEw, benqGw, benqEw2018, benqMa, viewSonicTree, viewSonicOled, philipsE, philipsMomentum, philipsP, inzoneM9, inzoneOled, xeneonOled, xeneonLcd, tempest, eizoCs, eizoEv, gMaster, thinkVision,
  dellButtons, dellS2722qc, dellU3219q, dellU2520d, dellS3422dwg, samsungMagic, samsungChg90, samsungCrg9, odysseyG5, samsungS34a650, asusSplendid, tuf2019, rogStrix2020, gigabyteG27q, aorusFv43u, acerSwitch, benqEw2019, benqPd2700u, thinkVision20, msiOptix, viewSonicVx3276, philipsV8,
  dellU4919dw, dellU3421we, dellS3221qs, dellG2724d, dellG3223q, dellS3222dgm, odysseyNeoG9, samsungJg5, samsungCrg5, samsungU32r59, samsungT35, samsungS60a, asusVg278, asusVg249, asusVa24e, asusVa27d, rogPg279qm, acerSensor, acerXv273k, acerXz322qu, aorusCv27q, aorusFi27q, gigabyteG24f2, aorusFi32u, aorusFo48u, philipsE1g, philipsB1, benqEx2780q, thinkVision34, viewSonicXg2405, viewSonicVx3211, viewSonicVpCustom, aoc90,
];

/** Every other monitor. Plain words, no made-up menu names. */
export const ANY = {
  id: 'any', opener: 'Open it with the buttons or joystick on the monitor. Names differ between makes, so look for the closest match.',
  menu: { brightness: ['Brightness'], contrast: ['Contrast'], temp: ['Colour temperature'], gains: ['Colour temperature'], saturation: ['Saturation'], sixAxis: ['Six-colour saturation'], gamma: ['Gamma'], modes: ['Picture mode'] },
  user: 'User or Custom', ddc: ['DDC/CI'], userTemp: null, checked: false, gammaNumbers: true, ceiling: null, set: {}, primaries: null,
  space: { path: ['Picture mode'], srgb: 'sRGB', wide: 'its most colourful mode', keepsGains: false },
  asks: [
    SPACE,
    off('blueLight', ['Blue light filter'], `${YELLOW} It may be called low blue light, reading or eye care.`),
    off('dynamic', ['Dynamic contrast'], DIMS),
    usual('shadowBoost', ['Black or shadow boost'], SHADOWS),
    off('dimming', ['Local or automatic dimming'], 'It changes brightness with the picture. Some OLEDs have a uniform brightness option to turn on instead.'),
  ],
};
