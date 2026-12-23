import { SmilePlus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { useAgentTranslation } from './i18n';

const reactions = [
  ['👍','like'],['❤️','love'],['🎉','celebrate'],['💡','idea'],['👀','watch'],
] as const;
export type ReactionRole = 'user' | 'assistant';
export type ReactToMessage = (id:string, role:ReactionRole, reaction:string, active:boolean) => Promise<boolean>;

export function ChatReactions({ selected = [], onReact }: {
  selected?:string[]; onReact:(reaction:string, active:boolean) => Promise<boolean>;
}) {
  const { t,i18n } = useAgentTranslation();
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const choose=async (reaction:string) => {
    if (busy) return;
    setBusy(true);
    try { if (await onReact(reaction,!selected.includes(reaction))) setOpen(false); }
    finally { setBusy(false); }
  };
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button type='button' variant='ghost' size='icon-lg'
      aria-label={t('agentHistory.react')} title={t('agentHistory.react')}>
      <SmilePlus size={17} aria-hidden='true' /></Button></PopoverTrigger>
    <PopoverContent dir={i18n.dir()} className='flex w-auto gap-1 p-1' align='start'>
      {reactions.map(([emoji,key]) => <Button key={key} type='button' variant='ghost' size='icon-lg' disabled={busy}
        aria-label={t('agentHistory.reaction_' + key)} aria-pressed={selected.includes(emoji)}
        className={selected.includes(emoji) ? 'bg-fill-content-hover' : ''} onClick={() => void choose(emoji)}>{emoji}</Button>)}
    </PopoverContent>
    {selected.length>0 && <span aria-hidden='true' className='text-xs'>{selected.join(' ')}</span>}
  </Popover>;
}
