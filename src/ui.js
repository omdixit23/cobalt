// Cobalt apps: the building blocks (text, button, row...), styles, events and timers.
// The `app { }` block is re-run after every change, producing a fresh tree that the window draws.
import path from 'node:path';
import { Binding, BuiltinError, CobaltFunction, Builtin, stringify, isTruthy, fromPlain } from './values.js';
import { defineBuiltin, programFile } from './builtins.js';
import { hintForName, formatError, toFriendlyError } from './errors.js';
import { ICONS } from './icons.js';

const MAX_CONSOLE_LINES = 2000;
const TOAST_LIFETIME_MS = 4000;
const MIN_TIMER_SECONDS = 0.016; // about 60 updates per second

// ---------- styles ----------
const FONTS = {
  mono: 'ui-monospace, "Cascadia Code", Consolas, monospace',
  serif: 'Georgia, "Times New Roman", serif',
  sans: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  round: '"Segoe UI Rounded", "Nunito", "Segoe UI", system-ui, sans-serif',
  display: '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif',
};
const FLEX_POSITIONS = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', between: 'space-between', around: 'space-around', evenly: 'space-evenly' };
const UNITLESS = new Set(['opacity', 'zIndex', 'fontWeight', 'lineHeight', 'flex', 'flexGrow', 'flexShrink', 'order', 'scale', 'zoom', 'aspectRatio', 'columnCount']);
const SHADOWS = { true: 'var(--shadow)', small: 'var(--shadow-sm)', big: 'var(--shadow-lg)', glow: '0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent), 0 8px 32px color-mix(in srgb, var(--accent) 45%, transparent)' };
const ANIMATIONS = ['fade', 'fade-up', 'fade-down', 'slide-left', 'slide-right', 'zoom', 'pop', 'spin', 'pulse', 'bounce', 'float', 'shake', 'glow', 'gradient', 'blink'];
const TEXTY = new Set(['title', 'subtitle', 'text', 'heading', 'link', 'quote']);

// Style names Cobalt understands directly on any block, like text("Hi", color: "red", size: 20).
const STYLE_NAMES = [
  'color', 'background', 'bg', 'size', 'bold', 'italic', 'underline', 'weight', 'spacing', 'leading', 'align', 'justify',
  'padding', 'margin', 'gap', 'width', 'height', 'min_width', 'max_width', 'min_height', 'max_height', 'radius', 'border',
  'shadow', 'opacity', 'font', 'grow', 'wrap', 'hidden', 'position', 'top', 'left', 'right', 'bottom', 'z', 'cursor',
  'overflow', 'blur', 'backdrop', 'rotate', 'scale', 'gradient', 'transition', 'self', 'display', 'uppercase',
];
// Options every block takes on top of its own.
const COMMON = [...STYLE_NAMES, 'style', 'hover', 'press', 'focus', 'animate', 'reveal', 'delay', 'duration', 'id', 'class', 'tooltip', 'click'];

function cssValue(name, value) {
  if (typeof value === 'number') return UNITLESS.has(name) ? String(value) : `${value}px`;
  if (typeof value !== 'string' || value.length > 600 || /[;{}<]/.test(value)) {
    throw new BuiltinError(`\`${name}\` got a value it can't use: ${stringify(value, true)}`);
  }
  return value;
}
const camel = (name) => name.replace(/[-_]([a-z])/g, (_, letter) => letter.toUpperCase());

