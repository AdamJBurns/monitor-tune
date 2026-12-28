// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import { areaStats, lumaCells } from './sampling.js';
import { AREAS } from './stage.js';
import { ScreenTracker, areaIn, findMarks } from './tracker.js';
import { ADVICE, Coach } from './coach.js';
import { judgeFocus } from './focus.js';

const $ = (id) => document.getElementById(id);
const app = $('app'), video = $('video'), areas = $('areas');
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const small = document.createElement('canvas');
const sctx = small.getContext('2d', { willReadFrequently: true });
const TRACK_SIZE = 1600; // long side of the copy searched for corner marks
const MAX_CROP = 240; // pixels read per side; plenty to average, quick on old phones
let next = { seq: 0, look: null, rois: null, grid: false };
const desk = new ScreenTracker(false), ref = new ScreenTracker(true);
let coach = new Coach(), coached = null;
let cam;

function tell(title, text) {
  if ($('title').textContent !== title) $('title').textContent = title;
  if ($('text').textContent !== text) $('text').textContent = text;
}
function fail(title, text) {
  app.dataset.state = 'error';
  $('start').textContent = 'Try again';
  tell(title, text);
}

async function openCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
  const old = cam;
  video.srcObject = stream;
  [cam] = stream.getVideoTracks();
  old?.stop();
  const mine = cam;
  cam.addEventListener('ended', () => { if (mine === cam) fail('The camera stopped', 'Another app may have taken it.'); });
  await video.play();
}
$('start').addEventListener('click', async () => {
  if (!navigator.mediaDevices?.getUserMedia) return fail('This browser can’t use the camera', 'Open the link in Safari or Chrome instead of inside another app.');
  try {
    await openCamera();
  } catch (e) {
    return e.name === 'NotAllowedError'
      ? fail('Camera access is off', 'Allow the camera for this page in your browser’s settings, then try again.')
      : fail('The camera didn’t start', 'Close other apps that use the camera, then try again.');
  }
  app.dataset.state = 'live';
  const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && awake());
  awake();
  loop();
});

/** Ask the camera to focus again. Browsers that don't allow that do refocus when the camera restarts. */
let focusAt = 0;
async function refocus(tapped) {
  if (performance.now() - focusAt < (tapped ? 800 : 4000)) return;
  focusAt = performance.now();
  const modes = cam.getCapabilities?.().focusMode ?? [];
  try {
    if (modes.includes('single-shot')) await cam.applyConstraints({ advanced: [{ focusMode: 'single-shot' }] });
    else if (tapped) await openCamera();
    else if (modes.includes('continuous')) await cam.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
  } catch { /* keep the picture we have; the advice stays up until it is sharp */ }
}
$('view').addEventListener('click', () => { if (app.dataset.state === 'live') refocus(true); });

/** Shows what the PC shows, plus the phone's own positioning advice when it has any. */
let drawn = '';
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function follow(g, advice) {
  if (!g) return;
  const key = JSON.stringify([g, advice]);
  if (key === drawn) return;
  drawn = key;
  tell(...(advice ?? [g.title, g.text]));
  const line = (id, text) => { $(id).hidden = !text; $(id).textContent = text; };
  line('path', !advice && g.path ? g.path.join(' › ') : '');
  line('did', g.did ? `Just changed: ${g.did}` : '');
  const kind = g.bar ? 'bar' : g.meters ? 'meters' : g.list ? 'list' : '';
  const live = $('live');
  if (live.className !== kind || !kind) { live.className = kind; live.innerHTML = kind === 'bar' ? '<i></i>' : ''; }
  if (g.bar) live.firstElementChild.style.transform = `scaleX(${(g.bar.done / g.bar.total).toFixed(3)})`;
  g.meters?.forEach((m, i) => {
    if (!live.children[i]) live.insertAdjacentHTML('beforeend', `<div><b>${esc(m.name)}</b><span class="scale" style="--c:var(--${esc(m.key)})"><i></i></span><span></span></div>`);
    live.children[i].querySelector('i').style.setProperty('--at', m.at.toFixed(3));
    live.children[i].lastElementChild.textContent = m.now === m.want ? m.now : `${m.now} → ${m.want}`;
  });
  if (g.list) live.innerHTML = g.list.map((i) => `<div><b>${esc(i.name)}</b><span>${esc(i.verdict)}</span><span>${i.de.toFixed(1)}</span></div>`).join('');
}

const nextFrame = () => new Promise((done) => {
  const late = setTimeout(done, 400); // still report in when the camera pauses
  const ok = () => { clearTimeout(late); done(); };
  video.requestVideoFrameCallback ? video.requestVideoFrameCallback(ok) : setTimeout(ok, 40);
});

/**
 * Copies one video frame. Everything in a reading comes from this copy: comparing areas from two
 * different frames would let exposure changes leak into the result.
 */
function freeze() {
  const fw = video.videoWidth, fh = video.videoHeight;
  if (canvas.width !== fw || canvas.height !== fh) { canvas.width = fw; canvas.height = fh; }
  ctx.drawImage(video, 0, 0);
}
/** Averages the middle of a box given in camera pixels. */
function readBox([x, y, w, h]) {
  const cw = Math.max(8, Math.min(MAX_CROP, Math.floor(w))), ch = Math.max(8, Math.min(MAX_CROP, Math.floor(h)));
  return areaStats(ctx.getImageData(Math.round(x + w / 2 - cw / 2), Math.round(y + h / 2 - ch / 2), cw, ch).data, cw, ch);
}
const wholeBox = ([x, y, w, h]) => [x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height];

