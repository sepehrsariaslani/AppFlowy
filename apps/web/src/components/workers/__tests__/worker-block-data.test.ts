import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { canEditInteractiveBlock } from '@/components/editor/components/blocks/interactive/block-data';

import { saveWorkerBlockHeight } from '../worker-block-data';

jest.mock('@/application/slate-yjs/command', () => ({ CustomEditor: { setBlockData: jest.fn() } }));
jest.mock('@/application/slate-yjs/utils/editor', () => ({ findSlateEntryByBlockId: jest.fn() }));
jest.mock('@/components/editor/components/blocks/interactive/block-data', () => ({ canEditInteractiveBlock: jest.fn() }));

const find = jest.mocked(findSlateEntryByBlockId);
const canEdit = jest.mocked(canEditInteractiveBlock);
const setBlockData = jest.mocked(CustomEditor.setBlockData);
const editor = {} as never;

beforeEach(() => {
  jest.clearAllMocks();
  canEdit.mockReturnValue(true);
});

it('stores a manual height while preserving the custom block instance', () => {
  find.mockReturnValue([{ data: { hambaftWorkerBlock: { version: 1, instanceId: 'instance' } } }, [0]] as never);

  saveWorkerBlockHeight(editor, 'block', 'instance', undefined, 640);

  expect(setBlockData).toHaveBeenCalledWith(editor, 'block', {
    hambaftWorkerBlock: { version: 1, instanceId: 'instance', height: 640 },
  });
});

it('clears only the saved height when fitting content', () => {
  find.mockReturnValue([{ data: { hambaftWorkerBlock: { version: 1, instanceId: 'instance', height: 640 } } }, [0]] as never);

  saveWorkerBlockHeight(editor, 'block', 'instance', 640, undefined);

  expect(setBlockData).toHaveBeenCalledWith(editor, 'block', {
    hambaftWorkerBlock: { version: 1, instanceId: 'instance' },
  });
});

it('rejects a stale size, changed instance, locked block, or out-of-range height', () => {
  find.mockReturnValue([{ data: { hambaftWorkerBlock: { version: 1, instanceId: 'other', height: 500 } } }, [0]] as never);
  expect(() => saveWorkerBlockHeight(editor, 'block', 'instance', 500, 600)).toThrow('changed');

  find.mockReturnValue([{ data: { hambaftWorkerBlock: { version: 1, instanceId: 'instance', height: 500 } } }, [0]] as never);
  expect(() => saveWorkerBlockHeight(editor, 'block', 'instance', 400, 600)).toThrow('changed');
  canEdit.mockReturnValue(false);
  expect(() => saveWorkerBlockHeight(editor, 'block', 'instance', 500, 600)).toThrow('changed');
  canEdit.mockReturnValue(true);
  expect(() => saveWorkerBlockHeight(editor, 'block', 'instance', 500, 10001)).toThrow('invalid_height');
  expect(setBlockData).not.toHaveBeenCalled();
});
