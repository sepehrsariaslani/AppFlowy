import { forwardRef, memo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReadOnly, useSlateStatic } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';
import { HtmlEmbed } from '@/components/editor/components/blocks/interactive';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';
import { BlockNode, EditorElementProps } from '@/components/editor/editor.type';
import { useEditorContext } from '@/components/editor/EditorContext';
import { Button } from '@/components/ui/button';

import { WorkerFrame } from './WorkerFrame';
import { WorkerPicker } from './WorkerPicker';

type Data = { hambaftWorkerBlock?: { version: 1; instanceId?: string } };

export const WorkerAwareHtmlEmbed = memo(forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>((props, ref) => {
  if (!(props.node.data as Data)?.hambaftWorkerBlock) return <HtmlEmbed {...props} ref={ref} />;
  return <WorkerBlock {...props} ref={ref} />;
}));

const WorkerBlock = forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>(({ node, children, ...attributes }, ref) => {
  const { t } = useTranslation();
  const editor = useSlateStatic() as YjsEditor;
  const { workspaceId, viewId } = useEditorContext();
  const readOnly = useReadOnly() || editor.isElementReadOnly(node as never);
  const instanceId = (node.data as Data)?.hambaftWorkerBlock?.instanceId;
  const [open, setOpen] = useState(false);

  const save = (id: string) => {
    const entry = findSlateEntryByBlockId(editor, node.blockId);

    if (!entry || !canEditInteractiveBlock(editor, node.blockId, BlockType.HtmlEmbedBlock)) throw new Error('changed');
    const current = (entry[0].data as Data)?.hambaftWorkerBlock?.instanceId;

    if (current === id) return;
    if (current !== instanceId) throw new Error('changed');
    CustomEditor.setBlockData(editor, node.blockId, { hambaftWorkerBlock: { version:1, instanceId:id } });
  };

  return <div {...attributes} ref={ref} className='relative w-full'>
    <div contentEditable={false} className='my-2 rounded-lg border border-border-primary p-3 text-text-primary'>
      {instanceId ? <WorkerFrame workspaceId={workspaceId} instanceId={instanceId} kind='customBlock'
        targetId={viewId} placement='block' readOnly={readOnly} /> :
        <p className='text-sm text-text-secondary'>{t('workerPlatform.emptyBlock')}</p>}
      {!readOnly && <Button type='button' variant='ghost' size='sm' onClick={() => setOpen(true)}>
        {t(instanceId ? 'workerPlatform.replace' : 'workerPlatform.createCustomBlock')}
      </Button>}
      {open && <WorkerPicker open={open} onClose={() => setOpen(false)} workspaceId={workspaceId}
        kind='customBlock' targetType='page' targetId={viewId} onCreated={save} />}
    </div>
    {children}
  </div>;
});
