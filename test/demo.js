// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Try the whole app with pretend monitors and a pretend camera: npm run demo
// Add a name for a different monitor: npm run demo -- lcd (or lg, office, locked, none)
// Shows the PC screen and the phone page side by side. Nothing on your real displays changes.
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from '../server.js';
import { fillLight, markLevel } from '../public/stage.js';
import { SimDisplays, Scene } from './sim-app.js';
import { OTHERS } from './others.js';

const PORT = 4740;
const dir = mkdtempSync(join(tmpdir(), 'monitor-tune-demo-'));
const other = OTHERS[process.argv[2]];
const displays = new SimDisplays(other && structuredClone(other));
const A = displays.mons.A;
A.fault = { green: 0.1 };
const { session } = await start({ displays, settleMs: 220, dataDir: join(dir, 'data'), profileDir: join(dir, 'profiles'), localPort: 4730, lanPort: 4731, windows: false, embedIn: `http://localhost:${PORT}` });
if (other) await session.selectDisplay('A', false);
const scene = new Scene(displays, session);
const pub = (n) => readFileSync(new URL(`../public/${n}`, import.meta.url));

/** What the pretend camera sees: one or two screens, each with its patch and corner marks. */
function picture() {
  const { look, rois } = session.phone;
  const stage = scene.seen, [a, b] = scene.colours();
  const rgb = (lin) => lin.map((v) => scene.byte(v));
  const mean = stage.kind === 'split' ? (fillLight(stage.left) + fillLight(stage.right)) / 2 : 0.5;
  const marks = (lins, m) => rgb([0, 1, 2].map((i) => (lins.reduce((s, l) => s + l[i], 0) / lins.length) * Math.min(2, markLevel(m) ** 2.2 / Math.max(m, 0.01))));
  if (look === 'side' || rois) return { screens: [{ halves: [rgb(a.lin), rgb(a.lin)], mark: marks([a.lin], 0.5) }, { ref: true, halves: [rgb(b.lin), rgb(b.lin)], mark: marks([b.lin], 0.5) }] };
  const right = stage.kind === 'split' ? b : a;
  return { screens: [{ halves: [rgb(a.lin), rgb(right.lin)], mark: marks([a.lin, right.lin], mean) }] };
}

// The pretend phone can be moved, tilted and knocked from the buttons under it.
const fakeCamera = `<script type="module">
import { drawMarks, layout } from './stage.js';
let pose = { zoom: 1, x: 0, turn: 0, blur: 0 };
addEventListener('message', (e) => { if (e.data?.pose) pose = { zoom: 1, x: 0, turn: 0, blur: 0, ...e.data.pose }; });
navigator.mediaDevices.getUserMedia = async () => {
  const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d');
  const W = 3180, H = 2160;
  pose.blur = 0; // opening the camera again refocuses it
  const draw = async () => {
    const { screens } = await (await fetch('/scene')).json();
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#0c0c0c'; x.fillRect(0, 0, 1280, 720);
    x.filter = pose.blur ? 'blur(' + pose.blur + 'px)' : 'none';
    screens.forEach((s, i) => {
      const k = (screens.length > 1 ? 0.185 : 0.29) * pose.zoom, wobble = Math.sin(performance.now() / 700) * 0.8;
      const cx = screens.length > 1 ? 325 + i * 630 : 640;
      x.setTransform(1, 0, 0, 1, cx + pose.x + wobble, 362 + wobble / 2); x.rotate((pose.turn + 1.4) * Math.PI / 180); x.scale(k, k); x.translate(-W / 2, -H / 2);
      const { band } = layout(W, H, !!s.ref);
      x.fillStyle = '#050505'; x.fillRect(0, 0, W, H);
      s.halves.forEach((rgb, h) => { x.fillStyle = 'rgb(' + rgb + ')'; x.fillRect(h * W / 2, band, W / 2, H - 2 * band); });
      drawMarks(x, W, H, { ref: !!s.ref, level: 1, paint: (v) => (v ? 'rgb(' + s.mark + ')' : '#050505') });
    });
    setTimeout(draw, 30);
  };
  await draw();
  return c.captureStream(30);
};
</script>`;

const page = `<!doctype html><title>Monitor Tune demo</title><style>
body{margin:0;display:grid;grid-template-columns:1fr 390px;height:100vh;background:#000;gap:2px;font:14px system-ui;color:#ddd}
iframe{border:0;width:100%;height:100%}aside{display:grid;grid-template-rows:1fr auto 120px;gap:2px;min-height:0}
nav{display:flex;flex-wrap:wrap;gap:6px;padding:8px;background:#222}button{font:inherit;padding:5px 9px}</style>
<iframe src="http://localhost:4730/" title="PC screen" allow="screen-wake-lock"></iframe>
<aside><iframe id="phone" src="/phone" title="Phone" allow="camera; screen-wake-lock"></iframe>
<nav>Phone:<button data-pose='{}'>Good</button><button data-pose='{"zoom":0.45}'>Too far</button><button data-pose='{"zoom":1.3}'>Too close</button><button data-pose='{"x":230}'>Aimed too far left</button><button data-pose='{"turn":12,"zoom":0.85}'>Tilted</button><button data-pose='{"blur":5}'>Blurry</button>
Monitor:<button data-set="space=wide">Full range</button><button data-set="space=srgb">sRGB</button><button data-set="green=0">Fix green</button></nav>
<iframe src="http://localhost:4730/ref" title="Reference screen" allow="screen-wake-lock"></iframe></aside>
<script>addEventListener('click',(e)=>{const{pose,set}=e.target.dataset;if(pose)phone.contentWindow.postMessage({pose:JSON.parse(pose)},'*');if(set)fetch('/set?'+set)})</script>`;

createServer(async (req, res) => {
  const reply = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  if (req.url === '/') return reply('text/html; charset=utf-8', page);
  if (req.url === '/phone') return reply('text/html; charset=utf-8', pub('phone.html').toString().replace('<script', () => `${fakeCamera}<script`));
  if (/^\/(phone|stage|sampling|tracker|coach|guide|focus)\.(js|css)$/.test(req.url)) return reply(req.url.endsWith('css') ? 'text/css' : 'text/javascript', pub(req.url.slice(1)));
  if (req.url === '/scene') return reply('application/json', JSON.stringify(picture()));
  if (req.url.startsWith('/set?')) {
    const q = new URLSearchParams(req.url.slice(5));
    if (q.has('space')) A.space = q.get('space') === 'wide' ? 'wide' : 'srgb';
    if (q.has('green')) A.axis = { green: -0.1 }; // turned down with the joystick
    return reply('text/plain', 'ok');
  }
  if (req.url === '/api/phone') {
    let t = '';
    for await (const d of req) t += d;
    return reply('application/json', JSON.stringify(session.phone.receive(JSON.parse(t))));
  }
  res.writeHead(404).end();
}).listen(PORT, '127.0.0.1', () => console.log(`Demo: http://localhost:${PORT}`));
