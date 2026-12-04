// The page shown inside a Cobalt app window. It draws the tree the program sends and reports clicks/typing back.
import { ICONS } from './icons.js';

const CSS = String.raw`
:root {
  --bg: #f5f6fa; --surface: #ffffff; --surface-2: #eef1f7; --text: #11151f; --muted: #5d6679;
  --line: #e0e4ee; --accent: #2456e6; --accent-text: #ffffff; --danger: #dc3b3b; --success: #17985a; --warning: #c88a0a;
  --shadow-sm: 0 1px 2px rgba(16,24,40,.06); --shadow: 0 1px 2px rgba(16,24,40,.05), 0 8px 24px rgba(16,24,40,.08);
  --shadow-lg: 0 2px 4px rgba(16,24,40,.06), 0 24px 60px rgba(16,24,40,.16); --radius: 14px;
  --font: "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif;
  color-scheme: light;
}
body.dark {
  --bg: #0b0e14; --surface: #141923; --surface-2: #1b2130; --text: #e9edf5; --muted: #95a0b6;
  --line: #262e3e; --accent: #5b8cff; --accent-text: #0a0f1d; --shadow-sm: 0 1px 2px rgba(0,0,0,.4);
  --shadow: 0 1px 2px rgba(0,0,0,.4), 0 10px 28px rgba(0,0,0,.35); --shadow-lg: 0 30px 70px rgba(0,0,0,.55);
  color-scheme: dark;
}
* { box-sizing: border-box; }
html, body { margin: 0; min-height: 100%; scroll-behavior: smooth; }
body { background: var(--bg); color: var(--text); font: 15px/1.55 var(--font); -webkit-font-smoothing: antialiased; }
#root { padding: 24px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; min-height: 100vh; }
::selection { background: color-mix(in srgb, var(--accent) 30%, transparent); }
h1.title { font-size: 30px; line-height: 1.15; margin: 0; font-weight: 750; letter-spacing: -.02em; }
h2.subtitle { font-size: 18px; line-height: 1.35; margin: 0; font-weight: 600; color: var(--muted); }
.heading { margin: 0; line-height: 1.25; letter-spacing: -.01em; }
h1.heading { font-size: 34px; } h2.heading { font-size: 26px; } h3.heading { font-size: 21px; } h4.heading { font-size: 18px; } h5.heading, h6.heading { font-size: 15px; }
p.text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
blockquote.quote { margin: 0; padding: 4px 0 4px 16px; border-left: 3px solid var(--accent); color: var(--muted); font-style: italic; }
pre.code { margin: 0; padding: 12px 14px; background: var(--surface-2); border: 1px solid var(--line); border-radius: 10px;
  font: 13.5px/1.55 ui-monospace, "Cascadia Code", Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
a.link { color: var(--accent); text-decoration: none; font-weight: 550; cursor: pointer; }
a.link:hover { text-decoration: underline; }
.column, .row, .box, .card, .center, .stack, .scroll, .grid, .section, .header, .footer, .nav, .sidebar { display: flex; gap: 12px; min-width: 0; }
.column, .box, .card, .scroll, .section, .sidebar { flex-direction: column; }
.row, .nav { flex-direction: row; align-items: center; flex-wrap: wrap; }
.header { flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap; }
.footer { flex-direction: column; align-items: center; text-align: center; color: var(--muted); font-size: 13.5px; padding: 24px 0; }
.nav { gap: 4px; }
.sidebar { width: 240px; flex: 0 0 auto; padding: 16px; background: var(--surface); border-right: 1px solid var(--line); gap: 4px; }
.center { flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.stack { display: grid; } .stack > * { grid-area: 1 / 1; }
.grid { display: grid; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px; box-shadow: var(--shadow); }
.scroll { overflow: auto; max-height: 320px; }
hr.divider { border: 0; border-top: 1px solid var(--line); margin: 4px 0; width: 100%; }
.badge { display: inline-flex; max-width: 100%; justify-self: start; width: fit-content; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12.5px;
  font-weight: 650; background: color-mix(in srgb, var(--accent) 14%, transparent); color: var(--accent); white-space: nowrap; }
.k-success.badge { background: color-mix(in srgb, var(--success) 15%, transparent); color: var(--success); }
.k-danger.badge { background: color-mix(in srgb, var(--danger) 15%, transparent); color: var(--danger); }
.k-warning.badge { background: color-mix(in srgb, var(--warning) 18%, transparent); color: var(--warning); }
.k-plain.badge { background: var(--surface-2); color: var(--muted); }
.k-outline.badge { background: transparent; color: var(--muted); border: 1px solid var(--line); }
.notice { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 12px; border: 1px solid; font-weight: 500;
  --tone: var(--accent); color: var(--tone); background: color-mix(in srgb, var(--tone) 9%, transparent); border-color: color-mix(in srgb, var(--tone) 28%, transparent); }
.notice.k-success { --tone: var(--success); } .notice.k-warning { --tone: var(--warning); } .notice.k-danger { --tone: var(--danger); }
.notice svg { flex: 0 0 auto; margin-top: 2px; }
.notice span { color: var(--text); }
.stat { display: flex; flex-direction: column; gap: 2px; padding: 18px 20px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow-sm); min-width: 0; }
.stat .l { font-size: 13px; color: var(--muted); font-weight: 600; }
.stat .v { font-size: 28px; font-weight: 750; letter-spacing: -.02em; line-height: 1.2; font-variant-numeric: tabular-nums; }
.stat .n { font-size: 13px; font-weight: 650; color: var(--muted); }
.stat .n.up { color: var(--success); } .stat .n.down { color: var(--danger); }
.avatar { width: 40px; height: 40px; border-radius: 50%; display: inline-grid; place-items: center; flex: 0 0 auto; overflow: hidden;
  background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 50%, #a855f7)); color: #fff; font-weight: 700; font-size: 15px; }
.avatar img { width: 100%; height: 100%; object-fit: cover; }
svg.icon { width: 1.25em; height: 1.25em; flex: 0 0 auto; vertical-align: -0.25em; }
.spinner { width: 28px; height: 28px; border-radius: 50%; border: 3px solid var(--line); border-top-color: var(--accent); animation: cb-spin .8s linear infinite; align-self: center; }
ul.list, ol.list { margin: 0; padding-left: 22px; display: flex; flex-direction: column; gap: 4px; }
button.btn { font: inherit; font-weight: 600; border: 1px solid transparent; border-radius: 10px; padding: 9px 16px; cursor: pointer;
  background: var(--accent); color: var(--accent-text); transition: transform .08s ease, filter .15s ease, background .15s ease, box-shadow .15s ease;
  max-width: 100%; justify-self: start; width: fit-content; white-space: nowrap; display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
.row > button.btn, .grid > button.btn, .nav > button.btn, .header > button.btn { align-self: auto; }
.center > .btn, .center > .badge, .center > .check, .center > .avatar { align-self: center; }
button.btn:hover { filter: brightness(1.08); box-shadow: 0 4px 14px color-mix(in srgb, var(--accent) 30%, transparent); }
button.btn:active { transform: translateY(1px) scale(.98); }
button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, a:focus-visible, summary:focus-visible { outline: 3px solid color-mix(in srgb, var(--accent) 40%, transparent); outline-offset: 2px; }
button.btn.k-secondary { background: var(--surface); color: var(--text); border-color: var(--line); }
button.btn.k-secondary:hover { background: var(--surface-2); filter: none; box-shadow: var(--shadow-sm); }
button.btn.k-ghost { background: transparent; color: var(--text); }
button.btn.k-ghost:hover { background: color-mix(in srgb, var(--text) 7%, transparent); filter: none; box-shadow: none; }
button.btn.k-link { background: transparent; color: var(--accent); padding: 4px 6px; }
button.btn.k-link:hover { text-decoration: underline; filter: none; box-shadow: none; }
button.btn.k-danger { background: var(--danger); color: #fff; } button.btn.k-success { background: var(--success); color: #fff; }
button.btn.k-gradient { background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 45%, #c026d3)); color: #fff; }
button.btn.k-big { padding: 13px 24px; font-size: 16px; border-radius: 12px; }
button.btn:disabled { opacity: .45; cursor: not-allowed; transform: none; filter: none; box-shadow: none; }
input.input, textarea.input, select.input { font: inherit; color: var(--text); background: var(--surface); border: 1px solid var(--line);
  border-radius: 10px; padding: 9px 12px; width: 100%; min-width: 0; transition: border-color .15s ease, box-shadow .15s ease; }
.row > input.input, .nav > input.input { flex: 1 1 160px; width: auto; }
.row > select.input { flex: 0 1 auto; width: auto; }
.row > .check, .row > .badge, .row > details.dropdown, .row > .avatar, .nav > .check { align-self: center; }
label.check span:empty { display: none; }
input.input:focus, textarea.input:focus, select.input:focus { border-color: var(--accent); outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
input.input[type=color] { padding: 3px; height: 40px; }
textarea.input { resize: vertical; }
input.input::placeholder, textarea.input::placeholder { color: currentColor; opacity: .5; }
label.check, .radio label { display: inline-flex; align-items: center; gap: 10px; cursor: pointer; user-select: none; max-width: 100%; justify-self: start; width: fit-content; }
label.check input, .radio input { width: 18px; height: 18px; accent-color: var(--accent); margin: 0; cursor: pointer; }
.radio { display: flex; flex-wrap: wrap; gap: 8px 18px; }
label.switch input { appearance: none; width: 40px; height: 22px; border-radius: 999px; background: var(--line); position: relative; transition: background .15s ease; }
label.switch input::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff;
  box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .15s ease; }
label.switch input:checked { background: var(--accent); }
label.switch input:checked::after { transform: translateX(18px); }
label.disabled { opacity: .5; cursor: not-allowed; }
.slider { display: flex; align-items: center; gap: 12px; width: 100%; flex: 1 1 160px; }
.slider input { flex: 1; accent-color: var(--accent); }
.slider span { min-width: 3ch; text-align: right; font-variant-numeric: tabular-nums; color: var(--muted); }
.tabs { display: inline-flex; gap: 4px; padding: 4px; background: var(--surface-2); border-radius: 12px; max-width: 100%; justify-self: start; width: fit-content; flex-wrap: wrap; }
.tabs button { font: inherit; font-weight: 600; border: 0; background: transparent; color: var(--muted); padding: 7px 14px; border-radius: 9px; cursor: pointer; transition: all .15s ease; }
.tabs button:hover { color: var(--text); }
.tabs button.on { background: var(--surface); color: var(--text); box-shadow: var(--shadow-sm); }
.tabs.k-underline { background: none; padding: 0; gap: 18px; border-bottom: 1px solid var(--line); border-radius: 0; align-self: stretch; }
.tabs.k-underline button { border-radius: 0; padding: 8px 2px; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.tabs.k-underline button.on { background: none; box-shadow: none; border-bottom-color: var(--accent); color: var(--accent); }
.tabs.k-sidebar { flex-direction: column; background: none; padding: 0; align-self: stretch; }
.tabs.k-sidebar button { text-align: left; }
.tabs.k-sidebar button.on { background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); box-shadow: none; }
.file { max-width: 100%; justify-self: start; width: fit-content; display: inline-flex; align-items: center; gap: 10px; }
.file input { display: none; }
.file small { color: var(--muted); }
details.dropdown { position: relative; max-width: 100%; justify-self: start; width: fit-content; }
details.dropdown summary { list-style: none; cursor: pointer; font-weight: 600; padding: 9px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); display: inline-flex; gap: 6px; align-items: center; user-select: none; }
details.dropdown summary::-webkit-details-marker { display: none; }
details.dropdown .menu { position: absolute; z-index: 30; top: calc(100% + 6px); left: 0; min-width: 200px; display: flex; flex-direction: column; gap: 2px; padding: 6px;
  background: var(--surface); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow-lg); animation: cb-pop .14s ease-out; }
details.dropdown .menu > .btn { align-self: stretch; justify-content: flex-start; background: transparent; color: var(--text); font-weight: 500; }
details.dropdown .menu > .btn:hover { background: var(--surface-2); box-shadow: none; filter: none; }
.backdrop { position: fixed; inset: 0; z-index: 40; background: rgba(8, 12, 20, .45); backdrop-filter: blur(3px); display: grid; place-items: center; padding: 20px; animation: cb-fade .15s ease-out; }
.dialog { background: var(--surface); border-radius: 18px; box-shadow: var(--shadow-lg); width: min(480px, 100%); max-height: calc(100vh - 40px); overflow: auto;
  padding: 22px; display: flex; flex-direction: column; gap: 14px; animation: cb-pop .18s ease-out; border: 1px solid var(--line); }
.dialog .dh { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dialog .dh h2 { margin: 0; font-size: 20px; }
.dialog .dh button { border: 0; background: transparent; color: var(--muted); cursor: pointer; border-radius: 8px; padding: 4px; display: grid; }
.dialog .dh button:hover { background: var(--surface-2); color: var(--text); }
.dialog .db { display: flex; flex-direction: column; gap: 12px; }
.progress { height: 10px; background: var(--surface-2); border-radius: 999px; overflow: hidden; width: 100%; }
.progress > div { height: 100%; background: var(--accent); border-radius: inherit; transition: width .3s ease; }
img.image { max-width: 100%; border-radius: 12px; display: block; }
video.video { max-width: 100%; border-radius: 12px; background: #000; }
iframe.embed { width: 100%; height: 400px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
table.table { border-collapse: separate; border-spacing: 0; width: 100%; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
table.table th, table.table td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--line); }
table.table th { font-size: 12px; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); background: var(--surface-2); }
table.table tr:last-child td { border-bottom: 0; }
table.table tbody tr:hover td { background: color-mix(in srgb, var(--accent) 4%, transparent); }
svg.canvas { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); max-width: 100%; height: auto; display: block; touch-action: none; user-select: none; }
svg.canvas text { font-family: var(--font); }
.chart { width: 100%; }
.chart svg { width: 100%; height: auto; display: block; overflow: visible; }
.chart text { font: 12px var(--font); fill: var(--muted); }
.chart .legend { display: flex; flex-wrap: wrap; gap: 6px 16px; justify-content: center; margin-top: 8px; font-size: 13px; color: var(--muted); }
.chart .legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; }
.md { display: flex; flex-direction: column; gap: 10px; }
.md > * { margin: 0; } .md h1 { font-size: 28px; } .md h2 { font-size: 22px; } .md h3 { font-size: 18px; }
.md code { font: 13px ui-monospace, "Cascadia Code", Consolas, monospace; background: var(--surface-2); padding: 2px 6px; border-radius: 6px; }
.md pre { background: var(--surface-2); border: 1px solid var(--line); padding: 12px 14px; border-radius: 10px; overflow: auto; }
.md pre code { background: none; padding: 0; }
.md blockquote { border-left: 3px solid var(--accent); padding-left: 14px; color: var(--muted); }
.md ul, .md ol { padding-left: 22px; } .md a { color: var(--accent); }
#toasts { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); display: flex; flex-direction: column; gap: 8px; align-items: center; z-index: 60; pointer-events: none; }
.toast { background: #151b27; color: #fff; padding: 10px 16px; border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,.28); font-weight: 550; animation: cb-pop .18s ease-out; max-width: 80vw; }
.toast.k-success { background: var(--success); } .toast.k-danger, .toast.k-error { background: var(--danger); } .toast.k-warning { background: var(--warning); }
#error { display: none; position: fixed; inset: auto 12px 12px 12px; max-height: 50vh; overflow: auto; z-index: 70; background: #2a1215; color: #ffd9d9;
  border: 1px solid #7a2a31; border-radius: 12px; padding: 14px 16px; font: 13px/1.5 ui-monospace, "Cascadia Code", Consolas, monospace; white-space: pre-wrap; box-shadow: 0 10px 30px rgba(0,0,0,.35); }
#error.show { display: block; }
#error b { display: block; font-family: var(--font); font-size: 14px; color: #fff; margin-bottom: 6px; }
.cb-state { transition: all .2s ease; }
.cb-reveal { opacity: 0; transform: translateY(28px); transition: opacity .7s ease, transform .7s cubic-bezier(.2,.7,.2,1); }
.cb-reveal.cb-in { opacity: 1; transform: none; }
[data-click] { cursor: pointer; }
@keyframes cb-fade { from { opacity: 0; } }
@keyframes cb-fade-up { from { opacity: 0; transform: translateY(24px); } }
@keyframes cb-fade-down { from { opacity: 0; transform: translateY(-24px); } }
@keyframes cb-slide-left { from { opacity: 0; transform: translateX(40px); } }
@keyframes cb-slide-right { from { opacity: 0; transform: translateX(-40px); } }
@keyframes cb-zoom { from { opacity: 0; transform: scale(.85); } }
@keyframes cb-pop { from { opacity: 0; transform: translateY(8px) scale(.96); } }
@keyframes cb-spin { to { transform: rotate(360deg); } }
@keyframes cb-pulse { 50% { transform: scale(1.06); opacity: .85; } }
@keyframes cb-bounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-12px); } }
@keyframes cb-float { 0%, 100% { transform: translate(0, 0); } 33% { transform: translate(14px, -18px); } 66% { transform: translate(-10px, 10px); } }
@keyframes cb-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@keyframes cb-glow { 50% { box-shadow: 0 0 28px color-mix(in srgb, var(--accent) 60%, transparent); } }
@keyframes cb-gradient { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
@keyframes cb-blink { 50% { opacity: 0; } }
body.console { background: #0b0f17; color: #dfe6f3; }
body.console #root { padding: 0; gap: 0; height: 100vh; }
.term { flex: 1; overflow: auto; padding: 18px 20px; font: 14px/1.55 ui-monospace, "Cascadia Code", Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.term-in { display: flex; align-items: center; gap: 10px; padding: 12px 20px; border-top: 1px solid #1f2735; background: #101622; font: 14px ui-monospace, "Cascadia Code", Consolas, monospace; }
.term-in span { color: #7ea6ff; white-space: pre; }
.term-in input { flex: 1; background: transparent; border: 0; outline: none; color: #fff; font: inherit; caret-color: #7ea6ff; }
.term-end { padding: 10px 20px; border-top: 1px solid #1f2735; color: #7b879c; font-size: 13px; background: #101622; }
@media (prefers-reduced-motion: reduce) { *, .cb-reveal { animation-duration: .01ms !important; transition-duration: .01ms !important; } }
`;

