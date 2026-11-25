# Spanish Caption Lookup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new Chrome extension, `spanish-captions/`. On YouTube, with Spanish captions showing, clicking a caption word pauses the video and shows the word's English translation plus the translated caption line.

**Architecture:** Two MV3 content scripts. An isolated-world script group (`caption-core.js`, `translate.js`, `content.js`) does the work: it watches YouTube's caption DOM, wraps words in spans, handles clicks, pauses and resumes the video, and draws the popup. A main-world script (`page-bridge.js`) reads the player's caption track language and posts it to the isolated world. Translation uses Chrome's built-in `Translator` API behind a small provider wrapper so that Claude can replace it later. Pure logic lives in classic scripts that set one global (`var CaptionCore`, `var CaptionTranslate`). Node tests load these through `node:vm`, because content scripts can't be ES modules.

**Tech Stack:** Chrome MV3 content scripts (isolated and `"world": "MAIN"`), vanilla JS/CSS, Chrome built-in Translator API, Node `node:test` + `node:vm`.

**Spec:** `docs/superpowers/specs/2026-11-24-spanish-captions-design.md`

## Global Constraints

- All new files are under `spanish-captions/`, except for the one-line addition to the top-level `README.md`. Don't touch `tab-groups/`.
- No npm dependencies. No build step.
- Run tests from `spanish-captions/` with `node --test test/*.test.js`.
- Stage files by explicit path. Never use `git add -A`/`git add .`.
- Content scripts match `https://www.youtube.com/*` only. The manifest has no `permissions` and no background worker.
- All CSS classes and DOM data attributes use the prefix `sc-` / `data-sc-`.
- Spanish = language code `es` or `es-*`, case-insensitive. If the track is being auto-translated, its `translationLanguage.languageCode` wins over its own `languageCode`.
- Words: `/\p{L}+(?:['’-]\p{L}+)*/gu`. Anything else (punctuation, digits, spaces) is caption text but not clickable.
- Exact popup copy:
  - Download: `Downloading Spanish→English translator (one time only)…`
  - Unavailable: `Chrome's built-in translator isn't available in this browser`
  - Failure: `Translation failed. Click the word to try again.`
- Rules for closing the popup (from the spec):
  - × button, Esc, or a click on the video picture: close, and resume only if the video was playing before the first word click.
  - A click on the video picture is also consumed in the capture phase (`pointerdown`, `mousedown`, `click`, `dblclick`).
  - Space or a click on a player control: close, let the event through, and don't resume.
  - Never intercept keyboard events.
  - A click elsewhere on the page (comments, sidebar) is treated like a player control. (Plan's call: the spec says "anywhere outside closes" but doesn't cover playback for these clicks. Resuming while the user is reading comments seemed wrong.)
- Commit messages end with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

1. **Two quick word clicks.** The first word's translation arrives after the second click and must not overwrite the popup. (Task 5, manual check 5d, plus the request-token rule in Step 5.2.)
2. **The translator download fails or `create()` rejects** (offline on first use). The popup shows the failure copy, and the next click tries again instead of reusing the rejected promise. (Task 2 test `retries create after failure`.)
3. **YouTube rewrites or removes the clicked caption while the popup is open.** The popup stays where it was and nothing throws. (Task 5, manual check 5e.)
4. **Fullscreen toggled or player resized while the popup is open.** The popup closes rather than floating in the wrong place, and the video stays paused. (Task 5, Step 5.2 + manual check 5f.)
5. **Captions in several segments or lines** (two-line captions, `\n` inside a segment). The context line is all visible text, single-spaced. (Task 1 test `captionLine joins and collapses whitespace`.)

---

### Task 1: Extension skeleton and pure caption logic

**Files:**
- Create: `spanish-captions/manifest.json`, `spanish-captions/package.json`, `spanish-captions/caption-core.js`, `spanish-captions/test/load-script.js`, `spanish-captions/test/caption-core.test.js`, `spanish-captions/dev/load-unpacked.mjs`

