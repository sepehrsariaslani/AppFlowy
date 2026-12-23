import { forwardRef, type ComponentPropsWithoutRef } from 'react';

import { cn } from '@/lib/utils';

type SurfaceProps = ComponentPropsWithoutRef<'div'>;

/** Shared row surfaces for database lists and the library catalog. */
export const DatabaseListRowSurface = forwardRef<HTMLDivElement, SurfaceProps & { tinted?: boolean; dragging?: boolean }>(
  ({ className, tinted, dragging, ...props }, ref) => (
    <div ref={ref} className={cn('group/list-row relative flex w-full min-w-0 items-center', tinted && 'rounded-300', dragging && 'opacity-40', className)} {...props} />
  )
);
DatabaseListRowSurface.displayName = 'DatabaseListRowSurface';

export const DatabaseListContentSurface = forwardRef<HTMLDivElement, SurfaceProps & { stacked?: boolean; comfortable?: boolean }>(
  ({ className, stacked, comfortable, ...props }, ref) => (
    <div ref={ref} className={cn(
      'flex min-w-0 flex-1 cursor-pointer overflow-hidden rounded-300 p-2',
      'group-focus-within/list-row:bg-fill-content-hover group-hover/list-row:bg-fill-content-hover',
      stacked ? 'flex-col items-stretch' : 'items-center',
      comfortable && 'py-3', className
    )} {...props} />
  )
);
DatabaseListContentSurface.displayName = 'DatabaseListContentSurface';
