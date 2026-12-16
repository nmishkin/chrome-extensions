// Pure caption logic shared by content.js and the Node tests. No DOM or
// chrome.* here. Classic script (content scripts can't be ES modules): it
// defines one global, CaptionCore.

var CaptionCore = (() => {
  // A word is a run of letters, with internal apostrophes or hyphens allowed
  // (franco-español, d’Artagnan). Digits and punctuation are not words.
  const WORD = /\p{L}+(?:['’-]\p{L}+)*/gu;

  // Splits caption text into word and non-word pieces. Joining every piece's
  // text gives back the input exactly.
  function tokenize(text) {
    const tokens = [];
    let last = 0;
    for (const m of text.matchAll(WORD)) {
      if (m.index > last) tokens.push({text: text.slice(last, m.index), isWord: false});
      tokens.push({text: m[0], isWord: true});
      last = m.index + m[0].length;
    }
    if (last < text.length) tokens.push({text: text.slice(last), isWord: false});
    return tokens;
  }

  function isSpanishCode(code) {
    return typeof code === 'string' && /^es(-|$)/i.test(code);
  }

  // The language of the captions actually on screen. When YouTube is
  // auto-translating a track, that's the translation's language.
  function trackLanguage(track) {
    return track?.translationLanguage?.languageCode ?? track?.languageCode;
  }

  // All visible caption text as one single-spaced line.
  function captionLine(segmentTexts) {
    return segmentTexts.join(' ').replace(/\s+/g, ' ').trim();
  }

  // How closing the popup treats the triggering event and playback.
  //  - consume: stop the event before YouTube sees it.
  //  - resume: play the video again (only if it was playing before the
  //    first word click).
  // Space, player controls and the rest of the page pass through untouched
  // and never resume, so YouTube's own play/pause never toggles twice.
  // Escape resumes but is never consumed: keyboard events are left alone.
  function closeBehavior(kind, wasPlaying) {
    switch (kind) {
      case 'close-button':
      case 'video':
        return {consume: true, resume: wasPlaying};
      case 'escape':
        return {consume: false, resume: wasPlaying};
      default: // 'control', 'space', 'page'
        return {consume: false, resume: false};
    }
  }

  // What one pointer event (pointerdown, mousedown, click, dblclick) does.
  //   e: {type, button}
  //   s: {onWord, inPopup, onCloseButton, popupOpen, kind, swallowing}
  //      kind is where the event landed outside the popup: 'video',
  //      'control' or 'page'. swallowing means the rest of an earlier
  //      gesture must not reach YouTube.
  // Returns {stop, open, close, swallowing}: whether to stop the event,
  // whether to open a lookup on the word, which kind of close to do (or
  // null), and the new swallowing state.
  //
  // Lookups open on the primary-button press, not the click: YouTube can
  // replace the word's span between press and release, and the click would
  // then land on an ancestor. The rest of the gesture is swallowed.
  // Only the primary button starts swallowing (a right-click has no click
  // to end it), and any new press ends leftover swallowing.
  function routePointer(e, s) {
    const primaryPress = e.type === 'pointerdown' && e.button === 0;
    let swallowing = s.swallowing;
    if (swallowing && e.type === 'pointerdown') swallowing = false;
    if (swallowing) {
      return {stop: true, open: false, close: null, swallowing: e.type !== 'click'};
    }
    if (s.onWord) {
      return {stop: true, open: primaryPress, close: null, swallowing: primaryPress};
    }
    if (s.popupOpen && s.inPopup) {
      const close = e.type === 'click' && s.onCloseButton ? 'close-button' : null;
      return {stop: true, open: false, close, swallowing: false};
    }
    if (s.popupOpen && primaryPress) {
      const {consume} = closeBehavior(s.kind, false);
      return {stop: consume, open: false, close: s.kind, swallowing: consume};
    }
    return {stop: false, open: false, close: null, swallowing: false};
  }

  // Vertical placement of the popup, in pixels from the player's top edge.
  // Above the whole caption box (so it never covers the other caption
  // line) unless that would leave the top of the player; then below it.
  function popupVertical({captionTop, captionBottom, playerHeight, popupHeight}) {
    const GAP = 10, MARGIN = 4;
    if (captionTop - GAP - popupHeight >= MARGIN) {
      return {side: 'above', bottom: playerHeight - captionTop + GAP};
    }
    return {side: 'below', top: captionBottom + GAP};
  }

  // Which message a failed lookup shows: 'unavailable' when this browser
  // can't translate Spanish→English at all (retrying won't help), otherwise
  // 'failure' (e.g. offline during the one-time download; worth retrying).
  // status is the translator's availability() at the time.
  function failureCopy(err, status) {
    return err?.name === 'TranslatorUnavailable' || status === 'unavailable' ? 'unavailable' : 'failure';
  }

  // Whether a key event's target is somewhere the user is typing (YouTube's
  // search box, a comment), where Space and Esc mustn't close the popup.
  const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);
  function isTypingTarget(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && !NON_TEXT_INPUTS.has(String(el.type).toLowerCase());
  }

  return {tokenize, isSpanishCode, trackLanguage, captionLine, closeBehavior, routePointer, popupVertical,
          failureCopy, isTypingTarget};
})();
