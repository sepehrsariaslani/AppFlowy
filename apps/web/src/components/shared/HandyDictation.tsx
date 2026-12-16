import { LoaderCircle, Mic, MicOff, Settings2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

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
  DEFAULT_HANDY_API_ORIGIN,
  MAX_HANDY_AUDIO_BYTES,
  normalizeHandyApiOrigin,
} from './handy-dictation-utils';

type HandyConfig = { origin: string; token: string };
type DictationStatus = 'idle' | 'starting' | 'recording' | 'transcribing';
type HandyDictationProps = {
  onTranscript: (text: string) => void;
  disabled?: boolean;
  size?: 'icon' | 'icon-xl';
  className?: string;
};

const CONFIG_ORIGIN_KEY = 'appflowy.handy.origin';
const CONFIG_TOKEN_KEY = 'appflowy.handy.token';
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

function readConfig(): HandyConfig | null {
  try {
    const origin = sessionStorage.getItem(CONFIG_ORIGIN_KEY);
    const token = sessionStorage.getItem(CONFIG_TOKEN_KEY);

    if (!origin || !token) return null;
    return { origin: normalizeHandyApiOrigin(origin), token };
  } catch {
    return null;
  }
}

function getRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return MIME_TYPES.find((mimeType) => MediaRecorder.isTypeSupported?.(mimeType));
}

function statusMessageKey(status: DictationStatus): string {
  if (status === 'starting') return 'handyDictation.starting';
  if (status === 'recording') return 'handyDictation.recording';
  if (status === 'transcribing') return 'handyDictation.transcribing';
  return '';
}

