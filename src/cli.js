#!/usr/bin/env node
// The `cobalt` command: run a .cbt file, or start the interactive REPL.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { parse } from './parser.js';
import { Interpreter } from './interpreter.js';
import { stringify } from './values.js';
import { formatError, toFriendlyError } from './errors.js';
import { Session, createUiBuiltins } from './ui.js';
import { openWindow } from './window.js';
import { LOGO_SVG } from './logo.js';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';

const VERSION = '0.7.0';
// Inside the standalone cobalt.exe, node:sea gives access to files packed into it (the installer).
const sea = (() => { try { const s = createRequire(process.execPath)('node:sea'); return s.isSea() ? s : null; } catch { return null; } })();
const installedBin = path.join(process.env.LOCALAPPDATA ?? '', 'Cobalt', 'bin');
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const errorColor = process.stderr.isTTY && !process.env.NO_COLOR;

const HELP = `Cobalt ${VERSION}

Usage:
  cobalt                 start the interactive mode (REPL)
  cobalt <file.cbt>      run a Cobalt program (apps open in your browser)
  cobalt <file.cbt> --no-window   run it in this terminal instead
  cobalt <file.cbt> --dump-ui     print an app's page as data (for testing)
  cobalt check <files>   check files for mistakes without running them
  cobalt test [folder]   run the tests (files named *_test.cbt or test_*.cbt)
  cobalt fmt <files>     tidy the spacing of files
  cobalt new <name>      make a new project folder
  cobalt --install       install Cobalt on this PC (adds the command and the .cbt icon)
  cobalt --version       show the version
  cobalt --help          show this help

Docs: see DOCS.md in the Cobalt folder.`;

function main(args) {
  const flags = new Set(args.filter((arg) => arg.startsWith('--')));
  const [first] = args.filter((arg) => !arg.startsWith('--'));
  if (flags.has('--version') || first === '-v' || first === 'version') return console.log(`Cobalt ${VERSION}`);
  if (flags.has('--help') || first === '-h' || first === 'help') return console.log(HELP);
  if (flags.has('--install')) return install();
  const rest = args.filter((arg) => !arg.startsWith('--')).slice(1);
  const tools = { check: checkFiles, test: runTests, fmt: formatFiles, new: newProject };
  if (Object.hasOwn(tools, first) && !first.endsWith('.cbt') && !fs.existsSync(first)) return tools[first](rest);
  const unknown = [...flags].filter((flag) => !['--no-window', '--dump-ui'].includes(flag));
  if (unknown.length) {
    console.error(`Error: unknown option ${unknown[0]}\nhint: run "cobalt --help" to see the options`);
    process.exitCode = 1;
    return;
  }
  // Double-clicking a downloaded cobalt.exe installs it first, so it works on a new PC with one click.
  // Only when nothing is installed yet and it was opened by hand; later updates use --install.
  if (!first && sea && process.platform === 'win32' && process.stdin.isTTY && !fs.existsSync(path.join(installedBin, 'cobalt.exe'))) {
    install();
    console.log('');
  }
  if (!first) return startRepl();
  const useWindow = !flags.has('--no-window') && !flags.has('--dump-ui');
  runFile(first, { useWindow, dumpUi: flags.has('--dump-ui') });
}

// ---------- tools ----------
function report(error, source, file) {
  const friendly = toFriendlyError(error);
  console.error(formatError(friendly, friendly.source ?? source, friendly.file ?? file, errorColor));
}

// `cobalt check a.cbt b.cbt`: reads each file and reports mistakes, without running anything.
function checkFiles(files) {
  if (!files.length) files = findFiles('.', (name) => name.endsWith('.cbt'));
  let bad = 0;
  for (const file of files) {
    let source;
    try {
      source = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
      parse(source);
      console.log(`ok   ${file}`);
    } catch (error) {
      bad++;
      if (source === undefined) console.error(`Error: can't find the file "${file}"`);
      else report(error, source, path.basename(file));
    }
  }
  console.log(bad ? `\n${bad} of ${files.length} file(s) have mistakes` : `\nAll ${files.length} file(s) look right`);
  process.exitCode = bad ? 1 : 0;
}

function findFiles(folder, keep) {
  const found = [];
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) found.push(...findFiles(full, keep));
    else if (keep(entry.name)) found.push(full);
  }
  return found;
}

