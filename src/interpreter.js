// Runs a Cobalt syntax tree (a tree-walking interpreter).
import fs from 'node:fs';
import path from 'node:path';
import { parse } from './parser.js';
import { CobaltError, hintForName } from './errors.js';
import { createBuiltins, programFile } from './builtins.js';
import { createStdlib } from './stdlib.js';
import {
  CobaltFunction, CobaltClass, SuperRef, Builtin, Binding, BuiltinError, isTruthy, deepEqual, describeValue, stringify, snapshot, typeName,
} from './values.js';

const MAX_HISTORY = 1000; // ponytail: fixed cap on remembered values per variable; make configurable if someone needs more
const MAX_CALL_DEPTH = 600; // ponytail: stays below Node's own stack limit; a bytecode VM would lift this
const MAX_SIZE = 10_000_000; // ponytail: hard cap on built lists/text so a typo can't eat all memory

// Counts items including those in nested lists, so `[big] * n` can't slip past MAX_SIZE.
function deepSize(value) {
  if (!Array.isArray(value)) return 1;
  let size = value.length;
  for (const item of value) {
    if (Array.isArray(item)) size += deepSize(item);
    if (size > MAX_SIZE) break;
  }
  return size;
}

// `x -1` parses as calling x with -1; this spots that shape so a number x can still subtract.
const ARITHMETIC = new Set(['+', '-', '*', '/', '//', '%', '**']);
function startsWithMinus(node) {
  while (node?.type === 'Binary' && ARITHMETIC.has(node.op)) node = node.left;
  return node?.type === 'Unary' && node.op === '-';
}

// A name on its own line is run if it needs no inputs.
function canCallBare(value) {
  if (value instanceof CobaltFunction) return value.params.every((param) => param.fallback);
  return value instanceof Builtin && value.minArgs === 0;
}

const IN_PLACE = new Set(['sort', 'reverse']);
class ReturnSignal { constructor(value) { this.value = value; } }
class BreakSignal { constructor(node) { this.node = node; } }
class ContinueSignal { constructor(node) { this.node = node; } }
class ThrowSignal { constructor(value, node) { this.value = value; this.node = node; } }

const newSlot = (value, constant = false) => ({ value, constant, history: [snapshot(value)], live: null });

class Env {
  constructor(parent = null) {
    this.parent = parent;
    this.slots = new Map();
  }
  find(name) {
    for (let env = this; env; env = env.parent) {
      const slot = env.slots.get(name);
      if (slot) return slot;
    }
    return null;
  }
  allNames() {
    const names = new Set();
    for (let env = this; env; env = env.parent) for (const name of env.slots.keys()) names.add(name);
    return [...names];
  }
}

export class Interpreter {
  constructor({ write = (text) => process.stdout.write(text), readLine = null, scriptName = 'repl', legacyName = null, extraBuiltins = null, baseDir = process.cwd() } = {}) {
    this.write = write;
    this.baseDir = baseDir;
    this.sources = new Map(); // imported file name -> its code, for error messages
    this.imported = new Set();
    this.modules = new Map(); // imported module -> its exported names
    this.readLine = readLine;
    this.scriptName = scriptName;
    this.legacyName = legacyName;
    // Built-ins live one level above the program, so `title := "Hi"` makes the program's own `title`
    this.builtinEnv = new Env();
    this.globals = new Env(this.builtinEnv);
    this.depth = 0;
    this.watchers = []; // `on condition => ...` blocks
    this.builtins = new Map(); // kept separately so `list.push(x)` works even if the user reuses the name `push`
    const core = createBuiltins(this);
    this.coreTable = core;
    this.stdlib = createStdlib(this, core);
    this.coreNames = new Set(Object.keys(core)); // these also work as `list.name` without brackets
    const all = { ...core, ...(extraBuiltins ? extraBuiltins(this) : {}) };
    for (const [name, value] of Object.entries(all)) {
      const isFunction = value instanceof Builtin;
      if (isFunction) this.builtins.set(name, value);
      this.builtinEnv.slots.set(name, { value, constant: !isFunction, history: [], live: null });
    }
  }

  // Runs a whole program. Returns the value of the last statement (used by the REPL).
  run(program) {
    try {
      return this.execBlock(program.body, this.globals);
    } catch (signal) {
      throw this.toError(signal);
    }
  }

  // Calls a Cobalt function from outside (UI events, timers), with friendly errors.
  invoke(fn, args = [], node = null) {
    try {
      return this.callFunction(fn, args, node ?? fn.body?.[0] ?? null);
    } catch (signal) {
      throw this.toError(signal);
    }
  }

  toError(signal) {
    if (signal instanceof CobaltError) return signal;
    if (signal instanceof ThrowSignal) {
      const message = signal.value instanceof Map && signal.value.has('message') ? signal.value.get('message') : signal.value;
      return this.errorAt(signal.node, stringify(message), null, 'Uncaught error');
    }
    if (signal instanceof BreakSignal) return this.errorAt(signal.node, '`stop` can only be used inside a loop');
    if (signal instanceof ContinueSignal) return this.errorAt(signal.node, '`skip` can only be used inside a loop');
    if (signal instanceof ReturnSignal) return new CobaltError('`give` can only be used inside an action (fx)');
    if (signal instanceof RangeError && String(signal.message).includes('call stack')) {
      return new CobaltError('Your code goes too deep', { hint: 'Usually an action that keeps calling itself, or a very long line; try a loop or split the line' });
    }
    throw signal; // a real bug in Cobalt itself
  }

  errorAt(node, message, hint = null, kind = 'Error') {
    const error = new CobaltError(message, { line: node?.line ?? 0, col: node?.col ?? 0, length: node?.length ?? 1, hint, kind });
    if (node?.file) {
      error.file = node.file;
      error.source = this.sources.get(node.file);
    }
    return error;
  }

