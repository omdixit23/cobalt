// Functions every Cobalt program can use without importing anything.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';
import { addHabitBuiltins, joinEither } from './habits.js';
import {
  Builtin, BuiltinError, CobaltFunction, isTruthy, deepEqual, typeName, describeValue, stringify, toPlain, fromPlain,
} from './values.js';

// Each builtin declares its input types; "?" marks optional inputs, "..." means any number.
export function defineBuiltin(table, name, types, usage, run, acceptsOptions = false) {
  table[name] = new Builtin(name, (args, node, options) => {
    checkArgs(types, usage, args);
    return run(args, node, options);
  }, acceptsOptions);
  table[name].minArgs = types.filter((type) => type !== '...' && !type.endsWith('?')).length;
}

export function createBuiltins(interp) {
  const table = {};
  const define = (...spec) => defineBuiltin(table, ...spec);

  // Calls a function passed in by the user, giving it only as many inputs as it asks for.
  const callBack = (fn, args, node) => {
    const given = fn instanceof CobaltFunction ? args.slice(0, fn.params.length) : args.slice(0, 1);
    return interp.callFunction(fn, given, node);
  };

  // ----- basics -----
  define('use', ['text'], 'use "helpers.cbt"', ([file]) => interp.importFile(file));
  define('out', ['...'], 'out "Hello", name', (args) => {
    interp.write(args.map((value) => stringify(value)).join(' ') + '\n');
    return null;
  });
  define('in', ['text?'], 'name := in "Your name? "', ([prompt]) => {
    if (interp.readLine) return interp.readLine(prompt ?? '');
    if (prompt !== undefined) interp.write(prompt);
    return readLineSync();
  });
  define('len', ['collection'], 'len [1, 2, 3]', ([value]) => (value instanceof Map ? value.size : value.length));
  define('type', ['any'], 'type 42', ([value]) => typeName(value));
  define('str', ['any'], 'str 42', ([value]) => stringify(value));
  define('num', ['any'], 'num "42"', ([value]) => toNumber(value));
  define('int', ['any'], 'int 3.7', ([value]) => Math.trunc(toNumber(value)));

  // ----- math -----
  table.PI = Math.PI;
  define('round', ['number', 'number?'], 'round 3.14159, 2', ([value, digits = 0]) => {
    if (!Number.isInteger(digits) || digits < 0 || digits > 15) throw new BuiltinError('digits must be a whole number from 0 to 15');
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  });
  define('floor', ['number'], 'floor 3.7', ([value]) => Math.floor(value));
  define('ceil', ['number'], 'ceil 3.2', ([value]) => Math.ceil(value));
  define('abs', ['number'], 'abs(-5)', ([value]) => Math.abs(value));
  define('sqrt', ['number'], 'sqrt 16', ([value]) => {
    if (value < 0) throw new BuiltinError("can't take the square root of a negative number");
    return Math.sqrt(value);
  });
  define('sin', ['number'], 'sin PI / 2', ([value]) => Math.sin(value));
  define('cos', ['number'], 'cos 0', ([value]) => Math.cos(value));
  define('tan', ['number'], 'tan 0', ([value]) => Math.tan(value));
  define('atan2', ['number', 'number'], 'atan2(y, x)', ([y, x]) => Math.atan2(y, x));
  define('clamp', ['number', 'number', 'number'], 'clamp x, 0, 100', ([value, low, high]) => Math.min(Math.max(value, low), high));
  define('min', ['...'], 'min 3, 1, 2  or  min [3, 1, 2]', (args) => pickExtreme(args, 'min', (a, b) => a < b));
  define('max', ['...'], 'max 3, 1, 2  or  max [3, 1, 2]', (args) => pickExtreme(args, 'max', (a, b) => a > b));
  define('sum', ['list'], 'sum [1, 2, 3]', ([list]) =>
    list.reduce((total, item) => {
      if (typeof item !== 'number') throw new BuiltinError(`can only add numbers, but the list has ${describeValue(item)}`);
      return total + item;
    }, 0));
  define('random', ['any?', 'number?'], 'random()  or  random 1, 6  or  random list', ([first, second]) => {
    if (first === undefined) return Math.random();
    if (Array.isArray(first)) {
      if (!first.length) throw new BuiltinError("can't pick from an empty list");
      return first[Math.floor(Math.random() * first.length)];
    }
    if (!Number.isInteger(first) || !Number.isInteger(second)) throw new BuiltinError('needs two whole numbers', 'Use it like: random 1, 6');
    const low = Math.min(first, second);
    return low + Math.floor(Math.random() * (Math.abs(second - first) + 1));
  });

  // ----- lists -----
  define('push', ['list', 'any'], 'push list, item  or  list.push item', ([list, item]) => {
    list.push(item);
    return list;
  });
  define('pop', ['any', 'any?'], 'pop list  or  list.pop', ([list, at]) => {
    if (list instanceof Map) { // Python `d.pop(key)`
      const value = list.get(String(at)) ?? null;
      list.delete(String(at));
      return value;
    }
    if (!Array.isArray(list)) throw new BuiltinError('needs a list');
    if (!list.length) throw new BuiltinError("can't pop from an empty list");
    return at === undefined ? list.pop() : list.splice(at, 1)[0];
  });
  define('insert', ['list', 'number', 'any'], 'insert list, 0, item', ([list, index, item]) => {
    if (!Number.isInteger(index) || index < 0 || index > list.length) throw new BuiltinError(`position must be from 0 to ${list.length}`);
    list.splice(index, 0, item);
    return list;
  });
  define('remove', ['any', 'any'], 'remove list, position  or  remove map, key', ([container, key], node) => {
    if (Array.isArray(container) && !Number.isInteger(key)) { // Python `items.remove("x")` removes that value
      const at = container.findIndex((item) => deepEqual(item, key));
      if (at < 0) throw new BuiltinError(`${stringify(key, true)} is not in the list`);
      return container.splice(at, 1)[0];
    }
    if (Array.isArray(container)) return container.splice(interp.checkIndex(container, key, node), 1)[0];
    if (container instanceof Map) {
      const value = container.get(String(key)) ?? null;
      container.delete(String(key));
      return value;
    }
    throw new BuiltinError(`works on a list or map, not ${describeValue(container)}`);
  });
  define('sort', ['list', 'function?'], 'sort list  or  sort people, fx p => p.age', ([list, keyFn], node, options) => {
    keyFn ??= options.get('key');
    if (keyFn instanceof CobaltFunction && keyFn.params.length === 2) { // JS comparator `(a, b) => a - b`
      const sorted = [...list].sort((a, b) => {
        const order = interp.callFunction(keyFn, [a, b], node);
        return typeof order === 'number' ? order : 0;
      });
      return sorted;
    }
    const keyed = list.map((item) => ({ item, key: keyFn ? callBack(keyFn, [item], node) : item }));
    const kinds = new Set(keyed.map(({ key }) => typeof key));
    if (keyed.length && (kinds.size > 1 || !['number', 'string'].includes([...kinds][0]))) {
      throw new BuiltinError('can only sort a list of all numbers or all text');
    }
    const sorted = keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).map(({ item }) => item);
    if (isTruthy(options.get('reverse'))) sorted.reverse();
    return sorted;
  }, true);
  define('reverse', ['sequence'], 'reverse [1, 2, 3]', ([value]) =>
    (typeof value === 'string' ? [...value].reverse().join('') : [...value].reverse()));
  define('shuffle', ['list'], 'shuffle [1, 2, 3]', ([list]) => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  });
  define('unique', ['list'], 'unique [1, 1, 2]', ([list]) =>
    list.filter((item, i) => list.findIndex((other) => deepEqual(other, item)) === i));
  define('index_of', ['sequence', 'any'], 'index_of list, item', ([value, item]) =>
    (typeof value === 'string' ? value.indexOf(stringify(item)) : value.findIndex((element) => deepEqual(element, item))));
  // Python's map(fn, items) puts the action first; both orders work.
  const listThenFn = (args) => (Array.isArray(args[1]) || typeof args[1] === 'string' ? [[...args[1]], args[0]] : [typeof args[0] === 'string' ? [...args[0]] : args[0], args[1]]);
  define('map', ['any', 'any'], 'map list, fx x => x * 2', (args, node) => {
    const [list, fn] = listThenFn(args);
    if (!Array.isArray(list)) throw new BuiltinError('needs a list', 'Use it like: map list, fx x => x * 2');
    return list.map((item, index) => callBack(fn, [item, index], node));
  });
  define('filter', ['any', 'any'], 'filter list, fx x => x > 0', (args, node) => {
    const [list, fn] = listThenFn(args);
    if (!Array.isArray(list)) throw new BuiltinError('needs a list', 'Use it like: filter list, fx x => x > 0');
    return list.filter((item, index) => isTruthy(fn === null ? item : callBack(fn, [item, index], node)));
  });
  define('reduce', ['list', 'function', 'any?'], 'reduce list, (fx total, x => total + x), 0', ([list, fn, start], node) => {
    if (start === undefined && !list.length) throw new BuiltinError('needs a starting value for an empty list');
    const run = (total, item) => interp.callFunction(fn, [total, item].slice(0, Math.max(2, fn.params?.length ?? 2)), node);
    return start === undefined ? list.reduce(run) : list.reduce(run, start);
  });
  define('find', ['sequence', 'any'], 'find list, fx x => x > 10', ([list, fn], node) => {
    if (typeof list === 'string') return list.indexOf(stringify(fn)); // Python `text.find("x")`
    return list.find((item, index) => isTruthy(callBack(fn, [item, index], node))) ?? null;
  });
  define('contains', ['collection', 'any'], 'contains list, item', ([container, item], node) => interp.contains(container, item, node));
  define('count', ['sequence', 'any'], 'count list, item', ([list, item]) =>
    (typeof list === 'string' ? list.split(stringify(item)).length - 1 : list.filter((element) => deepEqual(element, item)).length));
  define('slice', ['sequence', 'number', 'number?'], 'slice list, 1, 3', ([value, start, end]) => value.slice(start, end));

  // ----- text -----
  define('join', ['any', 'any?'], 'join ["a", "b"], ", "', ([list, separator]) => joinEither(list, separator));
  define('split', ['text', 'text?'], 'split "a,b", ","', ([text, separator]) =>
    (separator === undefined ? text.trim().split(/\s+/).filter(Boolean) : text.split(separator)));
  define('upper', ['text'], 'upper "hi"', ([text]) => text.toUpperCase());
  define('lower', ['text'], 'lower "HI"', ([text]) => text.toLowerCase());
  define('trim', ['text'], 'trim "  hi  "', ([text]) => text.trim());
  define('replace', ['text', 'text', 'text'], 'replace "hi there", "hi", "hello"', ([text, from, to]) => text.replaceAll(from, to));
  define('starts_with', ['text', 'text'], 'starts_with "cobalt", "co"', ([text, start]) => text.startsWith(start));
  define('ends_with', ['text', 'text'], 'ends_with "file.cbt", ".cbt"', ([text, end]) => text.endsWith(end));

  // ----- maps -----
  define('keys', ['collection'], 'keys person', ([map]) => (map instanceof Map ? [...map.keys()] : [...map.keys()]));
  define('values', ['collection'], 'values person', ([map]) => (map instanceof Map ? [...map.values()] : [...map]));

  // ----- data, files and the internet -----
  define('to_json', ['any'], 'to_json {name: "Kai"}', ([value]) => JSON.stringify(toPlain(value)));
  define('parse_json', ['text'], 'parse_json "{\\\\"a\\\\": 1}"', ([text]) => {
    try {
      return fromPlain(JSON.parse(text));
    } catch {
      throw new BuiltinError('that text is not valid JSON');
    }
  });
  define('read', ['text'], 'read "notes.txt"', ([file]) => {
    const full = programFile(interp.baseDir, file);
    try {
      return fs.readFileSync(full, 'utf8');
    } catch (error) {
      throw new BuiltinError(`couldn't read "${file}" (${error.code === 'ENOENT' ? 'file not found' : error.code})`);
    }
  });
  define('write', ['text', 'any'], 'write "notes.txt", "hello"', ([file, content]) => {
    const full = programFile(interp.baseDir, file);
    try {
      fs.writeFileSync(full, stringify(content));
    } catch (error) {
      throw new BuiltinError(`couldn't write "${file}" (${error.code})`);
    }
    return null;
  });
  define('save', ['text', 'any'], 'save "score", 10', ([key, value]) => {
    const data = readStore(interp);
    data[key] = toPlain(value);
    writeStore(interp.scriptName, data);
    return null;
  });
  define('load', ['text', 'any?'], 'load "score", 0', ([key, fallback = null]) => {
    const data = readStore(interp);
    return Object.hasOwn(data, key) ? fromPlain(data[key]) : fallback;
  });
  define('fetch', ['text'], 'fetch "https://example.com"', ([url]) => fetchSync(url));

  // ----- time -----
  define('time', [], 'time()', () => Date.now() / 1000);
  define('date', [], 'date()', () => new Date().toLocaleDateString('en-CA'));
  define('clock', [], 'clock()', () => new Date().toLocaleTimeString('en-GB'));
  define('wait', ['number'], 'wait 0.5', ([seconds]) => {
    if (!Number.isFinite(seconds) || seconds > 86400) throw new BuiltinError('needs a number of seconds up to 86400 (one day)');
    sleep(seconds * 1000);
    return null;
  });

  // ----- program -----
  define('assert', ['any', 'text?'], 'assert x > 0, "x must be positive"', ([condition, message = 'something was false']) => {
    if (!isTruthy(condition)) throw new BuiltinError(`check failed: ${message}`);
    return null;
  });
  define('exit', ['number?'], 'exit 0', ([code = 0]) => {
    if (!Number.isInteger(code) || code < 0 || code > 255) throw new BuiltinError('the exit code must be a whole number from 0 to 255');
    process.exit(code);
  });

  return addHabitBuiltins(interp, table, { defineBuiltin, sleep });
}

