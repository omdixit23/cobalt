// Opens a Cobalt program in its own app window.
// The program runs on the main thread; a small local web server runs on a helper thread so the
// window keeps working even while the program is busy or waiting for input().
import { Worker } from 'node:worker_threads';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clientHtml } from './client.js';

const INPUT_BYTES = 64 * 1024;
const PUSH_EVERY_MS = 33;

// ---------------- main thread side ----------------
export function openWindow(session, { logoSvg = '' } = {}) {
  const token = crypto.randomBytes(16).toString('hex');
  const state = new Int32Array(new SharedArrayBuffer(12)); // [0]: 0 waiting, 1 answered, 2 window closed; [1]: answer length; [2]: id of the open question
  const answer = new Uint8Array(new SharedArrayBuffer(INPUT_BYTES));
  // The server code is passed as text so this also works inside the single-file cobalt.exe.
  const html = clientHtml();
  // Only the page's own script may run (no inline handlers from html() content): allow it by its hash.
  const scriptHash = crypto.createHash('sha256').update(html.match(/<script>([\s\S]*)<\/script>/)[1]).digest('base64');
  const worker = new Worker(`(${runServer.toString()})()`, { eval: true, workerData: { token, state, answer, logoSvg, html, scriptHash, inputBytes: INPUT_BYTES, baseDir: realFolder(session.baseDir) } });
  let url = null;
  let launched = false;
  let lastPush = 0;
  let pushTimer = null;

  const push = () => {
    clearTimeout(pushTimer);
    pushTimer = null;
    lastPush = Date.now();
    const { cmds = [], ...tree } = session.render();
    worker.postMessage({ type: 'tree', tree: JSON.stringify(tree), cmds, files: [...session.files] });
  };
  // Pushes right away while a busy program prints, but at most ~30 times a second.
  const pushSoon = () => {
    if (Date.now() - lastPush >= PUSH_EVERY_MS) push();
    else if (!pushTimer) pushTimer = setTimeout(push, PUSH_EVERY_MS);
  };
  session.onUpdate = () => pushSoon();

  const ready = new Promise((resolve, reject) => {
    worker.on('error', (error) => {
      if (!url) return reject(error);
      process.stderr.write(`Error: the window stopped working (${error.message})\n`);
      process.exit(1);
    });
    worker.on('message', (message) => {
      if (message.type === 'listening') {
        url = message.url;
        resolve();
      } else if (message.type === 'event') {
        session.handleEvent(message.event);
      } else if (message.type === 'closed') {
        session.stopTimers();
        process.exit();
      }
    });
  });

  return {
    ready,
    get url() { return url; },
    push,
    pushSoon,
    // Opens the window once, sized for the app (or a console size for plain programs).
    launch() {
      if (launched || !url) return;
      launched = true;
      const look = session.app?.look ?? { width: 760, height: 520 };
      if (!launchBrowser(url, look.width, look.height)) {
        process.stderr.write(`Open this address to see your program: ${url}\n`);
      }
    },
    // Blocks until the person types a line in the window (used by input()).
    readLine(prompt) {
      this.launch();
      // A new id per question, so a late or doubled Enter can't answer the next input().
      Atomics.store(state, 2, Atomics.load(state, 2) + 1);
      Atomics.store(state, 0, 0);
      session.prompt = prompt;
      session.promptId = Atomics.load(state, 2);
      push();
      while (Atomics.load(state, 0) === 0) Atomics.wait(state, 0, 0, 1000);
      session.prompt = null;
      if (Atomics.load(state, 0) === 2) process.exit();
      const text = new TextDecoder().decode(answer.slice(0, Atomics.load(state, 1)));
      session.addOutput(`${prompt}${text}\n`);
      return text;
    },
  };
}

function realFolder(folder) {
  try { return fs.realpathSync(folder); } catch { return path.resolve(folder); }
}

// Finds a Chromium-based browser (Edge, Chrome, Brave...) that can open a page as a plain app window.
function findBrowser() {
  if (process.env.COBALT_BROWSER) return fs.existsSync(process.env.COBALT_BROWSER) ? process.env.COBALT_BROWSER : null;
  const local = process.env.LOCALAPPDATA ?? '';
  const programs = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], local].filter(Boolean);
  const candidates = process.platform === 'win32'
    ? programs.flatMap((base) => [
      path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(base, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(base, 'Vivaldi', 'Application', 'vivaldi.exe'),
      path.join(base, 'Chromium', 'Application', 'chrome.exe'),
    ])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/usr/bin/brave-browser'];
  return candidates.find((file) => fs.existsSync(file)) ?? null;
}

