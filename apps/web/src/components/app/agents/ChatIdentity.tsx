import { BookOpen, Bot, MessageSquare, Settings2, Wrench } from 'lucide-react';

import { Button } from '@/components/ui/button';

import type { Agent } from './api';
import { useAgentTranslation } from './i18n';

export function ChatIdentity({ agent, onEdit }: { agent?: Agent; onEdit?: () => void }) {
  const { t } = useAgentTranslation();
  const Icon = agent ? Bot : MessageSquare;

  return <section className='flex shrink-0 items-center gap-3 border-b border-border-primary px-4 py-3 md:px-6'>
    <div aria-hidden='true' className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border-primary bg-fill-content text-text-primary'>
      <Icon size={22} />
    </div>
    <div className='min-w-0 flex-1'>
      {agent && <p className='text-xs font-medium text-text-secondary'>{t('agentChatExperience.agentMode')}</p>}
      {agent ? <>
        <h2 className='truncate text-base font-semibold' dir='auto'>{agent.data.name}</h2>
        {agent.data.description && <p className='text-sm text-text-secondary' dir='auto'>{agent.data.description}</p>}
        <div className='mt-1 flex flex-wrap gap-3 text-xs text-text-secondary'>
          <span className='inline-flex items-center gap-1'><BookOpen size={14} aria-hidden='true' />{t('agentStudio.skills')}: {agent.data.skills.length}</span>
          <span className='inline-flex items-center gap-1'><Wrench size={14} aria-hidden='true' />
            {t('agentChatExperience.tools')}: {agent.data.allTools ? t('agentChatExperience.allTools') : agent.data.tools.length}
          </span>
        </div>
      </> : <h2 className='text-base font-semibold'>{t('agentChatExperience.normalMode')}</h2>}
    </div>
    {agent && onEdit && <Button type='button' variant='ghost' size='icon' title={t('agentStudio.editAgent')}
      aria-label={t('agentStudio.editAgent')} onClick={onEdit}><Settings2 size={18} aria-hidden='true' /></Button>}
  </section>;
}
