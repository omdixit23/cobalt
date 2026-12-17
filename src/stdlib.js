// Cobalt's own modules: `import fs`, `import http`, `from db import open`, `const crypto = require("crypto")`.
// Each module is a map of built-ins. Everything here uses only Node's own parts, no downloads.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';
import { BuiltinError, CobaltFunction, isTruthy, stringify, toPlain, fromPlain } from './values.js';
import { defineBuiltin, programFile, sleep } from './builtins.js';
import { LIBRARIES } from './lib/index.js';

export function createStdlib(interp, table) {
  const modules = new Map();
  // Makes a module, or adds to one that exists (never replacing a name that is already there).
  // Library files: a stray JavaScript TypeError/RangeError becomes a plain Cobalt error, never a stack trace.
  let safe = false;
  const tame = (run) => (...args) => {
    try { return run(...args); } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError || error instanceof URIError) throw new BuiltinError("that input did not work here", "Check the kinds and sizes of the values you passed");
      throw error;
    }
  };
  const module = (name, entries, ...aliases) => {
    const existing = modules.get(name);
    const map = existing ?? new Map();
    for (const [key, spec] of Object.entries(entries)) {
      if (existing?.has(key)) continue;
      if (Array.isArray(spec) && typeof spec[1] === 'function') {
        const holder = {};
        defineBuiltin(holder, key, spec[0], `${name}.${key}(...)`, safe ? tame(spec[1]) : spec[1], spec[2] ?? false);
        map.set(key, holder[key]);
      } else {
        map.set(key, spec);
      }
    }
    for (const id of [name, ...aliases]) modules.set(id, map);
    return map;
  };
  const file = (name) => programFile(interp.baseDir, name, interp.importDir ?? interp.baseDir);
  const call = (fn, args, node) => interp.invoke(fn, fn instanceof CobaltFunction ? args.slice(0, fn.params.length) : args, node);
  const plainMap = (object) => fromPlain(object ?? {});
  const fsError = (error, what) => new BuiltinError(`couldn't ${what} (${error.code === 'ENOENT' ? 'not found' : error.code ?? error.message})`);
  const guard = (what, run) => {
    try {
      return run();
    } catch (error) {
      if (error instanceof BuiltinError) throw error;
      throw fsError(error, what);
    }
  };

  // ----- files and folders (inside the program's folder) -----
  const readText = ([name]) => guard(`read "${name}"`, () => fs.readFileSync(file(name), 'utf8'));
  const writeText = ([name, content]) => guard(`write "${name}"`, () => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true });
    fs.writeFileSync(file(name), stringify(content));
    return null;
  });
  module('fs', {
    read: [['text', 'any?'], readText], readFileSync: [['text', 'any?'], readText], readFile: [['text', 'any?'], readText], read_text: [['text'], readText],
    write: [['text', 'any', 'any?'], writeText], writeFileSync: [['text', 'any', 'any?'], writeText], writeFile: [['text', 'any', 'any?'], writeText], write_text: [['text', 'any'], writeText],
    append: [['text', 'any'], ([name, content]) => guard(`add to "${name}"`, () => { fs.appendFileSync(file(name), stringify(content)); return null; })],
    exists: [['text'], ([name]) => fs.existsSync(file(name))],
    existsSync: [['text'], ([name]) => fs.existsSync(file(name))],
    list: [['text?'], ([name = '.']) => guard(`list "${name}"`, () => fs.readdirSync(file(name)))],
    readdirSync: [['text'], ([name]) => guard(`list "${name}"`, () => fs.readdirSync(file(name)))],
    mkdir: [['text', 'any?'], ([name]) => guard(`make "${name}"`, () => { fs.mkdirSync(file(name), { recursive: true }); return null; })],
    mkdirSync: [['text', 'any?'], ([name]) => guard(`make "${name}"`, () => { fs.mkdirSync(file(name), { recursive: true }); return null; })],
    remove: [['text'], ([name]) => guard(`remove "${name}"`, () => { fs.rmSync(file(name), { recursive: true, force: true }); return null; })],
    unlinkSync: [['text'], ([name]) => guard(`remove "${name}"`, () => { fs.rmSync(file(name), { force: true }); return null; })],
    copy: [['text', 'text'], ([from, to]) => guard(`copy "${from}"`, () => { fs.cpSync(file(from), file(to), { recursive: true }); return null; })],
    rename: [['text', 'text'], ([from, to]) => guard(`rename "${from}"`, () => { fs.renameSync(file(from), file(to)); return null; })],
    is_folder: [['text'], ([name]) => fs.existsSync(file(name)) && fs.statSync(file(name)).isDirectory()],
    size: [['text'], ([name]) => guard(`read "${name}"`, () => fs.statSync(file(name)).size)],
    read_json: [['text'], ([name]) => fromPlain(JSON.parse(readText([name])))],
    write_json: [['text', 'any'], ([name, value]) => writeText([name, JSON.stringify(toPlain(value), null, 2)])],
    lines: [['text'], ([name]) => readText([name]).split(/\r?\n/)],
  }, 'pathlib', 'shutil', 'fs/promises', 'io');

  module('path', {
    join: [['...'], (parts) => path.join(...parts.map((p) => stringify(p)))],
    basename: [['text', 'text?'], ([p, ext]) => path.basename(p, ext)],
    dirname: [['text'], ([p]) => path.dirname(p)],
    extname: [['text'], ([p]) => path.extname(p)],
    splitext: [['text'], ([p]) => [p.slice(0, p.length - path.extname(p).length), path.extname(p)]],
    exists: [['text'], ([p]) => fs.existsSync(file(p))],
    sep: path.sep,
  }, 'os.path');

  // ----- the computer: environment, arguments, commands -----
  module('os', {
    argv: process.argv.slice(3),
    args: process.argv.slice(3),
    env: [['text?', 'any?'], ([name, fallback = null]) => (name === undefined ? plainMap(process.env) : process.env[name] ?? fallback)],
    getenv: [['text', 'any?'], ([name, fallback = null]) => process.env[name] ?? fallback],
    platform: process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : process.platform,
    cwd: [[], () => interp.baseDir],
    cpus: [[], () => os.cpus().length],
    exit: table.exit,
    run: [['text'], ([command]) => { // run a shell command and get back what it printed
      try {
        return execSync(command, { cwd: interp.baseDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }).replace(/\r?\n$/, '');
      } catch (error) {
        throw new BuiltinError(`the command failed: ${(error.stderr || error.message).toString().trim().split('\n')[0]}`);
      }
    }],
    system: [['text'], ([command]) => {
      try {
        execSync(command, { cwd: interp.baseDir, stdio: 'inherit', timeout: 120000 });
        return 0;
      } catch (error) {
        return error.status ?? 1;
      }
    }],
  }, 'sys', 'process', 'subprocess', 'child_process');

  // ----- time and dates -----
  const toDate = (value) => (value === undefined || value === null ? new Date() : new Date(typeof value === 'number' ? value : String(value)));
  const iso = (d) => (Number.isNaN(d.getTime()) ? (() => { throw new BuiltinError("that isn't a date I can read"); })() : d.toISOString());
  module('time', {
    now: [[], () => Date.now()],
    time: [[], () => Date.now() / 1000],
    sleep: [['number'], ([seconds]) => { sleep(seconds * 1000); return null; }],
    today: [[], () => new Date().toLocaleDateString('en-CA')],
    iso: [['any?'], ([value]) => iso(toDate(value))],
    parse: [['text'], ([text]) => {
      const ms = Date.parse(text);
      if (Number.isNaN(ms)) throw new BuiltinError(`can't read "${text}" as a date`, 'Use a date like "2026-12-08" or "2026-12-08T10:30:00"');
      return ms;
    }],
    format: [['any?', 'text?'], ([value, pattern = 'YYYY-MM-DD HH:mm']) => {
      const d = toDate(value);
      iso(d);
      const pad = (n) => String(n).padStart(2, '0');
      const parts = { YYYY: d.getFullYear(), MM: pad(d.getMonth() + 1), DD: pad(d.getDate()), HH: pad(d.getHours()), mm: pad(d.getMinutes()), ss: pad(d.getSeconds()) };
      return pattern.replace(/YYYY|MM|DD|HH|mm|ss/g, (key) => parts[key]);
    }],
    add_days: [['any', 'number'], ([value, days]) => toDate(value).getTime() + days * 86400000],
    days_between: [['any', 'any'], ([a, b]) => Math.round((toDate(b) - toDate(a)) / 86400000)],
    weekday: [['any?'], ([value]) => toDate(value).toLocaleDateString('en-US', { weekday: 'long' })],
  }, 'datetime', 'date');

  // ----- random -----
  module('random', {
    random: [[], () => Math.random()],
    int: [['number', 'number'], ([a, b]) => a + Math.floor(Math.random() * (b - a + 1))],
    randint: [['number', 'number'], ([a, b]) => a + Math.floor(Math.random() * (b - a + 1))],
    choice: [['list'], ([items]) => (items.length ? items[Math.floor(Math.random() * items.length)] : null)],
    shuffle: table.shuffle,
    sample: [['list', 'number'], ([items, n]) => table.shuffle.run([items], null, new Map()).slice(0, n)],
    uniform: [['number', 'number'], ([a, b]) => a + Math.random() * (b - a)],
  });

  // ----- text formats -----
  module('json', {
    stringify: table.JSON.get('stringify'), dumps: table.JSON.get('stringify'), parse: table.parse_json, loads: table.parse_json,
    read: [['text'], ([name]) => fromPlain(JSON.parse(readText([name])))],
    write: [['text', 'any'], ([name, value]) => writeText([name, JSON.stringify(toPlain(value), null, 2)])],
  });
  module('csv', {
    parse: [['text'], ([text]) => parseCsv(text)],
    stringify: [['list'], ([rows]) => toCsv(rows)],
    read: [['text'], ([name]) => parseCsv(readText([name]))],
    write: [['text', 'list'], ([name, rows]) => writeText([name, toCsv(rows)])],
  });
  const regex = (pattern, flags = '') => {
    try {
      return new RegExp(pattern, flags);
    } catch (error) {
      throw new BuiltinError(`the pattern is not valid: ${error.message}`);
    }
  };
  module('regex', {
    test: [['text', 'text'], ([pattern, text]) => regex(pattern).test(text)],
    match: [['text', 'text'], ([pattern, text]) => {
      const found = text.match(regex(`^(?:${pattern})`));
      return found ? [...found] : null;
    }],
    search: [['text', 'text'], ([pattern, text]) => {
      const found = text.match(regex(pattern));
      return found ? [...found] : null;
    }],
    find_all: [['text', 'text'], ([pattern, text]) => [...text.matchAll(regex(pattern, 'g'))].map((m) => (m.length > 2 ? m.slice(1) : m[1] ?? m[0]))],
    findall: [['text', 'text'], ([pattern, text]) => [...text.matchAll(regex(pattern, 'g'))].map((m) => (m.length > 2 ? m.slice(1) : m[1] ?? m[0]))],
    replace: [['text', 'text', 'text'], ([pattern, to, text]) => text.replace(regex(pattern, 'g'), to.replace(/\\(\d)/g, '$$$1'))],
    sub: [['text', 'text', 'text'], ([pattern, to, text]) => text.replace(regex(pattern, 'g'), to.replace(/\\(\d)/g, '$$$1'))],
    split: [['text', 'text'], ([pattern, text]) => text.split(regex(pattern))],
  }, 're');
  module('template', {
    render: [['text', 'map'], ([text, values]) => text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => stringify(key.split('.').reduce((v, k) => (v instanceof Map ? v.get(k) : null), values) ?? ''))],
  });
  module('validate', {
    email: [['any'], ([x]) => typeof x === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)],
    url: [['any'], ([x]) => typeof x === 'string' && /^https?:\/\/[^\s]+$/.test(x)],
    number: [['any'], ([x]) => typeof x === 'number' || (typeof x === 'string' && x.trim() !== '' && !Number.isNaN(Number(x)))],
    phone: [['any'], ([x]) => typeof x === 'string' && /^\+?[0-9 ()-]{7,}$/.test(x)],
    length: [['any', 'number', 'number?'], ([x, low, high = Infinity]) => stringify(x).length >= low && stringify(x).length <= high],
  });

  // ----- security: hashes, passwords, tokens -----
  const b64url = (buffer) => Buffer.from(buffer).toString('base64url');
  const jwtSign = ([payload, secret, options]) => {
    const body = toPlain(payload);
    const minutes = options instanceof Map ? options.get('minutes') : undefined;
    if (minutes) body.exp = Math.floor(Date.now() / 1000) + minutes * 60;
    const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const data = `${head}.${b64url(JSON.stringify(body))}`;
    return `${data}.${b64url(crypto.createHmac('sha256', secret).update(data).digest())}`;
  };
  const jwtVerify = ([token, secret]) => {
    const [head, body, signature] = String(token).split('.');
    if (!signature) return null;
    const expected = b64url(crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest());
    if (expected.length !== signature.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (payload.exp && payload.exp < Date.now() / 1000) return null;
    return fromPlain(payload);
  };
  module('crypto', {
    sha256: [['any'], ([x]) => crypto.createHash('sha256').update(stringify(x)).digest('hex')],
    sha1: [['any'], ([x]) => crypto.createHash('sha1').update(stringify(x)).digest('hex')],
    md5: [['any'], ([x]) => crypto.createHash('md5').update(stringify(x)).digest('hex')],
    hash: [['text', 'any'], ([algorithm, x]) => crypto.createHash(algorithm).update(stringify(x)).digest('hex')],
    hmac: [['text', 'any'], ([secret, x]) => crypto.createHmac('sha256', secret).update(stringify(x)).digest('hex')],
    uuid: [[], () => crypto.randomUUID()], uuid4: [[], () => crypto.randomUUID()], randomUUID: [[], () => crypto.randomUUID()],
    token: [['number?'], ([bytes = 32]) => crypto.randomBytes(bytes).toString('hex')],
    token_hex: [['number?'], ([bytes = 32]) => crypto.randomBytes(bytes).toString('hex')],
    hash_password: [['text'], ([password]) => {
      const salt = crypto.randomBytes(16);
      return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(password, salt, 32).toString('hex')}`;
    }],
    check_password: [['text', 'text'], ([password, stored]) => {
      const [kind, salt, hash] = stored.split('$');
      if (kind !== 'scrypt' || !salt || !hash) return false;
      const attempt = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 32);
      const real = Buffer.from(hash, 'hex');
      return real.length === attempt.length && crypto.timingSafeEqual(real, attempt);
    }],
    jwt_sign: [['map', 'text', 'map?'], jwtSign],
    jwt_verify: [['text', 'text'], jwtVerify],
    base64: [['any'], ([x]) => Buffer.from(stringify(x)).toString('base64')],
    from_base64: [['text'], ([x]) => Buffer.from(x, 'base64').toString()],
  }, 'hashlib', 'secrets', 'uuid', 'jwt', 'bcrypt');
  module('zip', {
    compress: [['any'], ([x]) => zlib.gzipSync(stringify(x)).toString('base64')],
    decompress: [['text'], ([x]) => zlib.gunzipSync(Buffer.from(x, 'base64')).toString()],
  }, 'zlib', 'gzip');
  module('log', Object.fromEntries(['info', 'warn', 'error', 'debug'].map((level) => [level, [['...'], (args) => {
    process.stderr.write(`${new Date().toISOString()} ${level.toUpperCase()} ${args.map((a) => stringify(a)).join(' ')}\n`);
    return null;
  }]])), 'logging');
  module('math', Object.fromEntries(table.math), 'Math');
  module('typing', Object.fromEntries(table.typing), 'dataclasses', 'abc', 'enum', '__future__', 'collections', 'functools', 'itertools', 'events', 'util');
  module('asyncio', Object.fromEntries(table.asyncio));
  module('cache', {
    memo: [['function'], ([fn]) => { // remembers answers: the same inputs give back the saved result
      const saved = new Map();
      const holder = {};
      defineBuiltin(holder, 'memo', ['...'], 'memo(...)', (args, node) => {
        const key = JSON.stringify(toPlain(args));
        if (!saved.has(key)) saved.set(key, call(fn, args, node));
        return saved.get(key);
      });
      return holder.memo;
    }],
  }, 'functools.lru_cache');

  // ----- the web: requests out, servers in -----
  const request = (method) => ([url, body, options], node, named) => {
    const opts = options instanceof Map ? options : named instanceof Map ? named : new Map();
    const headers = opts.get('headers') instanceof Map ? toPlain(opts.get('headers')) : {};
    let payload = body ?? opts.get('json') ?? opts.get('body') ?? opts.get('data');
    if (payload !== undefined && payload !== null && typeof payload !== 'string') {
      payload = JSON.stringify(toPlain(payload));
      headers['content-type'] ??= 'application/json';
    }
    return requestSync({ url, method, headers, body: payload ?? undefined });
  };
  module('http', {
    get: [['text', 'any?', 'any?'], (args, node, named) => request('GET')([args[0], null, args[1] ?? args[2]], node, named), true],
    post: [['text', 'any?', 'any?'], request('POST'), true],
    put: [['text', 'any?', 'any?'], request('PUT'), true],
    patch: [['text', 'any?', 'any?'], request('PATCH'), true],
    delete: [['text', 'any?', 'any?'], (args, node, named) => request('DELETE')([args[0], null, args[1] ?? args[2]], node, named), true],
    server: [[], () => makeServer(interp)],
    serve: [['number', 'function'], ([port, handler]) => {
      const app = makeServer(interp);
      app.get('all').run(['*', handler], null, new Map());
      return app.get('listen').run([port], null, new Map());
    }],
  }, 'requests', 'urllib', 'fetch', 'axios', 'express');

  // ----- databases: SQLite, built in -----
  module('db', {
    open: [['text?'], ([name = ':memory:']) => openDatabase(name === ':memory:' ? name : file(name))],
    connect: [['text?'], ([name = ':memory:']) => openDatabase(name === ':memory:' ? name : file(name))],
  }, 'sqlite', 'sqlite3', 'database');

  // ----- the big library: each file adds its own modules -----
  const kit = { module, modules, interp, table, define: (name, types, usage, run) => defineBuiltin(table, name, types, usage, tame(run)), call, file, plainMap, guard, BuiltinError, CobaltFunction, isTruthy, stringify, toPlain, fromPlain, fs, path, zlib, crypto };
  safe = true;
  for (const install of LIBRARIES) install(kit);
  safe = false;

  return modules;
}

// ---------- helpers ----------
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows.filter((r) => r.some((c) => c !== ''));
  if (!header) return [];
  return body.map((r) => new Map(header.map((key, i) => {
    const value = r[i] ?? '';
    return [key, value !== '' && !Number.isNaN(Number(value)) ? Number(value) : value];
  })));
}

function toCsv(rows) {
  if (!rows.length) return '';
  const keys = [...new Set(rows.flatMap((r) => (r instanceof Map ? [...r.keys()] : [])))];
  const quote = (v) => {
    const text = stringify(v ?? '');
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [keys.join(','), ...rows.map((r) => keys.map((k) => quote(r.get(k))).join(','))].join('\n') + '\n';
}

const REQUEST_TIMEOUT_MS = 30000;
const REQUEST_WORKER = `
const { workerData } = require('node:worker_threads');
(async () => {
  let result;
  try {
    const response = await fetch(workerData.url, { method: workerData.method, headers: workerData.headers, body: workerData.body, signal: AbortSignal.timeout(${REQUEST_TIMEOUT_MS}) });
    result = { status: response.status, ok: response.ok, headers: Object.fromEntries(response.headers), text: await response.text() };
  } catch (error) {
    result = { error: error.cause?.code ?? error.name ?? 'network error' };
  }
  workerData.port.postMessage(result);
  const flag = new Int32Array(workerData.shared);
  Atomics.store(flag, 0, 1);
  Atomics.notify(flag, 0);
})();`;

// Waits for a web request to finish, so Cobalt code can use the answer on the next line.
function requestSync({ url, method, headers, body }) {
  if (!/^https?:\/\//i.test(url)) throw new BuiltinError('the address must start with http:// or https://');
  const shared = new SharedArrayBuffer(4);
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(REQUEST_WORKER, { eval: true, workerData: { url, method, headers, body, shared, port: port2 }, transferList: [port2] });
  Atomics.wait(new Int32Array(shared), 0, 0, REQUEST_TIMEOUT_MS + 2000);
  const message = receiveMessageOnPort(port1)?.message;
  worker.terminate();
  port1.close();
  if (!message) throw new BuiltinError('the request took too long');
  if (message.error) throw new BuiltinError(`couldn't reach ${url} (${message.error})`);
  let json = null;
  try {
    json = fromPlain(JSON.parse(message.text));
  } catch { /* not JSON */ }
  return new Map([['status', message.status], ['ok', message.ok], ['text', message.text], ['json', json], ['data', json], ['headers', fromPlain(message.headers)]]);
}

// `app := http.server()` then `app.get("/users/:id", fx req => ...)` and `app.listen 3000`.
function makeServer(interp) {
  const routes = [];
  const statics = [];
  const holder = {};
  const app = new Map();
  const route = (method) => {
    defineBuiltin(holder, method, ['text', 'function'], `app.${method}("/path", fx req => ...)`, ([pattern, handler]) => {
      const names = [];
      const regex = new RegExp(`^${pattern === '*' ? '.*' : pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\/:(\w+)/g, (_, n) => { names.push(n); return '/([^/]+)'; }).replace(/\*/g, '.*')}/?$`);
      routes.push({ method: method.toUpperCase(), regex, names, handler });
      return app;
    });
    app.set(method, holder[method]);
  };
  ['get', 'post', 'put', 'patch', 'delete', 'all'].forEach(route);
  defineBuiltin(holder, 'static', ['text', 'text?'], 'app.static("public")', ([folder, prefix = '/']) => {
    statics.push({ folder: programFile(interp.baseDir, folder), prefix });
    return app;
  });
  app.set('static', holder.static);
  defineBuiltin(holder, 'listen', ['number', 'function?'], 'app.listen(3000)', ([port, ready]) => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 10_000_000) req.destroy();
      });
      req.on('end', () => {
        try { respond(interp, routes, statics, req, res, body); } catch { if (!res.headersSent) res.writeHead(400); res.end(); } // e.g. a bad %-escape
      });
    });
    server.on('error', (error) => process.stderr.write(`Server error: ${error.code === 'EADDRINUSE' ? `port ${port} is already in use` : error.message}\n`));
    server.listen(port, () => {
      if (ready) interp.invoke(ready, []);
      else interp.write(`Server running at http://localhost:${port}\n`);
    });
    return null;
  });
  app.set('listen', holder.listen);
  return app;
}

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain' };