// `cobalt test`: runs every test file; `test "name" => ...` blocks inside report pass or fail.
function runTests([folder = '.']) {
  const isTest = (name) => /(^test_.*|_test|\.test)\.cbt$/.test(name);
  const files = fs.existsSync(folder) && fs.statSync(folder).isFile() ? [folder] : findFiles(folder, isTest);
  if (!files.length) {
    console.log('No test files found. Name them like math_test.cbt, and write: test "adds" => assert 1 + 1 == 2');
    return;
  }
  let failed = 0;
  for (const file of files) {
    console.log(`\n${file}`);
    const result = spawnSync(process.execPath, [...(sea ? [] : [process.argv[1]]), file, '--no-window'], { stdio: 'inherit', env: { ...process.env, COBALT_TEST: '1' } });
    if (result.status !== 0) failed++;
  }
  console.log(failed ? `\n${failed} of ${files.length} test file(s) failed` : `\nAll ${files.length} test file(s) passed`);
  process.exitCode = failed ? 1 : 0;
}

// `cobalt fmt`: tabs to two spaces, no spaces at line ends, at most one blank line in a row, a final newline.
function formatFiles(files) {
  if (!files.length) files = findFiles('.', (name) => name.endsWith('.cbt'));
  for (const file of files) {
    const before = fs.readFileSync(file, 'utf8');
    const after = before.replace(/\r\n/g, '\n')
      .replace(/^[\t ]+/gm, (indent) => indent.replace(/\t/g, '  '))
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/\n*$/, '\n');
    if (after !== before.replace(/\r\n/g, '\n')) {
      fs.writeFileSync(file, after);
      console.log(`tidied ${file}`);
    } else {
      console.log(`ok     ${file}`);
    }
  }
}

// `cobalt new my-app`: a folder with a starter program and a test.
function newProject([name]) {
  if (!name || !/^[\w.-]+$/.test(name)) {
    console.error('Error: give the project a name, like: cobalt new my-app');
    process.exitCode = 1;
    return;
  }
  if (fs.existsSync(name)) {
    console.error(`Error: "${name}" already exists`);
    process.exitCode = 1;
    return;
  }
  fs.mkdirSync(name);
  fs.writeFileSync(path.join(name, 'main.cbt'), `// ${name}\nimport { greet } from "./lib.cbt"\n\ncount := 0\nwindow "${name}" =>\n  title greet("world")\n  text "Clicked {count} times"\n  button "Click me", kind: "primary" => count += 1\n`);
  fs.writeFileSync(path.join(name, 'lib.cbt'), 'export function greet(name) {\n  return "Hello, " + name + "!"\n}\n');
  fs.writeFileSync(path.join(name, 'lib_test.cbt'), 'import { greet } from "./lib.cbt"\n\ntest "greets by name" => assert greet("Ada") == "Hello, Ada!"\n');
  console.log(`Made ${name}/ with main.cbt, lib.cbt and lib_test.cbt\n\n  cd ${name}\n  cobalt main.cbt     run it\n  cobalt test         run the tests`);
}

// Runs install.ps1: from the Cobalt folder with Node, or the copy packed inside cobalt.exe.
function install() {
  if (process.platform !== 'win32') {
    console.error('Error: --install works on Windows only');
    process.exitCode = 1;
    return;
  }
  let script = path.join(path.dirname(path.resolve(process.argv[1] ?? '')), '..', 'install.ps1');
  const extra = [];
  let tempDir = null;
  if (sea) {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobalt-'));
    script = path.join(tempDir, 'install.ps1');
    fs.writeFileSync(script, sea.getAsset('install.ps1', 'utf8'));
    extra.push('-Exe', process.execPath);
  }
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...extra], { stdio: 'inherit' });
  } catch {
    process.exitCode = 1;
  } finally {
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function runFile(file, { useWindow, dumpUi }) {
  let source;
  try {
    source = fs.readFileSync(file, 'utf8');
  } catch {
    console.error(`Error: can't find the file "${file}"`);
    if (!path.extname(file)) console.error(`hint: did you mean "${file}.cbt"?`);
    process.exitCode = 1;
    return;
  }
  source = source.replace(/^﻿/, ''); // Notepad adds an invisible marker at the start
  const fileName = path.basename(file);
  const baseDir = path.dirname(path.resolve(file));
  const session = new Session(null, { source, fileName, liveTimers: useWindow, baseDir });
  const host = useWindow ? openWindow(session, { logoSvg: LOGO_SVG }) : null;
  const name = path.basename(file, path.extname(file));
  // Saved data is kept per program file: its name plus a short code from its folder, so two
  // programs with the same name in different folders don't share data.
  const folderKey = crypto.createHash('sha256').update(process.platform === 'win32' ? baseDir.toLowerCase() : baseDir).digest('hex').slice(0, 8);
  const interpreter = new Interpreter({
    scriptName: `${name}-${folderKey}`,
    legacyName: name === 'main' ? path.basename(baseDir) : name, // where Cobalt 0.2.0 kept it
    baseDir,
    extraBuiltins: (interp) => createUiBuiltins(interp, session),
    write: (text) => {
      // A direct write: if deep recursion overflows inside Node's stdout stream, the stream stays stuck
      // and later output vanishes. ponytail: falls back to the stream if the pipe is busy (EAGAIN).
      try {
        fs.writeSync(1, text);
      } catch {
        process.stdout.write(text);
      }
      if (host) {
        session.addOutput(text);
        host.launch();
      }
    },
    readLine: host ? (prompt) => host.readLine(prompt) : null,
  });
  session.interp = interpreter;

  const run = () => {
    let failed = false;
    try {
      interpreter.run(parse(source));
    } catch (error) {
      failed = true;
      process.exitCode = 1;
      if (host) session.showError(error);
      else {
        const friendly = toFriendlyError(error);
        console.error(formatError(friendly, friendly.source ?? source, friendly.file ?? fileName, errorColor));
      }
    }
    session.finished = true;
    if (host) {
      host.launch();
      host.push();
    } else if (dumpUi) {
      if (session.app) {
        const tree = session.render();
        if (tree.error) process.exitCode = 1;
        console.log(JSON.stringify(tree, null, 2));
      }
    } else if (session.app && !failed) {
      console.error('This program is an app. Run it without --no-window to open its window.');
    }
  };
  if (host) host.ready.then(run, (error) => {
    console.error(`Error: couldn't start the window (${error.message}). Try: cobalt ${file} --no-window`);
    process.exit(1);
  }).catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  });
  else run();
}

