// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import { Stage, keepAwake } from './stage.js';
import { guide } from './guide.js';

const panel = document.getElementById('panel');
const stage = new Stage(document.getElementById('stage'));
const STEPS = [['phone', 'Phone'], ['ready', 'Get ready'], ['white', 'White'], ['greys', 'Greys'], ['colours', 'Colours'], ['result', 'Result']];
let s = null;
let retired = false;
let shownSeq = -1;

const post = (url, body) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const act = (type, extra = {}) => post('/api/action', { type, ...extra });
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const path = (p) => (p ? `<span class="path">${p.map(esc).join('<i>›</i>')}</span>` : '');
const btn = (label, action, { main, small, off, data = '' } = {}) => `<button class="btn${main ? ' main' : ''}${small ? ' small' : ''}" data-act="${action}" ${data} ${off ? 'disabled' : ''}>${label}</button>`;
const phoneState = () => `<span class="dot${s.phone.connected ? ' on' : ''}"></span>${s.phone.connected ? 'Phone connected' : 'Waiting for your phone'}`;
/** What the phone thinks of its own position, in the same words it shows itself. */
const coach = () => {
  const a = s.phone.advice;
  if (!a) return `<p class="status" style="margin:0">${phoneState()}</p>`;
  return `<div class="coach${a.ok ? ' ok' : ''}" role="status">${a.ok ? TICK : ALERT}<div><b>${a.ok ? 'Phone is in position' : esc(a.title)}</b><p>${a.ok ? 'In focus, straight on and steady. Leave it exactly where it is.' : esc(a.text)}</p>${s.canForce ? btn('Measure anyway', 'measureAnyway', { small: true }) : ''}</div></div>`;
};
/** The current instruction, exactly as the phone shows it. */
const task = (g) => `<div class="now">${g.path ? `<p>${path(g.path)}</p>` : ''}<h1>${esc(g.title)}</h1><p class="soft">${esc(g.text)}</p>${g.did ? `<p class="did">Just changed: ${esc(g.did)}</p>` : ''}</div>`;
const progress = (b) => `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${b.total}" aria-valuenow="${b.done}"><i style="transform:scaleX(${(b.done / b.total).toFixed(3)})"></i></div>`;
const noteBox = (note) => (note ? `<p class="note">${esc(note)}</p>` : s.phone.advice?.ok === false ? coach() : '');
const autoButton = () => (!s.canAuto ? '' : s.adjusting ? btn('I’ll do it myself', 'auto', { data: 'data-on="false"' }) : btn('Set it for me', 'auto', { data: 'data-on="true"' }));
const errorBox = () => (s.error ? `<p class="note err" role="alert">${esc(s.error.text)}</p>` : '');

// ---------- wide pages ----------
function wide(content) {
  const at = STEPS.findIndex(([id]) => id === s.step);
  const nav = STEPS.map(([id, name], i) => `<li><button data-act="go" data-step="${id}" ${id === s.step ? 'aria-current="step"' : ''} ${['colours', 'result'].includes(id) && !s.result ? 'disabled' : ''}><span class="num">${i + 1}</span>${name}</button></li>`).join('');
  return `<div class="wide" data-at="${at}"><nav aria-label="Steps"><ol class="steps">${nav}</ol></nav><section>${content}</section></div>`;
}

