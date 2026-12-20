import { databases } from '@hambaft/workers';
import { fields } from './config';

export default function mount(root: HTMLElement) {
  const fa = document.documentElement.lang === 'fa';
  return databases.subscribe('people', {}, data => {
    const rows = data.rows as { id: string; cells: Record<string, unknown> }[];
    const children = new Map<string, typeof rows>();
    for (const row of rows) {
      const parent = String(row.cells[fields.manager] ?? '');
      children.set(parent, [...(children.get(parent) ?? []), row]);
    }
    const seen = new Set<string>();
    function branch(parent: string): HTMLElement {
      const list = document.createElement('ul');
      for (const row of children.get(parent) ?? []) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        const item = document.createElement('li');
        item.textContent = String(row.cells[fields.name] ?? (fa ? 'بدون نام' : 'Unnamed'));
        if (children.has(row.id)) item.append(branch(row.id));
        list.append(item);
      }
      return list;
    }
    root.replaceChildren(branch(''));
    for (const row of rows) if (!seen.has(row.id)) {
      const item = document.createElement('p');
      item.textContent = String(row.cells[fields.name] ?? row.id);
      root.append(item);
    }
  });
}
