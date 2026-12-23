import { getViews } from '@/application/services/js-services/http/view-api';
import {
  captureWorkspaceViewMetadataAccessToken,
  getCachedWorkspaceViewMetadata,
  invalidateWorkspaceViewMetadata,
  primeWorkspaceViewMetadataFromServer,
} from '@/application/services/js-services/workspace-view-metadata';
import type { View } from '@/application/types';

import type { LibraryDatabase } from '../databaseLibrary';
import { loadLibraryViewMetadata } from '../library-view-metadata';

jest.mock('@/application/session/token', () => ({ getTokenParsed: () => ({ user: { id: 'library-index-test' } }) }));
jest.mock('@/application/services/js-services/http/view-api', () => ({ getViews: jest.fn() }));

const entries: LibraryDatabase[] = Array.from({ length: 151 }, (_, index) => ({
  databaseId: `db-${index}`, viewId: `view-${index}`, viewIds: [`view-${index}`],
}));

function viewsFor(ids: string[]): View[] {
  return ids.map((id) => ({
    view_id: id, extra: { database_id: id.replace('view-', 'db-') }, children: [],
  } as unknown as View));
}

beforeEach(() => {
  invalidateWorkspaceViewMetadata('workspace');
  jest.resetAllMocks();
});

it('limits concurrent batches, publishes each batch, and reuses indexed metadata', async () => {
  let active = 0;
  let peak = 0;
  const completions: (() => void)[] = [];
  jest.mocked(getViews).mockImplementation(async (_workspace, ids) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise<void>((resolve) => completions.push(resolve));
    active -= 1;
    return viewsFor(ids);
  });
  const changed = jest.fn();
  const loading = loadLibraryViewMetadata('workspace', entries, false, () => true, changed);
  expect(getViews).toHaveBeenCalledTimes(3);
  completions.shift()?.();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(changed).toHaveBeenCalled();
  expect(getViews).toHaveBeenCalledTimes(4);
  completions.splice(0).forEach((complete) => complete());
  await expect(loading).resolves.toBe(false);
  expect(peak).toBe(3);
  await expect(loadLibraryViewMetadata('workspace', entries, false, () => true, changed)).resolves.toBe(false);
  expect(getViews).toHaveBeenCalledTimes(4);
});

it('keeps valid results when a batch fails or returns an unexpected identity', async () => {
  jest.mocked(getViews).mockImplementation(async (_workspace, ids) => {
    if (ids.includes('view-50')) throw new Error('offline');
    const views = viewsFor(ids);
    if (ids.includes('view-0')) views[0].extra = { database_id: 'wrong' };
    return [...views, ...viewsFor(['view-unrequested'])];
  });
  await expect(loadLibraryViewMetadata('workspace', entries, false, () => true, jest.fn())).resolves.toBe(true);
  expect(getCachedWorkspaceViewMetadata('workspace', 'view-0')).toBeUndefined();
  expect(getCachedWorkspaceViewMetadata('workspace', 'view-1')).toBeDefined();
  expect(getCachedWorkspaceViewMetadata('workspace', 'view-50')).toBeUndefined();
  expect(getCachedWorkspaceViewMetadata('workspace', 'view-unrequested')).toBeUndefined();
});

it('replaces cached metadata belonging to a different database', async () => {
  const [wrong] = viewsFor(['view-0']);
  wrong.extra = { database_id: 'other' };
  primeWorkspaceViewMetadataFromServer('workspace', wrong, captureWorkspaceViewMetadataAccessToken('workspace'));
  jest.mocked(getViews).mockResolvedValue(viewsFor(['view-0']));
  await expect(loadLibraryViewMetadata('workspace', entries.slice(0, 1), false, () => true, jest.fn())).resolves.toBe(false);
  expect(getCachedWorkspaceViewMetadata('workspace', 'view-0')?.extra?.database_id).toBe('db-0');
});

it('discards late results after access changes or the consumer closes', async () => {
  let finish!: () => void;
  jest.mocked(getViews).mockImplementation(async (_workspace, ids) => {
    await new Promise<void>((resolve) => { finish = resolve; });
    return viewsFor(ids);
  });
  const changed = jest.fn();
  const loading = loadLibraryViewMetadata('workspace', entries.slice(0, 1), false, () => true, changed);
  invalidateWorkspaceViewMetadata('workspace');
  finish();
  await expect(loading).resolves.toBe(true);
  expect(changed).not.toHaveBeenCalled();
  expect(getCachedWorkspaceViewMetadata('workspace', 'view-0')).toBeUndefined();

  let current = true;
  const cancelled = loadLibraryViewMetadata('workspace', entries.slice(0, 1), false, () => current, changed);
  current = false;
  finish();
  await cancelled;
  expect(getCachedWorkspaceViewMetadata('workspace', 'view-0')).toBeUndefined();
});
