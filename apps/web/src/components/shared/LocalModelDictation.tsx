import { LoaderCircle, Mic, MicOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { getFloat32InputLevel } from '@/application/integrations/voice-activity';
import { AgentError, agentApi, agentUpload } from '@/components/app/agents/api';
import { VoiceActivityOrb } from '@/components/shared/VoiceActivityOrb';
import { Button } from '@/components/ui/button';

import { MAX_LOCAL_ASR_AUDIO_BYTES } from './local-dictation-utils';

type DictationStatus = 'idle' | 'starting' | 'recording' | 'transcribing';
type LocalDictationErrorKey =
  | 'localDictation.errors.serverNotConfigured'
  | 'localDictation.errors.serviceUnavailable'
  | 'localDictation.errors.recordingUnsupported'
  | 'localDictation.errors.microphoneDenied'
  | 'localDictation.errors.recordingFailed'
  | 'localDictation.errors.emptyRecording'
  | 'localDictation.errors.audioTooLarge'
  | 'localDictation.errors.transcriptionFailed'
  | 'localDictation.errors.emptyTranscript';
type DictationStatusKey = 'localDictation.starting' | 'localDictation.recording' | 'localDictation.transcribing';
type LocalModelDictationProps = {
  workspaceId: string;
  onTranscript: (text: string) => void;
  disabled?: boolean;
  size?: 'icon' | 'icon-xl';
  className?: string;
};

const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

function getRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return MIME_TYPES.find((mimeType) => MediaRecorder.isTypeSupported?.(mimeType));
}

function statusMessageKey(status: DictationStatus): DictationStatusKey | '' {
  if (status === 'starting') return 'localDictation.starting';
  if (status === 'recording') return 'localDictation.recording';
  if (status === 'transcribing') return 'localDictation.transcribing';
  return '';
}

