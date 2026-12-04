// Runs every ```cobalt block in DOCS.md and README.md; fails if any of them errors.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const cli = path.join(root, 'src', 'cli.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobalt-docs-'));
let failed = 0;
let count = 0;

for (const doc of ['DOCS.md', 'README.md']) {
  const text = fs.readFileSync(path.join(root, doc), 'utf8').replace(/\r\n/g, '\n');
  for (const [, code] of text.matchAll(/```cobalt\n([\s\S]*?)```/g)) {
    count++;
    const file = path.join(dir, `block${count}.cbt`);
    fs.writeFileSync(file, code);
    const flag = /^window /m.test(code) ? '--dump-ui' : '--no-window';
    const result = spawnSync(process.execPath, [cli, file, flag], { input: '', encoding: 'utf8', timeout: 10000 });
    const output = result.stdout + result.stderr;
    if (result.status !== 0 || /error/i.test(result.stderr) || /"error":\s*"/.test(result.stdout)) {
      failed++;
      console.log(`FAIL ${doc} block ${count}:\n${code}\n${output}`);
    }
  }
}
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${count} doc examples failed` : `All ${count} doc examples run`);
process.exitCode = failed ? 1 : 0;
