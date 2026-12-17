// Turns tokens into a syntax tree (AST).
import { CobaltError } from './errors.js';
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
const COMPOUND_OPS = new Set(['+=', '-=', '*=', '/=', '%=', '**=']);
const VALUE_WORDS = new Set(['true', 'false', 'nil', 'not', 'fx']);
// After a habit word like `if`, these mean the person is really using it as a name.
const NAME_USE = new Set([':=', '<-', '+=', '-=', '*=', '/=', '.', '>>', '==', '!=', '=', ')', ',', ']']);
// Words from JavaScript, Python and friends that Cobalt understands, and the method that reads each.
const HABITS = {
  let: 'parseDeclare', var: 'parseDeclare', const: 'parseDeclare', val: 'parseDeclare', auto: 'parseDeclare',
  if: 'parseIf', unless: 'parseIf', while: 'parseWhile', until: 'parseWhile', do: 'parseDoWhile', for: 'parseFor', foreach: 'parseFor',
  function: 'parseFunctionHabit', def: 'parseFunctionHabit', func: 'parseFunctionHabit', fn: 'parseFunctionHabit', fun: 'parseFunctionHabit',
  return: 'parseReturn', break: 'parseJump', continue: 'parseJump', pass: 'parsePass', throw: 'parseThrow', raise: 'parseThrow',
  switch: 'parseSwitch', match: 'parseSwitch', global: 'parseGlobal', nonlocal: 'parseGlobal',
  class: 'parseClass', struct: 'parseClass', enum: 'parseEnum', interface: 'parseSkip', import: 'parseImport', from: 'parseFromImport',
  export: 'parseExport', async: 'parseAsync', declare: 'parseSkip',
};
// These habit words make sense alone on a line.
const ALONE_OK = new Set(['return', 'break', 'continue', 'pass', 'throw', 'raise', 'do']);
// Words that never start an input of a bracketless call.
const NOT_ARGUMENT = new Set(['between', 'by', 'where', 'in', 'is', 'if', 'else', 'elif', 'of', 'as', 'instanceof', 'catch', 'except', 'finally', 'case', 'default']);
// Types written after a name, like `x: int` or `-> str`, are read and skipped.
const TYPE_END = new Set(['=', ',', ')', '=>', ';', ':=']);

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
  isWord(value, offset = 0) {
    const token = this.peek(offset);
    return (token.type === 'ident' || token.type === 'keyword') && token.value === value;
  }
  acceptWord(value) {
    return this.isWord(value) ? this.next() : null;
  }
  // Looks past line breaks for one of `words` (like `else` after an if block); stays put if it isn't there.
  peekPastNewlines(...words) {
    let at = this.pos;
    while (this.tokens[at]?.type === 'newline') at++;
    const token = this.tokens[at];
    if (token && (token.type === 'ident' || token.type === 'keyword') && words.includes(token.value)) {
      this.pos = at;
      return true;
    }
    return false;
  }
  // `: number`, `-> list[str]`, `: Map<string, User[]>`: read and ignored.
  skipType() {
    let depth = 0;
    while (!this.isType('eof') && !this.isType('newline')) {
      const token = this.peek();
      if (depth === 0 && token.type === 'op' && TYPE_END.has(token.value)) break;
      if (token.type === 'op' && ['<', '[', '('].includes(token.value)) depth++;
      if (token.type === 'op' && ['>', ']', ')'].includes(token.value)) {
        if (depth === 0) break;
        depth--;
      }
      this.next();
    }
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
    const saved = { nested: this.nested, noPipe: this.noPipe, noArrow: this.noArrow };
    Object.assign(this, state);
    try {
      return read();
    } finally {
      Object.assign(this, saved);
    }
  }
  inBrackets(read) {
    return this.within({ nested: this.nested + 1, noPipe: false, noArrow: false }, read);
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
          if (this.isWord('until') && !NAME_USE.has(this.peek(1).value)) { // `loop until done =>`
            const word = this.next();
            const test = this.node('Unary', word, { op: 'not', operand: this.parseExpression() });
            return this.node('Loop', token, { test, truthy: true, body: this.parseBody('after the condition', 'Like: loop until score >= 10 => score += 1') });
          }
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
    if (this.is('@')) { // decorators like @dataclass are read and ignored
      while (!this.isType('newline') && !this.isType('eof')) this.next();
      this.skipNewlines();
      return this.parseStatement();
    }
    if (token.type === 'ident' && token.value === 'type' && this.isType('ident', 1) && (this.is('=', 2) || this.is('<', 2))) return this.parseSkip(token);
    if (token.type === 'ident' && Object.hasOwn(HABITS, token.value)) {
      const after = this.peek(1);
      const usedAsName = (after.type === 'op' && NAME_USE.has(after.value)) || (after.type === 'op' && after.value === '[' && !after.spaced)
        || ((after.type === 'newline' || after.type === 'eof') && !ALONE_OK.has(token.value))
        || (['switch', 'match'].includes(token.value) && !['(', 'ident'].includes(after.type === 'op' ? after.value : after.type)); // `switch "Dark mode"` is the UI switch
      if (!usedAsName) return this[HABITS[token.value]](token);
    }
    if (token.type === 'ident' && ['else', 'elif', 'catch', 'except', 'finally'].includes(token.value) && !NAME_USE.has(this.peek(1).value)) {
      this.fail(`\`${token.value}\` needs a block above it to belong to`, token, token.value === 'else' || token.value === 'elif' ? 'It goes right after an `if` block' : 'It goes right after a `try` block');
    }

    const expression = this.parseExpression();
    if (this.is('each')) return this.parseEach(expression);
    if (expression.type === 'Identifier' && this.is(',') && this.nested === 0 && this.tupleAssignAhead()) { // a, b = b, a
      const names = [{ key: expression.name, name: expression.name }];
      while (this.accept(',')) {
        const name = this.expectIdent('in the list of names').value;
        names.push({ key: name, name });
      }
      const eq = this.next();
      return this.node('Destructure', eq, { kind: 'list', names, value: this.parseTuple(), declare: false });
    }
    if (expression.type === 'Identifier' && this.is(':') && !this.isType('newline', 1)) { // Python `x: int = 5`
      this.next();
      this.skipType();
      if (!this.is('=')) return this.node('Set', expression, { name: expression.name, nameToken: expression, constant: false, live: false, value: this.node('Literal', expression, { value: null }) });
    }
    if (this.is(':=') || this.is('<-') || this.is('=')) {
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

  // ---------- habits from other languages ----------
  parseDeclare(keyword) {
    this.next();
    if (this.is('[') || this.is('{')) { // const [a, b] = list   /   const {x, y} = point
      const open = this.next();
      const close = open.value === '[' ? ']' : '}';
      const names = [];
      while (!this.is(close)) {
        const rest = this.accept('...');
        const key = this.expectIdent('in the pattern').value;
        const name = this.accept(':') ? this.expectIdent('after `:`').value : key;
        const fallback = this.accept('=') ? this.parseBinary(0) : null;
        names.push({ key, name, rest: !!rest, fallback });
        if (!this.accept(',')) break;
      }
      this.expect(close, 'to close the pattern');
      if (this.accept(':')) this.skipType();
      this.expect('=', 'after the pattern');
      return this.node('Destructure', open, { kind: open.value === '[' ? 'list' : 'map', names, value: this.parseExpression(), declare: true, constant: keyword.value === 'const' });
    }
    const name = this.expectIdent(`after \`${keyword.value}\``);
    if (this.accept(':')) this.skipType();
    const value = this.accept('=') || this.accept(':=') ? this.parseExpression() : this.node('Literal', name, { value: null });
    const constant = keyword.value === 'const' || keyword.value === 'val';
    const made = this.node('Let', name, { name: name.value, constant, live: false, value });
    if (this.accept(',')) { // let a = 1, b = 2
      const more = this.parseDeclare(keyword);
      return this.node('Block', keyword, { body: [made, ...(more.type === 'Block' ? more.body : [more])] });
    }
    return made;
  }

  // The body of a habit statement: `=> ...` (from `{` or `:`), an indented block, or one statement on the same line.
  parseHabitBody(what) {
    if (this.is('=>')) return this.parseBody(what);
    if (this.isType('newline') && this.isType('indent', 1)) {
      this.next();
      return this.readBlock();
    }
    if (this.atStatementEnd()) this.fail(`Expected a block ${what} but found ${found(this.peek())}`, this.peek(), 'Like: if (x > 1) { out "big" }   or   if x > 1 => out "big"');
    return [this.within({ nested: 0 }, () => this.parseStatement())];
  }

  parseIf(keyword) {
    this.next();
    let test = this.parseExpression();
    if (keyword.value === 'unless') test = this.node('Unary', keyword, { op: 'not', operand: test });
    const consequent = this.parseHabitBody('after the condition');
    let alternate = null;
    const save = this.pos;
    if (this.peekPastNewlines('elif')) {
      alternate = [this.parseIf(this.peek())];
    } else if (this.peekPastNewlines('else')) {
      this.next();
      if (this.isWord('if')) alternate = [this.parseIf(this.peek())];
      else alternate = this.parseHabitBody('after `else`');
    } else {
      this.pos = save;
    }
    return this.node('If', keyword, { test, consequent, alternate });
  }

  parseWhile(keyword) {
    this.next();
    let test = this.parseExpression();
    if (keyword.value === 'until') test = this.node('Unary', keyword, { op: 'not', operand: test });
    return this.node('Loop', keyword, { test, truthy: true, body: this.parseHabitBody('after the condition') });
  }

  parseDoWhile(keyword) {
    this.next();
    const body = this.parseHabitBody('after `do`');
    if (!this.peekPastNewlines('while')) this.fail('A `do` block needs `while condition` after it', this.peek());
    this.next();
    return this.node('Loop', keyword, { test: this.parseExpression(), truthy: true, post: true, body });
  }

  parseFor(keyword) {
    this.next();
    if (this.is('(') && this.cStyleFor()) {
      this.next();
      const [init, test, update] = this.inBrackets(() => {
        const first = this.is(';') ? null : this.parseStatement();
        this.expect(';', 'after the start of the for loop');
        const check = this.is(';') ? null : this.parseExpression();
        this.expect(';', 'after the condition of the for loop');
        const step = this.is(')') ? null : this.parseStatement();
        return [first, check, step];
      });
      this.expect(')', 'to close the for loop');
      return this.node('CFor', keyword, { init, test, update, body: this.parseHabitBody('after the for loop') });
    }
    const paren = this.accept('(');
    if (['let', 'const', 'var', 'val', 'auto'].some((word) => this.isWord(word))) this.next();
    const names = [];
    const pattern = this.accept('[') || this.accept('(');
    do {
      names.push(this.expectIdent('in the for loop').value);
      if (this.accept(':')) this.skipType();
    } while (this.accept(','));
    if (pattern) this.expect(pattern.value === '[' ? ']' : ')', 'to close the names');
    const word = this.peek();
    if (!this.isWord('in') && !this.isWord('of')) this.fail(`Expected \`in\` or \`of\` in the for loop but found ${found(word)}`, word, 'Like: for x in items => out x   or   for (const x of items) { ... }');
    this.next();
    const iterable = paren ? this.inBrackets(() => this.parseExpression()) : this.parseExpression();
    if (paren) this.expect(')', 'to close the for loop');
    return this.node('For', keyword, { first: names[0], second: names[1] ?? null, names, unpack: true, iterable, body: this.parseHabitBody('after the for loop') });
  }

  // Is this `for (init; test; step)`? Looks for a `;` before the matching `)`.
  cStyleFor() {
    let depth = 0;
    for (let at = this.pos; at < this.tokens.length; at++) {
      const token = this.tokens[at];
      if (token.type === 'eof') return false;
      if (token.type !== 'op') continue;
      if (['(', '[', '{'].includes(token.value)) depth++;
      else if ([')', ']', '}'].includes(token.value) && --depth === 0) return false;
      else if (token.value === ';' && depth === 1) return true;
    }
    return false;
  }

  parseFunctionHabit(keyword) {
    this.next();
    if (this.isWord('function')) this.next();
    const name = this.expectIdent(`after \`${keyword.value}\``);
    const fn = this.parseFunctionAfterName(keyword, name.value);
    return this.node('Let', name, { name: name.value, constant: false, live: false, value: fn });
  }

  // `(a, b = 2): type` then the body; without brackets it's Cobalt's `fx name a, b =>`
  parseFunctionAfterName(keyword, name) {
    if (!this.is('(')) return this.parseFunctionRest(keyword, name);
    const params = this.parseParamList();
    if (this.accept('->') || (this.is(':') && !this.isType('newline', 1))) {
      if (this.is(':')) this.next();
      this.skipType();
    }
    return this.node('Function', keyword, { name, params, body: this.parseHabitBody('for the action') });
  }

  parseParamList() {
    this.expect('(', 'before the inputs');
    const params = this.inBrackets(() => {
      const list = [];
      while (!this.is(')')) {
        const rest = this.accept('...') || this.accept('*') || this.accept('**');
        const param = this.expectIdent('for an input');
        if (list.some((p) => p.name === param.value)) this.fail(`The input \`${param.value}\` is listed twice`, param);
        this.accept('?'); // `name?: string`
        if (this.accept(':')) this.skipType();
        const fallback = this.accept('=') ? this.parseBinary(0) : null;
        list.push({ name: param.value, fallback, rest: rest ? rest.value : null });
        if (!this.accept(',')) break;
      }
      return list;
    });
    this.expect(')', 'to close the inputs');
    return params;
  }

  parseReturn(keyword) {
    this.next();
    return this.node('Return', keyword, { value: this.atStatementEnd() ? null : this.parseTuple() });
  }

  // `1, 2` after `=` or `return` is a list, like Python's tuples.
  parseTuple() {
    const first = this.parseExpression();
    if (!this.is(',') || this.nested > 0) return first;
    const items = [first];
    while (this.accept(',')) items.push(this.parseExpression());
    return this.node('List', first, { items });
  }

  tupleAssignAhead() {
    for (let at = this.pos; at < this.tokens.length; at++) {
      const token = this.tokens[at];
      if (token.type === 'op' && token.value === '=') return true;
      if (!(token.type === 'ident' || (token.type === 'op' && token.value === ','))) return false;
    }
    return false;
  }

  // ---------- classes, enums, modules ----------
  parseClass(keyword) {
    this.next();
    const name = this.expectIdent(`after \`${keyword.value}\``);
    if (this.is('<')) this.skipAngles();
    let parent = null;
    if (this.accept('(')) { // Python `class Dog(Animal):`
      if (!this.is(')')) parent = this.parseExpression();
      while (this.accept(',')) this.parseExpression();
      this.expect(')', 'after the parent class');
    }
    if (this.acceptWord('extends')) {
      parent = this.parsePostfix();
      if (this.is('<')) this.skipAngles();
    }
    if (this.acceptWord('implements')) while (this.isType('ident') || this.is(',') || this.is('.')) this.next();
    const members = [];
    this.expect('=>', `after \`class ${name.value}\``, `Like: class ${name.value} { ... }   or   class ${name.value}:`);
    if (this.isWord('nil')) this.next(); // empty class
    else if (this.isType('newline') && this.isType('indent', 1)) {
      this.next();
      this.next();
      this.within({ nested: 0, noPipe: false }, () => {
        while (!this.isType('dedent') && !this.isType('eof')) {
          const member = this.parseClassMember();
          if (member) members.push(member);
          this.endStatement();
        }
      });
      if (this.isType('dedent')) this.next();
    }
    const parentName = parent?.type === 'Identifier' && ['Enum', 'object', 'Object', 'IntEnum', 'BaseModel', 'ABC'].includes(parent.name) ? null : parent;
    return this.node('Class', name, { name: name.value, parent: parentName, members });
  }

  parseClassMember() {
    if (this.is('@')) {
      while (!this.isType('newline') && !this.isType('eof')) this.next();
      this.skipNewlines();
      if (this.isType('dedent')) return null;
    }
    let isStatic = false;
    let getter = false;
    while (['static', 'public', 'private', 'protected', 'readonly', 'override', 'async', 'abstract', 'final'].some((w) => this.isWord(w)) && (this.isType('ident', 1) || this.is('(', 1) === false)) {
      if (this.next().value === 'static') isStatic = true;
      if (!this.isType('ident')) break;
    }
    if ((this.isWord('get') || this.isWord('set')) && this.isType('ident', 1) && this.is('(', 2)) getter = this.next().value === 'get';
    const token = this.peek();
    if (token.type === 'string' || token.type === 'template' || this.isWord('pass')) { // docstring / pass
      this.next();
      return null;
    }
    if (['def', 'function', 'fn', 'fx', 'func', 'fun'].some((w) => this.isWord(w))) this.next();
    const name = this.expectIdent('in the class');
    if (this.is('(') || this.is('=>') || this.isType('ident')) {
      const fn = this.parseFunctionAfterName(token, name.value);
      if (['self', 'this', 'cls'].includes(fn.params[0]?.name)) fn.params = fn.params.slice(1);
      return { kind: 'method', name: name.value, fn, isStatic, getter };
    }
    if (this.accept('?')) { /* optional field */ }
    if (this.accept(':')) this.skipType();
    const value = this.accept('=') || this.accept(':=') ? this.parseExpression() : this.node('Literal', name, { value: null });
    return { kind: 'field', name: name.value, value, isStatic };
  }

  skipAngles() {
    let depth = 0;
    do {
      if (this.is('<')) depth++;
      else if (this.is('>')) depth--;
      this.next();
    } while (depth > 0 && !this.isType('eof'));
  }

  // enum Color { Red, Green = 5 }   ->   Color.Red is 0, Color.Green is 5
  parseEnum(keyword) {
    this.next();
    const name = this.expectIdent('after `enum`');
    const entries = [];
    let next = 0;
    const readItems = (end) => {
      while (!end()) {
        this.skipNewlines();
        if (end()) break;
        const item = this.expectIdent('in the enum');
        let value;
        if (this.accept('=') || this.accept(':')) {
          const expr = this.parseExpression();
          value = expr.type === 'Literal' ? expr.value : null;
          if (typeof value === 'number') next = value + 1;
        } else {
          value = next++;
        }
        entries.push({ key: item.value, value: this.node('Literal', item, { value }) });
        this.accept(',');
        this.skipNewlines();
      }
    };
    if (this.accept('{')) {
      this.inBrackets(() => readItems(() => this.is('}')));
      this.expect('}', 'to close the enum');
    } else {
      this.expect('=>', 'after the enum name');
      this.skipNewlines();
      if (this.isType('indent')) {
        this.next();
        readItems(() => this.isType('dedent') || this.isType('eof'));
        if (this.isType('dedent')) this.next();
      }
    }
    return this.node('Set', name, { name: name.value, nameToken: name, constant: false, live: false, value: this.node('Map', name, { entries }) });
  }

  // interface X { ... } and `type X = ...`: only types, so they are read and skipped
  parseSkip(keyword) {
    this.next();
    let depth = 0;
    while (!this.isType('eof')) {
      if (this.isType('indent')) depth++;
      if (this.isType('dedent')) {
        if (depth === 0) break;
        depth--;
        this.next();
        if (depth === 0) break;
        continue;
      }
      if (this.isType('newline') && depth === 0 && !this.isType('indent', 1)) break;
      this.next();
    }
    return this.expressionStatement(this.node('Literal', keyword, { value: null }));
  }

  parseAsync() {
    this.next();
    return this.parseStatement();
  }

  // export const x = 1 / export default App / export function f() {}
  parseExport(keyword) {
    this.next();
    if (this.acceptWord('default')) {
      const start = this.peek();
      if (start.type === 'ident' && Object.hasOwn(HABITS, start.value) && !this.is('(', 1)) {
        const made = this.parseStatement();
        if (made.type === 'Let' || made.type === 'Class') {
          const ref = this.node('Identifier', start, { name: made.name });
          return this.node('Block', keyword, { body: [made, this.node('Set', start, { name: 'default', nameToken: start, constant: false, live: false, value: ref })] });
        }
        return made;
      }
      return this.node('Set', start, { name: 'default', nameToken: start, constant: false, live: false, value: this.parseExpression() });
    }
    if (this.accept('{')) { // export { a, b }
      while (!this.is('}') && !this.isType('eof')) this.next();
      this.next();
      if (this.acceptWord('from')) this.next();
      return this.expressionStatement(this.node('Literal', keyword, { value: null }));
    }
    return this.parseStatement();
  }

  // import x from "m" / import { a, b as c } from "m" / import * as m from "m" / import "m" / import math, os
  parseImport(keyword) {
    this.next();
    if (this.isType('string')) return this.node('Import', keyword, { spec: this.next().value, sideEffect: true });
    const imports = [];
    let defaultName = null;
    let namespace = null;
    if (this.accept('*')) {
      this.acceptWord('as');
      namespace = this.expectIdent('after `as`').value;
    } else if (this.accept('{')) {
      this.inBrackets(() => {
        while (!this.is('}')) {
          this.acceptWord('type');
          const name = this.expectIdent('in the import list').value;
          imports.push({ name, as: this.acceptWord('as') ? this.expectIdent('after `as`').value : name });
          if (!this.accept(',')) break;
        }
      });
      this.expect('}', 'to close the import list');
    } else {
      // `import x from "m"` or Python `import a.b as c, d`
      const parts = [this.expectIdent('after `import`').value];
      while (this.accept('.')) parts.push(this.expectIdent('after `.`').value);
      if (!this.isWord('from') && !this.is(',')) {
        const as = this.acceptWord('as') ? this.expectIdent('after `as`').value : parts[0];
        const first = this.node('Import', keyword, { spec: parts.join('.'), namespace: as });
        const rest = [];
        while (this.accept(',')) {
          const name = this.expectIdent('after `,`').value;
          rest.push(this.node('Import', keyword, { spec: name, namespace: this.acceptWord('as') ? this.expectIdent('after `as`').value : name }));
        }
        return rest.length ? this.node('Block', keyword, { body: [first, ...rest] }) : first;
      }
      defaultName = parts[0];
      if (this.accept(',') && this.accept('{')) { // import React, { useState } from "react"
        while (!this.is('}')) {
          const name = this.expectIdent('in the import list').value;
          imports.push({ name, as: this.acceptWord('as') ? this.expectIdent('after `as`').value : name });
          if (!this.accept(',')) break;
        }
        this.expect('}', 'to close the import list');
      }
    }
    if (!this.acceptWord('from')) this.fail('Expected `from "file"` in the import', this.peek());
    const spec = this.next();
    return this.node('Import', keyword, { spec: String(spec.value), imports, defaultName, namespace });
  }

  // Python: from m import a, b as c / from m import *
  parseFromImport(keyword) {
    this.next();
    const parts = [];
    while (this.accept('.')) parts.push('.');
    if (this.isType('ident')) {
      parts.push(this.next().value);
      while (this.accept('.')) parts.push('.', this.expectIdent('after `.`').value);
    }
    if (!this.acceptWord('import')) this.fail('Expected `import` after the module name', this.peek(), 'Like: from helpers import add');
    const imports = [];
    let all = false;
    const paren = this.accept('(');
    if (this.accept('*')) all = true;
    else {
      do {
        this.skipNewlines();
        if (this.is(')')) break;
        const name = this.expectIdent('in the import list').value;
        imports.push({ name, as: this.acceptWord('as') ? this.expectIdent('after `as`').value : name });
      } while (this.accept(','));
    }
    if (paren) this.expect(')', 'to close the import list');
    return this.node('Import', keyword, { spec: parts.join('').replace(/^\.(?=\w)/, './'), imports, all });
  }

  parseJump(keyword) {
    this.next();
    return this.node(keyword.value === 'break' ? 'Break' : 'Continue', keyword, {});
  }

  parsePass(keyword) {
    this.next();
    return this.expressionStatement(this.node('Literal', keyword, { value: null }));
  }

  parseThrow(keyword) {
    this.next();
    if (this.atStatementEnd()) return this.node('Throw', keyword, { value: this.node('Literal', keyword, { value: 'error' }) });
    return this.node('Throw', keyword, { value: this.parseExpression() });
  }

  parseGlobal(keyword) {
    this.next();
    while (!this.atStatementEnd()) this.next();
    return this.expressionStatement(this.node('Literal', keyword, { value: null }));
  }

  // switch (x) { case 1: ... break; default: ... }   and Python's   match x: case 1: ...
  parseSwitch(keyword) {
    this.next();
    const subject = this.parseExpression();
    this.expect('=>', `after \`${keyword.value}\``, `Like: ${keyword.value} (x) { case 1: ... }`);
    if (!this.isType('newline') || !this.isType('indent', 1)) this.fail('Expected the cases on the lines below', this.peek());
    this.next();
    this.next();
    const cases = [];
    let pending = [];
    this.within({ nested: 0, noPipe: false }, () => {
      while (!this.isType('dedent') && !this.isType('eof')) {
        const word = this.peek();
        if (this.acceptWord('default') || (this.isWord('case') && this.isWord('_', 1) && this.next() && this.next())) {
          pending.push(this.node('Wildcard', word, {}));
        } else if (this.acceptWord('case')) {
          pending.push(this.parsePattern());
          while (this.accept(',') || this.accept('|')) pending.push(this.parsePattern());
        } else {
          this.fail(`Expected \`case\` or \`default\` but found ${found(word)}`, word);
        }
        if (!this.accept(':') && !this.accept('=>')) this.fail('Expected `:` after the case', this.peek());
        if (this.isType('newline') && !this.isType('indent', 1)) { // `case 1:` straight into `case 2:` shares its block
          this.skipNewlines();
          continue;
        }
        let body;
        if (this.isType('newline')) {
          this.next();
          body = this.readBlock();
        } else {
          body = [this.parseStatement()];
          while (this.isType('newline') && !this.isWord('case', 1) && !this.isWord('default', 1) && !this.isType('dedent', 1) && !this.isType('eof', 1)) {
            this.next();
            body.push(this.parseStatement());
          }
        }
        cases.push({ patterns: pending, body });
        pending = [];
        this.skipNewlines();
      }
    });
    if (this.isType('dedent')) this.next();
    return this.expressionStatement(this.node('Match', keyword, { subject, cases, breakable: true, fallthrough: keyword.value === 'switch' }));
  }

  expressionStatement(expression) {
    return this.node('ExpressionStatement', expression, { expression, quiet: true });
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
      return this.readBlock();
    }
    if (this.atStatementEnd()) this.fail(`Expected something after \`=>\` but found ${found(this.peek())}`, this.peek(), hint);
    return [this.within({ nested: 0 }, () => this.parseStatement())]; // its own statement: `=> move 15, 0` keeps both inputs
  }

  // At an indent token: reads statements until the matching dedent.
  readBlock() {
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

  parseFunctionDeclaration() {
    const keyword = this.next();
    if (this.is('=>')) this.fail('This action needs a name', this.peek(), 'Like: fx greet name => out "Hi {name}"');
    const name = this.expectIdent('after `fx`');
    const fn = this.parseFunctionAfterName(keyword, name.value);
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
    // `list each x where x > 2 =>` only runs the block for items that pass the check
    const where = this.isWord('where') ? (this.next(), this.parseExpression()) : null;
    let body = this.parseBody('after the names', `Like: scores each ${first} => out ${first}`);
    if (where) body = [this.node('If', keyword, { test: where, consequent: body, alternate: null })];
    return this.node('For', keyword, { first, second, iterable, body });
  }

  parseTry() {
    const keyword = this.next();
    const body = this.parseHabitBody('after `try`');
    let name = null;
    let handler = null;
    let finalizer = null;
    if (this.is('|') && this.is('trap', 1)) {
      this.next();
      this.next();
      name = this.isType('ident') ? this.next().value : null;
      handler = this.parseBody('after `trap`');
    } else if (this.peekPastNewlines('catch', 'except', 'rescue')) {
      this.next();
      if (this.accept('(')) {
        if (!this.is(')')) name = this.expectIdent('for the error').value;
        if (this.accept(':')) this.skipType();
        this.expect(')', 'after the error name');
      } else {
        // `except ValueError as e:`, `except (A, B) as e:`, `except e:`, `except:`
        let last = null;
        while (!this.is('=>') && !this.isWord('as') && !this.atStatementEnd()) last = this.next();
        if (this.acceptWord('as')) name = this.expectIdent('after `as`').value;
        else if (last?.type === 'ident' && !/^[A-Z]/.test(last.value)) name = last.value;
      }
      handler = this.parseHabitBody('after `catch`');
    }
    const save = this.pos;
    if (this.peekPastNewlines('finally', 'ensure')) {
      this.next();
      finalizer = this.parseHabitBody('after `finally`');
    } else {
      this.pos = save;
    }
    if (!handler && !finalizer) {
      this.fail('A `try` needs a `catch` (or `| trap problem =>`) part after it', this.peek(), 'Like:\n  try {\n    risky()\n  } catch (problem) {\n    out problem\n  }');
    }
    return this.node('Try', keyword, { body, name, handler, finalizer });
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
    if (this.is('?')) return this.parseTernary(left) ?? this.parseMatch(left);
    if (this.isWord('if')) return this.parseConditional(left);
    return left;
  }

  // JavaScript `test ? a : b`
  parseTernary(test) {
    const save = this.pos;
    const mark = this.next();
    try {
      const yes = this.within({ nested: this.nested + 1, noPipe: false }, () => this.parseExpression());
      if (!this.is(':')) throw null;
      this.next();
      const no = this.parseExpression();
      return this.node('If', mark, { test, consequent: [this.expressionStatement(yes)], alternate: [this.expressionStatement(no)] });
    } catch (error) {
      if (error !== null && !(error instanceof CobaltError)) throw error;
      this.pos = save;
      return null;
    }
  }

  // Python `a if test else b`
  parseConditional(yes) {
    const mark = this.next();
    const test = this.parsePipe();
    if (!this.acceptWord('else')) this.fail('Expected `else` in `a if test else b`', this.peek());
    const no = this.parseExpression();
    return this.node('If', mark, { test, consequent: [this.expressionStatement(yes)], alternate: [this.expressionStatement(no)] });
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
    if (BINARY_LEVELS[level][0] === '==') {
      while (true) { // Python/JS comparisons: `x in items`, `x not in items`, `x is None`, `x instanceof Y`
        const token = this.peek();
        let op = null;
        if (this.isWord('in')) op = 'in';
        else if (this.is('not') && this.isWord('in', 1)) { this.next(); op = 'not in'; }
        else if (this.isWord('is')) op = this.isWord('not', 1) ? (this.next(), '!=') : '==';
        else if (this.isWord('instanceof')) op = 'instanceof';
        else if (this.isWord('between')) { // `x between 1 and 10` means 1 <= x <= 10
          this.next();
          const low = this.parseBinary(level + 1);
          this.expect('and', 'between the two ends', 'Like: age between 13 and 19');
          const high = this.parseBinary(level + 1);
          left = this.node('Between', token, { value: left, low, high });
          continue;
        } else break;
        this.next();
        left = this.node('Binary', token, { op, left, right: this.parseBinary(level + 1) });
      }
    }
    while (BINARY_LEVELS[level].some((op) => this.is(op))) {
      const opToken = this.next();
      if (opToken.value === '..') {
        // `18..` with no end is only useful as a `?` pattern: 18 or more
        const right = this.canStartValue(this.peek()) ? this.parseBinary(level + 1) : null;
        const step = right && this.isWord('by') ? (this.next(), this.parseBinary(level + 1)) : null; // `1..10 by 2`
        left = this.node('Range', opToken, { op: '..', left, right, step });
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
    if (token.type === 'ident' && (NOT_ARGUMENT.has(token.value) || (Object.hasOwn(HABITS, token.value) && !NAME_USE.has(this.peek(1).value)))) return false;
    if (['number', 'string', 'template', 'size', 'ident'].includes(token.type)) return true;
    if (token.type === 'keyword' && token.value === 'not' && this.isWord('in', 1)) return false;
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
        const parts = this.inBrackets(() => { // `items[1]`, or a Python slice `items[1:3]`, `items[::-1]`
          const list = [this.is(':') ? null : this.parseExpression()];
          while (list.length < 3 && this.accept(':')) list.push(this.is(':') || this.is(']') ? null : this.parseExpression());
          return list;
        });
        this.expect(']', 'to close the position');
        expression = parts.length === 1
          ? this.node('Index', open, { object: expression, index: parts[0] })
          : this.node('Slice', open, { object: expression, start: parts[0], end: parts[1] ?? null, step: parts[2] ?? null });
      } else if (this.is('.') || this.is('?.')) {
        const dot = this.next();
        if (dot.value === '?.' && (this.is('(') || this.is('['))) { // `fn?.()` / `list?.[0]`
          this.peek().spaced = false;
          continue;
        }
        const name = this.peek();
        if (name.type !== 'ident' && name.type !== 'keyword') this.fail(`Expected a name after \`.\` but found ${found(name)}`, name);
        this.next();
        expression = this.node('Member', name, { object: expression, name: name.value, optional: dot.value === '?.' });
      } else if ((expression.type === 'Identifier' || expression.type === 'Member') && !expression.paren && this.startsArgument(token)) {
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
    if (this.accept('...') || (this.is('*') && !this.peek(1).spaced && this.canStartValue(this.peek(1)) && this.next())) {
      return [this.node('Spread', token, { value: this.parseExpression() })];
    }
    if ((token.type === 'ident' || token.type === 'keyword') && (this.is(':', 1) || (this.is('=', 1) && this.nested > 0))) {
      this.next();
      this.next();
      // `bind: dark => ...`: the `=>` starts the block after the call, not an action
      return [this.node('NamedArg', token, { name: token.value, value: this.within({ noArrow: true }, () => this.parseExpression()) })];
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
        return this.parseNameOrHabit(token);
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
    if (this.is('(') && this.arrowAhead()) {
      return this.node('Function', token, { name: null, params: this.parseParamList(), body: this.parseArrowBody() });
    }
    if (this.is('(')) {
      this.next();
      const inner = this.inBrackets(() => this.parseExpression());
      this.expect(')', 'to close the bracket');
      return { ...inner, paren: true };
    }
    if (this.is('[')) return this.parseList();
    if (this.is('{')) return this.parseMap();

    let hint = null;
    if (this.is('|')) hint = 'A `|` adds another case to a `?` check, so it must come right after one';
    else if (this.is('=>')) hint = '`=>` goes after loop, each, fx, on, try, a check, or an action like button "Go"';
    else if (token.type === 'keyword') hint = `\`${token.value}\` is a Cobalt word, so it can't be used as a value here`;
    this.fail(`Expected a value but found ${found(token)}`, token, hint);
  }

  // A name, or a habit that makes a value: `x => x * 2`, `lambda x: x * 2`, `function (a) {...}`, `new Thing()`.
  parseNameOrHabit(token) {
    if (this.is('=>', 1) && this.valueSpot() && token.value !== '_') {
      this.next();
      return this.node('Function', token, { name: null, params: [{ name: token.value, fallback: null }], body: this.parseArrowBody() });
    }
    if (token.value === 'lambda') {
      this.next();
      const params = [];
      while (this.isType('ident')) {
        const param = this.next();
        params.push({ name: param.value, fallback: this.accept('=') ? this.parseBinary(0) : null });
        if (!this.accept(',')) break;
      }
      if (!this.accept(':') && !this.accept('=>')) this.fail('Expected `:` after the lambda inputs', this.peek(), 'Like: lambda x: x * 2');
      const body = this.within({ nested: this.nested + 1 }, () => this.parseExpression());
      return this.node('Function', token, { name: null, params, body: [this.expressionStatement(body)] });
    }
    if (['function', 'fn', 'func'].includes(token.value) && (this.is('(', 1) || (this.isType('ident', 1) && this.is('(', 2)))) {
      this.next();
      const name = this.isType('ident') ? this.next().value : null;
      return this.within({ nested: 0, noPipe: false }, () => this.parseFunctionAfterName(token, name));
    }
    if (token.value === 'async' && (this.isWord('function', 1) || this.is('(', 1) || this.is('=>', 2))) {
      this.next();
      return this.parsePrimary();
    }
    if (token.value === 'super' && this.is('(', 1) && this.is(')', 2) && this.is('.', 3)) { // Python `super().__init__(...)`
      this.next(); this.next(); this.next();
      return this.node('Identifier', token, { name: 'super' });
    }
    if (token.value === 'await' && this.canStartValue(this.peek(1)) && !this.isType('newline', 1)) {
      this.next();
      return this.parsePostfix();
    }
    if (['new'].includes(token.value) && this.isType('ident', 1)) {
      this.next(); // `new Thing(...)` is just `Thing(...)`
      return this.parsePostfix();
    }
    this.next();
    return this.node('Identifier', token, { name: token.value });
  }

  // Can a JS-style action `x => ...` start here? Not after `?`/`|` (a check) or after a name (`button (x) => ...`).
  valueSpot() {
    const previous = this.tokens[this.pos - 1];
    if (this.noArrow || (previous?.type === 'op' && ['?', '|'].includes(previous.value))) return false;
    if (previous?.type === 'op' && ['=', ':=', '(', ',', '<-', '>>', '['].includes(previous.value)) return true;
    if (['return', 'give'].includes(previous?.value)) return true;
    return this.nested > 0 && previous?.type !== 'ident';
  }

  // `(a, b) =>`: is the bracket at this point a list of inputs?
  arrowAhead() {
    if (!this.valueSpot() || !(this.is(')', 1) || this.isType('ident', 1) || this.is('...', 1))) return false;
    let depth = 0;
    for (let at = this.pos; at < this.tokens.length; at++) {
      const token = this.tokens[at];
      if (token.type === 'eof') return false;
      if (token.type !== 'op') continue;
      if (['(', '[', '{'].includes(token.value)) depth++;
      else if ([')', ']', '}'].includes(token.value) && --depth === 0) {
        const next = this.tokens[at + 1];
        if (next?.type === 'op' && next.value === '=>') return !next.synthetic;
        return next?.type === 'op' && next.value === ':' && this.tokens[at + 3]?.value === '=>'; // (a): T =>
      }
    }
    return false;
  }

  parseArrowBody() {
    if (this.accept(':')) this.skipType();
    const arrow = this.expect('=>', 'after the inputs');
    if (this.isType('newline')) {
      this.pos--;
      return this.within({ nested: 0, noPipe: false }, () => this.parseBody('after the inputs'));
    }
    if (this.is('{')) return [this.expressionStatement(this.parseMap())]; // `x => {a: 1}` hands back a map
    const token = this.peek();
    if ((token.type === 'ident' && Object.hasOwn(HABITS, token.value)) || (token.type === 'keyword' && ['give', 'fail', 'stop', 'skip', 'loop'].includes(token.value))) {
      return [this.within({ nested: 0 }, () => this.parseStatement())]; // `x => { return x * 2 }`
    }
    const body = this.within({ nested: this.nested + 1 }, () => this.parseExpression());
    return [this.node('ExpressionStatement', arrow, { expression: body, quiet: true })];
  }

  parseList() {
    const open = this.next();
    const items = this.inBrackets(() => {
      const list = [];
      while (!this.is(']')) {
        const token = this.peek();
        list.push(this.accept('...') ? this.node('Spread', token, { value: this.parseExpression() }) : this.parseExpression());
        if (list.length === 1 && this.isWord('for')) return [this.parseComprehension(list[0], null, token)];
        if (!this.accept(',')) break;
      }
      return list;
    });
    this.expect(']', 'to close the list');
    if (items.length === 1 && items[0].type === 'Comprehension') return items[0];
    return this.node('List', open, { items });
  }

  parseMap() {
    const open = this.next();
    const entries = this.inBrackets(() => {
      const list = [];
      while (!this.is('}')) {
        const keyToken = this.peek();
        if (this.accept('...') || this.accept('**')) {
          list.push({ spread: this.parseExpression() });
          if (!this.accept(',')) break;
          continue;
        }
        if (this.accept('[')) { // computed key: {[name]: value}
          const keyExpr = this.parseExpression();
          this.expect(']', 'to close the key');
          this.expect(':', 'after the key');
          list.push({ keyExpr, value: this.parseExpression() });
          if (!this.accept(',')) break;
          continue;
        }
        let key;
        if (keyToken.type === 'ident' || keyToken.type === 'string' || keyToken.type === 'keyword') key = this.next().value;
        else if (keyToken.type === 'number') key = String(this.next().value);
        else this.fail('Map keys must be names or text, like {name: "Kai"}', keyToken, 'Blocks start with `=>` and the lines below are indented; { } makes a map');
        if (keyToken.type === 'ident' && (this.is(',') || this.is('}'))) { // {name, age} means {name: name, age: age}
          list.push({ key, value: this.node('Identifier', keyToken, { name: key }) });
          if (!this.accept(',')) break;
          continue;
        }
        this.expect(':', `after the key \`${key}\``, 'A map looks like {name: "Kai", age: 12}');
        const value = this.parseExpression();
        if (list.length === 0 && this.isWord('for')) { // {k: v for k in items}
          const keyExpr = keyToken.type === 'ident' ? this.node('Identifier', keyToken, { name: key }) : this.node('Literal', keyToken, { value: key });
          return [{ comprehension: this.parseComprehension(value, keyExpr, keyToken) }];
        }
        list.push({ key, value });
        if (!this.accept(',')) break;
      }
      return list;
    });
    this.expect('}', 'to close the map');
    if (entries[0]?.comprehension) return entries[0].comprehension;
    return this.node('Map', open, { entries });
  }

  // `[x * 2 for x in items if x > 1]` (and `{k: v for ...}`): one or more `for` parts, then optional `if`s.
  parseComprehension(element, keyExpr, token) {
    const clauses = [];
    while (this.acceptWord('for')) {
      const names = [];
      const bracket = this.accept('(') || this.accept('[');
      do names.push(this.expectIdent('in the comprehension').value); while (this.accept(','));
      if (bracket) this.expect(bracket.value === '(' ? ')' : ']', 'to close the names');
      if (!this.acceptWord('in')) this.fail('Expected `in` in the comprehension', this.peek(), 'Like: [x * 2 for x in items]');
      const iterable = this.parseBinary(0);
      const conditions = [];
      while (this.acceptWord('if')) conditions.push(this.parseBinary(0));
      clauses.push({ names, iterable, conditions });
    }
    return this.node('Comprehension', token, { element, keyExpr, clauses });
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
        // `? i == j => ...`: the `=>` ends the test, it never makes `j => ...` an action.
        test = this.within({ noArrow: true }, () => this.parsePipe());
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
