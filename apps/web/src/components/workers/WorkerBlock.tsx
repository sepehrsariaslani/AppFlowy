import { forwardRef, memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useReadOnly, useSlateStatic } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { GraphBlock } from '@/components/editor/components/blocks/graph/GraphBlock';
import { MindMapBlock } from '@/components/editor/components/blocks/mind-map/MindMapBlock';
import { HtmlEmbed } from '@/components/editor/components/blocks/interactive';
import { BlockNode, EditorElementProps } from '@/components/editor/editor.type';
import { useEditorContext } from '@/components/editor/EditorContext';
import { Button } from '@/components/ui/button';

import { useCustomBlockBuilder } from './CustomBlockBuilderContext';
import { saveWorkerBlock, saveWorkerBlockHeight } from './worker-block-data';
import { WorkerBlockResizeHandle } from './WorkerBlockResizeHandle';
import { WorkerFrame } from './WorkerFrame';
import { WorkerPicker } from './WorkerPicker';

type Data = {
  hambaftWorkerBlock?: { version: 1; instanceId?: string; height?: number };
  hambaftGraphBlock?: { version: 1; revision?: number };
  hambaftMindMapBlock?: { version: 1 };
};

export const WorkerAwareHtmlEmbed = memo(forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>((props, ref) => {
  if ((props.node.data as Data)?.hambaftMindMapBlock?.version === 1) return <MindMapBlock {...props} ref={ref} />;
  if ((props.node.data as Data)?.hambaftGraphBlock?.version === 1) return <GraphBlock {...props} ref={ref} />;
  if (!(props.node.data as Data)?.hambaftWorkerBlock) return <HtmlEmbed {...props} ref={ref} />;
  return <WorkerBlock {...props} ref={ref} />;
}));

const WorkerBlock = forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>(({ node, children, ...attributes }, ref) => {
  const { t } = useTranslation();
  const editor = useSlateStatic() as YjsEditor;
  const { workspaceId, viewId } = useEditorContext();
  const builder = useCustomBlockBuilder();
  const currentBuilder = useRef(builder);
  const mounted = useRef(false);

  currentBuilder.current = builder;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current && currentBuilder.current?.target?.blockId === node.blockId) currentBuilder.current.close(true);
      });
    };
  }, [node.blockId]);
  const readOnly = useReadOnly() || editor.isElementReadOnly(node as never);
  const instanceId = (node.data as Data)?.hambaftWorkerBlock?.instanceId;
  const savedHeight = (node.data as Data)?.hambaftWorkerBlock?.height;
  const [open, setOpen] = useState(false);
  const [contentHeight, setContentHeight] = useState(200);
  const [draftHeight, setDraftHeight] = useState<number>();
  const [resizeError, setResizeError] = useState(false);

  const save = (id: string) => saveWorkerBlock(editor,node.blockId,instanceId,id);
  const commitHeight = (height?: number) => {
    if (!instanceId) return;
    try {
      saveWorkerBlockHeight(editor,node.blockId,instanceId,savedHeight,height);
      setResizeError(false);
    } catch {
      setResizeError(true);
    }
  };

  return <div {...attributes} ref={ref} className='relative w-full'>
    <div contentEditable={false} className='my-2 rounded-lg border border-border-primary p-3 text-text-primary'>
      {instanceId ? <WorkerFrame workspaceId={workspaceId} instanceId={instanceId} kind='customBlock'
        targetId={viewId} placement='block' readOnly={readOnly} heightOverride={draftHeight ?? savedHeight}
        resizing={draftHeight !== undefined} onContentHeight={setContentHeight} /> :
        <p className='text-sm text-text-secondary'>{t('workerPlatform.emptyBlock')}</p>}
      {instanceId && !readOnly && <WorkerBlockResizeHandle instanceId={instanceId} height={draftHeight ?? savedHeight ?? contentHeight}
        savedHeight={savedHeight} onDraft={setDraftHeight} onCommit={commitHeight} />}
      {resizeError && <p role='alert' className='text-xs text-text-secondary'>{t('workerPlatform.resizeCustomBlockConflict')}</p>}
      {!readOnly && <Button type='button' variant='ghost' size='sm' onClick={() => {
        if (builder) builder.open({workspaceId,pageId:viewId,blockId:node.blockId,instanceId,onCreated:save});
        else setOpen(true);
      }}>
        {t(instanceId ? 'workerPlatform.replace' : 'workerPlatform.createCustomBlock')}
      </Button>}
      {open && <WorkerPicker open={open} onClose={() => setOpen(false)} workspaceId={workspaceId}
        kind='customBlock' targetType='page' targetId={viewId} onCreated={save} />}
    </div>
    {children}
  </div>;
});