const SCRIPT = String.raw`
const ICONS = __ICONS__;
const root = document.getElementById('root');
const toastBox = document.getElementById('toasts');
const errorBox = document.getElementById('error');
const stateSheet = document.getElementById('state-css');
const userSheet = document.getElementById('user-css');
const SVG = 'http://www.w3.org/2000/svg';
const CONTAINERS = new Set(['column', 'row', 'box', 'card', 'grid', 'center', 'scroll', 'stack', 'section', 'header', 'footer', 'nav', 'sidebar', 'dropdown', 'dialog']);
const LIVE = new Set(['input', 'textarea', 'checkbox', 'switch', 'slider', 'select', 'radio', 'canvas', 'video', 'audio', 'embed', 'file_picker']);
const TAGS = { section: 'section', header: 'header', footer: 'footer', nav: 'nav', sidebar: 'aside' };
const LOOPING = new Set(['spin', 'pulse', 'bounce', 'float', 'glow', 'gradient', 'blink']);
const PALETTE = ['var(--accent)', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4', '#ec4899', '#84cc16'];
let tree = null;
// kept for the tab, so reloading the page doesn't run the same commands again
const remembered = (() => { try { return sessionStorage; } catch { return null; } })();
let lastCommand = Number(remembered?.getItem('cobalt-cmd')) || 0;
const shownToasts = new Set();
const stateRules = new Set();
const loadedFonts = new Set();

// One request at a time, so the program sees clicks and typing in the order they happened.
let postQueue = Promise.resolve();
const post = (path, body) => (postQueue = postQueue.then(() => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).catch(() => {}));
const send = (type, id, extra = {}) => post('event', { type, id, ...extra });
const make = (tag, cls) => { const el = document.createElement(tag); if (cls) el.className = cls; return el; };
const svgEl = (tag, attrs = {}) => { const el = document.createElementNS(SVG, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); return el; };
const kebab = (name) => name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()).replace(/^webkit-/, '-webkit-');
const cssText = (obj) => Object.entries(obj).map(([k, v]) => kebab(k) + ':' + v + ' !important').join(';');
const hash = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = (h * 33 ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
const escapeHtml = (t) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function icon(name) {
  const el = svgEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'icon', 'aria-hidden': 'true' });
  el.append(svgEl('path', { d: ICONS[name] || '' }));
  return el;
}

// Hover / press / focus styles become small CSS classes.
function stateClass(v) {
  if (!v.hv && !v.pr && !v.fc) return '';
  const name = 'cb-s' + hash(JSON.stringify([v.hv, v.pr, v.fc]));
  if (!stateRules.has(name)) {
    stateRules.add(name);
    let rules = '';
    if (v.hv) rules += '.' + name + ':hover{' + cssText(v.hv) + '}';
    if (v.pr) rules += '.' + name + ':active{' + cssText(v.pr) + '}';
    if (v.fc) rules += '.' + name + ':focus-within{' + cssText(v.fc) + '}';
    stateSheet.append(document.createTextNode(rules));
  }
  return name + ' cb-state';
}

function build(v) {
  let el;
  let base = v.t;
  switch (v.t) {
    case 'title': el = make('h1'); el.textContent = v.x; break;
    case 'subtitle': el = make('h2'); el.textContent = v.x; break;
    case 'heading': el = make('h' + v.lv); el.textContent = v.x; break;
    case 'text': el = make('p'); el.textContent = v.x; break;
    case 'quote': el = make('blockquote'); el.textContent = v.x; break;
    case 'code': el = make('pre'); el.textContent = v.x; break;
    case 'markdown': el = make('div'); base = 'md'; el.innerHTML = markdown(v.x); break;
    case 'html': el = make('div'); el.innerHTML = v.x; break;
    case 'badge': el = make('span'); base += ' k-' + v.k; el.textContent = v.x; break;
    case 'notice': {
      el = make('div'); base += ' k-' + v.k;
      const names = { success: 'check', warning: 'alert', danger: 'alert' };
      const text = make('span'); text.textContent = v.x;
      el.append(icon(names[v.k] || 'info'), text);
      break;
    }
    case 'stat': {
      el = make('div');
      const label = make('div', 'l'); label.textContent = v.x;
      const value = make('div', 'v'); value.textContent = v.val;
      el.append(label, value);
      if (v.note !== undefined) {
        const note = make('div', 'n' + (/^\+/.test(v.note) ? ' up' : /^[-−]/.test(v.note) ? ' down' : ''));
        note.textContent = v.note; el.append(note);
      }
      break;
    }
    case 'link':
      el = make('a'); el.textContent = v.x; el.href = v.url;
      if (v.url.startsWith('#')) el.onclick = (e) => { e.preventDefault(); document.getElementById(v.url.slice(1))?.scrollIntoView({ behavior: 'smooth' }); };
      else { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
      break;
    case 'image': el = make('img'); el.src = v.src; el.alt = v.alt; el.loading = 'lazy'; break;
    case 'avatar':
      el = make('div');
      if (v.src) { const img = make('img'); img.src = v.src; img.alt = ''; el.append(img); } else el.textContent = v.x;
      break;
    case 'icon': el = icon(v.n); base = 'icon'; break;
    case 'video': case 'audio':
      el = make(v.t); el.src = v.src; el.controls = v.ctl; el.autoplay = v.auto; el.loop = v.loop; el.muted = v.mute; el.preload = 'metadata';
      break;
    case 'embed':
      el = make('iframe'); el.src = v.url; el.loading = 'lazy';
      el.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-forms');
      el.referrerPolicy = 'no-referrer';
      break;
    case 'spinner': el = make('div'); el.setAttribute('role', 'status'); el.setAttribute('aria-label', 'Loading'); break;
    case 'space': el = make('div'); base = ''; el.style.flex = '0 0 ' + (v.size ?? 16) + 'px'; break;
    case 'divider': el = make('hr'); break;
    case 'list':
      el = make(v.num ? 'ol' : 'ul');
      for (const item of v.items) { const li = make('li'); li.textContent = item; el.append(li); }
      break;
    case 'table': el = make('table'); break;
    case 'progress': el = make('div'); break;
    case 'button':
      el = make('button'); base = 'btn k-' + v.k.split(' ').join(' k-'); el.type = 'button';
      el.onclick = () => send('click', el._v.id);
      break;
    case 'input': case 'textarea':
      el = make(v.t === 'input' ? 'input' : 'textarea'); base = 'input';
      el._pending = [];
      el.oninput = () => { el._pending.push(el.value); send('change', el._v.id, { value: el.value }); };
      el.onkeydown = (e) => { if (e.key === 'Enter' && el._v.enter && v.t === 'input') send('enter', el._v.id, { value: el.value }); };
      break;
    case 'checkbox': case 'switch': {
      el = make('label'); base = 'check' + (v.t === 'switch' ? ' switch' : '');
      const box = make('input'); box.type = 'checkbox'; box.setAttribute('role', v.t === 'switch' ? 'switch' : 'checkbox');
      box.onchange = () => send('change', el._v.id, { value: box.checked });
      el.append(box, make('span'));
      break;
    }
    case 'slider': {
      el = make('div');
      const range = make('input'); range.type = 'range';
      range.oninput = () => { el.lastChild.textContent = range.value; send('change', el._v.id, { value: Number(range.value) }); };
      el.append(range, make('span'));
      break;
    }
    case 'select':
      el = make('select'); base = 'input';
      el.onchange = () => send('change', el._v.id, { value: el.value });
      break;
    case 'radio': el = make('div'); el.setAttribute('role', 'radiogroup'); break;
    case 'tabs':
      el = make('div'); base += ' k-' + v.k; el.setAttribute('role', 'tablist');
      v.opts.forEach((opt) => {
        const b = make('button'); b.type = 'button'; b.textContent = opt; b.setAttribute('role', 'tab');
        b.onclick = () => send('change', el._v.id, { value: opt });
        el.append(b);
      });
      break;
    case 'file_picker': {
      el = make('label'); base = 'file';
      const input = make('input'); input.type = 'file';
      const button = make('span', 'btn k-secondary'); button.style.cssText = 'display:inline-flex;padding:9px 16px;border:1px solid var(--line);border-radius:10px;font-weight:600;cursor:pointer;background:var(--surface)';
      button.append(icon('upload'), document.createTextNode(' ' + v.x));
      input.onchange = () => readFile(input.files[0], el);
      el.append(input, button, make('small'));
      break;
    }
    case 'chart': el = make('div'); break;
    case 'canvas':
      el = svgEl('svg'); base = 'canvas';
      el.onclick = (e) => { if (el._v.id !== undefined) send('click', el._v.id, point(el, e)); };
      el.onpointermove = (e) => {
        if (!el._v.mv || el._moving) return;
        el._moving = true;
        requestAnimationFrame(() => { el._moving = false; send('move', el._v.id, point(el, e)); });
      };
      break;
    case 'dropdown': {
      el = make('details');
      const summary = make('summary'); summary.append(document.createTextNode(v.x), icon('chevron_down'));
      el._kids = make('div', 'menu');
      el._kids.onclick = (e) => { if (e.target.closest('button')) el.open = false; };
      el.append(summary, el._kids);
      break;
    }
    case 'dialog': {
      el = make('div'); base = 'backdrop';
      const box = make('div', 'dialog'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
      const head = make('div', 'dh');
      if (v.x !== undefined) { const h = make('h2'); h.textContent = v.x; head.append(h); } else head.append(make('span'));
      if (v.id !== undefined) {
        const close = make('button'); close.type = 'button'; close.setAttribute('aria-label', 'Close'); close.append(icon('close'));
        close.onclick = () => send('close', el._v.id);
        head.append(close);
        el.onclick = (e) => { if (e.target === el) send('close', el._v.id); };
      }
      el._kids = make('div', 'db');
      box.append(head, el._kids);
      el.append(box);
      break;
    }
    default:
      el = make(TAGS[v.t] || 'div');
  }
  el._t = v.t;
  el._base = base;
  if (v.ck !== undefined) { el.dataset.click = ''; el.addEventListener('click', (e) => { if (!e.target.closest('button, a, input, select, textarea, label') || e.target === el) send('click', el._v.ck); }); }
  update(el, v, true);
  return el;
}

const point = (el, e) => {
  const box = el.getBoundingClientRect();
  return { x: Math.round((e.clientX - box.left) * el._v.w / box.width), y: Math.round((e.clientY - box.top) * el._v.h / box.height) };
};

function readFile(file, el) {
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) { toast({ id: 'big' + Date.now(), text: 'That file is bigger than 8 MB', kind: 'danger' }); return; }
  const reader = new FileReader();
  const asText = /^text\/|json|xml|csv|javascript/.test(file.type) || /\.(txt|md|csv|json|cbt|log|html|css|js)$/i.test(file.name);
  reader.onload = () => {
    el.lastChild.textContent = file.name;
    const value = { name: file.name, size: file.size, type: file.type || 'unknown' };
    value[asText ? 'text' : 'data'] = reader.result;
    send('change', el._v.id, { value });
  };
  if (asText) reader.readAsText(file); else reader.readAsDataURL(file);
}

function applyCommon(el, v) {
  if (v.t !== 'canvas' && v.t !== 'icon') el.style.cssText = '';
  if (v.t === 'space') el.style.flex = '0 0 ' + (v.size ?? 16) + 'px';
  Object.assign(el.style, v.s || {});
  const classes = [el._base, v.cls, stateClass(v), v.rv ? 'cb-reveal' : '', el.classList.contains('cb-in') ? 'cb-in' : ''].filter(Boolean).join(' ');
  if (el instanceof SVGElement) el.setAttribute('class', classes); else el.className = classes;
  if (v.key) el.id = v.key; else el.removeAttribute('id');
  if (v.tip) el.title = v.tip; else el.removeAttribute('title');
  if (v.an) {
    const loop = LOOPING.has(v.an);
    el.style.animation = 'cb-' + v.an + ' ' + (v.du ?? (loop ? (v.an === 'float' ? 8 : v.an === 'gradient' ? 6 : 1.4) : 0.6)) + 's ' + (loop ? 'ease-in-out' : 'cubic-bezier(.2,.7,.2,1)') + ' ' + (v.dl ?? 0) + 's ' + (loop ? 'infinite' : '1') + ' both';
    if (v.an === 'gradient') el.style.backgroundSize = '200% 200%';
  } else if (v.rv && v.dl) el.style.transitionDelay = v.dl + 's';
  if (v.rv && !el.classList.contains('cb-in')) revealer.observe(el);
}

function update(el, v, fresh = false) {
  const key = JSON.stringify(v);
  if (el._key === key) return el;
  if (!fresh && !CONTAINERS.has(v.t) && !LIVE.has(v.t) && v.t !== 'tabs') {
    const next = build(v);
    if (el._v?.an === v.an && v.an && !LOOPING.has(v.an)) next.style.animation = 'none'; // don't replay entrance animations on every change
    if (el.classList.contains('cb-in')) next.classList.add('cb-in');
    el.replaceWith(next);
    return next;
  }
  el._key = key;
  el._v = v;
  applyCommon(el, v);
  switch (v.t) {
    case 'input': case 'textarea':
      if (v.type && el.type !== v.type) el.type = v.type;
      if (v.rows) el.rows = v.rows;
      el.placeholder = v.ph; el.disabled = v.off;
      syncText(el, v.v);
      break;
    case 'checkbox': case 'switch':
      el.firstChild.checked = v.v; el.firstChild.disabled = v.off;
      el.classList.toggle('disabled', v.off);
      el.lastChild.textContent = v.x;
      break;
    case 'slider': {
      const range = el.firstChild;
      range.min = v.min; range.max = v.max; range.step = v.step; range.disabled = v.off;
      if (document.activeElement !== range) range.value = v.v;
      el.lastChild.textContent = range.value;
      break;
    }
    case 'select':
      if (el.dataset.opts !== JSON.stringify(v.opts)) {
        el.replaceChildren(...v.opts.map((o) => { const opt = make('option'); opt.value = o; opt.textContent = o; return opt; }));
        el.dataset.opts = JSON.stringify(v.opts);
      }
      el.value = v.v; el.disabled = v.off;
      break;
    case 'radio':
      if (el.dataset.opts !== JSON.stringify(v.opts)) {
        el.replaceChildren(...v.opts.map((o) => {
          const label = make('label'); const input = make('input'); input.type = 'radio'; input.name = 'r' + Math.random().toString(36).slice(2); input.value = o;
          input.onchange = () => send('change', el._v.id, { value: o });
          const span = make('span'); span.textContent = o; label.append(input, span); return label;
        }));
        el.dataset.opts = JSON.stringify(v.opts);
        const group = 'r' + Math.random().toString(36).slice(2);
        el.querySelectorAll('input').forEach((input) => { input.name = group; });
      }
      el.querySelectorAll('input').forEach((input) => { input.checked = input.value === v.v; input.disabled = v.off; });
      break;
    case 'tabs':
      if (el.children.length !== v.opts.length || [...el.children].some((b, i) => b.textContent !== v.opts[i])) return el.replaceWith(build({ ...v })), el;
      [...el.children].forEach((b) => { const on = b.textContent === v.v; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      break;
    case 'file_picker':
      if (v.v !== undefined) el.lastChild.textContent = v.v;
      el.querySelector('input').accept = v.accept;
      break;
    case 'button':
      el.replaceChildren();
      if (v.ic) el.append(icon(v.ic));
      el.append(document.createTextNode(v.x));
      el.disabled = v.off;
      break;
    case 'progress': {
      const bar = make('div'); bar.style.width = v.pct + '%'; if (v.bar) bar.style.background = v.bar;
      el.replaceChildren(bar);
      break;
    }
    case 'table': {
      el.replaceChildren();
      if (v.head) { const head = el.createTHead().insertRow(); for (const h of v.head) { const th = make('th'); th.textContent = h; head.append(th); } }
      const body = el.createTBody();
      for (const row of v.rows) { const tr = body.insertRow(); for (const cell of row) tr.insertCell().textContent = cell; }
      break;
    }
    case 'chart': el.replaceChildren(...chart(v)); break;
    case 'canvas':
      el.setAttribute('viewBox', '0 0 ' + v.w + ' ' + v.h);
      el.setAttribute('width', v.w); el.setAttribute('height', v.h);
      el.replaceChildren(...v.c.map(shape));
      break;
    case 'video': case 'audio':
      if (el.getAttribute('src') !== v.src) el.src = v.src;
      el.controls = v.ctl; el.loop = v.loop; el.muted = v.mute;
      break;
    case 'embed': if (el.getAttribute('src') !== v.url) el.src = v.url; break;
    case 'dropdown': el.firstChild.firstChild.textContent = v.x; sync(el._kids, v.c); break;
    case 'dialog': sync(el._kids, v.c); break;
    default:
      if (CONTAINERS.has(v.t)) sync(el, v.c);
  }
  return el;
}

// Keeps what the person is typing, but still shows changes the program makes (like clearing the box).
function syncText(el, value) {
  const pending = el._pending;
  const index = pending.indexOf(value);
  if (index >= 0) { pending.splice(0, index + 1); el._echo = value; return; }
  if (pending.length && value === el._echo) return;
  pending.length = 0;
  el._echo = value;
  if (el.value !== value) el.value = value;
}

function shape(v) {
  const tags = { circle: 'circle', ellipse: 'ellipse', rect: 'rect', line: 'line', polygon: 'polygon', label: 'text', path: 'path', sprite: 'image' };
  const el = svgEl(tags[v.t]);
  const set = (names) => names.forEach((name, i) => el.setAttribute(name, v.n[i]));
  if (v.t === 'circle') set(['cx', 'cy', 'r']);
  else if (v.t === 'ellipse') set(['cx', 'cy', 'rx', 'ry']);
  else if (v.t === 'rect') { set(['x', 'y', 'width', 'height']); if (v.rx) el.setAttribute('rx', v.rx); }
  else if (v.t === 'line') set(['x1', 'y1', 'x2', 'y2']);
  else if (v.t === 'polygon') el.setAttribute('points', v.pts);
  else if (v.t === 'path') el.setAttribute('d', v.d);
  else if (v.t === 'sprite') { el.setAttribute('href', v.src); set(['x', 'y', 'width', 'height']); el.setAttribute('preserveAspectRatio', 'none'); }
  else { el.setAttribute('x', v.x); el.setAttribute('y', v.y); el.textContent = v.x2; el.setAttribute('dominant-baseline', 'middle'); el.setAttribute('text-anchor', 'middle'); }
  if (v.t !== 'sprite') el.style.fill = v.t === 'label' && !v.fill ? 'var(--text)' : v.fill ?? 'none';
  if (v.stroke) el.style.stroke = v.stroke;
  if (v.sw !== undefined) el.style.strokeWidth = v.sw; else if (v.t === 'line') el.style.strokeWidth = 2;
  if (v.op !== undefined) el.style.opacity = v.op;
  if (v.fs) el.style.fontSize = v.fs + 'px';
  if (v.b) el.style.fontWeight = '700';
  if (v.font) el.style.fontFamily = v.font;
  if (v.rot) { el.style.transformBox = 'fill-box'; el.style.transformOrigin = 'center'; el.style.transform = 'rotate(' + v.rot + 'deg)'; }
  return el;
}

function chart(v) {
  const colors = v.colors || PALETTE;
  const W = 600, H = 260, pad = { l: 40, r: 12, t: 16, b: 30 };
  const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img' });
  const legend = make('div', 'legend');
  const fmt = (n) => Math.abs(n) >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(n * 100) / 100);
  const tip = (el, text) => { const t = svgEl('title'); t.textContent = text; el.append(t); return el; };
  if (v.kind === 'pie' || v.kind === 'donut') {
    const total = v.values.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = W / 2, cy = H / 2, r = H / 2 - 10, inner = v.kind === 'donut' ? r * 0.6 : 0;
    let angle = -Math.PI / 2;
    v.values.forEach((value, i) => {
      const slice = Math.max(0, value) / total * Math.PI * 2;
      const end = angle + slice - (slice >= Math.PI * 2 ? 0.0001 : 0);
      const large = slice > Math.PI ? 1 : 0;
      const p = (rad, a) => (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy + rad * Math.sin(a)).toFixed(2);
      const d = inner
        ? 'M' + p(r, angle) + 'A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + p(r, end) + 'L' + p(inner, end) + 'A' + inner + ' ' + inner + ' 0 ' + large + ' 0 ' + p(inner, angle) + 'Z'
        : 'M' + cx + ' ' + cy + 'L' + p(r, angle) + 'A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + p(r, end) + 'Z';
      const path = svgEl('path', { d }); path.style.fill = colors[i % colors.length]; path.style.stroke = 'var(--surface)'; path.style.strokeWidth = 2;
      svg.append(tip(path, v.labels[i] + ': ' + value));
      angle += slice;
      const item = make('span'); const dot = make('i'); dot.style.background = colors[i % colors.length];
      item.append(dot, document.createTextNode(v.labels[i] + ' (' + Math.round(Math.max(0, value) / total * 100) + '%)'));
      legend.append(item);
    });
    return [svg, legend];
  }
  const rawMax = Math.max(...v.values, 0), rawMin = Math.min(...v.values, 0);
  const rough = (rawMax - rawMin || 1) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const tick = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= rough);
  const max = Math.ceil(rawMax / tick) * tick, min = Math.floor(rawMin / tick) * tick;
  const span = max - min || 1;
  const x0 = pad.l, x1 = W - pad.r, y0 = pad.t, y1 = H - pad.b;
  const y = (value) => y1 - (value - min) / span * (y1 - y0);
  for (let value = min; value <= max + tick / 1000; value += tick) {
    const yy = y(value);
    const line = svgEl('line', { x1: x0, x2: x1, y1: yy, y2: yy }); line.style.stroke = 'var(--line)';
    const label = svgEl('text', { x: x0 - 8, y: yy, 'text-anchor': 'end', 'dominant-baseline': 'middle' }); label.textContent = fmt(value);
    svg.append(line, label);
  }
  const n = v.values.length || 1;
  const step = (x1 - x0) / n;
  const color = colors[0];
  if (v.kind === 'bar') {
    v.values.forEach((value, i) => {
      const w = Math.max(2, step * 0.62), x = x0 + step * i + (step - w) / 2;
      const top = Math.min(y(value), y(0)), h = Math.abs(y(value) - y(0));
      const bar = svgEl('rect', { x, y: top, width: w, height: Math.max(1, h), rx: Math.min(6, w / 4) }); bar.style.fill = colors[v.colors ? i % colors.length : 0];
      svg.append(tip(bar, v.labels[i] + ': ' + value));
    });
  } else {
    const pts = v.values.map((value, i) => [x0 + step * i + step / 2, y(value)]);
    if (v.kind === 'area') {
      const area = svgEl('polygon', { points: [[pts[0][0], y(Math.max(min, 0))], ...pts, [pts[pts.length - 1][0], y(Math.max(min, 0))]].map((p) => p.join(',')).join(' ') });
      area.style.fill = color; area.style.opacity = 0.18; svg.append(area);
    }
    const line = svgEl('polyline', { points: pts.map((p) => p.join(',')).join(' ') });
    line.style.fill = 'none'; line.style.stroke = color; line.style.strokeWidth = 3; line.style.strokeLinejoin = 'round'; line.style.strokeLinecap = 'round';
    svg.append(line);
    pts.forEach((p, i) => { const dot = svgEl('circle', { cx: p[0], cy: p[1], r: 4 }); dot.style.fill = 'var(--surface)'; dot.style.stroke = color; dot.style.strokeWidth = 2.5; svg.append(tip(dot, v.labels[i] + ': ' + v.values[i])); });
  }
  const every = Math.ceil(n / 12);
  v.labels.forEach((label, i) => {
    if (i % every) return;
    const t = svgEl('text', { x: x0 + step * i + step / 2, y: H - 8, 'text-anchor': 'middle' }); t.textContent = label; svg.append(t);
  });
  return [svg];
}

function markdown(source) {
  const inline = (t) => escapeHtml(t)
    .replace(/\x60([^\x60]+)\x60/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|#)[^)\s]+)\)/g, (m, text, url) => '<a href="' + url + '"' + (url[0] === '#' ? '' : ' target="_blank" rel="noopener noreferrer"') + '>' + text + '</a>');
  const out = [];
  const lines = source.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\x60\x60\x60/.test(line)) {
      const code = [];
      while (++i < lines.length && !/^\x60\x60\x60/.test(lines[i])) code.push(lines[i]);
      out.push('<pre><code>' + escapeHtml(code.join('\n')) + '</code></pre>');
    } else if (/^#{1,6} /.test(line)) {
      const level = line.match(/^#+/)[0].length;
      out.push('<h' + level + '>' + inline(line.slice(level + 1)) + '</h' + level + '>');
    } else if (/^\s*([-*]|\d+\.) /.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i])) items.push('<li>' + inline(lines[i++].replace(/^\s*([-*]|\d+\.) /, '')) + '</li>');
      i--;
      out.push((ordered ? '<ol>' : '<ul>') + items.join('') + (ordered ? '</ol>' : '</ul>'));
    } else if (/^> ?/.test(line)) {
      out.push('<blockquote>' + inline(line.replace(/^> ?/, '')) + '</blockquote>');
    } else if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      out.push('<hr>');
    } else if (line.trim()) {
      const para = [line];
      while (i + 1 < lines.length && lines[i + 1].trim() && !/^(#{1,6} |\s*([-*]|\d+\.) |> ?|\x60\x60\x60)/.test(lines[i + 1])) para.push(lines[++i]);
      out.push('<p>' + inline(para.join(' ')) + '</p>');
    }
  }
  return out.join('');
}

function sync(parent, list) {
  list.forEach((v, i) => {
    const existing = parent.children[i];
    if (!existing) parent.append(build(v));
    else if (existing._t !== v.t) existing.replaceWith(build(v));
    else update(existing, v);
  });
  while (parent.children.length > list.length) parent.lastChild.remove();
}

const revealer = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('cb-in'); revealer.unobserve(entry.target); }
}, { threshold: 0.12 });

function draw(next) {
  const wasConsole = tree?.mode === 'console';
  tree = next;
  document.title = next.title;
  document.body.classList.toggle('dark', next.theme === 'dark');
  document.body.classList.toggle('console', next.mode === 'console');
  if (next.mode === 'console') drawConsole(next, wasConsole);
  else {
    if (wasConsole) root.replaceChildren();
    root.style.cssText = '';
    if (next.max_width) root.style.maxWidth = next.max_width;
    if (next.padding) root.style.padding = next.padding;
    if (next.gap) root.style.gap = next.gap;
    for (const [name, value] of [['--accent', next.accent], ['--bg', next.background], ['--font', next.font]]) {
      if (value) document.body.style.setProperty(name, value); else document.body.style.removeProperty(name);
    }
    for (const family of next.fonts || []) {
      if (loadedFonts.has(family)) continue;
      loadedFonts.add(family);
      const link = make('link'); link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(family) + ':wght@300;400;500;600;700;800;900&display=swap';
      document.head.append(link);
    }
    if (userSheet.textContent !== next.css) userSheet.textContent = next.css;
    sync(root, next.root);
    for (const t of next.toasts) toast(t);
    for (const command of next.cmds || []) run(command);
  }
  if (next.error) { errorBox.innerHTML = '<b>Your program hit a problem</b>'; errorBox.append(next.error); errorBox.classList.add('show'); }
  else errorBox.classList.remove('show');
}

function drawConsole(next, wasConsole) {
  if (!wasConsole) root.replaceChildren(make('div', 'term'), make('div'));
  const term = root.firstChild;
  const nearBottom = term.scrollHeight - term.scrollTop - term.clientHeight < 40;
  term.textContent = next.lines.join('\n');
  if (nearBottom) term.scrollTop = term.scrollHeight;
  const footer = root.lastChild;
  if (next.prompt !== null) {
    if (footer.className !== 'term-in') {
      footer.className = 'term-in';
      const label = make('span'); const box = make('input');
      box.spellcheck = false;
      box.onkeydown = (e) => { if (e.key === 'Enter' && !e.repeat) { post('input', { text: box.value, id: tree.promptId }); box.value = ''; } };
      footer.replaceChildren(label, box);
      setTimeout(() => box.focus(), 0);
    }
    footer.firstChild.textContent = next.prompt || '>';
  } else if (next.finished) {
    footer.className = 'term-end';
    footer.textContent = next.error ? 'Program stopped with an error. Close this window when you are done.' : 'Program finished. Close this window when you are done.';
  } else {
    footer.className = '';
    footer.replaceChildren();
  }
}

function toast(t) {
  if (shownToasts.has(t.id)) return;
  shownToasts.add(t.id);
  const el = make('div', 'toast k-' + t.kind); el.textContent = t.text; el.setAttribute('role', 'status');
  toastBox.append(el);
  setTimeout(() => el.remove(), 3500);
}

// Things the program asks the window to do: scroll, copy, speak, play a sound, confetti...
let audio;
function run(command) {
  if (command.id <= lastCommand) return;
  lastCommand = command.id;
  try { remembered?.setItem('cobalt-cmd', String(lastCommand)); } catch { /* storage full or blocked */ }
  const arg = command.arg;
  switch (command.do) {
    case 'scroll_to': document.getElementById(arg)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
    case 'focus': document.getElementById(arg)?.querySelector?.('input, textarea, select, button')?.focus() ?? document.getElementById(arg)?.focus(); break;
    case 'copy': navigator.clipboard?.writeText(arg).catch(() => {}); break;
    case 'speak': speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(arg)); break;
    case 'open_url': window.open(arg, '_blank', 'noopener'); break;
    case 'sound': new Audio(arg).play().catch(() => {}); break;
    case 'beep': {
      audio ??= new AudioContext();
      const osc = audio.createOscillator(); const gain = audio.createGain();
      osc.frequency.value = arg; osc.type = 'sine';
      gain.gain.setValueAtTime(0.18, audio.currentTime); gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.25);
      osc.connect(gain).connect(audio.destination); osc.start(); osc.stop(audio.currentTime + 0.25);
      break;
    }
    case 'confetti': confetti(); break;
  }
}

function confetti() {
  const canvas = make('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:80';
  canvas.width = innerWidth; canvas.height = innerHeight;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const colors = ['#2456e6', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4', '#ec4899'];
  const bits = Array.from({ length: 160 }, () => ({ x: innerWidth / 2, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 16, vy: Math.random() * -14 - 4,
    s: Math.random() * 7 + 4, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: colors[Math.floor(Math.random() * colors.length)] }));
  const start = performance.now();
  (function frame(now) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const b of bits) {
      b.vy += 0.35; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore();
    }
    if (now - start < 3200) requestAnimationFrame(frame); else canvas.remove();
  })(start);
}

const KEY_NAMES = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ' ': 'space' };
const keyName = (e) => KEY_NAMES[e.key] ?? e.key.toLowerCase();
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const dialogs = document.querySelectorAll('.backdrop');
    const top = dialogs[dialogs.length - 1];
    if (top?._v?.id !== undefined) { send('close', top._v.id); return; }
  }
  if (!tree?.keys || e.target.closest('input, textarea, select')) return;
  if (KEY_NAMES[e.key]) e.preventDefault();
  post('event', { type: 'key', key: keyName(e) });
});
document.addEventListener('keyup', (e) => {
  if (!tree?.keys || e.target.closest('input, textarea, select')) return;
  post('event', { type: 'keyup', key: keyName(e) });
});
window.addEventListener('blur', () => { if (tree?.keys) for (const key of ['left', 'right', 'up', 'down', 'space']) post('event', { type: 'keyup', key }); });

new EventSource('events').onmessage = (message) => draw(JSON.parse(message.data));
`;

export function clientHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cobalt</title>
<link rel="icon" href="logo.svg" type="image/svg+xml">
<style>${CSS}</style>
<style id="state-css"></style>
<style id="user-css"></style>
</head>
<body>
<main id="root"></main>
<div id="toasts" aria-live="polite"></div>
<div id="error" role="alert"></div>
<script>${SCRIPT.replace('__ICONS__', JSON.stringify(ICONS))}</script>
</body>
</html>`;
}
