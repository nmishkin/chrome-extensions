# Chrome Web Store listing: Spanish Caption Lookup

Everything to paste into the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole),
field by field.

## Before you submit

1. Register as a Chrome Web Store developer: a one-time $5 fee, paid in the
   dashboard. Google requires 2-Step Verification on the account, and asks
   you to verify a contact email.
2. Check the privacy policy is live at
   https://uuidhome.com/spanish-captions/privacy.html (the `website` repo's
   `spanish-captions/` pages). Reviewers open it.
3. Build the zip: `npm run package` in `spanish-captions/` →
   `dist/spanish-captions-<version>.zip`.

## Package

Upload `dist/spanish-captions-1.0.0.zip`. For later versions, bump
`version` in `manifest.json`, rebuild, and upload the new zip; Chrome
updates installed copies automatically once the new version is approved.

## Store listing tab

- **Description** (the summary line comes from the manifest:
  "Click a word in Spanish YouTube captions to see it in English"):

  > For Spanish learners who watch YouTube with Spanish captions on.
  >
  > Click any word in the captions to see it in English. The video pauses, and a small popup shows the word, its English translation, and the whole caption line in English for context. Close the popup (×, Esc, or a click on the video) and the video carries on. Click another word to look that one up instead.
  >
  > • Works with captions written by a person and with YouTube's automatic captions.
  > • Translation happens on your computer, using the translator built into Chrome. No account or API key, and nothing you look up is sent anywhere.
  > • Only runs on YouTube, and only when the captions are in Spanish.
  >
  > Requires Chrome 138 or later on a computer. The first lookup downloads Chrome's Spanish→English translator, which takes a few seconds and only happens once.
  >
  > Single words are translated without their sentence, so a word's translation is occasionally off. The translated caption line underneath helps with that.
  >
  > Not affiliated with YouTube or Google.

- **Category:** Education
- **Language:** English
- **Store icon:** taken from the zip (`icons/icon-128.png`).
- **Screenshots:** `store/screenshot-1280x800.png`
- **Small promo tile:** `store/promo-tile-440x280.png`
- **Official URL / homepage:** `https://uuidhome.com/spanish-captions/`
- **Support URL:** `https://github.com/nmishkin/chrome-extensions/issues`

## Privacy practices tab

- **Single purpose:**

  > Lets Spanish learners click a word in a YouTube video's Spanish captions to see its English translation, pausing the video while they read.

- **Permission justifications.** The extension requests no permissions; its
  only access is the content scripts' match on `https://www.youtube.com/*`
  (shown as host access).

  > Host access to www.youtube.com: the extension's content scripts read the captions on YouTube's video player to make each word clickable, check that the caption track is Spanish, translate the clicked word and caption line with Chrome's on-device Translator API, show the result in a popup, and pause and resume the video. It runs on no other site.

- **Remote code:** No, I am not using remote code.
- **Data usage:** check none of the data types. The extension collects no
  user data.
- **Certifications:** check all three (no selling data, no unrelated use,
  no creditworthiness use). They're true because no data is collected.
- **Privacy policy URL:** `https://uuidhome.com/spanish-captions/privacy.html`

## Distribution tab

- **Visibility:** Unlisted (only people with the link can find and install it).
- **Regions:** All regions.

## After approval

In the `website` repo's `spanish-captions/index.html`, replace the
"Coming soon to the Chrome Web Store" line with the "Add to Chrome" link
in the comment above it, using the listing's URL, and publish.

## Assets

- `store/promo-tile-440x280.png`: small promo tile.
- `store/screenshot-1280x800.png`: store screenshot. The frame is from
  Español con Ali's "Going to a Mexican Supermarket"
  (https://www.youtube.com/watch?v=mMsOE0pJCpU) at 6:02, chosen because it
  shows no faces, brands or subtitles burned into the video. To make a new
  one, take a screenshot of just the YouTube player with a word's popup
  open, then:

  ```bash
  dev/store-screenshot.sh player-frame.png store/screenshot-1280x800.png
  ```
