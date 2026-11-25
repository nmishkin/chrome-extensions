# Spanish Caption Lookup — Design

Date: 2026-11-24
Status: Approved 2026-11-24

## Why

The user is an A2/B1 Spanish learner who watches YouTube videos made for
Spanish learners, with Spanish captions on. They follow most of it, but
regularly hit a single word whose meaning they can only guess. They want to
click that word in the caption, see its English meaning, and get back to
watching with as little interruption as possible.

A plain, context-free meaning of the word is enough for v1. Better
(context-aware) translation is welcome later.

## Goals

- On youtube.com, when Spanish captions are showing, every word in the
  caption is clickable.
- Clicking a word pauses the video and shows a small popup with the word, its
  English translation, and an English translation of the whole caption line
  it came from (for context).
- Closing the popup resumes playback (if the video was playing before the
  click).
- Free, no API key, no account, nothing sent off the machine.

## Non-goals (v1)

- **Saving looked-up words** (a vocabulary list with sentence and video
  link). The user is interested; it is deferred, not rejected. Nothing in v1
  should make it hard to add.
- Context-aware or grammatical explanations (dictionary form, tense). This is
  the planned upgrade (see "Upgrade path").
- Sites other than youtube.com; YouTube mobile site; YouTube Shorts; embedded
  players on other sites.
- Target languages other than English; source languages other than Spanish.
- A settings or options page.

## Anti-goals (would make it a failure even if it "works")

- Breaking normal YouTube behaviour: keyboard shortcuts, clicking the video
  to play/pause, dragging the caption box, the caption settings menu.
- Making the user wait: after the one-time language-pack download, the popup
  must feel instant.
- Doing anything when captions are off or in another language.

## Key constraint and how it's resolved

**Translation source: Chrome's built-in Translator API** (on-device,
`Translator.availability()` / `Translator.create()` /
`translator.translate()`).

A spike on 2026-11-24 (Chrome 158.0.8127.88, macOS) confirmed:

- `Translator` is available inside an MV3 content script (isolated world) on
  `https://www.youtube.com/*`.
- `availability({sourceLanguage:'es', targetLanguage:'en'})` returned
  `"downloadable"` on a fresh profile. `create()` called from a click handler
  (user activation) downloaded the pack and resolved in ~5.6 s. That only
  happens once per Chrome profile.
- After that, translations took 0–20 ms each.
- Sentence quality is good: "Ayer hacía mucho frío y no salimos de casa en
  toda la madrugada." → "Yesterday it was very cold and we didn't leave the
  house all morning."
