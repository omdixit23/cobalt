// Turns Cobalt source text into a list of tokens, including indent/dedent tokens for blocks.
import { CobaltError, FOREIGN_WORDS } from './errors.js';

export const KEYWORDS = new Set([
  'fx', 'give', 'loop', 'each', 'stop', 'skip', 'on', 'try', 'trap', 'fail', 'rewind', 'lock',
  'true', 'false', 'nil', 'and', 'or', 'not', 'has',
]);

// Longest first, so ":=" wins over ":".
const OPERATORS = [
  '**', '//', '==', '!=', '<=', '>=', '<-', '>>', '=>', ':=', '..', '??', '+=', '-=', '*=', '/=',
  '+', '-', '*', '/', '%', '<', '>', '(', ')', '[', ']', '{', '}', ',', ':', '.', '|', '?',
];

const WRONG_OPERATORS = {
  '===': 'Cobalt compares with `==`',
  '!==': 'Cobalt compares with `!=`',
  '&&': 'Cobalt uses the word `and`',
  '||': 'Cobalt uses the word `or`',
  '++': 'Cobalt uses `x += 1`',
  '--': 'Cobalt uses `x -= 1`',
  '|>': 'Cobalt passes values along with `>>`, like: scores >> sort >> out',
  '->': 'Cobalt uses `=>`, like: fx square n => n * n',
};

// A newline right after one of these does not end the statement.
const CONTINUES_LINE = new Set([
  '+', '-', '*', '/', '//', '%', '**', '==', '!=', '<', '>', '<=', '>=', ':=', '<-', '>>',
  '..', '??', '+=', '-=', '*=', '/=', ',', '(', '[', '{', ':', '.', '?', '|', 'and', 'or', 'not', 'has',
]);

