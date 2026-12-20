import { MousePointerClick, Settings2 } from 'lucide-react';
import { forwardRef, memo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Element } from 'slate';
import { useReadOnly, useSlateStatic } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';
import { BlockNode, EditorElementProps } from '@/components/editor/editor.type';
import { useEditorContext } from '@/components/editor/EditorContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

import { canEditInteractiveBlock } from './block-data';
import { ButtonAction, readButtonActions, TemplateButtonData, validAction } from './button-data';
import { ButtonActionsEditor } from './ButtonActionsEditor';
import { runButtonActions } from './button-runner';
import { confirmButtonAction } from './button-confirm';
import { buttonIcons as icons, getButtonIcon } from './button-icons';

export const TemplateButton = memo(forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>(
  ({ node, children, ...attributes }, ref) => {
    const { t } = useTranslation();
    const editor = useSlateStatic() as YjsEditor;
    const context = useEditorContext();
    const readOnly = useReadOnly() || editor.isElementReadOnly(node as unknown as Element);
    const data = (node.data || {}) as TemplateButtonData;
    const [open, setOpen] = useState(false);
    const [label, setLabel] = useState('');
    const [icon, setIcon] = useState('pointer');
    const [actions, setActions] = useState<ButtonAction[]>([]);
    const [snapshot, setSnapshot] = useState('');
    const [error, setError] = useState('');
    const [running, setRunning] = useState(false);
    const [notice, setNotice] = useState('');
    const busy = useRef(false);
    const editable = () => !readOnly && canEditInteractiveBlock(editor, node.blockId, BlockType.TemplateButtonBlock);
    const Icon = getButtonIcon(data.icon);
    const openEditor = () => {
      if (!editable()) return;
      setLabel(data.label || t('interactiveBlocks.newButton')); setIcon(data.icon || 'pointer');
      setActions(readButtonActions(data)); setSnapshot(JSON.stringify(data)); setError(''); setOpen(true);
    };

    const save = () => {
      if (!editable() || !label.trim() || actions.length > 8 || actions.some(action => !validAction(action))) {
        setError('invalidAction'); return;
      }

      const live = findSlateEntryByBlockId(editor, node.blockId);

      if (!live || JSON.stringify(live[0].data || {}) !== snapshot) { setError('changed'); return; }

      CustomEditor.setBlockData(editor, node.blockId, { label: label.trim(), icon, actions });
      setOpen(false);
    };

    const run = async () => {
      if (busy.current || !editable()) return;
      const configured = readButtonActions(data);

      if (!configured.length || configured.some(action => !validAction(action))) { openEditor(); return; }

      busy.current = true; setRunning(true); setNotice('');
      let count = 0;

      try {
        const outcome = await runButtonActions(editor, node.blockId, context, configured,
          (message, reason) => confirmButtonAction(t, message, reason), n => { count = n; });

        setNotice(outcome === 'completed' ? t('interactiveBlocks.completed') : t('interactiveBlocks.cancelled', { count }));
      } catch (failure) {
        const code = failure instanceof Error ? failure.message : '';
        if (code === 'action_uncertain') setNotice(t('interactiveButtonExtras.uncertain'));
        else if (!count && ['invalidFormula', 'filterLimit'].includes(code)) setNotice(t('interactiveButtonExtras.' + code));
        else setNotice(!count && ['invalidUrl', 'undefinedVariable', 'invalidAction'].includes(code)
          ? t('interactiveBlocks.' + code) : t('interactiveBlocks.failed', { count }));
      } finally { busy.current = false; setRunning(false); }
    };

    return <div {...attributes} ref={ref} className='relative w-full'>
      <div contentEditable={false} className='my-2 flex flex-wrap items-center gap-2'>
        <Button type='button' variant='outline' loading={running} disabled={readOnly} onClick={() => { void run(); }}>
          <Icon size={16} aria-hidden />{data.label || t('interactiveBlocks.newButton')}
        </Button>
        {!readOnly && <Button type='button' variant='ghost' size='icon' aria-label={t('interactiveBlocks.configure')}
          onClick={openEditor}><Settings2 size={16} aria-hidden /></Button>}
        {notice && <span role='status' className='text-sm text-text-secondary'>{notice}</span>}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent size='lg' className='gap-3 overflow-y-auto'>
            <DialogTitle>{t('interactiveBlocks.configure')}</DialogTitle>
            <label className='flex flex-col gap-1 text-sm text-text-secondary'>{t('interactiveBlocks.buttonName')}
              <input value={label} maxLength={120} dir='auto' onChange={event => setLabel(event.target.value)}
                className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />
            </label>
            <div className='flex flex-wrap gap-1' aria-label={t('interactiveBlocks.icon')}>
              {(Object.keys(icons) as Array<keyof typeof icons>).map(key => {
                const Choice = icons[key];

                return <Button key={key} type='button' size='icon' variant={icon === key ? 'outline' : 'ghost'}
                  aria-label={t('interactiveBlocks.iconName.' + key)} aria-pressed={icon === key} onClick={() => setIcon(key)}>
                  <Choice size={16} aria-hidden />
                </Button>;
              })}
            </div>
            <div className='rounded-lg border border-border-primary p-3 text-sm text-text-primary'>
              <div className='text-text-secondary'>{t('interactiveBlocks.when')}</div>
              <div className='mt-1 flex items-center gap-2'><MousePointerClick size={16} />{t('interactiveBlocks.clicked')}</div>
            </div>
            <div className='text-sm text-text-secondary'>{t('interactiveBlocks.do')}</div>
            <ButtonActionsEditor workspace={context.workspaceId} actions={actions} onChange={setActions} />
            {error && <p role='alert' className='text-sm text-text-error'>{t('interactiveBlocks.' + error)}</p>}
            <div className='flex justify-end gap-2'>
              <Button type='button' variant='ghost' onClick={() => setOpen(false)}>{t('interactiveBlocks.cancel')}</Button>
              <Button type='button' onClick={save}>{t('interactiveBlocks.save')}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <div className='absolute h-px w-px overflow-hidden opacity-0'>{children}</div>
    </div>;
  }
));
TemplateButton.displayName = 'TemplateButton';
