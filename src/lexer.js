// Turns Cobalt source text into a list of tokens, including indent/dedent tokens for blocks.
import { CobaltError } from './errors.js';

export const KEYWORDS = new Set([
  'fx', 'give', 'loop', 'each', 'stop', 'skip', 'on', 'try', 'trap', 'fail', 'rewind', 'lock',
  'true', 'false', 'nil', 'and', 'or', 'not', 'has',
]);

// Longest first, so ":=" wins over ":".
const OPERATORS = [
  '**=', '...', '?.', '**', '//', '==', '!=', '<=', '>=', '<-', '>>', '=>', ':=', '..', '??', '+=', '-=', '*=', '/=', '%=', '->',
  '+', '-', '*', '/', '%', '<', '>', '(', ')', '[', ']', '{', '}', ',', ':', '.', '|', '?', '=', '@',
];

// Habits from JavaScript, Python and friends, read as the Cobalt they mean.
const SAME_AS = { '===': ['op', '=='], '!==': ['op', '!='], '&&': ['keyword', 'and'], '||': ['keyword', 'or'], '|>': ['op', '>>'] };
// Lines starting with these words open a `{ }` block (not a map).
const BLOCK_WORDS = new Set(['if', 'elif', 'else', 'while', 'for', 'function', 'def', 'fn', 'func', 'fun', 'class', 'try', 'catch',
  'except', 'finally', 'switch', 'match', 'do', 'loop', 'on', 'each', 'fx', 'async', 'interface', 'enum', 'struct', 'impl', 'trait',
  'export', 'static', 'get', 'set', 'public', 'private', 'protected', 'unless', 'when', 'with', 'test', 'describe', 'it']);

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
    if (ch === '~' || ch === '#' || (ch === '/' && peek(1) === '/' && isComment())) {
      while (pos < source.length && peek() !== '\n') advance();
      continue;
    }
    if (ch === '/' && peek(1) === '*') {
      while (pos < source.length && !(peek() === '*' && peek(1) === '/')) advance();
      advance(); advance();
      spaced = true;
      continue;
    }
    if (ch === '\n') {
      advance();
      spaced = true;
      if (brackets.length === 0 || brackets[brackets.length - 1].block) newLine(tokLine, tokCol);
      continue;
    }
    if (ch === '0' && /[xob]/i.test(peek(1)) && /[0-9a-f]/i.test(peek(2))) { // 0xff, 0o17, 0b101
      advance();
      const base = { x: 16, o: 8, b: 2 }[advance().toLowerCase()];
      let digits = '';
      while (/[0-9a-f_]/i.test(peek())) digits += advance();
      push('number', parseInt(digits.replaceAll('_', ''), base), tokLine, tokCol, digits.length + 2);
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
      if (/[eE]/.test(peek()) && /[0-9]/.test(peek(/[+-]/.test(peek(1)) ? 2 : 1))) { // 1e5, 2.5e-3
        text += advance();
        if (/[+-]/.test(peek())) text += advance();
        while (/[0-9]/.test(peek())) text += advance();
      }
      if (/[A-Za-z_]/.test(peek())) fail(`A name can't start with a number`, 'Start names with a letter, like player2', col - tokCol + 1, { line: tokLine, col: tokCol });
      push('number', Number(text.replaceAll('_', '')), tokLine, tokCol, text.length);
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let text = '';
      while (/[A-Za-z0-9_$]/.test(peek())) text += advance();
      if (/^[fFrRbBuU]$/.test(text) && /["']/.test(peek())) { // Python f"..." text
        readString(tokLine, tokCol);
        continue;
      }
      if (text === 'True' || text === 'False') text = text.toLowerCase();
      if (['null', 'None', 'undefined'].includes(text)) text = 'nil';
      push(KEYWORDS.has(text) ? 'keyword' : 'ident', text, tokLine, tokCol, text.length);
      continue;
    }
    if (ch === '$' && /[A-Za-z_]/.test(peek(1))) { // $name (jQuery-style names)
      advance();
      let text = '$';
      while (/[A-Za-z0-9_$]/.test(peek())) text += advance();
      push('ident', text, tokLine, tokCol, text.length);
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      readString(tokLine, tokCol);
      continue;
    }
    if (ch === ';') {
      advance();
      if (brackets.length && !brackets[brackets.length - 1].block) push('op', ';', tokLine, tokCol, 1);
      else if (!endsLine() && tokens.length && !['newline', 'indent', 'dedent'].includes(tokens[tokens.length - 1].type)) push('newline', '\n', tokLine, tokCol, 1);
      spaced = true;
      continue;
    }

    const three = source.slice(pos, pos + 3);
    const two = source.slice(pos, pos + 2);
    const same = SAME_AS[three] ? three : SAME_AS[two] ? two : null;
    if (same) {
      for (let i = 0; i < same.length; i++) advance();
      push(...SAME_AS[same], tokLine, tokCol, same.length);
      continue;
    }
    if ((two === '++' || two === '--') && !/[0-9]/.test(peek(2))) { // i++ / ++i mean i += 1
      advance(); advance();
      const op = two === '++' ? '+=' : '-=';
      if (endsValue(tokens[tokens.length - 1])) {
        push('op', op, tokLine, tokCol, 2);
        push('number', 1, tokLine, tokCol, 2);
      } else {
        while (peek() === ' ') advance();
        let name = '';
        while (/[A-Za-z0-9_$]/.test(peek())) name += advance();
        if (!name) fail(`\`${two}\` needs a name next to it`, `Like: count${two}`, 2, { line: tokLine, col: tokCol });
        push('ident', name, tokLine, tokCol, name.length);
        push('op', op, tokLine, tokCol, 2);
        push('number', 1, tokLine, tokCol, 2);
      }
      continue;
    }
    if (ch === '!' && peek(1) !== '=') {
      advance();
      push('keyword', 'not', tokLine, tokCol, 1);
      continue;
    }
    let op = OPERATORS.find((candidate) => source.startsWith(candidate, pos));
    if (op === '<-' && !startsLiveValue()) op = '<'; // so `x<-1` still means "x is less than -1"
    if (!op) {
      fail(`Unexpected character \`${String.fromCodePoint(source.codePointAt(pos))}\``, null);
    }
    for (let i = 0; i < op.length; i++) advance();
    if (op === ':' && endsLine() && (!brackets.length || brackets[brackets.length - 1].block)) {
      push('op', '=>', tokLine, tokCol, 1); // Python `if x:` means `if x =>`
      tokens[tokens.length - 1].synthetic = true;
      continue;
    }
    if (op === '{' && opensBlock()) {
      // `if (x) {` ... `}` is a block: the `{` acts as `=>`, the indentation does the rest, the `}` is dropped
      brackets.push({ op, line: tokLine, col: tokCol, block: true });
      if (!(tokens[tokens.length - 1].type === 'op' && tokens[tokens.length - 1].value === '=>')) {
        push('op', '=>', tokLine, tokCol, 1);
        tokens[tokens.length - 1].synthetic = true;
      }
      if (nextCode()[0] === '}') push('keyword', 'nil', tokLine, tokCol, 1);
      else if (closesOnLine()) {
        // `{ a; b }` on one line: indent it like a real block so `;` splits statements inside it
        brackets[brackets.length - 1].inline = true;
        push('newline', '\n', tokLine, tokCol, 1);
        indents.push(indents[indents.length - 1] + '\u0000');
        push('indent', '', tokLine, tokCol, 1);
      }
      continue;
    }
    if (op === '(' || op === '[' || op === '{') brackets.push({ op, line: tokLine, col: tokCol });
    if (op === ')' || op === ']' || op === '}') {
      const open = brackets.pop();
      const want = { '(': ')', '[': ']', '{': '}' };
      if (!open) fail(`This \`${op}\` has nothing to close`, null, 1, { line: tokLine, col: tokCol });
      if (want[open.op] !== op) fail(`Expected \`${want[open.op]}\` to close the \`${open.op}\` but found \`${op}\``, null, 1, { line: tokLine, col: tokCol });
      if (open.inline) {
        if (tokens[tokens.length - 1].type !== 'newline') push('newline', '\n', tokLine, tokCol, 1);
        indents.pop();
        push('dedent', '', tokLine, tokCol, 1);
      }
      if (open.block) continue;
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
      if (end < source.length && ('\r\n~#'.includes(source[end]) || source.startsWith('//', end))) {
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
      if (ch === '~' || ch === '#' || (ch === '/' && source[end + 1] === '/')) {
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

  // `//` is a comment unless it sits between two values, like `7 // 2` or `total // count`.
  function isComment() {
    if (!endsValue(tokens[tokens.length - 1])) return true;
    const rest = source.slice(pos + 2).split('\n')[0].trim();
    return !/^(-?[0-9(]|[A-Za-z_][A-Za-z0-9_.]*\s*($|[-+*/%)\],<>=!]))/.test(rest);
  }

  function endsValue(token) {
    if (!token) return false;
    if (['number', 'string', 'template', 'ident', 'size'].includes(token.type)) return true;
    if (token.type === 'keyword') return ['true', 'false', 'nil'].includes(token.value);
    return token.type === 'op' && [')', ']', '}'].includes(token.value);
  }

  // Only spaces or a comment until the end of the line?
  // Is the `{` just read closed later on this same line?
  function closesOnLine() {
    let depth = 1, quote = null;
    for (let at = pos; at < source.length && source[at] !== '\n'; at++) {
      const ch = source[at];
      if (quote) { if (ch === '\\') at++; else if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) return true;
    }
    return false;
  }

  function endsLine() {
    let at = pos;
    while (source[at] === ' ' || source[at] === '\t' || source[at] === '\r') at++;
    return at >= source.length || source[at] === '\n' || source[at] === '#' || source[at] === '~' || source.startsWith('//', at);
  }

  // The next character that isn't a space, newline or comment.
  function nextCode() {
    let at = pos;
    while (at < source.length) {
      if (' \t\r\n'.includes(source[at])) at++;
      else if (source[at] === '#' || source[at] === '~' || source.startsWith('//', at)) while (at < source.length && source[at] !== '\n') at++;
      else return source.slice(at);
    }
    return '';
  }

  // Is the `{` just read a block (if/function/class body) rather than a map?
  function opensBlock() {
    const last = tokens[tokens.length - 1];
    if (!last) return false;
    const rest = nextCode();
    const looksLikeMap = rest[0] === '}' || /^(\.\.\.|["'A-Za-z_$0-9][^\n:,}]*?["']?\s*[:,}])/.test(rest) && !/^[A-Za-z_]\w*\s*\(/.test(rest)
      && !/^(return|give|out|print|if|for|while|let|const|var)\b/.test(rest);
    if (last.type === 'op' && last.value === ')') return true;
    if (last.type === 'ident' && ['else', 'try', 'finally', 'do'].includes(last.value)) return true;
    if (last.type === 'keyword' && last.value === 'try') return true;
    if (last.type === 'op' && ['=', ':=', '(', '[', ',', ':', '<-', '>>', '?', '|', '??', 'and', 'or'].includes(last.value)) return false;
    if (last.type === 'ident' && ['return', 'give', 'yield', 'await', 'in'].includes(last.value)) return false;
    let first = tokens.length - 1;
    while (first > 0 && !['newline', 'indent', 'dedent'].includes(tokens[first - 1].type)) first--;
    const word = tokens[first];
    const blocky = word.type === 'op' && word.value === '?' || BLOCK_WORDS.has(word.value) || last.type === 'op' && last.value === '=>';
    return blocky && !looksLikeMap;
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
    const quote = advance(); // opening quote
    const triple = peek() === quote && peek(1) === quote;
    if (triple) { advance(); advance(); }
    const multiline = triple || quote === '`';
    const parts = [];
    let text = '';
    while (true) {
      if (pos >= source.length || (peek() === '\n' && !multiline)) {
        throw new CobaltError('This text is missing its closing quote `"`', {
          line: tokLine, col: tokCol, kind: 'Syntax error', hint: 'Add a `"` at the end of the text',
        });
      }
      const ch = advance();
      if (ch === quote && (!triple || (peek() === quote && peek(1) === quote))) {
        if (triple) { advance(); advance(); }
        break;
      }
      if (ch === '\\') {
        if (pos >= source.length || peek() === '\n') continue; // reported as a missing quote above
        const escaped = advance();
        const map = { n: '\n', t: '\t', r: '\r', 0: '\0', '"': '"', "'": "'", '`': '`', $: '$', '\\': '\\', '{': '{', '}': '}' };
        if (escaped === 'u' && /^[0-9a-fA-F]{4}$/.test(source.slice(pos, pos + 4))) {
          text += String.fromCharCode(parseInt(source.slice(pos, pos + 4), 16));
          for (let i = 0; i < 4; i++) advance();
          continue;
        }
        if (!(escaped in map)) fail(`Unknown escape \`\\${escaped}\``, 'Use \\n, \\t, \\", \\\\, \\{ or \\}');
        text += map[escaped];
        continue;
      }
      if (ch === '$' && peek() === '{' && quote === '`') continue; // JS `${name}` works like {name}
      if (ch === '{' && peek() === '{') { advance(); text += '{'; continue; } // Python `{{` is a real brace
      if (ch === '}' && peek() === '}') { advance(); text += '}'; continue; }
      if (ch === '{' && (peek() === '}' || peek() === '\n')) { text += ch; continue; } // `{}` stays as text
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
