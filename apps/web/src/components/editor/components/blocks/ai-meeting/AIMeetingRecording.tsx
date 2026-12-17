import { Settings2, Volume2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Element } from 'slate';
import { useSlateStatic } from 'slate-react';

import { ERROR_CODE } from '@/application/constants';
import {
  readLocalMeetingASRConfig,
  readLocalMeetingASRLanguage,
  readMeetingConsentMode,
  readMeetingTranscriptionProvider,
  saveMeetingConsentMode,
  type MeetingConsentMode,
  type MeetingTranscriptionProvider,
} from '@/application/integrations/local-meeting-asr';
import { LocalModelMeetingTranscription } from '@/application/integrations/local-model-meeting-transcription';
import { consumeMeetingStart } from '@/application/integrations/meeting-start';
import {
  MeetingAudioSource,
  MeetingRecordingError,
  MeetingTranscription,
  MeetingTranscriptionCallbacks,
  TranscriptionState,
} from '@/application/integrations/meeting-transcription';
import { YjsEditor } from '@/application/slate-yjs';
import { slateContentInsertToYData } from '@/application/slate-yjs/utils/convert';
import {
  assertDocExists,
  dataStringTOJson,
  getBlock,
  getChildrenArray,
  getText,
} from '@/application/slate-yjs/utils/yjs';
import { AIMeetingBlockData, BlockType, SubscriptionPlan, YjsEditorKey } from '@/application/types';
import { useSubscriptionPlan } from '@/components/app/hooks/useSubscriptionPlan';
import { useEditorContext } from '@/components/editor/EditorContext';
import { Button } from '@/components/ui/button';
import { MeetingSettingsDialog } from '@/components/app/meetings/MeetingSettingsDialog';
import { getErrorMessage, isAPIErrorCode } from '@/utils/errors';

