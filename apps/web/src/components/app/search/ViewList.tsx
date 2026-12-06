import CircularProgress from '@mui/material/CircularProgress';
import { type ReactNode, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { View } from '@/application/types';
import { useToView } from '@/components/app/app.hooks';
import ListItem from '@/components/app/search/ListItem';
import type { SearchResultEvidence } from '@/components/app/search/search-evidence';
import PageIcon from '@/components/_shared/view-icon/PageIcon';
import { SearchPreviewContext } from './SearchPreviewContext';
import { createHotkey, HOT_KEY_NAME } from '@/utils/hotkeys';

export interface SearchViewListItem {
  id: string;
  view: View;
  rowId?: string | null;
  /** The block to open the page at, such as the image that matched. */
  blockId?: string;
  title?: string;
  subtitle?: string;
  preview?: string;
  /** Shown instead of the preview when the result matched through an image or PDF. */
  evidence?: SearchResultEvidence;
}

/** Calendar-day groups follow the user's local timezone. */
export function recentGroup(value?: string, now = new Date()): 'today' | 'yesterday' | 'pastWeek' | 'older' {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return 'older';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  const week = new Date(today); week.setDate(week.getDate() - 7);
  if (date >= today) return 'today';
  if (date >= yesterday) return 'yesterday';
  if (date >= week) return 'pastWeek';
  return 'older';
}

/** Open a result at its row, or at the block that matched. */
function resultTarget(item: SearchViewListItem): string | undefined {
  return item.rowId || item.blockId || undefined;
}

function ViewList({
  title,
  items,
  views,
  onClose,
  loading,
  loadingMore,
  hasMore,
  header,
  query,
  selectionKey = query,
  onLoadMore,
  onSelectResult,
  groupByRecent = false,
}: {
  title: string;
  items?: SearchViewListItem[];
  views?: View[];
  onClose: () => void;
  loading: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  header?: ReactNode;
  query?: string;
  /** Identifies a search session when the same query can belong to different workspaces. */
  selectionKey?: string;
  onLoadMore?: () => void;
  /** Optional verified navigation for results in another workspace. */
  onSelectResult?: (item: SearchViewListItem) => void;
  groupByRecent?: boolean;
}) {
  const { t } = useTranslation();
  const showPreview = useContext(SearchPreviewContext);
  const [selection, setSelection] = useState<{ key?: string; id: string }>();
  const navigateToView = useToView();
  const ref = useRef<HTMLDivElement>(null);
  const listItems = useMemo<SearchViewListItem[] | undefined>(() => {
    if (items) return items;

    return views?.map((view) => ({
      id: view.view_id,
      view,
    }));
  }, [items, views]);

  const selectedItemId =
    selection?.key === selectionKey && listItems?.some((item) => item.id === selection?.id) ? selection?.id : '';

  const previewItem = listItems?.find((item) => item.id === selectedItemId) ?? listItems?.[0];

  // A snapshot can change rank without changing the target. Forget removed targets
  // immediately so a later snapshot cannot restore an obsolete keyboard selection.
  if (selection && !selectedItemId) {
    setSelection(undefined);
  }

  useLayoutEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!listItems?.length || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest('button, select, textarea, [contenteditable=true]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      // Tab from a real input must reach mode/filter controls and dialog focus management.
      if (e.key === 'Tab' && e.target instanceof HTMLInputElement) return;
      if (createHotkey(HOT_KEY_NAME.ENTER)(e) && selectedItemId) {
        e.preventDefault();
        e.stopPropagation();
        const selectedItem = listItems.find((item) => item.id === selectedItemId);

        if (selectedItem) {
          if (onSelectResult) onSelectResult(selectedItem);
          else {
            void navigateToView(selectedItem.view.view_id, resultTarget(selectedItem));
            onClose();
          }
        }
      } else if (
        createHotkey(HOT_KEY_NAME.DOWN)(e) ||
        createHotkey(HOT_KEY_NAME.UP)(e) ||
        createHotkey(HOT_KEY_NAME.TAB)(e)
      ) {
        e.preventDefault();
        const currentIndex = listItems.findIndex((item) => item.id === selectedItemId);
        let nextItemId = '';

        if (currentIndex === -1) {
          nextItemId = listItems[0].id;
        } else {
          if (createHotkey(HOT_KEY_NAME.DOWN)(e) || createHotkey(HOT_KEY_NAME.TAB)(e)) {
            nextItemId = listItems[(currentIndex + 1) % listItems.length].id;
          } else {
            nextItemId = listItems[(currentIndex - 1 + listItems.length) % listItems.length].id;
          }
        }

        setSelection({ key: selectionKey, id: nextItemId });
        const el = Array.from(ref.current?.querySelectorAll('[data-item-id]') ?? [])
          .find(node => node.getAttribute('data-item-id') === nextItemId);

        if (el) {
          el.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
            inline: 'nearest',
          });
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [navigateToView, onClose, listItems, selectedItemId, selectionKey, onSelectResult]);

  return (
    <div ref={ref} className={'flex flex-col'}>
      {header}
      <div className={'flex items-center gap-4 px-4 pb-2 pt-5'}>
        {!loading && listItems && listItems.length === 0 ? (
          t('noSearchResults')
        ) : (
          <>
            {title}
            {loading && <CircularProgress size={14} />}
          </>
        )}
      </div>
      <div className='flex min-h-0 gap-4 px-2'>
      <div className={'appflowy-scroller flex max-h-[min(460px,55dvh)] min-h-[min(280px,30dvh)] min-w-0 flex-1 flex-col overflow-y-auto'}>
        {listItems?.map((item, index) => (
          <div key={item.id}>
          {groupByRecent && (index === 0 || recentGroup(item.view.last_viewed_at) !== recentGroup(listItems[index - 1].view.last_viewed_at)) && <h3 className='px-4 pb-1 pt-4 text-xs font-medium text-text-secondary'>{t('navigationSearch.' + recentGroup(item.view.last_viewed_at))}</h3>}
          <ListItem
            key={item.id}
            itemId={item.id}
            selected={selectedItemId === item.id}
            subtitle={item.subtitle}
            title={item.title}
            preview={item.preview}
            evidence={item.evidence}
            query={query}
            view={item.view}
            onPreview={() => setSelection({ key: selectionKey, id: item.id })}
            onClick={() => {
              setSelection({ key: selectionKey, id: item.id });
              if (onSelectResult) onSelectResult(item);
              else {
                void navigateToView(item.view.view_id, resultTarget(item));
                onClose();
              }
            }}
            onClose={onClose}
          />
          </div>
        ))}
        {hasMore && (
          <button
            type={'button'}
            className={
              'mx-4 my-2 flex min-h-[40px] items-center justify-center gap-2 rounded px-3 text-sm font-medium text-text-title hover:bg-fill-list-hover disabled:cursor-default disabled:text-text-caption disabled:hover:bg-transparent'
            }
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore && <CircularProgress size={14} />}
            {loadingMore
              ? t('loading', {
                  defaultValue: 'Loading...',
                })
              : t('button.loadMore', {
                  defaultValue: 'Load more',
                })}
          </button>
        )}
      </div>
      {showPreview && previewItem && <aside aria-label={t('navigationSearch.preview')} data-testid='search-result-preview' className='hidden max-h-[min(460px,55dvh)] w-[36%] shrink-0 overflow-y-auto rounded-lg border border-border-primary bg-background-primary p-5 md:block'>
        <PageIcon view={previewItem.view} className='mb-4 flex h-9 w-9 items-center justify-center' />
        {previewItem.subtitle && <p className='mb-1 text-xs text-text-secondary'>{previewItem.subtitle}</p>}
        <h3 className='break-words text-xl font-semibold text-text-primary'>{previewItem.title || previewItem.view.name || t('menuAppHeader.defaultNewPageName')}</h3>
        {(previewItem.preview || previewItem.evidence?.matchedText) ? <p className='mt-4 whitespace-pre-line break-words text-sm text-text-secondary'>{previewItem.preview || previewItem.evidence?.matchedText}</p> : <p className='mt-4 text-sm text-text-secondary'>{t('navigationSearch.previewNoExcerpt')}</p>}
        <button type='button' className='mt-5 rounded px-2 py-1 text-sm text-text-primary hover:bg-fill-content-hover' onClick={() => {
          if (onSelectResult) onSelectResult(previewItem);
          else { void navigateToView(previewItem.view.view_id, resultTarget(previewItem)); onClose(); }
        }}>{t('navigationSearch.openResult')}</button>
      </aside>}
      </div>
      <div className={'flex w-full items-center gap-2 p-4 text-xs text-text-secondary'}>
        <span dir='ltr' className={'rounded bg-fill-content-hover p-1'}>↑ ↓</span>
        {t('navigationSearch.navigateHint')}
      </div>
    </div>
  );
}

export default ViewList;