/** Finds the corner marks in the frozen frame and works out which areas to read. */
function track(look) {
  const k = Math.min(1, TRACK_SIZE / Math.max(canvas.width, canvas.height));
  const w = Math.round(canvas.width * k), h = Math.round(canvas.height * k);
  if (small.width !== w || small.height !== h) { small.width = w; small.height = h; }
  sctx.drawImage(canvas, 0, 0, w, h);
  const { data } = sctx.getImageData(0, 0, w, h);
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] + 2 * data[i * 4 + 1] + data[i * 4 + 2]) >> 2;
  const marks = findMarks(gray, w, h);
  const full = (list) => list && list.map((m) => ({ ...m, x: m.x / k, y: m.y / k, size: m.size / k }));
  const near = desk.update(marks), far = look === 'side' ? ref.update(marks) : null;
  const soft = judgeFocus(gray, w, h, [near, far].filter(Boolean), marks);
  const here = full(near), there = full(far);
  const L = here && areaIn(here, look === 'side' ? AREAS.full : AREAS.left);
  const R = look === 'side' ? there && areaIn(there, AREAS.full) : here && areaIn(here, AREAS.right);
  const big = (a) => a?.box && a.box[2] >= 12 && a.box[3] >= 12;
  return { soft, marks: full(marks), here, there, corners: [...(here ?? []), ...(there ?? [])], outlines: [L, R].filter(Boolean), boxes: big(L) && big(R) ? [L.box, R.box] : null };
}

function readGrid() {
  const fw = video.videoWidth, fh = video.videoHeight;
  const cols = fw >= fh ? 96 : 54, rows = Math.round((cols * fh) / fw);
  canvas.width = cols;
  canvas.height = rows;
  ctx.drawImage(video, 0, 0, cols, rows);
  return { cols, rows, cells: lumaCells(ctx.getImageData(0, 0, cols, rows).data) };
}

/** Outline what is being measured, in the letterboxed video's own coordinates. */
function drawAreas({ outlines: list = [], corners = [] }) {
  const box = areas.getBoundingClientRect();
  const k = Math.min(box.width / canvas.width, box.height / canvas.height);
  const ox = (box.width - canvas.width * k) / 2, oy = (box.height - canvas.height * k) / 2;
  const at = (x, y) => `${(ox + x * k).toFixed(1)},${(oy + y * k).toFixed(1)}`;
  areas.innerHTML = list.map(({ outline }) => { const p = outline.map(([x, y]) => at(x, y)).join(' '); return `<polygon class="edge" points="${p}"/><polygon class="area" points="${p}"/>`; }).join('')
    + corners.map((c) => { const [x, y] = at(c.x, c.y).split(','); return `<circle class="corner" cx="${x}" cy="${y}" r="5"/>`; }).join('');
}
const fixedAreas = (rois) => ({ outlines: [rois.L, rois.R].map(wholeBox).map(([x, y, w, h]) => ({ outline: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] })) });

/** When the screens blow out, ask the camera for a darker picture where the browser allows it. */
let evAt = 0;
async function darken() {
  const c = cam.getCapabilities?.().exposureCompensation;
  if (!c || Date.now() - evAt < 1500) return;
  evAt = Date.now();
  const now = cam.getSettings().exposureCompensation ?? 0;
  if (now - 0.7 >= c.min) await cam.applyConstraints({ advanced: [{ exposureCompensation: now - 0.7 }] }).catch(() => {});
}

async function loop() {
  let misses = 0;
  while (app.dataset.state === 'live') {
    const { seq, look, rois, grid } = next;
    await nextFrame();
    const body = { seq, info: { width: video.videoWidth, height: video.videoHeight } };
    let shown = {};
    if (video.videoWidth && document.visibilityState === 'visible') {
      if (grid) body.grid = readGrid();
      else if (rois || look) {
        freeze();
        let boxes;
        if (rois) { boxes = [rois.L, rois.R].map(wholeBox); shown = fixedAreas(rois); } else {
          shown = track(look);
          boxes = shown.boxes;
          if (shown.soft > 1) refocus(false);
        }
        if (boxes) {
          body.areas = { L: readBox(boxes[0]), R: readBox(boxes[1]) };
          if (Math.max(body.areas.L.clipped, body.areas.R.clipped) > 0.03) darken();
        }
        const soft = !rois && shown.soft > 1;
        if (!rois) {
          if (coached !== look) { coach = new Coach(); coached = look; }
          body.pose = coach.update({ look, ...shown, width: canvas.width, height: canvas.height, areas: body.areas }, performance.now());
          body.moves = coach.moves;
          body.seen = { desk: !!shown.here, ref: !!shown.there };
        }
        if (soft) delete body.areas; // a soft frame never counts
      }
      if (!grid) drawAreas(shown);
    }
    try {
      const res = await fetch('api/phone', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (res.status === 404) return fail('This link has expired', 'Scan the code on your PC again.');
      next = await res.json();
      misses = 0;
      app.dataset.pose = body.pose ? (body.pose === 'ok' ? 'ok' : 'fix') : '';
      follow(next.guide, body.pose && body.pose !== 'ok' && next.look ? ADVICE[body.pose] : null);
      if (!next.rois && !next.grid && !next.look) await new Promise((r) => setTimeout(r, 120)); // idle: save battery
    } catch {
      if (++misses > 5) tell('Lost your PC', 'Check that Monitor Tune is still running and both devices are on the same network.');
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}
