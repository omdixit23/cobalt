// Text, dates, lists, sets, graphs, grids, heaps, tries, diffs, algorithms and versions.
import { deepEqual, stringify } from '../values.js';

export function install({ module, define, call, BuiltinError, fromPlain }) {
  const fail = (message, hint) => { throw new BuiltinError(message, hint); };
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const whole = (n, name, max = 1e6) => (Number.isInteger(n) && n >= 0 && n <= max ? n : fail(`${name} needs a whole number from 0 to ${max}`));
  const same = (a, b) => deepEqual(a, b);
  const uniq = (items) => items.filter((x, i) => items.findIndex((y) => same(x, y)) === i);
  const cap = (items, limit = 200000) => (items.length > limit ? fail(`that would make more than ${limit} items`) : items);

  // ----- text (module `string`) -----
  const words = (t) => t.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter(Boolean);
  const titleCase = (t) => t.toLowerCase().replace(/(^|[\s\-_])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  const lev = (a, b) => {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0]; row[0] = i;
      for (let j = 1; j <= b.length; j++) { const keep = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = keep; }
    }
    return row[b.length];
  };
  const wrap = (t, width) => t.split('\n').map((line) => {
    const out = []; let cur = '';
    for (const w of line.split(/\s+/).filter(Boolean)) {
      if (cur && cur.length + 1 + w.length > width) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
    }
    out.push(cur);
    return out.join('\n');
  }).join('\n');
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  module('string', {
    slugify: [['text'], ([t]) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')],
    camel: [['text'], ([t]) => words(t).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('')],
    pascal: [['text'], ([t]) => words(t).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('')],
    snake: [['text'], ([t]) => words(t).map((w) => w.toLowerCase()).join('_')],
    kebab: [['text'], ([t]) => words(t).map((w) => w.toLowerCase()).join('-')],
    title: [['text'], ([t]) => titleCase(t)],
    sentence: [['text'], ([t]) => (t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : t)],
    swapcase: [['text'], ([t]) => [...t].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join('')],
    truncate: [['text', 'number', 'text?'], ([t, n, tail = '...']) => (t.length <= n ? t : t.slice(0, Math.max(0, n - tail.length)) + tail)],
    wrap: [['text', 'number'], ([t, width]) => (width < 1 ? fail('the width must be 1 or more') : wrap(t, width))],
    center: [['text', 'number', 'text?'], ([t, width, fill = ' ']) => { const total = Math.max(0, width - t.length); const left = Math.floor(total / 2); return fill.repeat(left).slice(0, left) + t + fill.repeat(total - left).slice(0, total - left); }],
    levenshtein: [['text', 'text'], ([a, b]) => lev(a, b)],
    similarity: [['text', 'text'], ([a, b]) => (a === b ? 1 : 1 - lev(a, b) / Math.max(a.length, b.length))],
    closest: [['text', 'list'], ([t, options]) => (options.length ? options.reduce((best, o) => (lev(t, String(o)) < lev(t, String(best)) ? o : best)) : null)],
    soundex: [['text'], ([t]) => {
      const codes = { b: 1, f: 1, p: 1, v: 1, c: 2, g: 2, j: 2, k: 2, q: 2, s: 2, x: 2, z: 2, d: 3, t: 3, l: 4, m: 5, n: 5, r: 6 };
      const letters = t.toLowerCase().replace(/[^a-z]/g, ''); if (!letters) return '';
      let out = letters[0].toUpperCase(); let last = codes[letters[0]];
      for (const c of letters.slice(1)) { const code = codes[c]; if (code && code !== last) out += code; if (c !== 'h' && c !== 'w') last = code; }
      return (out + '000').slice(0, 4);
    }],
    words: [['text'], ([t]) => t.split(/\s+/).filter(Boolean)],
    count_words: [['text'], ([t]) => t.split(/\s+/).filter(Boolean).length],
    lines: [['text'], ([t]) => t.split(/\r?\n/)],
    count: [['text', 'text'], ([t, sub]) => (sub ? t.split(sub).length - 1 : 0)],
    is_palindrome: [['text'], ([t]) => { const c = t.toLowerCase().replace(/[^a-z0-9]/g, ''); return c === [...c].reverse().join(''); }],
    is_anagram: [['text', 'text'], ([a, b]) => { const n = (t) => [...t.toLowerCase().replace(/[^a-z0-9]/g, '')].sort().join(''); return n(a) === n(b); }],
    reverse: [['text'], ([t]) => [...t].reverse().join('')],
    remove_accents: [['text'], ([t]) => t.normalize('NFD').replace(/[̀-ͯ]/g, '')],
    initials: [['text'], ([t]) => t.split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('')],
    mask: [['text', 'number?', 'text?'], ([t, keep = 4, ch = '*']) => ch.repeat(Math.max(0, t.length - keep)) + t.slice(Math.max(0, t.length - keep))],
    before: [['text', 'text'], ([t, sub]) => { const i = t.indexOf(sub); return i < 0 ? t : t.slice(0, i); }],
    after: [['text', 'text'], ([t, sub]) => { const i = t.indexOf(sub); return i < 0 ? '' : t.slice(i + sub.length); }],
    between: [['text', 'text', 'text'], ([t, a, b]) => { const i = t.indexOf(a); if (i < 0) return ''; const j = t.indexOf(b, i + a.length); return j < 0 ? '' : t.slice(i + a.length, j); }],
    squeeze: [['text'], ([t]) => t.replace(/\s+/g, ' ').trim()],
    dedent: [['text'], ([t]) => { const ls = t.split('\n'); const pad = Math.min(...ls.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length)); return ls.map((l) => l.slice(Number.isFinite(pad) ? pad : 0)).join('\n'); }],
    indent: [['text', 'number?'], ([t, n = 2]) => t.split('\n').map((l) => (l ? ' '.repeat(n) + l : l)).join('\n')],
    plural: [['number', 'text', 'text?'], ([n, word, many]) => `${n} ${n === 1 ? word : many ?? (/(s|x|z|ch|sh)$/.test(word) ? `${word}es` : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`)}`],
    commas: [['number'], ([n]) => n.toLocaleString('en-US')],
    ngrams: [['text', 'number'], ([t, n]) => { const c = [...t]; return n < 1 ? fail('n must be 1 or more') : c.slice(0, Math.max(0, c.length - n + 1)).map((_, i) => c.slice(i, i + n).join('')); }],
    char_frequency: [['text'], ([t]) => { const m = new Map(); for (const c of t) m.set(c, (m.get(c) ?? 0) + 1); return m; }],
    longest_word: [['text'], ([t]) => t.split(/\s+/).filter(Boolean).reduce((a, b) => (b.length > a.length ? b : a), '')],
    strip_html: [['text'], ([t]) => t.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (m) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[m])],
    escape_html: [['text'], ([t]) => t.replace(/[&<>"']/g, (c) => ESC[c])],
    unescape_html: [['text'], ([t]) => t.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" })[m])],
    is_upper: [['text'], ([t]) => t !== '' && t === t.toUpperCase() && t !== t.toLowerCase()],
    is_lower: [['text'], ([t]) => t !== '' && t === t.toLowerCase() && t !== t.toUpperCase()],
    template: [['text', 'map'], ([t, vars]) => t.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => { let v = vars; for (const part of key.split('.')) v = v instanceof Map ? v.get(part) : undefined; return v === undefined ? '' : stringify(v); })],
  }, 'strings', 'str_utils');

  // ----- dates: more for the `time` module -----
  const when = (v) => { const d = v === undefined || v === null ? new Date() : typeof v === 'number' ? new Date(v) : new Date(v); return Number.isNaN(d.getTime()) ? fail(`can't read ${stringify(v)} as a date`, 'Use a date like "2026-12-08", or time.now()') : d; };
  const UNIT_MS = { second: 1000, minute: 60000, hour: 3600000, day: 86400000, week: 604800000 };
  const unit = (u) => { const k = u.replace(/s$/, ''); return ['second', 'minute', 'hour', 'day', 'week', 'month', 'year', 'quarter'].includes(k) ? k : fail(`unknown unit "${u}"`, 'Use: seconds, minutes, hours, days, weeks, months, quarters, years'); };
  const addTo = (d, n, u) => {
    const k = unit(u); const out = new Date(d);
    if (UNIT_MS[k]) return new Date(d.getTime() + n * UNIT_MS[k]);
    if (k === 'month' || k === 'quarter') { const day = out.getDate(); out.setDate(1); out.setMonth(out.getMonth() + n * (k === 'quarter' ? 3 : 1)); out.setDate(Math.min(day, new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate())); return out; }
    const day = out.getDate(); out.setDate(1); out.setFullYear(out.getFullYear() + n); out.setDate(Math.min(day, new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate())); return out;
  };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const dim = (y, m) => new Date(y, m, 0).getDate();
  const isoWeek = (d) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7); };
  const startOf = (d, k) => {
    const o = new Date(d);
    if (k === 'week') { o.setHours(0, 0, 0, 0); o.setDate(o.getDate() - ((o.getDay() + 6) % 7)); return o; }
    if (k === 'year') return new Date(o.getFullYear(), 0, 1);
    if (k === 'quarter') return new Date(o.getFullYear(), Math.floor(o.getMonth() / 3) * 3, 1);
    if (k === 'month') return new Date(o.getFullYear(), o.getMonth(), 1);
    if (k === 'day') { o.setHours(0, 0, 0, 0); return o; }
    if (k === 'hour') { o.setMinutes(0, 0, 0); return o; }
    if (k === 'minute') { o.setSeconds(0, 0); return o; }
    return fail(`unknown unit "${k}"`);
  };
  const relative = (ms) => {
    const diff = ms / 1000; const abs = Math.abs(diff);
    const steps = [[60, 'second', 1], [3600, 'minute', 60], [86400, 'hour', 3600], [2592000, 'day', 86400], [31536000, 'month', 2592000], [Infinity, 'year', 31536000]];
    if (abs < 5) return 'just now';
    const [, name, size] = steps.find(([limit]) => abs < limit);
    const n = Math.floor(abs / size);
    return diff < 0 ? `${n} ${name}${n === 1 ? '' : 's'} ago` : `in ${n} ${name}${n === 1 ? '' : 's'}`;
  };
  module('time', {
    make: [['number', 'number?', 'number?', 'number?', 'number?', 'number?'], ([y, m = 1, d = 1, h = 0, mi = 0, s = 0]) => new Date(y, m - 1, d, h, mi, s).getTime()],
    add: [['any', 'number', 'text'], ([v, n, u]) => addTo(when(v), n, u).getTime()],
    subtract: [['any', 'number', 'text'], ([v, n, u]) => addTo(when(v), -n, u).getTime()],
    diff: [['any', 'any', 'text?'], ([a, b, u = 'day']) => {
      const [x, y] = [when(a), when(b)]; const k = unit(u);
      if (UNIT_MS[k]) return Math.trunc((y - x) / UNIT_MS[k]);
      const months = (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth() - (y.getDate() < x.getDate() ? (y >= x ? 1 : 0) : 0);
      const m = y >= x ? months : (x.getFullYear() - y.getFullYear()) * -12 + y.getMonth() - x.getMonth() + (x.getDate() < y.getDate() ? 1 : 0);
      return k === 'year' ? Math.trunc(m / 12) : k === 'quarter' ? Math.trunc(m / 3) : m;
    }],
    start_of: [['any', 'text'], ([v, u]) => startOf(when(v), unit(u)).getTime()],
    end_of: [['any', 'text'], ([v, u]) => addTo(startOf(when(v), unit(u)), 1, u).getTime() - 1],
    is_leap: [['number'], ([y]) => leap(y)],
    days_in_month: [['number', 'number'], ([y, m]) => (m >= 1 && m <= 12 ? dim(y, m) : fail('the month must be 1 to 12'))],
    month_name: [['number'], ([m]) => MONTHS[m - 1] ?? fail('the month must be 1 to 12')],
    day_name: [['number'], ([n]) => DAYS[n % 7] ?? fail('the day must be 0 (Sunday) to 6')],
    weekday_number: [['any?'], ([v]) => when(v).getDay()],
    week_number: [['any?'], ([v]) => isoWeek(when(v))],
    day_of_year: [['any?'], ([v]) => { const d = when(v); return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 0)) / 86400000); }],
    quarter: [['any?'], ([v]) => Math.floor(when(v).getMonth() / 3) + 1],
    is_weekend: [['any?'], ([v]) => [0, 6].includes(when(v).getDay())],
    age: [['any', 'any?'], ([born, on]) => { const [b, n] = [when(born), when(on)]; let a = n.getFullYear() - b.getFullYear(); if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--; return a; }],
    relative: [['any', 'any?'], ([v, from]) => relative(when(v).getTime() - when(from).getTime())],
    parts: [['any?'], ([v]) => { const d = when(v); return fromPlain({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), second: d.getSeconds(), weekday: DAYS[d.getDay()], week: isoWeek(d) }); }],
    unix: [['any?'], ([v]) => Math.floor(when(v).getTime() / 1000)],
    from_unix: [['number'], ([s]) => s * 1000],
    long: [['any?', 'text?'], ([v, locale = 'en-US']) => when(v).toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })],
    in_zone: [['any', 'text', 'text?'], ([v, zone, locale = 'en-GB']) => { try { return when(v).toLocaleString(locale, { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }); } catch { return fail(`"${zone}" isn't a time zone`, 'Like: Asia/Kolkata, America/New_York, Europe/London'); } }],
    calendar: [['number', 'number'], ([y, m]) => {
      if (m < 1 || m > 12) fail('the month must be 1 to 12');
      const head = `${MONTHS[m - 1]} ${y}`;
      const lines = [head.padStart(Math.floor((20 + head.length) / 2)), 'Mo Tu We Th Fr Sa Su'];
      let row = '   '.repeat((new Date(y, m - 1, 1).getDay() + 6) % 7);
      for (let d = 1; d <= dim(y, m); d++) { row += pad(d).padStart(2) + ' '; if ((new Date(y, m - 1, d).getDay()) === 0) { lines.push(row.trimEnd()); row = ''; } }
      if (row.trim()) lines.push(row.trimEnd());
      return lines.join('\n');
    }],
    countdown: [['any', 'any?'], ([to, from]) => { let s = Math.floor((when(to) - when(from)) / 1000); const over = s < 0; s = Math.abs(s); return fromPlain({ over, days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 }); }],
    next_weekday: [['any', 'number'], ([v, wd]) => { const d = when(v); const add = ((wd - d.getDay() + 7) % 7) || 7; return addTo(d, add, 'days').getTime(); }],
    dates_between: [['any', 'any'], ([a, b]) => { const out = []; const end = when(b); for (let d = startOf(when(a), 'day'); d <= end; d = addTo(d, 1, 'day')) { if (out.length >= 40000) fail('that is more than 40000 days'); out.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`); } return out; }],
  });

  // ----- lists (module `lists`, and the common ones everywhere) -----
  const byKey = (fn, node) => (x) => call(fn, [x], node);
  const lists = {
    chunk: [['list', 'number'], ([l, n]) => { if (!Number.isInteger(n) || n < 1) fail('the chunk size must be 1 or more'); const out = []; for (let i = 0; i < l.length; i += n) out.push(l.slice(i, i + n)); return out; }],
    take: [['list', 'number'], ([l, n]) => l.slice(0, Math.max(0, n))],
    drop: [['list', 'number'], ([l, n]) => l.slice(Math.max(0, n))],
    take_while: [['list', 'function'], ([l, fn], node) => { const out = []; for (const x of l) { if (!call(fn, [x], node)) break; out.push(x); } return out; }],
    drop_while: [['list', 'function'], ([l, fn], node) => { let i = 0; while (i < l.length && call(fn, [l[i]], node)) i++; return l.slice(i); }],
    group_by: [['list', 'function'], ([l, fn], node) => { const out = new Map(); for (const x of l) { const k = stringify(call(fn, [x], node)); if (!out.has(k)) out.set(k, []); out.get(k).push(x); } return out; }],
    count_by: [['list', 'function'], ([l, fn], node) => { const out = new Map(); for (const x of l) { const k = stringify(call(fn, [x], node)); out.set(k, (out.get(k) ?? 0) + 1); } return out; }],
    index_by: [['list', 'function'], ([l, fn], node) => new Map(l.map((x) => [stringify(call(fn, [x], node)), x]))],
    partition: [['list', 'function'], ([l, fn], node) => { const [yes, no] = [[], []]; for (const x of l) (call(fn, [x], node) ? yes : no).push(x); return [yes, no]; }],
    sort_by: [['list', 'function', 'text?'], ([l, fn, dir], node) => { const keyed = l.map((x) => [call(fn, [x], node), x]); keyed.sort((a, b) => cmp(a[0], b[0]) * (dir === 'desc' ? -1 : 1)); return keyed.map((p) => p[1]); }],
    min_by: [['list', 'function'], ([l, fn], node) => (l.length ? l.reduce((best, x) => (cmp(call(fn, [x], node), call(fn, [best], node)) < 0 ? x : best)) : null)],
    max_by: [['list', 'function'], ([l, fn], node) => (l.length ? l.reduce((best, x) => (cmp(call(fn, [x], node), call(fn, [best], node)) > 0 ? x : best)) : null)],
    sum_by: [['list', 'function'], ([l, fn], node) => l.reduce((t, x) => t + call(fn, [x], node), 0)],
    uniq_by: [['list', 'function'], ([l, fn], node) => { const seen = []; return l.filter((x) => { const k = call(fn, [x], node); if (seen.some((s) => same(s, k))) return false; seen.push(k); return true; }); }],
    pluck: [['list', 'text'], ([l, key]) => l.map((x) => (x instanceof Map ? x.get(key) ?? null : null))],
    flatten: [['list', 'number?'], ([l, depth = Infinity]) => l.flat(depth)],
    compact: [['list'], ([l]) => l.filter((x) => x !== null && x !== false)],
    first: [['list', 'number?'], ([l, n]) => (n === undefined ? l[0] ?? null : l.slice(0, n))],
    last: [['list', 'number?'], ([l, n]) => (n === undefined ? l.at(-1) ?? null : n === 0 ? [] : l.slice(-n))],
    rotate: [['list', 'number'], ([l, n]) => { if (!l.length) return []; const k = ((n % l.length) + l.length) % l.length; return [...l.slice(k), ...l.slice(0, k)]; }],
    window: [['list', 'number'], ([l, n]) => { if (!Number.isInteger(n) || n < 1) fail('the window size must be 1 or more'); return l.slice(0, Math.max(0, l.length - n + 1)).map((_, i) => l.slice(i, i + n)); }],
    pairs: [['list'], ([l]) => l.slice(1).map((x, i) => [l[i], x])],
    interleave: [['list', 'list'], ([a, b]) => { const out = []; for (let i = 0; i < Math.max(a.length, b.length); i++) { if (i < a.length) out.push(a[i]); if (i < b.length) out.push(b[i]); } return out; }],
    zip_with: [['list', 'list', 'function'], ([a, b, fn], node) => a.slice(0, Math.min(a.length, b.length)).map((x, i) => call(fn, [x, b[i]], node))],
    scan: [['list', 'function', 'any?'], ([l, fn, init], node) => { const out = []; let acc = init; l.forEach((x, i) => { acc = i === 0 && init === undefined ? x : call(fn, [acc, x], node); out.push(acc); }); return out; }],
    transpose: [['list'], ([l]) => (l.length ? l[0].map((_, c) => l.map((r) => r[c])) : [])],
    repeat_list: [['list', 'number'], ([l, n]) => { whole(n, 'the count'); cap({ length: l.length * n }); return Array.from({ length: n }, () => l).flat(); }],
    split_at: [['list', 'number'], ([l, n]) => [l.slice(0, n), l.slice(n)]],
    binary_search: [['list', 'any'], ([l, x]) => { let [lo, hi] = [0, l.length - 1]; while (lo <= hi) { const mid = (lo + hi) >> 1; const c = cmp(l[mid], x); if (c === 0) return mid; if (c < 0) lo = mid + 1; else hi = mid - 1; } return -1; }],
    insert_sorted: [['list', 'any'], ([l, x]) => { const out = [...l]; let i = 0; while (i < out.length && cmp(out[i], x) <= 0) i++; out.splice(i, 0, x); return out; }],
    count_where: [['list', 'function'], ([l, fn], node) => l.filter((x) => call(fn, [x], node)).length],
    none: [['list', 'function'], ([l, fn], node) => !l.some((x) => call(fn, [x], node))],
    dedupe: [['list'], ([l]) => l.filter((x, i) => i === 0 || !same(x, l[i - 1]))],
  };
  module('lists', lists, 'list_utils');
  for (const name of ['chunk', 'take', 'drop', 'take_while', 'drop_while', 'group_by', 'count_by', 'partition', 'sort_by', 'min_by', 'max_by', 'sum_by', 'uniq_by', 'pluck', 'compact', 'rotate', 'window', 'pairs', 'transpose', 'count_where']) {
    define(name, lists[name][0], `${name}(list, ...)`, lists[name][1]);
  }

  // ----- sets, combinations -----
  const combos = (items, k) => { const out = []; const go = (start, cur) => { if (cur.length === k) { out.push([...cur]); return; } for (let i = start; i < items.length; i++) { cur.push(items[i]); go(i + 1, cur); cur.pop(); if (out.length > 200000) fail('that would make too many combinations'); } }; go(0, []); return out; };
  const perms = (items, k = items.length) => { const out = []; const used = Array(items.length).fill(false); const go = (cur) => { if (cur.length === k) { out.push([...cur]); return; } for (let i = 0; i < items.length; i++) { if (used[i]) continue; used[i] = true; cur.push(items[i]); go(cur); cur.pop(); used[i] = false; if (out.length > 200000) fail('that would make too many permutations'); } }; go([]); return out; };
  module('sets', {
    unique: [['list'], ([l]) => uniq(l)],
    union: [['list', 'list'], ([a, b]) => uniq([...a, ...b])],
    intersection: [['list', 'list'], ([a, b]) => uniq(a.filter((x) => b.some((y) => same(x, y))))],
    difference: [['list', 'list'], ([a, b]) => uniq(a.filter((x) => !b.some((y) => same(x, y))))],
    symmetric_difference: [['list', 'list'], ([a, b]) => uniq([...a.filter((x) => !b.some((y) => same(x, y))), ...b.filter((x) => !a.some((y) => same(x, y)))])],
    is_subset: [['list', 'list'], ([a, b]) => a.every((x) => b.some((y) => same(x, y)))],
    is_superset: [['list', 'list'], ([a, b]) => b.every((x) => a.some((y) => same(x, y)))],
    is_disjoint: [['list', 'list'], ([a, b]) => !a.some((x) => b.some((y) => same(x, y)))],
    powerset: [['list'], ([l]) => (l.length > 16 ? fail('a powerset of more than 16 items is too big') : Array.from({ length: 2 ** l.length }, (_, m) => l.filter((_, i) => m & (1 << i))))],
    combinations: [['list', 'number'], ([l, k]) => combos(l, whole(k, 'k'))],
    permutations: [['list', 'number?'], ([l, k]) => (l.length > 9 && k === undefined ? fail('more than 9 items has too many permutations') : perms(l, k ?? l.length))],
    product: [['list', 'list'], ([a, b]) => { cap({ length: a.length * b.length }); return a.flatMap((x) => b.map((y) => [x, y])); }],
  }, 'itertools_sets');

  // ----- graphs: a map of node -> list of neighbours, or node -> {neighbour: weight} -----
  const nodes = (g) => (g instanceof Map ? [...g.keys()] : fail('a graph is a map like {a: ["b", "c"], b: ["c"]}'));
  const adj = (g, n) => { const v = g.get(n); if (v === undefined) return []; return v instanceof Map ? [...v.entries()] : v.map((x) => [String(x), 1]); };
  const needNode = (g, n) => (g.has(String(n)) ? String(n) : fail(`"${n}" isn't a node in this graph`));
  const dijkstra = (g, from, to) => {
    const dist = new Map([[from, 0]]); const prev = new Map(); const todo = new Set([from]); const done = new Set();
    while (todo.size) {
      let u = null; for (const n of todo) if (u === null || dist.get(n) < dist.get(u)) u = n;
      todo.delete(u); done.add(u);
      if (u === to) break;
      for (const [v, w] of adj(g, u)) { if (w < 0) fail('weights can\'t be negative'); if (done.has(v)) continue; const nd = dist.get(u) + w; if (!dist.has(v) || nd < dist.get(v)) { dist.set(v, nd); prev.set(v, u); todo.add(v); } }
    }
    if (!dist.has(to)) return null;
    const path = [to]; while (path[0] !== from) path.unshift(prev.get(path[0]));
    return { path, cost: dist.get(to) };
  };
  const undirected = (g) => { const out = new Map(nodes(g).map((n) => [n, new Set()])); for (const n of g.keys()) for (const [v] of adj(g, n)) { if (!out.has(v)) out.set(v, new Set()); out.get(n).add(v); out.get(v).add(n); } return out; };
  module('graph', {
    from_edges: [['list', 'any?'], ([edges, directed]) => { const g = new Map(); for (const e of edges) { if (!Array.isArray(e) || e.length < 2) fail('each edge should be a list like ["a", "b"]'); const [a, b] = [String(e[0]), String(e[1])]; for (const n of [a, b]) if (!g.has(n)) g.set(n, []); g.get(a).push(b); if (!directed) g.get(b).push(a); } return g; }],
    bfs: [['map', 'any'], ([g, start]) => { const s = needNode(g, start); const seen = new Set([s]); const queue = [s]; const order = []; while (queue.length) { const u = queue.shift(); order.push(u); for (const [v] of adj(g, u)) if (!seen.has(v)) { seen.add(v); queue.push(v); } } return order; }],
    dfs: [['map', 'any'], ([g, start]) => { const s = needNode(g, start); const seen = new Set(); const order = []; const go = (u) => { seen.add(u); order.push(u); for (const [v] of adj(g, u)) if (!seen.has(v)) go(v); }; go(s); return order; }],
    path: [['map', 'any', 'any'], ([g, a, b]) => { const r = dijkstra(g, needNode(g, a), needNode(g, b)); return r ? r.path : null; }],
    distance: [['map', 'any', 'any'], ([g, a, b]) => { const r = dijkstra(g, needNode(g, a), needNode(g, b)); return r ? r.cost : null; }],
    components: [['map'], ([g]) => { const u = undirected(g); const seen = new Set(); const out = []; for (const n of u.keys()) { if (seen.has(n)) continue; const comp = []; const stack = [n]; seen.add(n); while (stack.length) { const x = stack.pop(); comp.push(x); for (const y of u.get(x)) if (!seen.has(y)) { seen.add(y); stack.push(y); } } out.push(comp.sort()); } return out; }],
    has_cycle: [['map'], ([g]) => { const state = new Map(); const visit = (u) => { state.set(u, 1); for (const [v] of adj(g, u)) { if (state.get(v) === 1) return true; if (!state.has(v) && visit(v)) return true; } state.set(u, 2); return false; }; return nodes(g).some((n) => !state.has(n) && visit(n)); }],
    topo_sort: [['map'], ([g]) => { const indeg = new Map(); for (const n of g.keys()) indeg.set(n, indeg.get(n) ?? 0); for (const n of g.keys()) for (const [v] of adj(g, n)) indeg.set(v, (indeg.get(v) ?? 0) + 1); const queue = [...indeg].filter(([, d]) => d === 0).map(([n]) => n); const out = []; while (queue.length) { const u = queue.shift(); out.push(u); for (const [v] of adj(g, u)) { indeg.set(v, indeg.get(v) - 1); if (indeg.get(v) === 0) queue.push(v); } } return out.length === indeg.size ? out : fail("this graph has a cycle, so it can't be put in order"); }],
    degree: [['map', 'any'], ([g, n]) => adj(g, needNode(g, n)).length],
    edges: [['map'], ([g]) => nodes(g).flatMap((a) => adj(g, a).map(([b, w]) => [a, b, w]))],
  });

  // ----- grids (lists of rows) -----
  const grid = (g) => (Array.isArray(g) && g.length && g.every((r) => Array.isArray(r) && r.length === g[0].length) ? g : fail('a grid is a list of equal-length rows', 'Like: [[0, 1], [1, 0]]'));
  const inside = (g, r, c) => r >= 0 && c >= 0 && r < g.length && c < g[0].length;
  const near = (g, r, c, diag) => { const out = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if ((!dr && !dc) || (!diag && dr && dc)) continue; if (inside(g, r + dr, c + dc)) out.push([r + dr, c + dc]); } return out; };
  module('grid', {
    new: [['number', 'number', 'any?'], ([r, c, fill = 0]) => Array.from({ length: whole(r, 'rows', 2000) }, () => Array(whole(c, 'columns', 2000)).fill(fill))],
    get: [['list', 'number', 'number'], ([g, r, c]) => (inside(grid(g), r, c) ? g[r][c] : null)],
    set: [['list', 'number', 'number', 'any'], ([g, r, c, v]) => { if (!inside(grid(g), r, c)) fail(`row ${r}, column ${c} is outside the grid`); g[r][c] = v; return g; }],
    neighbors: [['list', 'number', 'number', 'any?'], ([g, r, c, diag]) => near(grid(g), r, c, Boolean(diag))],
    find: [['list', 'any'], ([g, v]) => { for (let r = 0; r < grid(g).length; r++) for (let c = 0; c < g[0].length; c++) if (same(g[r][c], v)) return [r, c]; return null; }],
    count: [['list', 'any'], ([g, v]) => grid(g).flat().filter((x) => same(x, v)).length],
    rotate: [['list'], ([g]) => grid(g)[0].map((_, c) => g.map((r) => r[c]).reverse())],
    flip: [['list', 'text?'], ([g, axis = 'horizontal']) => (axis === 'vertical' ? [...grid(g)].reverse().map((r) => [...r]) : grid(g).map((r) => [...r].reverse()))],
    transpose: [['list'], ([g]) => grid(g)[0].map((_, c) => g.map((r) => r[c]))],
    flood_fill: [['list', 'number', 'number', 'any'], ([g, r, c, v]) => { grid(g); if (!inside(g, r, c)) fail(`row ${r}, column ${c} is outside the grid`); const old = g[r][c]; if (same(old, v)) return g; const stack = [[r, c]]; while (stack.length) { const [y, x] = stack.pop(); if (!inside(g, y, x) || !same(g[y][x], old)) continue; g[y][x] = v; stack.push([y + 1, x], [y - 1, x], [y, x + 1], [y, x - 1]); } return g; }],
    to_text: [['list', 'map?'], ([g, symbols]) => grid(g).map((r) => r.map((v) => (symbols?.has(String(v)) ? symbols.get(String(v)) : stringify(v))).join('')).join('\n')],
    from_text: [['text', 'any?'], ([t]) => t.split('\n').filter((l) => l.length).map((l) => [...l])],
    life_step: [['list'], ([g]) => grid(g).map((row, r) => row.map((v, c) => { const n = near(g, r, c, true).filter(([y, x]) => g[y][x] === 1).length; return v === 1 ? (n === 2 || n === 3 ? 1 : 0) : (n === 3 ? 1 : 0); }))],
    shortest_path: [['list', 'list', 'list', 'any?'], ([g, from, to, wall = 1]) => {
      grid(g); const key = ([r, c]) => `${r},${c}`;
      if (!inside(g, from[0], from[1]) || !inside(g, to[0], to[1])) fail('the start and goal must be inside the grid');
      const prev = new Map([[key(from), null]]); const queue = [from];
      while (queue.length) { const cur = queue.shift(); if (key(cur) === key(to)) { const path = []; for (let k = key(cur); k; ) { path.unshift(k.split(',').map(Number)); const p = prev.get(k); k = p && key(p); } return path; } for (const n of near(g, cur[0], cur[1], false)) if (!prev.has(key(n)) && !same(g[n[0]][n[1]], wall)) { prev.set(key(n), cur); queue.push(n); } }
      return null;
    }],
    maze: [['number', 'number'], ([rows, cols]) => {
      const h = whole(rows, 'rows', 200) * 2 + 1; const w = whole(cols, 'columns', 200) * 2 + 1;
      const g = Array.from({ length: h }, () => Array(w).fill(1)); const stack = [[1, 1]]; g[1][1] = 0;
      while (stack.length) { const [y, x] = stack.at(-1); const opts = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dy, dx]) => y + dy > 0 && x + dx > 0 && y + dy < h - 1 && x + dx < w - 1 && g[y + dy][x + dx] === 1); if (!opts.length) { stack.pop(); continue; } const [dy, dx] = opts[Math.floor(Math.random() * opts.length)]; g[y + dy / 2][x + dx / 2] = 0; g[y + dy][x + dx] = 0; stack.push([y + dy, x + dx]); }
      return g;
    }],
  });

  // ----- heap (a priority queue) and trie -----
  const heapItems = (h) => (h instanceof Map && Array.isArray(h.get('items')) ? h.get('items') : fail('this needs a heap made with heap.new()'));
  const less = (a, b) => cmp(a[0], b[0]) < 0;
  module('heap', {
    new: [[], () => new Map([['items', []]])],
    push: [['map', 'any', 'any'], ([h, priority, value]) => { const a = heapItems(h); a.push([priority, value]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(a[i], a[p])) break; [a[i], a[p]] = [a[p], a[i]]; i = p; } return h; }],
    pop: [['map'], ([h]) => { const a = heapItems(h); if (!a.length) return null; const top = a[0]; const last = a.pop(); if (a.length) { a[0] = last; let i = 0; while (true) { const [l, r] = [2 * i + 1, 2 * i + 2]; let m = i; if (l < a.length && less(a[l], a[m])) m = l; if (r < a.length && less(a[r], a[m])) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; } } return top[1]; }],
    peek: [['map'], ([h]) => heapItems(h)[0]?.[1] ?? null],
    size: [['map'], ([h]) => heapItems(h).length],
    is_empty: [['map'], ([h]) => heapItems(h).length === 0],
  }, 'priority_queue');
  module('trie', {
    build: [['list'], ([words]) => { const root = new Map(); for (const w of words) { let n = root; for (const c of String(w)) { const k = `#${c}`; if (!n.has(k)) n.set(k, new Map()); n = n.get(k); } n.set('$', true); } return root; }],
    has: [['map', 'text'], ([t, w]) => { let n = t; for (const c of w) { n = n.get(`#${c}`); if (!n) return false; } return n.has('$'); }],
    complete: [['map', 'text', 'number?'], ([t, prefix, limit = 10]) => { let n = t; for (const c of prefix) { n = n.get(`#${c}`); if (!n) return []; } const out = []; const go = (node, acc) => { if (out.length >= limit) return; if (node.has('$')) out.push(acc); for (const [k, v] of [...node].sort((a, b) => cmp(a[0], b[0]))) if (k !== '$') go(v, acc + k.slice(1)); }; go(n, prefix); return out; }],
  });

  // ----- diff and versions -----
  const diffLines = (a, b) => {
    const [x, y] = [a.split('\n'), b.split('\n')]; if (x.length * y.length > 4e6) fail('these texts are too long to compare');
    const t = Array.from({ length: x.length + 1 }, () => new Int32Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    const out = []; let i = 0; let j = 0;
    while (i < x.length && j < y.length) { if (x[i] === y[j]) { out.push(['same', x[i]]); i++; j++; } else if (t[i + 1][j] >= t[i][j + 1]) out.push(['del', x[i++]]); else out.push(['add', y[j++]]); }
    while (i < x.length) out.push(['del', x[i++]]); while (j < y.length) out.push(['add', y[j++]]);
    return out;
  };
  module('diff', {
    lines: [['text', 'text'], ([a, b]) => diffLines(a, b).map(([op, text]) => fromPlain({ op, text }))],
    unified: [['text', 'text'], ([a, b]) => diffLines(a, b).map(([op, text]) => (op === 'add' ? '+ ' : op === 'del' ? '- ' : '  ') + text).join('\n')],
    changed: [['text', 'text'], ([a, b]) => diffLines(a, b).some(([op]) => op !== 'same')],
  });
  const semver = (v) => { const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/.exec(v); return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ?? ''] : fail(`"${v}" isn't a version like 1.2.3`); };
  const semCmp = (a, b) => { const [x, y] = [semver(a), semver(b)]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return cmp(x[i], y[i]); return x[3] === y[3] ? 0 : !x[3] ? 1 : !y[3] ? -1 : cmp(x[3], y[3]); };
  module('semver', {
    parse: [['text'], ([v]) => { const [major, minor, patch, pre] = semver(v); return fromPlain({ major, minor, patch, pre }); }],
    compare: [['text', 'text'], ([a, b]) => semCmp(a, b)],
    gt: [['text', 'text'], ([a, b]) => semCmp(a, b) > 0],
    lt: [['text', 'text'], ([a, b]) => semCmp(a, b) < 0],
    sort: [['list'], ([l]) => [...l].sort((a, b) => semCmp(String(a), String(b)))],
    bump: [['text', 'text'], ([v, part]) => { const [a, b, c] = semver(v); return part === 'major' ? `${a + 1}.0.0` : part === 'minor' ? `${a}.${b + 1}.0` : part === 'patch' ? `${a}.${b}.${c + 1}` : fail('the part must be major, minor or patch'); }],
  }, 'version');

  // ----- classic algorithms -----
  const mergeSort = (a) => { if (a.length < 2) return a; const m = a.length >> 1; const [l, r] = [mergeSort(a.slice(0, m)), mergeSort(a.slice(m))]; const out = []; let i = 0; let j = 0; while (i < l.length && j < r.length) out.push(cmp(l[i], r[j]) <= 0 ? l[i++] : r[j++]); return [...out, ...l.slice(i), ...r.slice(j)]; };
  const quickSort = (a) => { if (a.length < 2) return a; const [p, ...rest] = a; return [...quickSort(rest.filter((x) => cmp(x, p) < 0)), p, ...quickSort(rest.filter((x) => cmp(x, p) >= 0))]; };
  module('algo', {
    merge_sort: [['list'], ([l]) => mergeSort(l)],
    quick_sort: [['list'], ([l]) => (l.length > 5000 ? fail('quick_sort is for lists up to 5000 items; use sort for bigger ones') : quickSort(l))],
    insertion_sort: [['list'], ([l]) => { const a = [...l]; for (let i = 1; i < a.length; i++) { const k = a[i]; let j = i - 1; while (j >= 0 && cmp(a[j], k) > 0) { a[j + 1] = a[j]; j--; } a[j + 1] = k; } return a; }],
    bubble_sort: [['list'], ([l]) => { const a = [...l]; for (let i = 0; i < a.length; i++) for (let j = 0; j < a.length - i - 1; j++) if (cmp(a[j], a[j + 1]) > 0) [a[j], a[j + 1]] = [a[j + 1], a[j]]; return a; }],
    lcs: [['text', 'text'], ([a, b]) => { const t = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill('')); for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) t[i][j] = a[i - 1] === b[j - 1] ? t[i - 1][j - 1] + a[i - 1] : t[i - 1][j].length >= t[i][j - 1].length ? t[i - 1][j] : t[i][j - 1]; return t[a.length][b.length]; }],
    lis: [['list'], ([l]) => { const best = l.map((x, i) => [x]); l.forEach((x, i) => { for (let j = 0; j < i; j++) if (l[j] < x && best[j].length + 1 > best[i].length) best[i] = [...best[j], x]; }); return best.reduce((a, b) => (b.length > a.length ? b : a), []); }],
    max_subarray: [['list'], ([l]) => { if (!l.length) return 0; let [best, cur] = [l[0], l[0]]; for (const x of l.slice(1)) { cur = Math.max(x, cur + x); best = Math.max(best, cur); } return best; }],
    two_sum: [['list', 'number'], ([l, target]) => { const seen = new Map(); for (let i = 0; i < l.length; i++) { if (seen.has(target - l[i])) return [seen.get(target - l[i]), i]; seen.set(l[i], i); } return null; }],
    knapsack: [['list', 'number'], ([items, cap_]) => { const best = Array(Math.floor(cap_) + 1).fill(0); for (const it of items) { const [w, v] = it instanceof Map ? [it.get('weight'), it.get('value')] : it; for (let c = best.length - 1; c >= w; c--) best[c] = Math.max(best[c], best[c - w] + v); } return best.at(-1); }],
    subset_sum: [['list', 'number'], ([l, target]) => { if (l.length > 24) fail('subset_sum is for up to 24 numbers'); const go = (i, left, cur) => { if (left === 0) return cur; if (i >= l.length) return null; return go(i + 1, left - l[i], [...cur, l[i]]) ?? go(i + 1, left, cur); }; return go(0, target, []); }],
    n_queens: [['number'], ([n]) => { whole(n, 'n', 12); const cols = []; let count = 0; let first = null; const go = (r) => { if (r === n) { count++; first ??= cols.slice(); return; } for (let c = 0; c < n; c++) if (cols.every((cc, rr) => cc !== c && Math.abs(cc - c) !== r - rr)) { cols.push(c); go(r + 1); cols.pop(); } }; go(0); return fromPlain({ count, first }); }],
    hanoi: [['number'], ([n]) => { whole(n, 'n', 16); const moves = []; const go = (k, a, b, c) => { if (!k) return; go(k - 1, a, c, b); moves.push([a, c]); go(k - 1, b, a, c); }; go(n, 'A', 'B', 'C'); return moves; }],
    is_balanced: [['text'], ([t]) => { const pairs = { ')': '(', ']': '[', '}': '{' }; const st = []; for (const c of t) { if ('([{'.includes(c)) st.push(c); else if (pairs[c] && st.pop() !== pairs[c]) return false; } return st.length === 0; }],
    sudoku: [['list'], ([g]) => {
      if (!Array.isArray(g) || g.length !== 9 || g.some((r) => !Array.isArray(r) || r.length !== 9)) fail('a sudoku is 9 rows of 9 numbers (0 for empty)');
      const b = g.map((r) => [...r]);
      const ok = (r, c, v) => { for (let i = 0; i < 9; i++) if (b[r][i] === v || b[i][c] === v || b[3 * Math.floor(r / 3) + Math.floor(i / 3)][3 * Math.floor(c / 3) + (i % 3)] === v) return false; return true; };
      let steps = 0;
      const go = () => { for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (b[r][c] === 0) { for (let v = 1; v <= 9; v++) if (ok(r, c, v)) { b[r][c] = v; if (++steps > 2e6) return false; if (go()) return true; b[r][c] = 0; } return false; } return true; };
      return go() ? b : null;
    }],
  }, 'algorithms');
}