  // Runs another .cbt file once, sharing its actions and variables with this program.
  importFile(file) {
    // relative to the file doing the loading, so lib/a.cbt can `use "b.cbt"` from lib/
    let fullPath;
    try {
      fullPath = programFile(this.baseDir, file, this.importDir ?? this.baseDir);
    } catch (error) {
      throw new CobaltError(error.message, { hint: 'Keep the files you `use` in the same folder as your program' });
    }
    if (this.imported.has(fullPath)) return null;
    let source;
    try {
      source = fs.readFileSync(fullPath, 'utf8').replace(/^﻿/, '');
    } catch {
      throw new CobaltError(`Can't find the file "${file}" to use`, { hint: `Looked in ${path.dirname(fullPath)}` });
    }
    const name = path.relative(this.baseDir, fullPath) || path.basename(fullPath);
    this.sources.set(name, source);
    let program;
    try {
      program = parse(source, 1, 1, name);
    } catch (error) {
      if (error instanceof CobaltError && !error.file) Object.assign(error, { file: name, source });
      throw error;
    }
    this.imported.add(fullPath); // only once it parsed, so a fixed file can be loaded again in the REPL
    const outerDir = this.importDir;
    this.importDir = path.dirname(fullPath);
    try {
      this.execBlock(program.body, this.globals);
    } finally {
      this.importDir = outerDir;
    }
    return null;
  }

  stringify(value, nested = false) {
    return stringify(value, nested);
  }

  // ---------- statements ----------
  execBlock(statements, env) {
    let last = null;
    for (const statement of statements) last = this.exec(statement, env);
    return last;
  }

  exec(node, env) {
    switch (node.type) {
      case 'ExpressionStatement': {
        const { expression } = node;
        let result = this.evaluate(expression, env);
        // a name on its own line runs it: `confetti`
        if (!node.quiet && (expression.type === 'Identifier' || expression.type === 'Member') && canCallBare(result)) {
          result = this.callFunction(result, [], expression, expression);
        }
        this.checkWatchers();
        return result;
      }
      case 'Set':
        this.execSet(node, env);
        this.checkWatchers();
        return null;
      case 'Loop':
        if (node.truthy) this.execWhile(node, env);
        else this.execLoop(node, env);
        return null;
      case 'CFor':
        this.execCFor(node, env);
        return null;
      case 'Block':
        return this.execBlock(node.body, env);
      case 'Class':
        env.slots.set(node.name, newSlot(this.makeClass(node, env)));
        return null;
      case 'Destructure':
        this.destructure(node, env);
        this.checkWatchers();
        return null;
      case 'Import':
        this.execImport(node, env);
        return null;
      case 'On': {
        const watcher = { node, env, was: false };
        this.watchers = [...this.watchers.filter((w) => w.node !== node), watcher];
        this.checkWatchers();
        return null;
      }
      case 'Let': {
        // Evaluate first, so `let x = x + 1` can use an outer or earlier `x`
        if (env.slots.get(node.name)?.constant) throw this.errorAt(node, `\`${node.name}\` is locked, so it can't be replaced`);
        const value = node.live ? null : this.evaluate(node.value, env);
        const slot = { value: null, constant: node.constant, history: [], live: null };
        env.slots.set(node.name, slot);
        if (node.live) slot.live = { expression: node.value, env };
        else this.record(slot, value);
        return null;
      }
      case 'Assign':
        this.assign(node, env);
        return null;
      case 'If':
        if (isTruthy(this.evaluate(node.test, env))) return this.execBlock(node.consequent, new Env(env));
        if (node.alternate) return this.execBlock(node.alternate, new Env(env));
        return null;
      case 'For':
        this.execFor(node, env);
        return null;
      case 'Return':
        throw new ReturnSignal(node.value ? this.evaluate(node.value, env) : null);
      case 'Break':
        throw new BreakSignal(node);
      case 'Continue':
        throw new ContinueSignal(node);
      case 'Throw':
        throw new ThrowSignal(this.evaluate(node.value, env), node);
      case 'Try':
        return this.execTry(node, env);
      case 'Rewind':
        this.execRewind(node, env);
        this.checkWatchers();
        return null;
      default:
        throw this.errorAt(node, `Unknown statement ${node.type}`);
    }
  }

  makeClass(node, env) {
    const parent = node.parent ? this.evaluate(node.parent, env) : null;
    if (parent !== null && !(parent instanceof CobaltClass)) throw this.errorAt(node.parent, `A class can only extend another class, not ${describeValue(parent)}`);
    const cls = new CobaltClass(node.name, parent, env);
    for (const member of node.members) {
      if (member.kind === 'method') {
        const fn = new CobaltFunction(member.name, member.fn.params, member.fn.body, env);
        (member.isStatic ? cls.statics : cls.methods).set(member.name, member.isStatic ? fn : { fn, getter: member.getter });
      } else if (member.isStatic) {
        cls.statics.set(member.name, this.evaluate(member.value, env));
      } else {
        cls.fields.push(member);
        if (member.value.type === 'Literal') cls.statics.set(member.name, member.value.value); // Python class attributes: Dog.sound
      }
    }
    return cls;
  }

  // `Dog("Rex")` / `new Dog("Rex")`: a new object, its fields set, then its constructor run.
  construct(cls, args, named, node) {
    const instance = new Map();
    instance.class = cls;
    const chain = [];
    for (let c = cls; c; c = c.parent) chain.unshift(c);
    for (const c of chain) for (const field of c.fields) instance.set(field.name, this.evaluate(field.value, c.closure));
    const init = cls.findMethod('constructor') ?? cls.findMethod('__init__') ?? cls.findMethod('init');
    if (init) {
      this.callFunction(this.bindMethod(init.fn, instance, init.owner), args, node, null, named);
    } else { // no constructor: inputs fill the fields in order, like a Python dataclass
      const names = chain.flatMap((c) => c.fields.map((f) => f.name));
      if (args.length > names.length) throw this.errorAt(node, `\`${cls.name}\` takes ${names.length} input(s) but got ${args.length}`);
      args.forEach((value, i) => instance.set(names[i], value));
      for (const [key, value] of named ?? []) instance.set(key, value);
    }
    return instance;
  }

  bindMethod(fn, instance, owner) {
    const scope = new Env(fn.closure);
    scope.slots.set('this', newSlot(instance));
    scope.slots.set('self', newSlot(instance));
    scope.slots.set('super', newSlot(new SuperRef(instance, owner.parent)));
    return new CobaltFunction(fn.name, fn.params, fn.body, scope);
  }

