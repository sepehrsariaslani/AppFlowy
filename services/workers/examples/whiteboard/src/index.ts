import { databases } from '@hambaft/workers';
import { fields } from './config';

export default function mount(root: HTMLElement) {
  const fa = document.documentElement.lang === 'fa';
  const board = document.createElement('div');
  board.style.cssText = 'position:relative;min-height:320px;border:1px solid currentColor;overflow:hidden';
  root.replaceChildren(board);
  board.title = fa ? 'برای افزودن شکل دوبار کلیک کنید' : 'Double-click to add a shape';
  board.ondblclick = event => {
    if (event.target !== board) return;
    const rect = board.getBoundingClientRect();
    const x = Math.round(event.clientX - rect.left), y = Math.round(event.clientY - rect.top);
    const form = document.createElement('div'), input = document.createElement('input'), save = document.createElement('button');
    form.style.cssText = `position:absolute;left:${Math.max(0, x - 80)}px;top:${y}px`;
    input.placeholder = fa ? 'عنوان شکل' : 'Shape title';
    input.setAttribute('aria-label', input.placeholder);
    save.textContent = fa ? 'افزودن' : 'Add';
    form.append(input, save);
    save.onclick = async () => {
      if (!input.value.trim()) return;
      save.disabled = true;
      try {
        await databases.create('shapes', {
          [fields.title]: input.value.trim(), [fields.x]: x, [fields.y]: y,
        });
        form.remove();
      } catch {
        input.setCustomValidity(fa ? 'ذخیره انجام نشد' : 'Could not save');
        input.reportValidity();
        input.oninput = () => input.setCustomValidity('');
      } finally { save.disabled = false; }
    };
    board.append(form);
    input.focus();
  };
  return databases.subscribe('shapes', {}, data => {
    for (const shape of board.querySelectorAll('[data-shape]')) shape.remove();
    for (const raw of data.rows) {
      const row = raw as { cells: Record<string, unknown> };
      const shape = document.createElement('div');
      const x = Math.max(0, Math.min(95, Number(row.cells[fields.x]) / Math.max(1, board.clientWidth) * 100 || 0));
      const y = Math.max(0, Math.min(290, Number(row.cells[fields.y]) || 0));
      shape.style.cssText = `position:absolute;left:${x}%;top:${y}px;border:1px solid currentColor;border-radius:.5rem;padding:.5rem`;
      shape.dataset.shape = 'true';
      shape.textContent = String(row.cells[fields.title] ?? '');
      board.append(shape);
    }
  });
}
