// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// One set of instructions for both screens. The PC shows it beside the patch and the app streams
// the same thing to the phone, so you can stand at the monitor and follow either.

const LIMIT = 0.25; // how far off the middle a needle can go, in log light
const HANDS_OFF = 'The app is changing the monitor. Leave the menu closed.';

export const verdict = (i) => (i.de <= 2 ? 'Matches' : i.unclear ? 'Too close to call' : i.vivid > 0.04 ? 'Too vivid' : i.vivid < -0.04 ? 'Too dull' : i.lighter > 2 ? 'Too light' : i.lighter < -2 ? 'Too dark' : 'Slightly off');
const join = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

/** @returns {{title: string, text: string, path?: string[], bar?: object, meters?: object[], list?: object[], did?: string, done?: boolean}} */
export function guide(s) {
  const g = s.error ? { title: 'Measuring stopped', text: s.error.text } : (steps[s.step] ?? steps.phone)(s);
  return s.did ? { ...g, did: s.did } : g;
}

const ready = (s, button) => (s.phone.advice?.ok ? { title: 'Perfect. Leave it there', text: `Now press ${button} on your PC.` } : { title: 'Get the phone into position', text: `Then press ${button} on your PC.` });

const steps = {
  phone: () => ({ title: 'Connected', text: 'Press Continue on your PC.' }),
  ready: () => ({ title: 'Connected', text: 'Check the monitor’s settings on your PC, then continue.' }),
  white: (s) => {
    const w = s.white;
    if (w.phase === 'finding') return { title: 'Getting ready', text: 'Matching starts as soon as the phone is in position.' };
    if (w.phase === 'learning') return { title: 'Learning your camera', text: 'The screen will tint slightly a few times. Keep the phone still.' };
    if (w.phase === 'trimming') return { title: 'Fine-tuning white', text: 'Correcting what whole menu steps can’t reach. Keep the phone still.' };
    if (w.phase === 'locked') return { title: 'Do the two whites look the same?', text: 'Judge by eye. Use the sliders on your PC if they don’t match.' };
    if (w.phase === 'live') return w.live ? { ...whiteTask(s, w.live), meters: whiteMeters(w.live) } : { title: 'Reading', text: 'One moment.' };
    return s.refKind && s.refKind !== 'none' ? ready(s, 'Start matching') : { title: 'What should white match?', text: 'Choose it on your PC.' };
  },
  greys: (s) => (s.busy ? { title: s.busy.title, text: s.busy.note ?? '', bar: { done: s.busy.done, total: s.busy.total } } : ready(s, 'Start measuring')),
  colours: (s) => {
    const c = s.colours;
    if (c.phase === 'aiming') return { title: 'Getting ready', text: 'Starts as soon as the phone is in position.' };
    const { menu, space, hand, set } = s.device;
    if (!s.device.learns) return { title: 'Colours need no check here', text: 'See the result on your PC.', done: true };
    if (c.phase === 'neutral') return { path: menu.saturation, title: `Set Saturation to ${set.saturation}`, text: `True colours can only be learned from there. If it’s greyed out, choose another mode under ${menu.modes.join(' › ')}.` };
    if (c.phase === 'wide') return { path: space.path, title: `Set it to ${space.wide}`, text: s.device.checked
      ? `Use ${hand}, and leave ${menu.sixAxis.at(-1)} at its defaults for now. The app notices the change by itself.`
      : `${s.device.known ? '' : 'That’s often the standard, native or user mode. '}The app notices the change by itself. If nothing looks more colourful, press Skip colours on your PC.` };
    if (c.phase === 'learning') return { title: 'Learning true colours', text: c.busy?.note ?? 'Reading', bar: c.busy ? { done: c.busy.done, total: c.busy.total } : { done: 0, total: 1 } };
    if (c.phase === 'back') return { path: space.path, title: `Set it back to ${space.srgb}`, text: 'Then the app compares the monitor’s own colours with the true ones.' };
    if (c.phase === 'live') return { ...colourTask(s, c), list: c.items.filter(Boolean).map((i) => ({ id: i.id, name: i.name, verdict: verdict(i), de: i.de })) };
    return s.goal === 'everyday' ? ready(s, 'Start checking') : { title: 'Colours need no check at full range', text: 'See the result on your PC.', done: true };
  },
  result: (s) => (s.result
    ? { title: s.result.kept ? 'Saved and in use' : 'Finished', text: `Grey error went from ${s.result.before.toFixed(1)} to ${s.result.after.toFixed(1)}.${s.colours.phase === 'done' ? ` Colour error went from ${s.colours.before.toFixed(1)} to ${s.colours.after.toFixed(1)}.` : ''}${s.result.kept ? '' : ' Press Keep this correction on your PC.'}`, done: true }
    : steps.phone()),
};

