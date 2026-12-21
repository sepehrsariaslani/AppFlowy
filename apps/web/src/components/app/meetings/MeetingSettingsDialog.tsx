import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  checkLocalMeetingASR,
  DEFAULT_LOCAL_MEETING_ASR_ORIGIN,
  readLocalMeetingASRConfig,
  readLocalMeetingASRLanguage,
  readMeetingTranscriptionProvider,
  saveLocalMeetingASRConfig,
  saveLocalMeetingASRLanguage,
  saveMeetingTranscriptionProvider,
  type LocalASRModel,
  type LocalMeetingASRLanguage,
  type MeetingTranscriptionProvider,
} from '@/application/integrations/local-meeting-asr';
import { ChatGPTModelSelector, getChatGPTModelSelectorLabels } from '@/components/app/agents/ChatGPTModelSelector';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export function MeetingSettingsDialog({
  open,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const interfaceLanguage = i18n.resolvedLanguage ?? i18n.language;
  const [provider, setProvider] = useState<MeetingTranscriptionProvider>(readMeetingTranscriptionProvider);
  const [origin, setOrigin] = useState(DEFAULT_LOCAL_MEETING_ASR_ORIGIN);
  const [token, setToken] = useState('');
  const [modelId, setModelId] = useState('');
  const [language, setLanguage] = useState<LocalMeetingASRLanguage>(() =>
    readLocalMeetingASRLanguage(interfaceLanguage)
  );
  const [modelName, setModelName] = useState('');
  const [models, setModels] = useState<LocalASRModel[]>([]);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const config = readLocalMeetingASRConfig();

    setProvider(readMeetingTranscriptionProvider());
    setOrigin(config?.origin ?? DEFAULT_LOCAL_MEETING_ASR_ORIGIN);
    setToken(config?.token ?? '');
    setModelId(config?.modelId ?? '');
    setLanguage(readLocalMeetingASRLanguage(interfaceLanguage));
    setModelName('');
    setModels([]);
    setError('');
  }, [interfaceLanguage, open]);

  const check = async () => {
    setChecking(true);
    setError('');
    try {
      const status = await checkLocalMeetingASR({ origin, token, modelId });

      setModels(status.models);
      setModelId(status.modelId);
      setModelName(status.modelName);
    } catch (failure) {
      setModelName('');
      const code = failure instanceof Error ? failure.message : 'connection-failed';

      setError(t(`meetings.settings.errors.${code}`, { defaultValue: t('meetings.settings.errors.connection-failed') }));
    } finally {
      setChecking(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      if (provider === 'local') {
        const status = await checkLocalMeetingASR({ origin, token, modelId });

        saveLocalMeetingASRConfig({ origin, token, modelId: status.modelId });
        saveLocalMeetingASRLanguage(language);
        setModels(status.models);
        setModelId(status.modelId);
        setModelName(status.modelName);
      }

      saveMeetingTranscriptionProvider(provider);

      onOpenChange(false);
      onSaved?.();
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : 'connection-failed';

      setError(t(`meetings.settings.errors.${code}`, { defaultValue: t('meetings.settings.errors.connection-failed') }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-w-lg'>
        <DialogHeader>
          <DialogTitle>{t('meetings.settings.title')}</DialogTitle>
          <DialogDescription>{t('meetings.settings.description')}</DialogDescription>
        </DialogHeader>
        <fieldset className='flex flex-col gap-2'>
          <legend className='mb-2 text-sm font-medium text-text-primary'>{t('meetings.settings.transcriptionSource')}</legend>
          <Button type='button' variant={provider === 'local' ? 'default' : 'outline'} aria-pressed={provider === 'local'}
            onClick={() => { setProvider('local'); setError(''); }}>
            {t('meetings.settings.localModel')}
          </Button>
          <Button type='button' variant={provider === 'workspace' ? 'default' : 'outline'} aria-pressed={provider === 'workspace'}
            onClick={() => { setProvider('workspace'); setError(''); }}>
            {t('meetings.settings.workspaceAI')}
          </Button>
        </fieldset>
        {provider === 'local' && (
          <div className='flex flex-col gap-3 rounded-lg border border-border-primary p-3'>
            <label className='flex flex-col gap-1 text-sm text-text-secondary'>
              {t('meetings.settings.localAddress')}
              <Input value={origin} onChange={(event) => { setOrigin(event.target.value); setModelName(''); }} placeholder={DEFAULT_LOCAL_MEETING_ASR_ORIGIN} dir='ltr' />
            </label>
            <label className='flex flex-col gap-1 text-sm text-text-secondary'>
              {t('meetings.settings.localToken')}
              <Input value={token} onChange={(event) => { setToken(event.target.value); setModelName(''); }} type='password' autoComplete='off' dir='ltr' />
            </label>
            {models.length > 1 && (
              <div className='flex flex-col gap-1 text-sm text-text-secondary'>
                <span>{t('meetings.settings.model')}</span>
                <ChatGPTModelSelector
                  modelName={models.find((model) => model.id === modelId)?.name ?? modelName ?? modelId}
                  modelOptions={models.map((model) => ({ value: model.id, label: model.name }))}
                  effortOptions={[]}
                  selectedModel={modelId}
                  selectedEffort=''
                  labels={{ ...getChatGPTModelSelectorLabels(t), model: t('meetings.settings.model'), dialog: t('meetings.settings.model') }}
                  disabled={checking || saving}
                  dir={i18n.dir()}
                  modelOnly
                  modelStatus='ready'
                  onModelChange={(value) => {
                    setModelId(value);
                    setModelName(models.find((model) => model.id === value)?.name ?? '');
                  }}
                  onEffortChange={() => undefined}
                  className='w-full max-w-[320px] align-middle'
                  testId='meeting-asr-model'
                />
              </div>
            )}
            <label className='flex flex-col gap-1 text-sm text-text-secondary'>
              {t('meetings.settings.language')}
              <select className='h-10 rounded-md border border-border-primary bg-bg-body px-3 text-text-primary'
                value={language} onChange={(event) => setLanguage(event.target.value as LocalMeetingASRLanguage)}>
                <option value='auto'>{t('meetings.settings.languageAuto')}</option>
                <option value='fa'>{t('meetings.settings.languagePersian')}</option>
              </select>
            </label>
            <p className='text-xs leading-5 text-text-secondary'>{t('meetings.settings.localOnly')}</p>
            <div className='flex flex-wrap items-center gap-2'>
              <Button type='button' variant='outline' disabled={checking || saving || !token.trim()} onClick={() => void check()}>
                {checking ? t('meetings.settings.checking') : t('meetings.settings.testConnection')}
              </Button>
              {modelName && <span role='status' className='text-xs text-text-success'>{t('meetings.settings.connectedModel', { model: modelName })}</span>}
            </div>
          </div>
        )}
        {error && <p role='alert' className='text-sm text-text-error'>{error}</p>}
        <div className='flex justify-end gap-2'>
          <Button type='button' variant='outline' disabled={saving} onClick={() => onOpenChange(false)}>{t('button.cancel')}</Button>
          <Button type='button' disabled={saving || (provider === 'local' && (!token.trim() || !modelName))} onClick={() => void save()}>
            {saving ? t('meetings.settings.saving') : t('meetings.settings.save')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
