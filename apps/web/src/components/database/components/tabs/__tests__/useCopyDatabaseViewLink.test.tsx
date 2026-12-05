import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import * as Y from 'yjs';

import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import { UIVariant, type YDoc, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import { copyTextToClipboard } from '@/utils/copy';

import { useCopyDatabaseViewLink } from '../useCopyDatabaseViewLink';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/utils/copy', () => ({ copyTextToClipboard: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const copy = jest.mocked(copyTextToClipboard);

function fixture(overrides: Partial<DatabaseContextState> = {}) {
  const doc = new Y.Doc() as YDoc;
  const database = new Y.Map();
  const views = new Y.Map();

  doc.getMap(YjsEditorKey.data_section).set(YjsEditorKey.database, database);
  database.set(YjsDatabaseKey.views, views);
  views.set('grid-tab', new Y.Map());
  views.set('timeline-tab', new Y.Map());
  const context = {
    databaseDoc: doc, workspaceId: 'private-workspace', databasePageId: 'database-parent',
    activeViewId: 'grid-tab', rowMap: null, readOnly: false, ...overrides,
  } as DatabaseContextState;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <DatabaseContext.Provider value={context}>{children}</DatabaseContext.Provider>
  );

  return { ...renderHook(() => useCopyDatabaseViewLink(), { wrapper }), doc, views };
}

beforeEach(() => {
  jest.clearAllMocks();
  copy.mockResolvedValue(undefined);
});

it('copies the exact requested view URL, not the current tab or parent', async () => {
  const { result, views, unmount, doc } = fixture();

  expect(result.current.canCopyViewLink).toBe(true);
  await act(() => result.current.copyViewLink('timeline-tab'));
  expect(copy).toHaveBeenCalledWith(`${window.location.origin}/app/private-workspace/timeline-tab`);
  expect(toast.success).toHaveBeenCalledWith('shareAction.copyLinkSuccess');

  views.delete('timeline-tab');
  await act(() => result.current.copyViewLink('timeline-tab'));
  await act(() => result.current.copyViewLink('../public'));
  expect(copy).toHaveBeenCalledTimes(1);

  unmount();
  doc.destroy();
});

it.each<Partial<DatabaseContextState>>([
  { variant: UIVariant.Publish },
  { isDashboardWidget: true },
  { isDocumentBlock: true },
  { canShare: false },
  { dataSource: { type: 'history', id: 'snapshot' } },
])('does not copy from an unsupported or unshareable scope: %p', async (context) => {
  const { result, unmount, doc } = fixture(context);

  expect(result.current.canCopyViewLink).toBe(false);
  await act(() => result.current.copyViewLink('grid-tab'));
  expect(copy).not.toHaveBeenCalled();

  unmount();
  doc.destroy();
});

it('reports a clipboard failure instead of confirming the copy', async () => {
  copy.mockRejectedValueOnce(new Error('clipboard unavailable'));
  const { result, unmount, doc } = fixture();

  await act(() => result.current.copyViewLink('grid-tab'));
  expect(toast.success).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalledWith('shareAction.copyLinkFailed');

  unmount();
  doc.destroy();
});
