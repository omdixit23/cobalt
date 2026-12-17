// Formats and looks: colours, encodings, URLs, YAML/INI/TOML, Markdown, HTML, SVG, and terminal text.
import { stringify, toPlain } from '../values.js';

export function install({ module, BuiltinError, fromPlain }) {
  const fail = (message, hint) => { throw new BuiltinError(message, hint); };
  const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
  const hex2 = (n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');

  // ----- colours -----
  const NAMES = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', lime: '#00ff00', blue: '#0000ff', yellow: '#ffff00', cyan: '#00ffff', magenta: '#ff00ff', gray: '#808080', grey: '#808080', silver: '#c0c0c0', maroon: '#800000', olive: '#808000', purple: '#800080', teal: '#008080', navy: '#000080', orange: '#ffa500', pink: '#ffc0cb', brown: '#a52a2a', gold: '#ffd700', coral: '#ff7f50', salmon: '#fa8072', crimson: '#dc143c', indigo: '#4b0082', violet: '#ee82ee', turquoise: '#40e0d0', tan: '#d2b48c', khaki: '#f0e68c', lavender: '#e6e6fa', beige: '#f5f5dc', ivory: '#fffff0', mint: '#98ff98', cobalt: '#2456e6', skyblue: '#87ceeb', tomato: '#ff6347', orchid: '#da70d6', plum: '#dda0dd', chocolate: '#d2691e', sienna: '#a0522d', slategray: '#708090', darkgreen: '#006400', darkblue: '#00008b', darkred: '#8b0000', lightgray: '#d3d3d3', lightblue: '#add8e6', lightgreen: '#90ee90' };
  const rgb = (c) => {
    if (Array.isArray(c) && c.length >= 3 && c.every((x) => typeof x === 'number')) return c.slice(0, 3).map((x) => clamp(Math.round(x), 0, 255));
    if (typeof c === 'string') {
      let h = NAMES[c.toLowerCase()] ?? c;
      if (/^#?[0-9a-f]{3}$/i.test(h)) h = `#${[...h.replace('#', '')].map((x) => x + x).join('')}`;
      const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(h);
      if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
      const f = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/i.exec(h);
      if (f) return [1, 2, 3].map((i) => clamp(Number(f[i]), 0, 255));
    }
    return fail(`can't read ${stringify(c)} as a colour`, 'Use "#ff8800", "orange", "rgb(255,136,0)" or [255, 136, 0]');
  };
  const toHsl = ([r, g, b]) => {
    [r, g, b] = [r / 255, g / 255, b / 255];
    const [mx, mn] = [Math.max(r, g, b), Math.min(r, g, b)]; const l = (mx + mn) / 2; const d = mx - mn;
    if (d === 0) return [0, 0, l * 100];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [Math.round(h * 60) % 360, Math.round(s * 100), Math.round(l * 100)];
  };
  const fromHsl = (h, s, l) => {
    h = ((h % 360) + 360) % 360; s = clamp(s, 0, 100) / 100; l = clamp(l, 0, 100) / 100;
    const k = (n) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
    return [0, 8, 4].map((n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))));
  };
  const hexOf = (c) => `#${c.map(hex2).join('')}`;
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  module('color', {
    to_hex: [['any'], ([c]) => hexOf(rgb(c))],
    to_rgb: [['any'], ([c]) => rgb(c)],
    to_hsl: [['any'], ([c]) => toHsl(rgb(c))],
    from_hsl: [['number', 'number', 'number'], ([h, s, l]) => hexOf(fromHsl(h, s, l))],
    css: [['any'], ([c]) => `rgb(${rgb(c).join(', ')})`],
    mix: [['any', 'any', 'number?'], ([a, b, t = 0.5]) => { const [x, y] = [rgb(a), rgb(b)]; return hexOf(x.map((v, i) => v + (y[i] - v) * t)); }],
    lighten: [['any', 'number?'], ([c, p = 10]) => { const [h, s, l] = toHsl(rgb(c)); return hexOf(fromHsl(h, s, l + p)); }],
    darken: [['any', 'number?'], ([c, p = 10]) => { const [h, s, l] = toHsl(rgb(c)); return hexOf(fromHsl(h, s, l - p)); }],
    saturate: [['any', 'number?'], ([c, p = 10]) => { const [h, s, l] = toHsl(rgb(c)); return hexOf(fromHsl(h, s + p, l)); }],
    rotate: [['any', 'number'], ([c, deg]) => { const [h, s, l] = toHsl(rgb(c)); return hexOf(fromHsl(h + deg, s, l)); }],
    complement: [['any'], ([c]) => { const [h, s, l] = toHsl(rgb(c)); return hexOf(fromHsl(h + 180, s, l)); }],
    invert: [['any'], ([c]) => hexOf(rgb(c).map((v) => 255 - v))],
    grayscale: [['any'], ([c]) => { const [r, g, b] = rgb(c); const y = 0.299 * r + 0.587 * g + 0.114 * b; return hexOf([y, y, y]); }],
    contrast: [['any', 'any'], ([a, b]) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }],
    text_on: [['any'], ([c]) => (lum(rgb(c)) > 0.4 ? '#000000' : '#ffffff')],
    palette: [['any', 'number?'], ([c, n = 5]) => { const [h, s, l] = toHsl(rgb(c)); return Array.from({ length: n }, (_, i) => hexOf(fromHsl(h + (360 / n) * i, s, l))); }],
    shades: [['any', 'number?'], ([c, n = 5]) => { const [h, s] = toHsl(rgb(c)); return Array.from({ length: n }, (_, i) => hexOf(fromHsl(h, s, 90 - (80 / Math.max(n - 1, 1)) * i))); }],
    random: [[], () => hexOf([0, 0, 0].map(() => Math.random() * 256))],
    names: [[], () => Object.keys(NAMES)],
  }, 'colour');

  // ----- encodings -----
  const MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', '!': '-.-.--' };
  const UNMORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
  module('encode', {
    base64: [['text'], ([t]) => Buffer.from(t, 'utf8').toString('base64')],
    unbase64: [['text'], ([t]) => (/^[A-Za-z0-9+/]*={0,2}$/.test(t.replace(/\s/g, '')) ? Buffer.from(t, 'base64').toString('utf8') : fail("that isn't base64 text")) ],
    base64url: [['text'], ([t]) => Buffer.from(t, 'utf8').toString('base64url')],
    hex: [['text'], ([t]) => Buffer.from(t, 'utf8').toString('hex')],
    unhex: [['text'], ([t]) => (/^([0-9a-f]{2})*$/i.test(t) ? Buffer.from(t, 'hex').toString('utf8') : fail("that isn't hex text (pairs of 0-9 and a-f)"))],
    url: [['text'], ([t]) => encodeURIComponent(t)],
    unurl: [['text'], ([t]) => { try { return decodeURIComponent(t); } catch { return fail("that isn't valid URL-encoded text"); } }],
    binary: [['text'], ([t]) => [...Buffer.from(t, 'utf8')].map((b) => b.toString(2).padStart(8, '0')).join(' ')],
    unbinary: [['text'], ([t]) => { const parts = t.trim().split(/\s+/); return parts.every((p) => /^[01]{1,8}$/.test(p)) ? Buffer.from(parts.map((p) => parseInt(p, 2))).toString('utf8') : fail('that is not binary text (groups of 0 and 1)'); }],
    bytes: [['text'], ([t]) => [...Buffer.from(t, 'utf8')]],
    from_bytes: [['list'], ([l]) => (l.every((b) => Number.isInteger(b) && b >= 0 && b < 256) ? Buffer.from(l).toString('utf8') : fail('bytes are whole numbers from 0 to 255'))],
    morse: [['text'], ([t]) => [...t.toLowerCase()].map((c) => (c === ' ' ? '/' : MORSE[c] ?? '?')).join(' ')],
    unmorse: [['text'], ([t]) => t.trim().split(/\s+/).map((c) => (c === '/' ? ' ' : (Object.hasOwn(UNMORSE, c) ? UNMORSE[c] : '?'))).join('')],
  }, 'encoding', 'base64');

  // ----- URLs -----
  const queryOf = (q) => { const m = new Map(); for (const part of q.replace(/^\?/, '').split('&')) { if (!part) continue; const [k, v = ''] = part.split('='); let key; let val; try { key = decodeURIComponent(k.replace(/\+/g, ' ')); val = decodeURIComponent(v.replace(/\+/g, ' ')); } catch { fail('that web address has a broken % code'); } if (m.has(key)) { const old = m.get(key); m.set(key, Array.isArray(old) ? [...old, val] : [old, val]); } else m.set(key, val); } return m; };
  const queryText = (m) => [...m].flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => `${encodeURIComponent(k)}=${encodeURIComponent(stringify(x))}`)).join('&');
  module('url', {
    parse: [['text'], ([t]) => { let u; try { u = new URL(t); } catch { return fail(`"${t}" isn't a full web address`, 'Like: https://example.com/page?x=1'); } return fromPlain({ protocol: u.protocol.replace(':', ''), host: u.hostname, port: u.port ? Number(u.port) : null, path: u.pathname, query: Object.fromEntries(queryOf(u.search)), hash: u.hash.replace('#', ''), user: u.username || null }); }],
    build: [['map'], ([m]) => { const get = (k) => m.get(k); const host = get('host') ?? fail('needs a host'); let out = `${get('protocol') ?? 'https'}://${host}${get('port') ? `:${get('port')}` : ''}${get('path') ?? '/'}`; const q = get('query'); if (q instanceof Map && q.size) out += `?${queryText(q)}`; if (get('hash')) out += `#${get('hash')}`; return out; }],
    query_parse: [['text'], ([q]) => queryOf(q)],
    query_build: [['map'], ([m]) => queryText(m)],
    join: [['text', 'text'], ([base, rel]) => { try { return new URL(rel, base).href; } catch { return fail(`can't join "${base}" and "${rel}"`); } }],
    is_valid: [['text'], ([t]) => { try { new URL(t); return true; } catch { return false; } }],
    domain: [['text'], ([t]) => { try { return new URL(t).hostname; } catch { return fail(`"${t}" isn't a full web address`); } }],
  }, 'urls');

  // ----- YAML (the common subset), INI, TOML -----
  const scalar = (raw) => {
    const t = raw.trim();
    if (t === '' || t === '~' || /^null$/i.test(t)) return null;
    if (/^(true|yes|on)$/i.test(t)) return true;
    if (/^(false|no|off)$/i.test(t)) return false;
    if (/^[-+]?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(t)) return Number(t);
    if (/^".*"$/.test(t)) { try { return JSON.parse(t); } catch { return t.slice(1, -1); } }
    if (/^'.*'$/.test(t)) return t.slice(1, -1).replaceAll("''", "'");
    if (/^[[{]/.test(t)) { try { return JSON.parse(t.replace(/'/g, '"').replace(/([{,]\s*)([A-Za-z_][\w-]*)\s*:/g, '$1"$2":')); } catch { return t; } }
    return t;
  };
  const stripComment = (l) => { let q = null; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '#' && (i === 0 || /\s/.test(l[i - 1]))) return l.slice(0, i); } return l; };
  const yamlParse = (text) => {
    const lines = text.split(/\r?\n/).map((l) => stripComment(l).replace(/\s+$/, '')).map((l, i) => ({ n: i + 1, indent: l.match(/^ */)[0].length, text: l.trim() })).filter((l) => l.text && l.text !== '---');
    let pos = 0;
    const block = (indent) => {
      if (pos >= lines.length) return null;
      if (lines[pos].text.startsWith('- ') || lines[pos].text === '-') {
        const list = [];
        while (pos < lines.length && lines[pos].indent === indent && (lines[pos].text.startsWith('- ') || lines[pos].text === '-')) {
          const rest = lines[pos].text.slice(1).trim();
          if (!rest) { pos++; list.push(pos < lines.length && lines[pos].indent > indent ? block(lines[pos].indent) : null); } else if (/^[\w"'-][^:]*:(\s|$)/.test(rest) && !/^[[{"']/.test(rest)) { lines[pos] = { ...lines[pos], indent: indent + 2, text: rest }; list.push(block(indent + 2)); } else { pos++; list.push(scalar(rest)); }
        }
        return list;
      }
      const map = new Map();
      while (pos < lines.length && lines[pos].indent === indent && !lines[pos].text.startsWith('- ')) {
        const m = /^("[^"]*"|'[^']*'|[^:]+?):(?:\s+(.*))?$/.exec(lines[pos].text);
        if (!m) fail(`line ${lines[pos].n}: expected "key: value"`, lines[pos].text);
        const key = String(scalar(m[1])); const line = lines[pos]; pos++;
        if (m[2] !== undefined && m[2] !== '') {
          if (/^[|>]-?$/.test(m[2])) { const parts = []; while (pos < lines.length && lines[pos].indent > indent) parts.push(lines[pos++].text); map.set(key, parts.join(m[2][0] === '|' ? '\n' : ' ')); } else map.set(key, scalar(m[2]));
        } else if (pos < lines.length && (lines[pos].indent > indent || (lines[pos].indent === indent && lines[pos].text.startsWith('- ')))) map.set(key, block(lines[pos].indent));
        else map.set(key, null);
        if (line.indent !== indent) break;
      }
      if (pos < lines.length && lines[pos].indent > indent) fail(`line ${lines[pos].n}: this line is indented too far`);
      return map;
    };
    const result = lines.length ? block(lines[0].indent) : null;
    return fromPlain(result instanceof Map || Array.isArray(result) ? toPlainDeep(result) : result);
  };
  const toPlainDeep = (v) => (Array.isArray(v) ? v.map(toPlainDeep) : v instanceof Map ? Object.fromEntries([...v].map(([k, x]) => [k, toPlainDeep(x)])) : v);
  const yamlScalar = (v) => (typeof v === 'string' ? (v === '' || /^[\s]|[\s]$|[:#,[\]{}&*!|>'"%@`]|^(true|false|null|yes|no|on|off|~|-)$|^[-+]?\d/.test(v) || v.includes('\n') ? JSON.stringify(v) : v) : v === null ? 'null' : String(v));
  const yamlDump = (v, indent = 0) => {
    const pad = ' '.repeat(indent);
    if (Array.isArray(v)) return v.length ? v.map((x) => { if (x instanceof Map && x.size) { const inner = yamlDump(x, indent + 2).split('\n'); return `${pad}- ${inner[0].trimStart()}${inner.length > 1 ? `\n${inner.slice(1).join('\n')}` : ''}`; } if (Array.isArray(x) && x.length) return `${pad}-\n${yamlDump(x, indent + 2)}`; return `${pad}- ${Array.isArray(x) ? '[]' : x instanceof Map ? '{}' : yamlScalar(x)}`; }).join('\n') : `${pad}[]`;
    if (v instanceof Map) return v.size ? [...v].map(([k, x]) => ((x instanceof Map && x.size) || (Array.isArray(x) && x.length) ? `${pad}${k}:\n${yamlDump(x, indent + 2)}` : `${pad}${k}: ${Array.isArray(x) ? '[]' : x instanceof Map ? '{}' : yamlScalar(x)}`)).join('\n') : `${pad}{}`;
    return `${pad}${yamlScalar(v)}`;
  };
  module('yaml', {
    parse: [['text'], ([t]) => yamlParse(t)],
    dump: [['any'], ([v]) => `${yamlDump(v)}\n`],
  }, 'yml', 'pyyaml');
  const iniParse = (t) => { const out = new Map(); let cur = out; for (const raw of t.split(/\r?\n/)) { const l = raw.trim(); if (!l || l[0] === ';' || l[0] === '#') continue; const s = /^\[(.+)\]$/.exec(l); if (s) { cur = new Map(); out.set(s[1].trim(), cur); continue; } const i = l.search(/[=:]/); if (i < 0) fail(`can't read the line "${l}"`, 'Lines look like key = value'); cur.set(l.slice(0, i).trim(), scalar(l.slice(i + 1))); } return out; };
  module('ini', {
    parse: [['text'], ([t]) => iniParse(t)],
    dump: [['map'], ([m]) => { const top = [...m].filter(([, v]) => !(v instanceof Map)); const secs = [...m].filter(([, v]) => v instanceof Map); return [...top.map(([k, v]) => `${k} = ${stringify(v)}`), ...secs.map(([k, v]) => `\n[${k}]\n${[...v].map(([a, b]) => `${a} = ${stringify(b)}`).join('\n')}`)].join('\n').trim() + '\n'; }],
  }, 'configparser');
  const tomlValue = (raw) => { const t = raw.trim(); if (t.startsWith('[')) { try { return JSON.parse(t); } catch { return fail(`can't read the list ${t}`); } } return scalar(t); };
  module('toml', {
    parse: [['text'], ([t]) => {
      const out = new Map(); let cur = out;
      for (const raw of t.split(/\r?\n/)) {
        const l = stripComment(raw).trim(); if (!l) continue;
        const s = /^\[([^\]]+)\]$/.exec(l);
        if (s) { cur = out; for (const part of s[1].split('.')) { const k = part.trim(); if (!cur.has(k)) cur.set(k, new Map()); cur = cur.get(k); if (!(cur instanceof Map)) fail(`"${s[1]}" clashes with a value of the same name`); } continue; }
        const i = l.indexOf('='); if (i < 0) fail(`can't read the line "${l}"`, 'Lines look like key = value');
        cur.set(l.slice(0, i).trim().replace(/^"|"$/g, ''), fromPlain(tomlValue(l.slice(i + 1))));
      }
      return out;
    }],
    dump: [['map'], ([m]) => {
      const val = (v) => (Array.isArray(v) ? `[${v.map(val).join(', ')}]` : typeof v === 'string' ? JSON.stringify(v) : stringify(v));
      const lines = []; const walk = (map, prefix) => { for (const [k, v] of map) if (!(v instanceof Map)) lines.push(`${k} = ${val(v)}`); for (const [k, v] of map) if (v instanceof Map) { lines.push('', `[${prefix ? `${prefix}.` : ''}${k}]`); walk(v, `${prefix ? `${prefix}.` : ''}${k}`); } };
      walk(m, ''); return `${lines.join('\n').trim()}\n`;
    }],
  });

  // ----- Markdown and HTML -----
  const safeUrl = (u) => (/^(https?:|mailto:|#|\/|\.)/i.test(u.replace(/[\u0000-\u0020]/g, '')) ? u : '#');
  const okName = (k) => /^[A-Za-z_:][\w:.-]*$/.test(k);
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const inline = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>').replace(/~~([^~]+)~~/g, '<del>$1</del>').replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, a, b) => `<img src="${safeUrl(b)}" alt="${a}">`).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, a, b) => `<a href="${safeUrl(b)}">${a}</a>`);
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const mdToHtml = (md) => {
    const out = []; const lines = md.split(/\r?\n/); let i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (/^```/.test(l)) { const code = []; i++; while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]); i++; out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`); continue; }
      const h = /^(#{1,6})\s+(.*)$/.exec(l);
      if (h) { out.push(`<h${h[1].length} id="${slug(h[2])}">${inline(h[2])}</h${h[1].length}>`); i++; continue; }
      if (/^(-{3,}|\*{3,})\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (/^>\s?/.test(l)) { const q = []; while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${mdToHtml(q.join('\n'))}</blockquote>`); continue; }
      if (/^\s*[-*+]\s+/.test(l)) { const items = []; while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(/^\s*[-*+]\s+/, ''))}</li>`); out.push(`<ul>${items.join('')}</ul>`); continue; }
      if (/^\s*\d+[.)]\s+/.test(l)) { const items = []; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(`<li>${inline(lines[i++].replace(/^\s*\d+[.)]\s+/, ''))}</li>`); out.push(`<ol>${items.join('')}</ol>`); continue; }
      if (/^\|.*\|\s*$/.test(l) && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) { const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim())); const head = cells(l); i += 2; const rows = []; while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++])); out.push(`<table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`); continue; }
      if (!l.trim()) { i++; continue; }
      const p = []; while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\s*[-*+]\s|\s*\d+[.)]\s|-{3,}$)/.test(lines[i])) p.push(lines[i++]); out.push(`<p>${inline(p.join(' '))}</p>`);
    }
    return out.join('\n');
  };
  const attrs = (m) => (m instanceof Map ? [...m].filter(([k]) => okName(k)).map(([k, v]) => (v === true ? ` ${k}` : v === false || v === null ? '' : ` ${k}="${esc(stringify(v))}"`)).join('') : '');
  const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link']);
  module('md', {
    to_html: [['text'], ([t]) => mdToHtml(t)],
    headings: [['text'], ([t]) => [...t.matchAll(/^(#{1,6})\s+(.*)$/gm)].map((m) => fromPlain({ level: m[1].length, text: m[2], id: slug(m[2]) }))],
    toc: [['text'], ([t]) => [...t.matchAll(/^(#{1,6})\s+(.*)$/gm)].map((m) => `${'  '.repeat(m[1].length - 1)}- [${m[2]}](#${slug(m[2])})`).join('\n')],
    table: [['list', 'list?'], ([rows, header]) => { const all = header ? [header, ...rows] : rows; if (!all.length) return ''; const w = all[0].length; const line = (r) => `| ${r.map((c) => stringify(c).replace(/\|/g, '\\|')).join(' | ')} |`; return [line(all[0]), `|${' --- |'.repeat(w)}`, ...all.slice(1).map(line)].join('\n'); }],
    strip: [['text'], ([t]) => t.replace(/```[\s\S]*?```/g, '').replace(/[#>*_`~]/g, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').trim()],
  }, 'markdown_utils');
  module('html', {
    escape: [['text'], ([t]) => esc(t)],
    tag: [['text', 'any?', 'map?'], ([name, content, a]) => (/^[a-z][a-z0-9-]*$/i.test(name) ? (VOID.has(name) ? `<${name}${attrs(a)}>` : `<${name}${attrs(a)}>${content === undefined ? '' : esc(stringify(content))}</${name}>`) : fail(`"${name}" isn't a tag name`))],
    raw_tag: [['text', 'text?', 'map?'], ([name, inner = '', a]) => (/^[a-z][a-z0-9-]*$/i.test(name) ? `<${name}${attrs(a)}>${inner}</${name}>` : fail(`"${name}" isn't a tag name`))],
    link: [['text', 'text'], ([text, href]) => `<a href="${esc(safeUrl(href))}">${esc(text)}</a>`],
    list: [['list', 'any?'], ([items, ordered]) => { const t = ordered ? 'ol' : 'ul'; return `<${t}>${items.map((x) => `<li>${esc(stringify(x))}</li>`).join('')}</${t}>`; }],
    table: [['list', 'list?'], ([rows, header]) => `<table>${header ? `<thead><tr>${header.map((c) => `<th>${esc(stringify(c))}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(stringify(c))}</td>`).join('')}</tr>`).join('')}</tbody></table>`],
    page: [['text', 'text', 'text?'], ([title, body, css = '']) => `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${esc(title)}</title>${css ? `<style>${css.replace(/<\/style/gi, '')}</style>` : ''}</head><body>\n${body}\n</body></html>\n`],
  });

  // ----- SVG pictures, returned as text (save with `write "pic.svg", svg`) -----
  const sty = (s, defaults = {}) => { const all = { ...defaults, ...(s instanceof Map ? Object.fromEntries(s) : {}) }; return Object.entries(all).filter(([k]) => okName(k)).map(([k, v]) => ` ${k.replace(/_/g, '-')}="${esc(stringify(v))}"`).join(''); };
  const PALETTE = ['#2456e6', '#e65c24', '#24b36b', '#e6b824', '#9b24e6', '#24c3e6', '#e62472', '#7a8c99'];
  const svgDoc = (w, h, body, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${bg ? `<rect width="100%" height="100%" fill="${esc(bg)}"/>` : ''}${body}</svg>`;
  const numsOf = (l, name = 'the values') => (l.length && l.every((v) => typeof v === 'number') ? l : fail(`${name} should be a list of numbers`));
  module('svg', {
    doc: [['number', 'number', 'list', 'text?'], ([w, h, items, bg]) => svgDoc(w, h, items.map(String).join(''), bg)],
    rect: [['number', 'number', 'number', 'number', 'map?'], ([x, y, w, h, s]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${sty(s, { fill: '#2456e6' })}/>`],
    circle: [['number', 'number', 'number', 'map?'], ([x, y, r, s]) => `<circle cx="${x}" cy="${y}" r="${r}"${sty(s, { fill: '#2456e6' })}/>`],
    ellipse: [['number', 'number', 'number', 'number', 'map?'], ([x, y, rx, ry, s]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"${sty(s, { fill: '#2456e6' })}/>`],
    line: [['number', 'number', 'number', 'number', 'map?'], ([a, b, c, d, s]) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}"${sty(s, { stroke: '#333', stroke_width: 2 })}/>`],
    text: [['number', 'number', 'text', 'map?'], ([x, y, t, s]) => `<text x="${x}" y="${y}"${sty(s, { font_family: 'sans-serif', font_size: 16 })}>${esc(t)}</text>`],
    polygon: [['list', 'map?'], ([pts, s]) => `<polygon points="${pts.map((p) => p.map(Number).join(',')).join(' ')}"${sty(s, { fill: '#2456e6' })}/>`],
    polyline: [['list', 'map?'], ([pts, s]) => `<polyline points="${pts.map((p) => p.map(Number).join(',')).join(' ')}"${sty(s, { fill: 'none', stroke: '#2456e6', stroke_width: 2 })}/>`],
    path: [['text', 'map?'], ([d, s]) => `<path d="${esc(d)}"${sty(s, { fill: 'none', stroke: '#333', stroke_width: 2 })}/>`],
    bar_chart: [['list', 'list?', 'text?'], ([values, labels = [], title = '']) => {
      numsOf(values); const [w, h, pad] = [480, 300, 40]; const max = Math.max(...values, 1); const bw = (w - pad * 2) / values.length;
      const bars = values.map((v, i) => { const bh = ((h - pad * 2) * Math.max(v, 0)) / max; const x = pad + i * bw + bw * 0.1; return `<rect x="${x.toFixed(1)}" y="${(h - pad - bh).toFixed(1)}" width="${(bw * 0.8).toFixed(1)}" height="${bh.toFixed(1)}" fill="${PALETTE[i % PALETTE.length]}"/><text x="${(x + bw * 0.4).toFixed(1)}" y="${h - pad + 16}" font-size="12" text-anchor="middle" font-family="sans-serif">${esc(stringify(labels[i] ?? i + 1))}</text><text x="${(x + bw * 0.4).toFixed(1)}" y="${(h - pad - bh - 4).toFixed(1)}" font-size="11" text-anchor="middle" font-family="sans-serif">${stringify(v)}</text>`; }).join('');
      return svgDoc(w, h, `${title ? `<text x="${w / 2}" y="22" font-size="16" text-anchor="middle" font-family="sans-serif">${esc(title)}</text>` : ''}<line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="#999"/>${bars}`, '#ffffff');
    }],
    line_chart: [['list', 'text?'], ([values, title = '']) => {
      numsOf(values); const [w, h, pad] = [480, 300, 40]; const [lo, hi] = [Math.min(...values), Math.max(...values)]; const span = hi - lo || 1;
      const pts = values.map((v, i) => [pad + (values.length === 1 ? 0 : (i * (w - pad * 2)) / (values.length - 1)), h - pad - ((v - lo) / span) * (h - pad * 2)]);
      return svgDoc(w, h, `${title ? `<text x="${w / 2}" y="22" font-size="16" text-anchor="middle" font-family="sans-serif">${esc(title)}</text>` : ''}<line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="#999"/><polyline fill="none" stroke="#2456e6" stroke-width="3" points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}"/>${pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" fill="#2456e6"/>`).join('')}<text x="${pad - 6}" y="${h - pad}" font-size="11" text-anchor="end" font-family="sans-serif">${stringify(lo)}</text><text x="${pad - 6}" y="${pad + 4}" font-size="11" text-anchor="end" font-family="sans-serif">${stringify(hi)}</text>`, '#ffffff');
    }],
    pie_chart: [['list', 'list?', 'text?'], ([values, labels = [], title = '']) => {
      numsOf(values); const total = values.reduce((a, b) => a + b, 0) || 1; const [cx, cy, r] = [160, 160, 120]; let angle = -Math.PI / 2;
      const slices = values.map((v, i) => { const a = (v / total) * Math.PI * 2; const [x1, y1, x2, y2] = [cx + r * Math.cos(angle), cy + r * Math.sin(angle), cx + r * Math.cos(angle + a), cy + r * Math.sin(angle + a)]; angle += a; return values.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${PALETTE[0]}"/>` : `<path d="M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} A${r},${r} 0 ${a > Math.PI ? 1 : 0} 1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${PALETTE[i % PALETTE.length]}"/>`; }).join('');
      const legend = values.map((v, i) => `<rect x="300" y="${50 + i * 24}" width="14" height="14" fill="${PALETTE[i % PALETTE.length]}"/><text x="322" y="${62 + i * 24}" font-size="13" font-family="sans-serif">${esc(stringify(labels[i] ?? `Item ${i + 1}`))} (${Math.round((v / total) * 100)}%)</text>`).join('');
      return svgDoc(480, 320, `${title ? `<text x="240" y="22" font-size="16" text-anchor="middle" font-family="sans-serif">${esc(title)}</text>` : ''}${slices}${legend}`, '#ffffff');
    }],
    sparkline: [['list', 'number?', 'number?'], ([values, w = 120, h = 30]) => { numsOf(values); const [lo, hi] = [Math.min(...values), Math.max(...values)]; const span = hi - lo || 1; const pts = values.map((v, i) => `${(values.length === 1 ? 0 : (i * (w - 4)) / (values.length - 1) + 2).toFixed(1)},${(h - 2 - ((v - lo) / span) * (h - 4)).toFixed(1)}`); return svgDoc(w, h, `<polyline fill="none" stroke="#2456e6" stroke-width="2" points="${pts.join(' ')}"/>`); }],
  }, 'drawing');

  // ----- terminal text -----
  const ansi = (code) => ([t]) => `\u001b[${code}m${stringify(t)}\u001b[0m`;
  const strip = (t) => t.replace(/\u001b\[[0-9;]*m/g, '');
  const visible = (t) => [...strip(String(t))].length;
  const BARS = '▁▂▃▄▅▆▇█';
  module('term', {
    red: [['any'], ansi(31)], green: [['any'], ansi(32)], yellow: [['any'], ansi(33)], blue: [['any'], ansi(34)], magenta: [['any'], ansi(35)], cyan: [['any'], ansi(36)], gray: [['any'], ansi(90)],
    bold: [['any'], ansi(1)], dim: [['any'], ansi(2)], italic: [['any'], ansi(3)], underline: [['any'], ansi(4)],
    strip: [['text'], ([t]) => strip(t)],
    hr: [['number?', 'text?'], ([n = 40, ch = '─']) => ch.repeat(n)],
    box: [['text', 'text?'], ([t, title]) => { const ls = t.split('\n'); const w = Math.max(...ls.map(visible), title ? visible(title) + 2 : 0); const top = title ? `┌─ ${title} ${'─'.repeat(Math.max(0, w - visible(title) - 1))}┐` : `┌${'─'.repeat(w + 2)}┐`; return [top, ...ls.map((l) => `│ ${l}${' '.repeat(w - visible(l))} │`), `└${'─'.repeat(w + 2)}┘`].join('\n'); }],
    table: [['list', 'list?'], ([rows, header]) => {
      const all = (header ? [header, ...rows] : rows).map((r) => r.map((c) => stringify(c))); if (!all.length) return '';
      const w = all[0].map((_, i) => Math.max(...all.map((r) => visible(r[i] ?? ''))));
      const line = (l, m, r) => `${l}${w.map((n) => '─'.repeat(n + 2)).join(m)}${r}`; const row = (r) => `│ ${w.map((n, i) => `${r[i] ?? ''}${' '.repeat(n - visible(r[i] ?? ''))}`).join(' │ ')} │`;
      return [line('┌', '┬', '┐'), row(all[0]), ...(header ? [line('├', '┼', '┤')] : []), ...all.slice(1).map(row), line('└', '┴', '┘')].join('\n');
    }],
    bar: [['number', 'number', 'number?'], ([v, max, width = 20]) => { const f = Math.round(clamp(v / (max || 1), 0, 1) * width); return `${'█'.repeat(f)}${'░'.repeat(width - f)}`; }],
    progress: [['number', 'number?'], ([p, width = 20]) => { const f = Math.round(clamp(p, 0, 1) * width); return `[${'#'.repeat(f)}${'.'.repeat(width - f)}] ${Math.round(clamp(p, 0, 1) * 100)}%`; }],
    spark: [['list'], ([values]) => { numsOf(values); const [lo, hi] = [Math.min(...values), Math.max(...values)]; return values.map((v) => BARS[Math.min(7, Math.floor(((v - lo) / (hi - lo || 1)) * 8))]).join(''); }],
    bar_chart: [['map', 'number?'], ([data, width = 30]) => { const vals = [...data.values()]; numsOf(vals); const max = Math.max(...vals, 1); const lw = Math.max(...[...data.keys()].map((k) => k.length)); return [...data].map(([k, v]) => `${k.padEnd(lw)} ${'█'.repeat(Math.round((Math.max(v, 0) / max) * width))} ${stringify(v)}`).join('\n'); }],
    tree: [['any'], ([data]) => { const lines = []; const go = (v, prefix) => { const entries = v instanceof Map ? [...v] : Array.isArray(v) ? v.map((x, i) => [i, x]) : []; entries.forEach(([k, x], i) => { const last = i === entries.length - 1; const nested = x instanceof Map || Array.isArray(x); lines.push(`${prefix}${last ? '└── ' : '├── '}${k}${nested ? '' : `: ${stringify(x)}`}`); if (nested) go(x, `${prefix}${last ? '    ' : '│   '}`); }); }; go(data, ''); return lines.join('\n'); }],
    columns: [['list', 'number?'], ([items, gap = 2]) => { const s = items.map((x) => stringify(x)); const w = Math.max(...s.map(visible)) + gap; const per = Math.max(1, Math.floor(80 / w)); const out = []; for (let i = 0; i < s.length; i += per) out.push(s.slice(i, i + per).map((x) => x + ' '.repeat(w - visible(x))).join('').trimEnd()); return out.join('\n'); }],
    banner: [['text'], ([t]) => { const w = visible(t) + 4; return `${'═'.repeat(w)}\n  ${t}\n${'═'.repeat(w)}`; }],
  }, 'ascii', 'colors');
  void toPlain;
}
