import { WorkerPicker } from './WorkerPicker';

import type { CustomBlockTarget } from './CustomBlockBuilderContext';

export function CustomBlockBuilder({ target, onClose, elevated, onDirtyChange }: {
  target: CustomBlockTarget; onClose: () => void; elevated?: boolean; onDirtyChange: (dirty: boolean) => void;
}) {
  return <WorkerPicker open presentation='panel' elevated={elevated} onClose={onClose} onDirtyChange={onDirtyChange} workspaceId={target.workspaceId}
    kind='customBlock' targetType='page' targetId={target.pageId} onCreated={target.onCreated} />;
}
