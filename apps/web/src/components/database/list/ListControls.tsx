import type { MouseEventHandler } from 'react';
import { useTranslation } from 'react-i18next';

import { toIntlLocale } from '@/i18n/intl-locale';

import { useNewRowDispatch } from '@/application/database-yjs/dispatch';
import { ReactComponent as PlusIcon } from '@/assets/icons/plus.svg';
import { RowCreationSpinner, useRowCreationAction } from '@/components/database/hooks/useRowCreationAction';
import { cn } from '@/lib/utils';

export function ListLoadingIndicator({ fillAvailable = false }: { fillAvailable?: boolean }) {
  const { t } = useTranslation();

  return (
    <div
      aria-label={t('grid.row.loadingRows')}
      className={cn('flex w-full justify-center pt-[30px]', fillAvailable && 'h-full items-center')}
      role='status'
    >
      <span className='h-9 w-9 animate-spin rounded-full border-[3px] border-border-primary border-t-fill-theme-thick motion-reduce:animate-none' />
    </div>
  );
}

export function ListLoadMore({
  groupId,
  onLoadMore,
  remainingCount,
}: {
  groupId?: string;
  onLoadMore: MouseEventHandler<HTMLButtonElement>;
  remainingCount: number;
}) {
  const { t, i18n } = useTranslation();
  const locale = toIntlLocale(i18n?.resolvedLanguage ?? i18n?.language);
  const remaining = remainingCount.toLocaleString(locale, { useGrouping: false });

  return (
    <button
      className='ml-10 rtl:ml-0 rtl:mr-10 flex h-8 w-[calc(100%_-_2.5rem)] items-center gap-2 rounded-[4px] text-left rtl:text-right text-sm font-medium text-text-tertiary hover:bg-fill-content-hover focus-visible:ring-1 focus-visible:ring-fill-theme-thick'
      data-group-id={groupId}
      data-testid='list-load-more'
      onClick={onLoadMore}
      type='button'
    >
      <PlusIcon aria-hidden='true' className='h-4 w-4' />
      {t('grid.row.loadMore')} ({remaining})
    </button>
  );
}

export function ListLoadMoreIndicator() {
  const { t } = useTranslation();

  return (
    <div aria-label={t('grid.row.loadingRows')} className='flex h-14 items-center justify-center' role='status'>
      <span className='h-6 w-6 animate-spin rounded-full border-2 border-border-primary border-t-fill-theme-thick motion-reduce:animate-none' />
    </div>
  );
}

export function ListNewRow() {
  const { t } = useTranslation();
  const createRow = useNewRowDispatch();
  const { pending, run } = useRowCreationAction();

  return (
    <button
      className='ml-10 rtl:ml-0 rtl:mr-10 flex h-10 w-[calc(100%_-_2.5rem)] items-center gap-1.5 rounded-[4px] px-2 text-left rtl:text-right text-sm text-text-tertiary hover:bg-fill-content-hover'
      data-testid='list-new-row'
      disabled={pending}
      aria-busy={pending}
      onClick={() => void run(() => createRow({ openAfterCreate: true, tailing: true }))}
      type='button'
    >
      {pending ? <RowCreationSpinner /> : <PlusIcon aria-hidden='true' className='h-4 w-4' />}
      {t('grid.row.newRow')}
    </button>
  );
}
