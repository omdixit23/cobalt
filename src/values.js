// Cobalt's value kinds and the helpers every part of Cobalt shares.

export class CobaltFunction {
  constructor(name, params, body, closure) {
    this.name = name;
    this.params = params; // [{ name, fallback }] where fallback is a default-value expression or null
    this.body = body;
    this.closure = closure;
  }
}

// A class: `class Dog extends Animal { ... }`. Calling it makes an object (a map that knows its class).
export class CobaltClass {
  constructor(name, parent, closure) {
    this.name = name;
    this.parent = parent;
    this.closure = closure;
    this.methods = new Map(); // name -> { fn, getter }
    this.statics = new Map();
    this.fields = []; // [{ name, value }] expressions, set on each new object
  }
  findMethod(name) {
    for (let cls = this; cls; cls = cls.parent) if (cls.methods.has(name)) return { ...cls.methods.get(name), owner: cls };
    return null;
  }
}

// `super` inside a method: reaches the parent class's methods for this object.
export class SuperRef {
  constructor(instance, cls) {
    this.instance = instance;
    this.cls = cls;
  }
}

export class Builtin {
  constructor(name, run, acceptsOptions = false) {
    this.name = name;
    this.run = run;
    this.acceptsOptions = acceptsOptions;
  }
}

// A two-way link to a variable, made by `bind: name`. Inputs read and write through it.
export class Binding {
  constructor(get, set, label) {
    this.get = get;
    this.set = set;
    this.label = label;
  }
}

export class BuiltinError extends Error {
  constructor(message, hint = null) {
    super(message);
    this.hint = hint;
  }
}

export function isTruthy(value) {
  if (value === null || value === undefined || value === false || value === 0 || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (value instanceof Map) return value.size > 0;
  return true;
}

export function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]));
  if (a instanceof Map && b instanceof Map) {
    return a.size === b.size && [...a.entries()].every(([key, value]) => b.has(key) && deepEqual(value, b.get(key)));
  }
  return false;
}

export function typeName(value) {
  if (value === null || value === undefined) return 'nil';
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return 'text';
  if (Array.isArray(value)) return 'list';
  if (value instanceof Map) return 'map';
  if (value instanceof CobaltClass) return 'class';
  return 'function';
}

export function describeValue(value) {
  const name = typeName(value);
  return name === 'nil' || name === 'text' ? name : `a ${name}`;
}

export function formatNumber(n) {
  if (Number.isNaN(n)) return 'nan';
  if (!Number.isFinite(n)) return n > 0 ? 'infinity' : '-infinity';
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(12)));
}

// Turns any Cobalt value into display text. Nested text gets quotes: ["a", "b"].
export function stringify(value, nested = false) {
  if (value === null || value === undefined) return 'nil';
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string') return nested ? JSON.stringify(value) : value;
  if (Array.isArray(value)) return `[${value.map((item) => stringify(item, true)).join(', ')}]`;
  if (value instanceof Map) {
    const entries = [...value.entries()].map(([key, item]) => {
      const shownKey = /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ? key : JSON.stringify(key);
      return `${shownKey}: ${stringify(item, true)}`;
    });
    return `${value.class ? `${value.class.name} ` : ''}{${entries.join(', ')}}`;
  }
  if (value instanceof CobaltClass) return `<class ${value.name}>`;
  if (value instanceof CobaltFunction) return `<fn ${value.name ?? 'anonymous'}>`;
  if (value instanceof Builtin) return `<builtin ${value.name}>`;
  return String(value);
}

// Converts between Cobalt values and plain JSON-style data (for files, the web, and saving).
export function toPlain(value) {
  if (Array.isArray(value)) return value.map(toPlain);
  if (value instanceof Map) return Object.fromEntries([...value.entries()].map(([key, item]) => [key, toPlain(item)]));
  if (value instanceof CobaltFunction || value instanceof Builtin) return null;
  return value ?? null;
}

export function fromPlain(value) {
  if (Array.isArray(value)) return value.map(fromPlain);
  if (value && typeof value === 'object') return new Map(Object.entries(value).map(([key, item]) => [key, fromPlain(item)]));
  return value ?? null;
}

// History keeps copies, so changing a list later doesn't rewrite the past.
export function snapshot(value) {
  if (Array.isArray(value)) return value.map(snapshot);
  if (value instanceof Map) {
    const copy = new Map([...value.entries()].map(([key, item]) => [key, snapshot(item)]));
    if (value.class) copy.class = value.class;
    return copy;
  }
  return value;
}