function startRepl() {
  const interpreter = new Interpreter();
  const interactive = process.stdin.isTTY;
  if (interactive) console.log(`Cobalt ${VERSION}  (type exit to quit)`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: interactive });
  let buffer = '';
  const prompt = () => {
    rl.setPrompt(buffer ? '... ' : 'cobalt> ');
    if (interactive) rl.prompt();
  };

  rl.on('line', (line) => {
    if (!buffer && (line.trim() === 'exit' || line.trim() === 'quit')) return rl.close();
    buffer += (buffer ? '\n' : '') + line;
    if (needsMore(buffer, line)) return prompt();
    const source = buffer;
    buffer = '';
    if (source.trim()) evaluateLine(interpreter, source);
    prompt();
  });
  rl.on('close', () => {
    // input ended mid-block (piped code): run what's there so it isn't silently dropped
    if (buffer.trim()) evaluateLine(interpreter, buffer);
    buffer = '';
    if (interactive) console.log('bye!');
  });
  prompt();
}

function evaluateLine(interpreter, source) {
  try {
    const program = parse(source);
    const result = interpreter.run(program);
    const last = program.body[program.body.length - 1];
    if (result !== null && last?.type === 'ExpressionStatement') {
      console.log(useColor ? `\x1b[36m${stringify(result, true)}\x1b[0m` : stringify(result, true));
    }
  } catch (error) {
    console.error(formatError(toFriendlyError(error), source, 'repl', errorColor));
  }
}

// Should the REPL wait for more lines? Yes inside open brackets, after a line that ends with
// `=>` or another joining symbol, and inside an indented block until a blank line.
function needsMore(buffer, lastLine) {
  if (unclosedBrackets(buffer) > 0) return true;
  const code = withoutComment(lastLine).trimEnd();
  if (/(=>|[,+\-*/%<>=?|:.]|\b(and|or|not|has))$/.test(code)) return true;
  // a block, or a `?` check that may get more `|` cases, ends at a blank line
  return (buffer.includes('\n') || withoutStrings(code).includes('?')) && lastLine.trim() !== '';
}

function withoutStrings(code) {
  return code.replace(/"(\\.|[^"\\])*"/g, '""');
}

function withoutComment(line) {
  let inString = false;
  for (let i = 0; i < line.length; i++) {
    if (inString) {
      if (line[i] === '\\') i++;
      else if (line[i] === '"') inString = false;
    } else if (line[i] === '"') inString = true;
    else if (line[i] === '~') return line.slice(0, i);
  }
  return line;
}

// Counts brackets left open, ignoring ones inside text and comments.
function unclosedBrackets(source) {
  let open = 0;
  let inString = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '~') while (i < source.length && source[i] !== '\n') i++;
    else if ('([{'.includes(ch)) open++;
    else if (')]}'.includes(ch)) open--;
  }
  return open;
}

main(process.argv.slice(2));