- Single-word quality is mixed: tiempo→time, perro→dog, hablaba→spoke,
  madrugada→morning (really "early hours"), se→"I know" (wrong; that's *sé*).
  This is why the popup also shows the translated caption line.

Approaches considered:

| Approach | Trade-offs | Decision |
|---|---|---|
| **A. Chrome built-in Translator** | Free, offline, private, instant. One translation per word, no context, no dictionary form. Needs a recent desktop Chrome. | **Chosen** by the user for v1. |
| B. Claude API | Context-aware meaning, dictionary form, grammar notes. Needs the user's API key; ~1 s and a fraction of a cent per lookup. | Planned upgrade. |
| C. Bundled es→en dictionary | Offline, several senses, known source. Needs lemmatisation of conjugated forms; most work; still misses words. | Rejected for now. |
| (Scraping Google Translate) | Fragile and against ToS. | Ruled out. |

## User experience

```
            ┌──────────────────────────────────┐
            │ madrugada                     ×  │
            │ morning                          │
            │ ──────────────────────────────── │
            │ Yesterday it was very cold and   │
            │ we didn't leave the house all    │
            │ morning.                         │
            └───────────────▽──────────────────┘
   Ayer hacía mucho frío y no salimos de casa en toda la madrugada.
                                                        ‾‾‾‾‾‾‾‾‾
```

- Words in Spanish captions show a subtle hover cue (pointer cursor and an
  underline or highlight) so the user knows they are clickable.
- **Click a word:**
  - Remember whether the video was playing, then pause it.
  - Show the popup anchored just above the clicked word, inside the player
    (so it also works in fullscreen and theatre mode), kept within the
    player's bounds.
  - Popup contents: the Spanish word as clicked (punctuation stripped), its
    English translation (prominent), and the English translation of the
    caption line it came from (smaller, below a divider).
  - The clicked word stays highlighted while the popup is open.
- **While the popup is open:**
  - Clicking another caption word replaces the popup (still paused).
  - Ways of closing the popup fall into two groups (decided with the user
    2026-11-24, so YouTube's play/pause never toggles twice):
    - **× button, Esc, or a click on the video picture itself:** close the
      popup and resume **only if** the video was playing before the first
      word click. A click on the video picture is consumed (stopped before
      YouTube's handlers, e.g. a capture-phase listener while the popup is
      open), so YouTube doesn't also toggle play.
    - **Space, or a click on any player control** (play button, progress
      bar, volume, settings, the caption box, etc.): close the popup and
      let the event through to YouTube untouched. The extension does *not*
      resume in this case. YouTube does whatever it normally does, so Space
      always starts playback, even if the video was paused before the word
      click.
    - The extension never intercepts Space or other keyboard shortcuts.
- **First use** (pack not yet downloaded): the popup opens immediately with
  "Downloading Spanish→English translator (one time only)…" and fills in when
  ready.
- **Translator unavailable** (`availability()` is `"unavailable"`, or
  `Translator` doesn't exist): popup says "Chrome's built-in translator isn't
  available in this browser" with no further action. The words stay
  clickable so the failure is visible rather than silent.

## Behaviour details

### Which captions count as Spanish
The extension only activates when the selected caption track's language is
Spanish: any `es` or `es-*` code (e.g. `es-419`, `es-ES`), whether written by
a person or generated automatically. Videos for learners usually have
captions written by a person, so that case comes first. Captions generated
automatically must still work, but they may have no punctuation and may be
"rolling" (words appear one at a time).

How to read the current track's language is left to the builder. Suggested
approach: a small script in the page's main world (`"world": "MAIN"` content
script) that reads the player's caption track (e.g.
`#movie_player.getOption('captions', 'track')`). It reports `languageCode`
to the isolated content script via `postMessage` / a DOM event whenever
captions are toggled, the track changes, or the video changes. If that turns
out to be unreliable, falling back to "any captions are clickable" is
acceptable as long as it's noted.

### Making words clickable
- YouTube renders captions as `.ytp-caption-segment` spans inside
  `.ytp-caption-window-container` and replaces them frequently. Watch the
  container with a `MutationObserver` and wrap each word of each new segment
  in its own span. Re-wrap whenever YouTube rewrites a segment, and never
  wrap twice.
- A "word" is a run of letters (including á é í ó ú ü ñ and their capitals)
  plus internal apostrophes/hyphens. Leading/trailing punctuation
  (¿ ¡ . , ; : " « » … ( ) etc.) stays in the caption but is not part of
  the clickable word.
- Translate the word as it appears (keeping its case).
- Word clicks must not reach YouTube's handlers. Stop propagation on
  `mousedown`/`click`/`pointerdown` for word spans, so the click doesn't
  toggle play or start a caption drag. Everywhere else in the caption box
  (gaps between words), YouTube's normal behaviour, including dragging the
  box, still works.

### The caption line used for context
The text of all caption segments visible at the moment of the click, joined
with spaces. With rolling captions this may be a partial sentence, which is
acceptable for v1.

### Translation
- A single module wraps the translator behind one function, roughly
  `translateLookup({word, line}) → Promise<{word, wordEn, lineEn}>`, so a
  different provider (Claude) can be swapped in later without touching the
  UI code.
- One `Translator` instance per page, created lazily on first click (user
  activation is required for the download) and reused.
- Translate the word and the line in parallel. Show the word translation as
  soon as it arrives and add the line translation when it's ready.
- If the user clicks another word before results return, ignore late
  results for the old word.

### YouTube is a single-page app
Navigation between videos doesn't reload the page. Re-check the caption
language on `yt-navigate-finish` and close any open popup when the video
changes.

## Components

New top-level folder **`spanish-captions/`** (sibling of `tab-groups/`),
following the same conventions: plain JS, no build step, MV3, Node built-in
test runner.

- `manifest.json`: MV3. Content scripts on `https://www.youtube.com/*` only:
  one isolated-world script (main logic and popup UI) and one main-world
  script (caption track language). No `permissions` are needed. No
  background service worker unless the builder finds one necessary.
- `content.js` (isolated world): caption observer, word wrapping, click
  handling, pause/resume, popup.
- `page-bridge.js` (main world): reports caption track language.
- `translate.js`: translation provider wrapper (above).
- `caption-core.js`: pure functions with no DOM or `chrome.*`, e.g. splitting
  a caption string into word/non-word tokens and checking if a language code
  is Spanish. Shared by `content.js` and the tests.
- `popup.css` (or styles injected by `content.js`): popup and hover styles,
  scoped with a unique class prefix so they don't clash with YouTube's.
- `test/`: `node --test` unit tests for `caption-core.js`.
- `package.json`: `{"private": true, "type": "module", "scripts": {"test":
  "node --test test/*.test.js"}}` (as in tab-groups). Content scripts
  can't be ES modules, so the builder chooses how `caption-core.js` is shared
  (e.g. a plain script that attaches to a global and also exports for Node).
- `README.md` plus a line in the top-level README.

## Testing

- **Unit:** tokenizer (accents, ñ, ¿¡ punctuation, apostrophes, numbers,
  empty strings, multiple spaces) and Spanish language-code detection.
- **Manual, in Chrome:** a learner video with captions written by a person,
  and one with captions generated automatically. Check that hover and click
  work, pause and resume (including when the video was already paused),
  replacing the popup, Esc/×/outside-click/space, fullscreen and theatre
  mode, captions off (nothing happens), English captions (nothing happens),
  moving to the next video, and first-use download messaging (use a fresh
  profile).
- **Loading the extension for testing:** Chrome 158 ignores
  `--load-extension` on the command line (the spike confirmed it). Use
  `chrome://extensions` → Load unpacked, or launch with
  `--remote-debugging-port=<port> --enable-unsafe-extension-debugging` and
  call the DevTools `Extensions.loadUnpacked` command (that's how the spike
  ran). Note: tab-groups' `.vscode/launch.json` relies on `--load-extension`
  and is probably broken for the same reason.

## Upgrade path (not v1)

- **Claude as a provider:** same `translateLookup` interface, returning a
  richer result (dictionary form, part of speech, meaning in context). It
  needs an options page for the API key and the extension's own host
  permission for `api.anthropic.com`.
- **Word list:** store `{word, wordEn, line, lineEn, videoId, time,
  lookedUpAt}` in `chrome.storage.local`, plus a page to review it. The
  lookup result already includes everything except `videoId`/time.

## Left to the builder

- Exact visual styling of the popup and hover cue (should feel at home on
  YouTube's dark player).
- How `caption-core.js` is shared between content script and tests.
- The precise mechanism for reading the caption track language (with the
  stated fallback).
- Extension name and icon.
