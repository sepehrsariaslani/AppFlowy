import type { KeyboardEvent } from 'react';

/** Arrow navigation is scoped to the real sidebar tree. Buttons inside a row
 * (icon, more, add) retain their native behavior and permission checks. */
export function handleSidebarTitleKey(event: KeyboardEvent<HTMLButtonElement>, options: {
  expanded: boolean;
  canExpand: boolean;
  toggle: (expanded: boolean) => void;
}) {
  if (event.target !== event.currentTarget || event.defaultPrevented || event.nativeEvent.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const current = event.currentTarget;
  const root = current.closest('[data-sidebar-keyboard-tree]');
  if (!root) return;
  const titles = Array.from(root.querySelectorAll<HTMLButtonElement>('button[data-sidebar-keyboard-row]'))
    .filter(button => !button.disabled && !button.closest('[aria-hidden="true"]'));
  const index = titles.indexOf(current);
  if (index < 0) return;
  const rtl = getComputedStyle(current).direction === 'rtl';
  const expandKey = rtl ? 'ArrowLeft' : 'ArrowRight';
  const collapseKey = rtl ? 'ArrowRight' : 'ArrowLeft';
  let target: HTMLButtonElement | undefined;
  switch (event.key) {
    case 'ArrowDown': target = titles[index + 1]; break;
    case 'ArrowUp': target = titles[index - 1]; break;
    case 'Home': target = titles[0]; break;
    case 'End': target = titles[titles.length - 1]; break;
    case expandKey:
      if (options.canExpand && !options.expanded) options.toggle(true);
      else if (options.expanded) target = titles.find(button => button.dataset.sidebarParent === current.dataset.sidebarKeyboardRow);
      break;
    case collapseKey:
      if (options.canExpand && options.expanded) options.toggle(false);
      else if (current.dataset.sidebarParent) target = titles.find(button => button.dataset.sidebarKeyboardRow === current.dataset.sidebarParent);
      break;
    default: return;
  }
  event.preventDefault();
  event.stopPropagation();
  if (target) {
    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
}
