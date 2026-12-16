// The files that go in the Chrome Web Store zip: the manifest and every
// file it references. Nothing else (tests, dev scripts, the icon's SVG
// source, READMEs) is shipped.
export function packageFiles(manifest) {
  const files = new Set(['manifest.json']);
  for (const icon of Object.values(manifest.icons ?? {})) files.add(icon);
  for (const cs of manifest.content_scripts ?? []) {
    for (const f of [...(cs.js ?? []), ...(cs.css ?? [])]) files.add(f);
  }
  return [...files].sort();
}
