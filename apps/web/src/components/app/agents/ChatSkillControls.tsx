import { BookOpen, Plus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import type { Named } from './api';
import { useAgentTranslation } from './i18n';
import { SkillImportDialog } from './SkillImportDialog';

export function ChatSkillControls({ workspace, skills, selected, disabled, onChange, onImported }: {
  workspace: string; skills: Named[]; selected: Named[]; disabled: boolean;
  onChange: (skills: Named[]) => void; onImported: (skill: Named) => void;
}) {
  const { t, i18n } = useAgentTranslation();
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [query, setQuery] = useState('');
  const filtered = skills.filter(skill => (skill.data.name + ' ' + (skill.data.description ?? ''))
    .toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  return <>
    <Button type='button' variant='ghost' size='icon' className='h-10 min-h-10 w-10 min-w-10 shrink-0 rounded-full'
      disabled={disabled} title={t('agentStudio.skills')} aria-label={t('agentStudio.skills')} onClick={() => { setQuery(''); setOpen(true); }}>
      <BookOpen size={16} aria-hidden='true' />
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir={i18n.dir()} className='max-h-[85dvh] overflow-y-auto'>
        <DialogHeader>
          <DialogTitle>{t('agentStudio.skills')}</DialogTitle>
          <DialogDescription>{t('agentChatExperience.selectSkillsHelp')}</DialogDescription>
        </DialogHeader>
        <Input size='md' dir='auto' value={query} aria-label={t('agentChatExperience.searchSkills')}
          placeholder={t('agentChatExperience.searchSkills')} onChange={event => setQuery(event.target.value)} />
        <div className='flex max-h-72 flex-col gap-1 overflow-y-auto'>
          {filtered.length ? filtered.map(skill => {
            const checked = selected.some(item => item.id === skill.id);

            return <label key={skill.id} className='flex min-h-11 items-center gap-3 rounded-md px-2 py-2 hover:bg-fill-content-hover'>
              <input type='checkbox' checked={checked} disabled={!checked && selected.length >= 5}
                onChange={() => onChange(checked ? selected.filter(item => item.id !== skill.id) : [...selected, skill])} />
              <span className='min-w-0'>
                <span className='block text-sm font-medium' dir='auto'>{skill.data.name}</span>
                {skill.data.description && <span className='block text-xs text-text-secondary' dir='auto'>{skill.data.description}</span>}
              </span>
            </label>;
          }) : <p className='p-2 text-sm text-text-secondary'>{t('agentChatExperience.noSkills')}</p>}
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button type='button' variant='outline' disabled={selected.length >= 5} onClick={() => { setOpen(false); setImportOpen(true); }}>
            <Plus size={16} aria-hidden='true' />{t('agentChatExperience.importTitle')}
          </Button>
          <Button type='button' onClick={() => setOpen(false)}>{t('agentChatExperience.done')}</Button>
        </div>
      </DialogContent>
    </Dialog>
    <SkillImportDialog workspace={workspace} open={importOpen} onOpenChange={setImportOpen} onImported={onImported} />
  </>;
}