// Turns Cobalt style options into CSS. kind is the block type (some names mean different things on containers).
function toCss(kind, entries) {
  const css = {};
  const transforms = [];
  const isContainer = CONTAINERS.has(kind);
  for (const [key, value] of entries) {
    switch (key) {
      case 'color': css.color = cssValue(key, value); break;
      case 'background': case 'bg': css.background = cssValue(key, value); break;
      case 'size': css.fontSize = cssValue(key, value); break;
      case 'bold': css.fontWeight = isTruthy(value) ? '700' : '400'; break;
      case 'italic': css.fontStyle = isTruthy(value) ? 'italic' : 'normal'; break;
      case 'underline': css.textDecoration = isTruthy(value) ? 'underline' : 'none'; break;
      case 'uppercase': css.textTransform = isTruthy(value) ? 'uppercase' : 'none'; break;
      case 'weight': css.fontWeight = cssValue('fontWeight', value); break;
      case 'spacing': css.letterSpacing = cssValue(key, value); break;
      case 'leading': css.lineHeight = cssValue('lineHeight', value); break;
      case 'align':
        if (isContainer) css.alignItems = FLEX_POSITIONS[value] ?? cssValue(key, value);
        else css.textAlign = cssValue(key, value);
        break;
      case 'justify': css.justifyContent = FLEX_POSITIONS[value] ?? cssValue(key, value); break;
      case 'self': css.alignSelf = FLEX_POSITIONS[value] ?? cssValue(key, value); break;
      case 'padding': case 'margin': case 'gap': case 'width': case 'height': case 'top': case 'left': case 'right': case 'bottom':
      case 'cursor': case 'overflow': case 'position': case 'display': case 'transition':
        css[key] = key === 'transition' && value === true ? 'all .25s ease' : cssValue(key, value);
        break;
      case 'min_width': case 'max_width': case 'min_height': case 'max_height': css[camel(key)] = cssValue(key, value); break;
      case 'radius': css.borderRadius = cssValue(key, value); break;
      case 'border':
        if (value === true) css.border = '1px solid var(--line)';
        else if (value === false) css.border = 'none';
        else if (typeof value === 'number') css.border = `${value}px solid var(--line)`;
        else css.border = /\s/.test(value) ? cssValue(key, value) : `1px solid ${cssValue(key, value)}`;
        break;
      case 'shadow': css.boxShadow = value === false ? 'none' : SHADOWS[String(value)] ?? cssValue(key, value); break;
      case 'opacity': css.opacity = String(Math.min(1, Math.max(0, Number(value)))); break;
      case 'font': css.fontFamily = FONTS[value] ?? cssValue(key, value); break;
      case 'grow': if (value !== false) css.flex = typeof value === 'number' ? `${value} 1 0` : '1 1 0'; break;
      case 'wrap': css.flexWrap = isTruthy(value) ? 'wrap' : 'nowrap'; break;
      case 'hidden': if (isTruthy(value)) css.display = 'none'; break;
      case 'z': css.zIndex = String(Number(value) || 0); break;
      case 'blur': css.filter = `blur(${Number(value)}px)`; break;
      case 'backdrop': css.backdropFilter = `blur(${Number(value)}px) saturate(1.4)`; break;
      case 'rotate': transforms.push(`rotate(${Number(value)}deg)`); break;
      case 'scale': transforms.push(`scale(${Number(value)})`); break;
      case 'gradient': {
        const gradient = /gradient\(/.test(value) ? cssValue(key, value) : `linear-gradient(${cssValue(key, value)})`;
        if (TEXTY.has(kind)) Object.assign(css, { backgroundImage: gradient, webkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' });
        else css.backgroundImage = gradient;
        break;
      }
      default:
        if (!/^[a-z][a-z_-]*$/i.test(key)) throw new BuiltinError(`\`${key}\` isn't a style name`);
        css[camel(key)] = cssValue(camel(key), value);
    }
  }
  if (transforms.length) css.transform = transforms.join(' ');
  return css;
}

// Collects the style options of a block (named options plus a style: {...} map) into CSS.
function styleFor(kind, options) {
  const entries = [];
  for (const [key, value] of options) if (STYLE_NAMES.includes(key)) entries.push([key, value]);
  const extra = options.get('style');
  if (extra !== undefined) {
    if (!(extra instanceof Map)) throw new BuiltinError('`style` must be a map, like style: {color: "red", letter_spacing: 2}');
    entries.push(...extra);
  }
  return toCss(kind, entries);
}

function stateStyle(kind, name, value) {
  if (!(value instanceof Map)) throw new BuiltinError(`\`${name}\` must be a map, like ${name}: {bg: "navy", scale: 1.05}`);
  return toCss(kind, [...value]);
}

// ---------- the building blocks ----------
// args: plain inputs (? = optional); options: extra named inputs; block: what a trailing { } means
const CONTAINERS = new Set(['column', 'row', 'box', 'card', 'grid', 'center', 'scroll', 'stack', 'section', 'header', 'footer', 'nav', 'sidebar', 'dropdown', 'dialog']);
const ELEMENTS = {
  column: { args: [], block: 'children' },
  row: { args: [], block: 'children' },
  box: { args: [], block: 'children' },
  card: { args: [], block: 'children' },
  stack: { args: [], block: 'children' },
  center: { args: [], block: 'children' },
  section: { args: [], block: 'children' },
  header: { args: [], block: 'children' },
  footer: { args: [], block: 'children' },
  nav: { args: [], block: 'children' },
  sidebar: { args: [], block: 'children' },
  grid: { args: ['columns?'], options: ['columns', 'min'], block: 'children' },
  scroll: { args: [], block: 'children' },
  dropdown: { args: ['label'], block: 'children' },
  dialog: { args: ['heading?'], options: ['bind', 'open'], block: 'children' },
  title: { args: ['text'] },
  subtitle: { args: ['text'] },
  heading: { args: ['text', 'level?'] },
  text: { args: ['text'] },
  quote: { args: ['text'] },
  code: { args: ['text'] },
  markdown: { args: ['text'] },
  html: { args: ['html'] },
  badge: { args: ['text'], options: ['kind'] },
  notice: { args: ['text'], options: ['kind'] },
  stat: { args: ['label', 'value', 'note?'] },
  link: { args: ['text', 'url?'] },
  image: { args: ['source'], options: ['alt', 'fit'] },
  avatar: { args: ['text_or_picture'] },
  icon: { args: ['name'] },
  video: { args: ['source'], options: ['controls', 'autoplay', 'loop', 'muted'] },
  audio: { args: ['source'], options: ['controls', 'autoplay', 'loop'] },
  embed: { args: ['url'] },
  spinner: { args: [] },
  space: { args: ['size?'] },
  divider: { args: [] },
  list: { args: ['items'], options: ['numbered'] },
  button: { args: ['label'], options: ['kind', 'disabled', 'icon'], block: 'click' },
  input: { args: ['placeholder?'], options: ['bind', 'placeholder', 'type', 'disabled', 'change', 'enter'], block: 'change' },
  textarea: { args: ['placeholder?'], options: ['bind', 'placeholder', 'rows', 'disabled', 'change'], block: 'change' },
  checkbox: { args: ['label?'], options: ['bind', 'disabled', 'change'], block: 'change' },
  switch: { args: ['label?'], options: ['bind', 'disabled', 'change'], block: 'change' },
  slider: { args: [], options: ['bind', 'min', 'max', 'step', 'disabled', 'change'], block: 'change' },
  select: { args: ['choices'], options: ['bind', 'disabled', 'change'], block: 'change' },
  radio: { args: ['choices'], options: ['bind', 'disabled', 'change'], block: 'change' },
  tabs: { args: ['choices'], options: ['bind', 'kind', 'change'], block: 'change' },
  file_picker: { args: ['label?'], options: ['bind', 'accept', 'change'], block: 'change' },
  progress: { args: ['value', 'max?'], options: ['max'] },
  table: { args: ['rows'] },
  chart: { args: ['kind', 'data'], options: ['labels', 'colors'] },
  canvas: { args: ['width', 'height'], options: ['move'], block: 'children' },
  circle: { args: ['x', 'y', 'radius'], shape: true },
  ellipse: { args: ['x', 'y', 'rx', 'ry'], shape: true },
  rect: { args: ['x', 'y', 'width', 'height'], options: ['round'], shape: true },
  line: { args: ['x1', 'y1', 'x2', 'y2'], shape: true },
  polygon: { args: ['points'], shape: true },
  path: { args: ['d'], shape: true },
  label: { args: ['x', 'y', 'text'], shape: true },
  sprite: { args: ['source', 'x', 'y', 'width', 'height'], shape: true },
};
const SHAPE_OPTIONS = ['color', 'stroke', 'thickness', 'opacity', 'size', 'bold', 'rotate', 'font'];
const CHART_KINDS = ['bar', 'line', 'area', 'pie', 'donut'];

export class Session {
  constructor(interp, { source = '', fileName = 'program.cbt', liveTimers = true, onError = null, baseDir = process.cwd() } = {}) {
    this.interp = interp;
    this.source = source;
    this.fileName = fileName;
    this.baseDir = baseDir;
    this.liveTimers = liveTimers;
    this.onError = onError ?? ((text) => process.stderr.write(text + '\n'));
    this.app = null; // { title, look, body }
    this.building = null; // stack of child lists while the window block runs
    this.handlers = [];
    this.keyHandler = null;
    this.wantsKeys = false;
    this.keysDown = new Set();
    this.files = new Map(); // local files (pictures, sounds) the program showed, by id
    this.fileIds = new Map();
    this.toasts = [];
    this.nextToastId = 1;
    this.commands = [];
    this.nextCommandId = 1;
    this.css = [];
    this.fonts = [];
    this.lines = [];
    this.error = null;
    this.finished = false;
    this.prompt = null;
    this.timers = new Map();
    this.nextTimerId = 1;
    this.onUpdate = null; // set by the window host
  }

  // ---------- output from out in console programs ----------
  addOutput(text) {
    const parts = text.split('\n');
    if (this.lines.length && this.partialLine) this.lines[this.lines.length - 1] += parts.shift();
    for (const part of parts) this.lines.push(part);
    this.partialLine = !text.endsWith('\n');
    if (!this.partialLine) this.lines.pop(); // drop the empty piece after the final newline
    if (this.lines.length > MAX_CONSOLE_LINES) this.lines.splice(0, this.lines.length - MAX_CONSOLE_LINES);
    this.scheduleRender();
  }

  showError(error) {
    const friendly = toFriendlyError(error);
    const source = friendly.source ?? this.source;
    const file = friendly.file ?? this.fileName;
    this.error = formatError(friendly, source, file, false);
    this.onError(formatError(friendly, source, file, process.stderr.isTTY && !process.env.NO_COLOR));
  }

  scheduleRender() {
    this.onUpdate?.();
  }

  // Gives a local file (picture, sound, video) an id the window can ask for.
  fileUrl(source) {
    const text = String(source);
    if (/^(https?:|data:)/i.test(text)) return text;
    // Only files in the program's folder: stops ..\ escapes and \\server paths (which would leak the Windows login).
    const absolute = programFile(this.baseDir, text);
    if (!this.fileIds.has(absolute)) {
      const id = String(this.fileIds.size + 1);
      this.fileIds.set(absolute, id);
      this.files.set(id, absolute);
    }
    return `file/${this.fileIds.get(absolute)}`;
  }

  command(action, value = null) {
    this.commands.push({ id: this.nextCommandId++, do: action, arg: value });
    this.scheduleRender();
  }

  // ---------- drawing ----------
  render() {
    if (!this.app) {
      return { mode: 'console', title: this.fileName, lines: this.lines, finished: this.finished, prompt: this.prompt, promptId: this.promptId, error: this.error };
    }
    this.handlers = [];
    this.keyHandler = null;
    const root = [];
    this.building = [root];
    let error = this.error;
    try {
      this.interp.invoke(this.app.body, []);
    } catch (thrown) {
      if (!error) {
        this.showError(thrown);
        error = this.error;
      }
    } finally {
      this.building = null;
    }
    const now = Date.now();
    this.toasts = this.toasts.filter((toast) => now - toast.at < TOAST_LIFETIME_MS);
    const commands = this.commands;
    this.commands = [];
    return {
      mode: 'app',
      title: this.app.title,
      ...this.app.look,
      css: this.css.join('\n'),
      fonts: this.fonts,
      root,
      keys: this.keyHandler !== null || this.wantsKeys,
      toasts: this.toasts.map(({ id, text, kind }) => ({ id, text, kind })),
      cmds: commands,
      error,
    };
  }

  register(handler) {
    this.handlers.push(handler);
    return this.handlers.length - 1;
  }

  // ---------- events from the window ----------
  // ponytail: handler ids are positions in the latest page; a click racing a re-render could hit a neighbour. Keyed ids if it ever matters.
  handleEvent(event) {
    this.error = null;
    try {
      if (event.type === 'key' || event.type === 'keyup') {
        const key = String(event.key ?? '');
        if (event.type === 'keyup') this.keysDown.delete(key);
        else {
          this.keysDown.add(key);
          if (this.keyHandler) this.call(this.keyHandler, [key]);
        }
      } else {
        const handler = this.handlers[event.id];
        if (!handler) return;
        const value = handler.convert ? handler.convert(event.value) : event.value;
        if (event.type === 'close') {
          handler.binding?.set(false);
          return;
        }
        if (handler.binding && event.type !== 'click' && event.type !== 'move') handler.binding.set(value);
        const point = [Number(event.x ?? 0), Number(event.y ?? 0)];
        if (event.type === 'click' && handler.click) this.call(handler.click, point);
        if (event.type === 'move' && handler.move) this.call(handler.move, point);
        if (event.type === 'change' && handler.change) this.call(handler.change, [value]);
        if (event.type === 'enter' && handler.enter) this.call(handler.enter, [value]);
      }
    } catch (thrown) {
      this.showError(thrown);
    } finally {
      this.scheduleRender();
    }
  }

  // Calls a user function with only as many inputs as it asks for.
  call(fn, args) {
    const wanted = fn instanceof CobaltFunction ? fn.params.length : args.length;
    return this.interp.invoke(fn, args.slice(0, wanted));
  }

  stopTimers() {
    for (const timer of this.timers.values()) clearInterval(timer);
    this.timers.clear();
  }
}

// ---------- builtins for apps ----------
export function createUiBuiltins(interp, session) {
  const table = {};
  const define = (name, types, usage, run, options = false) => defineBuiltin(table, name, types, usage, run, options);
  const requireBuilding = (name) => {
    if (!session.building) throw new BuiltinError(`\`${name}\` only works inside a window block`, 'Put it on an indented line under: window "My App" =>');
  };
  const addNode = (vnode) => session.building[session.building.length - 1].push(vnode);

  define('window', ['...'], 'window "My App" => ...', (args, node, options) => {
    if (session.building) throw new BuiltinError("a window can't be inside another window");
    if (session.app) throw new BuiltinError('a program can only have one window');
    const body = args[args.length - 1];
    if (!(body instanceof CobaltFunction)) throw new BuiltinError('needs a block with the window inside', 'Use it like: window "My App" => title "Hi"');
    const title = args.length > 1 ? stringify(args[0]) : 'Cobalt App';
    checkOptions('window', options, ['width', 'height', 'theme', 'accent', 'background', 'font', 'padding', 'max_width', 'gap']);
    const look = { theme: 'light', width: 480, height: 640 };
    for (const [key, value] of options) {
      if (key === 'width' || key === 'height') look[key] = Math.max(200, Math.min(4000, Number(value) || 0));
      else if (key === 'theme') look.theme = value === 'dark' ? 'dark' : 'light';
      else if (key === 'font') look.font = FONTS[value] ?? cssValue(key, value);
      else look[key] = cssValue(key, value);
    }
    session.app = { title, look, body };
    return null;
  }, true);

  for (const [name, spec] of Object.entries(ELEMENTS)) {
    define(name, ['...'], usageFor(name, spec), (args, node, options) => {
      const core = interp.coreTable?.[name]; // outside a window, `list(...)` / `input(...)` mean the everyday ones
      if (!session.building && core && (name === 'list' || name === 'input')) return core.run(args, node, options.size && !core.acceptsOptions ? new Map() : options);
      if (name === 'input' && !session.building) {
        throw new BuiltinError('makes a text box inside a window', 'To ask a question, use: name := in "Your name?"');
      }
      requireBuilding(name);
      const inCanvas = session.building.inCanvas?.at(-1) === true;
      if (spec.shape && !inCanvas) throw new BuiltinError(`\`${name}\` only works inside a canvas`, 'Use it like: canvas 300, 200 => circle 150, 100, 40');
      if (!spec.shape && inCanvas) throw new BuiltinError(`\`${name}\` can't go inside a canvas`, 'A canvas holds shapes: circle, rect, line, polygon, path, label, sprite');
      return buildElement(name, spec, args, options);
    }, true);
  }

  function buildElement(name, spec, rawArgs, options) {
    const args = [...rawArgs];
    const required = spec.args.filter((a) => !a.endsWith('?')).length;
    const last = args[args.length - 1];
    const block = spec.block && args.length > required && (last instanceof CobaltFunction || last instanceof Builtin) ? args.pop() : null;
    if (args.length < required || args.length > spec.args.length) {
      throw new BuiltinError(`needs ${required === spec.args.length ? required : `${required} to ${spec.args.length}`} input(s) but got ${args.length}`, `Use it like: ${usageFor(name, spec)}`);
    }
    checkOptions(name, options, [...(spec.shape ? SHAPE_OPTIONS : COMMON), ...(spec.options ?? [])]);
    if (spec.shape) return addShape(name, args, options);

    const get = (key, fallback = undefined) => (options.has(key) ? options.get(key) : fallback);
    const vnode = { t: name, s: styleFor(name, options) };
    if (options.has('tooltip')) vnode.tip = stringify(get('tooltip'));
    if (options.has('id')) vnode.key = cssValue('id', String(get('id')));
    if (options.has('class')) vnode.cls = cssValue('class', String(get('class')));
    for (const [option, field] of [['hover', 'hv'], ['press', 'pr'], ['focus', 'fc']]) {
      if (options.has(option)) vnode[field] = stateStyle(name, option, get(option));
    }
    if (options.has('animate')) {
      const animation = String(get('animate'));
      if (!ANIMATIONS.includes(animation)) throw new BuiltinError(`there's no animation called ${stringify(animation, true)}`, hintForName(animation, ANIMATIONS) ?? `Animations: ${ANIMATIONS.join(', ')}`);
      vnode.an = animation;
    }
    if (isTruthy(get('reveal', false))) vnode.rv = true;
    if (options.has('delay')) vnode.dl = Number(get('delay'));
    if (options.has('duration')) vnode.du = Number(get('duration'));
    if (options.has('click') && name !== 'button') vnode.ck = session.register({ click: get('click') });

    const binding = options.has('bind') ? bindingFrom(get('bind')) : null;
    const disabled = isTruthy(get('disabled', false));

    switch (name) {
      case 'title': case 'subtitle': case 'text': case 'code': case 'quote': case 'markdown': case 'html':
        vnode.x = stringify(args[0]);
        break;
      case 'heading':
        vnode.x = stringify(args[0]);
        vnode.lv = Math.min(6, Math.max(1, Number(args[1] ?? 2) || 2));
        break;
      case 'badge': case 'notice':
        vnode.x = stringify(args[0]);
        vnode.k = String(get('kind', name === 'badge' ? 'primary' : 'info'));
        break;
      case 'stat':
        vnode.x = stringify(args[0]);
        vnode.val = stringify(args[1]);
        if (args[2] !== undefined) vnode.note = stringify(args[2]);
        break;
      case 'link': {
        const url = String(args[1] ?? '#');
        if (!/^(https?:\/\/|mailto:|#)/i.test(url)) throw new BuiltinError('links must start with http://, https://, mailto: or # (to jump to a block with that id)');
        vnode.x = stringify(args[0]);
        vnode.url = url;
        break;
      }
      case 'image':
        vnode.src = session.fileUrl(args[0]);
        vnode.alt = stringify(get('alt', ''));
        if (options.has('fit')) vnode.s.objectFit = cssValue('fit', get('fit'));
        break;
      case 'avatar': {
        const value = String(args[0]);
        if (/\.(png|jpe?g|gif|webp|svg)$/i.test(value) || /^https?:/i.test(value)) vnode.src = session.fileUrl(value);
        else vnode.x = value.slice(0, 2).toUpperCase();
        break;
      }
      case 'icon': {
        const iconName = String(args[0]).replace(/-/g, '_');
        if (!ICONS[iconName]) throw new BuiltinError(`there's no icon called ${stringify(args[0], true)}`, hintForName(iconName, Object.keys(ICONS)) ?? `Icons: ${Object.keys(ICONS).join(', ')}`);
        vnode.n = iconName;
        break;
      }
      case 'video': case 'audio':
        vnode.src = session.fileUrl(args[0]);
        vnode.ctl = isTruthy(get('controls', true));
        vnode.auto = isTruthy(get('autoplay', false));
        vnode.loop = isTruthy(get('loop', false));
        vnode.mute = isTruthy(get('muted', false));
        break;
      case 'embed': {
        const url = String(args[0]);
        if (!/^https:\/\//i.test(url)) throw new BuiltinError('embed needs a web address starting with https://');
        vnode.url = url;
        break;
      }
      case 'space':
        if (args.length) vnode.size = Number(args[0]);
        break;
      case 'list':
        if (!Array.isArray(args[0])) throw new BuiltinError('needs a list of items', 'Use it like: list ["eggs", "milk"]');
        vnode.items = args[0].map((item) => stringify(item));
        vnode.num = isTruthy(get('numbered', false));
        break;
      case 'button':
        vnode.x = stringify(args[0]);
        vnode.k = String(get('kind', 'primary'));
        vnode.off = disabled;
        if (options.has('icon')) vnode.ic = iconFrom(get('icon'));
        vnode.id = session.register({ click: block ?? get('click', null) });
        break;
      case 'input': case 'textarea': {
        vnode.ph = stringify(args[0] ?? get('placeholder', ''));
        const type = String(get('type', 'text'));
        const types = ['text', 'number', 'password', 'email', 'date', 'time', 'color', 'search', 'url', 'tel', 'datetime-local', 'month', 'week'];
        if (name === 'input' && !types.includes(type)) throw new BuiltinError(`\`type\` can be ${types.join(', ')}; not ${stringify(type, true)}`);
        if (name === 'input') vnode.type = type;
        else vnode.rows = Number(get('rows', 4));
        vnode.off = disabled;
        const convert = type === 'number' ? (value) => (value === '' || Number.isNaN(Number(value)) ? 0 : Number(value)) : (value) => String(value ?? '');
        vnode.v = binding ? stringify(binding.get() ?? '') : '';
        vnode.enter = options.has('enter');
        vnode.id = session.register({ binding, convert, change: block ?? get('change', null), enter: get('enter', null) });
        break;
      }
      case 'checkbox': case 'switch':
        vnode.x = stringify(args[0] ?? '');
        vnode.v = binding ? isTruthy(binding.get()) : false;
        vnode.off = disabled;
        vnode.id = session.register({ binding, convert: (value) => value === true, change: block ?? get('change', null) });
        break;
      case 'slider':
        vnode.min = Number(get('min', 0));
        vnode.max = Number(get('max', 100));
        vnode.step = Number(get('step', 1));
        vnode.v = binding ? Number(binding.get() ?? 0) : vnode.min;
        vnode.off = disabled;
        vnode.id = session.register({ binding, convert: Number, change: block ?? get('change', null) });
        break;
      case 'select': case 'radio': case 'tabs': {
        if (!Array.isArray(args[0])) throw new BuiltinError('needs a list of choices', `Use it like: ${name} ["red", "blue"], bind: color`);
        vnode.opts = args[0].map((choice) => stringify(choice));
        vnode.v = binding ? stringify(binding.get() ?? '') : '';
        vnode.off = disabled;
        if (name === 'tabs') vnode.k = String(get('kind', 'pills'));
        const lookup = new Map(args[0].map((choice) => [stringify(choice), choice]));
        vnode.id = session.register({ binding, convert: (value) => lookup.get(value) ?? value, change: block ?? get('change', null) });
        break;
      }
      case 'file_picker':
        vnode.x = stringify(args[0] ?? 'Choose a file');
        vnode.accept = String(get('accept', ''));
        if (binding?.get() instanceof Map) vnode.v = stringify(binding.get().get('name') ?? '');
        vnode.id = session.register({ binding, convert: (value) => fromPlain(value), change: block ?? get('change', null) });
        break;
      case 'progress': {
        const max = Number(args[1] ?? get('max', 100)) || 100;
        vnode.pct = Math.max(0, Math.min(100, (Number(args[0]) / max) * 100));
        if (options.has('color')) vnode.bar = cssValue('color', get('color'));
        break;
      }
      case 'table': {
        const rows = args[0];
        if (!Array.isArray(rows)) throw new BuiltinError('needs a list of rows', 'Use it like: table [{name: "Kai", age: 15}]');
        if (rows.length && rows[0] instanceof Map) {
          vnode.head = [...rows[0].keys()];
          vnode.rows = rows.map((row) => vnode.head.map((key) => stringify(row instanceof Map ? row.get(key) ?? '' : row)));
        } else {
          vnode.rows = rows.map((row) => (Array.isArray(row) ? row : [row]).map((cell) => stringify(cell)));
        }
        break;
      }
      case 'chart': {
        const kind = String(args[0]);
        if (!CHART_KINDS.includes(kind)) throw new BuiltinError(`there's no ${stringify(kind, true)} chart`, `Charts: ${CHART_KINDS.join(', ')}`);
        const data = args[1];
        let labels;
        let values;
        if (data instanceof Map) [labels, values] = [[...data.keys()], [...data.values()]];
        else if (Array.isArray(data)) {
          const given = get('labels');
          if (given != null && !Array.isArray(given)) throw new BuiltinError('`labels` must be a list', 'chart "bar", [3, 5], labels: ["Mon", "Tue"]');
          labels = data.map((_, i) => stringify(given?.[i] ?? i + 1));
          values = data;
        } else throw new BuiltinError('needs data as a map or a list', 'Use it like: chart "bar", {Mon: 3, Tue: 5}');
        if (!values.length) throw new BuiltinError('needs at least one value to draw');
        if (!values.every((v) => typeof v === 'number')) throw new BuiltinError('chart values must be numbers');
        if (options.has('colors') && !Array.isArray(get('colors'))) throw new BuiltinError('`colors` must be a list', 'colors: ["#2563eb", "#16a34a"]');
        vnode.kind = kind;
        vnode.labels = labels;
        vnode.values = values;
        if (options.has('colors')) vnode.colors = get('colors').map((c) => cssValue('colors', c));
        break;
      }
      case 'canvas':
        vnode.w = Number(args[0]);
        vnode.h = Number(args[1]);
        if (options.has('click') || options.has('move')) {
          delete vnode.ck;
          vnode.id = session.register({ click: get('click', null), move: get('move', null) });
          vnode.mv = options.has('move');
        }
        vnode.c = collectChildren(block, true);
        break;
      case 'dialog': {
        const open = binding ? isTruthy(binding.get()) : isTruthy(get('open', true));
        if (!open) return null;
        if (args[0] !== undefined) vnode.x = stringify(args[0]);
        if (binding) vnode.id = session.register({ binding });
        vnode.c = collectChildren(block);
        break;
      }
      case 'dropdown':
        vnode.x = stringify(args[0]);
        vnode.c = collectChildren(block);
        break;
      default: // containers
        if (name === 'grid') {
          const min = get('min');
          vnode.s.gridTemplateColumns = min !== undefined
            ? `repeat(auto-fill, minmax(min(${cssValue('min', min)}, 100%), 1fr))`
            : `repeat(${Math.max(1, Number(args[0] ?? get('columns', 2)) || 2)}, minmax(0, 1fr))`;
        }
        vnode.c = collectChildren(block);
    }
    addNode(vnode);
    return null;
  }

  function collectChildren(block, inCanvas = false) {
    const children = [];
    if (!block) return children;
    const stack = session.building;
    stack.push(children);
    (stack.inCanvas ??= []).push(inCanvas);
    try {
      session.call(block, []);
    } finally {
      stack.pop();
      stack.inCanvas.pop();
    }
    return children;
  }

  function addShape(name, args, options) {
    const numbers = (list) => list.map((value, i) => {
      if (typeof value !== 'number') throw new BuiltinError(`input ${i + 1} should be a number, but got ${stringify(value, true)}`);
      return value;
    });
    const shape = { t: name };
    if (name === 'polygon') {
      if (!Array.isArray(args[0])) throw new BuiltinError('needs a list of points', 'Use it like: polygon [[0, 0], [50, 0], [25, 40]]');
      shape.pts = args[0].map((point) => numbers(Array.isArray(point) ? point : [point]).join(',')).join(' ');
    } else if (name === 'path') {
      shape.d = cssValue('d', String(args[0]));
    } else if (name === 'label') {
      [shape.x, shape.y] = numbers(args.slice(0, 2));
      shape.x2 = stringify(args[2]);
    } else if (name === 'sprite') {
      shape.src = session.fileUrl(args[0]);
      shape.n = numbers(args.slice(1));
    } else {
      shape.n = numbers(args);
    }
    if (name === 'rect' && options.has('round')) shape.rx = Number(options.get('round'));
    shape.fill = options.has('color') ? cssValue('color', options.get('color')) : (name === 'line' ? undefined : 'var(--accent)');
    if (options.has('stroke') || name === 'line') shape.stroke = cssValue('stroke', options.get('stroke') ?? options.get('color') ?? 'var(--text)');
    if (options.has('thickness')) shape.sw = Number(options.get('thickness'));
    if (options.has('opacity')) shape.op = Number(options.get('opacity'));
    if (options.has('size')) shape.fs = Number(options.get('size'));
    if (options.has('bold')) shape.b = isTruthy(options.get('bold'));
    if (options.has('rotate')) shape.rot = Number(options.get('rotate'));
    if (options.has('font')) shape.font = FONTS[options.get('font')] ?? cssValue('font', options.get('font'));
    addNode(shape);
    return null;
  }

  function bindingFrom(binding) {
    if (!(binding instanceof Binding)) throw new BuiltinError('`bind:` needs a variable, like bind: name');
    return binding;
  }

  function iconFrom(value) {
    const iconName = String(value).replace(/-/g, '_');
    if (!ICONS[iconName]) throw new BuiltinError(`there's no icon called ${stringify(value, true)}`, hintForName(iconName, Object.keys(ICONS)));
    return iconName;
  }

  // ----- things that work anywhere in a program -----
  define('toast', ['any', 'text?'], 'toast "Saved!"  or  toast "Oops", "danger"', ([message, kind = 'info']) => {
    session.toasts.push({ id: session.nextToastId++, text: stringify(message), kind, at: Date.now() });
    session.scheduleRender();
    return null;
  });
  define('on_key', ['function'], 'on_key fx key => out key', ([fn]) => {
    requireBuilding('on_key');
    session.keyHandler = fn;
    return null;
  });
  define('keys_down', [], '? keys_down() has "left" => x -= 5', () => {
    session.wantsKeys = true;
    return [...session.keysDown];
  });
  define('set_theme', ['text'], 'set_theme "dark"  or  set_theme "light"', ([name]) => {
    if (!session.app) throw new BuiltinError('needs a window', 'Use it after the window starts, like inside a button');
    session.app.look.theme = name === 'dark' ? 'dark' : 'light';
    session.scheduleRender();
    return null;
  });
  define('set_accent', ['text'], 'set_accent "#e11d48"', ([color]) => {
    if (!session.app) throw new BuiltinError('needs a window', 'Use it after the window starts, like inside a button');
    session.app.look.accent = cssValue('accent', color);
    session.scheduleRender();
    return null;
  });
  define('refresh', [], 'refresh', () => {
    session.scheduleRender();
    return null;
  });
  define('css', ['text'], 'css ".card:hover \\{ transform: scale(1.02) \\}"', ([text]) => {
    if (text.length > 200000) throw new BuiltinError('that stylesheet is too big');
    if (!session.css.includes(text)) session.css.push(text);
    return null;
  });
  define('font', ['text'], 'font "Poppins"  then  text "Hi", font: "Poppins"', ([family]) => {
    if (!/^[A-Za-z0-9 ]{1,60}$/.test(family)) throw new BuiltinError('font names can only have letters, numbers and spaces');
    if (!session.fonts.includes(family)) session.fonts.push(family);
    return null;
  });
  const commandBuiltin = (name, types, usage, check = (value) => value) => define(name, types, usage, ([value]) => {
    session.command(name, check(value));
    return null;
  });
  commandBuiltin('scroll_to', ['text'], 'scroll_to "contact"  (a block with id: "contact")');
  commandBuiltin('copy', ['any'], 'copy "text to copy"', (value) => stringify(value));
  commandBuiltin('speak', ['any'], 'speak "Hello!"', (value) => stringify(value));
  commandBuiltin('confetti', [], 'confetti');
  commandBuiltin('beep', ['number?'], 'beep  or  beep 880', (value) => Number(value ?? 660));
  commandBuiltin('sound', ['text'], 'sound "ding.mp3"', (value) => session.fileUrl(value));
  commandBuiltin('focus', ['text'], 'focus "name-box"  (a block with id: "name-box")');
  commandBuiltin('open_url', ['text'], 'open_url "https://example.com"', (value) => {
    if (!/^https?:\/\//i.test(value)) throw new BuiltinError('open_url needs an address starting with http:// or https://');
    return value;
  });

  // ----- timers -----
  const startTimer = (name, seconds, block, repeat) => {
    if (session.building) throw new BuiltinError("can't go inside the window block", `Put ${name} ... => above the window line`);
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < MIN_TIMER_SECONDS) {
      throw new BuiltinError(`needs a number of seconds (at least ${MIN_TIMER_SECONDS})`);
    }
    if (!(block instanceof CobaltFunction)) throw new BuiltinError('needs a block to run', `Use it like: ${name} 1 => ...`);
    const id = session.nextTimerId++;
    if (!session.liveTimers) return id;
    const tick = () => {
      if (!repeat) session.timers.delete(id);
      try {
        session.call(block, []);
      } catch (thrown) {
        session.showError(thrown);
        clearInterval(session.timers.get(id));
        session.timers.delete(id);
      }
      session.scheduleRender();
    };
    session.timers.set(id, repeat ? setInterval(tick, seconds * 1000) : setTimeout(tick, seconds * 1000));
    return id;
  };
  define('every', ['number', 'function'], 'every 1 => seconds += 1', ([seconds, block]) => startTimer('every', seconds, block, true));
  define('after', ['number', 'function'], 'after 2 => toast "Hi!"', ([seconds, block]) => startTimer('after', seconds, block, false));
  define('cancel', ['number'], 't := every 1 => ...  then  cancel t', ([id]) => {
    clearInterval(session.timers.get(id));
    session.timers.delete(id);
    return null;
  });

  return table;
}

function checkOptions(name, options, allowed) {
  for (const key of options.keys()) {
    if (!allowed.includes(key)) {
      throw new BuiltinError(`\`${key}\` isn't an option for ${name}`, hintForName(key, allowed) ?? `Options: ${allowed.filter((o) => o !== 'bg').join(', ')}`);
    }
  }
}

function usageFor(name, spec) {
  const examples = {
    button: 'button "Click me" => count += 1',
    input: 'input "Your name", bind: name',
    checkbox: 'checkbox "Done", bind: done',
    slider: 'slider bind: volume, min: 0, max: 100',
    select: 'select ["red", "blue"], bind: color',
    radio: 'radio ["small", "big"], bind: size',
    tabs: 'tabs ["Home", "About"], bind: page',
    canvas: 'canvas 300, 200 => circle 150, 100, 40',
    row: 'row =>  then the parts on indented lines below',
    column: 'column =>  then the parts on indented lines below',
    grid: 'grid 3 => ...  or  grid min: 200 => ...',
    dialog: 'dialog "Hello", bind: show => text "Hi!"',
    dropdown: 'dropdown "Menu" =>  then buttons on indented lines below',
    chart: 'chart "bar", {Mon: 3, Tue: 5}',
    file_picker: 'file_picker "Pick a file", bind: file',
    stat: 'stat "Users", 1200, "+12%"',
  };
  return examples[name] ?? `${name} ${spec.args.map((a) => a.replace('?', '')).join(', ')}`.trim();
}
