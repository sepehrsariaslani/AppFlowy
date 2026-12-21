import { LoaderCircle, Mic, MicOff, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  checkLocalMeetingASR,
  DEFAULT_LOCAL_MEETING_ASR_ORIGIN,
  normalizeLocalMeetingASROrigin,
  readLocalMeetingASRConfig,
  saveLocalMeetingASRConfig,
  type LocalMeetingASRConfig,
} from '@/application/integrations/local-meeting-asr';
import { getFloat32InputLevel } from '@/application/integrations/voice-activity';
import { ChatGPTModelSelector, getChatGPTModelSelectorLabels } from '@/components/app/agents/ChatGPTModelSelector';
import { VoiceActivityOrb } from '@/components/shared/VoiceActivityOrb';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import {
  audioFileExtension,
  MAX_LOCAL_ASR_AUDIO_BYTES,
} from './local-dictation-utils';

type DictationStatus = 'idle' | 'starting' | 'recording' | 'transcribing';
type LocalDictationErrorKey =
  | 'localDictation.errors.invalidAddress'
  | 'localDictation.errors.tokenRequired'
  | 'localDictation.errors.invalidToken'
  | 'localDictation.errors.connectionFailed'
  | 'localDictation.errors.asrUnavailable'
  | 'localDictation.errors.recordingUnsupported'
  | 'localDictation.errors.microphoneDenied'
  | 'localDictation.errors.recordingFailed'
  | 'localDictation.errors.emptyRecording'
  | 'localDictation.errors.audioTooLarge'
  | 'localDictation.errors.transcriptionFailed'
  | 'localDictation.errors.emptyTranscript';
