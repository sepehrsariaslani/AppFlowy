import { getTokenParsed } from '@/application/session/token';
import { agentApi } from '@/components/app/agents/api';

type Locale = 'fa' | 'en';

export async function openNativeLibrary(workspace: string, create: boolean, locale: Locale, signal?: AbortSignal, syncIndex = true) {
  const user = getTokenParsed()?.user.id;
  let shouldCreate = create;

  if (!user) throw new Error('Session unavailable');
  for (;;) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const result = await agentApi<{ viewId: string | null; more: boolean }>(
      workspace, 'database-library/native', 'POST', { create: shouldCreate, locale, syncIndex }, signal
    );

    if (getTokenParsed()?.user.id !== user) throw new Error('Session changed');
    if (!result.more) return result.viewId;
    shouldCreate = false;
  }
}

export type NativeLibraryProperty = { id: string; name: string; fieldType: string; value: unknown; editable?: boolean };
export type NativeLibraryDatabaseDetails = { properties: NativeLibraryProperty[]; canEdit: boolean; rowRevision?: string };

export async function getNativeLibraryDatabaseDetails(workspace: string, databaseId: string, signal?: AbortSignal) {
  const user = getTokenParsed()?.user.id;

  if (!user) throw new Error('Session unavailable');
  const result = await agentApi<{ properties: NativeLibraryProperty[]; canEdit?: boolean; rowRevision?: string }>(
    workspace, 'database-library/native/details', 'POST', { databaseId }, signal
  );

  if (getTokenParsed()?.user.id !== user) throw new Error('Session changed');
  if (!Array.isArray(result?.properties)) throw new Error('Library details unavailable');
  return { properties: result.properties, canEdit: result.canEdit === true,
    ...(typeof result.rowRevision === 'string' ? { rowRevision: result.rowRevision } : {}) };
}

/** Load per-database Library row properties with bounded parallel requests. */
export async function loadNativeLibraryCatalogDetails(
  workspace: string,
  databaseIds: string[],
  signal: AbortSignal,
  onDetails: (databaseId: string, details: NativeLibraryDatabaseDetails) => void
): Promise<boolean> {
  const ids = [...new Set(databaseIds)];
  let next = 0;
  let failed = false;

  const worker = async () => {
    while (!signal.aborted) {
      const index = next++;

      if (index >= ids.length) return;
      const databaseId = ids[index];

      try {
        const details = await getNativeLibraryDatabaseDetails(workspace, databaseId, signal);

        if (!signal.aborted) onDetails(databaseId, details);
      } catch {
        if (!signal.aborted) failed = true;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker));
  return failed;
}

export async function updateNativeLibraryProperty(workspace: string, databaseId: string, fieldId: string,
  value: string | number | boolean, expectedRevision: string) {
  const user = getTokenParsed()?.user.id;

  if (!user) throw new Error('Session unavailable');
  const result = await agentApi<{ rowRevision?: string | null }>(workspace, 'database-library/native/property/update', 'POST', {
    databaseId, fieldId, value, expectedRevision,
  });

  if (getTokenParsed()?.user.id !== user) throw new Error('Session changed');
  return typeof result.rowRevision === 'string' ? { rowRevision: result.rowRevision } : {};
}

export async function addNativeLibraryProperty(workspace: string, name: string,
  type: 'text' | 'number' | 'date' | 'checkbox', idempotencyKey: string) {
  const user = getTokenParsed()?.user.id;

  if (!user) throw new Error('Session unavailable');
  const result = await agentApi<{ property: NativeLibraryProperty; existing: boolean }>(
    workspace, 'database-library/native/property/create', 'POST', { name, type, idempotencyKey }
  );

  if (getTokenParsed()?.user.id !== user) throw new Error('Session changed');
  return result.property;
}

export function libraryRoute(workspace: string, viewId: string) {
  return `/app/${workspace}/${viewId}?library=1&nativeLibrary=1`;
}

const pendingSyncs = new Map<string, { again: boolean; promise: Promise<string | null> }>();

/** Refresh an existing library after creation without delaying the new page. */
export function syncNativeLibrary(workspace: string): Promise<string | null> {
  const user = getTokenParsed()?.user.id;

  if (!user) return Promise.resolve(null);
  const key = JSON.stringify([user, workspace]);
  const pending = pendingSyncs.get(key);

  if (pending) {
    pending.again = true;
    return pending.promise;
  }

  const entry = { again: false, promise: Promise.resolve<string | null>(null) };

  entry.promise = (async () => {
    let viewId: string | null;

    do {
      entry.again = false;
      viewId = await openNativeLibrary(workspace, false, 'fa');
    } while (entry.again && getTokenParsed()?.user.id === user);

    return viewId;
  })().finally(() => { pendingSyncs.delete(key); });
  pendingSyncs.set(key, entry);
  return entry.promise;
}

export async function trashNativeLibraryDatabases(workspace: string, rowIds: string[]) {
  const user = getTokenParsed()?.user.id;

  if (!user || !rowIds.length) throw new Error('Session unavailable');
  const result = await agentApi<{ trashedRowIds: string[]; failedRowIds: string[] }>(
    workspace, 'database-library/native/delete', 'POST', { rowIds }
  );

  if (getTokenParsed()?.user.id !== user) throw new Error('Session changed');
  return result;
}