function respond(interp, routes, statics, req, res, body) {
  const url = new URL(req.url, 'http://localhost');
  const send = (status, type, content) => {
    res.writeHead(status, { 'content-type': `${type}; charset=utf-8` });
    res.end(content);
  };
  for (const { folder, prefix } of statics) {
    if (req.method !== 'GET' || !url.pathname.startsWith(prefix)) continue;
    const target = path.join(folder, decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html');
    if (target !== folder && !target.startsWith(folder + path.sep)) continue; // no ../ escapes
    const real = fs.existsSync(target) && fs.statSync(target).isDirectory() ? path.join(target, 'index.html') : target;
    if (fs.existsSync(real)) {
      res.writeHead(200, { 'content-type': MIME[path.extname(real)] ?? 'application/octet-stream' });
      res.end(fs.readFileSync(real));
      return;
    }
  }
  for (const { method, regex, names, handler } of routes) {
    if (method !== 'ALL' && method !== req.method) continue;
    const found = url.pathname.match(regex);
    if (!found) continue;
    let json = null;
    try { json = body ? fromPlain(JSON.parse(body)) : null; } catch { /* not JSON */ }
    const request = new Map([
      ['method', req.method], ['path', url.pathname], ['body', json ?? body], ['text', body], ['json', json],
      ['query', fromPlain(Object.fromEntries(url.searchParams))], ['headers', fromPlain(req.headers)],
      ['params', new Map(names.map((n, i) => [n, decodeURIComponent(found[i + 1])]))],
    ]);
    let result;
    try {
      result = interp.invoke(handler, handler instanceof CobaltFunction ? [request].slice(0, Math.max(1, handler.params.length)) : [request]);
    } catch (error) {
      process.stderr.write(`Error in ${req.method} ${url.pathname}: ${error.message}\n`);
      send(500, 'application/json', JSON.stringify({ error: 'Something went wrong' }));
      return;
    }
    // a map with `status` is a full answer: {status: 201, body: ..., headers: {...}}
    if (result instanceof Map && result.has('status') && (result.has('body') || result.size === 1)) {
      const content = result.get('body') ?? '';
      const headers = toPlain(result.get('headers') ?? new Map());
      const isText = typeof content === 'string';
      res.writeHead(result.get('status'), { 'content-type': isText ? (content.trimStart().startsWith('<') ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8') : 'application/json', ...headers });
      res.end(isText ? content : JSON.stringify(toPlain(content)));
    } else if (typeof result === 'string') {
      send(200, result.trimStart().startsWith('<') ? 'text/html' : 'text/plain', result);
    } else {
      send(200, 'application/json', JSON.stringify(toPlain(result)));
    }
    return;
  }
  send(404, 'application/json', JSON.stringify({ error: 'Not found' }));
}

// SQLite through Node's own `node:sqlite`. Queries take `?` placeholders, so values are never pasted into SQL.
function openDatabase(file) {
  let DatabaseSync;
  const emit = process.emitWarning;
  try {
    process.emitWarning = () => {}; // hide Node's "experimental" note
    ({ DatabaseSync } = createRequire(process.execPath)('node:sqlite'));
  } catch {
    throw new BuiltinError('this version of Cobalt has no database support', 'Update Cobalt (it needs Node.js 22.5 or newer)');
  } finally {
    process.emitWarning = emit;
  }
  let database;
  try {
    database = new DatabaseSync(file);
  } catch (error) {
    throw new BuiltinError(`couldn't open the database (${error.message})`);
  }
  const holder = {};
  const params = (args) => args.map((v) => (typeof v === 'boolean' ? Number(v) : v instanceof Map || Array.isArray(v) ? JSON.stringify(toPlain(v)) : v ?? null));
  const run = (what, fn) => {
    try {
      return fn();
    } catch (error) {
      throw new BuiltinError(`the database said: ${error.message}`, `In: ${what}`);
    }
  };
  defineBuiltin(holder, 'query', ['text', '...'], 'db.query("SELECT * FROM users WHERE id = ?", id)', ([sql, ...args]) => {
    if (typeof sql !== 'string') throw new BuiltinError('needs SQL text first');
    const values = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    return run(sql, () => database.prepare(sql).all(...params(values)).map((row) => fromPlain({ ...row })));
  });
  defineBuiltin(holder, 'one', ['text', '...'], 'db.one("SELECT * FROM users WHERE id = ?", id)', ([sql, ...args]) => {
    const values = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    const row = run(sql, () => database.prepare(sql).get(...params(values)));
    return row ? fromPlain({ ...row }) : null;
  });
  defineBuiltin(holder, 'run', ['text', '...'], 'db.run("INSERT INTO users (name) VALUES (?)", name)', ([sql, ...args]) => {
    if (typeof sql !== 'string') throw new BuiltinError('needs SQL text first');
    const values = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
    if (!values.length && /;\s*\S/.test(sql)) return run(sql, () => { database.exec(sql); return null; });
    const info = run(sql, () => database.prepare(sql).run(...params(values)));
    return new Map([['changes', Number(info.changes)], ['id', Number(info.lastInsertRowid)]]);
  });
  // Small helpers so common jobs need no SQL: db.insert("users", {name: "Ada"}), db.find("users", {name: "Ada"})
  const ident = (name) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new BuiltinError(`"${name}" isn't a valid table or column name`);
    return `"${name}"`;
  };
  defineBuiltin(holder, 'insert', ['text', 'map'], 'db.insert("users", {name: "Ada"})', ([table, row]) => {
    const keys = [...row.keys()];
    const info = run(`insert into ${table}`, () => database.prepare(`INSERT INTO ${ident(table)} (${keys.map(ident).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...params([...row.values()])));
    return Number(info.lastInsertRowid);
  });
  const where = (filter) => {
    const keys = filter instanceof Map ? [...filter.keys()] : [];
    return { sql: keys.length ? ` WHERE ${keys.map((k) => `${ident(k)} = ?`).join(' AND ')}` : '', values: keys.map((k) => filter.get(k)) };
  };
  defineBuiltin(holder, 'find', ['text', 'map?'], 'db.find("users", {name: "Ada"})', ([table, filter]) => {
    const w = where(filter);
    return run(`find in ${table}`, () => database.prepare(`SELECT * FROM ${ident(table)}${w.sql}`).all(...params(w.values)).map((row) => fromPlain({ ...row })));
  });
  defineBuiltin(holder, 'update', ['text', 'map', 'map'], 'db.update("users", {id: 1}, {name: "Bo"})', ([table, filter, changes]) => {
    const w = where(filter);
    const keys = [...changes.keys()];
    const info = run(`update ${table}`, () => database.prepare(`UPDATE ${ident(table)} SET ${keys.map((k) => `${ident(k)} = ?`).join(', ')}${w.sql}`).run(...params([...changes.values(), ...w.values])));
    return Number(info.changes);
  });
  defineBuiltin(holder, 'delete', ['text', 'map?'], 'db.delete("users", {id: 1})', ([table, filter]) => {
    const w = where(filter);
    if (!w.sql) throw new BuiltinError('needs a filter, so a whole table is never wiped by mistake', 'Use db.run("DELETE FROM users") if you really mean it');
    return Number(run(`delete from ${table}`, () => database.prepare(`DELETE FROM ${ident(table)}${w.sql}`).run(...params(w.values))).changes);
  });
  defineBuiltin(holder, 'close', [], 'db.close()', () => { database.close(); return null; });
  holder.execute = holder.run;
  holder.all = holder.query;
  return new Map(Object.entries(holder));
}
