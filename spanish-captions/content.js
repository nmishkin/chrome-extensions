// Isolated-world content script on youtube.com. Makes each word in Spanish
// captions clickable. Uses CaptionCore (caption-core.js) and
// CaptionTranslate (translate.js), which load before this file.
(() => {
  const C = CaptionCore;

  // ---- Caption language (reported by page-bridge.js in the main world) ----

  let spanishActive = false;

  window.addEventListener('message', e => {
    if (e.source !== window || e.data?.source !== 'sc-bridge' || e.data.type !== 'track') return;
    const wasActive = spanishActive;
    spanishActive = C.isSpanishCode(C.trackLanguage(e.data.track));
    if (spanishActive && !wasActive) scheduleWrap();
  });
  // The bridge may have posted before this script was listening.
  window.postMessage({ source: 'sc-content', type: 'hello' }, location.origin);

  // ---- Wrapping caption words in spans ----

  // Nodes this script inserted. A segment whose children are all ours and
  // whose text hasn't changed is already wrapped. (Comparing text alone isn't
  // enough: YouTube can rewrite a segment with the same text.)
  const ourNodes = new WeakSet();

  function isWrapped(seg) {
    if (seg.dataset.scWrapped !== seg.textContent) return false;
    for (const n of seg.childNodes) if (!ourNodes.has(n)) return false;
    return true;
  }

  function wrapSegment(seg) {
    const text = seg.textContent;
    const nodes = C.tokenize(text).map(tok => {
      let n;
      if (tok.isWord) {
        n = document.createElement('span');
        n.className = 'sc-word';
        n.textContent = tok.text;
      } else {
        n = document.createTextNode(tok.text);
      }
      ourNodes.add(n);
      return n;
    });
    seg.replaceChildren(...nodes);
    seg.dataset.scWrapped = text;
  }

  function wrapAll() {
    if (!spanishActive) return;
    for (const seg of document.querySelectorAll('.ytp-caption-segment')) {
      if (!isWrapped(seg)) wrapSegment(seg);
    }
  }

  // One wrap pass per frame, however many mutations arrive. Our own
  // mutations trigger a pass too, which finds everything already wrapped.
  let wrapPending = false;
  function scheduleWrap() {
    if (wrapPending) return;
    wrapPending = true;
    requestAnimationFrame(() => {
      wrapPending = false;
      wrapAll();
    });
  }

  // Observe the whole body: YouTube recreates the caption container on
  // navigation and fullscreen.
  new MutationObserver(() => { if (spanishActive) scheduleWrap(); })
    .observe(document.body, { childList: true, subtree: true, characterData: true });

  // ---- Lookup popup ----

  const COPY = {
    download: 'Downloading Spanish→English translator (one time only)…',
    unavailable: "Chrome's built-in translator isn't available in this browser",
    failure: 'Translation failed. Click the word to try again.',
  };

  let provider = null;     // created on first click
  let popup = null;        // {root, wordEs, wordEn, lineEn, status, anchorX}
  let activeSpan = null;
  let wasPlaying = false;  // playback state before the first word click
  let lookupToken = 0;     // results for older lookups are dropped
  let swallowGesture = false; // rest of a click on the video that closed the popup

  const player = () => document.getElementById('movie_player');
  const video = () => document.querySelector('#movie_player video');

  function el(tag, className, text) {
    const n = document.createElement(tag);
    n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function buildPopup() {
    const root = el('div', 'sc-popup');
    const close = el('button', 'sc-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    const p = {
      root,
      wordEs: el('div', 'sc-word-es'),
      wordEn: el('div', 'sc-word-en'),
      status: el('div', 'sc-status'),
      lineEn: el('div', 'sc-line-en'),
      anchorX: 0,
    };
    root.append(close, p.wordEs, p.wordEn, p.status, el('div', 'sc-divider'), p.lineEn);
    const pl = player();
    pl.append(root);
    p.playerSize = null; // set by the first ResizeObserver report
    playerResize.observe(pl);
    return p;
  }

  // Centre the popup above the word, inside the player (so it also shows in
  // fullscreen). It's anchored by its bottom edge, so it grows upward as the
  // translations fill in; horizontal placement is redone after each update.
  function place() {
    const pr = player().getBoundingClientRect();
    const width = popup.root.offsetWidth;
    const left = Math.max(4, Math.min(popup.anchorX - width / 2, pr.width - width - 4));
    popup.root.style.left = `${left}px`;
    popup.root.style.setProperty('--sc-arrow-x', `${popup.anchorX - left}px`);
  }

  function anchorTo(span) {
    const pr = player().getBoundingClientRect();
    const wr = span.getBoundingClientRect();
    popup.anchorX = wr.left - pr.left + wr.width / 2;
    popup.root.style.bottom = `${pr.bottom - wr.top + 10}px`;
  }

  function setText(node, text) {
    node.textContent = text;
    place();
  }

  function openLookup(span) {
    const v = video();
    if (!popup) {
      wasPlaying = !!v && !v.paused;
      v?.pause();
      popup = buildPopup();
    }
    activeSpan?.classList.remove('sc-active');
    activeSpan = span;
    span.classList.add('sc-active');

    const word = span.textContent;
    const line = C.captionLine([...document.querySelectorAll('.ytp-caption-segment')].map(s => s.textContent));
    const token = ++lookupToken;
    const current = () => token === lookupToken && popup;

    popup.wordEs.textContent = word;
    popup.wordEn.textContent = '…';
    popup.wordEn.classList.remove('sc-message');
    popup.status.textContent = '';
    popup.lineEn.textContent = '';
    anchorTo(span);
    place();

    // Look up first, inside the click: the one-time download needs it.
    provider ??= CaptionTranslate.create(globalThis.Translator);
    const result = provider.lookup({ word, line });

    result.wordEn.then(
      text => { if (current()) { popup.status.textContent = ''; setText(popup.wordEn, text); } },
      err => {
        if (!current()) return;
        popup.status.textContent = '';
        popup.wordEn.classList.add('sc-message');
        setText(popup.wordEn, err?.name === 'TranslatorUnavailable' ? COPY.unavailable : COPY.failure);
      });
    result.lineEn.then(text => { if (current()) setText(popup.lineEn, text); }, () => {});

    provider.status().then(s => {
      if (!current() || popup.wordEn.textContent !== '…') return;
      if (s === 'downloadable' || s === 'downloading') setText(popup.status, COPY.download);
      else if (s === 'unavailable') {
        popup.wordEn.classList.add('sc-message');
        setText(popup.wordEn, COPY.unavailable);
      }
    });
  }

  function close(kind) {
    if (!popup) return;
    const { resume } = C.closeBehavior(kind, wasPlaying);
    popup.root.remove();
    popup = null;
    playerResize.disconnect();
    activeSpan?.classList.remove('sc-active');
    activeSpan = null;
    lookupToken++;
    if (resume) video()?.play();
  }

  // Which group a click outside the popup falls in (see closeBehavior).
  function clickKind(target) {
    const p = player();
    if (!p || !p.contains(target)) return 'page';
    if (target.closest('.ytp-chrome-bottom, .ytp-chrome-top, .caption-window, .ytp-settings-menu, button')) {
      return 'control';
    }
    return 'video';
  }

  function stop(e) {
    e.stopPropagation();
    e.preventDefault();
  }

  // Capture phase on document: runs before YouTube's own handlers.
  function onPointer(e) {
    const target = e.target instanceof Element ? e.target : e.target?.parentElement;
    if (!target) return;

    // The rest of a click on the video that already closed the popup.
    if (swallowGesture) {
      stop(e);
      if (e.type === 'click') swallowGesture = false;
      return;
    }

    const word = target.closest('.sc-word');
    if (word) {
      stop(e); // never let YouTube toggle play or start a caption drag
      if (e.type === 'click' && spanishActive) openLookup(word);
      return;
    }

    if (!popup) return;

    if (popup.root.contains(target)) {
      stop(e); // the popup is inside the player: keep clicks on it from YouTube
      if (e.type === 'click' && target.closest('.sc-close')) close('close-button');
      return;
    }

    if (e.type !== 'pointerdown') return;
    const kind = clickKind(target);
    if (kind === 'video') {
      stop(e);
      swallowGesture = true; // its mousedown/click must not reach YouTube either
    }
    close(kind);
  }
  for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick']) {
    document.addEventListener(type, onPointer, true);
  }

  // Keys close the popup but are never stopped: YouTube's shortcuts still run.
  document.addEventListener('keydown', e => {
    if (!popup) return;
    if (e.key === 'Escape') close('escape');
    else if (e.key === ' ') close('space');
  }, true);

  // When the player changes size (fullscreen, theatre mode, window resize)
  // or the video changes, the popup's position is stale: close it without
  // resuming.
  const playerResize = new ResizeObserver(entries => {
    if (!popup) return;
    const { width, height } = entries[entries.length - 1].contentRect;
    // The first report (on observe) is the size the popup was placed at.
    if (!popup.playerSize) popup.playerSize = { width, height };
    else if (width !== popup.playerSize.width || height !== popup.playerSize.height) close('control');
  });
  document.addEventListener('fullscreenchange', () => close('control'));
  document.addEventListener('yt-navigate-finish', () => close('control'));
})();
