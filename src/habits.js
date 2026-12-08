// Names from JavaScript and Python that work in Cobalt too, so code written from habit just runs.
// Each one is a normal built-in, so it works both ways: `print(x)` and `items.append(x)`.
import { BuiltinError, CobaltFunction, isTruthy, deepEqual, stringify, typeName, toPlain, fromPlain } from './values.js';

// defineBuiltin and sleep come in as arguments: importing them from builtins.js would be a circular import
export function addHabitBuiltins(interp, table, { defineBuiltin, sleep }) {
  const define = (...spec) => defineBuiltin(table, ...spec);
  const alias = (name, to) => { table[name] = table[to]; };
  const call = (fn, args, node) => interp.callFunction(fn, fn instanceof CobaltFunction ? args.slice(0, fn.params.length) : args.slice(0, 1), node);
  const ns = (entries) => new Map(Object.entries(entries));
  const option = (options, name, fallback) => (options.has(name) ? options.get(name) : fallback);

  // ----- output and input -----
  const print = (args, _node, options) => {
    interp.write(args.map((value) => stringify(value)).join(stringify(option(options, 'sep', ' '))) + stringify(option(options, 'end', '\n')));
    return null;
  };
  define('print', ['...'], 'print("Hi", name)', print, true);
  alias('input', 'in');
  alias('puts', 'out');
  alias('println', 'out');
  table.console = ns({ log: table.out, info: table.out, warn: table.out, error: table.out, debug: table.out });

  // ----- making values -----
  define('range', ['number', 'number?', 'number?'], 'range(5)  or  range(1, 10, 2)', ([a, b, step = 1]) => {
    const [start, end] = b === undefined ? [0, a] : [a, b];
    if (step === 0) throw new BuiltinError("the step can't be 0");
    const out = [];
    for (let i = start; step > 0 ? i < end : i > end; i += step) {
      out.push(i);
      if (out.length > 10_000_000) throw new BuiltinError('that range is too big');
    }
    return out;
  });
  define('float', ['any'], 'float("2.5")', ([value]) => table.num.run([value], null, new Map()));
  define('bool', ['any'], 'bool(x)', ([value]) => isTruthy(value));
  define('list', ['any?'], 'list("abc")', ([value = []]) => {
    if (typeof value === 'string') return [...value];
    if (value instanceof Map) return [...value.keys()];
    return Array.isArray(value) ? [...value] : [value];
  });
  define('dict', ['any?'], 'dict(pairs)', ([value]) => {
    if (value instanceof Map) return new Map(value);
    return new Map((value ?? []).map(([key, item]) => [String(key), item]));
  });
  define('tuple', ['any?'], 'tuple(items)', ([value = []]) => [...value]);
  define('enumerate', ['sequence', 'number?'], 'enumerate(items)', ([items, start = 0]) => [...items].map((item, i) => [i + start, item]));
  define('zip', ['...'], 'zip(a, b)', (lists) => {
    const length = Math.min(...lists.map((l) => l.length));
    return Array.from({ length }, (_, i) => lists.map((l) => l[i]));
  });
  define('sorted', ['list', 'function?'], 'sorted(items, key=fx x => x.age, reverse=true)', ([items, keyFn], node, options) => {
    const result = table.sort.run([[...items], keyFn ?? option(options, 'key', undefined)].filter((x) => x !== undefined), node, new Map());
    return isTruthy(option(options, 'reverse', false)) ? result.reverse() : result;
  }, true);
  define('reversed', ['sequence'], 'reversed(items)', ([items]) => (typeof items === 'string' ? [...items].reverse().join('') : [...items].reverse()));
  define('any', ['list', 'function?'], 'any(items)', ([items, fn], node) => items.some((x) => isTruthy(fn ? call(fn, [x], node) : x)));
  define('all', ['list', 'function?'], 'all(items)', ([items, fn], node) => items.every((x) => isTruthy(fn ? call(fn, [x], node) : x)));
  alias('some', 'any');
  alias('every_one', 'all');
  define('typeof', ['any'], 'typeof x', ([value]) => ({ text: 'string', bool: 'boolean', map: 'object', list: 'object', nil: 'undefined' })[typeName(value)] ?? typeName(value));

  // Errors: `throw new Error("x")`, `raise ValueError("x")`; caught errors have `.message`.
  for (const name of ['Error', 'TypeError', 'ValueError', 'RangeError', 'KeyError', 'IndexError', 'RuntimeError', 'Exception', 'SyntaxError', 'NotImplementedError']) {
    define(name, ['any?'], `${name}("what went wrong")`, ([message = name]) => ns({ name, message: stringify(message) }));
  }

  // ----- list and text methods -----
  alias('append', 'push');
  define('extend', ['list', 'list'], 'items.extend(more)', ([items, more]) => { items.push(...more); return items; });
  define('concat', ['sequence', '...'], 'a.concat(b)', ([first, ...rest]) => (typeof first === 'string' ? first + rest.map((x) => stringify(x)).join('') : first.concat(...rest)));
  define('forEach', ['list', 'function'], 'items.forEach(x => print(x))', ([items, fn], node) => {
    items.forEach((item, i) => call(fn, [item, i], node));
    return null;
  });
  alias('for_each', 'forEach');
  alias('includes', 'contains');
  alias('indexOf', 'index_of');
  alias('index', 'index_of');
  define('lastIndexOf', ['sequence', 'any'], 'items.lastIndexOf(x)', ([items, x]) => (typeof items === 'string' ? items.lastIndexOf(stringify(x)) : items.findLastIndex((y) => deepEqual(x, y))));
  define('findIndex', ['list', 'function'], 'items.findIndex(x => x > 2)', ([items, fn], node) => items.findIndex((x, i) => isTruthy(call(fn, [x, i], node))));
  define('flat', ['list', 'number?'], 'items.flat()', ([items, depth = 1]) => items.flat(depth));
  define('flatMap', ['list', 'function'], 'items.flatMap(x => [x, x])', ([items, fn], node) => items.flatMap((x, i) => call(fn, [x, i], node)));
  define('shift', ['list'], 'items.shift()', ([items]) => items.shift() ?? null);
  define('unshift', ['list', '...'], 'items.unshift(x)', ([items, ...values]) => items.unshift(...values));
  define('at', ['sequence', 'number'], 'items.at(-1)', ([items, i]) => items.at(i) ?? null);
  define('fill', ['list', 'any'], 'items.fill(0)', ([items, value]) => items.fill(value));
  define('splice', ['list', 'number', 'number?', '...'], 'items.splice(1, 2)', ([items, start, count, ...add]) => items.splice(start, count ?? items.length, ...add));
  define('copy', ['any'], 'items.copy()', ([value]) => (Array.isArray(value) ? [...value] : value instanceof Map ? new Map(value) : value));
  define('clear', ['any'], 'items.clear()', ([value]) => {
    if (Array.isArray(value)) value.length = 0;
    else if (value instanceof Map) value.clear();
    return null;
  });
  define('repeat', ['text', 'number'], '"ab".repeat(3)', ([text, n]) => text.repeat(n));
  alias('toUpperCase', 'upper');
  alias('toLowerCase', 'lower');
  alias('strip', 'trim');
  define('lstrip', ['text'], 'text.lstrip()', ([text]) => text.trimStart());
  define('rstrip', ['text'], 'text.rstrip()', ([text]) => text.trimEnd());
  alias('trimStart', 'lstrip');
  alias('trimEnd', 'rstrip');
  alias('startsWith', 'starts_with');
  alias('startswith', 'starts_with');
  alias('endsWith', 'ends_with');
  alias('endswith', 'ends_with');
  alias('replaceAll', 'replace');
  define('charAt', ['text', 'number'], 'text.charAt(0)', ([text, i]) => text.charAt(i));
  define('charCodeAt', ['text', 'number?'], 'text.charCodeAt(0)', ([text, i = 0]) => text.charCodeAt(i));
  define('ord', ['text'], 'ord("a")', ([text]) => text.codePointAt(0));
  define('chr', ['number'], 'chr(97)', ([n]) => String.fromCodePoint(n));
  define('substring', ['text', 'number', 'number?'], 'text.substring(1, 3)', ([text, a, b]) => text.substring(a, b));
  define('substr', ['text', 'number', 'number?'], 'text.substr(1, 3)', ([text, a, n]) => text.substr(a, n));
  define('padStart', ['any', 'number', 'text?'], 'text.padStart(5, "0")', ([text, n, pad = ' ']) => stringify(text).padStart(n, pad));
  define('padEnd', ['any', 'number', 'text?'], 'text.padEnd(5)', ([text, n, pad = ' ']) => stringify(text).padEnd(n, pad));
  alias('rjust', 'padStart');
  alias('ljust', 'padEnd');
  define('zfill', ['any', 'number'], 'text.zfill(3)', ([text, n]) => stringify(text).padStart(n, '0'));
  define('capitalize', ['text'], 'text.capitalize()', ([text]) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase());
  define('isdigit', ['text'], 'text.isdigit()', ([text]) => /^\d+$/.test(text));
  define('isalpha', ['text'], 'text.isalpha()', ([text]) => /^[A-Za-z]+$/.test(text));
  define('isalnum', ['text'], 'text.isalnum()', ([text]) => /^[A-Za-z0-9]+$/.test(text));
  define('isupper', ['text'], 'text.isupper()', ([text]) => text === text.toUpperCase() && text !== text.toLowerCase());
  define('islower', ['text'], 'text.islower()', ([text]) => text === text.toLowerCase() && text !== text.toUpperCase());
  define('isspace', ['text'], 'text.isspace()', ([text]) => /^\s+$/.test(text));
  define('toString', ['any', 'number?'], 'x.toString()', ([value, base]) => (base && typeof value === 'number' ? value.toString(base) : stringify(value)));
  define('toFixed', ['number', 'number?'], 'x.toFixed(2)', ([n, digits = 0]) => n.toFixed(digits));
  define('format', ['text', '...'], '"{} and {}".format(a, b)', ([text, ...values]) => {
    let i = 0;
    return text.replace(/\{\}/g, () => stringify(values[i++] ?? ''));
  });

  // ----- map methods -----
  define('items', ['map'], 'person.items()', ([map]) => [...map.entries()]);
  alias('entries', 'items');
  define('get', ['any', 'any', 'any?'], 'person.get("name", "?")', ([container, key, fallback = null]) => {
    if (container instanceof Map) return container.has(String(key)) ? container.get(String(key)) : fallback;
    if (Array.isArray(container) && Number.isInteger(key)) return container.at(key) ?? fallback;
    return fallback;
  });
  define('set', ['any?', 'any?', 'any?'], 'map.set("k", v)  or  set(items)', (args) => {
    if (args[0] instanceof Map && args.length === 3) { args[0].set(String(args[1]), args[2]); return args[0]; }
    return table.unique.run([[...(args[0] ?? [])]], null, new Map());
  });
  define('has', ['collection', 'any'], 'map.has("k")', ([container, key], node) => interp.contains(container, key, node));
  alias('hasOwnProperty', 'has');
  alias('delete', 'remove');
  define('update', ['map', 'map'], 'a.update(b)', ([a, b]) => { for (const [k, v] of b) a.set(k, v); return null; });
  define('setdefault', ['map', 'any', 'any?'], 'm.setdefault(k, [])', ([map, key, value = null]) => {
    if (!map.has(String(key))) map.set(String(key), value);
    return map.get(String(key));
  });

  // ----- JavaScript's global objects -----
  const fn = (name, types, run) => {
    const holder = {};
    defineBuiltin(holder, name, types, `${name}(...)`, run);
    return holder[name];
  };
  table.Math = ns({
    PI: Math.PI, E: Math.E, floor: table.floor, ceil: table.ceil, abs: table.abs, sqrt: table.sqrt, min: table.min, max: table.max,
    sin: table.sin, cos: table.cos, tan: table.tan, atan2: table.atan2,
    round: fn('round', ['number'], ([x]) => Math.round(x)),
    random: fn('random', [], () => Math.random()),
    pow: fn('pow', ['number', 'number'], ([a, b]) => a ** b),
    log: fn('log', ['number'], ([x]) => Math.log(x)),
    log2: fn('log2', ['number'], ([x]) => Math.log2(x)),
    log10: fn('log10', ['number'], ([x]) => Math.log10(x)),
    exp: fn('exp', ['number'], ([x]) => Math.exp(x)),
    sign: fn('sign', ['number'], ([x]) => Math.sign(x)),
    trunc: fn('trunc', ['number'], ([x]) => Math.trunc(x)),
    hypot: fn('hypot', ['...'], (xs) => Math.hypot(...xs)),
    cbrt: fn('cbrt', ['number'], ([x]) => Math.cbrt(x)),
  });
  table.math = new Map([...table.Math, ['pi', Math.PI], ['e', Math.E], ['inf', Infinity]]);
  table.JSON = ns({
    stringify: fn('stringify', ['any', 'any?', 'any?'], ([value, _replacer, indent]) => JSON.stringify(toPlain(value), null, indent ?? undefined)),
    parse: table.parse_json,
  });
  table.json = ns({ dumps: table.JSON.get('stringify'), loads: table.parse_json });
  table.Object = ns({
    keys: fn('keys', ['map'], ([m]) => [...m.keys()]),
    values: fn('values', ['map'], ([m]) => [...m.values()]),
    entries: fn('entries', ['map'], ([m]) => [...m.entries()]),
    assign: fn('assign', ['map', '...'], ([target, ...sources]) => {
      for (const source of sources) for (const [k, v] of source) target.set(k, v);
      return target;
    }),
    fromEntries: table.dict,
    freeze: fn('freeze', ['any'], ([x]) => x),
  });
  table.Array = ns({
    isArray: fn('isArray', ['any'], ([x]) => Array.isArray(x)),
    from: fn('from', ['any', 'function?'], ([x, mapFn], node) => {
      const items = x instanceof Map && x.has('length') ? Array.from({ length: x.get('length') }, () => null) : table.list.run([x], node, new Map());
      return mapFn ? items.map((item, i) => call(mapFn, [item, i], node)) : items;
    }),
    of: fn('of', ['...'], (xs) => xs),
  });
  table.Number = ns({
    isInteger: fn('isInteger', ['any'], ([x]) => Number.isInteger(x)),
    isNaN: fn('isNaN', ['any'], ([x]) => Number.isNaN(x)),
    parseFloat: table.float, parseInt: table.int,
    MAX_SAFE_INTEGER: Number.MAX_SAFE_INTEGER, MIN_SAFE_INTEGER: Number.MIN_SAFE_INTEGER, EPSILON: Number.EPSILON,
  });
  define('parseInt', ['any', 'number?'], 'parseInt("42")', ([text, base = 10]) => {
    const n = parseInt(stringify(text), base);
    return Number.isNaN(n) ? NaN : n;
  });
  define('parseFloat', ['any'], 'parseFloat("2.5")', ([text]) => parseFloat(stringify(text)));
  alias('String', 'str');
  define('Number', ['any'], 'Number("5")', ([x]) => Number(toPlain(x)));
  alias('Boolean', 'bool');
  define('isNaN', ['any'], 'isNaN(x)', ([x]) => Number.isNaN(Number(x)));
  table.Infinity = Infinity;
  table.NaN = NaN;
  table.Date = ns({ now: fn('now', [], () => Date.now()) });
  table.__name__ = '__main__';
  define('setTimeout', ['function', 'number?'], 'setTimeout(() => ..., 1000)', ([callback, ms = 0], node) => {
    if (interp.builtins.has('after')) return interp.callFunction(interp.builtins.get('after'), [ms / 1000, callback], node);
    sleep(ms);
    return interp.callFunction(callback, [], node);
  });
  define('setInterval', ['function', 'number'], 'setInterval(() => ..., 1000)', ([callback, ms], node) => {
    if (interp.builtins.has('every')) return interp.callFunction(interp.builtins.get('every'), [ms / 1000, callback], node);
    throw new BuiltinError('repeating timers need an app window', 'Use a `window` block, or a loop with wait');
  });
  // ----- classes, async and modules -----
  define('isinstance', ['any', 'any'], 'isinstance(x, Dog)', ([value, kind]) =>
    (Array.isArray(kind) ? kind.some((k) => interp.isInstance(value, k)) : interp.isInstance(value, kind)));
  define('require', ['text'], 'const fs = require("fs")', ([spec], node) => interp.loadModule(spec, node));
  // Cobalt runs one step at a time, so `await` just waits: a "promise" is already its value.
  const same = fn('resolve', ['any?'], ([x = null]) => x);
  table.Promise = ns({ resolve: same, all: fn('all', ['list'], ([xs]) => xs), allSettled: fn('allSettled', ['list'], ([xs]) => xs), race: fn('race', ['list'], ([xs]) => xs[0] ?? null) });
  table.asyncio = ns({ run: same, gather: fn('gather', ['...'], (xs) => xs), sleep: table.wait });
  define('then', ['any', 'function'], 'value.then(x => ...)', ([value, callback], node) => call(callback, [value], node));
  define('catch', ['any', 'function?'], 'value.catch(e => ...)', ([value]) => value);
  // ----- tests: `test "adds" => assert 1 + 1 == 2`, and Jest's describe/it/expect -----
  define('test', ['text', 'function'], 'test "adds" => assert 1 + 1 == 2', ([name, body], node) => {
    try {
      interp.invoke(body, []);
      interp.write(`  \u2713 ${name}\n`);
    } catch (error) {
      process.exitCode = 1;
      interp.write(`  \u2717 ${name}: ${error.message}${error.line ? ` (line ${error.line})` : ''}\n`);
    }
    return null;
  });
  alias('it', 'test');
  define('describe', ['text', 'function'], 'describe("math", () => { ... })', ([name, body], node) => {
    interp.write(`${name}\n`);
    interp.invoke(body, []);
    return null;
  });
  define('assert_equal', ['any', 'any', 'text?'], 'assert_equal(add(1, 2), 3)', ([got, want, message]) => {
    if (!deepEqual(got, want)) throw new BuiltinError(message ?? `expected ${stringify(want, true)} but got ${stringify(got, true)}`);
    return null;
  });
  define('expect', ['any'], 'expect(add(1, 2)).toBe(3)', ([got]) => {
    const check = (ok, text) => { if (!ok) throw new BuiltinError(text); return null; };
    return ns({
      toBe: fn('toBe', ['any'], ([want]) => check(deepEqual(got, want), `expected ${stringify(want, true)} but got ${stringify(got, true)}`)),
      toEqual: fn('toEqual', ['any'], ([want]) => check(deepEqual(got, want), `expected ${stringify(want, true)} but got ${stringify(got, true)}`)),
      toBeTruthy: fn('toBeTruthy', [], () => check(isTruthy(got), `expected a true value but got ${stringify(got, true)}`)),
      toBeFalsy: fn('toBeFalsy', [], () => check(!isTruthy(got), `expected a false value but got ${stringify(got, true)}`)),
      toContain: fn('toContain', ['any'], ([item]) => check(interp.contains(got, item, null), `expected it to contain ${stringify(item, true)}`)),
      toBeGreaterThan: fn('toBeGreaterThan', ['number'], ([n]) => check(got > n, `expected more than ${n} but got ${stringify(got, true)}`)),
      toBeLessThan: fn('toBeLessThan', ['number'], ([n]) => check(got < n, `expected less than ${n} but got ${stringify(got, true)}`)),
      toThrow: fn('toThrow', [], () => {
        try { interp.invoke(got, []); } catch { return null; }
        throw new BuiltinError('expected it to fail, but it worked');
      }),
    });
  });
  table.typing = ns({ dataclass: same, List: null, Dict: null, Optional: null, Any: null, Enum: null, field: same });
  return table;
}

// Python's `sep.join(items)` puts the text first; Cobalt's `join items, sep` puts the list first. Both work.
export function joinEither(first, second) {
  if (typeof first === 'string' && Array.isArray(second)) [first, second] = [second, first];
  if (!Array.isArray(first)) throw new BuiltinError('needs a list of things to join');
  return first.map((item) => stringify(item)).join(second ?? '');
}

