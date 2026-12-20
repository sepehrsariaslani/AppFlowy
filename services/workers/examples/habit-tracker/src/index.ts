import { databases } from '@hambaft/workers';
import { fields } from './config';

export default function mount(root: HTMLElement) {
  const fa = document.documentElement.lang === 'fa';
  const render = (data: { rows: unknown[] }) => {
    root.replaceChildren();
    for (const raw of data.rows) {
      const row = raw as { id: string; cells: Record<string, unknown> };
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = row.cells[fields.done] === true;
      label.style.display = 'block';
      label.append(check, ' ' + String(row.cells[fields.title] ?? ''));
      check.onchange = async () => {
        check.disabled = true;
        try {
          const current = await databases.get('habits', row.id);
          await databases.update('habits', row.id, { [fields.done]: check.checked }, current.revision);
        } catch {
          check.checked = !check.checked;
          label.title = fa ? 'ذخیره انجام نشد' : 'Could not save';
        } finally { check.disabled = false; }
      };
      root.append(label);
    }
  };
  return databases.subscribe('habits', {}, render);
}
