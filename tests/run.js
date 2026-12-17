// Runs every example and error case and compares the output with the expected text.
// Usage: node tests/run.js           (check)
//        node tests/run.js --update  (save current output as expected)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'src', 'cli.js');
const update = process.argv.includes('--update');
const env = { ...process.env, NO_COLOR: '1' };

const cases = [
  ...['hello', 'basics', 'features', 'fizzbuzz', 'bank'].map((name) => ({
    name, file: path.join(root, 'examples', `${name}.cbt`), expected: path.join(root, 'tests', 'expected', `${name}.out`),
  })),
  ...fs.readdirSync(path.join(root, 'tests', 'errors')).filter((f) => f.endsWith('.cbt')).map((f) => ({
    name: `errors/${f}`, file: path.join(root, 'tests', 'errors', f), expected: path.join(root, 'tests', 'errors', f.replace('.cbt', '.out')),
  })),
  ...fs.readdirSync(path.join(root, 'tests', 'lib')).filter((f) => f.endsWith('.cbt')).map((f) => ({
    name: `lib/${f}`, file: path.join(root, 'tests', 'lib', f), expected: path.join(root, 'tests', 'lib', f.replace('.cbt', '.out')),
  })),
  ...fs.readdirSync(path.join(root, 'tests', 'habits')).filter((f) => f.endsWith('.cbt')).map((f) => ({
    name: `habits/${f}`, file: path.join(root, 'tests', 'habits', f), expected: path.join(root, 'tests', 'habits', f.replace('.cbt', '.out')),
  })),
  { name: 'repl', input: 'x := 2\nx * 21\nfx sq n =>\n  n * n\n\nsq 9\nout "hi"\nlet y = 1\nexit\n', expected: path.join(root, 'tests', 'expected', 'repl.out') },
];

let failed = 0;
for (const testCase of cases) {
  const args = testCase.file ? [cli, path.basename(testCase.file), '--no-window'] : [cli];
  const cwd = testCase.file ? path.dirname(testCase.file) : root;
  const result = spawnSync(process.execPath, args, { cwd, env, input: testCase.input ?? '', encoding: 'utf8' });
  const output = (result.stdout + result.stderr).replace(/\r\n/g, '\n');
  if (/\n\s+at .+\(.+:\d+:\d+\)/.test(output)) {
    console.log(`FAIL ${testCase.name}: leaked a JavaScript stack trace`);
    failed++;
    continue;
  }
  if (update) {
    fs.writeFileSync(testCase.expected, output);
    continue;
  }
  const expected = fs.existsSync(testCase.expected) ? fs.readFileSync(testCase.expected, 'utf8') : null;
  if (output === expected) {
    console.log(`ok   ${testCase.name}`);
  } else {
    failed++;
    console.log(`FAIL ${testCase.name}\n--- expected\n${expected}\n--- got\n${output}`);
  }
}
console.log(update ? 'Expected outputs updated.' : failed ? `\n${failed} failed` : `\nAll ${cases.length} passed`);
process.exitCode = failed ? 1 : 0;