type DictationStatusKey = 'localDictation.starting' | 'localDictation.recording' | 'localDictation.transcribing';
type LocalModelDictationProps = {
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

export function LocalModelDictation({ onTranscript, disabled = false, size = 'icon', className = '' }: LocalModelDictationProps) {
  const { t, i18n } = useTranslation();
  const [config, setConfig] = useState<LocalMeetingASRConfig | null>(readLocalMeetingASRConfig);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [originInput, setOriginInput] = useState(config?.origin ?? DEFAULT_LOCAL_MEETING_ASR_ORIGIN);
  const [tokenInput, setTokenInput] = useState(config?.token ?? '');
  const [modelInput, setModelInput] = useState(config?.modelId ?? '');
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [connecting, setConnecting] = useState(false);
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
    if (errorKey && !settingsOpen) toast.error(t(errorKey));
  }, [errorKey, settingsOpen, t]);

  const openSettings = () => {
    setOriginInput(config?.origin ?? DEFAULT_LOCAL_MEETING_ASR_ORIGIN);
    setTokenInput(config?.token ?? '');
    setModelInput(config?.modelId ?? '');
    setErrorKey('');
    setSettingsOpen(true);
  };

  const connect = async () => {
    setErrorKey('');
    let origin: string;

    try {
      origin = normalizeLocalMeetingASROrigin(originInput);
    } catch {
      setErrorKey('localDictation.errors.invalidAddress');
      return;
    }

    const token = tokenInput.trim();

    if (token.length < 24) {
      setErrorKey('localDictation.errors.tokenRequired');
      return;
    }

    setConnecting(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);

    try {
      if (disposedRef.current) return;
      const status = await checkLocalMeetingASR({ origin, token, modelId: modelInput }, controller.signal);
      if (disposedRef.current) return;
      const nextConfig = saveLocalMeetingASRConfig({ origin, token, modelId: status.modelId });
      setConfig(nextConfig);
      setModels(status.models);
      setModelInput(status.modelId);
      setSettingsOpen(false);
    } catch (failure) {
      if (!disposedRef.current) {
        const code = failure instanceof Error ? failure.message : '';
        setErrorKey(code === 'invalid-token'
          ? 'localDictation.errors.invalidToken'
          : code === 'model-unavailable'
            ? 'localDictation.errors.asrUnavailable'
            : 'localDictation.errors.connectionFailed');
      }
    } finally {
      window.clearTimeout(timeout);
      if (!disposedRef.current) setConnecting(false);
    }
  };

  const transcribe = async (blob: Blob, mimeType: string) => {
    if (!config) {
      setStatus('idle');
      setErrorKey('localDictation.errors.connectionFailed');
      return;
    }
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

    const form = new FormData();
    form.append('audio', blob, `appflowy-dictation.${audioFileExtension(mimeType)}`);
    form.append('language', i18n.language.startsWith('fa') ? 'fa' : 'en');
    if (config.modelId) form.append('model', config.modelId);
    const controller = new AbortController();

    transcriptionAbortRef.current = controller;

    try {
      const response = await fetch(`${config.origin}/v1/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}` },
        body: form,
        signal: controller.signal,
      });

      if (response.status === 401) {
        if (!disposedRef.current) setErrorKey('localDictation.errors.invalidToken');
        return;
      }
      if (response.status === 503) {
        if (!disposedRef.current) setErrorKey('localDictation.errors.asrUnavailable');
        return;
      }
      if (!response.ok) {
        if (!disposedRef.current) {
          setErrorKey(response.status === 413 ? 'localDictation.errors.audioTooLarge' : 'localDictation.errors.transcriptionFailed');
        }
        return;
      }

      const body = (await response.json()) as { raw_text?: unknown; clean_text?: unknown };
      const transcript = typeof body.clean_text === 'string' && body.clean_text.trim()
        ? body.clean_text
        : typeof body.raw_text === 'string' ? body.raw_text : '';

      if (!transcript.trim()) {
        if (!disposedRef.current) setErrorKey('localDictation.errors.emptyTranscript');
        return;
      }

      if (!disposedRef.current) onTranscript(transcript);
    } catch {
      if (!disposedRef.current) setErrorKey('localDictation.errors.transcriptionFailed');
    } finally {
      if (transcriptionAbortRef.current === controller) transcriptionAbortRef.current = null;
      if (!disposedRef.current) setStatus('idle');
    }
  };

  const startRecording = async () => {
    setErrorKey('');

    if (!config) {
      openSettings();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorKey('localDictation.errors.recordingUnsupported');
      return;
    }

    setStatus('starting');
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
        if (!disposedRef.current) void transcribe(blob, actualMimeType);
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
      <Button
        type='button'
        variant='ghost'
        size={size}
        className={className}
        disabled={status !== 'idle' || connecting}
        aria-label={t('localDictation.settings')}
        title={t('localDictation.settings')}
        onClick={openSettings}
      >
        <Settings2 aria-hidden='true' size={18} />
      </Button>
      <span className='sr-only' role='status' aria-live='polite'>
        {currentStatusKey ? t(currentStatusKey) : ''}
      </span>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent dir={i18n.dir()} size='sm'>
          <DialogHeader>
            <DialogTitle>{t('localDictation.title')}</DialogTitle>
            <DialogDescription>{t('localDictation.description')}</DialogDescription>
          </DialogHeader>
          <div className='grid gap-3 py-2'>
            <label htmlFor='local-asr-origin' className='grid gap-1 text-sm text-text-primary'>
              {t('localDictation.apiAddress')}
              <Input id='local-asr-origin' dir='ltr' autoComplete='url' value={originInput}
                onChange={(event) => setOriginInput(event.target.value)} placeholder={DEFAULT_LOCAL_MEETING_ASR_ORIGIN} />
            </label>
            <label htmlFor='local-asr-token' className='grid gap-1 text-sm text-text-primary'>
              {t('localDictation.apiToken')}
              <Input id='local-asr-token' dir='ltr' type='password' autoComplete='off' value={tokenInput}
                onChange={(event) => setTokenInput(event.target.value)} />
            </label>
            {models.length > 1 && (
              <div className='grid gap-1 text-sm text-text-primary'>
                <span>{t('localDictation.model')}</span>
                <ChatGPTModelSelector modelName={models.find((model) => model.id === modelInput)?.name ?? modelInput}
                  modelOptions={models.map((model) => ({ value: model.id, label: model.name }))} effortOptions={[]}
                  selectedModel={modelInput} selectedEffort=''
                  labels={{ ...getChatGPTModelSelectorLabels(t), model: t('localDictation.model'), dialog: t('localDictation.model') }}
                  disabled={connecting} dir={i18n.dir()} modelOnly modelStatus='ready'
                  onModelChange={setModelInput} onEffortChange={() => undefined}
                  className='w-full max-w-[320px] align-middle' testId='local-asr-model' />
              </div>
            )}
            <p className='text-xs text-text-secondary'>{t('localDictation.localOnly')}</p>
            {errorKey && <p role='alert' className='text-sm text-text-error'>{t(errorKey)}</p>}
          </div>
          <div className='flex justify-end'>
            <Button type='button' disabled={connecting} loading={connecting} onClick={() => void connect()}>
              {t(connecting ? 'localDictation.connecting' : 'localDictation.connect')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
