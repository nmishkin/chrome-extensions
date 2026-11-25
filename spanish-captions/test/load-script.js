import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.join(import.meta.dirname, '..');

// Content scripts are classic scripts that declare a top-level `var`, so they
// can't be imported. Run one in a fresh context and return that context; its
// globals (e.g. CaptionCore) are properties on it.
export function loadScript(relPath, globals = {}) {
  const filename = path.join(root, relPath);
  const ctx = vm.createContext({ ...globals });
  vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
  return ctx;
}

// Values created in another vm context fail deepEqual's prototype checks.
export const plain = x => JSON.parse(JSON.stringify(x));
