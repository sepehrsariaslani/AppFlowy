import { forwardRef, type ComponentPropsWithoutRef } from 'react';

import { cn } from '@/lib/utils';

type SurfaceProps = ComponentPropsWithoutRef<'div'>;

/** The shared surfaces used by the database grid and the library catalog. */
export const DatabaseGridCellSurface = forwardRef<HTMLDivElement, SurfaceProps>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn('grid-row-cell relative min-h-fit', className)} {...props} />
);
DatabaseGridCellSurface.displayName = 'DatabaseGridCellSurface';

export const DatabaseGridRowSurface = forwardRef<HTMLDivElement, SurfaceProps>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn('grid-table-row-content relative flex min-h-[36px]', className)} {...props} />
);
DatabaseGridRowSurface.displayName = 'DatabaseGridRowSurface';

export const DatabaseGridValueSurface = forwardRef<HTMLDivElement, SurfaceProps>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn('grid-cell flex h-full w-full items-start overflow-hidden px-2 text-sm', className)} {...props} />
);
DatabaseGridValueSurface.displayName = 'DatabaseGridValueSurface';

export const DatabaseGridHeaderSurface = forwardRef<HTMLDivElement, SurfaceProps>(
  ({ className, ...props }, ref) => <div ref={ref} className={cn('relative flex h-full w-full items-center justify-start gap-[10px] rounded-none px-2 text-sm text-text-secondary hover:bg-fill-content-hover', className)} {...props} />
);
DatabaseGridHeaderSurface.displayName = 'DatabaseGridHeaderSurface';