const pages = {
  phone: () => wide(`
    <h1>Connect your phone</h1>
    <div class="pair">
      <div class="qr">${s.qr.phone}</div>
      <ol class="how">
        <li>Put the phone on the same network as this PC, then scan the code.</li>
        <li>Your phone will say the connection isn’t private, because this PC made its own certificate.<br><span class="soft">iPhone: Show Details, then visit this website. Android: Advanced, then Proceed.</span></li>
        <li>Tap <b>Start camera</b> and allow access.</li>
      </ol>
    </div>
    <p class="status">${phoneState()}</p>
    <div class="row" style="margin-top:28px">${btn('Continue', 'go', { main: s.phone.connected, data: 'data-step="ready"' })}</div>`),

  ready: () => {
    const choose = (act, key, opts) => `<div class="pick">${opts.map(([v, name, text]) => `<button data-act="${act}" data-${key}="${esc(v)}" aria-pressed="${(act === 'display' ? s.target : s[act]) === v}"><b>${esc(name)}</b><span>${esc(text)}</span></button>`).join('')}</div>`;
    const screens = [...s.displays].sort((a, b) => a.x - b.x);
    const menu = s.checks.filter((c) => c.path), rest = s.checks.filter((c) => !c.path);
    const open = s.checks.filter((c) => !c.ok && !(s.auto && s.canAuto && c.set !== undefined)).length;
    return wide(`
      <h1>Set a clean starting point</h1>
      ${errorBox()}
      <div style="margin-top:20px">
        ${screens.length > 1 ? `<div class="field"><h2>Monitor</h2>${choose('display', 'id', screens.map((d) => [d.id, d.label, d.id === s.target ? 'Tuning this one' : 'Moves this window there']))}</div>` : ''}
        <div class="field"><h2>Mostly used for</h2>${choose('goal', 'goal', [['everyday', 'Everyday Windows', 'Web, games, office: natural colours'], ['creative', 'Photo and video', 'Full range in colour-managed apps']])}</div>
        ${s.canAuto ? `<div class="field"><h2>Monitor changes</h2><div class="pick"><button data-act="auto" data-on="true" aria-pressed="${s.auto}"><b>App makes them</b><span>Adjusts the ${esc(s.device.word)} live while your phone watches</span></button><button data-act="auto" data-on="false" aria-pressed="${!s.auto}"><b>I’ll do it myself</b><span>Tells you what to set, step by step</span></button></div></div>` : ''}
        <div class="field"><h2>Room</h2>${choose('gamma', 'gamma', [[2.2, 'Normal light', 'Gamma 2.2'], [2.4, 'Dark', 'Gamma 2.4']])}</div>
      </div>
      <div class="group"><h2>In the ${esc(s.device.word)}’s menu</h2><p class="soft">${esc(s.device.opener)}${s.device.source ? ` ${esc(s.device.source)}` : ''}</p><ul class="checks">${menu.map(check).join('')}</ul></div>
      ${rest.length ? `<div class="group"><h2>${s.platform === 'mac' ? 'On this Mac' : 'In Windows'}</h2><ul class="checks">${rest.map(check).join('')}</ul></div>` : ''}
      <div class="row" style="margin-top:28px">${btn(open ? 'Continue anyway' : 'Continue', 'begin', { main: !open })}${btn('Check again', 'refresh')}${open ? `<span class="soft">${open} left to set</span>` : ''}</div>`);
  },

  result: () => {
    const r = s.result, max = Math.max(3, ...s.greys.levels.flatMap((l) => [l.before, l.after]));
    const a = s.greys.advice;
    const title = !r.better ? 'Your greys were already good' : r.after < 1 ? 'Greys now look neutral' : r.after < 2 ? 'Greys are close to neutral' : 'Better, but not neutral yet';
    const bar = (v, c) => `<span class="b" style="width:${(v / max) * 100}%;background:var(--${c})"></span>`;
    return wide(`
      <h1>${title}</h1>
      ${errorBox()}
      <div class="score"><div class="old"><span class="soft">Before</span><b>${r.before.toFixed(1)}</b></div><div><span class="soft">With the correction</span><b>${r.after.toFixed(1)}</b></div></div>
      <p class="soft">Average grey error (ΔE). Under 1 can’t be seen; 3 is easy to spot. This is your camera’s estimate, so trust the change more than the exact number.</p>
      <table class="levels">
        <thead><tr><th>Brightness</th><th class="plot">Error</th><th><i class="key" style="background:var(--before)"></i>Before</th><th><i class="key" style="background:var(--after)"></i>After</th></tr></thead>
        <tbody>${s.greys.levels.map((l) => `<tr><td class="num">${+(l.share * 100).toFixed(1)}%</td><td class="plot" aria-hidden="true">${bar(l.before, 'before')}${bar(l.after, 'after')}</td><td class="n num">${l.before.toFixed(1)}</td><td class="n num">${l.after.toFixed(1)}</td></tr>`).join('')}</tbody>
      </table>
      ${a.change ? `<div class="now" style="margin-top:28px"><p>${path(s.device.menu.gamma)}</p><h2>Change Gamma from ${a.setting.toFixed(1)} to ${a.best.toFixed(1)}</h2><p class="soft">Without the correction it measures ${a.measured.toFixed(2)}. Getting closer in the monitor leaves less for software to fix.</p><div style="margin-top:12px">${btn(s.monitor?.gamma !== undefined ? 'Set it and measure again' : 'I’ve set it, measure again', 'gammaAdvice', { small: true })}</div></div>` : ''}
      ${colourResult()}
      ${r.note ? `<p class="note" style="margin-top:24px">${esc(r.note)}</p>` : ''}
      <div class="row" style="margin-top:28px">
        ${r.kept ? '' : btn('Keep this correction', 'keep', { main: r.better })}
        ${btn(r.showing === 'after' ? 'Show before' : 'Show after', 'compare', { data: `data-which="${r.showing === 'after' ? 'before' : 'after'}"` })}
        ${btn('Measure again', 'go', { data: 'data-step="greys"' })}
        ${btn('Put back what I had', 'putBack')}
      </div>
      ${r.kept ? `<p style="margin-top:18px"><b>Saved and in use.</b> <span class="soft">${esc(r.kept)}. It loads each time you sign in.</span></p>` : '<p class="soft" style="margin-top:18px">The correction isn’t saved until you keep it. “Put back” also returns the monitor’s brightness, colour and gamma settings.</p>'}`);
  },
};

