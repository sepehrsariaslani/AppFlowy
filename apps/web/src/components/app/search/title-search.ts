import type { View } from '@/application/types';
import { isSpaceView } from '@/application/view-utils';

/** Normalize the text for matching only; never change the stored title. */
export function normalizeTitleSearch(value: string): string {
  return value.normalize('NFKC').toLowerCase()
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) -
      (digit.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)))
    .replace(/[\u200C\u200D\s]+/g, ' ').trim();
}

/** Search the already-authorized outline only. Hidden shared-space roots may
 * have readable children, but deleted subtrees are never searched. */
export function searchOutlineTitles(views: View[], query: string): View[] {
  const keyword = normalizeTitleSearch(query);
  if (!keyword) return [];
  const seen = new Set<string>();
  const matches: Array<{ view: View; rank: number; index: number }> = [];
  const stack = [...views].reverse();
  while (stack.length) {
    const view = stack.pop()!;
    if (view.deleted_at || seen.has(view.view_id)) continue;
    seen.add(view.view_id);
    if (!isSpaceView(view) && !view.extra?.is_hidden_space && view.view_id !== view.workspace_id) {
      const title = normalizeTitleSearch(view.name || '');
      const compactTitle = title.replace(/ /g, '');
      const compactQuery = keyword.replace(/ /g, '');
      const rank = title === keyword ? 0 : title.startsWith(keyword) ? 1 :
        title.includes(keyword) ? 2 : compactTitle.includes(compactQuery) ? 3 : -1;
      if (rank >= 0) matches.push({ view, rank, index: matches.length });
    }
    const children = view.children || [];
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }
  return matches.sort((a, b) => a.rank - b.rank || a.index - b.index).map(({ view }) => view);
}
