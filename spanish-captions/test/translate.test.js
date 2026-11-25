import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScript } from './load-script.js';

const { CaptionTranslate } = loadScript('translate.js');

// Stand-in for Chrome's Translator global. `createResults` lists what each
// create() call does in turn: 'ok' or an Error to reject with.
function fakeApi({ state = 'available', createResults = ['ok'], progress } = {}) {
  const api = {
    calls: 0,
    createOpts: [],
    translated: [],
    availability: async () => {
      if (state instanceof Error) throw state;
      return state;
    },
    create: async opts => {
      const result = createResults[Math.min(api.calls, createResults.length - 1)];
      api.calls++;
      api.createOpts.push(opts);
      if (progress !== undefined && opts.monitor) {
        const listeners = [];
        opts.monitor({ addEventListener: (type, fn) => type === 'downloadprogress' && listeners.push(fn) });
        for (const fn of listeners) fn({ loaded: progress });
      }
      if (result instanceof Error) throw result;
      return { translate: async s => { api.translated.push(s); return 'EN:' + s; } };
    },
  };
  return api;
}

test('lookup translates word and line', async () => {
  const p = CaptionTranslate.create(fakeApi());
  const r = p.lookup({ word: 'perro', line: 'el perro' });
  assert.equal(await r.wordEn, 'EN:perro');
  assert.equal(await r.lineEn, 'EN:el perro');
});

test('empty line gives empty lineEn without translating', async () => {
  const api = fakeApi();
  const r = CaptionTranslate.create(api).lookup({ word: 'perro', line: '' });
  assert.equal(await r.lineEn, '');
  await r.wordEn;
  assert.deepEqual(api.translated, ['perro']);
});

test('translator is created once and reused', async () => {
  const api = fakeApi();
  const p = CaptionTranslate.create(api);
  const a = p.lookup({ word: 'uno', line: 'uno' });
  const b = p.lookup({ word: 'dos', line: 'dos' });
  await Promise.all([a.wordEn, a.lineEn, b.wordEn, b.lineEn]);
  assert.equal(api.calls, 1);
});

test('retries create after failure', async () => {
  const api = fakeApi({ createResults: [new Error('offline'), 'ok'] });
  const p = CaptionTranslate.create(api);
  const first = p.lookup({ word: 'perro', line: 'el perro' });
  await assert.rejects(first.wordEn, /offline/);
  await assert.rejects(first.lineEn, /offline/);
  const second = p.lookup({ word: 'perro', line: 'el perro' });
  assert.equal(await second.wordEn, 'EN:perro');
  assert.equal(api.calls, 2);
});

test('missing api', async () => {
  const p = CaptionTranslate.create(undefined);
  assert.equal(await p.status(), 'unavailable');
  const r = p.lookup({ word: 'perro', line: 'el perro' });
  await assert.rejects(r.wordEn, e => e.name === 'TranslatorUnavailable');
  await assert.rejects(r.lineEn, e => e.name === 'TranslatorUnavailable');
});

test('status passes availability through', async () => {
  assert.equal(await CaptionTranslate.create(fakeApi({ state: 'downloadable' })).status(), 'downloadable');
  assert.equal(await CaptionTranslate.create(fakeApi({ state: new Error('boom') })).status(), 'unavailable');
});

test('create passes es→en', async () => {
  const api = fakeApi();
  await CaptionTranslate.create(api).lookup({ word: 'perro', line: '' }).wordEn;
  assert.equal(api.createOpts[0].sourceLanguage, 'es');
  assert.equal(api.createOpts[0].targetLanguage, 'en');
});

test('download progress forwarded', async () => {
  const seen = [];
  const p = CaptionTranslate.create(fakeApi({ progress: 0.5 }), { onDownloadProgress: x => seen.push(x) });
  await p.lookup({ word: 'perro', line: '' }).wordEn;
  assert.deepEqual(seen, [0.5]);
});
