import { getViews } from '@/application/services/js-services/http/view-api';
import {
  captureWorkspaceViewMetadataAccessToken,
  getCachedWorkspaceViewMetadata,
  invalidateWorkspaceViewMetadata,
  primeWorkspaceViewMetadataFromServer,
} from '@/application/services/js-services/workspace-view-metadata';
import type { View } from '@/application/types';

import type { LibraryDatabase } from './databaseLibrary';

const BATCH_SIZE = 50;
const MAX_CONCURRENT_BATCHES = 3;

export function isLibraryViewMetadata(view: View | undefined, entry: LibraryDatabase, workspaceId: string): view is View {
  return Boolean(view && view.view_id === entry.viewId && !view.deleted_at &&
    (!view.workspace_id || view.workspace_id === workspaceId) &&
    (!view.extra?.database_id || view.extra.database_id === entry.databaseId));
}

/** Hydrate only missing metadata, with bounded requests and independent batch failures. */
export async function loadLibraryViewMetadata(
  workspaceId: string,
  entries: LibraryDatabase[],
  force: boolean,
  isCurrent: () => boolean,
  onChange: () => void
): Promise<boolean> {
  if (force) entries.forEach((entry) => invalidateWorkspaceViewMetadata(workspaceId, entry.viewId));
  const missing = entries.filter((entry) => {
    const cached = getCachedWorkspaceViewMetadata(workspaceId, entry.viewId);

    if (isLibraryViewMetadata(cached, entry, workspaceId)) return false;
    if (cached) invalidateWorkspaceViewMetadata(workspaceId, entry.viewId);
    return true;
  });
  const batches: LibraryDatabase[][] = [];

  for (let index = 0; index < missing.length; index += BATCH_SIZE) batches.push(missing.slice(index, index + BATCH_SIZE));
  let next = 0;
  let failed = false;

  const worker = async () => {
    while (isCurrent() && next < batches.length) {
      const batch = batches[next++];
      const token = captureWorkspaceViewMetadataAccessToken(workspaceId);

      try {
        const views = await getViews(workspaceId, batch.map((entry) => entry.viewId), 0);

        if (!isCurrent()) return;
        const byId = new Map(views.map((view) => [view.view_id, view]));
        const valid = batch.flatMap((entry) => {
          const view = byId.get(entry.viewId);

          return isLibraryViewMetadata(view, entry, workspaceId) ? [{ ...view, children: [] }] : [];
        });

        if (valid.length !== batch.length) failed = true;
        if (!primeWorkspaceViewMetadataFromServer(workspaceId, valid, token)) {
          failed = true;
          continue;
        }

        onChange();
      } catch {
        failed = true;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT_BATCHES, batches.length) }, worker));
  return failed;
}