  // obj.name for objects, classes and `super`; undefined when there is no such member.
  memberOf(object, name, node) {
    if (object instanceof SuperRef) {
      const found = object.cls?.findMethod(name === 'constructor' || name === '__init__' ? (object.cls.findMethod('constructor') ? 'constructor' : '__init__') : name);
      if (!found) throw this.errorAt(node, `The parent class has no method \`${name}\``);
      return this.bindMethod(found.fn, object.instance, found.owner);
    }
    if (object instanceof CobaltClass) {
      for (let c = object; c; c = c.parent) if (c.statics.has(name)) return c.statics.get(name);
      if (name === 'name') return object.name;
      return undefined;
    }
    if (object instanceof Map && object.class && !object.has(name)) {
      const found = object.class.findMethod(name);
      if (!found) return undefined;
      const bound = this.bindMethod(found.fn, object, found.owner);
      return found.getter ? this.callFunction(bound, [], node) : bound;
    }
    return undefined;
  }

  destructure(node, env) {
    const value = this.evaluate(node.value, env);
    node.names.forEach((entry, i) => {
      let item;
      if (node.kind === 'list') {
        if (!Array.isArray(value) && typeof value !== 'string') throw this.errorAt(node, `Can't unpack ${describeValue(value)} into names`);
        item = entry.rest ? [...value].slice(i) : value[i];
      } else {
        if (!(value instanceof Map)) throw this.errorAt(node, `Can't take names out of ${describeValue(value)}`);
        item = entry.rest ? new Map([...value].filter(([k]) => !node.names.some((n) => n.key === k))) : value.get(entry.key);
      }
      if (item === undefined || item === null) item = entry.fallback ? this.evaluate(entry.fallback, env) : null;
      if (node.declare) {
        const slot = newSlot(item, node.constant);
        env.slots.set(entry.name, slot);
      } else {
        this.execSet({ name: entry.name, nameToken: node, constant: false, live: false, value: { type: 'Literal', value: item } }, env);
      }
    });
  }

  // `import x from "./file.cbt"`, `from helpers import add`, `import math`
  execImport(node, env) {
    const module = this.loadModule(node.spec, node);
    if (node.sideEffect) return;
    const bind = (name, value) => env.slots.set(name, newSlot(value ?? null));
    if (node.namespace) bind(node.namespace, module);
    if (node.defaultName) bind(node.defaultName, module.has('default') ? module.get('default') : module);
    if (node.all) for (const [name, value] of module) bind(name, value);
    for (const { name, as } of node.imports ?? []) {
      if (!module.has(name)) throw this.errorAt(node, `"${node.spec}" has no \`${name}\``, hintForName(name, [...module.keys()]));
      bind(as, module.get(name));
    }
  }

  loadModule(spec, node) {
    const name = spec.replace(/^node:/, '');
    if (this.stdlib.has(name)) return this.stdlib.get(name);
    if (this.modules.has(name)) return this.modules.get(name);
    if (!/[./\\]/.test(name) || /^[a-z_]+(\.[a-z_]+)*$/.test(name) && !name.endsWith('.cbt')) {
      const builtin = this.stdlibModule(name);
      if (builtin) return builtin;
      if (!/[/\\]/.test(name) && !fs.existsSync(path.join(this.importDir ?? this.baseDir, `${name.replaceAll('.', '/')}.cbt`))) {
        throw this.errorAt(node, `There is no module called "${spec}"`, `Cobalt's own modules: ${[...this.stdlibNames()].join(', ')}; or give a file, like "./helpers.cbt"`);
      }
    }
    let file = /^[a-z_]+(\.[a-z_]+)+$/i.test(name) && !name.endsWith('.cbt') ? `${name.replaceAll('.', '/')}.cbt` : name;
    if (!path.extname(file)) file += '.cbt';
    let fullPath;
    try {
      fullPath = programFile(this.baseDir, file, this.importDir ?? this.baseDir);
    } catch (error) {
      throw this.errorAt(node, error.message, 'Keep the files you import in your program\'s folder');
    }
    if (this.modules.has(fullPath)) return this.modules.get(fullPath);
    let source;
    try {
      source = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
    } catch {
      throw this.errorAt(node, `Can't find the file "${file}" to import`, `Looked in ${path.dirname(fullPath)}`);
    }
    const shown = path.relative(this.baseDir, fullPath) || path.basename(fullPath);
    this.sources.set(shown, source);
    let program;
    try {
      program = parse(source, 1, 1, shown);
    } catch (error) {
      if (error instanceof CobaltError && !error.file) Object.assign(error, { file: shown, source });
      throw error;
    }
    const moduleEnv = new Env(this.builtinEnv);
    const exports = new Map();
    this.modules.set(fullPath, exports); // set first, so two files can import each other
    const outerDir = this.importDir;
    this.importDir = path.dirname(fullPath);
    try {
      this.execBlock(program.body, moduleEnv);
    } finally {
      this.importDir = outerDir;
    }
    for (const [key, slot] of moduleEnv.slots) exports.set(key, this.readSlot(slot, key, node));
    return exports;
  }

  stdlibModule(name) {
    return this.stdlib.get(name) ?? null;
  }

  stdlibNames() {
    return ['fs', 'path', 'os', 'time', 'random', 'json', 'csv', 'regex', 'http', 'db', 'crypto', 'zip', 'log', 'math', 'template', 'validate', 'cache'];
  }

  // `x := v` changes the x this code can see (not a built-in), or makes a new one here.
  execSet(node, env) {
    const { name } = node;
    const existing = this.findUserSlot(name, env);
    if (node.constant) {
      if (env.slots.has(name)) throw this.errorAt(node.nameToken, `\`${name}\` already exists, so it can't be locked now`, 'Use `lock` the first time you set it');
      const slot = newSlot(null, true);
      slot.history = [];
      this.record(slot, this.evaluate(node.value, env));
      env.slots.set(name, slot);
      return;
    }
    if (existing?.constant) throw this.errorAt(node.nameToken, `\`${name}\` is locked and can't be changed`, 'It was made with `lock`; drop the `lock` if it needs to change');
    if (node.live) {
      const slot = existing ?? { value: null, constant: false, history: [], live: null };
      slot.live = { expression: node.value, env };
      slot.history = [];
      if (!existing) env.slots.set(name, slot);
      return;
    }
    const value = this.evaluate(node.value, env); // first, so `x := x + 1` reads the old x
    const slot = existing ?? { value: null, constant: false, history: [], live: null };
    slot.live = null;
    this.record(slot, value);
    if (!existing) env.slots.set(name, slot);
  }

