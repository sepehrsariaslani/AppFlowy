import { v4 as uuidv4 } from 'uuid';

import {
  assertAtomicCreationAvailable,
  atomicRead,
  AtomicCreationOwner,
  AtomicCreationRecord,
  AtomicCreationPendingError,
  captureAtomicCreationOwner,
  findPendingAtomicCreation,
  listPendingAtomicCreations,
  CreateDefaultDatabasePageRequest,
  CreateDefaultDocumentPageRequest,
  parseAtomicCreationRequest,
  recoverAtomicCreation,
  runAtomicCreation,
} from '@/application/atomic-creation';
import { defaultViewLabel } from '@/application/database-yjs/default-names';
import { db } from '@/application/db';
import { readErrorIdentity } from '@/application/errors/error-message';
import { serverErrorCodes } from '@/application/errors/shared-error-codes';
import { CreatePagePayload, CreatePageResponse, DatabaseViewLayout, View, ViewLayout } from '@/application/types';
import { isRecordNotFoundError } from '@/application/utils/error-utils';
import { isDatabaseLayout, isSpaceView } from '@/application/view-utils';

import { verifyCreatedPage } from './created-page-hydration';

export interface PageCreationActivation {
  /** Captures the application owner, including workspace changes while a request is pending. */
  assertCurrent?: () => void;
  /** The outline owner installs current navigation before the caller may select this page. */
  activate?: (page: CreatePageResponse) => Promise<void>;
}

const DATABASE_LAYOUTS: Partial<Record<ViewLayout, { layout: DatabaseViewLayout; name: string }>> = {
  [ViewLayout.Grid]: { layout: DatabaseViewLayout.Grid, name: 'Grid' },
  [ViewLayout.Board]: { layout: DatabaseViewLayout.Board, name: 'Board' },
  [ViewLayout.Calendar]: { layout: DatabaseViewLayout.Calendar, name: 'Calendar' },
  [ViewLayout.Chart]: { layout: DatabaseViewLayout.Chart, name: 'Chart' },
  [ViewLayout.List]: { layout: DatabaseViewLayout.List, name: 'List' },
  [ViewLayout.Gallery]: { layout: DatabaseViewLayout.Gallery, name: 'Gallery' },
  [ViewLayout.Feed]: { layout: DatabaseViewLayout.Feed, name: 'Feed' },
  [ViewLayout.Form]: { layout: DatabaseViewLayout.Form, name: 'Form' },
  [ViewLayout.Timeline]: { layout: DatabaseViewLayout.Timeline, name: 'Timeline' },
};

/** Authored imports keep their explicit content path; never turn a supplied body into a blank page. */
export function usesDefaultPageCreation(payload: CreatePagePayload): boolean {
  return payload.page_data === undefined && (payload.layout === ViewLayout.Document || isDatabaseLayout(payload.layout));
}

