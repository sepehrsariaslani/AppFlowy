import {
  checkLocalMeetingASR,
  deduplicateMeetingChunk,
  limitMeetingTranscriptContext,
  LocalMeetingASRConfig,
  pcm16MonoWav,
} from './local-meeting-asr';
import audioWorkletUrl from './meeting-audio-worklet?worker&url';
import {
  MeetingAudioSource,
  MeetingRecordingError,
  MeetingTranscriptionCallbacks,
  getPCM16InputLevel,
} from './meeting-transcription';
import { acquireTranscription, hasActiveTranscription, releaseTranscription } from './transcription-session';

const SAMPLE_RATE = 16_000;
const CHUNK_SECONDS = 20;
const OVERLAP_SAMPLES = 8_000;
const MAX_QUEUED_CHUNKS = 20;
const MIN_CHUNK_SAMPLES = 1_600;

/** Record in the browser, then send bounded PCM chunks to the user's loopback ASR service. */
export class LocalModelMeetingTranscription {
  private static activeSession?: LocalModelMeetingTranscription;
  private readonly abort = new AbortController();
  private streams: MediaStream[] = [];
  private context?: AudioContext;
  private processor?: AudioWorkletNode;
  private started = false;
  private closed = false;
  private stopping?: Promise<void>;
  private queue: Promise<void> = Promise.resolve();
  private buffer = new Int16Array(SAMPLE_RATE * CHUNK_SECONDS);
  private offset = 0;
  private tail = new Int16Array(0);
  private sequence = 0;
  private queuedChunks = 0;
  private previousTranscript = '';
  private failed = false;

  constructor(
    private readonly config: LocalMeetingASRConfig,
    private readonly callbacks: MeetingTranscriptionCallbacks,
    private readonly language?: string
  ) {}

  async start(source: MeetingAudioSource) {
    if (LocalModelMeetingTranscription.activeSession || hasActiveTranscription())
      throw new MeetingRecordingError('alreadyRecording');
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === 'undefined' ||
      typeof AudioWorkletNode === 'undefined' ||
      (source === 'meeting' && !navigator.mediaDevices.getDisplayMedia)
    )
      throw new MeetingRecordingError('unsupported');

    LocalModelMeetingTranscription.activeSession = this;
    acquireTranscription(this);
    this.callbacks.onState('starting');
    try {
      if (source === 'meeting') {
        const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        this.addStream(display);
        if (!display.getAudioTracks().length) throw new MeetingRecordingError('noSharedAudio');
      }

      const microphone = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      this.addStream(microphone);

      try {
        await checkLocalMeetingASR(this.config, this.abort.signal);
      } catch {
        throw new MeetingRecordingError('localServiceUnavailable');
      }

      // The service accepts only mono PCM16/16kHz. Web Audio resamples each
      // captured device into this context before the worklet mixes it.
      try {
        this.context = new AudioContext({ sampleRate: SAMPLE_RATE });
      } catch {
        throw new MeetingRecordingError('unsupported');
      }
      await this.context.audioWorklet.addModule(audioWorkletUrl);
      this.assertOpen();
      this.processor = new AudioWorkletNode(this.context, 'meeting-audio', {
        channelCount: 1,
        channelCountMode: 'explicit',
      });
      this.processor.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        if (!this.closed) {
          this.callbacks.onAudioLevel?.(getPCM16InputLevel(data));
          this.acceptAudio(data);
        }
      };

      for (const stream of this.streams) {
        const tracks = stream.getAudioTracks();
        if (tracks.length) this.context.createMediaStreamSource(new MediaStream(tracks)).connect(this.processor);
      }
      // The worklet emits silence, avoiding local speaker echo.
      this.processor.connect(this.context.destination);
      await this.context.resume();
      this.assertOpen();
      this.started = true;
      this.callbacks.onState('recording');
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  private assertOpen() {
    if (this.closed) throw new DOMException('Recording cancelled', 'AbortError');
  }

