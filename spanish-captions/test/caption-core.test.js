import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScript, plain } from './load-script.js';

const { CaptionCore: C } = loadScript('caption-core.js');
const words = s => C.tokenize(s).filter(x => x.isWord).map(x => x.text);

test('tokenize splits words from punctuation and keeps all text', () => {
  assert.deepEqual(plain(C.tokenize('¿Qué tal, señor?')), [
    {text: '¿', isWord: false}, {text: 'Qué', isWord: true},
    {text: ' ', isWord: false}, {text: 'tal', isWord: true},
    {text: ', ', isWord: false}, {text: 'señor', isWord: true},
    {text: '?', isWord: false}]);
});

test('tokenize: accents, ü, ñ, capitals', () => {
  assert.deepEqual(plain(words('Pingüino ÁRBOL niño')), ['Pingüino', 'ÁRBOL', 'niño']);
});

test('tokenize: digits are not words', () => {
  assert.deepEqual(plain(words('en 2024 hubo')), ['en', 'hubo']);
});

test('tokenize: internal apostrophe/hyphen kept, guillemets and ellipsis not', () => {
  assert.deepEqual(plain(words('«franco-español»… d’Artagnan')), ['franco-español', 'd’Artagnan']);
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
  assert.equal(C.trackLanguage(null), undefined);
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
      assert.deepEqual(plain(C.closeBehavior(k, wasPlaying)), {consume: false, resume: false}, k);
  }
});

// ---- routePointer: what one pointer event does (Important 1 and 3) ----

const idle = { onWord: false, inPopup: false, onCloseButton: false, popupOpen: false, kind: 'video', swallowing: false };
const route = (type, button, s) => plain(C.routePointer({ type, button }, { ...idle, ...s }));

test('routePointer: a primary press on a word opens the lookup at once and swallows the gesture', () => {
  assert.deepEqual(route('pointerdown', 0, { onWord: true }), { stop: true, open: true, close: null, swallowing: true });
});

test('routePointer: the rest of a word gesture is stopped even if the span was replaced', () => {
  // YouTube re-rendered the caption mid-press: the click lands on an ancestor.
  assert.deepEqual(route('click', 0, { swallowing: true, popupOpen: true, kind: 'control' }),
                   { stop: true, open: false, close: null, swallowing: false });
});

test('routePointer: right-click on the video with the popup open does not start swallowing', () => {
  const r = route('pointerdown', 2, { popupOpen: true, kind: 'video' });
  assert.equal(r.swallowing, false);
  assert.equal(r.close, null);
  assert.equal(r.stop, false);
});

test('routePointer: a new press ends any leftover swallowing', () => {
  // e.g. a gesture whose click never came. The new press is handled normally.
  assert.deepEqual(route('pointerdown', 0, { swallowing: true, popupOpen: false }),
                   { stop: false, open: false, close: null, swallowing: false });
});

test('routePointer: primary press on the video closes, consumed and swallowed', () => {
  assert.deepEqual(route('pointerdown', 0, { popupOpen: true, kind: 'video' }),
                   { stop: true, open: false, close: 'video', swallowing: true });
});

test('routePointer: primary press on a control or the page closes and passes through', () => {
  for (const kind of ['control', 'page'])
    assert.deepEqual(route('pointerdown', 0, { popupOpen: true, kind }),
                     { stop: false, open: false, close: kind, swallowing: false }, kind);
});

test('routePointer: events inside the popup are stopped; the close button closes on click', () => {
  assert.deepEqual(route('pointerdown', 0, { popupOpen: true, inPopup: true }), { stop: true, open: false, close: null, swallowing: false });
  assert.deepEqual(route('click', 0, { popupOpen: true, inPopup: true, onCloseButton: true }),
                   { stop: true, open: false, close: 'close-button', swallowing: false });
});

test('routePointer: nothing happens with no popup and no word', () => {
  assert.deepEqual(route('pointerdown', 0, {}), { stop: false, open: false, close: null, swallowing: false });
  assert.deepEqual(route('click', 0, {}), { stop: false, open: false, close: null, swallowing: false });
});

// ---- popupVertical: where the popup goes (Important 2 and 4) ----
// All values are pixels from the player's top edge.

test('popupVertical: above the whole caption box when there is room', () => {
  assert.deepEqual(plain(C.popupVertical({ captionTop: 400, captionBottom: 460, playerHeight: 500, popupHeight: 120 })),
                   { side: 'above', bottom: 110 }); // 500 - 400 + 10
});

test('popupVertical: below the caption box when it would leave the top of the player', () => {
  assert.deepEqual(plain(C.popupVertical({ captionTop: 40, captionBottom: 100, playerHeight: 500, popupHeight: 120 })),
                   { side: 'below', top: 110 }); // 100 + 10
});

test('popupVertical: exactly enough room stays above', () => {
  // 134 - 10 - 120 = 4 = the margin
  assert.equal(C.popupVertical({ captionTop: 134, captionBottom: 180, playerHeight: 500, popupHeight: 120 }).side, 'above');
  assert.equal(C.popupVertical({ captionTop: 133, captionBottom: 180, playerHeight: 500, popupHeight: 120 }).side, 'below');
});

// ---- failureCopy: which message a failed lookup shows ----

test('failureCopy: unavailable when the error says so or the translator is unavailable', () => {
  const unavailable = Object.assign(new Error('x'), { name: 'TranslatorUnavailable' });
  assert.equal(C.failureCopy(unavailable, 'available'), 'unavailable');
  // Translator exists, but this browser can't do es→en: create() rejects with
  // some other error, and status says unavailable.
  assert.equal(C.failureCopy(Object.assign(new Error('x'), { name: 'NotSupportedError' }), 'unavailable'), 'unavailable');
});

test('failureCopy: failure (worth retrying) otherwise', () => {
  for (const status of ['available', 'downloadable', 'downloading'])
    assert.equal(C.failureCopy(new Error('offline'), status), 'failure', status);
  assert.equal(C.failureCopy(undefined, 'available'), 'failure');
});

// ---- isTypingTarget: keys typed into text fields don't close the popup ----

test('isTypingTarget: text fields and editable areas', () => {
  assert.equal(C.isTypingTarget({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(C.isTypingTarget({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(C.isTypingTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(C.isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
});

test('isTypingTarget: everything else', () => {
  assert.equal(C.isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(C.isTypingTarget({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(C.isTypingTarget({ tagName: 'BUTTON' }), false);
  assert.equal(C.isTypingTarget({ tagName: 'DIV', isContentEditable: false }), false);
  assert.equal(C.isTypingTarget(null), false);
});