const RGB = ['Red', 'Green', 'Blue'];
function whiteTask(s, l) {
  const { menu, user, word } = s.device, brightness = menu.brightness;
  const matched = l.colourFixed ? 'Brightness matches' : 'White matches';
  const other = (more) => ({ title: `Turn the other screen ${l.level > 0 ? 'down' : 'up'}${more}`, text: l.brightnessFixed ? `The ${word}’s own Brightness can’t be changed in this mode.` : `The ${word}’s own Brightness has reached its limit.` });
  if (l.colourOk && l.brightnessOk) return { title: matched, text: s.adjusting ? 'Locking it in.' : l.colourFixed ? 'Lock it in on your PC. The app corrects the rest of white itself.' : 'Both screens agree. Lock it in on your PC.', done: true };
  const first = l.brightnessFirst, diffs = l.wantGains.map((v, i) => v - l.gains[i]);
  if ((first || l.colourOk) && l.outOfRange) return other(first ? '' : ' a little');
  if (s.adjusting) {
    if (first || (l.colourOk && !l.brightnessOk)) return { path: brightness, title: `Adjusting Brightness${l.wantBrightness === l.brightness ? '' : ` to ${l.wantBrightness}`}`, text: HANDS_OFF };
    const moving = RGB.filter((_, i) => diffs[i]);
    return { path: menu.gains, title: moving.length ? `Adjusting ${join(moving)}` : 'Checking white', text: HANDS_OFF };
  }
  const plain = s.device.known ? '' : ' No such setting? Press Lock white on your PC and the app corrects the rest in software.';
  const steer = first ? 'Get brightness close first. The camera reads colour best when both screens are equally bright.' : 'The needles move as you change the menu. Stop when they reach the middle.';
  if (first) return { path: brightness, title: `Set Brightness to ${l.wantBrightness}`, text: steer };
  if (!l.colourOk && l.userMode === false) return { path: menu.temp, title: l.colorTemp ? `Change ${l.colorTemp} to ${user}` : `Choose ${user}`, text: 'It unlocks red, green and blue.' };
  const most = diffs.reduce((a, d, i) => (Math.abs(d) > Math.abs(diffs[a]) ? i : a), 0);
  if (!l.colourOk && diffs[most]) return { path: menu.gains, title: `Set ${RGB[most]} to ${l.wantGains[most]}`, text: steer + plain };
  if (!l.brightnessOk) return { path: brightness, title: `Set Brightness to ${l.wantBrightness}`, text: steer };
  return { title: 'Checking white', text: 'One moment.' };
}
function whiteMeters(l) {
  const mean = l.need.reduce((a, b) => a + b) / 3;
  const at = (off) => Math.max(-1, Math.min(1, off / LIMIT));
  return [
    ...(l.colourFixed ? [] : RGB).map((name, i) => ({ name, key: name.toLowerCase(), at: at(mean - l.need[i]), now: l.gains[i], want: l.wantGains[i], ends: ['Too weak', 'Too strong'] })),
    { name: 'Brightness', key: 'brightness', at: at(-l.level), now: l.brightness, want: l.wantBrightness, ends: ['Too dim', 'Too bright'] },
  ];
}

function colourTask(s, c) {
  const a = c.advice;
  if (!a) return { title: 'Reading your colours', text: 'Leave the phone still for a moment.' };
  if (a.kind === 'space') return { path: s.device.space.path, title: `Set it to ${s.device.space.srgb}`, text: 'Every colour is too strong, so the monitor isn’t in its sRGB mode.' };
  if (a.kind === 'saturation') {
    const path = s.device.menu.saturation, name = path?.at(-1);
    if (!path) return { title: `Every colour is a little too ${a.down ? 'vivid' : 'dull'}`, text: 'This monitor has no single setting for that, so there’s nothing to change. Press Finish on your PC.', done: true };
    if (s.adjusting) return { path, title: `Adjusting Saturation to ${a.want}`, text: HANDS_OFF };
    return { path, title: a.want === null ? `Turn ${name} ${a.down ? 'down' : 'up'} a little` : `Set ${name} to ${a.want}`, text: `${c.setting === null ? 'The current setting' : `It’s at ${c.setting} now, which`} makes colours too ${a.down ? 'vivid' : 'dull'}.` };
  }
  if (a.kind === 'axis' && !s.device.menu.sixAxis) return { title: `${a.name} is too ${a.down ? 'vivid' : 'dull'}`, text: 'This monitor can’t adjust single colours, so there’s nothing to change. Press Finish on your PC.', done: true };
  if (a.kind === 'axis') return { path: s.device.menu.sixAxis, title: `Turn ${a.name} ${a.down ? 'down' : 'up'} a step`, text: `Only ${a.name.toLowerCase()} is too ${a.down ? 'vivid' : 'dull'}. ${s.device.known ? 'Wait for the list to update, then repeat if needed.' : 'If your monitor has no such setting, press Finish on your PC.'}` };
  const fine = c.items.every((i) => i && i.de <= 2);
  if (!fine && c.items.every((i) => i && (i.de <= 2 || i.unclear))) return { title: 'Colours match', text: 'What’s left is too small for this phone to be sure about.', done: true };
  return { title: fine ? 'Colours match' : 'That’s as close as the menu gets', text: fine ? 'You’d struggle to see a difference even side by side.' : 'What’s left can’t be fixed with Saturation.', done: true };
}
