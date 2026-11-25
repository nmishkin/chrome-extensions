// Translation provider: Chrome's built-in Translator API (Spanish→English).
// Classic script; defines one global, CaptionTranslate.
//
// This is the one place translation happens. A different provider (e.g.
// Claude) can replace it by offering the same create() → {status, lookup}.

var CaptionTranslate = (() => {
  function unavailableError() {
    const e = new Error("Chrome's built-in translator isn't available");
    e.name = 'TranslatorUnavailable';
    return e;
  }

  // api: the Translator global (or undefined where Chrome lacks it).
  function create(api, { onDownloadProgress } = {}) {
    let translatorPromise = null;

    // Created on the first lookup, not here: the one-time language-pack
    // download needs the user activation from the word click.
    function translator() {
      if (!api) return Promise.reject(unavailableError());
      if (!translatorPromise) {
        translatorPromise = api.create({
          sourceLanguage: 'es',
          targetLanguage: 'en',
          monitor(m) {
            m.addEventListener('downloadprogress', e => onDownloadProgress?.(e.loaded));
          },
        });
        // Don't keep a failed create (e.g. offline during download): the
        // next lookup tries again.
        translatorPromise.catch(() => { translatorPromise = null; });
      }
      return translatorPromise;
    }

    async function status() {
      if (!api) return 'unavailable';
      try {
        return await api.availability({ sourceLanguage: 'es', targetLanguage: 'en' });
      } catch {
        return 'unavailable';
      }
    }

    // Translates the word and its caption line in parallel. The two results
    // are separate promises so the word can be shown before the line.
    function lookup({ word, line }) {
      const t = translator();
      return {
        wordEn: t.then(tr => tr.translate(word)),
        lineEn: line ? t.then(tr => tr.translate(line)) : t.then(() => ''),
      };
    }

    return { status, lookup };
  }

  return { create };
})();
