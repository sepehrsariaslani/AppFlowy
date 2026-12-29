import test from 'node:test';
import assert from 'node:assert/strict';
import { makeLocalDictation, MAX_DICTATION_AUDIO_BYTES, readDictationAudio } from './local-dictation.js';

const token = 'server-only-token-with-more-than-24-characters';

test('reports an unconfigured service without making a network request', async () => {
  let calls = 0;
  const dictation = makeLocalDictation({ env: {}, fetchImpl: async () => { calls++; } });

  assert.deepEqual(await dictation.capabilities(), { configured: false, available: false });
  await assert.rejects(() => dictation.transcribe(Buffer.from('audio'),'audio/webm','fa'), { code: 'dictation_not_configured' });
  assert.equal(calls, 0);
});

test('returns only availability from the centrally configured ASR service', async () => {
  let request;
  const dictation = makeLocalDictation({ env: {
    AGENTS_LOCAL_ASR_BASE_URL: 'http://asr.internal:8766', AGENTS_LOCAL_ASR_API_TOKEN: token,
  }, fetchImpl: async (url, init) => {
    request = { url, init };
    return Response.json({ processing: { asr: true }, model_id: 'default-gguf', models: [{ id: 'secret-model-path' }] });
  } });

  assert.deepEqual(await dictation.capabilities(), { configured: true, available: true });
  assert.equal(request.url, 'http://asr.internal:8766/v1/capabilities');
  assert.equal(request.init.headers.authorization, `Bearer ${token}`);
});

test('forwards audio to the server default model without accepting a client model', async () => {
  let request;
  const dictation = makeLocalDictation({ env: {
    AGENTS_LOCAL_ASR_BASE_URL: 'http://asr.internal:8766/', AGENTS_LOCAL_ASR_API_TOKEN: token,
  }, fetchImpl: async (url, init) => {
    request = { url, init };
    return Response.json({ clean_text: 'سلام', raw_text: 'سلام' });
  } });

  assert.deepEqual(await dictation.transcribe(Buffer.from('audio'),'audio/webm','fa'), {
    clean_text: 'سلام', raw_text: 'سلام',
  });
  assert.equal(request.url, 'http://asr.internal:8766/v1/transcriptions');
  assert.equal(request.init.headers.authorization, `Bearer ${token}`);
  assert.equal(request.init.body.get('language'), 'fa');
  assert.equal(request.init.body.get('audio').name, 'appflowy-dictation.webm');
  assert.equal(request.init.body.get('model'), null);
});

test('rejects invalid central config, unsupported audio and oversized request bodies', async () => {
  const dictation = makeLocalDictation({ env: {
    AGENTS_LOCAL_ASR_BASE_URL: 'http://user:password@asr.internal:8766', AGENTS_LOCAL_ASR_API_TOKEN: token,
  } });

  assert.deepEqual(await dictation.capabilities(), { configured: false, available: false });
  const configured = makeLocalDictation({ env: {
    AGENTS_LOCAL_ASR_BASE_URL: 'http://asr.internal:8766', AGENTS_LOCAL_ASR_API_TOKEN: token,
  } });
  await assert.rejects(() => configured.transcribe(Buffer.from('audio'),'application/json','fa'), { code: 'unsupported_audio' });
  await assert.rejects(() => readDictationAudio({
    headers: { 'content-length': String(MAX_DICTATION_AUDIO_BYTES + 1) },
    async *[Symbol.asyncIterator]() { throw new Error('must not read an oversized request'); },
    pause() {},
  }), { code: 'body_too_large' });
});
