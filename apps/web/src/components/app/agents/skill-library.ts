import type { Named } from './api';

export const layouts = ['table','gallery','board'] as const;
export type SkillLayout = typeof layouts[number];
export type SkillSort = 'updated' | 'name' | 'category';
export type SkillViewConfig = {
  layout: SkillLayout;
  sort: SkillSort;
  direction: 'asc' | 'desc';
  category: string;
};
export type SkillView = { id: string; name: string; config: SkillViewConfig; version: number };
export type LibrarySkill = Named & { agents: { id: string; name: string }[] };
export type SkillPage = {
  items: LibrarySkill[];
  categories: string[];
  total: number;
  nextOffset: number | null;
};

export function defaultSkillView(layout: SkillLayout): SkillViewConfig {
  return { layout, sort: 'updated', direction: 'desc', category: '' };
}

export function skillQuery(config: SkillViewConfig, search: string, offset: number) {
  return new URLSearchParams({
    sort: config.sort, direction: config.direction, category: config.category.trim(),
    q: search.trim(), offset: String(offset),
  }).toString();
}

export function groupSkills(items: LibrarySkill[]) {
  const groups = new Map<string, LibrarySkill[]>();

  for (const item of items) {
    const category = item.data.category?.trim() || '';
    const group = groups.get(category) ?? [];

    group.push(item);
    groups.set(category, group);
  }

  return Array.from(groups, ([category, skills]) => ({ category, skills }));
}
