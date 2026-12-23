import { useMemo } from 'react';

import { ViewIcon, ViewIconType, ViewLayout } from '@/application/types';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import { cn } from '@/lib/utils';
import { isFlagEmoji } from '@/utils/emoji';

const CUSTOM_ICON_PATH = /^(?:https?:\/\/|file:\/\/|\/|[A-Za-z]:\\)/;

/** Infer the legacy row-meta icon encoding in the same order as Desktop. */
export function resolveGalleryRowIcon(rawIcon: string): ViewIcon | null {
  if (!rawIcon) return null;

  try {
    const value = JSON.parse(rawIcon) as { groupName?: unknown; iconName?: unknown };

    if (typeof value?.groupName === 'string' && typeof value.iconName === 'string') {
      return { ty: ViewIconType.Icon, value: rawIcon };
    }
  } catch {
    // Emoji and custom-image values are intentionally not JSON.
  }

  if (CUSTOM_ICON_PATH.test(rawIcon)) return { ty: ViewIconType.URL, value: rawIcon };
  return { ty: ViewIconType.Emoji, value: rawIcon };
}

export function GalleryRowIcon({ className, icon, iconSize = 16 }: { className?: string; icon: string; iconSize?: number }) {
  const resolvedIcon = useMemo(() => resolveGalleryRowIcon(icon), [icon]);

  if (!resolvedIcon) return null;

  return (
    <span aria-hidden='true' style={{ width: iconSize, height: iconSize }}
      className={cn('flex shrink-0 items-center justify-center', className)}>
      <PageIcon
        className={cn(
          'h-full w-full text-base leading-4 text-[var(--gallery-card-hint)]',
          resolvedIcon.ty === ViewIconType.Emoji && isFlagEmoji(resolvedIcon.value) && 'icon'
        )}
        hideLayoutFallback
        iconSize={iconSize}
        view={{ icon: resolvedIcon, layout: ViewLayout.Document }}
      />
    </span>
  );
}

export default GalleryRowIcon;
