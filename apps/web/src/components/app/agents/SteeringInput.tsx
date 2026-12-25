import { useId, useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';

import { Button } from '@/components/ui/button';

import { useAgentTranslation } from './i18n';

export function SteeringInput({ onSteer }: { onSteer: (text: string, messageId: string) => Promise<boolean> }) {
  const { t } = useAgentTranslation();
  const id = useId();
  const [text,setText] = useState('');
  const [sending,setSending] = useState(false);
  const [sent,setSent] = useState(false);
  const attempt = useRef<{ text: string; id: string }>();
  const submit = async () => {
    const value=text.trim();

    if (!value || sending) return;
    if (attempt.current?.text!==value) attempt.current={text:value,id:uuid()};
    setSending(true); setSent(false);
    try {
      if (await onSteer(value,attempt.current.id)) {
        setText(''); setSent(true); attempt.current=undefined;
      }
    } finally { setSending(false); }
  };

  return <div className='flex flex-col gap-2 px-4 py-3'>
    <label className='text-sm font-medium text-text-primary' htmlFor={id}>{t('agentStudio.steering')}</label>
    <textarea id={id} dir='auto' className='min-h-10 w-full rounded-md border border-border-primary bg-background-primary px-3 py-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
      maxLength={4000} value={text} placeholder={t('agentStudio.steeringPlaceholder')}
      onChange={event => { setText(event.target.value); setSent(false); }} />
    <Button type='button' disabled={!text.trim() || sending} onClick={() => void submit()}>{t('agentStudio.sendSteering')}</Button>
    <span role='status' className='text-xs text-text-secondary'>{sent ? t('agentStudio.steeringQueued') : t('agentStudio.steeringHelp')}</span>
  </div>;
}
