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

  return {tokenize, isSpanishCode, trackLanguage, captionLine, closeBehavior};
})();
