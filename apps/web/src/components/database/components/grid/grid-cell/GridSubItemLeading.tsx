import { useTranslation } from 'react-i18next';

import { ReactComponent as ChevronRightIcon } from '@/assets/icons/alt_arrow_right.svg';
import { cn } from '@/lib/utils';

interface GridSubItemLeadingProps {
  rowId: string;
  depth: number;
  childCount: number;
  expanded: boolean;
  countOnly?: boolean;
  onToggle?: (rowId: string) => void;
}

export function GridSubItemLeading({ rowId, depth, childCount, expanded, countOnly, onToggle }: GridSubItemLeadingProps) {
  const { t, i18n } = useTranslation();

  if (countOnly) {
    const displayCount = new Intl.NumberFormat(i18n?.resolvedLanguage || 'en').format(childCount);
    const description = t('grid.subItemInclude.count', { count: childCount, displayCount });

    return (
      <span className='me-1 shrink-0 rounded border border-border-primary px-1 text-xs text-text-secondary' title={description}>
        <span aria-hidden='true'>{displayCount}</span>
        <span className='sr-only'>{description}</span>
      </span>
    );
  }

  return (
    <span
      className='flex shrink-0 items-center'
      // Keep the native tree-control lane even on leaves, and cap visual depth independently of nesting.
      style={{ width: 22, marginInlineStart: Math.max(0, Math.min(depth, 5)) * 12 }}
      data-testid={`grid-sub-items-leading-${rowId}`}
    >
      {childCount > 0 && onToggle && (
        <button
          type='button'
          className='inline-flex h-6 w-full shrink-0 items-center justify-center rounded text-text-secondary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2'
          aria-expanded={expanded}
          aria-label={t(expanded ? 'nativeSubItems.collapse' : 'nativeSubItems.expand')}
          data-testid={`grid-sub-items-toggle-${rowId}`}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(rowId);
          }}
        >
          <ChevronRightIcon aria-hidden='true' className={cn('size-4', expanded ? 'rotate-90' : 'rtl:rotate-180')} />
        </button>
      )}
    </span>
  );
}
