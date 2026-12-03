import type { View } from '@/application/types';
import { canonicalizeUserUid } from '@/application/user-uid';
import { isSpaceView } from '@/application/view-utils';
import { customSearchDateBounds, type SearchCalendar } from './search-calendar';

export type SearchFilters = {
  space: string;
  author: string;
  attribution: 'created_by' | 'last_edited_by';
  date: 'any' | 'today' | 'week' | 'month' | 'custom';
  calendar: SearchCalendar;
  from: string;
  to: string;
  dateField: 'created_at' | 'last_edited_time';
};
export const defaultSearchFilters: SearchFilters = {
  space: '', author: '', attribution: 'created_by', date: 'any', dateField: 'last_edited_time',
  calendar: 'gregory', from: '', to: '',
};
export const hasSearchFilters = (filters: SearchFilters) =>
  Boolean(filters.space || filters.author || filters.date !== 'any');

export function indexSearchOutline(outline: View[]) {
  const pages = new Map<string, View>();
  const spaces = new Map<string, View>();
  const spaceByPage = new Map<string, string>();
  const seen = new Set<string>();
  const stack = [...outline].reverse().map(view => ({ view, space: '' }));
  while (stack.length) {
    const entry = stack.pop()!;
    const { view } = entry;
    if (view.deleted_at || seen.has(view.view_id)) continue;
    seen.add(view.view_id);
    const isSpace = isSpaceView(view) || Boolean(view.extra?.is_hidden_space);
    const space = isSpace ? view.view_id : entry.space;
    if (isSpace) {
      if (!view.extra?.is_hidden_space) spaces.set(view.view_id, view);
    } else if (view.view_id !== view.workspace_id) {
      pages.set(view.view_id, view);
      if (space) spaceByPage.set(view.view_id, space);
    }
    const children = view.children || [];
    for (let i = children.length - 1; i >= 0; i--) stack.push({ view: children[i], space });
  }
  return { pages, spaces, spaceByPage };
}

/** Prepare the bounds once per result snapshot, not once per page. */
export function createSearchFilterPredicate(filters: SearchFilters, index: ReturnType<typeof indexSearchOutline>, now = new Date()) {
  const customBounds = filters.date === 'custom' ? customSearchDateBounds(filters.from, filters.to, filters.calendar) : undefined;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (filters.date === 'week' ? 6 : filters.date === 'month' ? 29 : 0));
  return (view: View): boolean => {
    if (view.deleted_at || isSpaceView(view) || view.extra?.is_hidden_space) return false;
    const metadata = index.pages.get(view.view_id) ?? view;
    if (metadata.deleted_at) return false;
    if (filters.space && index.spaceByPage.get(view.view_id) !== filters.space) return false;
    if (filters.author && canonicalizeUserUid(metadata[filters.attribution]) !== filters.author) return false;
    if (filters.date !== 'any') {
      const date = metadata[filters.dateField];
      const timestamp = date ? Date.parse(date) : NaN;
      if (!Number.isFinite(timestamp) || timestamp > now.getTime()) return false;
      if (filters.date === 'custom') {
        if (!customBounds || timestamp < customBounds.start || timestamp >= customBounds.end) return false;
      } else if (timestamp < start.getTime()) return false;
    }
    return true;
  };
}

export function matchesSearchFilters(view: View, filters: SearchFilters, index: ReturnType<typeof indexSearchOutline>, now = new Date()): boolean {
  return createSearchFilterPredicate(filters, index, now)(view);
}