export function HandyDictation({ onTranscript, disabled = false, size = 'icon', className = '' }: HandyDictationProps) {
  const { t, i18n } = useTranslation();
  const [config, setConfig] = useState<HandyConfig | null>(readConfig);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [originInput, setOriginInput] = useState(config?.origin ?? DEFAULT_HANDY_API_ORIGIN);
  const [tokenInput, setTokenInput] = useState(config?.token ?? '');
  const [connecting, setConnecting] = useState(false);
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [errorKey, setErrorKey] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const chunkBytesRef = useRef(0);
  const tooLargeRef = useRef(false);
  const disposedRef = useRef(false);
  const transcriptionAbortRef = useRef<AbortController | null>(null);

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
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (errorKey && !settingsOpen) toast.error(t(errorKey));
  }, [errorKey, settingsOpen, t]);

  const openSettings = () => {
    setOriginInput(config?.origin ?? DEFAULT_HANDY_API_ORIGIN);
    setTokenInput(config?.token ?? '');
    setErrorKey('');
    setSettingsOpen(true);
  };

  const connect = async () => {
    setErrorKey('');
    let origin: string;

    try {
      origin = normalizeHandyApiOrigin(originInput);
    } catch {
      setErrorKey('handyDictation.errors.invalidAddress');
      return;
    }

    const token = tokenInput.trim();

    if (!token) {
      setErrorKey('handyDictation.errors.tokenRequired');
      return;
    }

    setConnecting(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(`${origin}/v1/capabilities`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });

      if (disposedRef.current) return;
      if (response.status === 401) {
        setErrorKey('handyDictation.errors.invalidToken');
        return;
      }
      if (!response.ok) {
        setErrorKey('handyDictation.errors.connectionFailed');
        return;
      }

      const body = (await response.json()) as { processing?: { asr?: boolean } };

      if (disposedRef.current) return;
      if (body.processing?.asr !== true) {
        setErrorKey('handyDictation.errors.asrUnavailable');
        return;
      }

      const nextConfig = { origin, token };
      setConfig(nextConfig);
      try {
        sessionStorage.setItem(CONFIG_ORIGIN_KEY, origin);
        sessionStorage.setItem(CONFIG_TOKEN_KEY, token);
      } catch {
        // Keep this connection available in memory if this browser blocks session storage.
      }
      setSettingsOpen(false);
    } catch {
      if (!disposedRef.current) setErrorKey('handyDictation.errors.connectionFailed');
    } finally {
      window.clearTimeout(timeout);
      if (!disposedRef.current) setConnecting(false);
    }
  };

  const transcribe = async (blob: Blob, mimeType: string) => {
    if (!config) {
      setStatus('idle');
      setErrorKey('handyDictation.errors.connectionFailed');
      return;
    }
    if (blob.size === 0) {
      setStatus('idle');
      setErrorKey('handyDictation.errors.emptyRecording');
      return;
    }
    if (blob.size > MAX_HANDY_AUDIO_BYTES) {
      setStatus('idle');
      setErrorKey('handyDictation.errors.audioTooLarge');
      return;
    }

    const form = new FormData();
    form.append('audio', blob, `appflowy-dictation.${audioFileExtension(mimeType)}`);
    form.append('language', i18n.language.startsWith('fa') ? 'fa' : 'en');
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
        if (!disposedRef.current) setErrorKey('handyDictation.errors.invalidToken');
        return;
      }
      if (response.status === 503) {
        if (!disposedRef.current) setErrorKey('handyDictation.errors.asrUnavailable');
        return;
      }
      if (!response.ok) {
        if (!disposedRef.current) {
          setErrorKey(response.status === 413 ? 'handyDictation.errors.audioTooLarge' : 'handyDictation.errors.transcriptionFailed');
        }
        return;
      }

      const body = (await response.json()) as { raw_text?: unknown; clean_text?: unknown };
      const transcript = typeof body.clean_text === 'string' && body.clean_text.trim()
        ? body.clean_text
        : typeof body.raw_text === 'string' ? body.raw_text : '';

      if (!transcript.trim()) {
        if (!disposedRef.current) setErrorKey('handyDictation.errors.emptyTranscript');
        return;
      }

      if (!disposedRef.current) onTranscript(transcript);
    } catch {
      if (!disposedRef.current) setErrorKey('handyDictation.errors.transcriptionFailed');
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
      setErrorKey('handyDictation.errors.recordingUnsupported');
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
      recorder.ondataavailable = (event) => {
        if (!event.data.size) return;
        chunkBytesRef.current += event.data.size;
        if (chunkBytesRef.current > MAX_HANDY_AUDIO_BYTES) {
          tooLargeRef.current = true;
          if (recorder.state === 'recording') recorder.stop();
        } else {
          chunksRef.current.push(event.data);
        }
      };
      recorder.onerror = () => {
        recorder.onstop = null;
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        chunksRef.current = [];
        chunkBytesRef.current = 0;
        setStatus('idle');
        setErrorKey('handyDictation.errors.recordingFailed');
      };
      recorder.onstop = () => {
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
            setErrorKey('handyDictation.errors.audioTooLarge');
          }
          return;
        }
        if (!disposedRef.current) void transcribe(blob, actualMimeType);
      };
      recorder.start(1000);
      setStatus('recording');
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (!disposedRef.current) {
        setStatus('idle');
        setErrorKey(error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'handyDictation.errors.microphoneDenied'
          : 'handyDictation.errors.recordingFailed');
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
  const recordLabel = t(idle ? 'handyDictation.start' : status === 'starting' ? 'handyDictation.starting'
    : status === 'recording' ? 'handyDictation.stop' : 'handyDictation.transcribing');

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
      <Button
        type='button'
        variant='ghost'
        size={size}
        className={className}
        disabled={status !== 'idle' || connecting}
        aria-label={t('handyDictation.settings')}
        title={t('handyDictation.settings')}
        onClick={openSettings}
      >
        <Settings2 aria-hidden='true' size={18} />
      </Button>
      <span className='sr-only' role='status' aria-live='polite'>
        {statusMessageKey(status) ? t(statusMessageKey(status)) : ''}
      </span>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent dir={i18n.dir()} size='sm'>
          <DialogHeader>
            <DialogTitle>{t('handyDictation.title')}</DialogTitle>
            <DialogDescription>{t('handyDictation.description')}</DialogDescription>
          </DialogHeader>
          <div className='grid gap-3 py-2'>
            <label htmlFor='handy-api-origin' className='grid gap-1 text-sm text-text-primary'>
              {t('handyDictation.apiAddress')}
              <Input id='handy-api-origin' dir='ltr' autoComplete='url' value={originInput}
                onChange={(event) => setOriginInput(event.target.value)} placeholder={DEFAULT_HANDY_API_ORIGIN} />
            </label>
            <label htmlFor='handy-api-token' className='grid gap-1 text-sm text-text-primary'>
              {t('handyDictation.apiToken')}
              <Input id='handy-api-token' dir='ltr' type='password' autoComplete='off' value={tokenInput}
                onChange={(event) => setTokenInput(event.target.value)} />
            </label>
            <p className='text-xs text-text-secondary'>{t('handyDictation.localOnly')}</p>
            {errorKey && <p role='alert' className='text-sm text-text-error'>{t(errorKey)}</p>}
          </div>
          <div className='flex justify-end'>
            <Button type='button' disabled={connecting} loading={connecting} onClick={() => void connect()}>
              {t(connecting ? 'handyDictation.connecting' : 'handyDictation.connect')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