const SWATCH = { red: '#e00000', green: '#00b400', blue: '#2020ff', cyan: '#00b4b4', magenta: '#d000d0', yellow: '#d8d800', skin: '#deab91' };
const swatch = (id) => `<i class="swatch" style="background:${SWATCH[id]}"></i>`;
function colourResult() {
  if (s.goal !== 'everyday' || !s.device.learns) return '';
  const c = s.colours;
  if (c.phase !== 'done') return `<div class="now" style="margin-top:32px"><h2>Colours haven’t been checked</h2><p class="soft">These numbers are for greys only. Checking red, green, blue and skin takes about two more minutes.</p><div style="margin-top:12px">${btn('Check colours', 'go', { small: true, data: 'data-step="colours"' })}</div></div>`;
  const max = Math.max(3, ...c.items.flatMap((i) => [i.before, i.after]));
  const bar = (v, k) => `<span class="b" style="width:${(v / max) * 100}%;background:var(--${k})"></span>`;
  return `<h2 style="margin-top:44px;font-size:22px">${c.ok ? 'Colours match sRGB' : c.unclear ? 'Colours match, as far as this phone can tell' : 'Colours are as close as you set them'}</h2>
      <p class="soft">Average colour error went from ${c.before.toFixed(1)} to ${c.after.toFixed(1)}. Under 2 is hard to see even side by side.</p>
      <table class="levels" style="margin-top:12px">
        <thead><tr><th>Colour</th><th class="plot">Error</th><th><i class="key" style="background:var(--before)"></i>Before</th><th><i class="key" style="background:var(--after)"></i>After</th></tr></thead>
        <tbody>${c.items.map((i) => `<tr><td>${swatch(i.id)}${i.name}</td><td class="plot" aria-hidden="true">${bar(i.before, 'before')}${bar(i.after, 'after')}</td><td class="n num">${i.before.toFixed(1)}</td><td class="n num">${i.after.toFixed(1)}</td></tr>`).join('')}</tbody>
      </table>`;
}

const TICK = '<svg class="mark" viewBox="0 0 20 20" role="img" aria-label="Done"><path d="M4 10.5l4 4 8-9" fill="none" stroke="#ededed" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ALERT = '<svg class="mark" viewBox="0 0 20 20" role="img" aria-label="Needs changing"><circle cx="10" cy="10" r="8" fill="none" stroke="#fbb315" stroke-width="2"/><path d="M10 5.5v5.5M10 14v.4" stroke="#fbb315" stroke-width="2.2" stroke-linecap="round"/></svg>';
function check(c) {
  const text = `${c.path ? `${path(c.path)}<i class="path" style="font-style:normal;padding:0 5px">›</i>` : ''}<span class="value">${esc(c.label)}</span>${c.detail ? `<small>${esc(c.detail)}</small>` : ''}`;
  if (!c.auto) return `<li><input type="checkbox" id="c-${c.id}" data-check="${c.id}" ${c.ok ? 'checked' : ''}><label for="c-${c.id}">${text}</label></li>`;
  return `<li>${c.ok ? TICK : ALERT}<div>${text}</div>${!c.ok && c.set !== undefined ? (s.auto && s.canAuto) ? '<span class="soft">Set when you continue</span>' : btn('Set for me', 'fix', { small: true, data: `data-id="${c.id}"` }) : ''}</li>`;
}

