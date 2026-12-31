import { fireEvent, render, screen } from '@testing-library/react';

import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';

import { WorkerAwareHtmlEmbed } from '../WorkerBlock';
import { CustomBlockBuilderContext } from '../CustomBlockBuilderContext';

const mockInstallFailure = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('slate-react', () => ({ useSlateStatic: () => ({ isElementReadOnly: () => false }), useReadOnly: () => false }));
jest.mock('@/application/slate-yjs/command', () => ({ CustomEditor:{ setBlockData:jest.fn() } }));
jest.mock('@/application/slate-yjs/utils/editor', () => ({ findSlateEntryByBlockId:jest.fn() }));
jest.mock('@/components/editor/components/blocks/interactive', () => ({ HtmlEmbed: () => null }));
jest.mock('@/components/editor/components/blocks/graph/GraphBlock', () => ({
  GraphBlock: () => <div data-testid='native-graph-block' />,
}));
jest.mock('@/components/editor/components/blocks/mind-map/MindMapBlock', () => ({
  MindMapBlock: () => <div data-testid='native-mind-map-block' />,
}));
jest.mock('@/components/editor/components/blocks/interactive/block-data', () => ({ canEditInteractiveBlock:jest.fn() }));
jest.mock('@/components/editor/EditorContext', () => ({ useEditorContext: () => ({workspaceId:'workspace',viewId:'page'}) }));
jest.mock('../WorkerFrame', () => ({ WorkerFrame: () => null }));
jest.mock('../WorkerPicker', () => ({ WorkerPicker: ({ onCreated }: { onCreated: (id: string) => void }) =>
  <button onClick={() => { try { onCreated('new-instance'); } catch (error) { mockInstallFailure(error); } }}>install fixture</button> }));

const find = jest.mocked(findSlateEntryByBlockId);
const canEdit = jest.mocked(canEditInteractiveBlock);
const save = jest.mocked(CustomEditor.setBlockData);

beforeEach(() => { jest.clearAllMocks(); canEdit.mockReturnValue(true); });

it('routes the Hambaft graph marker to the native graph renderer', () => {
  const node = {
    blockId: 'graph',
    type: BlockType.HtmlEmbedBlock,
    data: { hambaftGraphBlock: { version: 1, revision: 0 } },
    children: [],
  };

  render(
    <WorkerAwareHtmlEmbed node={node as never} attributes={{} as never}>
      <span />
    </WorkerAwareHtmlEmbed>
  );
  expect(screen.getByTestId('native-graph-block')).toBeTruthy();
});

it('routes the editable mind map marker to its document canvas renderer', () => {
  const node = {
    blockId: 'mind-map',
    type: BlockType.HtmlEmbedBlock,
    data: { hambaftMindMapBlock: { version: 1 } },
    children: [],
  };

  render(
    <WorkerAwareHtmlEmbed node={node as never} attributes={{} as never}>
      <span />
    </WorkerAwareHtmlEmbed>
  );
  expect(screen.getByTestId('native-mind-map-block')).toBeTruthy();
});

function showBlock() {
  const node = {blockId:'block',type:BlockType.HtmlEmbedBlock,data:{hambaftWorkerBlock:{version:1}},children:[]};

  render(<WorkerAwareHtmlEmbed node={node as never} attributes={{} as never}><span /></WorkerAwareHtmlEmbed>);
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.createCustomBlock'}));
}

it('opens the custom block picker and attaches the created instance', () => {
  find.mockReturnValue([{data:{hambaftWorkerBlock:{version:1}}},[0]] as never);
  showBlock();
  fireEvent.click(screen.getByRole('button',{name:'install fixture'}));
  expect(save).toHaveBeenCalledWith(expect.anything(),'block',{hambaftWorkerBlock:{version:1,instanceId:'new-instance'}});
});

it('opens the shared side panel for this block and checks permissions on insertion', () => {
  const open=jest.fn();
  const node={blockId:'block',type:BlockType.HtmlEmbedBlock,data:{hambaftWorkerBlock:{version:1}},children:[]};

  find.mockReturnValue([{data:{hambaftWorkerBlock:{version:1}}},[0]] as never);
  render(<CustomBlockBuilderContext.Provider value={{open,close:jest.fn()}}>
    <WorkerAwareHtmlEmbed node={node as never} attributes={{} as never}><span /></WorkerAwareHtmlEmbed>
  </CustomBlockBuilderContext.Provider>);
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.createCustomBlock'}));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({workspaceId:'workspace',pageId:'page',blockId:'block'}));
  canEdit.mockReturnValue(false);
  expect(() => open.mock.calls[0][0].onCreated('instance','Block')).toThrow('changed');
  expect(save).not.toHaveBeenCalled();
});

it('does not write the same instance again after an uncertain save', () => {
  find.mockReturnValue([{data:{hambaftWorkerBlock:{version:1,instanceId:'new-instance'}}},[0]] as never);
  showBlock();
  fireEvent.click(screen.getByRole('button',{name:'install fixture'}));
  expect(save).not.toHaveBeenCalled();
});

it.each(['changed','locked'])('rejects installation when the block is %s', reason => {
  find.mockReturnValue([{data:{hambaftWorkerBlock:{version:1,instanceId:reason === 'changed' ? 'another-instance' : undefined}}},[0]] as never);
  if (reason === 'locked') canEdit.mockReturnValue(false);
  showBlock();
  fireEvent.click(screen.getByRole('button',{name:'install fixture'}));
  expect(mockInstallFailure).toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});