export function prepareDefaultPage(
  workspaceId: string,
  parent: View,
  payload: CreatePagePayload,
  newId: () => string = uuidv4,
  timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
):
  | { kind: 'document'; request: CreateDefaultDocumentPageRequest; selectedViewId: string }
  | { kind: 'database'; request: CreateDefaultDatabasePageRequest; selectedViewId: string } {
  if (!usesDefaultPageCreation(payload)) throw new Error('This page requires an authored creation request');
  const previousIndex = payload.prev_view_id
    ? parent.children.findIndex((child) => child.view_id === payload.prev_view_id)
    : -1;

  if (payload.prev_view_id && previousIndex < 0) throw new Error('The insertion sibling is no longer in this parent');
  // HTTP children exclude trashed and unreadable siblings; their indexes are not
  // physical Folder positions. Resolve appends and sibling anchors on the server.
  const position: CreateDefaultDocumentPageRequest['position'] = payload.prev_view_id
    ? previousIndex === parent.children.length - 1
      ? { kind: 'end' }
      : { kind: 'after', view_id: payload.prev_view_id }
    : { kind: 'start' };
  const common = {
    schema_version: 'v1' as const,
    request_id: newId(),
    parent_view_id: parent.view_id,
    name: payload.name ?? '',
    position,
  };
  const viewId = payload.view_id ?? newId();

  if (payload.layout === ViewLayout.Document) {
    return { kind: 'document', request: { ...common, view_id: viewId }, selectedViewId: viewId };
  }

  const layout = DATABASE_LAYOUTS[payload.layout];

  if (!layout) throw new Error('Unsupported default database layout');
  const embedded = parent.view_id !== workspaceId && parent.layout === ViewLayout.Document && !isSpaceView(parent);
  const primaryViewId = newId();
  const withoutInitialRows = [ViewLayout.Calendar, ViewLayout.Timeline, ViewLayout.Form].includes(payload.layout);
  // The server owns the default graph. Its row identities are part of the
  // layout contract, including for an embedded child database.
  const initialRowCount = withoutInitialRows ? 0 : 3;

  if (payload.initial_row_count !== undefined && payload.initial_row_count !== initialRowCount) {
    throw new Error('Initial database row count does not match the layout contract');
  }

  return {
    kind: 'database',
    selectedViewId: embedded || payload.layout === ViewLayout.Form ? primaryViewId : viewId,
    request: {
      ...common,
      container_id: viewId,
      database: {
        database_id: newId(),
        view_id: primaryViewId,
        name: defaultViewLabel(layout.name),
        layout: layout.layout,
        embedded,
        responses_view_id: payload.layout === ViewLayout.Form ? newId() : null,
        initial_row_ids: withoutInitialRows ? [] : Array.from({ length: initialRowCount }, () => newId()),
        timezone_id: [ViewLayout.Calendar, ViewLayout.Timeline].includes(payload.layout) ? timezone : null,
      },
    },
  };
}

export { verifyCreatedPage } from './created-page-hydration';

export async function createDefaultPage(
  workspaceId: string,
  parentViewId: string,
  payload: CreatePagePayload,
  activation: PageCreationActivation = {}
): Promise<CreatePageResponse> {
  const owner = captureAtomicCreationOwner(workspaceId, activation.assertCurrent);

  // Create Space keeps its initial Document ID across Retry/Close. Recover that
  // exact command before preparing a new recipe or rechecking capability flags.
  if (payload.layout === ViewLayout.Document && payload.view_id) {
    const pending = await findPendingAtomicCreation(owner, 'document', payload.view_id);

    if (pending) {
      const saved = parseAtomicCreationRequest(pending);

      if (saved.parent_view_id !== parentViewId || saved.view_id !== payload.view_id) {
        throw new AtomicCreationPendingError(pending, new Error('Saved initial page belongs to another parent'));
      }

      return recoverDefaultPage(owner, pending, activation);
    }
  }

  // Database creation stores the selected primary view as its journal target.
  // Embedded databases select a generated primary-view ID, so a retry only
  // knows the stable container ID supplied by the caller. Find that exact
  // saved request and recover its original recipe before considering a new one.
  if (isDatabaseLayout(payload.layout) && payload.view_id) {
    const pending = (await listPendingAtomicCreations(owner)).find((candidate) => {
      if (candidate.kind !== 'database') return false;

      return parseAtomicCreationRequest(candidate as AtomicCreationRecord<'database'>).container_id === payload.view_id;
    });

    if (pending?.kind === 'database') {
      const saved = parseAtomicCreationRequest(pending as AtomicCreationRecord<'database'>);

      if (saved.parent_view_id !== parentViewId || saved.container_id !== payload.view_id ||
          saved.database.layout !== DATABASE_LAYOUTS[payload.layout]?.layout) {
        throw new AtomicCreationPendingError(pending, new Error('Saved database belongs to another parent or layout'));
      }

      try {
        return await recoverDefaultPage(owner, pending, activation);
      } catch (error) {
        if (!(await discardRejectedLegacyGridRequest(owner, pending as AtomicCreationRecord<'database'>, error))) throw error;
        // The rejected legacy graph cannot satisfy the server's Grid contract.
        // Keep the container ID while preparing a valid, newly identified request.
        return createDefaultPage(workspaceId, parentViewId, payload, activation);
      }
    }
  }

  assertAtomicCreationAvailable(owner);
  const parent = await atomicRead<View>(owner, `/api/workspace/${workspaceId}/view/${parentViewId}`, { depth: 1 });

  if (parent.view_id !== parentViewId) throw new Error('Creation parent identity differs');
  owner.assertCurrent();
  const prepared = prepareDefaultPage(workspaceId, parent, payload);
  const hydrate = async () => {
    const result = await verifyCreatedPage(owner, prepared, { localizeNewDatabase: true });

    owner.assertCurrent();
    await activation.activate?.(result);
    owner.assertCurrent();
    return result;
  };

  return prepared.kind === 'document'
    ? runAtomicCreation({ owner, kind: 'document', request: prepared.request, logicalTarget: prepared.selectedViewId, hydrate })
    : runAtomicCreation({ owner, kind: 'database', request: prepared.request, logicalTarget: prepared.selectedViewId, hydrate });
}

