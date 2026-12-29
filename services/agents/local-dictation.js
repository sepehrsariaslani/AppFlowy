import { Problem } from './security.js';

export const MAX_DICTATION_AUDIO_BYTES = 25 * 1024 * 1024;
const formats = new Map([
  ['audio/webm','webm'], ['audio/mp4','mp4'], ['audio/ogg','ogg'], ['audio/wav','wav'],
  ['audio/mpeg','mp3'], ['audio/flac','flac'], ['audio/x-flac','flac'],
]);

function serviceConfig(env) {
  const origin = env.AGENTS_LOCAL_ASR_BASE_URL?.trim();
  const token = env.AGENTS_LOCAL_ASR_API_TOKEN?.trim();

  if (!origin || !token) return null;
  try {
    const url = new URL(origin);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
        (url.pathname !== '/' && url.pathname !== '') || token.length < 24) return null;
    return { origin: url.origin, token };
  } catch { return null; }
}

async function responseJson(response) {
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return null;
  }
  try { return await response.json(); } catch { return null; }
}

export function makeLocalDictation({ env, fetchImpl = fetch }) {
  const config = serviceConfig(env);

  async function capabilities() {
    if (!config) return { configured: false, available: false };
    try {
      const response = await fetchImpl(config.origin + '/v1/capabilities', {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(5000),
        headers: { authorization: 'Bearer ' + config.token, accept: 'application/json' },
      });
      const data = await responseJson(response);
      return { configured: true, available: data?.processing?.asr === true && typeof data.model_id === 'string' };
    } catch { return { configured: true, available: false }; }
  }

  async function transcribe(audio, mimeType, language) {
    if (!config) throw new Problem(503,'dictation_not_configured');
    if (!Buffer.isBuffer(audio) || audio.length === 0) throw new Problem(400,'empty_audio');
    if (audio.length > MAX_DICTATION_AUDIO_BYTES) throw new Problem(413,'body_too_large');
    const contentType = String(mimeType ?? '').split(';',1)[0].trim().toLowerCase();
    const extension = formats.get(contentType);
    if (!extension) throw new Problem(415,'unsupported_audio');
    if (!['fa','en'].includes(language)) throw new Problem(400,'invalid_language');

    const form = new FormData();
    form.append('audio', new Blob([audio], { type: contentType }), `appflowy-dictation.${extension}`);
    form.append('language', language);
    let response;
    try {
      response = await fetchImpl(config.origin + '/v1/transcriptions', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(240000),
        headers: { authorization: 'Bearer ' + config.token, accept: 'application/json' }, body: form,
      });
    } catch { throw new Problem(503,'dictation_unavailable'); }
    if (response.status === 413) {
      await response.body?.cancel().catch(() => undefined);
      throw new Problem(413,'body_too_large');
    }
    const data = await responseJson(response);
    if (!response.ok) throw new Problem(503,'dictation_unavailable');
    const cleanText = typeof data?.clean_text === 'string' ? data.clean_text.slice(0,20000) : '';
    const rawText = typeof data?.raw_text === 'string' ? data.raw_text.slice(0,20000) : '';
    if (!cleanText && !rawText) throw new Problem(502,'dictation_invalid_response');
    return { clean_text: cleanText, raw_text: rawText };
  }

  return { configured: Boolean(config), capabilities, transcribe };
}

export async function readDictationAudio(req) {
  const contentLength = Number(req.headers['content-length']);
  if (Number.isFinite(contentLength) && contentLength > MAX_DICTATION_AUDIO_BYTES)
    throw new Problem(413,'body_too_large');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_DICTATION_AUDIO_BYTES) {
      req.pause();
      throw new Problem(413,'body_too_large');
    }
    chunks.push(chunk);
  }
  if (!size) throw new Problem(400,'empty_audio');
  return Buffer.concat(chunks, size);
}
