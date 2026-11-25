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
