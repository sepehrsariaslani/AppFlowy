import { BlockType } from '@/application/types';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';
import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';

import { saveGraphBlockSettings } from '../graph-block-data';

jest.mock('@/application/slate-yjs/command', () => ({ CustomEditor: { setBlockData: jest.fn() } }));
jest.mock('@/application/slate-yjs/utils/editor', () => ({ findSlateEntryByBlockId: jest.fn() }));
jest.mock('@/components/editor/components/blocks/interactive/block-data', () => ({
  canEditInteractiveBlock: jest.fn(),
}));

const editor = {} as never;
const graphMarker = {
  version: 1 as const,
  revision: 4,
  sourceDatabaseId: 'db-before',
  sourceViewId: 'view-before',
  depth: 1 as const,
  nodeTypes: ['database', 'record'] as const,
  edgeTypes: ['contains', 'relation'] as const,
};

beforeEach(() => {
  jest.clearAllMocks();
  (findSlateEntryByBlockId as jest.Mock).mockReturnValue([
    {
      type: BlockType.HtmlEmbedBlock,
      data: { hambaftGraphBlock: graphMarker },
    },
    [],
  ]);
  (canEditInteractiveBlock as jest.Mock).mockReturnValue(true);
});

it('persists source, filters, depth, and viewport with a revision increment', () => {
  const next = saveGraphBlockSettings(editor, 'block-1', 4, {
    sourceDatabaseId: 'db-next',
    sourceViewId: 'view-next',
    depth: 3,
    nodeTypes: ['record'],
    edgeTypes: ['relation', 'backlink'],
    viewport: { x: 25, y: -10, scale: 0.08 },
  });

  expect(next).toMatchObject({
    revision: 5,
    sourceDatabaseId: 'db-next',
    sourceViewId: 'view-next',
    depth: 3,
    nodeTypes: ['record'],
    edgeTypes: ['relation', 'backlink'],
    viewport: { x: 25, y: -10, scale: 0.08 },
  });
  expect(CustomEditor.setBlockData).toHaveBeenCalledWith(editor, 'block-1', { hambaftGraphBlock: next });
});

it('rejects stale or non-editable graph settings without writing', () => {
  expect(() => saveGraphBlockSettings(editor, 'block-1', 3, { depth: 2 })).toThrow(
    'Graph settings changed in another session'
  );
  expect(CustomEditor.setBlockData).not.toHaveBeenCalled();

  (canEditInteractiveBlock as jest.Mock).mockReturnValue(false);
  expect(() => saveGraphBlockSettings(editor, 'block-1', 4, { depth: 2 })).toThrow('Graph block is no longer editable');
  expect(CustomEditor.setBlockData).not.toHaveBeenCalled();
});