// ---------- docked panels beside the patch ----------
const dock = (content, quiet) => `<div class="docked${quiet ? ' quiet' : ''}"><p class="where">Step ${STEPS.findIndex(([id]) => id === s.step) + 1} of ${STEPS.length}: ${STEPS.find(([id]) => id === s.step)[1]}</p>${errorBox()}${content}</div>`;
const back = (step, label) => `<footer><button class="link" data-act="go" data-step="${step}">${label}</button></footer>`;

pages.white = () => {
  const w = s.white;
  if (['finding', 'learning', 'trimming'].includes(w.phase)) return dock(`${task(guide(s))}${coach()}<div>${btn('Cancel', 'cancel')}</div>`);
  if (w.phase === 'live') return liveWhite(w);
  if (w.phase === 'locked') {
    return dock(`<div class="stack"><h1>Do the two whites look the same?</h1><p class="soft">Cameras and eyes disagree slightly on different panel types, so your eye decides. Leave the sliders alone if they match.</p>${w.how ? `<p class="soft">${esc(w.how)}</p>` : ''}</div>
      <div class="stack">
        <label class="slide"><span>Cooler</span><input type="range" min="-10" max="10" step="1" value="${w.trim.warm}" data-nudge="warm" aria-label="Cooler to warmer"><span>Warmer</span></label>
        <label class="slide"><span>Pinker</span><input type="range" min="-10" max="10" step="1" value="${w.trim.tint}" data-nudge="tint" aria-label="Pinker to greener"><span>Greener</span></label>
      </div>
      <div class="row">${btn('Use this white', 'finishWhite', { main: true })}${btn('Match again', 'startWhite')}</div>${back('ready', 'Back to settings')}`);
  }
  const { twin, device } = s, word = esc(device.word);
  const options = [
    ...(twin ? [['twin', twin.same ? `My other ${word}` : esc(twin.label), twin.same ? 'Makes the pair match. Same panel, so the camera is at its most accurate.' : 'Makes the two match. They’re different panels, so check the result by eye.']] : []),
    ['device', 'A Mac, iPad or another iPhone', 'Apple screens leave the factory with an accurate white.'],
    ['none', 'Nothing to compare with', `Keeps the ${word}’s own white. Greys still get corrected.`],
  ];
  const kind = s.refKind;
  const tempOk = !device.checked || s.monitor?.colorTemp === undefined || s.monitor.colorTemp === 5;
  return dock(`<div class="stack"><h1>What should white match?</h1><p class="soft">A camera can’t judge white alone. It can compare two screens in one picture very well.</p></div>
    <div class="pick tall">${options.map(([v, name, text]) => `<button data-act="reference" data-kind="${v}" aria-pressed="${kind === v}"><b>${name}</b><span>${text}</span></button>`).join('')}</div>
    ${kind === 'device' ? `<div class="row" style="flex-wrap:nowrap;align-items:flex-start"><div class="qr" style="width:150px;flex:none">${s.qr.ref}</div><p>Open this on the other screen and stand it beside the ${word}. <span class="soft">It can’t be the phone you’re using as the camera.</span></p></div>` : ''}
    ${kind && kind !== 'none' ? `<p class="status" style="margin:0"><span class="dot${s.refConnected ? ' on' : ''}"></span>${s.refConnected ? 'Reference screen ready' : 'Waiting for the reference screen'}</p>
      <p>Stand the phone back until the corner marks of both screens are in the picture, and lean it on something solid. Dim the room.</p>
      ${coach()}
      <div>${btn('Start matching', 'startWhite', { main: true, off: !s.phone.connected || !s.refConnected })}</div>` : ''}
    ${kind === 'none' ? `<p>${tempOk ? '' : `Set ${path(device.menu.temp)} to <b>6500K</b> first.`}</p><div>${btn('Continue', 'skipWhite', { main: true })}</div>` : ''}
    ${back('ready', 'Back to settings')}`);
};