**Interfaces:**
- Produces (global `CaptionCore` in the isolated world):
  - `tokenize(text: string) → Array<{text: string, isWord: boolean}>`: concatenating every `text` gives back `text` exactly.
  - `isSpanishCode(code: string|undefined) → boolean`
  - `trackLanguage(track: object|undefined) → string|undefined`: `track?.translationLanguage?.languageCode ?? track?.languageCode`
  - `captionLine(segmentTexts: string[]) → string`: joined with spaces, whitespace collapsed, trimmed.
  - `closeBehavior(kind: 'close-button'|'escape'|'video'|'control'|'space'|'page', wasPlaying: boolean) → {consume: boolean, resume: boolean}`
- Produces `test/load-script.js`: `loadScript(relPath: string, globals?: object) → object`. It runs a classic script in a fresh `vm` context seeded with `globals` and returns the context. Later tests use it.

- [ ] **Step 1.1: Create `package.json`**, identical in shape to tab-groups': `{"private": true, "type": "module", "scripts": {"test": "node --test test/*.test.js"}}`.

- [ ] **Step 1.2: Create `test/load-script.js`.** It reads the file relative to `spanish-captions/`, makes `vm.createContext({...globals})`, runs `vm.runInContext(source, ctx, {filename})`, and returns `ctx`.

- [ ] **Step 1.3: Write the failing tests** in `test/caption-core.test.js`. Load with `const { CaptionCore: C } = loadScript('caption-core.js')`. Compare arrays and objects from the vm context with `assert.deepEqual(JSON.parse(JSON.stringify(x)), …)`, because their prototypes come from another realm.

```js
test('tokenize splits words from punctuation and keeps all text', () => {
  const t = C.tokenize('¿Qué tal, señor?');
  assert.deepEqual(plain(t), [
    {text: '¿', isWord: false}, {text: 'Qué', isWord: true},
    {text: ' ', isWord: false}, {text: 'tal', isWord: true},
    {text: ', ', isWord: false}, {text: 'señor', isWord: true},
    {text: '?', isWord: false}]);
});
test('tokenize: accents, ü, ñ, capitals', () => {
  assert.deepEqual(C.tokenize('Pingüino ÁRBOL niño').filter(x => x.isWord).map(x => x.text),
                   ['Pingüino', 'ÁRBOL', 'niño']);
});
test('tokenize: digits are not words', () => {
  assert.deepEqual(C.tokenize('en 2024 hubo').filter(x => x.isWord).map(x => x.text), ['en', 'hubo']);
});
test('tokenize: internal apostrophe/hyphen kept, guillemets and ellipsis not', () => {
  assert.deepEqual(C.tokenize('«franco-español»… d’Artagnan').filter(x => x.isWord).map(x => x.text),
                   ['franco-español', 'd’Artagnan']);
});
test('tokenize: empty and whitespace-only', () => {
  assert.deepEqual(plain(C.tokenize('')), []);
  assert.deepEqual(plain(C.tokenize('  \n ')), [{text: '  \n ', isWord: false}]);
});
test('tokenize round-trips', () => {
  const s = '  ¡Hola!\nMe llamo  Ana... ';
  assert.equal(C.tokenize(s).map(x => x.text).join(''), s);
});
test('isSpanishCode', () => {
  for (const c of ['es', 'es-419', 'es-ES', 'ES']) assert.equal(C.isSpanishCode(c), true, c);
  for (const c of ['en', 'eu', 'est', '', undefined, null]) assert.equal(C.isSpanishCode(c), false, String(c));
});
test('trackLanguage prefers translation language', () => {
  assert.equal(C.trackLanguage({languageCode: 'en', translationLanguage: {languageCode: 'es'}}), 'es');
  assert.equal(C.trackLanguage({languageCode: 'es-419', kind: 'asr'}), 'es-419');
  assert.equal(C.trackLanguage({}), undefined);
  assert.equal(C.trackLanguage(undefined), undefined);
});
test('captionLine joins and collapses whitespace', () => {
  assert.equal(C.captionLine(['Ayer hacía\nmucho', '  frío y  ', 'no salimos.']),
               'Ayer hacía mucho frío y no salimos.');
  assert.equal(C.captionLine([]), '');
});
test('closeBehavior', () => {
  for (const wasPlaying of [true, false]) {
    assert.deepEqual(plain(C.closeBehavior('close-button', wasPlaying)), {consume: true, resume: wasPlaying});
    assert.deepEqual(plain(C.closeBehavior('escape', wasPlaying)), {consume: false, resume: wasPlaying});
    assert.deepEqual(plain(C.closeBehavior('video', wasPlaying)), {consume: true, resume: wasPlaying});
    for (const k of ['control', 'space', 'page'])
      assert.deepEqual(plain(C.closeBehavior(k, wasPlaying)), {consume: false, resume: false});
  }
});
```

