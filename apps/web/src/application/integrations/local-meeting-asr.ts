export const DEFAULT_LOCAL_MEETING_ASR_ORIGIN = 'http://127.0.0.1:8766';
export const LOCAL_MEETING_ASR_ORIGIN_KEY = 'appflowy.meetings.localAsr.origin';
export const LOCAL_MEETING_ASR_TOKEN_KEY = 'appflowy.meetings.localAsr.token';
export const LOCAL_MEETING_ASR_MODEL_KEY = 'appflowy.meetings.localAsr.model';
export const LOCAL_MEETING_ASR_LANGUAGE_KEY = 'appflowy.meetings.localAsr.language';
export const MEETING_TRANSCRIPTION_PROVIDER_KEY = 'appflowy.meetings.transcriptionProvider';
export const MEETING_CONSENT_MODE_KEY = 'appflowy.meetings.consentMode';

export type MeetingTranscriptionProvider = 'local' | 'workspace';
export type MeetingConsentMode = 'manual' | 'announcement';
export type LocalMeetingASRLanguage = 'auto' | 'fa';
export type LocalASRModel = { id: string; name: string };
export type LocalMeetingASRConfig = { origin: string; token: string; modelId?: string };
export type LocalMeetingASRStatus = { modelId: string; modelName: string; models: LocalASRModel[] };

export function readLocalMeetingASRLanguage(locale?: string): LocalMeetingASRLanguage {
  try {
    const saved = window.localStorage.getItem(LOCAL_MEETING_ASR_LANGUAGE_KEY);

    if (saved === 'auto' || saved === 'fa') return saved;
  } catch {
    // Use the current interface language when browser storage is unavailable.
  }

  return /^fa(?:[-_]|$)/i.test(locale ?? '') ? 'fa' : 'auto';
}

export function saveLocalMeetingASRLanguage(language: LocalMeetingASRLanguage) {
  try {
    window.localStorage.setItem(LOCAL_MEETING_ASR_LANGUAGE_KEY, language);
  } catch {
    // The active interface language remains the fallback for this session.
  }
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function normalizeLocalMeetingASROrigin(value: string) {
  let url: URL;

  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('invalid-address');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    url.protocol !== 'http:' ||
    !LOOPBACK_HOSTS.has(hostname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !['', '/'].includes(url.pathname)
  ) {
    throw new Error('invalid-address');
  }
  return url.origin;
}

export function readLocalMeetingASRConfig(): LocalMeetingASRConfig | null {
  try {
    const origin = window.localStorage.getItem(LOCAL_MEETING_ASR_ORIGIN_KEY) ?? DEFAULT_LOCAL_MEETING_ASR_ORIGIN;
    const token = window.sessionStorage.getItem(LOCAL_MEETING_ASR_TOKEN_KEY);
    const modelId = window.localStorage.getItem(LOCAL_MEETING_ASR_MODEL_KEY) ?? undefined;
    if (!token) return null;
    return { origin: normalizeLocalMeetingASROrigin(origin), token, modelId };
  } catch {
    return null;
  }
}

export function saveLocalMeetingASRConfig(config: LocalMeetingASRConfig) {
  const origin = normalizeLocalMeetingASROrigin(config.origin);
  const token = config.token.trim();
  if (token.length < 24) throw new Error('token-required');
  window.localStorage.setItem(LOCAL_MEETING_ASR_ORIGIN_KEY, origin);
  window.sessionStorage.setItem(LOCAL_MEETING_ASR_TOKEN_KEY, token);
  try {
    if (config.modelId) window.localStorage.setItem(LOCAL_MEETING_ASR_MODEL_KEY, config.modelId);
    else window.localStorage.removeItem(LOCAL_MEETING_ASR_MODEL_KEY);
  } catch {
    // The local service can still select its configured default model.
  }
  return { origin, token, modelId: config.modelId };
}

export function readMeetingTranscriptionProvider(): MeetingTranscriptionProvider {
  try {
    return window.localStorage.getItem(MEETING_TRANSCRIPTION_PROVIDER_KEY) === 'workspace' ? 'workspace' : 'local';
  } catch {
    return 'local';
  }
}

export function saveMeetingTranscriptionProvider(provider: MeetingTranscriptionProvider) {
  try {
    window.localStorage.setItem(MEETING_TRANSCRIPTION_PROVIDER_KEY, provider);
  } catch {
    // Keep the active tab preference when browser storage is disabled.
  }
}

export function readMeetingConsentMode(): MeetingConsentMode {
  try {
    return window.localStorage.getItem(MEETING_CONSENT_MODE_KEY) === 'announcement' ? 'announcement' : 'manual';
  } catch {
    return 'manual';
  }
}

export function saveMeetingConsentMode(mode: MeetingConsentMode) {
  try {
    window.localStorage.setItem(MEETING_CONSENT_MODE_KEY, mode);
  } catch {
    // Consent still must be confirmed for each recording.
  }
}

export async function checkLocalMeetingASR(config: LocalMeetingASRConfig, signal?: AbortSignal) {
  const origin = normalizeLocalMeetingASROrigin(config.origin);
  const token = config.token.trim();
  if (token.length < 24) throw new Error('token-required');
  const response = await fetch(`${origin}/v1/capabilities`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (response.status === 401) throw new Error('invalid-token');
  if (!response.ok) throw new Error('connection-failed');
  const body = (await response.json()) as {
    processing?: { asr?: boolean };
    model?: unknown;
    model_id?: unknown;
    models?: unknown;
  };
  if (body.processing?.asr !== true) throw new Error('model-unavailable');
  const models: LocalASRModel[] = Array.isArray(body.models)
    ? body.models.filter((model): model is LocalASRModel =>
      Boolean(model) && typeof model === 'object' && typeof (model as LocalASRModel).id === 'string' &&
      typeof (model as LocalASRModel).name === 'string'
    )
    : [];
  const modelId = models.find((model) => model.id === config.modelId)?.id ??
    (typeof body.model_id === 'string' ? body.model_id : models[0]?.id ?? '');
  const modelName = models.find((model) => model.id === modelId)?.name ??
    (typeof body.model === 'string' ? body.model : '');
  if (!modelId || !modelName) throw new Error('model-unavailable');
  return { modelId, modelName, models } satisfies LocalMeetingASRStatus;
}

export function pcm16MonoWav(samples: Int16Array) {
  const buffer = new ArrayBuffer(44 + samples.byteLength);
  const view = new DataView(buffer);
  const writeText = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + samples.byteLength, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16_000, true);
  view.setUint32(28, 32_000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, samples.byteLength, true);
  new Int16Array(buffer, 44).set(samples);
  return new Blob([buffer], { type: 'audio/wav' });
}

export function deduplicateMeetingChunk(previous: string, next: string) {
  const left = previous.trim().split(/\s+/).filter(Boolean);
  const right = next.trim().split(/\s+/).filter(Boolean);
  const normalized = (word: string) => word.normalize('NFKC').toLocaleLowerCase().replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, '');
  let overlap = 0;

  for (let count = 1; count <= Math.min(left.length, right.length, 15); count++) {
    if (left.slice(-count).map(normalized).join(' ') === right.slice(0, count).map(normalized).join(' ')) overlap = count;
  }
  return right.slice(overlap).join(' ');
}

export function limitMeetingTranscriptContext(transcript: string, maxWords = 20) {
  return transcript.trim().split(/\s+/).filter(Boolean).slice(-maxWords).join(' ');
}
