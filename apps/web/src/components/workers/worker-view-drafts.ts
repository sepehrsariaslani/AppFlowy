import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const pendingDraftPrefix = 'hambaft:custom-view-builder:v1:';
const pendingDraftPattern = /^view:new:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function browserStorage(): DraftStorage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

function pendingDraftStorageKey(workspaceId: string, pageId: string, databaseId: string) {
  return pendingDraftPrefix + encodeURIComponent(JSON.stringify([workspaceId, pageId, databaseId]));
}

/**
 * Keep one recoverable, not-yet-installed custom view draft per database.
 * Once installed, callers clear this pointer so the next view starts with a
 * distinct chat and component-draft history.
 */
export function getOrCreateCustomViewDraftKey(
  workspaceId: string,
  pageId: string,
  databaseId: string,
  storage: DraftStorage | undefined = browserStorage()
) {
  const storageKey = pendingDraftStorageKey(workspaceId, pageId, databaseId);

  try {
    const saved = storage?.getItem(storageKey);

    if (saved && pendingDraftPattern.test(saved)) return saved;

    const next = `view:new:${uuidv4()}`;

    storage?.setItem(storageKey, next);
    return next;
  } catch {
    // The builder still works in restricted storage contexts. Its draft can be
    // recovered for the current page lifetime, while normal browsers persist it.
    return `view:new:${uuidv4()}`;
  }
}

/** Clear only the pending draft opened by this completed installation. */
export function clearCustomViewDraftKey(
  workspaceId: string,
  pageId: string,
  databaseId: string,
  expectedKey: string,
  storage: DraftStorage | undefined = browserStorage()
) {
  try {
    const storageKey = pendingDraftStorageKey(workspaceId, pageId, databaseId);

    if (storage?.getItem(storageKey) === expectedKey) storage.removeItem(storageKey);
  } catch {
    // A storage failure must not undo an already-created database view.
  }
}

/**
 * Stable keys let a publish or install retry after reload reuse the server's
 * idempotent result. The builder key distinguishes independent custom views.
 */
export function customViewOperationKey(
  workspaceId: string,
  userId: string,
  pageId: string,
  targetKey: string,
  operation: 'publish' | 'instance',
  signature: string
) {
  return uuidv5(JSON.stringify([workspaceId, userId, pageId, targetKey, operation, signature]), uuidv5.URL);
}
