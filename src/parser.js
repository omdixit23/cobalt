// Turns tokens into a syntax tree (AST).
import { CobaltError, FOREIGN_WORDS } from './errors.js';
import { tokenize } from './lexer.js';

// Binary operators, lowest precedence first.
const BINARY_LEVELS = [
  ['??'],
  ['or'],
  ['and'],
  ['==', '!=', '<', '>', '<=', '>=', 'has'],
  ['..'],
  ['+', '-'],
  ['*', '/', '//', '%'],
];
const RANGE_LEVEL = BINARY_LEVELS.findIndex((ops) => ops.includes('..'));
const COMPOUND_OPS = new Set(['+=', '-=', '*=', '/=']);
const VALUE_WORDS = new Set(['true', 'false', 'nil', 'not', 'fx']);
// After a foreign word like `if`, these mean the person is really using it as a name.
const NAME_USE = new Set([':=', '<-', '+=', '-=', '*=', '/=', '.', '>>', '==', '!=']);

let currentFile = null; // set while parsing an imported file, so errors point at the right file

export function parse(source, startLine = 1, startCol = 1, file = undefined) {
  const previous = currentFile;
  if (file !== undefined) currentFile = file;
  try {
    return new Parser(tokenize(source, startLine, startCol)).parseProgram();
  } finally {
    currentFile = previous;
  }
}

