import { ArrowUpRight, Blocks, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';

import { SettingsPanelShell, SettingsSection } from './billing/SettingsPanelShell';

interface WorkerSettingsPanelProps {
  workspaceId: string;
  onManageAIAccount: () => void;
}

export function WorkerSettingsPanel({ workspaceId, onManageAIAccount }: WorkerSettingsPanelProps) {
  const { t } = useTranslation();
  const studioSearch = new URLSearchParams({ agents: 'agents', workerStudio: '1' });
  const studioUrl = `/app/${encodeURIComponent(workspaceId)}?${studioSearch.toString()}`;

  return (
    <SettingsPanelShell title={t('workerSettings.title')} testId='worker-settings-panel'>
      <SettingsSection title={t('workerSettings.studioTitle')}>
        <p className='max-w-2xl text-sm leading-6 text-text-secondary'>{t('workerSettings.studioDescription')}</p>
        <div>
          <Button asChild>
            <a href={studioUrl} target='_blank' rel='noopener noreferrer'>
              <Blocks aria-hidden='true' className='h-4 w-4' />
              {t('workerSettings.openStudio')}
              <ArrowUpRight aria-hidden='true' className='h-4 w-4' />
            </a>
          </Button>
        </div>
      </SettingsSection>
      <div className='border-t border-border-primary' />
      <SettingsSection title={t('workerSettings.aiTitle')}>
        <p className='max-w-2xl text-sm leading-6 text-text-secondary'>{t('workerSettings.aiDescription')}</p>
        <div>
          <Button variant='outline' onClick={onManageAIAccount}>
            <Sparkles aria-hidden='true' className='h-4 w-4' />
            {t('workerSettings.manageAIAccount')}
          </Button>
        </div>
      </SettingsSection>
    </SettingsPanelShell>
  );
}