function meter({ name, key, at, now, want, ends }, editable) {
  const value = editable
    ? `<span class="stepper want"><label class="soft" style="font-size:14px;font-weight:400" for="k-${key}">Menu says</label><input class="num" id="k-${key}" type="number" min="0" max="100" value="${now}" data-known="${key}"></span>`
    : '';
  const target = `<span class="want num"${editable ? ' style="margin-left:0"' : ''}>${now === want ? `<s>${now}</s>` : `<s>${editable ? '' : now} →</s> ${want}`}</span>`;
  return `<div class="meter"><header><b>${name}</b>${value}${target}</header><div class="scale" style="--c:var(--${key === 'brightness' ? 'light' : key});--x:calc(${at.toFixed(3)} * (var(--dock) - 72px) / 2)"><i class="needle"></i></div><div class="ends"><span>${ends[0]}</span><span>${ends[1]}</span></div></div>`;
}
function liveWhite(w) {
  const g = guide(s), l = w.live;
  if (!l) return dock(task(g));
  return dock(`
    ${task(g)}
    ${noteBox(w.note)}${w.how ? `<p class="soft">${esc(w.how)}</p>` : ''}
    <div class="meters">${g.meters.map((m) => meter(m, !l.readable)).join('')}</div>
    <div class="row">${btn('Lock white', 'lockWhite', { main: g.done })}${g.done ? '' : autoButton()}</div>
    <footer><button class="link" data-act="cancel">Stop matching</button></footer>`);
}

pages.greys = () => {
  if (s.busy) {
    const g = guide(s);
    return dock(`${task(g)}${progress(g.bar)}${coach()}<div>${btn('Cancel', 'cancel')}</div>`, true);
  }
  return dock(`<div class="stack"><h1>Measure the greys</h1>
      <p>Turn the phone sideways and stand it about 50 cm away, facing the screen straight on. All four corner marks should be in the picture, as large as they’ll go.</p>
      <p class="soft">Lean it on something solid and dim the room. Takes about a minute. If the phone gets knocked, the app waits and carries on.</p></div>
    ${coach()}
    <div>${btn('Start measuring', 'startGreys', { main: s.phone.advice?.ok, off: !s.phone.connected })}</div>${back('white', 'Back to white')}`);
};

// ---------- colours ----------
const skip = '<footer><button class="link" data-act="go" data-step="result">Skip colours</button></footer>';

pages.colours = () => {
  const c = s.colours;
  if (s.goal !== 'everyday') {
    return dock(`<div class="stack"><h1>Colours need no check at full range</h1><p>In this mode the ${esc(s.device.word)} shows everything it can, and your colour profile tells photo and video apps exactly what that range is.</p></div><div>${btn('See the result', 'go', { main: true, data: 'data-step="result"' })}</div>${back('greys', 'Back to greys')}`);
  }
  if (!s.device.learns) {
    const why = s.device.range === 'standard'
      ? 'This monitor reports the standard sRGB range, so it has no wider mode for the app to learn true colours from. White and greys are still corrected.'
      : s.device.space
        ? 'This monitor doesn’t report its colour range, so the app has nothing certain to compare with. White and greys are still corrected.'
        : 'This monitor has no sRGB mode, so there’s nothing to set its colours to. White and greys are still corrected.';
    return dock(`<div class="stack"><h1>Colours can’t be checked here</h1><p>${why}</p></div><div>${btn('See the result', 'go', { main: true, data: 'data-step="result"' })}</div>${back('greys', 'Back to greys')}`);
  }
  const g = guide(s), { space } = s.device;
  if (c.phase === 'learning') return dock(`${task(g)}${progress(g.bar)}${c.note ? noteBox(c.note) : coach()}<div>${btn('Cancel', 'cancel')}</div>`, true);
  if (['aiming', 'neutral', 'wide', 'back'].includes(c.phase)) return dock(`${task(g)}${c.phase === 'aiming' ? coach() : noteBox(c.note)}<div>${c.phase === 'wide' ? btn(`It’s already on ${space.wide}`, 'alreadySet') : btn('Cancel', 'cancel')}</div>${skip}`);
  if (c.phase === 'live') return liveColours(c, g);
  return dock(`<div class="stack"><h1>Check the colours</h1>
      <p>Greys are done. This checks red, green, blue, the colours between them and skin against what they should be, then says what to change.</p>
      <p class="soft">You’ll switch ${path(space.path)} to ${space.wide} and back once, in the monitor’s own menu. About two minutes.</p></div>
    ${coach()}
    <div>${btn('Start checking', 'startColours', { main: s.phone.advice?.ok, off: !s.phone.connected })}</div>
    ${skip}`);
};
function liveColours(c, g) {
  return dock(`${task(g)}${noteBox(c.note)}
    <div><p class="soft listhead"><span>Colour</span><span>Error (ΔE)</span></p><ul class="colours">${g.list.map((i) => `<li>${swatch(i.id)}<b>${i.name}</b><span>${i.verdict}</span><span class="num">${i.de.toFixed(1)}</span></li>`).join('')}</ul></div>
    <div class="row">${btn('Finish', 'finishColours', { main: g.done, off: !c.advice })}${c.advice?.kind === 'saturation' ? autoButton() : ''}</div>
    <footer><button class="link" data-act="cancel">Stop checking</button></footer>`);
}

