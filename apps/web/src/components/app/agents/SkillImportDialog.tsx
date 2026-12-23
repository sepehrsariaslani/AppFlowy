// Form interaction adapted from OpenMausBot src/components/skills-finder/FinderQuickPrompt.tsx.
// Apache-2.0, Copyright 2026 Supamaus Software Private Limited and OpenMausBot contributors.
// See apps/web/src/app/agent-studio/licenses/openmausbot/{LICENSE,NOTICE}.
import { BookOpen, FileText, Link2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import { agentApi, type Named, saveItem } from './api';
import { useAgentTranslation } from './i18n';
import { fetchSkill, parseSkill, SkillImportError, skillFileLimit, type SkillDraft } from './skill-import';

const inputClass = 'min-h-10 w-full rounded-md border border-border-primary bg-background-primary px-3 py-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick';

export function SkillImportDialog({ workspace, open, onOpenChange, onImported, initialText = '' }: {
  workspace: string; open: boolean; onOpenChange: (open: boolean) => void; onImported: (skill: Named) => void; initialText?: string;
}) {
  const { t, i18n } = useAgentTranslation();
  const [source, setSource] = useState<'paste' | 'file' | 'link'>('paste');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File>();
  const [draft, setDraft] = useState<SkillDraft>();
  const [existing, setExisting] = useState<Named>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController>();
  const operation = useRef(0);

  useEffect(() => {
    if (open) { setText(initialText); return; }
    operation.current += 1;
    controller.current?.abort();
    setSource('paste'); setText(''); setFile(undefined); setDraft(undefined);
    setExisting(undefined); setError(''); setBusy(false);
  }, [open, initialText]);
  useEffect(() => () => controller.current?.abort(), []);

  const preview = async () => {
    const current = ++operation.current;
    const abort = new AbortController();
    controller.current?.abort(); controller.current = abort;
    const timeout = setTimeout(() => abort.abort(), 15000);

    setBusy(true); setError('');
    try {
      let result: SkillDraft;

      if (source === 'link') result = await fetchSkill(text, abort.signal);
      else if (source === 'file') {
        if (!file || !/\.md$/i.test(file.name)) throw new SkillImportError('format');
        if (file.size > skillFileLimit) throw new SkillImportError('size');
        result = parseSkill(await file.text(), file.name.replace(/\.md$/i, ''));
      } else result = parseSkill(text, t('agentChatExperience.newSkillName'));
      const skills = await agentApi<Named[]>(workspace, 'skill-library/lookup?name=' + encodeURIComponent(result.name), 'GET', undefined, abort.signal);
      const match = skills.filter(item => item.data.name.toLocaleLowerCase() === result.name.toLocaleLowerCase());

      if (current !== operation.current) return;
      if (match.length > 1) { setError('duplicate'); return; }
      setDraft(result); setExisting(match[0]);
    } catch (cause) {
      if (current === operation.current) setError(cause instanceof SkillImportError ? cause.code : 'fetch');
    } finally {
      clearTimeout(timeout);
      if (current === operation.current) setBusy(false);
    }
  };

  const save = async () => {
    if (!draft || !draft.name.trim() || !draft.instructions.trim()) return;
    setBusy(true); setError('');
    try {
      // Recheck names after editing. Only the version explicitly reviewed may be updated.
      const skills = await agentApi<Named[]>(workspace, 'skill-library/lookup?name=' + encodeURIComponent(draft.name.trim()));
      const matches = skills.filter(item => item.data.name.toLocaleLowerCase() === draft.name.trim().toLocaleLowerCase());

      if (matches.length > 1 || (matches[0]?.id ?? '') !== (existing?.id ?? '') ||
        matches[0]?.version !== existing?.version) {
        setExisting(matches.length === 1 ? matches[0] : undefined);
        setError('changed');
        return;
      }
      const result = await saveItem<Named['data']>(workspace, 'skill', { ...draft, ...(existing?.data.category ? { category: existing.data.category } : {}) }, existing);

      onImported(result); onOpenChange(false);
    } catch { setError('save'); } finally { setBusy(false); }
  };

  const changeDraft = (field: keyof SkillDraft, value: string) => {
    setDraft(old => old && ({ ...old, [field]: value }));
    if (field === 'name' && existing && value.trim().toLocaleLowerCase() !== existing.data.name.toLocaleLowerCase())
      setExisting(undefined);
    setError('');
  };
  const errorText = error ? t('agentChatExperience.importError.' + error) : '';

  return <Dialog open={open} onOpenChange={value => { if (!busy) onOpenChange(value); }}>
    <DialogContent dir={i18n.dir()} className='max-h-[85dvh] w-full overflow-y-auto sm:max-w-xl'>
      <DialogHeader>
        <DialogTitle>{t('agentChatExperience.importTitle')}</DialogTitle>
        <DialogDescription>{t('agentChatExperience.importHelp')}</DialogDescription>
      </DialogHeader>
      {!draft ? <div className='flex flex-col gap-3'>
        <div className='flex flex-wrap gap-2'>
          {([['paste', FileText], ['file', Upload], ['link', Link2]] as const).map(([key, Icon]) =>
            <Button key={key} type='button' variant={source === key ? 'outline' : 'ghost'} size='sm'
              aria-pressed={source === key} disabled={busy} onClick={() => { setSource(key); setText(''); setFile(undefined); setError(''); }}>
              <Icon size={16} aria-hidden='true' />{t('agentChatExperience.source.' + key)}
            </Button>)}
        </div>
        {source === 'paste' ? <label className='flex flex-col gap-1 text-sm'>
          {t('agentChatExperience.skillText')}
          <textarea className={inputClass} rows={7} dir='auto' value={text} onChange={event => setText(event.target.value)} />
        </label> : source === 'file' ? <label className='flex flex-col gap-1 text-sm'>
          {t('agentChatExperience.skillFile')}
          <input type='file' accept='.md,text/markdown,text/plain' onChange={event => setFile(event.target.files?.[0])} />
        </label> : <label className='flex flex-col gap-1 text-sm'>
          {t('agentChatExperience.skillLink')}
          <Input size='md' type='url' dir='ltr' value={text} placeholder='https://github.com/…/SKILL.md'
            onChange={event => setText(event.target.value)} />
        </label>}
        <Button type='button' disabled={busy || (source === 'file' ? !file : !text.trim())} onClick={() => void preview()}>
          {t(busy ? 'agentStudio.loading' : 'agentChatExperience.preview')}
        </Button>
      </div> : <div className='flex flex-col gap-3'>
        <div className='flex items-center gap-2 text-sm font-medium'><BookOpen size={16} aria-hidden='true' />{t('agentChatExperience.reviewSkill')}</div>
        <p className='text-sm text-text-secondary'>{t('agentChatExperience.skillWarning')}</p>
        <label className='flex flex-col gap-1 text-sm'>{t('agentStudio.name')}
          <Input size='md' dir='auto' maxLength={160} value={draft.name} onChange={event => changeDraft('name', event.target.value)} />
        </label>
        <label className='flex flex-col gap-1 text-sm'>{t('agentStudio.description')}
          <Input size='md' dir='auto' maxLength={2000} value={draft.description} onChange={event => changeDraft('description', event.target.value)} />
        </label>
        <label className='flex flex-col gap-1 text-sm'>{t('agentStudio.instructions')}
          <textarea className={inputClass} dir='auto' rows={8} maxLength={20000} value={draft.instructions}
            onChange={event => changeDraft('instructions', event.target.value)} />
        </label>
        {existing && <div className='text-sm text-text-secondary'>
          <p>{t('agentChatExperience.updateWarning')}</p>
          <details className='mt-1'><summary className='cursor-pointer'>{t('agentChatExperience.currentSkill')}</summary>
            <p className='whitespace-pre-wrap' dir='auto'>{existing.data.description}</p>
            <pre className='whitespace-pre-wrap font-sans' dir='auto'>{existing.data.instructions}</pre>
          </details>
        </div>}
        <div className='flex flex-wrap gap-2'>
          <Button type='button' disabled={busy || !draft.name.trim() || !draft.instructions.trim()} onClick={() => void save()}>
            {t(existing ? 'agentChatExperience.updateSkill' : 'agentChatExperience.addSkill')}
          </Button>
          <Button type='button' variant='outline' disabled={busy} onClick={() => { setDraft(undefined); setExisting(undefined); setError(''); }}>
            {t('agentChatExperience.back')}
          </Button>
        </div>
      </div>}
      {errorText && <p role='alert' className='text-sm text-text-error'>{errorText}</p>}
      <Button type='button' variant='ghost' disabled={busy} onClick={() => onOpenChange(false)}>{t('agentChatExperience.close')}</Button>
    </DialogContent>
  </Dialog>;
}
