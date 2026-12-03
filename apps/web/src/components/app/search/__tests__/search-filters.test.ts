import { View, ViewLayout } from '@/application/types';
import { defaultSearchFilters, indexSearchOutline, matchesSearchFilters } from '../search-filters';
import { parseFolderAttributionResponse } from '@/application/services/js-services/http/folder-attribution-response';

const page = (id: string, extra: Partial<View> = {}): View => ({
  view_id: id, name: id, layout: ViewLayout.Document, icon: null, extra: null,
  children: [], is_private: false, is_published: false, ...extra,
});

describe('workspace search metadata filters', () => {
  const now = new Date(2026, 11, 3, 12);
  const a = page('a', { created_by: '626259007224418304', last_edited_time: new Date(2026, 11, 2).toISOString() });
  const b = page('b', { created_by: '626259007224418305', last_edited_time: new Date(2026, 10, 1).toISOString() });
  const index = indexSearchOutline([page('space-a', { is_space: true, children: [a] }), page('space-b', { is_space: true, children: [b] })]);
  it('combines exact author, space and local calendar date without inventing missing metadata', () => {
    const filters = { ...defaultSearchFilters, space: 'space-a', author: '626259007224418304', date: 'week' as const };
    expect(matchesSearchFilters(a, filters, index, now)).toBe(true);
    expect(matchesSearchFilters(b, filters, index, now)).toBe(false);
    expect(matchesSearchFilters(page('unknown'), filters, index, now)).toBe(false);
    expect(matchesSearchFilters(a, { ...filters, date: 'today' }, index, now)).toBe(false);
    expect(matchesSearchFilters(a, { ...filters, attribution: 'last_edited_by' }, index, now)).toBe(false);
  });
  it('never matches a rounded numeric author ID', () => {
    expect(matchesSearchFilters(page('x', { created_by: 626259007224418304 }), { ...defaultSearchFilters, author: '626259007224418304' }, index, now)).toBe(false);
  });
  it('preserves exact i64 values and leaves string content untouched', () => {
    const raw = '{"created_by":626259007224418304,"last_edited_by":626259007224418305,"name":"text","children":[{"created_by":7}]}';
    expect(parseFolderAttributionResponse(raw)).toEqual({ created_by: '626259007224418304', last_edited_by: '626259007224418305', name: 'text', children: [{ created_by: 7 }] });
    expect(parseFolderAttributionResponse(JSON.stringify({name: '"created_by":626259007224418304'}))).toEqual({name: '"created_by":626259007224418304'});
    expect(parseFolderAttributionResponse('')).toBe('');
  });
});
