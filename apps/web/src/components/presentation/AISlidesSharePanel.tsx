import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAppView, useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { useViewActionPermissions } from '@/components/app/view-actions/useViewActionPermissions';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { Button } from '@/components/ui/button';
import { renderDateInAppLocale } from '@/utils/time';

import { loadSavedDeck } from './presentation-client';
import { preloadPresentation } from './presentation-preload';
import { cachedSavedDecks, forgetSavedDecks, listCachedSavedDecks } from './saved-deck-cache';

import type { DeckAction, SavedDeck, SavedDeckSummary } from './types';

export default function AISlidesSharePanel({
  viewId,
  permissionViewId = viewId,
  onOpen,
}: {
  viewId: string;
  title?: string;
  isRow?: boolean;
  permissionViewId?: string;
  onOpen: (deck?: SavedDeck, action?: DeckAction) => void;
}) {
  const { t } = useTranslation();
  const user = useCurrentUserOptional();
  const userId = user?.uid;
  const workspaceId = useCurrentWorkspaceId();
  const view = useAppView(permissionViewId);
  const { canRead, canWrite } = useViewActionPermissions(view, true, permissionViewId);
  const identity = `${workspaceId}:${userId}:${viewId}`;
  const [result, setResult] = useState<{ identity: string; decks: SavedDeckSummary[]; error?: string }>();
  const [reload, setReload] = useState(0);
  const opening = useRef<AbortController>();
  const [selection, setSelection] = useState<{ identity: string; id: string; pending: boolean; error?: string }>();

  useEffect(() => {
    setSelection(undefined);
    return () => {
      opening.current?.abort();
      opening.current = undefined;
    };
  }, [identity, canRead]);

  useEffect(() => {
    setResult(undefined);
    if (!canRead || !workspaceId || !userId) return;
    // The panel lists the workspace catalog, not this page's decks, so any page reuses a recent list.
    const cached = cachedSavedDecks(workspaceId, userId);

    if (cached) {
      setResult({ identity, decks: cached });
      return;
    }

    const controller = new AbortController();

    void listCachedSavedDecks({ workspaceId, pageId: viewId }, userId, controller.signal)
      .then((decks) => {
        if (!controller.signal.aborted) setResult({ identity, decks });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            identity,
            decks: [],
            error: error instanceof Error && error.message ? error.message : '',
          });
      });
    return () => controller.abort();
  }, [canRead, workspaceId, userId, viewId, identity, reload]);
  const current = canRead && result?.identity === identity ? result : undefined;
  const selected = canRead && selection?.identity === identity ? selection : undefined;
  const open = async (summary?: SavedDeckSummary, action?: DeckAction) => {
    if (opening.current || !workspaceId || !userId || !canRead) return;
    // The share button loads the dialog chunk; start the studio chunk alongside it.
    preloadPresentation('slides');
    if (!summary) {
      onOpen(undefined, action);
      return;
    }

    const controller = new AbortController();

    opening.current = controller;
    setSelection({ identity, id: summary.id, pending: true });
    try {
      const deck = await loadSavedDeck({ workspaceId, pageId: viewId }, summary.id, summary.version, controller.signal);

      if (!controller.signal.aborted) onOpen(deck, action);
    } catch (error) {
      if (!controller.signal.aborted)
        setSelection({ identity, id: summary.id, pending: false, error: error instanceof Error && error.message ? error.message : '' });
    } finally {
      if (opening.current === controller) {
        opening.current = undefined;
        setSelection((previous) => previous && { ...previous, pending: false });
      }
    }
  };

  return (
    <div className='flex flex-col items-start gap-3 p-4'>
      <h3 className='text-sm font-medium'>{t('aiSlidesShare.heading')}</h3>
      <p className='text-xs text-text-secondary'>
        {t('aiSlidesShare.description')}
      </p>
      <Button size='sm' disabled={!canWrite || !workspaceId || selected?.pending} onClick={() => void open()}>
        {t('aiSlidesShare.create')}
      </Button>
      {canRead && (
        <section className='flex w-full flex-col gap-3' aria-label={t('aiSlidesShare.workspace')}>
          <h4 className='text-sm font-medium'>{t('aiSlidesShare.workspace')}</h4>
          {!current && <p role='status'>{t('aiSlidesShare.loading')}</p>}
          {selected?.pending && <p role='status'>{t('aiSlidesShare.opening')}</p>}
          {current?.decks.map((deck) => (
            <div key={deck.id} data-artifact-id={deck.id} className='flex flex-col gap-2'>
              <p className='truncate text-sm'>{deck.title ?? t('aiSlidesShare.untitled')}</p>
              <p className='text-xs text-text-secondary'>
                {deck.slideCount !== undefined && `${t('aiSlidesShare.slideCount', { count: deck.slideCount })} · `}{renderDateInAppLocale(deck.createdAt, 'MMM D, YYYY h:mm A')}
              </p>
              {(deck.error || (selected?.id === deck.id && selected.error !== undefined)) && (
                <p role='alert'>{selected?.id === deck.id && selected.error !== undefined ? selected.error || t('aiSlidesShare.openFallback') : deck.error}</p>
              )}
              <div className='flex flex-wrap gap-2'>
                {(['preview', 'present', 'download'] as const).map((action) => (
                  <Button
                    key={action}
                    size='sm'
                    variant='outline'
                    disabled={selected?.pending || (action === 'download' && !canWrite)}
                    onClick={() => void open(deck, action)}
                  >
                    {t(`aiSlidesShare.${action}`)}
                  </Button>
                ))}
              </div>
            </div>
          ))}
          {current && current.error === undefined && !current.decks.length && (
            <p className='text-xs text-text-secondary'>{t('aiSlidesShare.empty')}</p>
          )}
          {current?.error !== undefined && (
            <>
              <p role='alert'>{current.error || t('aiSlidesShare.loadFallback')}</p>
              <Button
                size='sm'
                variant='outline'
                onClick={() => {
                  if (workspaceId && userId) forgetSavedDecks(workspaceId, userId);
                  setReload((value) => value + 1);
                }}
              >
                {t('aiSlidesShare.retry')}
              </Button>
            </>
          )}
        </section>
      )}
      <p className='text-xs text-text-tertiary'>
        {t('aiSlidesShare.note')}
      </p>
    </div>
  );
}
