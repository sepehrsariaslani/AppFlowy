import { View, ViewLayout } from '@/application/types';

import { normalizeTitleSearch, searchOutlineTitles } from '../title-search';

function page(view_id: string, name: string, children: View[] = [], extra: View['extra'] = null): View {
  return { view_id, name, children, extra, layout: ViewLayout.Document, icon: null, is_private: false, is_published: false };
}

describe('outline title search', () => {
  it('normalizes Persian and Arabic characters, digits, diacritics and spacing', () => {
    expect(normalizeTitleSearch('كِتاب‌هاي ۱۲٣')).toBe('کتاب های 123');
    expect(searchOutlineTitles([page('a', 'كتاب‌های من')], 'کتابهای').map(v => v.view_id)).toEqual(['a']);
    expect(searchOutlineTitles([page('a', 'کتاب')], '   ')).toEqual([]);
  });

  it('ranks exact and prefix matches before substring matches without mutating outline', () => {
    const views = [page('a', 'طرح کتاب'), page('b', 'کتاب پروژه'), page('c', 'کتاب')];
    expect(searchOutlineTitles(views, 'کتاب').map(v => v.view_id)).toEqual(['c', 'b', 'a']);
    expect(views.map(v => v.view_id)).toEqual(['a', 'b', 'c']);
  });

  it('excludes space roots and deleted subtrees, keeps readable shared children and deduplicates cycles', () => {
    const child = page('child', 'کتاب');
    child.children = [child];
    const shared = page('shared', 'کتاب', [child], { is_space: true, is_hidden_space: true });
    const deleted = { ...page('deleted', 'کتاب', [page('hidden', 'کتاب')]), deleted_at: 1 } as View;
    expect(searchOutlineTitles([shared, deleted, child], 'کتاب').map(v => v.view_id)).toEqual(['child']);
  });
});
