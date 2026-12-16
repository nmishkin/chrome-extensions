import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { packageFiles } from '../dev/package-files.js';

const root = path.join(import.meta.dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('packageFiles lists the manifest and everything it references, once each', () => {
  assert.deepEqual(packageFiles({
    icons: { 16: 'icons/a.png', 128: 'icons/b.png' },
    content_scripts: [
      { js: ['one.js', 'two.js'], css: ['s.css'] },
      { js: ['two.js', 'three.js'] },
    ],
  }), ['icons/a.png', 'icons/b.png', 'manifest.json', 'one.js', 's.css', 'three.js', 'two.js']);
});

test('the real package has the scripts, styles and icons, and nothing for development', () => {
  const files = packageFiles(manifest);
  for (const f of ['manifest.json', 'caption-core.js', 'translate.js', 'content.js', 'page-bridge.js',
                   'content.css', 'icons/icon-128.png'])
    assert.ok(files.includes(f), f);
  assert.ok(!files.some(f => f.startsWith('test/') || f.startsWith('dev/') || f.endsWith('.svg') || f === 'package.json'));
});

test('every packaged file exists', () => {
  for (const f of packageFiles(manifest)) assert.ok(fs.existsSync(path.join(root, f)), f);
});

test('the 128px icon is 128×128', () => {
  // PNG width and height are big-endian at bytes 16 and 20.
  const png = fs.readFileSync(path.join(root, manifest.icons['128']));
  assert.equal(png.readUInt32BE(16), 128);
  assert.equal(png.readUInt32BE(20), 128);
});