- [ ] **Step 1.4: Run the tests.** Run `cd spanish-captions && node --test test/*.test.js`. Expected: FAIL (`caption-core.js` not found).

- [ ] **Step 1.5: Implement `caption-core.js`** as `var CaptionCore = (() => { …; return {tokenize, isSpanishCode, trackLanguage, captionLine, closeBehavior}; })();` with the word regex from Global Constraints. Use no DOM and no `chrome.*`.

- [ ] **Step 1.6: Run the tests again.** Expected: all PASS.

- [ ] **Step 1.7: Create `manifest.json`.**
  - `manifest_version: 3`, `name: "Spanish Caption Lookup"`, `version: "0.1"`, `description: "Click a word in Spanish YouTube captions to see it in English"`.
  - `content_scripts`, two entries:
    1. `matches: ["https://www.youtube.com/*"]`, `js: ["caption-core.js", "translate.js", "content.js"]`, `css: ["content.css"]`, `run_at: "document_idle"`.
    2. Same `matches`, `js: ["page-bridge.js"]`, `world: "MAIN"`, `run_at: "document_idle"`.
  - Also create empty placeholder files `translate.js`, `content.js`, `content.css`, `page-bridge.js` so the extension loads now. Later tasks fill them.

- [ ] **Step 1.8: Create `dev/load-unpacked.mjs`.**
  - Usage: `node dev/load-unpacked.mjs [port]` (default `9333`).
  - It connects to `http://127.0.0.1:<port>/json/version`, sends DevTools `Extensions.loadUnpacked` with `path` = the `spanish-captions/` folder, and prints the returned extension ID.
  - Header comment: Chrome 158 ignores `--load-extension`. Start Chrome first with `--user-data-dir=<throwaway dir> --remote-debugging-port=9333 --enable-unsafe-extension-debugging`. Use the WebSocket global that Node has built in.
  - Verify: start Chrome that way and run the script. Expected: it prints a 32-letter ID with no error.

- [ ] **Step 1.9: Commit.** Stage `spanish-captions/` files by path. Message: `Spanish captions: skeleton and caption tokenizer`.

### Task 2: Translation provider wrapper

**Files:**
- Modify: `spanish-captions/translate.js`
- Test: `spanish-captions/test/translate.test.js`

**Interfaces:**
- Produces (global `CaptionTranslate`):
  - `create(api: TranslatorGlobal|undefined, {onDownloadProgress?: (loaded: number) => void} = {}) → Provider`
  - `Provider.status() → Promise<'unavailable'|'downloadable'|'downloading'|'available'>`. It returns `'unavailable'` if `api` is undefined or `availability()` throws.
  - `Provider.lookup({word: string, line: string}) → {wordEn: Promise<string>, lineEn: Promise<string>}`.
    - Both promises share one lazily created translator (`api.create({sourceLanguage: 'es', targetLanguage: 'en', monitor})`). The monitor forwards `downloadprogress` events' `loaded` to `onDownloadProgress`.
    - `lineEn` resolves `''` when `line` is empty, without calling translate.
    - If `api` is undefined, both reject with an `Error` whose `name` is `'TranslatorUnavailable'`.
    - If `create()` rejects, both reject and the cached promise is cleared, so the next `lookup` calls `create()` again.
    - The translator is created on the first `lookup`, not in `create()`, because downloading needs the click's user activation.

