// Fun and making things: images (PNG), sound (WAV), games, seeded random, fake data, ciphers, locales, events and state machines.
import { stringify } from '../values.js';

export function install({ module, call, file, fs, path, zlib, BuiltinError, fromPlain }) {
  const fail = (message, hint) => { throw new BuiltinError(message, hint); };
  const whole = (n, name, max) => (Number.isInteger(n) && n >= 0 && n <= max ? n : fail(`${name} needs a whole number from 0 to ${max}`));
  const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
  const save = (name, data) => {
    try { fs.mkdirSync(path.dirname(file(name)), { recursive: true }); fs.writeFileSync(file(name), data); } catch (error) { if (error instanceof BuiltinError) throw error; fail(`couldn't save "${name}" (${error.code ?? error.message})`); }
    return name;
  };

  // ----- seeded random: the same seed gives the same numbers every time -----
  const seedOf = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rngOf = (r) => (r instanceof Map && typeof r.get('state') === 'number' ? r : fail('this needs a generator made with rng.new(seed)'));
  const nextFloat = (r) => { let t = (r.get('state') + 0x6d2b79f5) >>> 0; r.set('state', t); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const shuffleWith = (r, l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(nextFloat(r) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  module('rng', {
    new: [['any?'], ([seed = Date.now()]) => new Map([['state', seedOf(seed)]])],
    float: [['map'], ([r]) => nextFloat(rngOf(r))],
    int: [['map', 'number', 'number'], ([r, a, b]) => a + Math.floor(nextFloat(rngOf(r)) * (b - a + 1))],
    pick: [['map', 'list'], ([r, l]) => (l.length ? l[Math.floor(nextFloat(rngOf(r)) * l.length)] : null)],
    shuffle: [['map', 'list'], ([r, l]) => shuffleWith(rngOf(r), l)],
    chance: [['map', 'number'], ([r, p]) => nextFloat(rngOf(r)) < p],
    normal: [['map', 'number?', 'number?'], ([r, mean = 0, sd = 1]) => { rngOf(r); return mean + sd * Math.sqrt(-2 * Math.log(1 - nextFloat(r))) * Math.cos(2 * Math.PI * nextFloat(r)); }],
  }, 'seeded');

  // ----- colours for images: "#rrggbb", a name, or [r, g, b, a] -----
  const NAMED = { black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], lime: [0, 255, 0], blue: [0, 0, 255], yellow: [255, 255, 0], cyan: [0, 255, 255], magenta: [255, 0, 255], gray: [128, 128, 128], orange: [255, 165, 0], purple: [128, 0, 128], pink: [255, 192, 203], brown: [165, 42, 42], cobalt: [36, 86, 230], clear: [0, 0, 0, 0] };
  const rgba = (c) => {
    if (Array.isArray(c) && c.length >= 3 && c.every((x) => typeof x === 'number')) return [c[0], c[1], c[2], c[3] ?? 255].map((x) => clamp(Math.round(x), 0, 255));
    if (typeof c === 'string') {
      if (Object.hasOwn(NAMED, c.toLowerCase())) { const n = NAMED[c.toLowerCase()]; return [n[0], n[1], n[2], n[3] ?? 255]; }
      const m = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(c);
      if (m) { let h = m[1]; if (h.length === 3) h = [...h].map((x) => x + x).join(''); return [0, 2, 4, 6].map((i) => (h.length > i ? parseInt(h.slice(i, i + 2), 16) : 255)); }
    }
    return fail(`can't read ${stringify(c)} as a colour`, 'Use "#2456e6", "red" or [255, 0, 0]');
  };

  // ----- images: img.new, draw, then img.save(pic, "pic.png") -----
  const pic = (p) => (p instanceof Map && p.pixels instanceof Uint8Array ? p : fail('this needs a picture made with img.new(width, height)'));
  const put = (p, x, y, c) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= p.get('width') || y >= p.get('height')) return; const i = (y * p.get('width') + x) * 4; const a = c[3] / 255; if (a >= 1) p.pixels.set(c, i); else for (let k = 0; k < 3; k++) p.pixels[i + k] = Math.round(c[k] * a + p.pixels[i + k] * (1 - a)); p.pixels[i + 3] = Math.max(p.pixels[i + 3], c[3]); };
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
  const png = (p) => {
    const [w, h] = [p.get('width'), p.get('height')]; const raw = Buffer.alloc((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(p.pixels.buffer, p.pixels.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
    const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  };
  const line = (p, x0, y0, x1, y1, c) => { x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1); const dx = Math.abs(x1 - x0); const dy = -Math.abs(y1 - y0); const sx = x0 < x1 ? 1 : -1; const sy = y0 < y1 ? 1 : -1; let err = dx + dy; for (let n = 0; n < 100000; n++) { put(p, x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } } };
  module('img', {
    new: [['number', 'number', 'any?'], ([w, h, bg = 'white']) => {
      whole(w, 'the width', 4000); whole(h, 'the height', 4000); if (!w || !h) fail('a picture needs a width and height of 1 or more');
      const p = new Map([['width', w], ['height', h]]); p.pixels = new Uint8Array(w * h * 4); const c = rgba(bg); for (let i = 0; i < w * h; i++) p.pixels.set(c, i * 4); return p;
    }],
    set: [['map', 'number', 'number', 'any'], ([p, x, y, c]) => { put(pic(p), x, y, rgba(c)); return p; }],
    get: [['map', 'number', 'number'], ([p, x, y]) => { pic(p); if (x < 0 || y < 0 || x >= p.get('width') || y >= p.get('height')) return null; const i = (y * p.get('width') + x) * 4; return [...p.pixels.slice(i, i + 4)]; }],
    fill: [['map', 'any'], ([p, c]) => { pic(p); const k = rgba(c); for (let i = 0; i < p.pixels.length; i += 4) p.pixels.set(k, i); return p; }],
    rect: [['map', 'number', 'number', 'number', 'number', 'any', 'any?'], ([p, x, y, w, h, c, filled = true]) => { pic(p); const k = rgba(c); for (let j = Math.max(0, -y); j < Math.min(h, p.get('height') - y); j++) for (let i = Math.max(0, -x); i < Math.min(w, p.get('width') - x); i++) if (filled || i === 0 || j === 0 || i === w - 1 || j === h - 1) put(p, x + i, y + j, k); return p; }],
    line: [['map', 'number', 'number', 'number', 'number', 'any'], ([p, a, b, c, d, col]) => { line(pic(p), a, b, c, d, rgba(col)); return p; }],
    circle: [['map', 'number', 'number', 'number', 'any', 'any?'], ([p, cx, cy, r, c, filled = true]) => { pic(p); if (r > 5000) fail('that radius is too big'); const k = rgba(c); for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.hypot(x, y); if (filled ? d <= r : Math.abs(d - r) < 0.75) put(p, cx + x, cy + y, k); } return p; }],
    gradient: [['map', 'any', 'any', 'any?'], ([p, a, b, dir = 'vertical']) => { pic(p); const [x, y] = [rgba(a), rgba(b)]; const [w, h] = [p.get('width'), p.get('height')]; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = dir === 'horizontal' ? i / Math.max(w - 1, 1) : j / Math.max(h - 1, 1); p.pixels.set(x.map((v, n) => Math.round(v + (y[n] - v) * t)), (j * w + i) * 4); } return p; }],
    noise: [['map', 'any?'], ([p, seed = 1]) => { pic(p); const r = new Map([['state', seedOf(seed)]]); for (let i = 0; i < p.pixels.length; i += 4) { const v = Math.floor(nextFloat(r) * 256); p.pixels.set([v, v, v, 255], i); } return p; }],
    map: [['map', 'function'], ([p, fn], node) => { pic(p); const [w, h] = [p.get('width'), p.get('height')]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const out = call(fn, [x, y, [...p.pixels.slice((y * w + x) * 4, (y * w + x) * 4 + 4)]], node); if (out !== null) p.pixels.set(rgba(out), (y * w + x) * 4); } return p; }],
    save: [['map', 'text'], ([p, name]) => save(name.endsWith('.png') ? name : `${name}.png`, png(pic(p)))],
    data_url: [['map'], ([p]) => `data:image/png;base64,${png(pic(p)).toString('base64')}`],
  }, 'image_tools', 'pillow');

  // ----- sound: notes become a WAV file or a data link the browser can play -----
  const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const freq = (n) => { if (typeof n === 'number') return n; const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(n); if (!m) return fail(`"${n}" isn't a note`, 'Use a note like C4, F#3 or Bb5, or a number of Hz'); const semis = NOTE[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12; return 440 * 2 ** ((semis - 69) / 12); };
  const WAVES = { sine: (t) => Math.sin(2 * Math.PI * t), square: (t) => (t % 1 < 0.5 ? 1 : -1), saw: (t) => 2 * (t % 1) - 1, triangle: (t) => 4 * Math.abs((t % 1) - 0.5) - 1 };
  const wav = (notes, wave = 'sine', volume = 0.4) => {
    if (!Object.hasOwn(WAVES, wave)) fail(`unknown wave "${wave}"`, 'Use: sine, square, saw, triangle');
    const rate = 22050; const parts = [];
    for (const n of notes) {
      const [f, secs] = typeof n === 'string' || typeof n === 'number' ? [n, 0.4] : Array.isArray(n) ? [n[0], n[1] ?? 0.4] : fail('notes are like "C4" or ["C4", 0.5]');
      if (secs <= 0 || secs > 30) fail('each note must last between 0 and 30 seconds');
      if (parts.reduce((a, b) => a + b.length, 0) + rate * secs > rate * 600) fail('that sound is longer than 10 minutes'); const count = Math.round(rate * secs); const buf = new Int16Array(count);
      if (f !== null && f !== 'R' && f !== 'r') { const hz = freq(f); for (let i = 0; i < count; i++) { const fade = Math.min(1, i / 200, (count - i) / 400); buf[i] = Math.round(WAVES[wave]((i * hz) / rate) * volume * fade * 32767); } }
      parts.push(buf);
    }
    const total = parts.reduce((a, b) => a + b.length, 0); if (total > rate * 600) fail('that sound is longer than 10 minutes');
    const out = Buffer.alloc(44 + total * 2); out.write('RIFF', 0); out.writeUInt32LE(36 + total * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(total * 2, 40);
    let at = 44; for (const b of parts) for (const s of b) { out.writeInt16LE(s, at); at += 2; }
    return out;
  };
  const tune = (text) => text.trim().split(/\s+/).filter(Boolean).map((t) => { const [n, d] = t.split(':'); return [n === '-' ? 'R' : n, d ? Number(d) : 0.4]; });
  module('sound', {
    note_freq: [['any'], ([n]) => Number(freq(n).toFixed(2))],
    tune: [['text'], ([t]) => tune(t)],
    save: [['any', 'text', 'text?'], ([notes, name, wave]) => save(name.endsWith('.wav') ? name : `${name}.wav`, wav(typeof notes === 'string' ? tune(notes) : notes, wave))],
    data_url: [['any', 'text?'], ([notes, wave]) => `data:audio/wav;base64,${wav(typeof notes === 'string' ? tune(notes) : notes, wave).toString('base64')}`],
    chord: [['text', 'text?'], ([root, kind = 'major']) => { const base = Math.round(12 * Math.log2(freq(root) / 440) + 69); const steps = { major: [0, 4, 7], minor: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], major7: [0, 4, 7, 11], minor7: [0, 3, 7, 10], dom7: [0, 4, 7, 10] }[kind]; if (!steps) fail(`unknown chord "${kind}"`, 'Use: major, minor, dim, aug, major7, minor7, dom7'); const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']; return steps.map((s) => { const m = base + s; return `${names[m % 12]}${Math.floor(m / 12) - 1}`; }); }],
    scale: [['text', 'text?'], ([root, kind = 'major']) => { const base = Math.round(12 * Math.log2(freq(root) / 440) + 69); const steps = { major: [0, 2, 4, 5, 7, 9, 11, 12], minor: [0, 2, 3, 5, 7, 8, 10, 12], pentatonic: [0, 2, 4, 7, 9, 12], blues: [0, 3, 5, 6, 7, 10, 12] }[kind]; if (!steps) fail(`unknown scale "${kind}"`, 'Use: major, minor, pentatonic, blues'); const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']; return steps.map((s) => { const m = base + s; return `${names[m % 12]}${Math.floor(m / 12) - 1}`; }); }],
  }, 'audio');

  // ----- games -----
  const SUITS = ['♠', '♥', '♦', '♣']; const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const rollOne = (spec, rnd) => {
    const m = /^(\d*)d(\d+)(?:([+-])(\d+))?$/i.exec(spec.replace(/\s+/g, '')); if (!m) fail(`"${spec}" isn't a dice roll`, 'Like: d20, 2d6 or 3d8+2');
    const [n, sides] = [Number(m[1] || 1), Number(m[2])]; if (n < 1 || n > 1000 || sides < 2 || sides > 1e6) fail('use 1 to 1000 dice with 2 or more sides');
    const rolls = Array.from({ length: n }, () => 1 + Math.floor(rnd() * sides)); const bonus = m[3] ? Number(m[4]) * (m[3] === '-' ? -1 : 1) : 0;
    return { rolls, bonus, total: rolls.reduce((a, b) => a + b, 0) + bonus };
  };
  const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  module('game', {
    roll: [['text', 'map?'], ([spec, r]) => rollOne(spec, r ? () => nextFloat(rngOf(r)) : Math.random).total],
    roll_detail: [['text', 'map?'], ([spec, r]) => fromPlain(rollOne(spec, r ? () => nextFloat(rngOf(r)) : Math.random))],
    coin: [['map?'], ([r]) => ((r ? nextFloat(rngOf(r)) : Math.random()) < 0.5 ? 'heads' : 'tails')],
    deck: [[], () => SUITS.flatMap((s) => RANKS.map((r) => `${r}${s}`))],
    shuffled_deck: [['map?'], ([r]) => { const d = SUITS.flatMap((s) => RANKS.map((x) => `${x}${s}`)); return shuffleWith(r ? rngOf(r) : new Map([['state', Math.floor(Math.random() * 2 ** 32)]]), d); }],
    card_value: [['text'], ([c]) => { const r = c.slice(0, -1); return r === 'A' ? 11 : ['J', 'Q', 'K'].includes(r) ? 10 : Number(r) || fail(`"${c}" isn't a card`); }],
    blackjack: [['list'], ([hand]) => { let total = 0; let aces = 0; for (const c of hand) { const r = String(c).slice(0, -1); if (r === 'A') { aces++; total += 11; } else total += ['J', 'Q', 'K'].includes(r) ? 10 : Number(r) || fail(`"${c}" isn't a card`); } while (total > 21 && aces) { total -= 10; aces--; } return total; }],
    tictactoe_winner: [['list'], ([b]) => { if (b.length !== 9) fail('the board is a list of 9 squares'); for (const [x, y, z] of LINES) if (b[x] && b[x] === b[y] && b[y] === b[z]) return b[x]; return b.every((s) => s) ? 'draw' : null; }],
    tictactoe_best: [['list', 'text'], ([b, me]) => {
      if (b.length !== 9) fail('the board is a list of 9 squares'); const you = me === 'X' ? 'O' : 'X';
      const win = (bd) => { for (const [x, y, z] of LINES) if (bd[x] && bd[x] === bd[y] && bd[y] === bd[z]) return bd[x]; return null; };
      const score = (bd, turn) => { const w = win(bd); if (w) return w === me ? 1 : -1; if (bd.every((s) => s)) return 0; const open = bd.map((s, i) => (s ? -1 : i)).filter((i) => i >= 0); const results = open.map((i) => { const c = [...bd]; c[i] = turn; return score(c, turn === me ? you : me); }); return turn === me ? Math.max(...results) : Math.min(...results); };
      let best = null; let bestScore = -2; b.forEach((s, i) => { if (s) return; const c = [...b]; c[i] = me; const v = score(c, you); if (v > bestScore) { bestScore = v; best = i; } }); return best;
    }],
    rps: [['text', 'text'], ([a, b]) => { const beats = { rock: 'scissors', paper: 'rock', scissors: 'paper' }; if (!beats[a] || !beats[b]) fail('use rock, paper or scissors'); return a === b ? 'draw' : beats[a] === b ? 'first' : 'second'; }],
    elo: [['number', 'number', 'number', 'number?'], ([a, b, score, k = 32]) => { const exp = 1 / (1 + 10 ** ((b - a) / 400)); return Math.round((a + k * (score - exp)) * 10) / 10; }],
    wordle: [['text', 'text'], ([guess, answer]) => {
      if (guess.length !== answer.length) fail('the guess and the answer must be the same length');
      const res = Array(guess.length).fill('gray'); const left = [...answer];
      [...guess].forEach((c, i) => { if (c === answer[i]) { res[i] = 'green'; left[i] = null; } });
      [...guess].forEach((c, i) => { if (res[i] !== 'green') { const j = left.indexOf(c); if (j >= 0) { res[i] = 'yellow'; left[j] = null; } } });
      return res;
    }],
    bingo_card: [['map?'], ([r]) => { const rnd = r ? () => nextFloat(rngOf(r)) : Math.random; const col = (lo) => { const pool = Array.from({ length: 15 }, (_, i) => lo + i); for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; } return pool.slice(0, 5); }; const cols = [1, 16, 31, 46, 61].map(col); return Array.from({ length: 5 }, (_, r2) => cols.map((c, c2) => (r2 === 2 && c2 === 2 ? 0 : c[r2]))); }],
    lottery: [['number', 'number', 'map?'], ([n, max, r]) => { if (n > max) fail('can\'t pick more numbers than there are'); whole(max, 'max', 100000); const pool = Array.from({ length: max }, (_, i) => i + 1); return shuffleWith(r ? rngOf(r) : new Map([['state', Math.floor(Math.random() * 2 ** 32)]]), pool).slice(0, n).sort((a, b) => a - b); }],
  }, 'games');

  // ----- fake data (give a seed from rng.new for the same data every time) -----
  const FIRST = ['Ada', 'Alan', 'Grace', 'Linus', 'Marie', 'Isaac', 'Rosa', 'Nikola', 'Katherine', 'Carlos', 'Priya', 'Mei', 'Omar', 'Zoe', 'Leo', 'Ines', 'Kofi', 'Yuki', 'Sven', 'Amara'];
  const LAST = ['Lovelace', 'Turing', 'Hopper', 'Torvalds', 'Curie', 'Newton', 'Parks', 'Tesla', 'Johnson', 'Mendez', 'Sharma', 'Chen', 'Haddad', 'Brown', 'Silva', 'Costa', 'Mensah', 'Tanaka', 'Berg', 'Okafor'];
  const CITIES = ['London', 'Mumbai', 'Tokyo', 'Lagos', 'Paris', 'Toronto', 'Sydney', 'Cairo', 'Lima', 'Oslo', 'Seoul', 'Nairobi', 'Berlin', 'Madrid', 'Dubai'];
  const COUNTRIES = ['United Kingdom', 'India', 'Japan', 'Nigeria', 'France', 'Canada', 'Australia', 'Egypt', 'Peru', 'Norway', 'South Korea', 'Kenya', 'Germany', 'Spain', 'Brazil'];
  const COMPANIES = ['Northwind', 'Bluebird', 'Quanta', 'Helix', 'Lumen', 'Orbit', 'Pioneer', 'Summit', 'Vertex', 'Nimbus'];
  const SUFFIX = ['Labs', 'Systems', 'Works', 'Group', 'Studio', 'Co'];
  const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
  const make = (r) => { const rnd = r ? () => nextFloat(rngOf(r)) : Math.random; const pick = (l) => l[Math.floor(rnd() * l.length)]; const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)); return { rnd, pick, int }; };
  const sentence = ({ pick, int }, words = int(6, 12)) => { const w = Array.from({ length: words }, () => pick(LOREM)); return `${w[0][0].toUpperCase()}${w[0].slice(1)} ${w.slice(1).join(' ')}.`; };
  const person = (g) => { const first = g.pick(FIRST); const last = g.pick(LAST); const email = `${first}.${last}${g.int(1, 99)}@example.com`.toLowerCase(); return { name: `${first} ${last}`, first, last, email, username: `${first[0]}${last}`.toLowerCase() + g.int(1, 99), age: g.int(18, 80), city: g.pick(CITIES), country: g.pick(COUNTRIES), phone: `+1-555-${String(g.int(0, 9999)).padStart(4, '0')}` }; };
  module('fake', {
    name: [['map?'], ([r]) => { const g = make(r); return `${g.pick(FIRST)} ${g.pick(LAST)}`; }],
    first_name: [['map?'], ([r]) => make(r).pick(FIRST)],
    last_name: [['map?'], ([r]) => make(r).pick(LAST)],
    email: [['map?'], ([r]) => person(make(r)).email],
    username: [['map?'], ([r]) => person(make(r)).username],
    phone: [['map?'], ([r]) => person(make(r)).phone],
    city: [['map?'], ([r]) => make(r).pick(CITIES)],
    country: [['map?'], ([r]) => make(r).pick(COUNTRIES)],
    company: [['map?'], ([r]) => { const g = make(r); return `${g.pick(COMPANIES)} ${g.pick(SUFFIX)}`; }],
    word: [['map?'], ([r]) => make(r).pick(LOREM)],
    words: [['number', 'map?'], ([n, r]) => { const g = make(r); return Array.from({ length: whole(n, 'the count', 10000) }, () => g.pick(LOREM)); }],
    sentence: [['map?'], ([r]) => sentence(make(r))],
    paragraph: [['number?', 'map?'], ([n = 4, r]) => { const g = make(r); return Array.from({ length: whole(n, 'the sentence count', 1000) }, () => sentence(g)).join(' '); }],
    lorem: [['number', 'map?'], ([n, r]) => { const g = make(r); const w = Array.from({ length: whole(n, 'the word count', 100000) }, () => g.pick(LOREM)); return w.join(' '); }],
    number: [['number', 'number', 'map?'], ([a, b, r]) => make(r).int(a, b)],
    pick: [['list', 'map?'], ([l, r]) => (l.length ? make(r).pick(l) : null)],
    date: [['number?', 'number?', 'map?'], ([from = 2000, to = 2026, r]) => { const g = make(r); const d = new Date(g.int(from, to), g.int(0, 11), g.int(1, 28)); return d.toISOString().slice(0, 10); }],
    password: [['number?', 'map?'], ([n = 12, r]) => { const g = make(r); const set = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*'; return Array.from({ length: whole(n, 'the length', 256) }, () => set[g.int(0, set.length - 1)]).join(''); }],
    color: [['map?'], ([r]) => `#${make(r).int(0, 0xffffff).toString(16).padStart(6, '0')}`],
    uuid: [['map?'], ([r]) => { const g = make(r); const h = (n) => Array.from({ length: n }, () => g.int(0, 15).toString(16)).join(''); return `${h(8)}-${h(4)}-4${h(3)}-${'89ab'[g.int(0, 3)]}${h(3)}-${h(12)}`; }],
    user: [['map?'], ([r]) => fromPlain(person(make(r)))],
    users: [['number', 'map?'], ([n, r]) => { const g = make(r); return Array.from({ length: whole(n, 'the count', 10000) }, (_, i) => fromPlain({ id: i + 1, ...person(g) })); }],
    address: [['map?'], ([r]) => { const g = make(r); return `${g.int(1, 999)} ${g.pick(LAST)} Street, ${g.pick(CITIES)}`; }],
  }, 'faker');

  // ----- ciphers -----
  const shift = (t, n) => [...t].map((c) => { const code = c.charCodeAt(0); if (code >= 65 && code <= 90) return String.fromCharCode(((((code - 65 + n) % 26) + 26) % 26) + 65); if (code >= 97 && code <= 122) return String.fromCharCode(((((code - 97 + n) % 26) + 26) % 26) + 97); return c; }).join('');
  module('cipher', {
    caesar: [['text', 'number'], ([t, n]) => shift(t, n)],
    uncaesar: [['text', 'number'], ([t, n]) => shift(t, -n)],
    rot13: [['text'], ([t]) => shift(t, 13)],
    atbash: [['text'], ([t]) => [...t].map((c) => { const code = c.charCodeAt(0); return code >= 65 && code <= 90 ? String.fromCharCode(155 - code) : code >= 97 && code <= 122 ? String.fromCharCode(219 - code) : c; }).join('')],
    vigenere: [['text', 'text', 'any?'], ([t, key, decrypt]) => { const k = key.toLowerCase().replace(/[^a-z]/g, ''); if (!k) fail('the key needs at least one letter'); let i = 0; return [...t].map((c) => (/[A-Za-z]/.test(c) ? shift(c, (decrypt ? -1 : 1) * (k.charCodeAt(i++ % k.length) - 97)) : c)).join(''); }],
    xor: [['text', 'text'], ([t, key]) => { if (!key) fail('the key can\'t be empty'); const b = Buffer.from(t, 'utf8'); return Buffer.from(b.map((x, i) => x ^ key.charCodeAt(i % key.length))).toString('hex'); }],
    unxor: [['text', 'text'], ([hex, key]) => { if (!key || !/^([0-9a-f]{2})*$/i.test(hex)) fail('needs hex text and a key'); const b = Buffer.from(hex, 'hex'); return Buffer.from(b.map((x, i) => x ^ key.charCodeAt(i % key.length))).toString('utf8'); }],
    rail_fence: [['text', 'number'], ([t, rails]) => { if (!Number.isInteger(rails) || rails < 2) fail('needs 2 or more rails'); const rows = Array.from({ length: rails }, () => []); let r = 0; let d = 1; for (const c of t) { rows[r].push(c); if (r === 0) d = 1; else if (r === rails - 1) d = -1; r += d; } return rows.map((x) => x.join('')).join(''); }],
  }, 'ciphers');

  // ----- locales (Intl) -----
  const intl = (locale, opts, fn) => { try { return fn(locale, opts); } catch (e) { return fail(`couldn't format that for "${locale}"`, e.message); } };
  module('intl', {
    number: [['number', 'text?', 'number?'], ([n, locale = 'en-US', digits]) => intl(locale, digits === undefined ? {} : { minimumFractionDigits: digits, maximumFractionDigits: digits }, (l, o) => new Intl.NumberFormat(l, o).format(n))],
    percent: [['number', 'text?'], ([n, locale = 'en-US']) => intl(locale, { style: 'percent', maximumFractionDigits: 1 }, (l, o) => new Intl.NumberFormat(l, o).format(n))],
    compact: [['number', 'text?'], ([n, locale = 'en-US']) => intl(locale, { notation: 'compact', maximumFractionDigits: 1 }, (l, o) => new Intl.NumberFormat(l, o).format(n))],
    list: [['list', 'text?', 'text?'], ([items, locale = 'en-US', kind = 'conjunction']) => intl(locale, { style: 'long', type: kind === 'or' ? 'disjunction' : 'conjunction' }, (l, o) => new Intl.ListFormat(l, o).format(items.map(String)))],
    date: [['any', 'text?', 'text?'], ([v, locale = 'en-US', style = 'long']) => { const d = typeof v === 'number' ? new Date(v) : new Date(v); if (Number.isNaN(d.getTime())) fail(`can't read ${stringify(v)} as a date`); if (!['short', 'medium', 'long', 'full'].includes(style)) fail('the style must be short, medium, long or full'); return intl(locale, { dateStyle: style }, (l, o) => new Intl.DateTimeFormat(l, o).format(d)); }],
    relative: [['number', 'text', 'text?'], ([n, unit, locale = 'en-US']) => intl(locale, { numeric: 'auto' }, (l, o) => new Intl.RelativeTimeFormat(l, o).format(n, unit.replace(/s$/, '')))],
    sort: [['list', 'text?'], ([items, locale = 'en-US']) => intl(locale, {}, (l) => [...items].sort(new Intl.Collator(l).compare))],
    language_name: [['text', 'text?'], ([code, locale = 'en']) => intl(locale, { type: 'language' }, (l, o) => new Intl.DisplayNames(l, o).of(code) ?? code)],
    country_name: [['text', 'text?'], ([code, locale = 'en']) => intl(locale, { type: 'region' }, (l, o) => new Intl.DisplayNames(l, o).of(code.toUpperCase()) ?? code)],
    currency_name: [['text', 'text?'], ([code, locale = 'en']) => intl(locale, { type: 'currency' }, (l, o) => new Intl.DisplayNames(l, o).of(code.toUpperCase()) ?? code)],
  }, 'locale');

  // ----- events and state machines -----
  const emitter = (e) => (e instanceof Map && e.get('handlers') instanceof Map ? e.get('handlers') : fail('this needs an emitter made with emitter.new()'));
  module('emitter', {
    new: [[], () => new Map([['handlers', new Map()]])],
    on: [['map', 'text', 'function'], ([e, name, fn]) => { const h = emitter(e); if (!h.has(name)) h.set(name, []); h.get(name).push({ fn, once: false }); return e; }],
    once: [['map', 'text', 'function'], ([e, name, fn]) => { const h = emitter(e); if (!h.has(name)) h.set(name, []); h.get(name).push({ fn, once: true }); return e; }],
    off: [['map', 'text'], ([e, name]) => { emitter(e).delete(name); return e; }],
    emit: [['map', 'text', '...'], ([e, name, ...args], node) => { const list = emitter(e).get(name) ?? []; emitter(e).set(name, list.filter((x) => !x.once)); for (const { fn } of list) call(fn, args, node); return list.length; }],
    count: [['map', 'text'], ([e, name]) => (emitter(e).get(name) ?? []).length],
  }, 'event_emitter');
  const machine = (m) => (m instanceof Map && m.get('transitions') instanceof Map ? m : fail('this needs a state machine made with state.new(...)'));
  module('state', {
    new: [['map', 'text'], ([transitions, start]) => { if (!transitions.has(start) && ![...transitions.values()].some((v) => v instanceof Map && [...v.values()].includes(start))) fail(`"${start}" isn't a state in this machine`); return new Map([['transitions', transitions], ['state', start], ['history', [start]]]); }],
    can: [['map', 'text'], ([m, event]) => { machine(m); const t = m.get('transitions').get(m.get('state')); return t instanceof Map && t.has(event); }],
    fire: [['map', 'text'], ([m, event]) => { machine(m); const t = m.get('transitions').get(m.get('state')); if (!(t instanceof Map) || !t.has(event)) fail(`can't "${event}" while the state is "${m.get('state')}"`, `From here you can: ${t instanceof Map ? [...t.keys()].join(', ') || 'nothing' : 'nothing'}`); m.set('state', t.get(event)); m.get('history').push(t.get(event)); return t.get(event); }],
    current: [['map'], ([m]) => machine(m).get('state')],
    options: [['map'], ([m]) => { machine(m); const t = m.get('transitions').get(m.get('state')); return t instanceof Map ? [...t.keys()] : []; }],
    history: [['map'], ([m]) => [...machine(m).get('history')]],
  }, 'fsm');
}
