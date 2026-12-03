import { SearchService, ViewService } from '@/application/services/domains';
import { View, ViewLayout } from '@/application/types';
import { fetchWorkspaceSearchPage, mergeWorkspaceSearchRows, workspaceSearchHref } from '../cross-workspace-search';

jest.mock('@/application/services/domains', () => ({
  SearchService: { searchWorkspaceDocumentPage: jest.fn(), searchWorkspaceDocuments: jest.fn() },
  ViewService: { refresh: jest.fn() },
}));

const workspace = '00000000-0000-4000-8000-000000000001';
const foreign = '00000000-0000-4000-8000-000000000002';
const id = '00000000-0000-4000-8000-000000000003';
const scope = { id: workspace, name: 'Team' };
const view: View = { view_id: id, name: 'Page', workspace_id: workspace, layout: ViewLayout.Document, icon: null, extra: null, children: [], is_private: false, is_published: false };
const allowed = new Set([workspace]);
const names = new Map([[workspace, 'Team']]);
const signal = () => new AbortController().signal;

describe('cross workspace search', () => {
  beforeEach(() => jest.clearAllMocks());
  it('hydrates only allowed results and preserves pagination and workspace identity', async () => {
    (SearchService.searchWorkspaceDocumentPage as jest.Mock).mockResolvedValue({
      items: [{ object_id: id, workspace_id: workspace, content: 'ok' }, { object_id: id, workspace_id: foreign }],
      next_offset: 10, has_more: true,
    });
    (ViewService.refresh as jest.Mock).mockResolvedValue(view);
    const result = await fetchWorkspaceSearchPage(scope, 'query', 0, allowed, names, signal(), 'id');
    expect(result.rows).toHaveLength(1);
    expect(result.nextOffset).toBe(10);
    expect(ViewService.refresh).toHaveBeenCalledTimes(1);
    expect(ViewService.refresh).toHaveBeenCalledWith(workspace, id);
    expect(workspaceSearchHref(result.rows[0], view)).toBe('/app/' + workspace + '/' + id);
    expect(mergeWorkspaceSearchRows(result.rows, result.rows)).toHaveLength(1);
  });
  it('rejects unauthorized query scope and does not display mismatched page metadata', async () => {
    await expect(fetchWorkspaceSearchPage({ id: foreign, name: 'Other' }, 'q', 0, allowed, names, signal(), 'id')).rejects.toThrow();
    expect(SearchService.searchWorkspaceDocumentPage).not.toHaveBeenCalled();
    (SearchService.searchWorkspaceDocumentPage as jest.Mock).mockResolvedValue({ items: [{ object_id: id, workspace_id: workspace }], has_more: false });
    (ViewService.refresh as jest.Mock).mockResolvedValue({ ...view, workspace_id: foreign });
    expect((await fetchWorkspaceSearchPage(scope, 'q', 0, allowed, names, signal(), 'id')).rows).toEqual([]);
  });
  it('preserves row targeting and rejects revoked or mismatched fresh metadata', () => {
    const row = { id, view, workspaceId: workspace, rowId: 'row-1' };
    expect(workspaceSearchHref(row, { ...view, layout: ViewLayout.Grid })).toBe('/app/' + workspace + '/' + id + '?r=row-1');
    expect(workspaceSearchHref(row, { ...view, deleted_at: '2026-12-03' })).toBeUndefined();
    expect(workspaceSearchHref(row, { ...view, workspace_id: foreign })).toBeUndefined();
  });
});
