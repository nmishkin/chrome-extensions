// Runs in the page's main world, where YouTube's player API is reachable.
// Reports the caption track that's showing to the isolated content script
// (content.js), which can't call the player itself.
//
// Message out:  {source: 'sc-bridge', type: 'track', track: {...} | null}
// Message in:   {source: 'sc-content', type: 'hello'}  → re-post right away
//
// Polls rather than relying on YouTube's undocumented player events.
(() => {
  const POLL_MS = 500;
  let lastJson;

  function currentTrack() {
    try {
      const t = document.getElementById('movie_player')?.getOption?.('captions', 'track');
      if (!t || !t.languageCode) return null; // {} when captions are off
      return {
        languageCode: t.languageCode,
        kind: t.kind,
        translationLanguage: t.translationLanguage
          ? { languageCode: t.translationLanguage.languageCode }
          : undefined,
      };
    } catch {
      return null;
    }
  }

  function report(force) {
    const track = currentTrack();
    const json = JSON.stringify(track);
    if (!force && json === lastJson) return;
    lastJson = json;
    window.postMessage({ source: 'sc-bridge', type: 'track', track }, location.origin);
  }

  window.addEventListener('message', e => {
    if (e.source === window && e.data?.source === 'sc-content' && e.data.type === 'hello') report(true);
  });
  document.addEventListener('yt-navigate-finish', () => report(false));
  setInterval(() => report(false), POLL_MS);
  report(true);
})();
