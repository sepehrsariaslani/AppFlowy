import { parseDashboardOwner } from '@/application/database-yjs/dashboard-owned-views';
import { db } from '@/application/db';
import { WorkspaceDatabaseCatalogRecord } from '@/application/db/tables/workspace_database_catalog';
import { WorkspaceDatabaseViewItem, WorkspaceDatabaseWithViews } from '@/application/services/services.type';
import { EventType, on } from '@/application/session/event';
import { getTokenParsed } from '@/application/session/token';
import { View, ViewLayout } from '@/application/types';
import { isDatabaseLayout } from '@/application/view-utils';
import { Log } from '@/utils/log';

import { getView, listWorkspaceDatabases } from './http/view-api';
import { captureWorkspaceViewMetadataAccessToken, primeWorkspaceViewMetadataFromServer } from './workspace-view-metadata';

const ANONYMOUS_CATALOG_SCOPE = 'anonymous';
const refreshRequests = new Map<string, Promise<WorkspaceDatabaseWithViews[]>>();
const successfulRefreshes = new Map<string, WorkspaceDatabaseWithViews[]>();
const createdCatalogs = new Map<string, WorkspaceDatabaseWithViews[]>();
const loadingCatalogs = new Map<string, WorkspaceDatabaseWithViews[]>();
const catalogIndexes = new WeakMap<WorkspaceDatabaseWithViews[], {
  byDatabaseId: Map<string, WorkspaceDatabaseWithViews>;
  byViewId: Map<string, WorkspaceDatabaseWithViews>;
}>();
const catalogGenerations = new Map<string, number>();
const catalogSnapshotRevisions = new Map<string, number>();
const invalidatedCatalogs = new Set<string>();
const catalogListeners = new Set<() => void>();
let sessionGeneration = 0;

on(EventType.SESSION_INVALID, () => {
  sessionGeneration += 1;
  refreshRequests.clear();
  successfulRefreshes.clear();
  createdCatalogs.clear();
  loadingCatalogs.clear();
  catalogGenerations.clear();
  catalogSnapshotRevisions.clear();
  invalidatedCatalogs.clear();
  catalogListeners.forEach((listener) => listener());
});

function currentUserId(): string | undefined {
  return getTokenParsed()?.user?.id;
}

function requestKey(userId: string | undefined, workspaceId: string): string {
  return `${userId ?? ANONYMOUS_CATALOG_SCOPE}:${workspaceId}`;
}

function getSuccessfulRefresh(userId: string | undefined, workspaceId: string) {
  return successfulRefreshes.get(requestKey(userId, workspaceId));
}

function getCatalogIndex(databases: WorkspaceDatabaseWithViews[]) {
  let index = catalogIndexes.get(databases);

  if (!index) {
    const byDatabaseId = new Map<string, WorkspaceDatabaseWithViews>();
    const byViewId = new Map<string, WorkspaceDatabaseWithViews>();

    for (const database of databases) {
      if (!byDatabaseId.has(database.database_id)) byDatabaseId.set(database.database_id, database);
      for (const view of database.views) {
        if (!byViewId.has(view.view_id)) byViewId.set(view.view_id, database);
      }
    }

    index = { byDatabaseId, byViewId };
    catalogIndexes.set(databases, index);
  }

  return index;
}

/** Return the current in-memory catalog object without reading disk or network. */
export function getCachedWorkspaceDatabaseCatalog(workspaceId: string): WorkspaceDatabaseWithViews[] | undefined {
  return getSuccessfulRefresh(currentUserId(), workspaceId);
}

/** Preview authorized pages and newly verified databases before the first full refresh. */
export function getWorkspaceDatabaseCatalogPreview(workspaceId: string): WorkspaceDatabaseWithViews[] | undefined {
  const key = requestKey(currentUserId(), workspaceId);

  return successfulRefreshes.get(key) ?? loadingCatalogs.get(key) ?? createdCatalogs.get(key);
}

/** Stable primitive used by external-store consumers, including empty snapshots. */
export function getWorkspaceDatabaseCatalogRevision(workspaceId: string): string {
  const key = requestKey(currentUserId(), workspaceId);

  return `${sessionGeneration}:${catalogSnapshotRevisions.get(key) ?? 0}`;
}