- [ ] **Step 2.1: Write the failing tests.**
  - Use a fake API: `{availability: async () => state, create: async (opts) => { calls++; opts.monitor?.(fakeTarget); return {translate: async s => 'EN:' + s}; }}`.
  - Load with `loadScript('translate.js')` and call `CaptionTranslate.create(fake)`.
  - Tests:
    - `lookup translates word and line`: `await r.wordEn === 'EN:perro'` and `await r.lineEn === 'EN:el perro'`.
    - `empty line gives empty lineEn without translating`: the fake's translate is never called with `''`.
    - `translator is created once and reused`: two lookups, `calls === 1`.
    - `retries create after failure`: the first `create` rejects, so both promises reject. The second lookup succeeds, and `calls === 2`.
    - `missing api`: `status()` is `'unavailable'`, and lookup rejects with `name === 'TranslatorUnavailable'`.
    - `status passes availability through`: `'downloadable'` gives `'downloadable'`, and an `availability` that throws gives `'unavailable'`.
    - `create passes es→en`: `opts.sourceLanguage === 'es'` and `opts.targetLanguage === 'en'`.
    - `download progress forwarded`: the fake dispatches `downloadprogress` with `{loaded: 0.5}` on the monitor's target, and `onDownloadProgress` receives `0.5`.

- [ ] **Step 2.2: Run the tests.** Expected: FAIL (`CaptionTranslate` undefined).

- [ ] **Step 2.3: Implement `translate.js`** as `var CaptionTranslate = (() => { …; return {create}; })();`.

- [ ] **Step 2.4: Run the tests again.** Run `node --test test/*.test.js`. Expected: all PASS.

- [ ] **Step 2.5: Commit.** Message: `Spanish captions: translation provider wrapper`.

### Task 3: Caption language bridge (main world)

**Files:**
- Modify: `spanish-captions/page-bridge.js`

**Interfaces:**
- Produces a message protocol:
  - Main → isolated: `window.postMessage({source: 'sc-bridge', type: 'track', track: {languageCode, kind, translationLanguage} | null}, location.origin)`. It copies only those fields as plain data.
  - Isolated → main: `window.postMessage({source: 'sc-content', type: 'hello'}, location.origin)`. On `hello`, the bridge re-posts the current track at once. This covers either script loading first.

