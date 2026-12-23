import { cn } from '@/lib/utils';

/** Shared presentation for the workspace sidebar's primary destinations. */
export function sidebarNavigationItem(active = false, className?: string) {
  return cn(
    'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-start text-sm [@media(pointer:coarse)]:min-h-[44px]',
    'transition-colors hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2',
    'focus-visible:ring-inset focus-visible:ring-border-theme-thick disabled:cursor-not-allowed disabled:opacity-50',
    active ? 'bg-fill-content-visible font-medium text-text-primary' : 'text-text-secondary',
    className
  );
}