export function subscribeWorkspaceDatabaseCatalog(listener: () => void): () => void {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

function sessionChangedError(): DOMException {
  return new DOMException('The workspace database catalog request was superseded by a session change', 'AbortError');
}

function isSameSession(requestSessionGeneration: number, userId: string | undefined): boolean {
  return sessionGeneration === requestSessionGeneration && currentUserId() === userId;
}

/** Mark the shared snapshot stale after a remote or local catalog mutation. */
export function invalidateWorkspaceDatabaseCatalog(workspaceId: string): void {
  const key = requestKey(currentUserId(), workspaceId);

  catalogGenerations.set(key, (catalogGenerations.get(key) ?? 0) + 1);
  invalidatedCatalogs.add(key);
  successfulRefreshes.delete(key);
  createdCatalogs.delete(key);
  loadingCatalogs.delete(key);
  // A response started before the invalidation must not be shared by the next
  // reader. Its captured generation also prevents it from repopulating the
  // memory or IndexedDB snapshots when it eventually settles.
  refreshRequests.delete(key);
  catalogSnapshotRevisions.set(key, (catalogSnapshotRevisions.get(key) ?? 0) + 1);
  catalogListeners.forEach((listener) => listener());
}

function notifyCatalogChanged(key: string): void {
  catalogSnapshotRevisions.set(key, (catalogSnapshotRevisions.get(key) ?? 0) + 1);
  catalogListeners.forEach((listener) => listener());
}

/**
 * Index a newly created database from its authorized folder response. A full
 * server catalog refresh still reconciles the index in the background.
 */
export function indexCreatedWorkspaceDatabase(
  workspaceId: string,
  databaseId: string,
  selectedViewId: string
): Promise<void> {
  return indexCreatedWorkspaceDatabaseAttempt(workspaceId, databaseId, selectedViewId, true);
}

async function indexCreatedWorkspaceDatabaseAttempt(
  workspaceId: string,
  databaseId: string,
  selectedViewId: string,
  retrySuperseded: boolean
): Promise<void> {
  const userId = currentUserId();

  if (!userId) return;

  const key = requestKey(userId, workspaceId);
  const session = sessionGeneration;
  const generation = catalogGenerations.get(key) ?? 0;
  const token = captureWorkspaceViewMetadataAccessToken(workspaceId);
  const isCurrent = () => isSameSession(session, userId) && (catalogGenerations.get(key) ?? 0) === generation;
  let indexed = false;
  let superseded = false;

  try {
    const selected = await getView(workspaceId, selectedViewId, 1);

    if (!isCurrent()) {
      superseded = true;
      return;
    }

    if (selected.view_id !== selectedViewId || selected.deleted_at || selected.extra?.database_id !== databaseId ||
      (selected.workspace_id && selected.workspace_id !== workspaceId)) throw new Error('Invalid created database view');

    const container = selected.extra.is_database_container
      ? selected
      : selected.parent_view_id ? await getView(workspaceId, selected.parent_view_id, 1) : undefined;

    if (!container || (selected.view_id !== container.view_id && selected.parent_view_id !== container.view_id) ||
      container.deleted_at || container.extra?.database_id !== databaseId ||
      !container.extra.is_database_container || (container.workspace_id && container.workspace_id !== workspaceId)) {
      throw new Error('Invalid created database container');
    }

    const children = (container.children ?? []).filter((view) =>
      !view.deleted_at && view.extra?.database_id === databaseId && isDatabaseLayout(view.layout) &&
      (!view.workspace_id || view.workspace_id === workspaceId)
    );

    if (!children.length || (selectedViewId !== container.view_id && !children.some((view) => view.view_id === selectedViewId))) {
      throw new Error('Created database views are unavailable');
    }

    if (!isCurrent() || !primeWorkspaceViewMetadataFromServer(workspaceId, [container, ...children].map((view) => ({
      ...view, children: [],
    })), token)) {
      superseded = true;
      return;
    }

    const toItem = (view: View, isContainer: boolean): WorkspaceDatabaseViewItem => parseWorkspaceDatabaseViewItem({
      view_id: view.view_id,
      layout: view.layout,
      name: view.name,
      icon: view.icon,
      is_container: isContainer,
      embedded: Boolean(view.extra?.embedded),
      parent_view_id: view.parent_view_id ?? null,
      dashboard_owner: view.extra?.dashboard_owner,
    });
    const entry: WorkspaceDatabaseWithViews = {
      database_id: databaseId,
      views: [toItem(container, true), ...children.map((view) => toItem(view, false))],
    };

    // A catalog request started before creation cannot replace this entry.
    const nextGeneration = generation + 1;

    catalogGenerations.set(key, nextGeneration);
    refreshRequests.delete(key);
    const previous = getWorkspaceDatabaseCatalogPreview(workspaceId) ?? [];
    const existingIndex = previous.findIndex((database) => database.database_id === databaseId);
    const updated = [...previous];

    if (existingIndex < 0) updated.push(entry);
    else updated[existingIndex] = entry;
    if (successfulRefreshes.has(key)) successfulRefreshes.set(key, updated);
    else createdCatalogs.set(key, updated);
    loadingCatalogs.delete(key);
    indexed = true;
    notifyCatalogChanged(key);

    const records = catalogRecords(userId, workspaceId, [entry]).map((record) => ({
      ...record, database_order: existingIndex < 0 ? previous.length : existingIndex,
    }));

    try {
      await db.transaction('rw', db.workspace_database_catalog, async () => {
        if (isSameSession(session, userId) && (catalogGenerations.get(key) ?? 0) === nextGeneration) {
          await db.workspace_database_catalog.bulkPut(records);
        }
      });
    } catch (error) {
      Log.warn('[WorkspaceDatabaseCatalog] failed to persist the created database', { workspaceId, databaseId, error });
    }
  } catch (error) {
    Log.warn('[WorkspaceDatabaseCatalog] failed to index the created database', { workspaceId, databaseId, error });
  } finally {
    if (isSameSession(session, userId)) {
      // Folder notifications can arrive during creation. Re-read under the
      // current access epoch before falling back to a workspace-wide refresh.
      if (superseded && retrySuperseded) {
        await indexCreatedWorkspaceDatabaseAttempt(workspaceId, databaseId, selectedViewId, false);
      } else {
        // Reconcile even if the targeted read failed or was superseded.
        if (!indexed) invalidateWorkspaceDatabaseCatalog(workspaceId);
        void refreshWorkspaceDatabaseCatalog(workspaceId).catch((error) => {
          Log.warn('[WorkspaceDatabaseCatalog] failed to reconcile after creation', { workspaceId, error });
        });
      }
    }
  }
}

function catalogRecords(
  userId: string,
  workspaceId: string,
  databases: WorkspaceDatabaseWithViews[]
): WorkspaceDatabaseCatalogRecord[] {
  const updatedAt = Date.now();

  return databases.flatMap((database, databaseOrder) =>
    database.views.map((view, viewOrder) => ({
      user_id: userId,
      workspace_id: workspaceId,
      database_id: database.database_id,
      view_id: view.view_id,
      database_order: databaseOrder,
      view_order: viewOrder,
      view,
      updated_at: updatedAt,
    }))
  );
}

async function replaceCachedCatalog(
  userId: string,
  workspaceId: string,
  databases: WorkspaceDatabaseWithViews[],
  isCurrent: () => boolean
): Promise<void> {
  const records = catalogRecords(userId, workspaceId, databases);

  await db.transaction('rw', db.workspace_database_catalog, async () => {
    if (!isCurrent()) return;

    await db.workspace_database_catalog.where('[user_id+workspace_id]').equals([userId, workspaceId]).delete();

    if (records.length > 0 && isCurrent()) {
      await db.workspace_database_catalog.bulkPut(records);
    }
  });
}

async function cachedViewRecord(
  userId: string | undefined,
  workspaceId: string,
  viewId: string
): Promise<WorkspaceDatabaseCatalogRecord | undefined> {
  if (!userId) return undefined;

  try {
    return await db.workspace_database_catalog.get([userId, workspaceId, viewId]);
  } catch (error) {
    Log.warn('[WorkspaceDatabaseCatalog] failed to read a view mapping from IndexedDB', {
      userId,
      workspaceId,
      viewId,
      error,
    });
    return undefined;
  }
}

async function cachedDatabaseRecords(
  userId: string | undefined,
  workspaceId: string,
  databaseId: string
): Promise<WorkspaceDatabaseCatalogRecord[]> {
  if (!userId) return [];

  try {
    return await db.workspace_database_catalog
      .where('[user_id+workspace_id+database_id]')
      .equals([userId, workspaceId, databaseId])
      .toArray();
  } catch (error) {
    Log.warn('[WorkspaceDatabaseCatalog] failed to read database mappings from IndexedDB', {
      userId,
      workspaceId,
      databaseId,
      error,
    });
    return [];
  }
}

function parseCatalogExtra(extra: unknown): Record<string, unknown> | undefined {
  if (typeof extra === 'string') {
    try {
      const parsed: unknown = JSON.parse(extra);

      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  }

  return extra && typeof extra === 'object' ? (extra as Record<string, unknown>) : undefined;
}

/**
 * Read a view's dashboard owner (WP05 §1.1) from the catalog item itself or
 * from a projected folder `extra` (an object or its JSON string). The server
 * does not send it yet; parsing it now lets owned views be told apart as soon
 * as it does. Items without an owner are returned unchanged.
 */
export function parseWorkspaceDatabaseViewItem(
  view: WorkspaceDatabaseViewItem & { extra?: unknown }
): WorkspaceDatabaseViewItem {
  const owner =
    parseDashboardOwner(view.dashboard_owner) ?? parseDashboardOwner(parseCatalogExtra(view.extra)?.dashboard_owner);

  return owner === null || owner === view.dashboard_owner ? view : { ...view, dashboard_owner: owner };
}

function parseWorkspaceDatabases(databases: WorkspaceDatabaseWithViews[]): WorkspaceDatabaseWithViews[] {
  return databases.map((database) => {
    const views = database.views.map(parseWorkspaceDatabaseViewItem);

    return views.every((view, index) => view === database.views[index]) ? database : { ...database, views };
  });
}

export function getDatabaseContainerView(database: WorkspaceDatabaseWithViews): WorkspaceDatabaseViewItem | undefined {
  return database.views.find((view) => view.is_container);
}

// A dashboard shows other views and has no rows of its own, so, as on desktop,
// it never becomes the view that relations or linked databases target.
function isQueryableDatabaseView(view: WorkspaceDatabaseViewItem): boolean {
  return !view.is_container && Number(view.layout) !== ViewLayout.Dashboard;
}

export function getDatabasePrimaryView(database: WorkspaceDatabaseWithViews): WorkspaceDatabaseViewItem | undefined {
  return (
    database.views.find((view) => isQueryableDatabaseView(view) && !view.embedded) ??
    database.views.find(isQueryableDatabaseView)
  );
}

/** Like desktop's `default_view_id`: a dashboard-only database still resolves to a view. */
function getDatabaseDefaultView(database: WorkspaceDatabaseWithViews): WorkspaceDatabaseViewItem | undefined {
  return getDatabasePrimaryView(database) ?? database.views.find((view) => !view.is_container);
}

export interface DatabaseContainerCatalogEntry {
  databaseId: string;
  container: WorkspaceDatabaseViewItem;
  primaryView: WorkspaceDatabaseViewItem;
}

/** Return one selectable entry per database, optionally including legacy standalone views. */
export function getDatabaseContainerEntries(
  databases: WorkspaceDatabaseWithViews[],
  { includeStandalone = false }: { includeStandalone?: boolean } = {}
): DatabaseContainerCatalogEntry[] {
  return databases.flatMap((database) => {
    const primaryView = getDatabasePrimaryView(database);
    const container =
      getDatabaseContainerView(database) ??
      (includeStandalone && primaryView && !primaryView.embedded ? primaryView : undefined);

    return container && primaryView ? [{ databaseId: database.database_id, container, primaryView }] : [];
  });
}

export function databaseCatalogViewToView(databaseId: string, view: WorkspaceDatabaseViewItem): View {
  return {
    view_id: view.view_id,
    name: view.name,
    icon: view.icon,
    layout: view.layout,
    extra: {
      database_id: databaseId,
      embedded: view.embedded,
      is_database_container: view.is_container,
      is_space: false,
      ...(view.dashboard_owner ? { dashboard_owner: view.dashboard_owner } : {}),
    },
    children: [],
    is_published: false,
    is_private: false,
    parent_view_id: view.parent_view_id ?? undefined,
  };
}

/**
 * Refresh the complete server catalog and atomically replace its IndexedDB
 * snapshot. Web has no offline database creation, so the server response is
 * authoritative; local data is only a lookup cache and is never merged into it.
 */
export async function refreshWorkspaceDatabaseCatalog(workspaceId: string): Promise<WorkspaceDatabaseWithViews[]> {
  const userId = currentUserId();
  const key = requestKey(userId, workspaceId);
  const requestSessionGeneration = sessionGeneration;
  const requestCatalogGeneration = catalogGenerations.get(key) ?? 0;
  const pending = refreshRequests.get(key);

  if (pending) return pending;

  const request = (async () => {
    const isSessionCurrent = () => isSameSession(requestSessionGeneration, userId);
    const isCurrent = () => isSessionCurrent() && (catalogGenerations.get(key) ?? 0) === requestCatalogGeneration;
    const useReplacementCatalog = () => {
      // Catalog invalidations within the same signed-in session may join the
      // replacement request. A session transition belongs to a different
      // principal, so the old caller must terminate instead of starting or
      // receiving a request under the new session.
      if (!isSessionCurrent()) throw sessionChangedError();
      return getWorkspaceDatabaseCatalog(workspaceId);
    };

    let databases: WorkspaceDatabaseWithViews[];
    const preview = new Map((createdCatalogs.get(key) ?? []).map((entry) => [entry.database_id, entry]));

    try {
      databases = parseWorkspaceDatabases(await listWorkspaceDatabases(workspaceId, (page) => {
        if (!isCurrent() || successfulRefreshes.has(key)) return;
        for (const entry of parseWorkspaceDatabases(page)) preview.set(entry.database_id, entry);
        loadingCatalogs.set(key, [...preview.values()]);
        notifyCatalogChanged(key);
      }));
    } catch (error) {
      if (!isCurrent()) return useReplacementCatalog();
      throw error;
    }

    if (!isCurrent()) return useReplacementCatalog();

    if (userId) {
      try {
        await replaceCachedCatalog(userId, workspaceId, databases, isCurrent);
      } catch (error) {
        if (!isCurrent()) return useReplacementCatalog();
        // IndexedDB is an optimization. Browser storage failures must not hide
        // a successful authoritative response from the caller.
        Log.warn('[WorkspaceDatabaseCatalog] failed to persist the server catalog', {
          userId,
          workspaceId,
          error,
        });
      }
    }

    // Persistence is asynchronous; re-check after it settles so an
    // invalidation that arrived mid-transaction cannot publish the old list.
    if (!isCurrent()) return useReplacementCatalog();

    // Keep the complete successful response so every workspace consumer shares
    // positive and negative lookup results. IndexedDB stores positive view
    // mappings, but cannot represent that a database or view was absent from a
    // catalog snapshot. Explicit refreshes replace this object atomically.
    successfulRefreshes.set(key, databases);
    createdCatalogs.delete(key);
    loadingCatalogs.delete(key);
    invalidatedCatalogs.delete(key);
    notifyCatalogChanged(key);

    return databases;
  })();

  refreshRequests.set(key, request);

  try {
    return await request;
  } finally {
    if (refreshRequests.get(key) === request) {
      refreshRequests.delete(key);
    }
  }
}

/**
 * Return the shared workspace catalog snapshot, refreshing it only when no
 * successful snapshot exists. Every consumer receives the same array object,
 * so relation cells, property menus, and linked-database pickers do not independently
 * request the workspace-wide list. Call `refreshWorkspaceDatabaseCatalog`
 * explicitly after a catalog-changing mutation or permission change.
 */
export async function getWorkspaceDatabaseCatalog(workspaceId: string): Promise<WorkspaceDatabaseWithViews[]> {
  return getSuccessfulRefresh(currentUserId(), workspaceId) ?? refreshWorkspaceDatabaseCatalog(workspaceId);
}

/** Resolve a database ID from the shared snapshot or its positive disk cache. */
export async function getDatabaseIdFromWorkspaceCatalog(workspaceId: string, viewId: string): Promise<string | null> {
  const userId = currentUserId();
  const key = requestKey(userId, workspaceId);
  const requestSessionGeneration = sessionGeneration;
  const requestCatalogGeneration = catalogGenerations.get(key) ?? 0;
  const catalogSnapshot = getSuccessfulRefresh(userId, workspaceId);

  if (catalogSnapshot) {
    return getCatalogIndex(catalogSnapshot).byViewId.get(viewId)?.database_id ?? null;
  }

  const preview = getWorkspaceDatabaseCatalogPreview(workspaceId);
  const previewMatch = preview && getCatalogIndex(preview).byViewId.get(viewId);

  if (previewMatch) return previewMatch.database_id;

  const cached = invalidatedCatalogs.has(key) ? undefined : await cachedViewRecord(userId, workspaceId, viewId);

  if (!isSameSession(requestSessionGeneration, userId)) throw sessionChangedError();

  const cachedMappingIsCurrent =
    !invalidatedCatalogs.has(key) && (catalogGenerations.get(key) ?? 0) === requestCatalogGeneration;

  if (cached && cachedMappingIsCurrent) return cached.database_id;

  const databases = await getWorkspaceDatabaseCatalog(workspaceId);

  if (!isSameSession(requestSessionGeneration, userId)) throw sessionChangedError();

  return getCatalogIndex(databases).byViewId.get(viewId)?.database_id ?? null;
}

/** Resolve the primary, non-container view used to open a database. */
export async function getViewIdFromWorkspaceCatalog(workspaceId: string, databaseId: string): Promise<string | null> {
  const userId = currentUserId();
  const key = requestKey(userId, workspaceId);
  const requestSessionGeneration = sessionGeneration;
  const requestCatalogGeneration = catalogGenerations.get(key) ?? 0;
  const catalogSnapshot = getSuccessfulRefresh(userId, workspaceId);

  if (catalogSnapshot) {
    const database = getCatalogIndex(catalogSnapshot).byDatabaseId.get(databaseId);

    return database ? getDatabaseDefaultView(database)?.view_id ?? null : null;
  }

  const preview = getWorkspaceDatabaseCatalogPreview(workspaceId);
  const previewMatch = preview && getCatalogIndex(preview).byDatabaseId.get(databaseId);
  const previewView = previewMatch && getDatabaseDefaultView(previewMatch);

  if (previewView) return previewView.view_id;

  const cached = invalidatedCatalogs.has(key) ? [] : await cachedDatabaseRecords(userId, workspaceId, databaseId);

  if (!isSameSession(requestSessionGeneration, userId)) throw sessionChangedError();

  const cachedMappingIsCurrent =
    !invalidatedCatalogs.has(key) && (catalogGenerations.get(key) ?? 0) === requestCatalogGeneration;

  if (cached.length > 0 && cachedMappingIsCurrent) {
    const cachedDatabase: WorkspaceDatabaseWithViews = {
      database_id: databaseId,
      views: cached.sort((left, right) => left.view_order - right.view_order).map((record) => record.view),
    };
    const cachedView = getDatabaseDefaultView(cachedDatabase);

    if (cachedView) return cachedView.view_id;
  }

  const databases = await getWorkspaceDatabaseCatalog(workspaceId);

  if (!isSameSession(requestSessionGeneration, userId)) throw sessionChangedError();
  const database = getCatalogIndex(databases).byDatabaseId.get(databaseId);

  return database ? getDatabaseDefaultView(database)?.view_id ?? null : null;
}
