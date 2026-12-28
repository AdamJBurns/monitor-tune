// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Two listeners:
//   http://localhost:4600          the PC screen. Only reachable from this computer.
//   https://<this PC>:4643/<token> the phone and any other reference screen on your network.
// Phones only allow the camera on HTTPS, hence the self-made certificate.

import { createServer as createHttp } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { createSocket } from 'node:dgram';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from 'selfsigned';
import { renderSVG } from 'uqr';
import { Session } from './lib/session.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const DATA = join(ROOT, '.data');
const PUBLIC = join(ROOT, 'public');
const LOCAL_PORT = Number(process.env.PORT ?? 4600);
const LAN_PORT = Number(process.env.LAN_PORT ?? 4643);
const openWindows = !process.argv.includes('--no-window');
const token = randomBytes(9).toString('base64url');
let framedBy = "'none'"; // only the demo page may embed these screens

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const LAN_FILES = new Set(['phone.html', 'phone.js', 'phone.css', 'ref.html', 'ref.js', 'stage.js', 'sampling.js', 'tracker.js', 'coach.js', 'guide.js', 'focus.js']);
const LOCAL_FILES = new Set(['desk.html', 'desk.js', 'desk.css', 'ref.html', 'ref.js', 'stage.js', 'guide.js']);

/** The address other devices should use: whichever one this PC would reach the internet from. */
async function lanAddress() {
  const ip = await new Promise((resolve) => {
    const s = createSocket('udp4');
    s.once('error', () => { s.close(); resolve(null); });
    s.connect(53, '192.0.2.1', () => { const { address } = s.address(); s.close(); resolve(address); }); // connecting a UDP socket sends nothing
  });
  if (ip && !ip.startsWith('127.') && !ip.startsWith('169.254.')) return ip;
  return Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal && /^(192\.168|10)\./.test(a.address))?.address ?? '127.0.0.1';
}