// Brave shows an analytics banner on a new profile; mark it seen (and analytics off) in Cobalt's own profile only.
function quietBrave(profile) {
  const file = path.join(profile, 'Local State');
  try {
    const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    const p3a = ((state.brave ??= {}).p3a ??= {});
    if (p3a.notice_acknowledged && p3a.enabled === false) return;
    Object.assign(p3a, { enabled: false, notice_acknowledged: true });
    (state.brave.stats ??= {}).reporting_enabled = false;
    fs.mkdirSync(profile, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state));
  } catch { /* banner is harmless; never block the window over it */ }
}

function launchBrowser(url, width, height) {
  const browser = findBrowser();
  // No Chrome, Edge or Brave on a Mac: open the app in the default browser (Safari) as a normal tab.
  if (!browser && process.platform === 'darwin' && !process.env.COBALT_BROWSER) {
    try {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.on('error', () => process.stderr.write(`Couldn't open the window. Open this address instead: ${url}
`));
      child.unref();
      return true;
    } catch { return false; }
  }
  if (!browser) return false;
  const profile = path.join(os.homedir(), '.cobalt', 'window');
  if (/brave/i.test(browser)) quietBrave(profile);
  const args = [
    `--app=${url}`, `--user-data-dir=${profile}`, `--window-size=${Math.round(width)},${Math.round(height)}`,
    '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', '--disable-sync',
  ];
  try {
    const child = spawn(browser, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => process.stderr.write(`Couldn't open the window. Open this address instead: ${url}\n`));
    child.unref();
    return true;
  } catch {
    return false;
  }
}