const TYPE_CHECKS = {
  any: () => true,
  number: (value) => typeof value === 'number',
  text: (value) => typeof value === 'string',
  list: (value) => Array.isArray(value),
  map: (value) => value instanceof Map,
  function: (value) => value instanceof CobaltFunction || value instanceof Builtin,
  sequence: (value) => typeof value === 'string' || Array.isArray(value),
  collection: (value) => typeof value === 'string' || Array.isArray(value) || value instanceof Map,
};
const TYPE_WORDS = {
  number: 'a number', text: 'text', list: 'a list', map: 'a map', function: 'a function',
  sequence: 'a list or text', collection: 'a list, text or map',
};

function checkArgs(types, usage, args) {
  if (types[0] === '...') return;
  const open = types.at(-1) === '...'; // `['text', '...']`: one text, then any number of inputs
  const fixed = open ? types.slice(0, -1) : types;
  const required = fixed.filter((type) => !type.endsWith('?')).length;
  if (args.length < required || (!open && args.length > types.length)) {
    const range = required === types.length ? `${required}` : `${required} to ${types.length}`;
    throw new BuiltinError(`needs ${range} input(s) but got ${args.length}`, `Use it like: ${usage}`);
  }
  args.slice(0, fixed.length).forEach((value, i) => {
    const type = fixed[i].replace('?', '');
    if (!TYPE_CHECKS[type](value)) {
      throw new BuiltinError(`input ${i + 1} should be ${TYPE_WORDS[type]}, but got ${describeValue(value)}`, `Use it like: ${usage}`);
    }
  });
}

function toNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string' && /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(value.trim())) return Number(value);
  throw new BuiltinError(`can't turn ${typeof value === 'string' ? JSON.stringify(value) : describeValue(value)} into a number`);
}

function pickExtreme(args, name, better) {
  const items = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  if (!items.length) throw new BuiltinError('needs at least one value', `Use it like: ${name} 3, 1, 2`);
  const kind = typeof items[0];
  if (!items.every((item) => typeof item === kind && (kind === 'number' || kind === 'string'))) {
    throw new BuiltinError('needs all numbers or all text');
  }
  return items.reduce((best, item) => (better(item, best) ? item : best));
}

// Keeps file access inside the program's folder, so a shared .cbt can't read or overwrite other files.
// ponytail: a junction/symlink inside the folder could still point out; add realpath checks if that matters.
export function programFile(baseDir, file, from = baseDir) {
  const text = String(file);
  const absolute = path.resolve(from, text);
  const inside = path.relative(baseDir, absolute);
  if (/^[\\/]{2}/.test(text) || inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) {
    throw new BuiltinError(`"${text}" is outside the program's folder. Put the file next to your .cbt file.`);
  }
  return absolute;
}

export function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, ms));
}

function readLineSync() {
  const bytes = [];
  const buffer = Buffer.alloc(1);
  while (true) {
    let read;
    try {
      read = fs.readSync(0, buffer, 0, 1, null);
    } catch (error) {
      if (error.code === 'EAGAIN') {
        sleep(10); // wait for input instead of spinning
        continue;
      }
      if (error.code === 'EOF') break;
      throw error;
    }
    if (read === 0) {
      if (!bytes.length) return null;
      break;
    }
    if (buffer[0] === 10) break;
    bytes.push(buffer[0]);
  }
  return Buffer.from(bytes).toString('utf8').replace(/\r$/, '');
}

