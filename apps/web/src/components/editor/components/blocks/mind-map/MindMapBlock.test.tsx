import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Y from 'yjs';

import type { YSharedRoot } from '@/application/types';
import { addMindMapNode, initializeMindMapStore, readMindMapSnapshot } from '@/application/slate-yjs/mind-map-data';
import { BlockType } from '@/application/types';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';

import { MindMapBlock } from './MindMapBlock';

let mockReadOnly = false;
const mockRoot = new Y.Doc().getMap('root') as YSharedRoot;
const mockEditor = { sharedRoot: mockRoot, isElementReadOnly: () => false };

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('slate-react', () => ({
  useSlateStatic: () => mockEditor,
  useReadOnly: () => mockReadOnly,
}));
jest.mock('@/components/editor/components/blocks/interactive/block-data', () => ({
  canEditInteractiveBlock: jest.fn(),
}));

const canEdit = jest.mocked(canEditInteractiveBlock);

function renderBlock() {
  const node = {
    blockId: 'mind-map',
    type: BlockType.HtmlEmbedBlock,
    data: { hambaftMindMapBlock: { version: 1 } },
    children: [],
  };

  return render(
    <MindMapBlock node={node as never} attributes={{} as never}>
      <span />
    </MindMapBlock>
  );
}

beforeEach(() => {
  mockReadOnly = false;
  canEdit.mockReturnValue(true);
  mockRoot.clear();
});

it('edits node text and adds a connected branch', async () => {
  renderBlock();
  const rootText = await screen.findByLabelText('mindMapBlock.editNode');

  fireEvent.change(rootText, { target: { value: 'برنامهٔ محصول' } });
  expect(readMindMapSnapshot(initializeMindMapStore(mockRoot, 'mind-map')).nodes[0].text).toBe('برنامهٔ محصول');
  fireEvent.click(screen.getByRole('button', { name: 'mindMapBlock.addBranch' }));

  await waitFor(() => expect(screen.getAllByLabelText('mindMapBlock.editNode')).toHaveLength(2));
  const snapshot = readMindMapSnapshot(initializeMindMapStore(mockRoot, 'mind-map'));

  expect(snapshot.nodes).toHaveLength(2);
  expect(snapshot.edges).toHaveLength(1);
  expect(snapshot.edges[0]).toEqual(expect.objectContaining({ from: snapshot.nodes[0].id, to: snapshot.nodes[1].id }));
});

it('connects two existing boxes and changes the selected box shape', async () => {
  const store = initializeMindMapStore(mockRoot, 'mind-map');
  const second = addMindMapNode(store)!;

  renderBlock();
  const boxes = await screen.findAllByLabelText('mindMapBlock.editNode');

  fireEvent.click(screen.getByRole('button', { name: 'mindMapBlock.connect' }));
  fireEvent.click(boxes[0]);
  fireEvent.click(boxes[1]);
  expect(readMindMapSnapshot(store).edges).toHaveLength(1);
  fireEvent.click(boxes[1]);
  fireEvent.change(screen.getByLabelText('mindMapBlock.nodeShape'), { target: { value: 'data' } });
  expect(readMindMapSnapshot(store).nodes.find((item) => item.id === second)?.shape).toBe('data');
});

it('keeps the block read-only when the document path does not allow editing', () => {
  canEdit.mockReturnValue(false);
  mockReadOnly = true;
  renderBlock();

  expect(screen.queryByRole('button', { name: 'mindMapBlock.addNode' })).toBeNull();
  expect(screen.getByText('mindMapBlock.emptyReadOnly')).toBeTruthy();
  expect(getMindMapStore()).toBeUndefined();
});

function getMindMapStore() {
  return mockRoot.get('hambaftMindMapsV1') as Y.Map<unknown> | undefined;
}