  private addStream(stream: MediaStream) {
    if (this.closed) {
      stream.getTracks().forEach((track) => track.stop());
      this.assertOpen();
    }
    this.streams.push(stream);
    stream.getTracks().forEach((track) =>
      track.addEventListener('ended', () => void this.stop(), { once: true })
    );
  }

  private acceptAudio(data: ArrayBuffer) {
    const incoming = new Int16Array(data);
    let read = 0;
    while (read < incoming.length) {
      const count = Math.min(this.buffer.length - this.offset, incoming.length - read);
      this.buffer.set(incoming.subarray(read, read + count), this.offset);
      this.offset += count;
      read += count;
      if (this.offset === this.buffer.length) this.flushChunk();
    }
  }

  private flushChunk() {
    if (this.offset < MIN_CHUNK_SAMPLES || this.failed) return;
    if (this.queuedChunks >= MAX_QUEUED_CHUNKS) {
      this.fail(new MeetingRecordingError('localInferenceFailed'));
      return;
    }

    const body = this.buffer.slice(0, this.offset);
    const samples = new Int16Array(this.tail.length + body.length);
    samples.set(this.tail);
    samples.set(body, this.tail.length);
    this.tail = body.slice(Math.max(0, body.length - OVERLAP_SAMPLES));
    this.buffer = new Int16Array(SAMPLE_RATE * CHUNK_SECONDS);
    this.offset = 0;
    const sequence = this.sequence++;
    this.queuedChunks += 1;

    this.queue = this.queue.then(async () => {
      const transcript = await this.transcribe(samples, sequence);
      const uniqueText = deduplicateMeetingChunk(this.previousTranscript, transcript);
      this.previousTranscript = limitMeetingTranscriptContext(`${this.previousTranscript} ${transcript}`);
      if (uniqueText) this.callbacks.onTranscript(uniqueText, sequence);
    }).finally(() => {
      this.queuedChunks = Math.max(0, this.queuedChunks - 1);
    });
    void this.queue.catch((error: unknown) => this.fail(error));
  }

  private async transcribe(samples: Int16Array, sequence: number) {
    const form = new FormData();
    form.append('audio', pcm16MonoWav(samples), `appflowy-meeting-${sequence}.wav`);
    if (this.language) form.append('language', this.language);
    if (this.config.modelId) form.append('model', this.config.modelId);
    const cancel = () => this.abort.abort();
    const timeout = window.setTimeout(cancel, 300_000);

    try {
      const response = await fetch(`${this.config.origin}/v1/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.token}` },
        body: form,
        signal: this.abort.signal,
      });
      if (!response.ok) throw new MeetingRecordingError('localInferenceFailed');
      const payload = (await response.json()) as { raw_text?: unknown; clean_text?: unknown };
      const transcript = typeof payload.clean_text === 'string' && payload.clean_text.trim()
        ? payload.clean_text
        : typeof payload.raw_text === 'string' ? payload.raw_text : '';
      return transcript.trim();
    } catch (error) {
      if (error instanceof MeetingRecordingError) throw error;
      throw new MeetingRecordingError('localInferenceFailed');
    } finally {
      window.clearTimeout(timeout);
    }
  }

  private fail(error: unknown) {
    if (this.failed || this.closed) return;
    this.failed = true;
    this.callbacks.onError(error instanceof MeetingRecordingError ? error : new MeetingRecordingError('localInferenceFailed'));
    void this.stop();
  }

  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    this.closed = true;
    if (!this.started) this.abort.abort();
    this.streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    this.processor?.disconnect();
    if (this.processor) this.processor.port.onmessage = null;
    if (this.offset >= MIN_CHUNK_SAMPLES && !this.failed) this.flushChunk();
    this.callbacks.onState('stopping');

    this.stopping = (async () => {
      try {
        await this.queue;
      } catch {
        // The failure callback reports the issue; still release capture resources.
      }
      await this.context?.close().catch(() => undefined);
      if (LocalModelMeetingTranscription.activeSession === this) LocalModelMeetingTranscription.activeSession = undefined;
      releaseTranscription(this);
      this.callbacks.onPartial('');
      this.callbacks.onState('idle');
    })();
    return this.stopping;
  }
}