// ---------------- helper thread: the local web server ----------------
// Runs on its own thread from source text, so it only uses require() and nothing from this file.
function runServer() {
  const { parentPort, workerData } = require('node:worker_threads');
  const fs = require('node:fs');
  const http = require('node:http');
  const path = require('node:path');
  const { token, state, answer, logoSvg, html, scriptHash, inputBytes, baseDir } = workerData;
  const MAX_COMMANDS = 100; // recent window commands kept for reconnects...
  const COMMAND_KEEP_MS = 10000; // ...for 10 s, longer than a reload takes, so big ones aren't re-sent forever
  // If this thread crashes, wake a program waiting in input() instead of leaving it hanging.
  process.on('uncaughtException', (error) => {
    Atomics.store(state, 0, 2);
    Atomics.notify(state, 0);
    throw error;
  });
  const CLOSE_GRACE_MS = 3000; // a reload reconnects within this time; longer means the window was closed
  const MAX_BODY = 12 * 1024 * 1024; // room for a picked file (8 MB) sent as text
  let tree = null;
  let commands = [];
  let files = new Map();
  const clients = new Set();
  let everConnected = false;
  let closeTimer = null;
  let port = 0;

  const MEDIA_TYPES = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
    '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.avif': 'image/avif', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
    '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  };
  const SECURITY_HEADERS = {
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-security-policy': `default-src 'none'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline' https:; font-src https: data:; img-src 'self' data: blob: https: http:; media-src 'self' data: blob: https:; frame-src https:; connect-src 'self'; base-uri 'none'; form-action 'none'`,
  };

  const reply = (res, status, type, body) => {
    res.writeHead(status, { 'content-type': type, ...SECURITY_HEADERS });
    res.end(body);
  };

  const readBody = (req) => new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('too big'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (error) { reject(error); }
    });
    req.on('error', reject);
  });

  const server = http.createServer(async (req, res) => {
    // Only answer this program's window: right host, secret path, same-page posts.
    const host = req.headers.host;
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return reply(res, 403, 'text/plain', 'forbidden');
    const prefix = `/${token}/`;
    if (!req.url.startsWith(prefix)) return reply(res, 404, 'text/plain', 'not found');
    const route = req.url.slice(prefix.length).split('?')[0];

    if (req.method === 'GET') {
      if (route === '') return reply(res, 200, 'text/html; charset=utf-8', html);
      if (route === 'logo.svg') return reply(res, 200, 'image/svg+xml', logoSvg);
      if (route === 'events') return openStream(req, res);
      const file = /^file\/(\d+)$/.exec(route);
      if (file && files.has(file[1])) {
        const filePath = files.get(file[1]);
        const type = MEDIA_TYPES[path.extname(filePath).toLowerCase()];
        if (!type) return reply(res, 415, 'text/plain', 'only pictures, sounds and videos can be shown');
        // Follow shortcuts (symlinks) first, so a link inside the folder can't point outside it.
        return fs.realpath(filePath, (linkError, realPath) => {
          if (linkError) return reply(res, 404, 'text/plain', 'file not found');
          const inside = path.relative(baseDir, realPath);
          if (inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) return reply(res, 403, 'text/plain', 'outside the program folder');
          fs.stat(realPath, (error, info) => {
          if (error || !info.isFile()) return reply(res, 404, 'text/plain', 'file not found');
          // Byte ranges let videos and sounds seek.
          const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
          let [start, end, status] = [0, info.size - 1, 200];
          if (range && (range[1] || range[2])) {
            start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
            if (range[1] && range[2]) end = Math.min(Number(range[2]), end);
            if (start > end) {
              res.writeHead(416, { 'content-range': `bytes */${info.size}`, ...SECURITY_HEADERS });
              return res.end();
            }
            status = 206;
          }
          const partial = status === 206 ? { 'content-range': `bytes ${start}-${end}/${info.size}` } : {};
          res.writeHead(status, { 'content-type': type, 'content-length': Math.max(0, end - start + 1), 'accept-ranges': 'bytes', ...partial, ...SECURITY_HEADERS });
          if (!info.size) return res.end();
          // pipeline closes the file if the window goes away, and a read error can't crash the server
          require('node:stream').pipeline(fs.createReadStream(realPath, { start, end }), res, () => {});
          });
        });
      }
      return reply(res, 404, 'text/plain', 'not found');
    }

    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && origin !== `http://${host}`) return reply(res, 403, 'text/plain', 'forbidden');
      let body;
      try { body = await readBody(req); } catch { return reply(res, 400, 'text/plain', 'bad request'); }
      if (route === 'event' && body && typeof body.type === 'string') {
        parentPort.postMessage({ type: 'event', event: body });
        return reply(res, 204, 'text/plain', '');
      }
      if (route === 'input' && body && typeof body.text === 'string') {
        // Only an answer to the question that is open right now counts.
        if (body.id !== Atomics.load(state, 2) || Atomics.load(state, 0) !== 0) return reply(res, 409, 'text/plain', 'not waiting for this answer');
        const bytes = new TextEncoder().encode(body.text).slice(0, inputBytes);
        answer.set(bytes);
        Atomics.store(state, 1, bytes.length);
        Atomics.store(state, 0, 1);
        Atomics.notify(state, 0);
        return reply(res, 204, 'text/plain', '');
      }
      return reply(res, 400, 'text/plain', 'bad request');
    }
    return reply(res, 405, 'text/plain', 'method not allowed');
  });

  function openStream(req, res) {
    res.writeHead(200, { 'content-type': 'text/event-stream', connection: 'keep-alive', ...SECURITY_HEADERS });
    res.write('retry: 500\n\n');
    if (tree) res.write(`data: ${payload()}\n\n`);
    clients.add(res);
    everConnected = true;
    clearTimeout(closeTimer);
    req.on('close', () => {
      clients.delete(res);
      if (clients.size === 0) closeTimer = setTimeout(windowClosed, CLOSE_GRACE_MS);
    });
  }

  function windowClosed() {
    if (!everConnected || clients.size > 0) return;
    Atomics.store(state, 0, 2); // wakes a program waiting in input()
    Atomics.notify(state, 0);
    parentPort.postMessage({ type: 'closed' });
    // If the program is stuck in an endless loop it can't hear us, so end it directly.
    setTimeout(() => process.kill(process.pid), 1500).unref();
  }

  parentPort.on('message', (message) => {
    if (message.type !== 'tree') return;
    tree = message.tree;
    files = new Map(message.files);
    const now = Date.now();
    commands = [...commands, ...message.cmds.map((cmd) => ({ ...cmd, at: now }))].filter((cmd) => now - cmd.at < COMMAND_KEEP_MS).slice(-MAX_COMMANDS);
    for (const res of clients) res.write(`data: ${payload()}\n\n`);
  });

  // The page plus the recent commands; the window skips ones it already ran, so none are lost while it reconnects.
  function payload() {
    return `${tree.slice(0, -1)},"cmds":${JSON.stringify(commands)}}`;
  }

  server.listen(0, '127.0.0.1', () => {
    port = server.address().port;
    parentPort.postMessage({ type: 'listening', url: `http://127.0.0.1:${port}/${token}/` });
  });
}

