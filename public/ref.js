// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
import { Stage, keepAwake } from './stage.js';

const stage = new Stage(document.getElementById('stage'), { ref: true });
const tips = document.getElementById('tips');
const local = location.hostname === 'localhost';
const api = local ? '/api/ref' : 'api/ref';
let seq = -1;
let painted = 0;
let dismissed = false;

if (local) {
  document.getElementById('list').innerHTML = '<li>This monitor keeps its current look</li><li>The other one will be matched to it</li>';
  document.getElementById('go').textContent = 'OK';
}
document.getElementById('go').addEventListener('click', () => {
  dismissed = true;
  tips.hidden = true;
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  keepAwake();
});

stage.show({ kind: 'full', fill: { type: 'solid', rgb: [1, 1, 1] } });
for (;;) {
  try {
    const r = await (await fetch(api, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seq: painted }) })).json();
    tips.hidden = dismissed || r.busy;
    if (r.seq !== seq) {
      seq = r.seq;
      await new Promise((done) => stage.show({ kind: 'full', fill: r.fill }, done));
      painted = seq;
      continue;
    }
  } catch { /* the app restarted or the network blinked: keep trying */ }
  await new Promise((r) => setTimeout(r, 120));
}