async function discardRejectedLegacyGridRequest(
  owner: AtomicCreationOwner,
  record: AtomicCreationRecord<'database'>,
  error: unknown
): Promise<boolean> {
  if (!(error instanceof AtomicCreationPendingError) || error.committed || record.state !== 'pending') return false;
  const identity = readErrorIdentity(error.cause);
  const request = parseAtomicCreationRequest(record);

  if (identity.sourceDomain !== 'appflowy.server' || identity.code !== serverErrorCodes.InvalidRequest ||
      request.database.layout !== DatabaseViewLayout.Grid || request.database.initial_row_ids.length !== 0) return false;
  try {
    // A readable container may already have been created by an older server.
    await atomicRead<View>(owner, `/api/workspace/${owner.workspaceId}/view/${request.container_id}`);
    return false;
  } catch (readError) {
    if (!isRecordNotFoundError(readError)) throw readError;
  }

  owner.assertCurrent();
  return db.transaction('rw', db.atomic_creation, async () => {
    const current = await db.atomic_creation.get(record.id);

    owner.assertCurrent();
    if (current?.state !== 'pending' || current.requestJson !== record.requestJson) return false;
    await db.atomic_creation.delete(record.id);
    return true;
  });
}

/** Explicit recovery uses the saved command, including its chosen IDs, placement and timezone. */
export async function recoverDefaultPage(
  owner: AtomicCreationOwner,
  record: AtomicCreationRecord,
  activation: PageCreationActivation = {}
): Promise<CreatePageResponse> {
  const hydrate = async (prepared: ReturnType<typeof prepareDefaultPage>) => {
    const result = await verifyCreatedPage(owner, prepared);

    owner.assertCurrent();
    await activation.activate?.(result);
    owner.assertCurrent();
    return result;
  };

  if (record.kind === 'document') {
    const documentRecord = record as AtomicCreationRecord<'document'>;
    const request = parseAtomicCreationRequest(documentRecord);

    if (record.logicalTarget !== request.view_id) throw new Error('Saved document selection differs');
    return recoverAtomicCreation({ owner, record: documentRecord, hydrate: () => hydrate({ kind: 'document', request, selectedViewId: request.view_id }) });
  }

  if (record.kind === 'database') {
    const databaseRecord = record as AtomicCreationRecord<'database'>;
    const request = parseAtomicCreationRequest(databaseRecord);

    if (record.logicalTarget !== request.container_id && record.logicalTarget !== request.database.view_id) {
      throw new Error('Saved database selection differs');
    }

    return recoverAtomicCreation({ owner, record: databaseRecord, hydrate: () => hydrate({ kind: 'database', request, selectedViewId: record.logicalTarget }) });
  }

  throw new Error('This creation must be recovered from its source database');
}
