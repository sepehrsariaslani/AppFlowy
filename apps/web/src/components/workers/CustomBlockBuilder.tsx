import { WorkerPicker } from './WorkerPicker';

import type { CustomBuilderTarget } from './CustomBlockBuilderContext';

export function CustomBlockBuilder({ target, chatId, onClose, elevated, onDirtyChange }: {
  target: CustomBuilderTarget; chatId?: string; onClose: () => void; elevated?: boolean; onDirtyChange: (dirty: boolean) => void;
}) {
  const view = target.kind === 'customView' ? target : undefined;

  return <WorkerPicker open presentation='panel' elevated={elevated} initialChatId={chatId} onClose={onClose} onDirtyChange={onDirtyChange} workspaceId={target.workspaceId}
    initialDefinitionId={target.kind==='customView' ? undefined : target.definitionId}
    kind={view ? 'customView' : 'customBlock'} placement={view?.placement} ownerPageId={target.pageId} instanceId={target.instanceId} builderKey={target.blockId}
    targetType={view ? 'database' : 'page'} targetId={view?.targetId ?? target.pageId}
    rowId={view?.rowId} onCreated={target.onCreated} />;
}
