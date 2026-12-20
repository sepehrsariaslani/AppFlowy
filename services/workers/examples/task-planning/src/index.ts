import { databases } from '@hambaft/workers';
import { fields } from './config';

export default function mount(root: HTMLElement) {
  const fa = document.documentElement.lang === 'fa';
  return databases.subscribe('tasks', {}, data => {
    const rows = data.rows as { id: string; cells: Record<string, unknown> }[];
    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const status = String(row.cells[fields.status] ?? (fa ? 'بدون وضعیت' : 'No status'));
      groups.set(status, [...(groups.get(status) ?? []), row]);
    }
    root.replaceChildren();
    root.style.display = 'flex';
    root.style.gap = '1rem';
    root.style.flexWrap = 'wrap';
    for (const [status, tasks] of groups) {
      const column = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = status;
      column.append(heading);
      for (const task of tasks) {
        const card = document.createElement('article');
        card.textContent = String(task.cells[fields.title] ?? '');
        card.style.border = '1px solid currentColor';
        card.style.borderRadius = '0.5rem';
        card.style.padding = '0.5rem';
        card.style.marginBlock = '0.5rem';
        column.append(card);
      }
      root.append(column);
    }
  });
}