// ----- save / load: one small JSON file per program, in ~/.cobalt/data -----
function storePath(scriptName) {
  const safe = String(scriptName).replace(/[^A-Za-z0-9_-]/g, '_') || 'repl';
  return path.join(os.homedir(), '.cobalt', 'data', `${safe}.json`);
}

// Falls back to the older shared file once, so data saved by Cobalt 0.2.0 isn't lost.
function readStore(interp) {
  for (const name of [interp.scriptName, interp.legacyName]) {
    if (!name) continue;
    try {
      return JSON.parse(fs.readFileSync(storePath(name), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') return {}; // a broken file: start fresh rather than pick up another program's data
    }
  }
  return {};
}

function writeStore(scriptName, data) {
  const file = storePath(scriptName);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

// ----- fetch: runs the download in a helper thread and waits for it, so Cobalt code stays simple -----
const FETCH_TIMEOUT_MS = 15000;
const FETCH_WORKER = `
const { workerData } = require('node:worker_threads');
(async () => {
  let result;
  try {
    const response = await fetch(workerData.url, { signal: AbortSignal.timeout(${FETCH_TIMEOUT_MS}) });
    result = { ok: response.ok, status: response.status, text: await response.text() };
  } catch (error) {
    result = { error: error.cause?.code ?? error.name ?? 'network error' };
  }
  workerData.port.postMessage(result);
  const flag = new Int32Array(workerData.shared);
  Atomics.store(flag, 0, 1);
  Atomics.notify(flag, 0);
})();`;

function fetchSync(url) {
  if (!/^https?:\/\//i.test(url)) throw new BuiltinError('the address must start with http:// or https://');
  const shared = new SharedArrayBuffer(4);
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(FETCH_WORKER, { eval: true, workerData: { url, shared, port: port2 }, transferList: [port2] });
  Atomics.wait(new Int32Array(shared), 0, 0, FETCH_TIMEOUT_MS + 2000);
  const message = receiveMessageOnPort(port1)?.message;
  worker.terminate();
  port1.close();
  if (!message) throw new BuiltinError('the download took too long');
  if (message.error) throw new BuiltinError(`couldn't reach ${url} (${message.error})`);
  if (!message.ok) throw new BuiltinError(`the website answered with error ${message.status}`);
  return message.text;
}
