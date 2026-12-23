import { defaultSkillView, groupSkills, skillQuery, type LibrarySkill } from '../skill-library';

it('encodes saved filters and groups uncategorized skills without losing records', () => {
  const config = { ...defaultSkillView('board'), sort: 'category' as const, direction: 'asc' as const, category: ' تحقیق ' };
  const query = new URLSearchParams(skillQuery(config, ' پژوهش ', 50));

  expect(Object.fromEntries(query)).toEqual({ sort: 'category', direction: 'asc', category: 'تحقیق', q: 'پژوهش', offset: '50' });
  const items = ['تحقیق', '', 'تحقیق'].map((category, i) => ({
    id: String(i), version: 1, updated_at: '', data: { name: String(i), category }, agents: [],
  } as LibrarySkill));

  expect(groupSkills(items).map(group => [group.category, group.skills.length])).toEqual([['تحقیق', 2], ['', 1]]);
});
