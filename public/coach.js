// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Tells you how to place the phone, from what its camera sees. One instruction at a time,
// most important first. The phone works it out; the PC shows the same words.

export const ADVICE = {
  ok: ['Perfect. Leave it there', 'In focus, straight on and steady.'],
  settling: ['Nearly there. Hold still', 'Lean the phone on something solid so it can’t move.'],
  find: ['Point the camera at the screen', 'Turn the phone sideways, then move back until all four corner marks are in the picture. If it looks blurry, tap it.'],
  other: ['Fit both screens in the picture', 'Move back until you can see every corner mark on both screens.'],
  back: ['Move back a little', 'All four corner marks need to be in the picture with some room around them.'],
  closer: ['Move closer', 'The screen should nearly fill the picture. Turning the phone sideways helps.'],
  left: ['Aim further left', 'A corner mark is out of the picture.'],
  right: ['Aim further right', 'A corner mark is out of the picture.'],
  up: ['Aim higher', 'A corner mark is out of the picture.'],
  down: ['Aim lower', 'A corner mark is out of the picture.'],
  covered: ['A corner mark is hidden', 'Something is in front of the screen, or the monitor’s menu is open.'],
  clockwise: ['Tilt the phone clockwise', 'Its edges should line up with the screen’s edges.'],
  anticlockwise: ['Tilt the phone anticlockwise', 'Its edges should line up with the screen’s edges.'],
  goLeft: ['Move the phone to the left', 'It’s looking at the screen from the right. Face it straight on.'],
  goRight: ['Move the phone to the right', 'It’s looking at the screen from the left. Face it straight on.'],
  goUp: ['Raise the phone', 'It’s looking up at the screen. Face it straight on.'],
  goDown: ['Lower the phone', 'It’s looking down at the screen. Face it straight on.'],
  focus: ['The picture is out of focus', 'The app is refocusing. If it stays soft, tap the picture on your phone, or wipe the lens.'],
  bright: ['Too bright for the camera', 'Move closer so the screen fills more of the picture. If it already does, lower the monitor’s brightness.'],
  blocked: ['Something is on the test area', 'Close the monitor’s menu, or turn off a lamp that reflects in the screen.'],
};

const SETTLE = 900; // ms of stillness before it counts as in position
const HOLD = 350; // ms a new problem must last before the words change
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Mark centres on the monitor, in mark modules: TL TR BR BL.
const CORNERS = [[0, 0], [64, 0], [64, 40], [0, 40]];

/** Works out where the whole screen is from the few marks in view: which corners they are, and which way up. */
function guessScreen(marks, W, H) {
  const m = marks.map((k) => k.size / 7).sort((a, b) => a - b)[marks.length >> 1];
  const inside = ([x, y]) => x > 5 * m && y > 5 * m && x < W - 5 * m && y < H - 5 * m;
  let best = null;
  for (let turn = 0; turn < 4; turn++) {
    const c = Math.round(Math.cos((turn * Math.PI) / 2)), s = Math.round(Math.sin((turn * Math.PI) / 2));
    const shape = CORNERS.map(([x, y]) => [m * (c * x - s * y), m * (s * x + c * y)]);
    for (let pick = 0; pick < 4 ** marks.length; pick++) {
      const at = marks.map((_, i) => (pick >> (2 * i)) & 3);
      if (new Set(at).size < at.length) continue;
      const dx = marks.reduce((t, k, i) => t + k.x - shape[at[i]][0], 0) / marks.length, dy = marks.reduce((t, k, i) => t + k.y - shape[at[i]][1], 0) / marks.length;
      const corners = shape.map(([x, y]) => [x + dx, y + dy]);
      let cost = turn * 0.3;
      marks.forEach((k, i) => { cost += Math.hypot(k.x - corners[at[i]][0], k.y - corners[at[i]][1]) / (4 * m) + ((k.kind === 'hollow') === (at[i] === 0) ? 0 : 4); });
      corners.forEach((p, i) => { if (!at.includes(i) && inside(p)) cost += 1.5; }); // it would have been seen
      if (!best || cost < best.cost) best = { cost, corners };
    }
  }
  return best.corners;
}

/** Which way to move so the missing marks come into view. */
function whereNext(marks, W, H) {
  if (!marks.length) return 'find';
  if (marks.length > 4) return 'back';
  const [one] = marks, m = one.size / 7;
  if (74 * m > Math.max(W, H) || 50 * m > Math.min(W, H)) return 'back';
  // One mark alone doesn't say which corner it is; the rest of the screen lies past the nearest edge.
  if (marks.length === 1) return Object.entries({ left: one.x, right: W - one.x, up: one.y, down: H - one.y }).sort((a, b) => a[1] - b[1])[0][0];
  const corners = guessScreen(marks, W, H);
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
  const half = marks[0].size * 0.5, room = half * 1.8; // close to the edge counts as out of the picture
  const out = { left: room - Math.min(...xs), right: Math.max(...xs) + room - W, up: room - Math.min(...ys), down: Math.max(...ys) + room - H };
  if (Math.max(...xs) - Math.min(...xs) + 2 * half > W || Math.max(...ys) - Math.min(...ys) + 2 * half > H) return 'back';
  const [way, by] = Object.entries(out).sort((a, b) => b[1] - a[1])[0];
  return by > 0 ? way : 'covered';
}

