import { ERROR_CODE } from '@/application/constants';
import { SearchService, ViewService } from '@/application/services/domains';
import type { SearchDocumentPageResponse } from '@/application/services/domains/search';
import { View, ViewLayout } from '@/application/types';
import { determineErrorType, isPermissionDeniedError, isRecordNotFoundError } from '@/application/utils/error-utils';
import { getFirstChildView, isDatabaseLayout, isSpaceView } from '@/application/view-utils';
import { normalizeAppRouteId } from '@/utils/url';

import { describeEvidence, evidenceBlockId, primaryEvidence } from './search-evidence';
import type { SearchViewListItem } from './ViewList';

export type WorkspaceSearchScope = { id: string; name: string };
export type WorkspaceSearchRow = SearchViewListItem & { workspaceId: string };
export type WorkspaceSearchPage = { rows: WorkspaceSearchRow[]; nextOffset: number | null; legacy: boolean; incomplete: boolean };

function isUnavailable(error: unknown) {
  return isPermissionDeniedError(error) || isRecordNotFoundError(error) ||
    (error as { code?: number } | null)?.code === ERROR_CODE.RECORD_DELETED;
}

function isReadablePage(view: View | undefined, id: string, workspace: string): view is View {
  return Boolean(view && view.view_id === id && !view.deleted_at && !isSpaceView(view) &&
    !view.extra?.is_hidden_space && (!view.workspace_id || view.workspace_id === workspace) && id !== workspace);
}

export async function fetchWorkspaceSearchPage(scope: WorkspaceSearchScope, query: string, offset: number,
  allowedWorkspaceIds: ReadonlySet<string>, names: ReadonlyMap<string, string>, signal: AbortSignal, streamId: string): Promise<WorkspaceSearchPage> {
  if (signal.aborted || !allowedWorkspaceIds.has(scope.id)) throw new Error('Invalid workspace search scope');
  let page: SearchDocumentPageResponse;
  let legacy = false;
  try {
    page = await SearchService.searchWorkspaceDocumentPage(scope.id, query, offset, streamId, signal);
  } catch (error) {
    const identity = determineErrorType(error);
    // Fallback only for a missing HTTP route, not a server permission or object error.
    if (signal.aborted || offset !== 0 || identity.sourceDomain !== 'http' ||
        ![404, 405].includes(identity.statusCode ?? identity.code ?? 0)) throw error;
    const items = await SearchService.searchWorkspaceDocuments(scope.id, query, signal);
    page = { items, has_more: false, next_offset: null };
    legacy = true;
  }
  const rows: WorkspaceSearchRow[] = [];
  let incomplete = false;
  const seen = new Set<string>();
  const metadata = new Map<string, View>();
  // Sequential metadata reads per workspace bound the number of concurrent requests.
  for (const item of page.items ?? []) {
    if (signal.aborted) break;
    const workspaceId = item.workspace_id || scope.id;
    if (!allowedWorkspaceIds.has(workspaceId)) continue;
    const candidates = Array.from(new Set([item.database_view_id, item.object_id, item.database_id].filter((id): id is string => Boolean(id))));
    let view: View | undefined;
    for (const id of candidates) {
      if (signal.aborted) break;
      try {
        const key = workspaceId + ':' + id;
        const candidate = metadata.get(key) ?? await ViewService.refresh(workspaceId, id);
        if (signal.aborted) break;
        if (!isReadablePage(candidate, id, workspaceId)) continue;
        metadata.set(key, candidate);
        view = candidate;
        break;
      } catch (error) {
        if (!isUnavailable(error)) incomplete = true;
      }
    }
    if (signal.aborted || !view) continue;
    const rowId = item.database_row_id || undefined;
    const id = JSON.stringify([workspaceId, view.view_id, rowId ?? '']);
    if (seen.has(id)) continue;
    seen.add(id);
    const evidence = primaryEvidence(item);
    const name = (rowId && item.title?.trim()) || view.name?.trim();
    const workspaceName = names.get(workspaceId) || scope.name;
    rows.push({
      id, view, workspaceId, rowId, blockId: evidenceBlockId(item, evidence),
      title: name ? name + ' · ' + workspaceName : workspaceName,
      subtitle: workspaceName,
      preview: (item.content || item.preview)?.trim() || undefined,
      evidence: evidence ? describeEvidence(evidence) : undefined,
    });
  }
  const next = page.next_offset;
  return { rows, legacy, incomplete, nextOffset: page.has_more && typeof next === 'number' && Number.isSafeInteger(next) && next > offset ? next : null };
}

export function mergeWorkspaceSearchRows(previous: WorkspaceSearchRow[], next: WorkspaceSearchRow[]) {
  return [...new Map([...previous, ...next].map(row => [row.id, row])).values()];
}

/** Only build a route after fresh authorized metadata has been returned. The
 * destination still passes the normal AppAuthLayer and page permission gates. */
export function workspaceSearchHref(row: WorkspaceSearchRow, fresh: View): string | undefined {
  if (!isReadablePage(fresh, row.view.view_id, row.workspaceId)) return;
  const target = getFirstChildView(fresh) ?? fresh;
  if (target.deleted_at || target.extra?.is_hidden_space) return;
  const workspace = normalizeAppRouteId(row.workspaceId);
  const viewId = normalizeAppRouteId(target.view_id);
  if (!workspace || !viewId || (target.workspace_id && target.workspace_id !== row.workspaceId)) return;
  const params = new URLSearchParams();
  if (row.rowId && isDatabaseLayout(target.layout)) params.set('r', row.rowId);
  else if (row.blockId && target.layout === ViewLayout.Document) params.set('blockId', row.blockId);
  return '/app/' + workspace + '/' + viewId + (params.size ? '?' + params.toString() : '');
}
