// Drives example apps the way the window does (clicks, typing, keys) and checks the page updates.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { parse } from '../src/parser.js';
import { Interpreter } from '../src/interpreter.js';
import { Session, createUiBuiltins } from '../src/ui.js';

const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
let failures = 0;
let passed = 0;

function start(source, scriptName = '__cobalt_test') {
  const errors = [];
  const session = new Session(null, { source, fileName: 'test.cbt', liveTimers: false, onError: (text) => errors.push(text) });
  const interp = new Interpreter({ scriptName, write: () => {}, extraBuiltins: (i) => createUiBuiltins(i, session) });
  session.interp = interp;
  try { interp.run(parse(source)); } catch (error) { session.showError(error); }
  return { session, errors, tree: () => session.render() };
}
const example = (name) => fs.readFileSync(path.join(root, 'examples', `${name}.cbt`), 'utf8');
function all(nodes, out = []) {
  for (const node of nodes) { out.push(node); if (node.c) all(node.c, out); }
  return out;
}
const find = (tree, test) => all(tree.root).find(test);
const byText = (tree, t, x) => find(tree, (n) => n.t === t && (x === undefined || n.x === x));

function check(name, fn) {
  try { fn(); passed++; console.log(`ok   ${name}`); } catch (error) { failures++; console.log(`FAIL ${name}\n     ${error.message}`); }
}
function equal(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

check('counter: clicks change the number', () => {
  const app = start(example('counter'));
  let tree = app.tree();
  const add = byText(tree, 'button', 'Add one');
  app.session.handleEvent({ type: 'click', id: add.id });
  app.session.handleEvent({ type: 'click', id: add.id });
  tree = app.tree();
  equal(byText(tree, 'title').x, '2', 'count after two clicks');
  app.session.handleEvent({ type: 'click', id: byText(tree, 'button', 'Reset').id });
  equal(byText(app.tree(), 'title').x, '0', 'count after reset');
  equal(app.errors, [], 'errors');
});

check('todo: type, add with Enter, tick, delete', () => {
  const store = path.join(os.homedir(), '.cobalt', 'data', '__cobalt_test_todo.json');
  fs.rmSync(store, { force: true });
  try {
    const app = start(example('todo'), '__cobalt_test_todo');
    let tree = app.tree();
    const box = find(tree, (n) => n.t === 'input');
    app.session.handleEvent({ type: 'change', id: box.id, value: 'Feed the cat' });
    app.session.handleEvent({ type: 'enter', id: box.id, value: 'Feed the cat' });
    tree = app.tree();
    equal(find(tree, (n) => n.t === 'input').v, '', 'box empties after adding');
    const tick = find(tree, (n) => n.t === 'checkbox');
    equal(tick.x, 'Feed the cat', 'task shown');
    equal(byText(tree, 'text').x, '1 left to do', 'counter');
    app.session.handleEvent({ type: 'change', id: tick.id, value: true });
    tree = app.tree();
    equal(byText(tree, 'text').x, '0 left to do', 'ticked');
    equal(JSON.parse(fs.readFileSync(store, 'utf8')).tasks, [{ name: 'Feed the cat', done: true }], 'saved to disk');
    app.session.handleEvent({ type: 'click', id: byText(tree, 'button', 'Delete').id });
    tree = app.tree();
    equal(find(tree, (n) => n.t === 'checkbox'), undefined, 'task deleted');
    equal(tree.toasts.length, 1, 'toast shown');
    equal(app.errors, [], 'errors');
  } finally {
    fs.rmSync(store, { force: true });
  }
});

check('form: slider, select, switch and disabled button', () => {
  const app = start(example('form'));
  let tree = app.tree();
  equal(byText(tree, 'button', 'Send').off, true, 'send disabled without a name');
  app.session.handleEvent({ type: 'change', id: find(tree, (n) => n.t === 'input').id, value: 'Kai' });
  app.session.handleEvent({ type: 'change', id: find(tree, (n) => n.t === 'slider').id, value: 42 });
  app.session.handleEvent({ type: 'change', id: find(tree, (n) => n.t === 'select').id, value: 'green' });
  app.session.handleEvent({ type: 'change', id: find(tree, (n) => n.t === 'switch').id, value: true });
  tree = app.tree();
  equal(byText(tree, 'text', 'Age: 42') !== undefined, true, 'age label');
  equal(find(tree, (n) => n.t === 'select').v, 'green', 'colour');
  app.session.handleEvent({ type: 'click', id: byText(tree, 'button', 'Send').id });
  tree = app.tree();
  equal(find(tree, (n) => n.t === 'table').rows, [['Name', 'Kai'], ['Age', '42'], ['Colour', 'green'], ['Cats', 'yes'], ['Newsletter', 'true']], 'summary table');
  equal(app.errors, [], 'errors');
});

check('game: arrow keys move the player', () => {
  const app = start(example('game'), '__cobalt_test_game');
  try {
    let tree = app.tree();
    equal(tree.keys, true, 'listens to keys');
    app.session.handleEvent({ type: 'key', key: 'right' });
    app.session.handleEvent({ type: 'key', key: 'up' });
    tree = app.tree();
    const player = find(tree, (n) => n.t === 'canvas').c.filter((s) => s.t === 'circle')[1];
    equal(player.n, [165, 135, 15], 'player position');
    equal(app.errors, [], 'errors');
  } finally {
    fs.rmSync(path.join(os.homedir(), '.cobalt', 'data', '__cobalt_test_game.json'), { force: true });
  }
});

check('clock and every example build without errors', () => {
  for (const name of ['clock', 'counter']) equal(start(example(name)).tree().error, null, `${name} error`);
  // Every app example, multi-file ones too, through the real command.
  const apps = ['counter', 'todo', 'form', 'game', 'clock', 'ledger', 'portfolio', 'studyhub/main'];
  for (const name of apps) {
    const run = spawnSync(process.execPath, [path.join(root, 'src', 'cli.js'), path.join(root, 'examples', `${name}.cbt`), '--dump-ui'], { encoding: 'utf8' });
    if (run.status !== 0 || JSON.parse(run.stdout).error) throw new Error(`${name}: ${run.stderr || JSON.parse(run.stdout).error}`);
  }
});

check('friendly errors for app mistakes', () => {
  const typo = start('window "x" => button "Hi", colour: "red"');
  const message = typo.tree().error;
  if (!message.includes("`colour` isn't an option for button") || !message.includes('color')) throw new Error(message);
  const outside = start('title "Hi"');
  if (!outside.errors[0]?.includes('only works inside a window block')) throw new Error(outside.errors[0]);
  const shape = start('window "x" => circle 1, 2, 3');
  if (!shape.tree().error.includes('only works inside a canvas')) throw new Error('shape outside canvas');
  const css = start('window "x" => text "a", color: "red; background: url(x)"');
  if (!css.tree().error.includes("can't use")) throw new Error('unsafe style accepted');
});

check('a handler error shows, and the app keeps working', () => {
  const app = start('n := 0\nwindow "x" =>\n  button "bad" => n := n + "a" + nil.x\n  button "good" => n += 1\n  text "{n}"');
  let tree = app.tree();
  app.session.handleEvent({ type: 'click', id: byText(tree, 'button', 'bad').id });
  tree = app.tree();
  if (!tree.error) throw new Error('no error shown');
  app.session.handleEvent({ type: 'click', id: byText(tree, 'button', 'good').id });
  tree = app.tree();
  equal(tree.error, null, 'error clears after a good click');
  equal(byText(tree, 'text').x, '1', 'still counts');
});

console.log(failures ? `\n${failures} failed, ${passed} passed` : `\nAll ${passed} UI checks passed`);
process.exitCode = failures ? 1 : 0;