export function LocalModelDictation({ workspaceId, onTranscript, disabled = false, size = 'icon', className = '' }: LocalModelDictationProps) {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [errorKey, setErrorKey] = useState<LocalDictationErrorKey | ''>('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const chunkBytesRef = useRef(0);
  const tooLargeRef = useRef(false);
  const disposedRef = useRef(false);
  const transcriptionAbortRef = useRef<AbortController | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const meterFrameRef = useRef<number | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);

  const stopAudioMeter = useCallback(() => {
    if (meterFrameRef.current !== null) cancelAnimationFrame(meterFrameRef.current);
    meterFrameRef.current = null;
    const context = audioContextRef.current;

    audioContextRef.current = null;
    if (context && context.state !== 'closed') void context.close().catch(() => undefined);
    if (!disposedRef.current) setAudioLevel(0);
  }, []);

  const startAudioMeter = useCallback((stream: MediaStream) => {
    if (typeof AudioContext === 'undefined' || typeof requestAnimationFrame === 'undefined') return;

    try {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      const source = context.createMediaStreamSource(stream);
      const silentOutput = context.createGain();
      let lastUpdate = 0;

      audioContextRef.current = context;
      analyser.fftSize = 512;
      const samples = new Float32Array(analyser.fftSize);

      silentOutput.gain.value = 0;
      source.connect(analyser);
      analyser.connect(silentOutput);
      silentOutput.connect(context.destination);

      const update = (timestamp: number) => {
        if (audioContextRef.current !== context || disposedRef.current) return;
        analyser.getFloatTimeDomainData(samples);
        if (timestamp - lastUpdate >= 50) {
          lastUpdate = timestamp;
          setAudioLevel(getFloat32InputLevel(samples));
        }

        meterFrameRef.current = requestAnimationFrame(update);
      };

      void context.resume().then(() => {
        if (audioContextRef.current === context && !disposedRef.current)
          meterFrameRef.current = requestAnimationFrame(update);
      }).catch(() => undefined);
    } catch {
      stopAudioMeter();
    }
  }, [stopAudioMeter]);

  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      const recorder = recorderRef.current;

      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        recorder.onerror = null;
        recorder.stop();
      }

      transcriptionAbortRef.current?.abort();
      stopAudioMeter();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [stopAudioMeter]);

  useEffect(() => {
    if (errorKey) toast.error(t(errorKey));
  }, [errorKey, t]);

  const transcribe = async (blob: Blob) => {
    if (blob.size === 0) {
      setStatus('idle');
      setErrorKey('localDictation.errors.emptyRecording');
      return;
    }

    if (blob.size > MAX_LOCAL_ASR_AUDIO_BYTES) {
      setStatus('idle');
      setErrorKey('localDictation.errors.audioTooLarge');
      return;
    }

    const controller = new AbortController();

    transcriptionAbortRef.current = controller;

    try {
      const body = await agentUpload<{ raw_text?: unknown; clean_text?: unknown }>(workspaceId,
        'local-dictation/transcriptions', blob, i18n.language.startsWith('fa') ? 'fa' : 'en', controller.signal);
      const transcript = typeof body.clean_text === 'string' && body.clean_text.trim()
        ? body.clean_text
        : typeof body.raw_text === 'string' ? body.raw_text : '';

      if (!transcript.trim()) {
        if (!disposedRef.current) setErrorKey('localDictation.errors.emptyTranscript');
        return;
      }

      if (!disposedRef.current) onTranscript(transcript);
    } catch (failure) {
      if (!disposedRef.current) setErrorKey(failure instanceof AgentError && failure.code === 'body_too_large'
        ? 'localDictation.errors.audioTooLarge'
        : failure instanceof AgentError && failure.code === 'dictation_not_configured'
          ? 'localDictation.errors.serverNotConfigured'
          : 'localDictation.errors.transcriptionFailed');
    } finally {
      if (transcriptionAbortRef.current === controller) transcriptionAbortRef.current = null;
      if (!disposedRef.current) setStatus('idle');
    }
  };

  const startRecording = async () => {
    setErrorKey('');
    if (!workspaceId) {
      setErrorKey('localDictation.errors.serviceUnavailable');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorKey('localDictation.errors.recordingUnsupported');
      return;
    }

    setStatus('starting');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);

    transcriptionAbortRef.current = controller;
    try {
      const availability = await agentApi<{ configured: boolean; available: boolean }>(workspaceId,
        'local-dictation/capabilities', 'GET', undefined, controller.signal);

      if (disposedRef.current) return;
      if (!availability.configured) {
        setStatus('idle');
        setErrorKey('localDictation.errors.serverNotConfigured');
        return;
      }

      if (!availability.available) {
        setStatus('idle');
        setErrorKey('localDictation.errors.serviceUnavailable');
        return;
      }
    } catch {
      if (!disposedRef.current) {
        setStatus('idle');
        setErrorKey('localDictation.errors.serviceUnavailable');
      }

      return;
    } finally {
      window.clearTimeout(timeout);
      if (transcriptionAbortRef.current === controller) transcriptionAbortRef.current = null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      if (disposedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const mimeType = getRecorderMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      chunkBytesRef.current = 0;
      tooLargeRef.current = false;
      streamRef.current = stream;
      recorderRef.current = recorder;
      startAudioMeter(stream);
      recorder.ondataavailable = (event) => {
        if (!event.data.size) return;
        chunkBytesRef.current += event.data.size;
        if (chunkBytesRef.current > MAX_LOCAL_ASR_AUDIO_BYTES) {
          tooLargeRef.current = true;
          if (recorder.state === 'recording') recorder.stop();
        } else {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        recorder.onstop = null;
        stopAudioMeter();
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        chunksRef.current = [];
        chunkBytesRef.current = 0;
        setStatus('idle');
        setErrorKey('localDictation.errors.recordingFailed');
      };

      recorder.onstop = () => {
        stopAudioMeter();
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        const actualMimeType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: actualMimeType });

        chunksRef.current = [];
        chunkBytesRef.current = 0;
        if (tooLargeRef.current) {
          tooLargeRef.current = false;
          if (!disposedRef.current) {
            setStatus('idle');
            setErrorKey('localDictation.errors.audioTooLarge');
          }

          return;
        }

        if (!disposedRef.current) void transcribe(blob);
      };

      recorder.start(1000);
      setStatus('recording');
    } catch (error) {
      stopAudioMeter();
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (!disposedRef.current) {
        setStatus('idle');
        setErrorKey(error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'localDictation.errors.microphoneDenied'
          : 'localDictation.errors.recordingFailed');
      }
    }
  };

  const stopRecording = () => {
    if (recorderRef.current?.state === 'recording') {
      setStatus('transcribing');
      recorderRef.current.stop();
    }
  };

  const handleRecordClick = () => {
    if (status === 'recording') stopRecording();
    else if (status === 'idle') void startRecording();
  };

  const idle = status === 'idle';
  const currentStatusKey = statusMessageKey(status);
  const recordLabel = t(idle ? 'localDictation.start' : status === 'starting' ? 'localDictation.starting'
    : status === 'recording' ? 'localDictation.stop' : 'localDictation.transcribing');

  return (
    <div className='flex items-center gap-1'>
      <Button
        type='button'
        variant='ghost'
        size={size}
        className={`${className} ${status === 'recording' ? 'text-text-error' : ''}`.trim()}
        disabled={(disabled && idle) || status === 'starting' || status === 'transcribing'}
        aria-label={recordLabel}
        aria-pressed={status === 'recording'}
        title={recordLabel}
        onClick={handleRecordClick}
      >
        {status === 'recording' ? <MicOff aria-hidden='true' size={19} />
          : status === 'starting' || status === 'transcribing' ? <LoaderCircle aria-hidden='true' size={19} className='motion-safe:animate-spin' />
            : <Mic aria-hidden='true' size={19} />}
      </Button>
      {status === 'recording' && (
        <VoiceActivityOrb
          state='listening'
          inputVolume={audioLevel}
          label={t('localDictation.recording')}
          size={48}
          className='shrink-0'
        />
      )}
      <span className='sr-only' role='status' aria-live='polite'>
        {currentStatusKey ? t(currentStatusKey) : ''}
      </span>
    </div>
  );
}
