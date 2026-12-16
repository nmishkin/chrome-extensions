// Builds the zip to upload to the Chrome Web Store:
//   node dev/package.mjs   (or: npm run package)
// Writes dist/spanish-captions-<version>.zip and prints its path.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { packageFiles } from './package-files.js';

const root = path.join(import.meta.dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const files = packageFiles(manifest);
for (const f of files) {
  if (!fs.existsSync(path.join(root, f))) throw new Error(`missing file referenced by manifest: ${f}`);
}

const out = path.join(root, 'dist', `spanish-captions-${manifest.version}.zip`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });
// -X: no extra file attributes (macOS metadata), so the zip is clean.
execFileSync('zip', ['-X', '-q', out, ...files], { cwd: root, stdio: 'inherit' });
console.log(out);