export function AIMeetingRecording({
  workspaceId,
  viewId,
  blockId,
  transcriptBlockId,
  pendingDuration = 0,
  settingsOpen: controlledSettingsOpen,
  onSettingsOpenChange,
  onProviderChange,
  onFinished,
}: {
  workspaceId: string;
  viewId: string;
  blockId: string;
  transcriptBlockId?: string;
  pendingDuration?: number;
  settingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
  onProviderChange?: (provider: MeetingTranscriptionProvider) => void;
  onFinished: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { getSubscriptions } = useEditorContext();
  const editor = useSlateStatic() as YjsEditor;
  const session = useRef<MeetingTranscription | LocalModelMeetingTranscription>();
  const attemptRef = useRef(0);
  const mounted = useRef(true);
  const finished = useRef(onFinished);
  const [choosing, setChoosing] = useState(false);
  const [state, setState] = useState<TranscriptionState>('idle');
  const [partial, setPartial] = useState('');
  const [error, setError] = useState('');
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [internalSettingsOpen, setInternalSettingsOpen] = useState(false);
  const settingsOpen = controlledSettingsOpen ?? internalSettingsOpen;
  const setSettingsOpen = onSettingsOpenChange ?? setInternalSettingsOpen;
  const [provider, setProvider] = useState<MeetingTranscriptionProvider>(readMeetingTranscriptionProvider);
  const localASRReady = Boolean(readLocalMeetingASRConfig());
  const [consentMode, setConsentMode] = useState<MeetingConsentMode>(readMeetingConsentMode);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const announcementPlayed = useRef(false);
  const getMeetingSubscriptions = useCallback(async () => {
    const subscriptions = await getSubscriptions?.();

    if (!subscriptions) throw new Error('Workspace subscription details are unavailable');

    // AI Max has the same transcription allowance as Pro. Keep its paid
    // entitlement in a separate cache scope so this cannot grant other Pro features.
    return subscriptions.map((subscription) =>
      subscription.plan === SubscriptionPlan.AIMax ? { ...subscription, plan: SubscriptionPlan.Pro } : subscription
    );
  }, [getSubscriptions]);
  const { activeSubscriptionPlan } = useSubscriptionPlan(getSubscriptions ? getMeetingSubscriptions : undefined, {
    cacheKey: `meeting-quota:${workspaceId}`,
    enabled: quotaExceeded,
  });
  const quotaMessage =
    quotaExceeded && getSubscriptions && activeSubscriptionPlan === SubscriptionPlan.Free
      ? t('billingLimits.freeTranscriptionLimit', {
          defaultValue:
            'This workspace has reached its free transcription limit. Ask the workspace owner to upgrade to Pro for more transcription time.',
        })
      : error;

  useEffect(() => {
    finished.current = onFinished;
  }, [onFinished]);
  useEffect(() => {
    mounted.current = true;
    if (consumeMeetingStart(viewId)) setChoosing(true);
    return () => {
      mounted.current = false;
      void session.current?.stop();
    };
  }, [viewId, workspaceId, blockId]);

  useEffect(() => {
    if (state === 'idle') return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [state]);

  const start = async (source: MeetingAudioSource) => {
    if (session.current || !transcriptBlockId || !consentConfirmed) return;
    const localConfig = provider === 'local' ? readLocalMeetingASRConfig() : null;

    if (provider === 'local' && !localConfig) {
      setChoosing(false);
      setError(t('document.aiMeeting.recordingErrors.localServiceUnavailable'));
      setSettingsOpen(true);
      return;
    }
    const attempt = ++attemptRef.current;
    const isCurrent = () => attemptRef.current === attempt;
    let hasTranscript = false;

    setError('');
    setQuotaExceeded(false);
    setChoosing(false);
    const transcriptTurns = new Map<number, string>();
    // Final socket messages may arrive after the React editor unmounts. Write
    // directly to its retained collab instead of depending on Slate selection.
    const updateMeeting = (data: Partial<AIMeetingBlockData>) => {
      if (!isCurrent()) return;
      const block = getBlock(blockId, editor.sharedRoot);

      if (block)
        block.set(
          YjsEditorKey.block_data,
          JSON.stringify({ ...dataStringTOJson(block.get(YjsEditorKey.block_data)), ...data })
        );
    };

    const onError = (failure: unknown) => {
      if (!mounted.current || !isCurrent()) return;
      if (failure instanceof DOMException && failure.name === 'AbortError') return;
      setQuotaExceeded(
        (failure instanceof MeetingRecordingError && failure.code === 'quotaExceeded') ||
          isAPIErrorCode(failure, ERROR_CODE.AI_MEETING_TRANSCRIPTION_LIMIT_EXCEEDED)
      );
      setError(
        failure instanceof MeetingRecordingError
          ? t(`document.aiMeeting.recordingErrors.${failure.code}`)
          : getErrorMessage(failure, t('document.aiMeeting.recordingFailed'))
      );
    };

    const callbacks: MeetingTranscriptionCallbacks = {
      onState: (next) => {
        if (!isCurrent()) return;
        if (next === 'recording' || next === 'idle' || next === 'stopping')
          updateMeeting({
            recording_state: next === 'recording' ? 'recording' : 'idle',
            auto_start_recording: false,
            transcription_type: provider === 'local' ? 'localModel' : 'workspaceAI',
            recording_provider: provider === 'local' ? 'localModel' : 'workspaceAI',
          });
        if (!mounted.current) return;
        setState(next);
        if (next === 'recording' && consentMode === 'announcement' && !announcementPlayed.current) {
          announcementPlayed.current = true;
          if (typeof window.speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined') {
            const notice = new SpeechSynthesisUtterance(t('meetings.consentAnnouncement'));
            notice.lang = i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US';
            window.speechSynthesis.speak(notice);
          }
        }
        if (next === 'idle') {
          session.current = undefined;
          setConsentConfirmed(false);
          announcementPlayed.current = false;
          if (hasTranscript)
            setTimeout(() => {
              if (mounted.current && isCurrent()) finished.current();
            }, 0);
        }
      },
      onPartial: (text) => {
        if (mounted.current && isCurrent()) setPartial(text);
      },
      onTranscript: (text, turnOrder) => {
        if (!isCurrent()) return;
        const root = editor.sharedRoot;
        const block = getBlock(transcriptBlockId, root);

        if (!block) return;
        const existingId = turnOrder === undefined ? undefined : transcriptTurns.get(turnOrder);
        const doc = assertDocExists(root);

        if (existingId) {
          const existing = getBlock(existingId, root);

          if (!existing) return;
          const content = getText(existing.get(YjsEditorKey.block_external_id), root);

          doc.transact(() => {
            content.delete(0, content.length);
            content.insert(0, text);
          });
          return;
        }

        const children = getChildrenArray(block.get(YjsEditorKey.block_children), root);
        const paragraph = {
          type: BlockType.Paragraph,
          data: {},
          children: [{ type: YjsEditorKey.text, children: [{ text }] }],
        } as unknown as Element;

        doc.transact(() => {
          const [id] = slateContentInsertToYData(transcriptBlockId, children.length, [paragraph], doc);

          if (turnOrder !== undefined) transcriptTurns.set(turnOrder, id);
          updateMeeting({ show_notes_directly: false });
        });
        hasTranscript = true;
      },
      onError,
      onPendingDuration: (seconds) => {
        updateMeeting({ pending_billing_duration: seconds });
      },
    };

    const recording = provider === 'local'
      ? new LocalModelMeetingTranscription(
        localConfig!,
        callbacks,
        readLocalMeetingASRLanguage(i18n.resolvedLanguage ?? i18n.language) === 'fa' ? 'fa' : undefined
      )
      : new MeetingTranscription(workspaceId, callbacks);

    session.current = recording;
    try {
      if (recording instanceof LocalModelMeetingTranscription) await recording.start(source);
      else await recording.start(source, pendingDuration);
    } catch (failure) {
      // A cancelled permission/token request may settle after another start.
      if (!isCurrent()) return;
      onError(failure);
      session.current = undefined;
      if (mounted.current) setState('idle');
    }
  };

  return (
    <div className='mt-3 flex flex-col gap-2 text-sm' contentEditable={false}>
      {state === 'idle' ? (
        <div className='flex flex-wrap items-center gap-2'>
          <Button
            className='self-start'
            disabled={!transcriptBlockId || !consentConfirmed}
            onClick={() => setChoosing((current) => !current)}
          >
            {t('document.aiMeeting.startTranscribing')}
          </Button>
          <Button type='button' variant='ghost' size='icon' aria-label={t('meetings.settings.open')} title={t('meetings.settings.open')}
            onClick={() => setSettingsOpen(true)}>
            <Settings2 className='h-4 w-4' aria-hidden='true' />
          </Button>
        </div>
      ) : (
        <div className='flex items-center gap-3'>
          <span role='status'>{t(`document.aiMeeting.recordingState.${state}`)}</span>
          <Button variant='outline' disabled={state === 'stopping'} onClick={() => void session.current?.stop()}>
            {t('document.aiMeeting.stopTranscribing')}
          </Button>
        </div>
      )}
      {state === 'idle' && provider === 'local' && !localASRReady && (
        <div role='status' className='flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-primary p-3'>
          <p className='text-sm text-text-secondary'>{t('meetings.configureLocalModel')}</p>
          <Button type='button' size='sm' variant='outline' onClick={() => setSettingsOpen(true)}>
            {t('meetings.settings.open')}
          </Button>
        </div>
      )}
      {state === 'idle' && (
        <section className='rounded-lg border border-border-primary bg-surface-container-layer-01 p-3' aria-labelledby={`${blockId}-consent-title`}>
          <h3 id={`${blockId}-consent-title`} className='text-sm font-semibold text-text-primary'>{t('meetings.consentTitle')}</h3>
          <p className='mt-1 text-sm leading-6 text-text-secondary'>{t('meetings.consentDescription')}</p>
          <p className='mt-1 text-xs leading-5 text-text-secondary'>{t('meetings.workspaceSummaryNotice')}</p>
          <div className='mt-3 flex flex-wrap gap-2'>
            <Button type='button' size='sm' variant={consentMode === 'manual' ? 'default' : 'outline'} aria-pressed={consentMode === 'manual'}
              onClick={() => { setConsentMode('manual'); saveMeetingConsentMode('manual'); }}>
              {t('meetings.consentManual')}
            </Button>
            <Button type='button' size='sm' variant={consentMode === 'announcement' ? 'default' : 'outline'} aria-pressed={consentMode === 'announcement'}
              onClick={() => { setConsentMode('announcement'); saveMeetingConsentMode('announcement'); }}>
              <Volume2 className='me-1 h-4 w-4' aria-hidden='true' />{t('meetings.consentAnnouncementChoice')}
            </Button>
          </div>
          {consentMode === 'announcement' && <p className='mt-2 text-xs leading-5 text-text-secondary'>{t('meetings.announcementCaveat')}</p>}
          <label className='mt-3 flex cursor-pointer items-start gap-2 text-sm text-text-secondary'>
            <input type='checkbox' className='mt-1 accent-current' checked={consentConfirmed} onChange={(event) => setConsentConfirmed(event.target.checked)} />
            <span>{t('meetings.consentConfirmation')}</span>
          </label>
        </section>
      )}
      {choosing && (
        <div className='rounded-lg border border-border-primary p-3'>
          <p className='mb-3 text-text-secondary'>{t('document.aiMeeting.audioSourceHint')}</p>
          <div className='flex flex-wrap gap-2'>
            <Button onClick={() => void start('meeting')}>{t('document.aiMeeting.meetingAudio')}</Button>
            <Button variant='outline' onClick={() => void start('microphone')}>
              {t('document.aiMeeting.microphoneOnly')}
            </Button>
            <Button variant='ghost' onClick={() => setChoosing(false)}>
              {t('button.cancel')}
            </Button>
          </div>
        </div>
      )}
      {partial && (
        <p aria-live='polite' className='text-text-secondary'>
          {partial}
        </p>
      )}
      {error && (
        <p role='alert' className='text-text-error'>
          {quotaMessage}
        </p>
      )}
      <MeetingSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onSaved={() => {
          const nextProvider = readMeetingTranscriptionProvider();

          setProvider(nextProvider);
          onProviderChange?.(nextProvider);
          setError('');
        }}
      />
    </div>
  );
}
