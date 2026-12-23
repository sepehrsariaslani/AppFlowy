import { Database, Upload } from 'lucide-react';
import { useState } from 'react';

import { useToView } from '@/components/app/app.hooks';
import { Button } from '@/components/ui/button';

import { AgentError, agentApi } from './api';
import { useAgentTranslation } from './i18n';
import { SkillImportDialog } from './SkillImportDialog';

export function SkillLibrary({ workspace, onChanged }: { workspace: string; onChanged: () => void }) {
  const { t, i18n } = useAgentTranslation();
  const toView = useToView();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  const open = async () => {
    setBusy(true); setError('');
    try {
      const locale = i18n.language.startsWith('fa') ? 'fa' : 'en';
      const result = await agentApi<{ viewId: string }>(workspace, 'skill-library/native', 'POST', { locale });

      await toView(result.viewId);
      onChanged();
    } catch (cause) {
      setError(cause instanceof AgentError ? cause.code : 'unavailable');
    } finally { setBusy(false); }
  };

  return <section dir={i18n.dir()} className='flex min-w-0 flex-col gap-3 text-text-primary' aria-label={t('skillLibrary.title')}>
    <p className='text-sm text-text-secondary'>{t('skillLibrary.nativeHelp')}</p>
    <div className='flex flex-wrap gap-2'>
      <Button type='button' disabled={busy} onClick={() => void open()}>
        <Database size={16} aria-hidden='true' />{t(busy ? 'skillLibrary.nativeOpening' : 'skillLibrary.nativeOpen')}
      </Button>
      <Button type='button' variant='outline' disabled={busy} onClick={() => setImportOpen(true)}>
        <Upload size={16} aria-hidden='true' />{t('agentChatExperience.importTitle')}
      </Button>
    </div>
    {error && <p role='alert' className='text-sm text-text-error'>
      {t('skillLibrary.' + error, { defaultValue: t('skillLibrary.failed') })}
    </p>}
    <SkillImportDialog workspace={workspace} open={importOpen} onOpenChange={setImportOpen} onImported={onChanged} />
  </section>;
}
