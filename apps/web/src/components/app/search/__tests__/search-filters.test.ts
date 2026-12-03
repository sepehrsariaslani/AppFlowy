import { View, ViewLayout } from '@/application/types';
import { defaultSearchFilters, indexSearchOutline, matchesSearchFilters } from '../search-filters';
import { customSearchDateBounds, parseSearchDay } from '../search-calendar';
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
  it('validates Persian leap days and converts to local Gregorian days', () => {
    expect(parseSearchDay('۱۴۰۳/۱۲/۳۰', 'persian')).toEqual(new Date(2025, 2, 20));
    expect(parseSearchDay('۱۴۰۴/۱۲/۳۰', 'persian')).toBeUndefined();
    expect(parseSearchDay('2026-02-29', 'gregory')).toBeUndefined();
    expect(customSearchDateBounds('۱۴۰۵/۰۹/۱۲', '۱۴۰۵/۰۹/۱۲', 'persian')).toEqual({
      start: new Date(2026, 11, 3).getTime(), end: new Date(2026, 11, 4).getTime(),
    });
    expect(customSearchDateBounds('2026-12-04', '2026-12-03', 'gregory')).toBeUndefined();
  });

  it('includes the entire chosen local end day and rejects incomplete ranges', () => {
    const pageAtNight = page('night', { last_edited_time: new Date(2026, 11, 2, 23, 59).toISOString() });
    const filters = { ...defaultSearchFilters, date: 'custom' as const, from: '2026-12-02', to: '2026-12-02' };
    expect(matchesSearchFilters(pageAtNight, filters, index, now)).toBe(true);
    expect(matchesSearchFilters(pageAtNight, { ...filters, to: '' }, index, now)).toBe(false);
    expect(matchesSearchFilters(page('next', { last_edited_time: new Date(2026, 11, 3).toISOString() }), filters, index, now)).toBe(false);
  });

  it('preserves exact i64 values and leaves string content untouched', () => {
    const raw = '{"created_by":626259007224418304,"last_edited_by":626259007224418305,"name":"text","children":[{"created_by":7}]}';
    expect(parseFolderAttributionResponse(raw)).toEqual({ created_by: '626259007224418304', last_edited_by: '626259007224418305', name: 'text', children: [{ created_by: 7 }] });
    expect(parseFolderAttributionResponse(JSON.stringify({name: '"created_by":626259007224418304'}))).toEqual({name: '"created_by":626259007224418304'});
    expect(parseFolderAttributionResponse('')).toBe('');
  });
});
