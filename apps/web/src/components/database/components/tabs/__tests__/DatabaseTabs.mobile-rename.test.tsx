import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import * as Y from 'yjs';

import { DatabaseViewLayout, View, ViewLayout, YDatabaseView, YjsDatabaseKey } from '@/application/types';
import { DatabaseTabs } from '@/components/database/components/tabs/DatabaseTabs';

const mockUpdate = jest.fn();
const mockUpdateYjs = jest.fn();
const mockLoad = jest.fn();
const mockError = jest.fn();
const mockDoc = new Y.Doc();
const mockDatabase = mockDoc.getMap('database');
const mockContext = {
  activeViewId: 'board',
  workspaceId: 'workspace',
  databaseDoc: mockDoc,
  canWrite: true,
  readOnly: false,
  updatePage: mockUpdate,
  loadViewMeta: mockLoad,
};
let mockSessionUser = 'owner';

jest.mock('@/application/database-yjs', () => ({
  useDatabase: () => mockDatabase,
  useDatabaseContext: () => mockContext,
}));
jest.mock('@/application/database-yjs/dispatch', () => ({
  useUpdateDatabaseView: () => mockUpdateYjs,
  useDuplicateDatabaseView: () => jest.fn(),
}));
jest.mock('@/application/session/token', () => ({
  captureTokenSession: () => ({ userId: mockSessionUser }),
  isTokenSessionCurrent: (session: { userId: string }) => session.userId === mockSessionUser,
}));
jest.mock('@/components/_shared/hooks/useMobileContext', () => ({ useMobileContext: () => true }));
jest.mock('@/components/database/components/conditions', () => ({ DatabaseActions: () => null }));
jest.mock('@/components/database/components/tabs/DatabaseViewTabs', () => ({ DatabaseViewTabs: () => null }));
jest.mock('@/components/database/components/tabs/DeleteViewConfirm', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/database/hooks', () => ({ useOpenDatabaseAsPage: () => ({}) }));
jest.mock('@/components/database/components/tabs/MobileDatabaseViewPill', () => ({
  MobileDatabaseViewPill: ({ onRenameView, selectedViewId }: {
    onRenameView?: (id: string) => void;
    selectedViewId: string;
  }) => onRenameView ? (
    <button type='button' onClick={() => onRenameView(selectedViewId)}>انتخاب تغییر نام</button>
  ) : null,
}));
jest.mock('sonner', () => ({ toast: { error: (...args: unknown[]) => mockError(...args), warning: jest.fn() } }));

const ids = ['board', 'schedule'];
const oldBoard = 'برد تیم';
const oldSchedule = 'زمان‌بندی';

function meta(id: string, name: string, options: Partial<View> = {}): View {
  return {
    view_id: id,
    name,
    children: [],
    workspace_id: 'workspace',
    layout: ViewLayout.Board,
    ...options,
  } as View;
}

function tree(selected = 'board') {
  return <StrictMode><DatabaseTabs viewIds={ids} databasePageId='root' selectedViewId={selected} /></StrictMode>;
}

const open = () => fireEvent.click(screen.getByRole('button', { name: 'انتخاب تغییر نام' }));
const input = () => screen.findByTestId('rename-modal-input') as Promise<HTMLInputElement>;
const save = () => fireEvent.click(screen.getByTestId('rename-modal-save'));

beforeEach(() => {
  jest.clearAllMocks();
  mockContext.activeViewId = 'board';
  mockContext.canWrite = true;
  mockSessionUser = 'owner';
  const views = new Y.Map<YDatabaseView>();
  mockDatabase.set(YjsDatabaseKey.views, views);
  for (const id of ids) {
    const entry = new Y.Map() as YDatabaseView;

    views.set(id, entry);
    entry.set(YjsDatabaseKey.name, id === 'board' ? oldBoard : oldSchedule);
    entry.set(YjsDatabaseKey.layout, DatabaseViewLayout.Board);
  }

  mockLoad.mockImplementation(async (id: string) => id === 'root' ? null : meta(id, id === 'board' ? oldBoard : oldSchedule));
  mockUpdate.mockResolvedValue(undefined);
});

it('opens in StrictMode and saves through the authoritative folder API only', async () => {
  render(tree());
  open();
  const field = await input();
  expect(field.value).toBe(oldBoard);

  fireEvent.change(field, { target: { value: '  برد فروشگاه  ' } });
  save();

  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('board', { name: 'برد فروشگاه' }));
  await waitFor(() => expect(screen.queryByTestId('rename-modal-input')).toBeNull());
  expect(mockUpdateYjs).not.toHaveBeenCalled();
  const authoritativeReads = mockLoad.mock.calls.filter((call) => call[2]?.authoritative === true);
  expect(authoritativeReads.map((call) => call[0])).toEqual(['board', 'board']);
});

it('starts a new tab rename even with an earlier tab request pending', async () => {
  let finishOld!: (view: View) => void;
  const deferred = new Promise<View>((resolve) => { finishOld = resolve; });
  mockLoad.mockImplementation((id: string) => id === 'board' ? deferred :
    Promise.resolve(id === 'root' ? null : meta(id, oldSchedule)));

  const rendered = render(tree());
  open();
  mockContext.activeViewId = 'schedule';
  rendered.rerender(tree('schedule'));
  open();
  expect((await input()).value).toBe(oldSchedule);

  await act(async () => { finishOld(meta('board', oldBoard)); });
  expect((await input()).value).toBe(oldSchedule);
  expect(mockUpdate).not.toHaveBeenCalled();
});

it('does not overwrite a name that changed on the server while the dialog was open', async () => {
  render(tree());
  open();
  const field = await input();
  mockLoad.mockImplementation(async () => meta('board', 'نام تازهٔ هم‌تیمی'));

  fireEvent.change(field, { target: { value: 'نام محلی' } });
  save();

  await waitFor(() => expect(mockError).toHaveBeenCalled());
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(mockUpdateYjs).not.toHaveBeenCalled();
});
