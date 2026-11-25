// Loads this extension into a running Chrome for development.
//
// Chrome 158 ignores --load-extension on the command line, so start Chrome
// with a throwaway profile and DevTools extension loading enabled first:
//
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
//     --user-data-dir=/tmp/sc-profile --remote-debugging-port=9333 \
//     --enable-unsafe-extension-debugging
//
// then run:  node dev/load-unpacked.mjs [port]
// Re-run it after changing files to reload the extension.
import path from 'node:path';

const port = process.argv[2] ?? '9333';
const extensionDir = path.join(import.meta.dirname, '..');

const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws = new WebSocket(webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
ws.send(JSON.stringify({ id: 1, method: 'Extensions.loadUnpacked', params: { path: extensionDir } }));
const reply = await new Promise(resolve => { ws.onmessage = e => resolve(JSON.parse(e.data)); });
ws.close();
if (reply.error) {
  console.error('Extensions.loadUnpacked failed:', reply.error.message);
  process.exit(1);
}
console.log(reply.result.id);