async function certificate(ip) {
  const file = join(DATA, 'certificate.json');
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (saved.ip === ip && saved.expires > Date.now()) return saved;
  }
  const days = 365;
  const made = await generate([{ name: 'commonName', value: 'Monitor Tune' }], {
    keySize: 2048, algorithm: 'sha256', notAfterDate: new Date(Date.now() + days * 864e5),
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames: [{ type: 7, ip }, { type: 2, value: 'localhost' }] },
    ],
  });
  const saved = { ip, key: made.private, cert: made.cert, expires: Date.now() + (days - 7) * 864e5 };
  mkdirSync(DATA, { recursive: true });
  writeFileSync(file, JSON.stringify(saved), { mode: 0o600 });
  return saved;
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': `frame-ancestors ${framedBy}` });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function sendFile(res, name) {
  send(res, 200, readFileSync(join(PUBLIC, name)), TYPES[extname(name)]);
}
function readJson(req, limit = 200_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (d) => { size += d.length; if (size > limit) { reject(new Error('Too large')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString() || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

export async function start({ displays, settleMs, pace, dataDir = DATA, profileDir = join(ROOT, 'profiles'), localPort = LOCAL_PORT, lanPort = LAN_PORT, windows = openWindows, embedIn } = {}) {
  if (embedIn) framedBy = embedIn;
  const session = new Session({ displays, dataDir, profileDir, settleMs, pace, openWindows: windows });
  const ip = await lanAddress();
  const cert = await certificate(ip);
  const lanBase = `https://${ip}:${lanPort}/${token}`;
  session.state.links = {
    desk: `http://localhost:${localPort}/`,
    twin: `http://localhost:${localPort}/ref`,
    phone: `${lanBase}/phone`,
    ref: `${lanBase}/ref`,
  };
  session.state.qr = { phone: renderSVG(session.state.links.phone, { border: 2 }), ref: renderSVG(session.state.links.ref, { border: 2 }) };
  await session.init();

  // ---- live updates to the PC screen ----
  const clients = new Set();
  let queued = false;
  session.on('change', () => {
    if (queued) return;
    queued = true;
    setImmediate(() => {
      queued = false;
      const data = `data: ${JSON.stringify(session.view())}\n\n`;
      for (const c of clients) c.write(data);
    });
  });
  session.on('moved', () => { for (const c of clients) c.write('event: moved\ndata: {}\n\n'); });

  const refReply = async (req) => {
    session.ack('ref', (await readJson(req)).seq);
    const { stage, white } = session.state;
    return { seq: stage.seq, fill: stage.ref ?? { type: 'solid', rgb: [1, 1, 1] }, busy: ['finding', 'learning', 'live', 'trimming', 'locked'].includes(white.phase) };
  };

  const actions = {
    go: (a) => session.go(a.step),
    refresh: () => session.refresh(),
    display: (a) => session.selectDisplay(a.id),
    goal: (a) => session.setGoal(a.goal),
    gamma: (a) => session.setGamma(a.gamma),
    confirm: (a) => session.confirm(String(a.id), !!a.on),
    fix: (a) => session.fix(a.id),
    reference: (a) => session.setRefKind(a.kind),
    startWhite: () => void session.startWhite(),
    auto: (a) => session.setAuto(a.on === true || a.on === 'true'),
    begin: () => session.begin(),
    known: (a) => session.setKnown(a),
    lockWhite: () => void session.lockWhite(),
    nudge: (a) => session.nudge(a),
    finishWhite: () => session.finishWhite(),
    skipWhite: () => session.skipWhite(),
    startGreys: () => void session.startGreys(),
    measureAnyway: () => session.measureAnyway(),
    startColours: () => void session.startColours(),
    alreadySet: () => session.alreadySet(),
    finishColours: () => session.finishColours(),
    gammaAdvice: () => void session.useGammaAdvice(),
    cancel: () => session.cancel(),
    compare: (a) => session.compare(a.which),
    keep: () => session.keep(),
    putBack: () => session.putBack(),
  };

  const hosts = new Set([`localhost:${localPort}`, `127.0.0.1:${localPort}`]);
  const local = createHttp(async (req, res) => {
    try {
      // Refuse other websites and rebinding tricks: these buttons change display settings.
      if (!hosts.has(req.headers.host) || (req.headers.origin && !hosts.has(new URL(req.headers.origin).host))) return send(res, 403, { error: 'Not allowed' });
      const { pathname } = new URL(req.url, 'http://localhost');
      if (req.method === 'GET') {
        if (pathname === '/') return sendFile(res, 'desk.html');
        if (pathname === '/ref') return sendFile(res, 'ref.html');
        if (pathname === '/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
          res.write(`data: ${JSON.stringify(session.view())}\n\n`);
          clients.add(res);
          req.on('close', () => {
            clients.delete(res);
            setTimeout(() => { if (!clients.size) session.deskGone().catch(console.error); }, 5000).unref();
          });
          return;
        }
        const name = pathname.slice(1);
        if (LOCAL_FILES.has(name)) return sendFile(res, name);
        return send(res, 404, { error: 'Not found' });
      }
      if (req.method === 'POST' && req.headers['content-type']?.startsWith('application/json')) {
        if (pathname === '/api/ref') return send(res, 200, await refReply(req));
        const body = await readJson(req);
        if (pathname === '/api/painted') { session.ack('desk', body.seq); return send(res, 200, {}); }
        if (pathname === '/api/action' && Object.hasOwn(actions, body.type)) {
          await actions[body.type](body);
          return send(res, 200, {});
        }
      }
      send(res, 404, { error: 'Not found' });
    } catch (e) {
      session.set({ error: { text: e.message, during: 'action' } });
      if (!res.headersSent) send(res, 500, { error: e.message });
    }
  });

  const lan = createHttps({ key: cert.key, cert: cert.cert }, async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'https://x');
      if (!pathname.startsWith(`/${token}/`)) return send(res, 404, 'Scan the code on your PC again. This link is from an earlier run.', 'text/plain; charset=utf-8');
      const name = pathname.slice(token.length + 2);
      if (req.method === 'GET') {
        if (name === 'phone' || name === 'ref') return sendFile(res, `${name}.html`);
        if (LAN_FILES.has(name)) return sendFile(res, name);
      }
      if (req.method === 'POST') {
        if (name === 'api/phone') return send(res, 200, session.phone.receive(await readJson(req)));
        if (name === 'api/ref') return send(res, 200, await refReply(req));
      }
      send(res, 404, { error: 'Not found' });
    } catch {
      if (!res.headersSent) send(res, 400, { error: 'Bad request' });
    }
  });

  const listen = (server, port, host) => new Promise((resolve, reject) => {
    server.once('error', (e) => reject(e.code === 'EADDRINUSE' ? new Error(`Port ${port} is in use. Is Monitor Tune already running?`) : e));
    server.listen(port, host, resolve);
  });
  await listen(local, localPort, '127.0.0.1');
  await listen(lan, lanPort, '0.0.0.0');
  const stop = async () => {
    await session.shutdown();
    for (const c of clients) c.end();
    local.close();
    lan.close();
    local.closeAllConnections();
    lan.closeAllConnections();
  };
  return { session, stop };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { WindowsDisplays } = await import('./lib/windows.js');
  const { MacDisplays } = await import('./lib/mac.js');
  if (!['win32', 'darwin'].includes(process.platform)) { console.error('Monitor Tune runs on Windows and macOS.'); process.exit(1); }
  const displays = process.platform === 'win32' ? new WindowsDisplays(DATA) : new MacDisplays(DATA);
  try {
    const { session, stop } = await start({ displays });
    console.log(`\n  Monitor Tune is running\n\n  This PC   ${session.state.links.desk}\n  Phone     ${session.state.links.phone}\n\n  Press Ctrl+C to stop. Your screen is put back if you stop part-way.\n`);
    let stopping = false;
    const quit = async () => { if (stopping) return; stopping = true; await stop(); process.exit(0); };
    process.on('SIGINT', quit);
    process.on('SIGTERM', quit);
    process.on('SIGHUP', quit);
    if (openWindows) displays.openWindow(session.state.links.desk, session.target);
  } catch (e) {
    console.error(`\n  ${e.message}\n`);
    process.exit(1);
  }
}
