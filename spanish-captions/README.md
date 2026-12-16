# Spanish Caption Lookup

Click any word in a YouTube video's Spanish captions to see its English
translation. The video pauses and a small popup shows the word, its
English meaning, and the whole caption line in English for context. Close
the popup and the video carries on.

Translation runs on your own computer using Chrome's built-in translator:
it's free, needs no account or API key, and nothing is sent anywhere.

## Requirements

- Desktop Chrome with the built-in Translator API (checked on Chrome 158).
- The first lookup downloads Chrome's Spanish→English language pack. This
  takes a few seconds and only happens once per Chrome profile. The popup
  says so while it's downloading.

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this `spanish-captions/` folder.

## Use

1. Play a YouTube video and turn on Spanish captions (CC). Captions
   written by a person and automatic ones both work, as do captions that
   YouTube is auto-translating into Spanish.
2. Hover over a caption word to see it underlined, then click it.
3. To close the popup:
   - **×**, **Esc**, or a click on the video picture closes it and resumes
     the video if it was playing when you clicked the word.
   - **Space**, or any player control (play button, progress bar, …),
     closes it and does what it normally does. Space always starts the
     video playing.
   - Clicking somewhere else on the page closes it and leaves the video
     paused.
   - Going fullscreen, switching to theatre mode, resizing the window, or
     moving to another video also closes it, leaving the video paused.
   - In fullscreen, Chrome uses Esc to leave fullscreen, so Esc there closes
     the popup and leaves the video paused.
   - Space and Esc typed into a text box (YouTube's search, a comment)
     don't close the popup.
4. Click another word while the popup is open to look that one up instead.

Nothing happens when captions are off or in another language.

Single-word translations have no context, so some will be off (for example,
"quedado" in "he quedado con una amiga" comes back as "left"). The
translated caption line underneath helps with that.

## Development

Run the tests (Node 22 or later, no dependencies):

```bash
npm test
```

Chrome 158 ignores `--load-extension` on the command line. To load the
extension into a throwaway Chrome profile from a script, start Chrome with
DevTools extension loading enabled:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir=/tmp/sc-profile --remote-debugging-port=9333 --enable-unsafe-extension-debugging
```

then load (or reload, after changing files) the extension:

```bash
node dev/load-unpacked.mjs
```

Build the zip for the Chrome Web Store (written to `dist/`):

```bash
npm run package
```

The store listing text, the promo tile and the submission steps are in
[store/LISTING.md](store/LISTING.md).

Files:

- `caption-core.js`: pure logic (splitting captions into words, language
  checks, rules for closing the popup). Unit-tested.
- `translate.js`: the translation provider (Chrome's Translator API). Swap
  this file to use a different provider. Unit-tested.
- `page-bridge.js`: runs in the page to read which caption track is on.
- `content.js` / `content.css`: clickable words, the popup, and pausing and
  resuming the video.