export function tokenize(source, startLine = 1, startCol = 1) {
  const tokens = [];
  let pos = 0;
  let line = startLine;
  let col = startCol;
  let spaced = true; // was there a space (or line start) before the next token?
  const brackets = []; // newlines are ignored inside ( [ {
  const indents = [firstCodeIndent()]; // the first code line's indent is the base level

  const peek = (offset = 0) => source[pos + offset] ?? '';
  const advance = () => {
    const ch = source[pos++];
    if (ch === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  };
  const push = (type, value, tokLine, tokCol, length) => {
    tokens.push({ type, value, line: tokLine, col: tokCol, length, spaced });
    spaced = false;
  };
  const fail = (message, hint, length = 1, at = { line, col }) => {
    throw new CobaltError(message, { line: at.line, col: at.col, length, hint, kind: 'Syntax error' });
  };

  while (pos < source.length) {
    const ch = peek();
    const tokLine = line;
    const tokCol = col;

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      advance();
      spaced = true;
      continue;
    }
    if (ch === '~') {
      while (pos < source.length && peek() !== '\n') advance();
      continue;
    }
    if (ch === '\n') {
      advance();
      spaced = true;
      if (brackets.length === 0) newLine(tokLine, tokCol);
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let text = '';
      while (/[0-9_]/.test(peek())) text += advance();
      if (peek() === '.' && /[0-9]/.test(peek(1))) {
        text += advance();
        while (/[0-9_]/.test(peek())) text += advance();
      } else if (peek() === 'x' && /[0-9]/.test(peek(1))) { // a size like 360x360
        advance();
        let height = '';
        while (/[0-9]/.test(peek())) height += advance();
        push('size', [Number(text.replaceAll('_', '')), Number(height)], tokLine, tokCol, text.length + height.length + 1);
        continue;
      }
      if (/[A-Za-z_]/.test(peek())) fail(`A name can't start with a number`, 'Start names with a letter, like player2', col - tokCol + 1, { line: tokLine, col: tokCol });
      push('number', Number(text.replaceAll('_', '')), tokLine, tokCol, text.length);
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let text = '';
      while (/[A-Za-z0-9_]/.test(peek())) text += advance();
      push(KEYWORDS.has(text) ? 'keyword' : 'ident', text, tokLine, tokCol, text.length);
      continue;
    }
    if (ch === '"') {
      readString(tokLine, tokCol);
      continue;
    }

    const three = source.slice(pos, pos + 3);
    const two = source.slice(pos, pos + 2);
    const wrong = WRONG_OPERATORS[three] ? three : WRONG_OPERATORS[two] ? two : null;
    if (wrong && !(wrong === '--' && /[0-9]/.test(peek(2)))) {
      fail(`\`${wrong}\` is not a Cobalt operator`, WRONG_OPERATORS[wrong], wrong.length);
    }
    let op = OPERATORS.find((candidate) => source.startsWith(candidate, pos));
    if (op === '<-' && !startsLiveValue()) op = '<'; // so `x<-1` still means "x is less than -1"
    if (!op) {
      const hints = {
        '=': 'To set a value write `x := 5`; to compare write `==`; named inputs use `:`, like size: 10',
        '#': 'Comments start with `~`, like: ~ this is a note',
        ';': 'Put each statement on its own line',
        '!': 'Cobalt uses the word `not`',
        "'": 'Cobalt text uses double quotes: "like this"',
      };
      if (ch === '=') {
        // `let x = 5`: point at the `let`, since that's the habit to change
        let first = tokens.length;
        while (first > 0 && !['newline', 'indent', 'dedent'].includes(tokens[first - 1].type)) first--;
        const word = tokens[first];
        if (word && word.type === 'ident' && Object.hasOwn(FOREIGN_WORDS, word.value) && FOREIGN_WORDS[word.value] === FOREIGN_WORDS.let) {
          fail(`\`${word.value}\` is not a Cobalt word`, FOREIGN_WORDS.let, word.length, word);
        }
      }
      fail(ch === '=' ? '`=` is not used in Cobalt' : `Unexpected character \`${String.fromCodePoint(source.codePointAt(pos))}\``, hints[ch] ?? null);
    }
    for (let i = 0; i < op.length; i++) advance();
    if (op === '(' || op === '[' || op === '{') brackets.push({ op, line: tokLine, col: tokCol });
    if (op === ')' || op === ']' || op === '}') {
      const open = brackets.pop();
      const want = { '(': ')', '[': ']', '{': '}' };
      if (!open) fail(`This \`${op}\` has nothing to close`, null, 1, { line: tokLine, col: tokCol });
      if (want[open.op] !== op) fail(`Expected \`${want[open.op]}\` to close the \`${open.op}\` but found \`${op}\``, null, 1, { line: tokLine, col: tokCol });
    }
    push('op', op, tokLine, tokCol, op.length);
  }

  if (brackets.length) {
    const open = brackets[brackets.length - 1];
    fail(`This \`${open.op}\` is never closed`, `Add a \`${{ '(': ')', '[': ']', '{': '}' }[open.op]}\``, 1, open);
  }
  const last = tokens[tokens.length - 1];
  if (last && last.type !== 'newline') push('newline', '\n', line, col, 1);
  while (indents.length > 1) {
    indents.pop();
    push('dedent', '', line, col, 1);
  }
  push('eof', '', line, col, 1);
  return tokens;

  function firstCodeIndent() {
    let from = 0;
    while (from < source.length) {
      const { text, end } = readIndent(from);
      if (end < source.length && '\r\n~'.includes(source[end])) {
        while (from < source.length && source[from] !== '\n') from++;
        from++;
        continue;
      }
      return text;
    }
    return '';
  }

  // Measures the spaces/tabs at the start of the line beginning at `from`.
  function readIndent(from) {
    let end = from;
    while (source[end] === ' ' || source[end] === '\t') end++;
    return { text: source.slice(from, end), end };
  }

  // At a line break (outside brackets): end the statement, and open or close indented blocks.
  function newLine(breakLine, breakCol) {
    // find the next line that has code on it
    let start = pos;
    let nextLine = line;
    while (true) {
      const { text, end } = readIndent(start);
      const ch = source[end];
      if (ch === '\r' && source[end + 1] === '\n') { start = end + 2; nextLine++; continue; }
      if (ch === '\n') { start = end + 1; nextLine++; continue; }
      if (ch === '~') {
        let skip = end;
        while (skip < source.length && source[skip] !== '\n') skip++;
        if (skip >= source.length) return;
        start = skip + 1;
        nextLine++;
        continue;
      }
      if (end >= source.length) return; // only blank lines left; the end of the file closes blocks
      const last = tokens[tokens.length - 1];
      while (pos < start) advance(); // skip the blank lines in between
      if (!last || last.type === 'newline') return; // nothing to end yet
      if (CONTINUES_LINE.has(last.value) && last.type === 'op' || last.type === 'keyword' && CONTINUES_LINE.has(last.value)) return;
      const rest = source.slice(end, end + 2);
      const continuation = rest === '>>' || rest[0] === '|' || (rest[0] === '.' && rest[1] !== '.');
      const top = indents[indents.length - 1];
      const at = { line: nextLine, col: text.length + 1 };
      if (!text.startsWith(top) && !top.startsWith(text)) {
        fail('This line mixes tabs and spaces differently from the lines above', 'Indent with spaces only (or tabs only), the same way on every line', Math.max(1, text.length), { line: nextLine, col: 1 });
      }
      if (continuation) {
        // `| ...` / `>> ...` / `.name` carry on the line above, after closing any deeper blocks
        if (text.length < top.length) {
          push('newline', '\n', breakLine, breakCol, 1);
          while (indents.length > 1 && text.length < indents[indents.length - 1].length) {
            indents.pop();
            push('dedent', '', at.line, at.col, 1);
          }
        }
        return;
      }
      push('newline', '\n', breakLine, breakCol, 1);
      if (text.length > top.length) {
        indents.push(text);
        push('indent', '', at.line, 1, Math.max(1, text.length));
      } else if (text.length < top.length) {
        while (indents.length > 1 && text.length < indents[indents.length - 1].length) {
          indents.pop();
          push('dedent', '', at.line, at.col, 1);
        }
        if (indents[indents.length - 1] !== text) {
          fail("This line's indent doesn't line up with any line above it", 'Line it up exactly with the block it belongs to', Math.max(1, text.length), { line: nextLine, col: 1 });
        }
      }
      return;
    }
  }

  // `<-` only makes sense right after a name at the start of a statement.
  function startsLiveValue() {
    const name = tokens[tokens.length - 1];
    const before = tokens[tokens.length - 2];
    if (!name || name.type !== 'ident') return false;
    return !before || ['newline', 'indent', 'dedent'].includes(before.type);
  }

  // Text supports {values} inside it: "Hi {name}!"
  function readString(tokLine, tokCol) {
    advance(); // opening quote
    const parts = [];
    let text = '';
    while (true) {
      if (pos >= source.length || peek() === '\n') {
        throw new CobaltError('This text is missing its closing quote `"`', {
          line: tokLine, col: tokCol, kind: 'Syntax error', hint: 'Add a `"` at the end of the text',
        });
      }
      const ch = advance();
      if (ch === '"') break;
      if (ch === '\\') {
        if (pos >= source.length || peek() === '\n') continue; // reported as a missing quote above
        const escaped = advance();
        const map = { n: '\n', t: '\t', '"': '"', '\\': '\\', '{': '{', '}': '}' };
        if (!(escaped in map)) fail(`Unknown escape \`\\${escaped}\``, 'Use \\n, \\t, \\", \\\\, \\{ or \\}');
        text += map[escaped];
        continue;
      }
      if (ch === '{') {
        if (text) parts.push(text);
        text = '';
        parts.push(readInterpolation());
        continue;
      }
      text += ch;
    }
    if (text || parts.length === 0) parts.push(text);
    const length = Math.max(2, col - tokCol);
    if (parts.length === 1 && typeof parts[0] === 'string') push('string', parts[0], tokLine, tokCol, length);
    else push('template', parts, tokLine, tokCol, length);
  }

  function readInterpolation() {
    const codeLine = line;
    const codeCol = col;
    let code = '';
    let braces = 1;
    while (true) {
      if (pos >= source.length || peek() === '\n') {
        throw new CobaltError('A `{` inside this text is never closed', {
          line: codeLine, col: codeCol - 1, kind: 'Syntax error', hint: 'Add a `}`, or write \\{ to show a real brace',
        });
      }
      const ch = advance();
      if (ch === '"') {
        code += ch;
        while (pos < source.length && peek() !== '"' && peek() !== '\n') {
          if (peek() === '\\') code += advance();
          code += advance();
        }
        if (peek() === '"') code += advance();
        continue;
      }
      if (ch === '{') braces++;
      if (ch === '}' && --braces === 0) break;
      code += ch;
    }
    return { code, line: codeLine, col: codeCol };
  }
}
