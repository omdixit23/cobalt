// Friendly, Rust-style error messages for Cobalt.

export class CobaltError extends Error {
  constructor(message, { line = 0, col = 0, length = 1, hint = null, kind = 'Error' } = {}) {
    super(message);
    this.line = line;
    this.col = col;
    this.length = Math.max(1, length);
    this.hint = hint;
    this.kind = kind;
  }
}

// Words from other languages that people type by habit, and what Cobalt uses instead.
const SET = 'Cobalt sets values with `:=`, like: x := 5  (or `lock X := 5` for one that never changes)';
const CHECK = 'Cobalt checks with `?`, like: ? age >= 18 => out "adult" | _ => out "kid"';
const ACTION = 'Cobalt makes actions with `fx`, like: fx square n => n * n';
const LOOP = 'Cobalt repeats with `loop`, like: loop 3 => out "hi"  or  loop n > 0 => n -= 1';
export const FOREIGN_WORDS = {
  let: SET, var: SET, const: SET, val: SET,
  if: CHECK, elif: CHECK, else: CHECK, unless: CHECK, case: CHECK, match: CHECK, when: CHECK,
  function: ACTION, def: ACTION, func: ACTION, fn: ACTION, fun: ACTION,
  for: 'Cobalt goes through a list with `each`, like: scores each s => out s',
  foreach: 'Cobalt goes through a list with `each`, like: scores each s => out s',
  while: LOOP, repeat: LOOP, do: LOOP,
  return: 'Cobalt gives back a value with `give`, like: give total',
  break: 'Cobalt leaves a loop with `stop`',
  continue: 'Cobalt jumps to the next round of a loop with `skip`',
  throw: 'Cobalt raises an error with `fail`, like: fail "too big"',
  raise: 'Cobalt raises an error with `fail`, like: fail "too big"',
  catch: 'Cobalt catches errors with `| trap problem =>` under a `try =>` block',
  except: 'Cobalt catches errors with `| trap problem =>` under a `try =>` block',
  import: 'Cobalt loads another file with `use`, like: use "helpers.cbt"',
  require: 'Cobalt loads another file with `use`, like: use "helpers.cbt"',
  include: 'Cobalt loads another file with `use`, like: use "helpers.cbt"',
};

const COMMON_MISTAKES = {
  ...FOREIGN_WORDS,
  print: 'Cobalt shows things with `out`, like: out "Hi {name}"',
  println: 'Cobalt shows things with `out`, like: out "Hi {name}"',
  echo: 'Cobalt shows things with `out`, like: out "Hi {name}"',
  input: 'Cobalt asks a question with `in`, like: name := in "Your name?"',
  app: 'Cobalt opens a window with `window`, like: window "My App" => ...',
  null: 'Cobalt uses `nil` for "nothing"',
  None: 'Cobalt uses `nil` for "nothing"',
  undefined: 'Cobalt uses `nil` for "nothing"',
  True: 'Cobalt writes it in lowercase: `true`',
  False: 'Cobalt writes it in lowercase: `false`',
  console: 'Cobalt shows things with `out`, like: out "Hi"',
};

export function hintForName(name, knownNames) {
  if (Object.hasOwn(COMMON_MISTAKES, name)) return COMMON_MISTAKES[name];
  const close = closestName(name, knownNames);
  return close ? `did you mean \`${close}\`?` : null;
}

function closestName(name, candidates) {
  let best = null;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const distance = editDistance(name.toLowerCase(), candidate.toLowerCase());
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  const allowed = name.length <= 3 ? 1 : 2;
  return bestDistance <= allowed ? best : null;
}

function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const saved = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = saved;
    }
  }
  return row[b.length];
}

// Turns anything thrown while parsing or running into a CobaltError, so users never see a JS stack trace.
export function toFriendlyError(error) {
  if (error instanceof CobaltError) return error;
  if (error instanceof RangeError && String(error.message).includes('call stack')) {
    return new CobaltError('Your code is nested too deeply, or an action calls itself too many times', {
      hint: 'Try fewer nested brackets, or a loop instead of deep recursion',
    });
  }
  return new CobaltError(`Cobalt hit a limit or an internal problem (${error.message})`);
}

export function formatError(error, source, fileName, useColor) {
  const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
  const red = (text) => paint('1;31', text);
  const blue = (text) => paint('1;34', text);
  const cyan = (text) => paint('36', text);

  const lines = [red(`${error.kind}:`) + ` ${error.message}`];
  if (error.line > 0) {
    const codeLine = source.split(/\r?\n/)[error.line - 1] ?? '';
    const gutter = String(error.line).length;
    const pad = ' '.repeat(gutter);
    lines.push(`${pad}${blue('-->')} ${fileName}:${error.line}:${error.col}`);
    lines.push(`${pad} ${blue('|')}`);
    lines.push(`${blue(String(error.line))} ${blue('|')} ${codeLine}`);
    const caretStart = ' '.repeat(Math.max(0, error.col - 1));
    lines.push(`${pad} ${blue('|')} ${caretStart}${red('^'.repeat(error.length))}`);
  }
  if (error.hint) lines.push(`${cyan('hint:')} ${error.hint}`);
  return lines.join('\n');
}
