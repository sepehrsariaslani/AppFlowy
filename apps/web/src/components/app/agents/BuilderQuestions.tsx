import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type BuilderQuestion = { question:string; options:string[] };

export function BuilderQuestions({ questions, disabled, onAnswer }: {
  questions:BuilderQuestion[]; disabled:boolean; onAnswer:(answer:string)=>Promise<boolean>;
}) {
  const { t }=useTranslation();
  const id=useId();
  const [index,setIndex]=useState(0), [selected,setSelected]=useState(''), [custom,setCustom]=useState('');
  const [answers,setAnswers]=useState<string[]>([]), [sending,setSending]=useState(false);
  const question=questions[index];
  if (!question) return null;
  const answer=selected==='custom' ? custom.trim() : selected==='' ? '' : question.options[Number(selected)] ?? '';
  const submit=async () => {
    if (!answer || disabled || sending) return;
    const next=[...answers,answer];
    if (index<questions.length-1) {
      setAnswers(next);setIndex(index+1);setSelected('');setCustom('');return;
    }
    setSending(true);
    try {
      await onAnswer(questions.map((q,i)=>q.question+' '+next[i]).join('\n'));
    } finally {setSending(false);}
  };
  return <form className='flex flex-col gap-3 rounded-lg border border-border-primary p-3'
    onSubmit={event=>{event.preventDefault();void submit();}}>
    <fieldset className='flex flex-col gap-2' disabled={disabled || sending}>
      <legend className='mb-2 text-sm font-medium'>{question.question}</legend>
      {question.options.map((option,i)=><label key={option} className='flex min-h-10 items-center gap-2 rounded-md border border-border-primary px-3 text-sm'>
        <input type='radio' name={id} checked={selected===String(i)} onChange={()=>setSelected(String(i))} />
        {option}
      </label>)}
      <label className='flex min-h-10 items-center gap-2 text-sm'>
        <input type='radio' name={id} checked={selected==='custom'} onChange={()=>setSelected('custom')} />
        {t('workerRecovery.other')}
      </label>
      <Input aria-label={t('workerRecovery.writeAnswer')} placeholder={t('workerRecovery.writeAnswer')}
        value={custom} maxLength={1000} onFocus={()=>setSelected('custom')}
        onChange={event=>{setSelected('custom');setCustom(event.target.value);}} />
    </fieldset>
    <Button type='submit' disabled={!answer || disabled || sending}>
      {t(index<questions.length-1 ? 'workerRecovery.next' : 'workerRecovery.submit')}
    </Button>
  </form>;
}