/** What is wrong with the way this screen sits in the picture, if anything. */
function framing(corners, W, H, { fill, square }) {
  const [tl, tr, br, bl] = corners;
  const edge = Math.min(...corners.map((c) => Math.min(c.x, c.y, W - c.x, H - c.y) - c.size * 0.5));
  if (edge < Math.min(W, H) * 0.02) return 'back';
  if (fill) {
    const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
    if (Math.max((Math.max(...xs) - Math.min(...xs)) / W, (Math.max(...ys) - Math.min(...ys)) / H) < 0.45) return 'closer';
  }
  // How far the screen leans from the nearest right angle, clockwise positive.
  const turn = (Math.atan2(tr.y - tl.y, tr.x - tl.x) + Math.atan2(br.y - bl.y, br.x - bl.x)) / 2 * (180 / Math.PI);
  const lean = turn - Math.round(turn / 90) * 90;
  if (Math.abs(lean) > 9) return lean > 0 ? 'clockwise' : 'anticlockwise';
  if (square) {
    // The nearer side of the screen looks longer.
    const across = Math.log(dist(tl, bl) / dist(tr, br)), down = Math.log(dist(tl, tr) / dist(bl, br));
    if (Math.max(Math.abs(across), Math.abs(down)) > 0.17) return Math.abs(across) >= Math.abs(down) ? (across > 0 ? 'goRight' : 'goLeft') : down > 0 ? 'goDown' : 'goUp';
  }
  return null;
}

export class Coach {
  constructor() {
    this.code = 'find';
    this.moves = 0; // goes up when a phone that was in position gets knocked
    this.anchor = null;
    this.recent = [];
    this.pending = null;
  }

  judge({ look, marks, here, there, width: W, height: H, areas, soft }) {
    const side = look === 'side';
    if (here) this.found = true;
    else if (soft > 1 && (marks.length || this.found)) return 'focus';
    if (side && !there) return marks.length ? 'other' : 'find';
    if (!here) return whereNext(marks.filter((m) => !(there ?? []).some((c) => dist(c, m) < c.size)), W, H);
    const frame = framing(here, W, H, { fill: !side, square: true }) ?? (side ? framing(there, W, H, { fill: false, square: false }) : null);
    if (frame) return frame;
    if (soft > 1) return 'focus';
    if (areas) {
      if (Math.max(areas.L.clipped, areas.R.clipped) > 0.03) return 'bright';
      if (Math.max(areas.L.uneven, areas.R.uneven) > 0.45) return 'blocked';
    }
    return areas ? null : 'closer';
  }

  /** Feed it every camera frame. Returns the code of the advice to show. */
  update(view, now) {
    const { here, width: W, height: H } = view;
    const span = Math.max(W, H);
    let still = false;
    if (here) {
      const at = { t: now, x: here.reduce((s, c) => s + c.x, 0) / 4, y: here.reduce((s, c) => s + c.y, 0) / 4 };
      this.recent = [...this.recent.filter((p) => now - p.t < SETTLE), at];
      still = now - (this.since ??= now) >= SETTLE && this.recent.every((p) => dist(p, at) < span * 0.004);
    } else { this.recent = []; this.since = null; }

    let next = this.judge(view) ?? (still ? 'ok' : 'settling');
    if (here && this.anchor) {
      // In position before: small wobble is fine, a real shift means starting that reading again.
      const shift = Math.max(...here.map((c, i) => dist(c, this.anchor[i] ?? c)));
      if (shift > span * 0.012) { this.anchor = null; this.moves++; } else if (next === 'settling') next = 'ok';
      else if (next === 'focus' && this.pending?.code === 'focus' && now - this.pending.t >= HOLD) { this.anchor = null; this.moves++; } // stayed soft: read that patch again
    }
    if (next === 'ok') this.anchor ??= here.map(({ x, y }) => ({ x, y }));

    if (next === this.code) this.pending = null;
    else if (next === 'ok' || (this.code === 'ok' && !this.anchor)) { this.code = next; this.pending = null; } else if (this.pending?.code !== next) this.pending = { code: next, t: now };
    else if (now - this.pending.t >= HOLD) { this.code = next; this.pending = null; }
    return this.code;
  }
}