  // `loop 3 =>` repeats 3 times; `loop lives > 0 =>` repeats while it's true; `loop =>` repeats until `stop`.
  execLoop(node, env) {
    if (!node.test) {
      while (this.runLoopBody(node.body, new Env(env)) !== 'break');
      return;
    }
    let value = this.evaluate(node.test, env);
    if (typeof value === 'number') {
      if (value < 0 || !Number.isInteger(value)) throw this.errorAt(node.test, `loop needs a whole number of times like 3, but got ${describeValue(value)}`);
      for (let i = 0; i < value; i++) {
        if (this.runLoopBody(node.body, new Env(env)) === 'break') break;
      }
      return;
    }
    if (typeof value !== 'boolean') {
      throw this.errorAt(node.test, `loop needs a number (how many times) or a yes/no check, but got ${describeValue(value)}`, 'Like: loop 3 => ...  or  loop lives > 0 => ...');
    }
    while (value) {
      if (this.runLoopBody(node.body, new Env(env)) === 'break') break;
      value = isTruthy(this.evaluate(node.test, env));
    }
  }

  // `while cond { }` / `do { } while cond`: any value can be the condition.
  execWhile(node, env) {
    if (node.post && this.runLoopBody(node.body, new Env(env)) === 'break') return;
    while (isTruthy(this.evaluate(node.test, env))) {
      if (this.runLoopBody(node.body, new Env(env)) === 'break') break;
    }
  }

  // `for (let i = 0; i < n; i++) { }`
  execCFor(node, env) {
    const loopEnv = new Env(env);
    if (node.init) this.exec(node.init, loopEnv);
    let iterEnv = loopEnv;
    while (!node.test || isTruthy(this.evaluate(node.test, iterEnv))) {
      if (this.runLoopBody(node.body, new Env(iterEnv)) === 'break') break;
      // like JS `let`: each pass gets its own copy of the loop names, so functions made inside keep that pass's value
      const next = new Env(env);
      for (const [name, slot] of iterEnv.slots) next.slots.set(name, { ...slot, history: [...slot.history] });
      iterEnv = next;
      if (node.update) this.exec(node.update, iterEnv);
    }
  }

  // A watcher whose condition errors is dropped, so the error shows once instead of after every line.
  watcherTest(watcher) {
    try {
      return isTruthy(this.evaluate(watcher.node.test, watcher.env));
    } catch (error) {
      this.watchers = this.watchers.filter((w) => w !== watcher);
      throw error;
    }
  }

  // Runs each `on condition => ...` block at the moment its condition turns true.
  checkWatchers() {
    // not while a live value is mid-calculation (an action inside it runs statements)
    if (!this.watchers.length || this.checkingWatchers || this.liveDepth > 0) return;
    this.checkingWatchers = true;
    try {
      for (const watcher of this.watchers) {
        const now = this.watcherTest(watcher);
        if (now && !watcher.was) {
          watcher.was = true;
          try {
            this.execBlock(watcher.node.body, new Env(watcher.env));
          } catch (signal) {
            if (!(signal instanceof ReturnSignal)) throw signal instanceof BreakSignal || signal instanceof ContinueSignal ? this.toError(signal) : signal;
          }
          // the block may have changed what it watches, so a later rise still counts
          watcher.was = this.watcherTest(watcher);
        } else if (!now) {
          watcher.was = false;
        }
      }
    } finally {
      this.checkingWatchers = false;
    }
  }

  runLoopBody(body, env) {
    try {
      this.execBlock(body, env);
    } catch (signal) {
      if (signal instanceof BreakSignal) return 'break';
      if (signal instanceof ContinueSignal) return 'continue';
      throw signal;
    }
    return 'next';
  }

  execFor(node, env) {
    const iterable = this.evaluate(node.iterable, env);
    if (node.unpack) return this.execForIn(node, iterable, env);
    let pairs;
    if (Array.isArray(iterable)) pairs = iterable.map((value, index) => [index, value]);
    else if (typeof iterable === 'string') pairs = [...iterable].map((ch, index) => [index, ch]);
    else if (iterable instanceof Map) pairs = [...iterable.entries()];
    else {
      const hint = typeof iterable === 'number' ? `To count, use a range: 1..${iterable} each i => ...` : null;
      throw this.errorAt(node.iterable, `Can't loop over ${describeValue(iterable)}`, hint);
    }
    for (const [key, value] of pairs) {
      const loopEnv = new Env(env);
      if (node.second) {
        loopEnv.slots.set(node.first, newSlot(key));
        loopEnv.slots.set(node.second, newSlot(value));
      } else {
        loopEnv.slots.set(node.first, newSlot(iterable instanceof Map ? key : value));
      }
      if (this.runLoopBody(node.body, loopEnv) === 'break') break;
    }
  }

