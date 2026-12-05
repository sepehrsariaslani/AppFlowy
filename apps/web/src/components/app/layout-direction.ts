export type LayoutDirection = 'ltr' | 'rtl';

/** Shift the page away from its persistent drawer in the active reading direction. */
export function getDrawerContentTransform(drawerOpened: boolean, drawerWidth: number, direction: LayoutDirection): string {
  if (!drawerOpened) return 'none';

  const offset = direction === 'rtl' ? -drawerWidth : drawerWidth;

  return `translateX(${offset}px)`;
}
