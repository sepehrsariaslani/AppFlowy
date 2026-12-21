import { BookOpen, FileText, Gamepad2, LayoutDashboard, Presentation, Smartphone } from 'lucide-react';
import { forwardRef, memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Element } from 'slate';
import { useReadOnly, useSlateStatic } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';
import { agentApi } from '@/components/app/agents/api';
import {
  ChatGPTModelSelector,
  getChatGPTModelSelectorLabels,
  type ChatGPTSelectorStatus,
} from '@/components/app/agents/ChatGPTModelSelector';
import { BlockNode, EditorElementProps } from '@/components/editor/editor.type';
import { useEditorContext } from '@/components/editor/EditorContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

import { canEditInteractiveBlock, HtmlEmbedData } from './block-data';
import { extractHtmlResponse, htmlPreviewDocument, MAX_HTML_SIZE } from './html-utils';

type Model = { id: string; name: string };
const presets = [
  ['slides', Presentation], ['dashboard', LayoutDashboard], ['report', FileText],
  ['explainer', BookOpen], ['prototype', Smartphone], ['game', Gamepad2],
] as const;

type Preset = typeof presets[number][0];

export const HtmlEmbed = memo(forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>(
  ({ node, children, ...attributes }, ref) => {
    const { t, i18n } = useTranslation();
    const editor = useSlateStatic() as YjsEditor;
    const { workspaceId } = useEditorContext();
    const readOnly = useReadOnly() || editor.isElementReadOnly(node as unknown as Element);
    const html = (node.data as HtmlEmbedData)?.html || '';
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState('');
    const [original, setOriginal] = useState('');
    const [mode, setMode] = useState<'add' | 'code' | 'ai'>('add');
    const [preset, setPreset] = useState<Preset>();
    const [prompt, setPrompt] = useState('');
    const [models, setModels] = useState<Model[]>([]);
    const [model, setModel] = useState('');
    const [modelStatus, setModelStatus] = useState<ChatGPTSelectorStatus>('loading');
    const [modelsRevision, setModelsRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState(false);
    const abort = useRef<AbortController>();
    const fileInput = useRef<HTMLInputElement>(null);

    useEffect(() => () => abort.current?.abort(), []);
    useEffect(() => {
      if (!open || mode !== 'ai' || !workspaceId) return;
      let active = true;

      setModels([]);
      setModelStatus('loading');
      agentApi<Model[]>(workspaceId, 'models').then((items) => {
        if (!active) return;
        setModels(items);
        setModel((previous) => items.some((item) => item.id === previous) ? previous : items[0]?.id || '');
        setModelStatus(items.length ? 'ready' : 'empty');
      }).catch(() => {
        if (!active) return;
        setModelStatus('error');
        setError('aiUnavailable');
      });
      return () => { active = false; };
    }, [mode, modelsRevision, open, workspaceId]);

    const begin = () => {
      if (readOnly || !canEditInteractiveBlock(editor, node.blockId, BlockType.HtmlEmbedBlock)) return;
      setDraft(html); setOriginal(html); setMode(html ? 'code' : 'add'); setPreset(undefined);
      setError(''); setPrompt(''); setPreview(false); setOpen(true);
    };

    const close = () => {
      abort.current?.abort(); abort.current = undefined;
      setBusy(false); setOpen(false);
    };

    const loadFile = async (file?: File) => {
      if (!file) return;
      if (!/\.html?$/i.test(file.name) || file.size > MAX_HTML_SIZE) { setError('invalidFile'); return; }

      try {
        const value = await file.text();

        if (value.length > MAX_HTML_SIZE) { setError('invalidFile'); return; }

        setDraft(value); setMode('code'); setPreview(false); setError('');
      } catch { setError('invalidFile'); }
    };

    const generate = async () => {
      if (!workspaceId || !model || !prompt.trim() || busy) return;
      const controller = new AbortController();

      abort.current = controller; setBusy(true); setError('');
      try {
        // The account credential stays on the server. No tools are granted to the model.
        const request = preset ? `${t('interactiveBlocks.preset.' + preset)}\n${prompt}`.slice(0, 4000) : prompt;
        const result = await agentApi<{ html: string }>(workspaceId, 'html-generation', 'POST', { model, prompt: request }, controller.signal);

        if (controller.signal.aborted) return;
        const generated = extractHtmlResponse(result.html);

        if (!generated) { setError('invalidOutput'); return; }

        setDraft(generated); setMode('code'); setPreview(true);
      } catch { if (!controller.signal.aborted) setError('aiUnavailable'); }
      finally { if (abort.current === controller) { abort.current = undefined; setBusy(false); } }
    };

    const save = () => {
      if (draft.length > MAX_HTML_SIZE) { setError('invalidFile'); return; }

      const entry = findSlateEntryByBlockId(editor, node.blockId);

      if (!entry || !canEditInteractiveBlock(editor, node.blockId, BlockType.HtmlEmbedBlock)) return;
      if (((entry[0].data as HtmlEmbedData)?.html || '') !== original) { setError('changed'); return; }

      CustomEditor.setBlockData(editor, node.blockId, { html: draft }); close();
    };

    return <div {...attributes} ref={ref} className='relative w-full'>
      <div contentEditable={false} className='my-2 rounded-xl border border-border-primary p-3 text-text-primary'>
        {html ? <iframe title={t('interactiveBlocks.html')} sandbox='allow-scripts' referrerPolicy='no-referrer'
          srcDoc={htmlPreviewDocument(html)} className='min-h-64 w-full rounded-md border border-border-primary bg-surface-primary' /> :
          <div className='flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-primary'>
            <span className='text-sm text-text-secondary'>{t('interactiveBlocks.htmlEmpty')}</span>
            {!readOnly && <Button type='button' variant='outline' onClick={begin}>{t('interactiveBlocks.addHtml')}</Button>}
          </div>}
        {html && !readOnly && <Button type='button' variant='ghost' size='sm' onClick={begin}>{t('interactiveBlocks.editHtml')}</Button>}
        <Dialog open={open} onOpenChange={(value) => { if (!value) close(); }}>
          <DialogContent size='lg' className='overflow-y-auto gap-3'>
            <DialogTitle>{t('interactiveBlocks.html')}</DialogTitle>
            <div className='flex flex-wrap gap-2'>
              <Button type='button' disabled={busy} variant={mode === 'add' ? 'outline' : 'ghost'} onClick={() => { setMode('add'); setError(''); }}>
                {t('interactiveBlocks.addHtml')}</Button>
              <Button type='button' disabled={busy} variant={mode === 'code' ? 'outline' : 'ghost'} onClick={() => { setMode('code'); setError(''); }}>
                {t('interactiveBlocks.code')}</Button>
              <Button type='button' disabled={busy} variant={mode === 'ai' ? 'outline' : 'ghost'} onClick={() => { setMode('ai'); setError(''); }}>
                {t('interactiveBlocks.ai')}</Button>
            </div>
            {mode === 'add' && <>
              <div className='rounded-lg border border-dashed border-border-primary p-4 text-center'
                onDragOver={event => event.preventDefault()} onDrop={event => {
                  event.preventDefault(); void loadFile(event.dataTransfer.files[0]);
                }}>
                <input ref={fileInput} type='file' accept='.html,.htm,text/html' className='hidden'
                  onChange={event => { void loadFile(event.target.files?.[0]); event.target.value = ''; }} />
                <Button type='button' variant='outline' onClick={() => fileInput.current?.click()}>{t('interactiveBlocks.upload')}</Button>
                <p className='mt-1 text-sm text-text-secondary'>{t('interactiveBlocks.drop')}</p>
              </div>
              <p className='text-sm text-text-secondary'>{t('interactiveBlocks.ai')}</p>
              <div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
                {presets.map(([key, Icon]) => <Button key={key} type='button' variant='outline' className='justify-start'
                  onClick={() => { setPreset(key); setMode('ai'); setError(''); }}>
                  <Icon size={16} aria-hidden />{t('interactiveBlocks.preset.' + key)}
                </Button>)}
              </div>
              <Button type='button' variant='ghost' onClick={() => { setPreset(undefined); setMode('ai'); }}>
                {t('interactiveBlocks.describe')}</Button>
            </>}
            {mode === 'code' ? <>
              <div className='rounded-lg border border-dashed border-border-primary p-4 text-center'
                onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
                  event.preventDefault(); void loadFile(event.dataTransfer.files[0]);
                }}>
                <input ref={fileInput} type='file' accept='.html,.htm,text/html' className='hidden'
                  onChange={(event) => { void loadFile(event.target.files?.[0]); event.target.value = ''; }} />
                <Button type='button' variant='outline' onClick={() => fileInput.current?.click()}>{t('interactiveBlocks.upload')}</Button>
                <p className='mt-1 text-sm text-text-secondary'>{t('interactiveBlocks.drop')}</p>
              </div>
              <textarea aria-label={t('interactiveBlocks.code')} dir='ltr' spellCheck={false} value={draft} maxLength={MAX_HTML_SIZE}
                onChange={(event) => { setDraft(event.target.value); setPreview(false); }}
                className='min-h-48 w-full rounded-md border border-border-primary bg-surface-primary p-3 font-mono text-sm text-text-primary' />
              <Button type='button' variant='outline' onClick={() => setPreview(!preview)}>{t('interactiveBlocks.preview')}</Button>
              {preview && <iframe title={t('interactiveBlocks.preview')} sandbox='allow-scripts' referrerPolicy='no-referrer'
                srcDoc={htmlPreviewDocument(draft)} className='min-h-48 w-full rounded border border-border-primary' />}
            </> : mode === 'ai' ? <>
              {preset && <p className='text-sm text-text-secondary'>{t('interactiveBlocks.preset.' + preset)}</p>}
              <textarea aria-label={t('interactiveBlocks.describe')} value={prompt} maxLength={4000} dir='auto'
                placeholder={t('interactiveBlocks.describe')} onChange={(event) => setPrompt(event.target.value)}
                className='min-h-24 rounded-md border border-border-primary bg-surface-primary p-2 text-text-primary' />
              <ChatGPTModelSelector modelName={models.find((item) => item.id === model)?.name ?? t('interactiveBlocks.noModel')}
                modelOptions={models.map((item) => ({ value: item.id, label: item.name }))} effortOptions={[]}
                selectedModel={model} selectedEffort=''
                labels={{ ...getChatGPTModelSelectorLabels(t), model: t('interactiveBlocks.model'), dialog: t('interactiveBlocks.model') }}
                disabled={busy} dir={i18n.dir()} modelOnly modelStatus={modelStatus}
                onRetryModels={() => { setError(''); setModelsRevision((revision) => revision + 1); }}
                onModelChange={setModel} onEffortChange={() => undefined} className='w-full max-w-[320px] align-middle' />
              <Button type='button' disabled={!model || !prompt.trim()} loading={busy} onClick={() => { void generate(); }}>
                {t('interactiveBlocks.generate')}</Button>
            </> : null}
            {error && <p role='alert' className='text-sm text-text-error'>{t('interactiveBlocks.' + error)}</p>}
            <div className='flex justify-end gap-2'>
              <Button type='button' variant='ghost' onClick={close}>{t('interactiveBlocks.cancel')}</Button>
              {mode === 'code' && <Button type='button' onClick={save}>{t('interactiveBlocks.save')}</Button>}
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <div className='absolute h-px w-px overflow-hidden opacity-0'>{children}</div>
    </div>;
  }
));
HtmlEmbed.displayName = 'HtmlEmbed';