  // `for x in items` / `for k, v in pairs` / `for (const [k, v] of entries)`: values, or keys of a map.
  execForIn(node, iterable, env) {
    let items;
    if (Array.isArray(iterable)) items = iterable;
    else if (typeof iterable === 'string') items = [...iterable];
    else if (iterable instanceof Map) items = node.names.length > 1 ? [...iterable.entries()] : [...iterable.keys()];
    else if (typeof iterable === 'number' && Number.isInteger(iterable) && iterable >= 0) items = Array.from({ length: iterable }, (_, i) => i);
    else throw this.errorAt(node.iterable, `Can't loop over ${describeValue(iterable)}`);
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const loopEnv = new Env(env);
      if (node.names.length === 1) loopEnv.slots.set(node.names[0], newSlot(item));
      else {
        const parts = Array.isArray(item) ? item : [index, item];
        node.names.forEach((name, i) => loopEnv.slots.set(name, newSlot(parts[i] ?? null)));
      }
      if (this.runLoopBody(node.body, loopEnv) === 'break') break;
    }
  }

  execTry(node, env) {
    if (node.finalizer) {
      try {
        return this.execTry({ ...node, finalizer: null }, env);
      } finally {
        this.execBlock(node.finalizer, new Env(env));
      }
    }
    if (!node.handler) return this.execBlock(node.body, new Env(env));
    try {
      return this.execBlock(node.body, new Env(env));
    } catch (signal) {
      let caught;
      if (signal instanceof ThrowSignal) caught = signal.value;
      else if (signal instanceof CobaltError) caught = signal.message;
      else if (signal instanceof RangeError && String(signal.message).includes('call stack')) caught = 'Your code goes too deep';
      else throw signal;
      const handlerEnv = new Env(env);
      if (node.name) handlerEnv.slots.set(node.name, newSlot(caught));
      return this.execBlock(node.handler, handlerEnv);
    }
  }

  execRewind(node, env) {
    const slot = this.findSlot(node.name, node.nameToken, env);
    if (slot.live) throw this.errorAt(node.nameToken, `\`${node.name}\` is a live value, so it has no past to rewind`);
    if (slot.constant) throw this.errorAt(node.nameToken, `\`${node.name}\` is locked and can't change`);
    const steps = node.steps ? this.evaluate(node.steps, env) : 1;
    if (typeof steps !== 'number' || !Number.isInteger(steps) || steps < 1) {
      throw this.errorAt(node.steps, `rewind needs a whole number of steps like 1 or 2, but got ${describeValue(steps)}`);
    }
    const available = slot.history.length - 1;
    if (steps > available) {
      const plural = available === 1 ? 'value' : 'values';
      throw this.errorAt(node.nameToken, `Can't rewind \`${node.name}\` ${steps} step(s): it only has ${available} earlier ${plural}`);
    }
    slot.history.length -= steps;
    slot.value = snapshot(slot.history[slot.history.length - 1]);
  }

  // ---------- variables ----------
  // Finds a variable made by the program (not a built-in).
  findUserSlot(name, env) {
    for (let scope = env; scope && scope !== this.builtinEnv; scope = scope.parent) {
      const slot = scope.slots.get(name);
      if (slot) return slot;
    }
    return null;
  }

  findSlot(name, node, env) {
    const slot = env.find(name);
    if (!slot) throw this.errorAt(node, `\`${name}\` is not defined`, hintForName(name, env.allNames()));
    return slot;
  }

  readSlot(slot, name, node) {
    if (!slot.live) return slot.value;
    if (slot.computing) throw this.errorAt(node, `The live value \`${name}\` depends on itself`);
    slot.computing = true;
    this.liveDepth = (this.liveDepth ?? 0) + 1;
    try {
      return this.evaluate(slot.live.expression, slot.live.env);
    } finally {
      slot.computing = false;
      this.liveDepth--;
    }
  }

  record(slot, value) {
    slot.value = value;
    slot.history.push(snapshot(value));
    if (slot.history.length > MAX_HISTORY) slot.history.shift();
  }

  // Sets a variable, list item or map key; shared by `:=`, `+=` and by input bindings.
  store(target, value, env) {
    if (target.type === 'Identifier') {
      const slot = this.findUserSlot(target.name, env);
      if (!slot) {
        const hint = hintForName(target.name, env.allNames().filter((n) => !this.builtinEnv.slots.has(n))) ?? `Set it first with: ${target.name} := ...`;
        throw this.errorAt(target, `\`${target.name}\` doesn't exist yet`, hint);
      }
      if (slot.constant) throw this.errorAt(target, `\`${target.name}\` is locked and can't be changed`, 'It was made with `lock`; drop the `lock` if it needs to change');
      slot.live = null;
      this.record(slot, value);
    } else {
      const object = this.evaluate(target.object, env);
      const key = target.type === 'Index' ? this.evaluate(target.index, env) : target.name;
      if (Array.isArray(object)) object[this.checkIndex(object, key, target)] = value;
      else if (object instanceof Map) object.set(String(key), value);
      else if (object instanceof CobaltClass) object.statics.set(String(key), value);
      else throw this.errorAt(target, `Can't change items inside ${describeValue(object)}`);
    }
    this.checkWatchers();
  }

  assign(node, env) {
    const { target, op } = node;
    let value;
    if (op === '=') {
      value = this.evaluate(node.value, env);
    } else {
      const current = this.evaluate(target, env);
      value = this.binary(op.slice(0, -1), current, this.evaluate(node.value, env), node);
    }
    this.store(target, value, env);
  }

  // ---------- expressions ----------
  evaluate(node, env) {
    switch (node.type) {
      case 'If':
        return this.exec(node, env) ?? null;
      case 'Literal':
        return node.value;
      case 'Template':
        return node.parts.map((part) => (typeof part === 'string' ? part : stringify(this.evaluate(part, env)))).join('');
      case 'Identifier':
        return this.readSlot(this.findSlot(node.name, node, env), node.name, node);
      case 'List':
        return node.items.flatMap((item) => (item.type === 'Spread' ? this.spreadItems(this.evaluate(item.value, env), item) : [this.evaluate(item, env)]));
      case 'Map': {
        const map = new Map();
        for (const entry of node.entries) {
          if (entry.spread) {
            const other = this.evaluate(entry.spread, env);
            if (!(other instanceof Map)) throw this.errorAt(entry.spread, `Can only spread a map into a map, not ${describeValue(other)}`);
            for (const [k, v] of other) map.set(k, v);
          } else {
            map.set(entry.keyExpr ? stringify(this.evaluate(entry.keyExpr, env)) : entry.key, this.evaluate(entry.value, env));
          }
        }
        return map;
      }
      case 'Comprehension':
        return this.evaluateComprehension(node, env);
      case 'Spread':
        throw this.errorAt(node, '`...` only works inside a list, a map or the inputs of a call');
      case 'Function':
        return new CobaltFunction(node.name, node.params, node.body, env);
      case 'Unary': {
        const value = this.evaluate(node.operand, env);
        if (node.op === 'not') return !isTruthy(value);
        if (typeof value !== 'number') throw this.errorAt(node, `Can't make ${describeValue(value)} negative`);
        return -value;
      }
      case 'Logical': {
        const left = this.evaluate(node.left, env);
        if (node.op === 'and') return isTruthy(left) ? this.evaluate(node.right, env) : left;
        if (node.op === 'or') return isTruthy(left) ? left : this.evaluate(node.right, env);
        return left === null ? this.evaluate(node.right, env) : left; // ??
      }
      case 'Binary':
        return this.binary(node.op, this.evaluate(node.left, env), this.evaluate(node.right, env), node);
      case 'Range':
        if (!node.left || !node.right) {
          throw this.errorAt(node, 'A range needs both ends, like 1..10', 'Open ranges like 18.. only work as patterns in a `?` check');
        }
        return this.range(this.evaluate(node.left, env), this.evaluate(node.right, env), node, node.step ? this.evaluate(node.step, env) : null);
      case 'Between': {
        const value = this.evaluate(node.value, env);
        const low = this.evaluate(node.low, env);
        const high = this.evaluate(node.high, env);
        return this.binary('>=', value, low, node) && this.binary('<=', value, high, node);
      }
      case 'Call':
        return this.evaluateCall(node, env);
      case 'Index':
        return this.getItem(this.evaluate(node.object, env), this.evaluate(node.index, env), node);
      case 'Member':
        return this.evaluateMember(node, env);
      case 'Slice': {
        const object = this.evaluate(node.object, env);
        if (!Array.isArray(object) && typeof object !== 'string') throw this.errorAt(node, `Can't slice ${describeValue(object)}`);
        const [start, end, step] = [node.start, node.end, node.step].map((part) => (part ? this.evaluate(part, env) : null));
        const items = [...object];
        const n = items.length;
        const by = step ?? 1;
        if (!Number.isInteger(by) || by === 0) throw this.errorAt(node, 'The slice step must be a whole number other than 0');
        const fix = (i, fallback) => (i === null ? fallback : Math.max(by > 0 ? 0 : -1, Math.min(i < 0 ? n + i : i, by > 0 ? n : n - 1)));
        const from = fix(start, by > 0 ? 0 : n - 1);
        const to = fix(end, by > 0 ? n : -1);
        const picked = [];
        for (let i = from; by > 0 ? i < to : i > to; i += by) picked.push(items[i]);
        return typeof object === 'string' ? picked.join('') : picked;
      }
      case 'Match':
        return this.evaluateMatch(node, env);
      case 'NamedArg':
        throw this.errorAt(node, 'Named inputs like `size: 10` only work when calling an action');
      default:
        throw this.errorAt(node, `Unknown expression ${node.type}`);
    }
  }

  spreadItems(value, node) {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') return [...value];
    if (value instanceof Map) return [...value.keys()];
    throw this.errorAt(node, `Can't spread ${describeValue(value)}`);
  }

  evaluateComprehension(node, env) {
    const results = node.keyExpr ? new Map() : [];
    const walk = (index, scope) => {
      if (index === node.clauses.length) {
        if (node.keyExpr) results.set(stringify(this.evaluate(node.keyExpr, scope)), this.evaluate(node.element, scope));
        else results.push(this.evaluate(node.element, scope));
        this.checkSize(results.length ?? results.size, node);
        return;
      }
      const { names, iterable, conditions } = node.clauses[index];
      const source = this.evaluate(iterable, scope);
      const items = source instanceof Map ? (names.length > 1 ? [...source.entries()] : [...source.keys()]) : this.spreadItems(source, iterable);
      for (const item of items) {
        const inner = new Env(scope);
        if (names.length === 1) inner.slots.set(names[0], newSlot(item));
        else names.forEach((name, i) => inner.slots.set(name, newSlot(Array.isArray(item) ? item[i] ?? null : null)));
        if (conditions.every((c) => isTruthy(this.evaluate(c, inner)))) walk(index + 1, inner);
      }
    };
    walk(0, env);
    return results;
  }

  binary(op, left, right, node) {
    switch (op) {
      case '+':
        if (typeof left === 'number' && typeof right === 'number') return left + right;
        if (typeof left === 'string' || typeof right === 'string') {
          const text = [stringify(left), stringify(right)];
          this.checkSize(text[0].length + text[1].length, node);
          return text[0] + text[1];
        }
        if (Array.isArray(left) && Array.isArray(right)) {
          this.checkSize(deepSize(left) + deepSize(right), node);
          return [...left, ...right];
        }
        break;
      case '*':
        if (typeof left === 'number' && typeof right === 'number') return left * right;
        if ((typeof left === 'string' || Array.isArray(left)) && Number.isInteger(right) && right >= 0) {
          this.checkSize((typeof left === 'string' ? left.length : deepSize(left)) * right, node);
          return typeof left === 'string' ? left.repeat(right) : Array.from({ length: right }, () => left).flat();
        }
        break;
      case '-':
      case '/':
      case '//':
      case '%':
      case '**':
        if (typeof left === 'number' && typeof right === 'number') {
          if (op === '-') return left - right;
          if (op === '**') return left ** right;
          if (right === 0) throw this.errorAt(node, "Can't divide by zero");
          if (op === '/') return left / right;
          if (op === '//') return Math.floor(left / right);
          return ((left % right) + right) % right;
        }
        break;
      case '==':
        return deepEqual(left, right);
      case '!=':
        return !deepEqual(left, right);
      case '<':
      case '>':
      case '<=':
      case '>=':
        if ((typeof left === 'number' && typeof right === 'number') || (typeof left === 'string' && typeof right === 'string')) {
          if (op === '<') return left < right;
          if (op === '>') return left > right;
          if (op === '<=') return left <= right;
          return left >= right;
        }
        throw this.errorAt(node, `Can't compare ${describeValue(left)} and ${describeValue(right)} with \`${op}\``);
      case 'has':
        return this.contains(left, right, node);
      case 'in':
        return this.contains(right, left, node);
      case 'not in':
        return !this.contains(right, left, node);
      case 'instanceof':
        return this.isInstance(left, right);
    }
    const hint = op === '+' ? 'To join text and a number, put it inside the text: "Score: {score}"' : null;
    throw this.errorAt(node, `Can't use \`${op}\` on ${describeValue(left)} and ${describeValue(right)}`, hint);
  }

  // `x instanceof Thing`: Cobalt objects remember their class; built-in kinds match by name.
  isInstance(value, kind) {
    if (value instanceof Map && value.class && kind instanceof CobaltClass) {
      for (let cls = value.class; cls; cls = cls.parent) if (cls === kind) return true;
      return false;
    }
    if (kind instanceof Builtin && ['int', 'float', 'num'].includes(kind.name)) return typeof value === 'number';
    if (kind instanceof Builtin && ['str', 'String'].includes(kind.name)) return typeof value === 'string';
    if (kind instanceof Builtin && ['list', 'tuple'].includes(kind.name)) return Array.isArray(value);
    if (kind instanceof Builtin && kind.name === 'dict') return value instanceof Map;
    if (kind instanceof Builtin && kind.name === 'bool') return typeof value === 'boolean';
    const name = kind?.name ?? stringify(kind);
    return typeName(value) === String(name).toLowerCase() || (name === 'Array' && Array.isArray(value)) || (name === 'Object' && value instanceof Map);
  }

  checkSize(size, node) {
    if (size > MAX_SIZE) throw this.errorAt(node, `That would make something with ${size} items; the limit is ${MAX_SIZE}`);
  }

  range(start, end, node, by = null) {
    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      throw this.errorAt(node, `Ranges need whole numbers, like 1..10, but got ${describeValue(start)} and ${describeValue(end)}`);
    }
    if (by !== null && (typeof by !== 'number' || by <= 0)) throw this.errorAt(node, `The step after \`by\` must be a number above 0, but got ${describeValue(by)}`, 'Like: 1..10 by 2');
    this.checkSize(Math.floor(Math.abs(end - start) / (by ?? 1)) + 1, node);
    const step = (start <= end ? 1 : -1) * (by ?? 1);
    const result = [];
    for (let i = start; step > 0 ? i <= end : i >= end; i += step) result.push(i);
    return result;
  }

  contains(container, item, node) {
    if (Array.isArray(container)) return container.some((element) => deepEqual(element, item));
    if (typeof container === 'string') return container.includes(stringify(item));
    if (container instanceof Map) return container.has(String(item));
    throw this.errorAt(node, `Can't look inside ${describeValue(container)}`);
  }

  // Splits call inputs into plain ones and named ones (`size: 10`). `bind: x` becomes a two-way link.
  evaluateArgs(argNodes, env) {
    const args = [];
    let named = null;
    for (const arg of argNodes) {
      if (arg.type === 'Spread') {
        args.push(...this.spreadItems(this.evaluate(arg.value, env), arg));
        continue;
      }
      if (arg.type !== 'NamedArg') {
        args.push(this.evaluate(arg, env));
        continue;
      }
      named ??= new Map();
      if (named.has(arg.name)) throw this.errorAt(arg, `The input \`${arg.name}\` is given twice`);
      named.set(arg.name, arg.name === 'bind' ? this.makeBinding(arg.value, env) : this.evaluate(arg.value, env));
    }
    return { args, named };
  }

  makeBinding(target, env) {
    if (!['Identifier', 'Index', 'Member'].includes(target.type)) {
      throw this.errorAt(target, '`bind:` needs a variable, like bind: name');
    }
    return new Binding(() => this.evaluate(target, env), (value) => this.store(target, value, env), target.name ?? 'value');
  }

  evaluateCall(node, env) {
    const { callee } = node;
    if (callee.type === 'Member') {
      const object = this.evaluate(callee.object, env);
      if (object === null && callee.optional) return null;
      const member = this.memberOf(object, callee.name, callee);
      if (member !== undefined) {
        const { args, named } = this.evaluateArgs(node.args, env);
        return this.callFunction(member, args, node, callee, named);
      }
      if (!(object instanceof Map && object.has(callee.name))) {
        const builtin = this.builtins.get(callee.name);
        if (!builtin) {
          throw this.errorAt(callee, `${describeValue(object)} has no method \`${callee.name}\``, hintForName(callee.name, [...this.builtins.keys()]));
        }
        const { args, named } = this.evaluateArgs(node.args, env);
        const result = this.callFunction(builtin, [object, ...args], node, callee, named);
        // JS/Python `items.sort()` and `items.reverse()` change the list itself
        if (Array.isArray(object) && Array.isArray(result) && result !== object && IN_PLACE.has(callee.name)) {
          object.splice(0, object.length, ...result);
          return object;
        }
        return result;
      }
    }
    const fn = this.evaluate(callee, env);
    const { args, named } = this.evaluateArgs(node.args, env);
    return this.callFunction(fn, args, node, callee, named);
  }

  callFunction(fn, args, node, calleeNode = null, named = null) {
    if (fn instanceof Builtin) {
      if (named && !fn.acceptsOptions) throw this.errorAt(node, `\`${fn.name}\` doesn't take named inputs like \`${[...named.keys()][0]}:\``);
      try {
        return fn.run(args, node, named ?? new Map());
      } catch (error) {
        if (error instanceof BuiltinError) throw this.errorAt(node, `\`${fn.name}\`: ${error.message}`, error.hint);
        throw error;
      }
    }
    if (fn instanceof CobaltClass) return this.construct(fn, args, named, node);
    if (fn instanceof SuperRef) { // `super(name)` in a constructor
      const init = fn.cls?.findMethod('constructor') ?? fn.cls?.findMethod('__init__') ?? fn.cls?.findMethod('init');
      if (init) this.callFunction(this.bindMethod(init.fn, fn.instance, init.owner), args, node, null, named);
      return null;
    }
    if (!(fn instanceof CobaltFunction)) {
      const isName = calleeNode?.type === 'Identifier';
      const name = isName ? `\`${calleeNode.name}\`` : describeValue(fn);
      let hint = null;
      if (isName && this.builtinEnv.slots.has(calleeNode.name)) hint = `Your variable ${name} hides the built-in ${name}; give your variable another name`;
      else if (node?.bare && node.args[0]?.type === 'List') hint = `To get an item, write ${calleeNode?.name ?? 'list'}[0] with no space before [`;
      else if (node?.bare && node.args.length === 1 && startsWithMinus(node.args[0])) {
        // `x -1`: a number before a minus means subtract, the same as `x - 1`
        if (typeof fn === 'number' && typeof args[0] === 'number') return fn + args[0];
        hint = `Put a space after the minus: ${calleeNode?.name ?? 'x'} - 1`;
      } else if (node?.bare) hint = 'Two values side by side means "call the first one"; did you miss an operator like + or *?';
      throw this.errorAt(calleeNode ?? node, `${name} is not an action, so it can't be called`, hint);
    }
    const label = fn.name ? `\`${fn.name}\`` : 'This action';
    const params = fn.params;
    if (args.length > params.length && !params.some((p) => p.rest)) {
      throw this.errorAt(node, `${label} takes ${params.length} input${params.length === 1 ? '' : 's'} but got ${args.length}`, params.length ? `Inputs: ${params.map((p) => p.name).join(', ')}` : null);
    }
    if (this.depth >= MAX_CALL_DEPTH) {
      throw this.errorAt(node, 'Too much recursion', `Actions can go ${MAX_CALL_DEPTH} calls deep; check that this one stops calling itself`);
    }
    const callEnv = new Env(fn.closure);
    if (named) {
      for (const key of named.keys()) {
        if (!params.some((p) => p.name === key)) {
          throw this.errorAt(node, `${label} has no input called \`${key}\``, hintForName(key, params.map((p) => p.name)));
        }
      }
    }
    params.forEach((param, i) => {
      let value;
      if (param.rest) value = args.slice(i); // `...rest` / `*args` collects the rest
      else if (i < args.length) value = args[i];
      else if (named?.has(param.name)) value = named.get(param.name);
      else if (param.fallback) value = this.evaluate(param.fallback, callEnv);
      else throw this.errorAt(node, `${label} is missing the input \`${param.name}\``, `Inputs: ${params.map((p) => p.name).join(', ')}`);
      if (value instanceof Binding) value = value.get();
      callEnv.slots.set(param.name, newSlot(value));
    });
    this.depth++;
    try {
      return this.execBlock(fn.body, callEnv);
    } catch (signal) {
      if (signal instanceof ReturnSignal) return signal.value;
      if (signal instanceof BreakSignal || signal instanceof ContinueSignal) throw this.toError(signal);
      throw signal;
    } finally {
      this.depth--;
    }
  }

  evaluateMember(node, env) {
    if (node.object.type === 'Identifier' && (node.name === 'history' || node.name === 'before')) {
      const slot = this.findSlot(node.object.name, node.object, env);
      const current = this.readSlot(slot, node.object.name, node.object);
      if (current instanceof Map && current.has(node.name)) return current.get(node.name); // a real map key wins
      if (slot.live) return node.name === 'history' ? [] : null;
      if (node.name === 'history') return slot.history.map(snapshot);
      return slot.history.length > 1 ? snapshot(slot.history[slot.history.length - 2]) : null;
    }
    const object = this.evaluate(node.object, env);
    if (object === null && node.optional) return null;
    const member = this.memberOf(object, node.name, node);
    if (member !== undefined) return member;
    if (object instanceof Map) return object.has(node.name) ? object.get(node.name) : null;
    if (typeof object === 'string' && node.name === 'message') return object; // a caught error's `.message`
    if (node.name === 'length' && (Array.isArray(object) || typeof object === 'string')) return object.length;
    // `scores.sort` works like `sort scores`
    if (this.coreNames.has(node.name)) return this.callFunction(this.builtins.get(node.name), [object], node, node);
    throw this.errorAt(node, `${describeValue(object)} has no property \`${node.name}\``, hintForName(node.name, [...this.coreNames]));
  }

  getItem(object, key, node) {
    if (Array.isArray(object)) return object[this.checkIndex(object, key, node)];
    if (typeof object === 'string') return object[this.checkIndex(object, key, node)];
    if (object instanceof Map) return object.has(String(key)) ? object.get(String(key)) : null;
    throw this.errorAt(node, `Can't use [ ] on ${describeValue(object)}`);
  }

  checkIndex(sequence, key, node) {
    if (!Number.isInteger(key)) throw this.errorAt(node, `Positions must be whole numbers, but got ${describeValue(key)}`);
    const index = key < 0 ? sequence.length + key : key;
    if (index < 0 || index >= sequence.length) {
      const hint = sequence.length ? `It has ${sequence.length} item(s), at positions 0 to ${sequence.length - 1}` : 'It is empty';
      throw this.errorAt(node, `Position ${key} is outside the ${Array.isArray(sequence) ? 'list' : 'text'}`, hint);
    }
    return index;
  }

  evaluateMatch(node, env) {
    if (node.breakable) { // `switch`: `break` leaves the switch
      try {
        return this.evaluateMatch({ ...node, breakable: false }, env);
      } catch (signal) {
        if (signal instanceof BreakSignal) return null;
        throw signal;
      }
    }
    const subject = this.evaluate(node.subject, env);
    if (node.fallthrough) {
      // JS `switch`: start at the matching case (or `default`) and run on into the cases below until `break`
      const isDefault = (c) => c.patterns.every((p) => p.type === 'Wildcard');
      let start = node.cases.findIndex((c) => !isDefault(c) && c.patterns.some((p) => this.matches(p, subject, env)));
      if (start < 0) start = node.cases.findIndex(isDefault);
      if (start < 0) return null;
      const caseEnv = new Env(env);
      let result = null;
      for (const matchCase of node.cases.slice(start)) result = this.execBlock(matchCase.body, caseEnv);
      return result;
    }
    for (const matchCase of node.cases) {
      if (matchCase.patterns.some((pattern) => this.matches(pattern, subject, env))) {
        return this.execBlock(matchCase.body, new Env(env));
      }
    }
    return null;
  }

  matches(pattern, subject, env) {
    if (pattern.type === 'Wildcard' || (pattern.type === 'Identifier' && pattern.name === '_')) return true;
    if (pattern.type === 'List') {
      return Array.isArray(subject) && subject.length === pattern.items.length
        && pattern.items.every((item, i) => this.matches(item, subject[i], env));
    }
    if (pattern.type === 'Range') {
      if (typeof subject !== 'number') return false;
      const low = pattern.left ? this.evaluate(pattern.left, env) : -Infinity; // `..12`: 12 or less
      const high = pattern.right ? this.evaluate(pattern.right, env) : Infinity; // `18..`: 18 or more
      return subject >= Math.min(low, high) && subject <= Math.max(low, high);
    }
    return deepEqual(this.evaluate(pattern, env), subject);
  }
}