// ---------- keep the page in step with the app ----------
/** Updates only what changed, so focus, sliders and needle movement survive each refresh. */
function patch(from, to) {
  if (from.nodeType !== to.nodeType || from.nodeName !== to.nodeName) return from.replaceWith(to);
  if (from.nodeType === 3) { if (from.data !== to.data) from.data = to.data; return; }
  for (const { name } of [...from.attributes]) if (!to.hasAttribute(name)) from.removeAttribute(name);
  for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  if (from.nodeName === 'INPUT') {
    if (from.type === 'checkbox') from.checked = to.hasAttribute('checked');
    else if (from !== document.activeElement) from.value = to.getAttribute('value');
    return;
  }
  const a = [...from.childNodes], b = [...to.childNodes];
  b.forEach((n, i) => (a[i] ? patch(a[i], n) : from.append(n)));
  a.slice(b.length).forEach((n) => n.remove());
}

function render() {
  if (retired) {
    document.body.className = '';
    panel.innerHTML = '<div class="wide"><section><h1>Moved to your other monitor</h1><p class="soft">You can close this window.</p></section></div>';
    return;
  }
  const docked = ['white', 'greys', 'colours'].includes(s.step);
  document.body.className = docked ? 'dock' : '';
  const next = document.createElement('main');
  next.id = 'panel';
  next.setAttribute('aria-live', 'off');
  next.innerHTML = pages[s.step]();
  const steps = panel.firstElementChild?.dataset.at !== next.firstElementChild?.dataset.at;
  if (steps) { panel.replaceChildren(...next.childNodes); scrollTo(0, 0); } else patch(panel, next);
  showStage();
}

function showStage() {
  const { stage: st, white } = s;
  if (st.kind === 'idle') {
    const rgb = s.step === 'greys' || s.step === 'colours' ? [0.5, 0.5, 0.5] : white.phase === 'locked' ? white.code : [1, 1, 1];
    stage.show({ kind: 'full', fill: { type: 'solid', rgb } });
    shownSeq = st.seq;
  } else if (st.seq !== shownSeq) {
    shownSeq = st.seq;
    stage.show(st, () => post('/api/painted', { seq: st.seq }));
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act: type, ...data } = b.dataset;
  if (data.gamma) data.gamma = Number(data.gamma);
  act(type, data);
});
document.addEventListener('change', (e) => {
  const { check: id, known } = e.target.dataset;
  if (id) act('confirm', { id, on: e.target.checked });
  if (known) act('known', { [known]: Number(e.target.value) });
});
document.addEventListener('input', (e) => {
  if (!e.target.dataset.nudge) return;
  const v = (k) => Number(document.querySelector(`[data-nudge=${k}]`).value);
  act('nudge', { warm: v('warm'), tint: v('tint') });
});

const events = new EventSource('/events');
events.onmessage = (e) => { if (!retired) { s = JSON.parse(e.data); render(); } };
events.addEventListener('moved', () => { retired = true; events.close(); render(); window.close(); });
events.onerror = () => { if (!retired && !document.getElementById('gone')) document.body.insertAdjacentHTML('beforeend', '<p id="gone" class="note" style="position:fixed;left:24px;bottom:24px;margin:0">Monitor Tune has stopped. Start it again to continue.</p>'); };
events.onopen = () => document.getElementById('gone')?.remove();
keepAwake();