- [ ] **Step 3.1: Implement `page-bridge.js`.**
  - Every 500 ms, and on `yt-navigate-finish`, read `document.getElementById('movie_player')?.getOption?.('captions', 'track')` inside `try`.
  - Treat `{}`, an error, or a missing player as `null`.
  - Post only when the JSON of the copied fields changes, or on `hello`.
  - (Plan's call: polling is simpler and more reliable than YouTube's undocumented player events. 500 ms is fast enough, because the user can't click a word sooner than that after turning captions on.)

- [ ] **Step 3.2: Verify in Chrome.**
  - Load the extension (Task 1 script) and open a YouTube video that has Spanish captions.
  - In DevTools, in the page's main-world console, run `addEventListener('message', e => e.data?.source === 'sc-bridge' && console.log(e.data))`.
  - Expected: toggling CC logs a track with `languageCode` starting `es`, then `null`. Switching the track to English logs `en`.

- [ ] **Step 3.3: Commit.** Message: `Spanish captions: report caption track language from page`.

### Task 4: Clickable caption words

**Files:**
- Modify: `spanish-captions/content.js`, `spanish-captions/content.css`

**Interfaces:**
- Consumes: `CaptionCore.tokenize`, `isSpanishCode`, `trackLanguage`; the Task 3 bridge protocol.
- Produces (inside `content.js`, used by Task 5):
  - Words are `<span class="sc-word">` elements inside `.ytp-caption-segment`.
  - Each wrapped segment has `data-sc-wrapped` set to the text it was wrapped from.
  - A module-level `spanishActive: boolean`.

- [ ] **Step 4.1: Implement language tracking in `content.js`.**
  - Listen for `message` events with `e.source === window && e.data?.source === 'sc-bridge'`.
  - Set `spanishActive = CaptionCore.isSpanishCode(CaptionCore.trackLanguage(e.data.track))`.
  - Post `hello` on startup.
  - Wrap the file in an IIFE. The only globals are the ones from Tasks 1 and 2.

- [ ] **Step 4.2: Implement wrapping.**
  - Run a `MutationObserver` on `document.body` (`childList`, `subtree`, `characterData`).
  - Debounce it with `requestAnimationFrame` so that one batch runs per frame.
  - Each batch does nothing unless `spanishActive`. Otherwise, for each `.ytp-caption-segment` whose `textContent !== dataset.scWrapped`, replace its children with the tokens: a `span.sc-word` for words and text nodes for everything else. Then set `dataset.scWrapped` to that text.
  - The observer sees our own mutations, but the check above makes that harmless.
  - (Plan's call: observe `body` rather than the caption container. YouTube recreates the container on navigation and fullscreen.)

- [ ] **Step 4.3: Add hover styles in `content.css`.**
  - `.sc-word { cursor: pointer; }` and `.sc-word:hover { text-decoration: underline; }`.
  - `.sc-word.sc-active { background: rgba(255,255,0,.35); }`

- [ ] **Step 4.4: Verify in Chrome.** Reload the extension and the tab.
  - Spanish captions on: words underline on hover, gaps don't, and dragging the caption box by a gap still moves it.
  - English captions, or captions off: no `.sc-word` in the DOM. Check with `document.querySelectorAll('.sc-word').length` in the console, using the extension's context.
  - Captions generated automatically (rolling): new words become hoverable as they appear.

- [ ] **Step 4.5: Commit.** Message: `Spanish captions: make caption words clickable`.

### Task 5: Click, pause, popup, dismissal

**Files:**
- Modify: `spanish-captions/content.js`, `spanish-captions/content.css`

**Interfaces:**
- Consumes: `CaptionCore.captionLine`, `closeBehavior`; `CaptionTranslate.create`; the `.sc-word` spans from Task 4.

- [ ] **Step 5.1: Handle word clicks.**
  - Add capture-phase listeners on `document` for `pointerdown`, `mousedown`, `click` and `dblclick`. For targets inside a `.sc-word`, call `stopPropagation()` and `preventDefault()`. Only on `click`, if `spanishActive`, open a lookup.
  - Open a lookup:
    - If no popup is open, record `wasPlaying = !video.paused`, where `video = #movie_player video`. Then pause.
    - Mark the clicked span `sc-active` and clear any previous one.
    - Set `word` to the span's text, and `line` to `CaptionCore.captionLine` of the text of every `.ytp-caption-segment`.
    - Create the provider once per page with `CaptionTranslate.create(globalThis.Translator)`.
    - Render the popup at once. If `await provider.status()` is `'downloadable'` or `'downloading'`, show the Download copy. If it's `'unavailable'`, show the Unavailable copy. Otherwise show `…` while waiting.
    - Then call `lookup`.

- [ ] **Step 5.2: Build the popup and its rules.**
  - Append one `div.sc-popup` to `#movie_player`, so it shows in fullscreen. It has the word, the English word (larger), a divider, the English line, and a `button.sc-close` (×).
  - Position it absolutely: centred above the word's rect relative to the player, clamped to the player's width, with `top ≥ 4px`.
  - Every lookup takes a token from an increasing counter. Promise results whose token isn't current are dropped (Review Focus 1). A rejected promise shows the Failure copy, or the Unavailable copy if `name === 'TranslatorUnavailable'`. The word and the line fill in independently.
  - Clicking another `.sc-word` while the popup is open replaces its contents and position, and keeps the original `wasPlaying`.
  - `close(kind)` uses `CaptionCore.closeBehavior(kind, wasPlaying)`: it removes the popup and the `sc-active` mark, and calls `video.play()` if `resume`.
  - Add capture-phase document listeners while the popup is open:
    - **Pointer.** Ignore targets inside `.sc-popup` (except `.sc-close`, which is `close('close-button')`) or inside `.sc-word`.
    - A target inside `.ytp-chrome-bottom`, `.ytp-chrome-top`, `.ytp-caption-window-container`, `.ytp-settings-menu` or any `button` inside `#movie_player` is `'control'`.
    - Any other target inside `#movie_player` is `'video'`. Consume all four event types for it (`stopPropagation()` + `preventDefault()`) until the following `click`/`dblclick` has passed, then close. Close on the `pointerdown`, but keep swallowing that gesture's `mousedown`, `click` and `dblclick`.
    - Anything else is `'page'`.
    - **Keyboard.** `keydown` with `key === 'Escape'` is `'escape'`, and `key === ' '` is `'space'`. Never call `stopPropagation()`/`preventDefault()` on keys.
  - Close without resuming on `fullscreenchange`, on `resize` of the window, and on `yt-navigate-finish` (Review Focus 4). Use `closeBehavior('control', …)`, which gives resume false.
  - If YouTube removes the active span while the popup is open, leave the popup where it is (Review Focus 3). Never read the span's position again after opening.

- [ ] **Step 5.3: Style the popup in `content.css`.**
  - Dark translucent panel (`rgba(28,28,28,.92)`), white text, 8px radius, max-width 360px, `z-index` above YouTube's controls (≥ 70), and a small arrow pointing down.
  - The English word is the most prominent text, and the line is smaller and dimmer.
  - Only `.sc-` selectors.

- [ ] **Step 5.4: Manual verification in Chrome.** Use a learner video with captions written by a person.
  - **5a.** Playing → click a word: it pauses, and the popup shows the word, its English, and the line in English. ×: it resumes. Repeat with Esc and with a click on the video picture: it resumes, and the video does *not* pause again.
  - **5b.** Paused → click a word → × / Esc / click on the video: it stays paused.
  - **5c.** Playing → click a word → Space: it plays (once). Paused → click a word → Space: it plays. Click the progress bar: it seeks, YouTube's normal behaviour, and there's no extra resume.
  - **5d.** Click two words quickly: the popup ends up showing the second word's translation.
  - **5e.** With the popup open, wait for the caption to change: the popup stays and there are no console errors.
  - **5f.** With the popup open, press `f` for fullscreen: the popup closes and the video stays paused. In fullscreen, click a word: the popup is visible.
  - **5g.** Fresh Chrome profile, first click: the Download copy appears, then the translation (~5 s).
  - **5h.** Go to the next video with the popup open: it closes.

- [ ] **Step 5.5: Commit.** Message: `Spanish captions: lookup popup with pause and resume`.

### Task 6: Docs and final check

**Files:**
- Create: `spanish-captions/README.md`
- Modify: `README.md` (top level, the extensions list)

- [ ] **Step 6.1: Write `spanish-captions/README.md`.**
  - What it does, in one paragraph.
  - Requirements: desktop Chrome with the built-in Translator (checked on 158), plus a one-time download of the language pack.
  - Install via `chrome://extensions` → Developer mode → Load unpacked → `spanish-captions/`.
  - How to use it, including the rules for closing the popup.
  - Development: `npm test`, and the `dev/load-unpacked.mjs` workflow.

- [ ] **Step 6.2: Add a line to the top-level `README.md`.** `- **[spanish-captions](spanish-captions/README.md)** — Click a word in Spanish YouTube captions to see its English translation.`

- [ ] **Step 6.3: Run the full tests.** Run `cd spanish-captions && node --test test/*.test.js`. Expected: all PASS.

- [ ] **Step 6.4: Commit.** Message: `Spanish captions: README`.
