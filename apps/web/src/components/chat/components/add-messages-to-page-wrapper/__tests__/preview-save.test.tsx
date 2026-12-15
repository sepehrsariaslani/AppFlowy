import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ChatMessage } from '@/components/chat/types';

import { AddMessageToPageWrapper } from '..';

let mockOpening: string | undefined;
let mockWorkspace: string;
const mockView = jest.fn();
const mockGetEditor = jest.fn();
const mockInsert = jest.fn();
const mockCreate = jest.fn();
const mockFinished = jest.fn();
jest.mock('@/utils/runtime-config', () => ({ getConfigValue: (_key: string, fallback: string) => fallback }));
jest.mock('sonner', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/chat/chat/context', () => ({
  useChatContext: () => ({ openingViewId: mockOpening, workspaceId: mockWorkspace, chatId: 'chat' }),
}));
jest.mock('@/components/chat/provider/view-loader-provider', () => ({ useViewLoader: () => ({ getView: mockView }) }));
jest.mock('@/components/chat/provider/editor-provider', () => ({ useEditorContext: () => ({ getEditor: mockGetEditor }) }));
jest.mock('@/components/chat/hooks/use-view-content-inserter', () => ({
  useViewContentInserter: () => ({ createViewWithContent: mockCreate, insertContentToView: mockInsert }),
}));
jest.mock('../space-list', () => ({
  SpaceList: ({ onCreateViewWithContent }: { onCreateViewWithContent: (id: string) => void }) => (
    <button type='button' onClick={() => onCreateViewWithContent('parent')}>New beneath parent</button>
  ),
}));

const messages = [
  { message_id: 1, content: 'First response' },
  { message_id: 2, content: 'Second response' },
] as ChatMessage[];
function wrapper(data = messages) {
  return <AddMessageToPageWrapper messages={data} onFinished={mockFinished}><button type='button'>Save answer</button></AddMessageToPageWrapper>;
}
const confirmName = 'chat.addMessageToPage.confirmSave';

beforeEach(() => {
  jest.resetAllMocks();
  mockOpening = 'target';
  mockWorkspace = 'workspace';
  mockView.mockImplementation(async (id: string) => ({ view_id: id, name: `Name of ${id}` }));
  mockGetEditor.mockImplementation((id: number) => ({ getData: () => [{ block: id }] }));
  mockInsert.mockResolvedValue(undefined);
  mockCreate.mockResolvedValue(undefined);
});

it('requires confirmation, shows the exact target and preserves source order', async () => {
  render(wrapper());
  fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
  expect(await screen.findByText('Name of target')).toBeTruthy();
  expect(screen.getByText('Second response')).toBeTruthy();
  expect(mockInsert).not.toHaveBeenCalled();
  expect(messages.map(({ message_id }) => message_id)).toEqual([1, 2]);
  fireEvent.click(screen.getByRole('button', { name: confirmName }));
  await waitFor(() => expect(mockFinished).toHaveBeenCalledTimes(1));
  expect(mockInsert).toHaveBeenCalledTimes(1);
  expect(mockInsert).toHaveBeenCalledWith('target', [{ block: 2 }, { block: 1 }]);
});

it('drops a pending preview when the workspace changes', async () => {
  const { rerender } = render(wrapper());
  fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
  expect(await screen.findByRole('button', { name: confirmName })).toBeTruthy();
  mockWorkspace = 'another';
  rerender(wrapper());
  expect(screen.queryByRole('button', { name: confirmName })).toBeNull();
  expect(mockInsert).not.toHaveBeenCalled();
});

it('never repeats a write whose outcome could not be confirmed', async () => {
  mockInsert.mockRejectedValue(new Error('server reply lost'));
  render(wrapper());
  fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
  fireEvent.click(await screen.findByRole('button', { name: confirmName }));
  expect((await screen.findByRole('alert')).textContent).toBe('chat.addMessageToPage.saveUnconfirmed');
  fireEvent.click(screen.getByRole('button', { name: confirmName }));
  expect(mockInsert).toHaveBeenCalledTimes(1);
  expect(mockFinished).not.toHaveBeenCalled();
});

it('creates a page only after confirming the named parent', async () => {
  mockOpening = undefined;
  render(wrapper());
  fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
  fireEvent.click(await screen.findByRole('button', { name: 'New beneath parent' }));
  expect(await screen.findByText('Name of parent')).toBeTruthy();
  expect(mockCreate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: confirmName }));
  await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(
    'parent', 'chat.addMessageToPage.snapshotTitle', [{ block: 2 }, { block: 1 }],
  ));
  expect(mockInsert).not.toHaveBeenCalled();
});

it('does not open a stale save preview after dismissing the destination picker', async () => {
  mockOpening = undefined;
  let resolveTarget!: (target: { view_id: string; name: string }) => void;

  mockView.mockImplementationOnce(() => new Promise((resolve) => { resolveTarget = resolve; }));
  render(wrapper());
  fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
  const choose = await screen.findByRole('button', { name: 'New beneath parent' });

  fireEvent.click(choose);
  await waitFor(() => expect(mockView).toHaveBeenCalledWith('parent', false));
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByText('New beneath parent')).toBeNull());
  await act(async () => { resolveTarget({ view_id: 'parent', name: 'Late target' }); });

  expect(mockView).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: confirmName })).toBeNull();
  expect(mockCreate).not.toHaveBeenCalled();
  expect(mockInsert).not.toHaveBeenCalled();
});