class Parser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
    this.nested = 0; // > 0 inside brackets or another call's inputs: there a bracketless call takes one input
    this.noPipe = false; // true while reading one step of a `>>` chain
  }

  // ---------- helpers ----------
  peek(offset = 0) {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }
  next() {
    return this.tokens[this.pos++];
  }
  is(value, offset = 0) {
    const token = this.peek(offset);
    return (token.type === 'op' || token.type === 'keyword') && token.value === value;
  }
  isType(type, offset = 0) {
    return this.peek(offset).type === type;
  }
  accept(value) {
    return this.is(value) ? this.next() : null;
  }
  expect(value, what, hint = null) {
    if (this.is(value)) return this.next();
    this.fail(`Expected \`${value}\` ${what} but found ${found(this.peek())}`, this.peek(), hint);
  }
  expectIdent(what) {
    const token = this.peek();
    if (token.type === 'ident') return this.next();
    const extra = token.type === 'keyword' ? ` (\`${token.value}\` is a Cobalt word)` : '';
    this.fail(`Expected a name ${what}${extra} but found ${found(token)}`, token);
  }
  skipNewlines() {
    while (this.isType('newline')) this.next();
  }
  fail(message, token = this.peek(), hint = null) {
    throw new CobaltError(message, { line: token.line, col: token.col, length: token.length, hint, kind: 'Syntax error' });
  }
  node(type, token, fields) {
    const made = { type, line: token.line, col: token.col, length: token.length, ...fields };
    if (currentFile) made.file = currentFile;
    return made;
  }
  // Runs `read` with some parser state changed, then puts it back.
  within(state, read) {
    const saved = { nested: this.nested, noPipe: this.noPipe };
    Object.assign(this, state);
    try {
      return read();
    } finally {
      Object.assign(this, saved);
    }
  }
  inBrackets(read) {
    return this.within({ nested: this.nested + 1, noPipe: false }, read);
  }

  // ---------- statements ----------
  parseProgram() {
    const body = [];
    this.skipNewlines();
    while (!this.isType('eof')) {
      body.push(this.parseStatement());
      this.endStatement();
    }
    return { type: 'Program', body };
  }

  endStatement() {
    const token = this.peek();
    if (token.type === 'eof' || token.type === 'dedent' || this.tokens[this.pos - 1]?.type === 'dedent') {
      this.skipNewlines();
      return;
    }
    if (token.type !== 'newline') {
      let hint = 'Put each statement on its own line';
      if (token.type === 'ident' && token.value === 'in') hint = 'To check if something is inside, write: list has item';
      else if (this.is('{')) hint = 'Blocks start with `=>` and the lines below are indented';
      else if (this.is('=>')) hint = '`=>` goes after loop, each, fx, on, try, a check, or an action like button "Go"';
      else if (this.is('|')) hint = 'A `|` adds another case to a `?` check';
      else if (this.is('?')) hint = 'A check looks like: ? age >= 18 => out "adult" | _ => out "kid"';
      this.fail(`Unexpected ${found(token)} here`, token, hint);
    }
    this.skipNewlines();
  }

  parseStatement() {
    const token = this.peek();
    if (token.type === 'indent') {
      this.fail('This line is indented, but nothing above it opens a block', token, 'Remove the extra spaces, or end the line above with `=>`');
    }
    if (token.type === 'keyword') {
      switch (token.value) {
        case 'lock': {
          this.next();
          const name = this.expectIdent('after `lock`');
          this.expect(':=', `after \`lock ${name.value}\``, `Like: lock ${name.value} := 10`);
          return this.node('Set', name, { name: name.value, nameToken: name, constant: true, live: false, value: this.parseExpression() });
        }
        case 'fx':
          return this.parseFunctionDeclaration();
        case 'loop': {
          this.next();
          const test = this.is('=>') ? null : this.parseExpression();
          return this.node('Loop', token, { test, body: this.parseBody('to start the loop', 'Like: loop 3 => out "hi"') });
        }
        case 'on': {
          this.next();
          const test = this.parseExpression();
          return this.node('On', token, { test, body: this.parseBody('after the condition', 'Like: on score >= 10 => confetti') });
        }
        case 'give':
          this.next();
          return this.node('Return', token, { value: this.atStatementEnd() ? null : this.parseExpression() });
        case 'stop':
        case 'skip':
          this.next();
          return this.node(token.value === 'stop' ? 'Break' : 'Continue', token, {});
        case 'fail':
          this.next();
          return this.node('Throw', token, { value: this.parseExpression() });
        case 'try':
          return this.parseTry();
        case 'rewind':
          return this.parseRewind();
        case 'trap':
          this.fail('`trap` goes after a `try =>` block, on a line starting with `|`', token, 'Like:\n  try =>\n    risky_thing\n  | trap problem =>\n    out problem');
      }
    }
    if (token.type === 'ident' && Object.hasOwn(FOREIGN_WORDS, token.value)) {
      const after = this.peek(1);
      const usedAsName = after.type === 'newline' || after.type === 'eof' || (after.type === 'op' && NAME_USE.has(after.value))
        || (after.type === 'op' && after.value === '[' && !after.spaced);
      if (!usedAsName) this.fail(`\`${token.value}\` is not a Cobalt word`, token, FOREIGN_WORDS[token.value]);
    }

    const expression = this.parseExpression();
    if (this.is('each')) return this.parseEach(expression);
    if (this.is(':=') || this.is('<-')) {
      const op = this.next();
      if (expression.type === 'Identifier') {
        return this.node('Set', expression, { name: expression.name, nameToken: expression, constant: false, live: op.value === '<-', value: this.parseExpression() });
      }
      if (op.value === '<-') this.fail('Live values (`<-`) only work on plain names', op);
      if (expression.type !== 'Index' && expression.type !== 'Member') {
        const hint = expression.type === 'Call' && expression.bare ? 'Names can\'t have spaces; join the words with _, like my_name' : null;
        this.fail('You can only set a name, a list item or a map key', op, hint);
      }
      return this.node('Assign', op, { target: expression, op: '=', value: this.parseExpression() });
    }
    if (this.peek().type === 'op' && COMPOUND_OPS.has(this.peek().value)) {
      const op = this.next();
      if (!['Identifier', 'Index', 'Member'].includes(expression.type)) this.fail('You can only change a name, a list item or a map key', op);
      return this.node('Assign', op, { target: expression, op: op.value, value: this.parseExpression() });
    }
    // Block after an action: `button "Go" => count += 1` passes the block as the last input
    if (this.is('=>')) {
      const arrow = this.peek();
      if (expression.type !== 'Call' && expression.type !== 'Identifier' && expression.type !== 'Member') {
        this.fail('`=>` needs an action before it', arrow, 'Like: button "Go" => count += 1  or  loop 3 => out "hi"');
      }
      const block = this.node('Function', arrow, { name: null, params: [], body: this.parseBody('for the block') });
      const call = expression.type === 'Call'
        ? { ...expression, args: [...expression.args, block] }
        : this.node('Call', token, { callee: expression, args: [block] });
      return this.node('ExpressionStatement', token, { expression: call });
    }
    return this.node('ExpressionStatement', token, { expression });
  }

  atStatementEnd() {
    const token = this.peek();
    return ['newline', 'eof', 'dedent'].includes(token.type) || this.is('|') || this.is(')');
  }

  // `=>` then either one statement on the same line, or an indented block below.
  parseBody(what, hint = null) {
    const arrow = this.expect('=>', what, hint);
    // `=> { out 1 }` is a brace block from another language, not a map like `=> {a: 1}`
    if (this.is('{') && ['ident', 'keyword'].includes(this.peek(1).type) && !this.is(':', 2) && !this.is(',', 2) && !this.is('}', 2)) {
      this.fail('Cobalt blocks don\'t use `{ }`', this.peek(), 'Start the block with `=>` and indent the lines below it');
    }
    if (this.isType('newline')) {
      if (!this.isType('indent', 1)) {
        this.fail('Expected an indented block after `=>`', this.peek(1).type === 'eof' ? arrow : this.peek(1), 'Indent the lines that belong to it, or put one statement right after `=>`');
      }
      this.next();
      this.next();
      return this.within({ nested: 0, noPipe: false }, () => {
        const body = [];
        while (!this.isType('dedent') && !this.isType('eof')) {
          body.push(this.parseStatement());
          this.endStatement();
        }
        if (this.isType('dedent')) this.next();
        return body;
      });
    }
    if (this.atStatementEnd()) this.fail(`Expected something after \`=>\` but found ${found(this.peek())}`, this.peek(), hint);
    return [this.within({ nested: 0 }, () => this.parseStatement())]; // its own statement: `=> move 15, 0` keeps both inputs
  }

  parseFunctionDeclaration() {
    const keyword = this.next();
    if (this.is('=>')) this.fail('This action needs a name', this.peek(), 'Like: fx greet name => out "Hi {name}"');
    const name = this.expectIdent('after `fx`');
    if (this.is('(')) this.fail('Cobalt lists inputs without brackets', this.peek(), `Like: fx ${name.value} a, b => ...`);
    const fn = this.parseFunctionRest(keyword, name.value);
    return this.node('Let', name, { name: name.value, constant: false, live: false, value: fn });
  }

  // inputs, then `=>`, then the body: `n => n * n` or `a, b: 2 =>` + block
  parseFunctionRest(keyword, name) {
    const params = [];
    while (this.isType('ident')) {
      const param = this.next();
      if (params.some((p) => p.name === param.value)) this.fail(`The input \`${param.value}\` is listed twice`, param);
      const fallback = this.accept(':') ? this.within({ nested: this.nested + 1 }, () => this.parseBinary(0)) : null; // fx greet name: "friend"
      params.push({ name: param.value, fallback });
      if (!this.accept(',')) break;
    }
    if (!this.is('=>')) {
      const token = this.peek();
      const hint = token.type === 'keyword' ? `\`${token.value}\` is a Cobalt word, so it can't be an input name` : 'Like: fx add a, b => a + b';
      this.fail(`Expected \`=>\` after the inputs but found ${found(token)}`, token, hint);
    }
    return this.node('Function', keyword, { name, params, body: this.parseBody('after the inputs') });
  }

  parseEach(iterable) {
    const keyword = this.next();
    const first = this.expectIdent('after `each`').value;
    const second = this.accept(',') ? this.expectIdent('after the comma').value : null;
    return this.node('For', keyword, { first, second, iterable, body: this.parseBody('after the names', `Like: scores each ${first} => out ${first}`) });
  }

  parseTry() {
    const keyword = this.next();
    const body = this.parseBody('after `try`', 'Like:\n  try =>\n    risky_thing\n  | trap problem =>\n    out problem');
    if (!(this.is('|') && this.is('trap', 1))) {
      this.fail('A `try` needs a `| trap problem =>` part after it', this.peek(), 'Start the line under the try block with: | trap problem =>');
    }
    this.next();
    this.next();
    const name = this.isType('ident') ? this.next().value : null;
    return this.node('Try', keyword, { body, name, handler: this.parseBody('after `trap`') });
  }

  parseRewind() {
    const keyword = this.next();
    const name = this.expectIdent('after `rewind`');
    const steps = this.atStatementEnd() ? null : this.parseExpression();
    return this.node('Rewind', keyword, { name: name.value, nameToken: name, steps });
  }

  // ---------- expressions ----------
  parseExpression() {
    const left = this.parsePipe();
    return this.is('?') ? this.parseMatch(left) : left;
  }

  parsePipe() {
    let left = this.parseBinary(0);
    while (!this.noPipe && this.is('>>')) {
      const pipe = this.next();
      const right = this.within({ noPipe: true }, () => this.parseBinary(0));
      left = right.type === 'Call'
        ? { ...right, args: [left, ...right.args] }
        : this.node('Call', pipe, { callee: right, args: [left] });
    }
    return left;
  }

  parseBinary(level) {
    if (level >= BINARY_LEVELS.length) return this.parseUnary();
    if (BINARY_LEVELS[level][0] === '==' && this.is('not')) {
      const token = this.next();
      return this.node('Unary', token, { op: 'not', operand: this.parseBinary(level) });
    }
    let left = this.parseBinary(level + 1);
    while (BINARY_LEVELS[level].some((op) => this.is(op))) {
      const opToken = this.next();
      if (opToken.value === '..') {
        // `18..` with no end is only useful as a `?` pattern: 18 or more
        const right = this.canStartValue(this.peek()) ? this.parseBinary(level + 1) : null;
        left = this.node('Range', opToken, { op: '..', left, right });
        continue;
      }
      const right = this.parseBinary(level + 1);
      const type = ['and', 'or', '??'].includes(opToken.value) ? 'Logical' : 'Binary';
      left = this.node(type, opToken, { op: opToken.value, left, right });
    }
    return left;
  }

  parseUnary() {
    if (this.is('-')) {
      const token = this.next();
      return this.node('Unary', token, { op: '-', operand: this.parseUnary() });
    }
    return this.parsePower();
  }

  parsePower() {
    const base = this.parsePostfix();
    if (this.is('**')) {
      const token = this.next();
      return this.node('Binary', token, { op: '**', left: base, right: this.parseUnary() });
    }
    return base;
  }

  canStartValue(token) {
    if (['number', 'string', 'template', 'size', 'ident'].includes(token.type)) return true;
    if (token.type === 'keyword') return VALUE_WORDS.has(token.value);
    return token.type === 'op' && ['(', '[', '{', '-', '?'].includes(token.value);
  }

  // Can this token start the inputs of a call written without brackets, like `out "hi"`?
  startsArgument(token) {
    if (['number', 'string', 'template', 'size', 'ident'].includes(token.type)) return true;
    if (token.type === 'keyword') return VALUE_WORDS.has(token.value) || this.is(':', 1);
    if (token.type !== 'op' || !token.spaced) return false;
    // `out -5`: a minus with a space before it but none after starts an input (`x - 5` still subtracts)
    if (token.value === '-') return !this.peek(1).spaced && this.canStartValue(this.peek(1));
    return ['(', '[', '{'].includes(token.value);
  }

  parsePostfix() {
    let expression = this.parsePrimary();
    while (true) {
      const token = this.peek();
      if (this.is('(') && !token.spaced) {
        const open = this.next();
        const args = this.inBrackets(() => {
          const list = [];
          while (!this.is(')')) {
            list.push(...this.parseArgument());
            if (!this.accept(',')) break;
          }
          return list;
        });
        this.expect(')', 'to close the inputs');
        const { line, col, length } = expression;
        expression = { ...this.node('Call', open, { callee: expression, args }), line, col, length };
      } else if (this.is('[') && !token.spaced) {
        const open = this.next();
        const index = this.inBrackets(() => this.parseExpression());
        this.expect(']', 'to close the position');
        expression = this.node('Index', open, { object: expression, index });
      } else if (this.is('.')) {
        this.next();
        const name = this.peek();
        if (name.type !== 'ident' && name.type !== 'keyword') this.fail(`Expected a name after \`.\` but found ${found(name)}`, name);
        this.next();
        expression = this.node('Member', name, { object: expression, name: name.value });
      } else if ((expression.type === 'Identifier' || expression.type === 'Member') && this.startsArgument(token)) {
        // a call without brackets: `out "hi"`, `add 1, 2`; inside other inputs it takes just one.
        // Its inputs stop at `>>`, so `grade 95 >> out` passes grade's answer along.
        const many = this.nested === 0;
        const args = this.within({ nested: this.nested + 1, noPipe: true }, () => {
          const list = [...this.parseArgument()];
          while (many && this.accept(',')) list.push(...this.parseArgument());
          return list;
        });
        const { line, col, length } = expression;
        expression = { ...this.node('Call', token, { callee: expression, args, bare: true }), line, col, length };
      } else {
        return expression;
      }
    }
  }

  // One input: a value, a named input (`size: 10`), or a size (`360x360` = width and height).
  parseArgument() {
    const token = this.peek();
    if ((token.type === 'ident' || token.type === 'keyword') && this.is(':', 1)) {
      this.next();
      this.next();
      return [this.node('NamedArg', token, { name: token.value, value: this.parseExpression() })];
    }
    if (token.type === 'size') {
      this.next();
      const [width, height] = token.value;
      return [
        this.node('NamedArg', token, { name: 'width', value: this.node('Literal', token, { value: width }) }),
        this.node('NamedArg', token, { name: 'height', value: this.node('Literal', token, { value: height }) }),
      ];
    }
    return [this.parseExpression()];
  }

  parsePrimary() {
    const token = this.peek();
    switch (token.type) {
      case 'number':
      case 'string':
        this.next();
        return this.node('Literal', token, { value: token.value });
      case 'size':
        this.next();
        return this.node('List', token, { items: token.value.map((value) => this.node('Literal', token, { value })) });
      case 'template':
        this.next();
        return this.node('Template', token, {
          parts: token.value.map((part) => (typeof part === 'string' ? part : parseInterpolation(part))),
        });
      case 'ident':
        this.next();
        return this.node('Identifier', token, { name: token.value });
    }
    if (token.type === 'keyword') {
      switch (token.value) {
        case 'true':
        case 'false':
          this.next();
          return this.node('Literal', token, { value: token.value === 'true' });
        case 'nil':
          this.next();
          return this.node('Literal', token, { value: null });
        case 'fx':
          this.next();
          return this.parseFunctionRest(token, null);
        case 'each':
          this.fail('`each` goes after a list', token, 'Like: scores each s => out s');
      }
    }
    if (this.is('?')) return this.parseCheck();
    if (this.is('(')) {
      this.next();
      const inner = this.inBrackets(() => this.parseExpression());
      this.expect(')', 'to close the bracket');
      return inner;
    }
    if (this.is('[')) return this.parseList();
    if (this.is('{')) return this.parseMap();

    let hint = null;
    if (this.is('|')) hint = 'A `|` adds another case to a `?` check, so it must come right after one';
    else if (this.is('=>')) hint = '`=>` goes after loop, each, fx, on, try, a check, or an action like button "Go"';
    else if (token.type === 'keyword') hint = `\`${token.value}\` is a Cobalt word, so it can't be used as a value here`;
    this.fail(`Expected a value but found ${found(token)}`, token, hint);
  }

  parseList() {
    const open = this.next();
    const items = this.inBrackets(() => {
      const list = [];
      while (!this.is(']')) {
        list.push(this.parseExpression());
        if (!this.accept(',')) break;
      }
      return list;
    });
    this.expect(']', 'to close the list');
    return this.node('List', open, { items });
  }

  parseMap() {
    const open = this.next();
    const entries = this.inBrackets(() => {
      const list = [];
      while (!this.is('}')) {
        const keyToken = this.peek();
        let key;
        if (keyToken.type === 'ident' || keyToken.type === 'string' || keyToken.type === 'keyword') key = this.next().value;
        else if (keyToken.type === 'number') key = String(this.next().value);
        else this.fail('Map keys must be names or text, like {name: "Kai"}', keyToken, 'Blocks start with `=>` and the lines below are indented; { } makes a map');
        this.expect(':', `after the key \`${key}\``, 'A map looks like {name: "Kai", age: 12}');
        list.push({ key, value: this.parseExpression() });
        if (!this.accept(',')) break;
      }
      return list;
    });
    this.expect('}', 'to close the map');
    return this.node('Map', open, { entries });
  }

  // `? test => ... | test => ... | _ => ...`
  parseCheck() {
    const mark = this.next();
    const cases = [];
    while (true) {
      const start = this.peek();
      let test = null;
      if (start.type === 'ident' && start.value === '_') this.next();
      else {
        if (start.type === 'ident' && ['else', 'otherwise'].includes(start.value) && this.is('=>', 1)) this.fail(`Write \`_\` for "everything else"`, start, 'Like: | _ => out "kid"');
        test = this.parsePipe();
      }
      cases.push({ test, body: this.parseBody('after the check', 'Like: ? age >= 18 => out "adult" | _ => out "kid"'), token: start });
      if (!this.is('|')) break;
      if (test === null) this.fail('`_` means "everything else", so it must be the last case', this.peek());
      this.next();
    }
    let alternate = null;
    for (let i = cases.length - 1; i >= 0; i--) {
      const { test, body, token } = cases[i];
      if (test === null) alternate = body;
      else alternate = [this.node('If', i === 0 ? mark : token, { test, consequent: body, alternate })];
    }
    const [first] = alternate;
    return first.type === 'If' ? first : this.node('If', mark, { test: this.node('Literal', mark, { value: true }), consequent: alternate, alternate: null });
  }

  // `value ? pattern => ... | pattern, pattern => ... | _ => ...`
  parseMatch(subject) {
    const mark = this.next();
    const cases = [];
    while (true) {
      const patterns = [this.parsePattern()];
      while (this.accept(',')) patterns.push(this.parsePattern());
      cases.push({ patterns, body: this.parseBody('after the pattern', 'Like: day ? "sat", "sun" => "weekend" | _ => "school day"') });
      if (!this.accept('|')) break;
    }
    return this.node('Match', mark, { subject, cases });
  }

  parsePattern() {
    const token = this.peek();
    if (token.type === 'ident' && token.value === '_') {
      this.next();
      return this.node('Wildcard', token, {});
    }
    if (token.type === 'ident' && ['else', 'otherwise'].includes(token.value) && this.is('=>', 1)) {
      this.fail(`Write \`_\` for "everything else"`, token, 'Like: | _ => "other"');
    }
    if (this.is('..')) { // `..12` means 12 or less
      const dots = this.next();
      return this.node('Range', dots, { op: '..', left: null, right: this.within({ nested: this.nested + 1 }, () => this.parseBinary(RANGE_LEVEL + 1)) });
    }
    return this.within({ nested: this.nested + 1 }, () => this.parseBinary(0));
  }
}

function parseInterpolation(part) {
  const program = parse(part.code, part.line, part.col);
  if (program.body.length !== 1 || program.body[0].type !== 'ExpressionStatement') {
    throw new CobaltError('Only a value can go inside { } in text', { line: part.line, col: part.col, kind: 'Syntax error' });
  }
  return program.body[0].expression;
}

function found(token) {
  if (token.type === 'newline') return 'the end of the line';
  if (token.type === 'eof') return 'the end of the file';
  if (token.type === 'indent') return 'an indented line';
  if (token.type === 'dedent') return 'the end of the block';
  if (token.type === 'size') return `\`${token.value.join('x')}\``;
  return `\`${Array.isArray(token.value) ? 'text' : String(token.value)}\``;
}
