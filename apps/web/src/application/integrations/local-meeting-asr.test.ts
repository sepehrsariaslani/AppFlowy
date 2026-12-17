import {
  checkLocalMeetingASR,
  deduplicateMeetingChunk,
  limitMeetingTranscriptContext,
  LOCAL_MEETING_ASR_LANGUAGE_KEY,
  normalizeLocalMeetingASROrigin,
  pcm16MonoWav,
  readLocalMeetingASRLanguage,
  saveLocalMeetingASRLanguage,
} from './local-meeting-asr';

describe('local meeting ASR helpers', () => {
  it('only accepts loopback HTTP origins', () => {
    expect(normalizeLocalMeetingASROrigin('http://127.0.0.1:8766/')).toBe('http://127.0.0.1:8766');
    expect(() => normalizeLocalMeetingASROrigin('https://example.com')).toThrow('invalid-address');
    expect(() => normalizeLocalMeetingASROrigin('http://192.168.1.8:8766')).toThrow('invalid-address');
  });

  it('defaults Persian UI to Persian transcription and persists an explicit language choice', () => {
    localStorage.removeItem(LOCAL_MEETING_ASR_LANGUAGE_KEY);
    expect(readLocalMeetingASRLanguage('fa-IR')).toBe('fa');
    expect(readLocalMeetingASRLanguage('en-US')).toBe('auto');

    saveLocalMeetingASRLanguage('auto');
    expect(readLocalMeetingASRLanguage('fa')).toBe('auto');
    saveLocalMeetingASRLanguage('fa');
    expect(readLocalMeetingASRLanguage('en')).toBe('fa');
  });

  it('uses the requested model from the local service model list', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        processing: { asr: true },
        model_id: 'whisper.gguf',
        model: 'whisper',
        models: [{ id: 'whisper.gguf', name: 'whisper' }, { id: 'qwen.gguf', name: 'qwen' }],
      }),
    } as Response) as typeof fetch;
    try {
      await expect(checkLocalMeetingASR({
        origin: 'http://127.0.0.1:8766',
        token: 'a-valid-local-token-with-more-than-24',
        modelId: 'qwen.gguf',
      })).resolves.toMatchObject({ modelId: 'qwen.gguf', modelName: 'qwen' });
    } finally {
      global.fetch = originalFetch;
    }
  });

  it('writes mono PCM16 WAV headers at the local service sample rate', async () => {
    const wav = pcm16MonoWav(new Int16Array([1, -1]));
    const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(wav);
    });
    const bytes = new DataView(buffer);
    expect(bytes.getUint32(24, true)).toBe(16_000);
    expect(bytes.getUint32(40, true)).toBe(4);
    expect(wav.size).toBe(48);
  });

  it('drops only overlapping words at chunk boundaries', () => {
    expect(deduplicateMeetingChunk('we agreed on the next step', 'the next step is ready')).toBe('is ready');
    expect(deduplicateMeetingChunk('سلام', 'وقت بخیر')).toBe('وقت بخیر');
  });

  it('keeps only a short transcript tail for chunk overlap checks', () => {
    expect(limitMeetingTranscriptContext('one two three four five', 3)).toBe('three four five');
  });
});
