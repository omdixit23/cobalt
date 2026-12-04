// Builds dist/cobalt.exe (dist/cobalt on Mac/Linux): one file that runs Cobalt programs without Node installed.
// Steps: bundle src/*.js into one script, turn it into a Node "single executable" blob,
// copy node.exe, give it the Cobalt icon, and inject the blob with postject.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

// ---------- 1. bundle the modules into one CommonJS script ----------
const modules = new Map(); // file -> { name, deps, code }
const order = [];
const varName = (file) => `__cobalt_${path.basename(file, '.js').replace(/\W/g, '_')}`;

function load(file) {
  if (modules.has(file)) return;
  modules.set(file, null);
  let code = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').replace(/^﻿?#![^\n]*\n/, '');
  const exportsList = [];
  code = code.replace(/^import\s+([\s\S]+?)\s+from\s+'([^']+)';?$/gm, (_, what, from) => {
    const target = from.startsWith('.') ? `${varName(path.resolve(path.dirname(file), from))}` : `require('${from}')`;
    if (from.startsWith('.')) load(path.resolve(path.dirname(file), from));
    if (what.startsWith('{')) return `const ${what.replace(/\s+as\s+/g, ': ')} = ${target};`;
    return `const ${what} = ${target};`;
  });
  code = code.replace(/^export\s+(async\s+function|function|class|const|let)\s+([A-Za-z_$][\w$]*)/gm, (_, kind, name) => {
    exportsList.push(name);
    return `${kind} ${name}`;
  });
  if (/^export\s/m.test(code)) throw new Error(`${file}: unsupported export form`);
  if (/^import[\s('"{*]/m.test(code)) throw new Error(`${file}: unsupported import form`);
  modules.set(file, { code, exportsList });
  order.push(file);
}
load(path.join(src, 'cli.js'));

const bundle = ['"use strict";'];
for (const file of order) {
  const { code, exportsList } = modules.get(file);
  bundle.push(`// ---- ${path.relative(root, file)} ----\nconst ${varName(file)} = (() => {\n${code}\nreturn { ${exportsList.join(', ')} };\n})();`);
}
const bundlePath = path.join(dist, 'cobalt-bundle.cjs');
fs.writeFileSync(bundlePath, bundle.join('\n\n'));
console.log(`bundled ${order.length} files -> ${path.relative(root, bundlePath)}`);
if (process.argv.includes('--bundle-only')) process.exit(0);

// ---------- 2. make the single-executable blob ----------
const configPath = path.join(dist, 'sea-config.json');
const blobPath = path.join(dist, 'sea-prep.blob');
fs.writeFileSync(configPath, JSON.stringify({ main: bundlePath, output: blobPath, disableExperimentalSEAWarning: true, useCodeCache: false, assets: { 'install.ps1': path.join(root, 'install.ps1') } }, null, 2));
execFileSync(process.execPath, ['--experimental-sea-config', configPath], { stdio: 'inherit' });

// ---------- 3. copy node.exe, set the icon, inject the blob ----------
const exe = path.join(dist, process.platform === 'win32' ? 'cobalt.exe' : 'cobalt');
fs.copyFileSync(process.execPath, exe);
if (process.platform === 'win32') {
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'tools', 'set-icon.ps1'), '-Exe', exe, '-Icon', path.join(root, 'assets', 'cobalt.ico')], { stdio: 'inherit' });
}
const postject = path.join(root, 'tools', '.postject', 'node_modules', 'postject', 'dist', 'cli.js');
if (!fs.existsSync(postject)) {
  console.error('postject is missing. Install it with:\n  npm install --prefix tools/.postject postject@1.0.0-alpha.6');
  process.exit(1);
}
// On a Mac, node's own signature must come off before the blob goes in, and a new (ad-hoc) one on after,
// or macOS refuses to run the file.
const mac = process.platform === 'darwin';
if (mac) execFileSync('codesign', ['--remove-signature', exe], { stdio: 'inherit' });
execFileSync(process.execPath, [postject, exe, 'NODE_SEA_BLOB', blobPath, '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', ...(mac ? ['--macho-segment-name', 'NODE_SEA'] : [])], { stdio: 'inherit' });
if (mac) execFileSync('codesign', ['--sign', '-', exe], { stdio: 'inherit' });
console.log(`built ${path.relative(root, exe)} (${(fs.statSync(exe).size / 1048576).toFixed(1)} MB)`);
