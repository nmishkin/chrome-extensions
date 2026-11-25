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
})();
