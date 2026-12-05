import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { APP_EVENTS } from '@/application/constants';
import { useDatabaseContext, useRowMetaSelector } from '@/application/database-yjs';
import type { ListCardPreviewMode } from '@/application/database-yjs/list-view-settings';
import { EventType, on } from '@/application/session/event';
import { captureTokenSession, isTokenSessionCurrent } from '@/application/session/token';
import { getBlock, getChildrenArray, getPageId, getText } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import type { GalleryBlockData, ImageBlockData, ToggleListBlockData, YDoc, YSharedRoot } from '@/application/types';
import { useAuthenticatedImage } from '@/components/_shared/hooks/useAuthenticatedImage';
import { HistoricalRowDocumentNotice } from '@/components/database/history/HistoricalRowDocumentNotice';
import { cn } from '@/lib/utils';
import { resolveFileUrl } from '@/utils/file-storage-url';


import type { EventEmitter } from 'events';

// Do not share authorization results across rows or sessions. Bound the number
// of concurrent reads even when many cards enter the viewport together.
const pendingReads: Array<() => void> = [];
let activeReads = 0;
const MAX_PREVIEW_READS = 4;
let accessEpoch = 0;

function runPreviewRead(action: () => Promise<YDoc | null>): Promise<YDoc | null> {
  return new Promise((resolve) => {
    const run = () => {
      activeReads += 1;
      void Promise.resolve().then(action).catch(() => null).then(resolve).finally(() => {
        activeReads -= 1;
        pendingReads.shift()?.();
      });
    };

    if (activeReads < MAX_PREVIEW_READS) run();
    else pendingReads.push(run);
  });
}

// One permission listener per emitter rather than one listener per List row.
const permissionListeners = new WeakMap<EventEmitter, { listeners: Set<() => void>; cleanup: () => void }>();

function subscribePermissionChanges(emitter: EventEmitter | undefined, callback: () => void): () => void {
  if (!emitter) return () => undefined;
  let entry = permissionListeners.get(emitter);

  if (!entry) {
    const listeners = new Set<() => void>();
    const changed = () => {
      accessEpoch += 1;
      listeners.forEach((listener) => listener());
    };

    emitter.on(APP_EVENTS.PERMISSION_CHANGED, changed);
    emitter.on(APP_EVENTS.VIEW_ACCESS_REVOKED, changed);
    emitter.on(APP_EVENTS.VIEW_ACCESS_RESTORED, changed);
    entry = {
      listeners,
      cleanup: () => {
        emitter.off(APP_EVENTS.PERMISSION_CHANGED, changed);
        emitter.off(APP_EVENTS.VIEW_ACCESS_REVOKED, changed);
        emitter.off(APP_EVENTS.VIEW_ACCESS_RESTORED, changed);
      },
    };
    permissionListeners.set(emitter, entry);
  }

  entry.listeners.add(callback);
  return () => {
    const current = permissionListeners.get(emitter);

    current?.listeners.delete(callback);
    if (current && current.listeners.size === 0) {
      current.cleanup();
      permissionListeners.delete(emitter);
    }
  };
}

const sessionListeners = new Set<() => void>();
let stopSessionEvents: (() => void) | undefined;

function subscribeSessionChanges(callback: () => void): () => void {
  if (!stopSessionEvents) {
    const changed = () => {
      accessEpoch += 1;
      sessionListeners.forEach((listener) => listener());
    };

    const cleanups = [on(EventType.SESSION_INVALID, changed), on(EventType.SESSION_EXPIRED, changed),
      on(EventType.SESSION_REFRESH, changed)];

    stopSessionEvents = () => cleanups.forEach((cleanup) => cleanup());
  }

  sessionListeners.add(callback);
  return () => {
    sessionListeners.delete(callback);
    if (sessionListeners.size === 0) {
      stopSessionEvents?.();
      stopSessionEvents = undefined;
    }
  };
}

function parseBlockData<T>(value: unknown): T | null {
  if (typeof value === 'object' && value !== null) return value as T;
  if (typeof value !== 'string' || value.length === 0) return null;

  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

function readDocumentPreview(sharedRoot: YSharedRoot) {
  const snippets: string[] = [];
  const visited = new Set<string>();
  let imageUrl: string | null = null;
  let remainingText = 240;

  try {
    const pending = [getPageId(sharedRoot)];

    while (pending.length && visited.size < 120) {
      const blockId = pending.pop();

      if (!blockId || visited.has(blockId)) continue;
      visited.add(blockId);
      const block = getBlock(blockId, sharedRoot);

      if (!block) continue;
      const type = block.get(YjsEditorKey.block_type);

      if (!imageUrl && type === BlockType.ImageBlock) {
        const data = parseBlockData<ImageBlockData>(block.get(YjsEditorKey.block_data));

        if (typeof data?.url === 'string' && data.url.length <= 8192) imageUrl = data.url;
      } else if (!imageUrl && type === BlockType.GalleryBlock) {
        const data = parseBlockData<GalleryBlockData>(block.get(YjsEditorKey.block_data));
        const images = data && Array.isArray(data.images) ? data.images.slice(0, 120) : [];

        imageUrl = images.find((item) => typeof item?.url === 'string' && item.url.length > 0 && item.url.length <= 8192)?.url ?? null;
      }

      if (remainingText > 0 && block.get(YjsEditorKey.block_external_type) === YjsEditorKey.text) {
        const externalId = block.get(YjsEditorKey.block_external_id);
        const text = externalId ? getText(externalId, sharedRoot)?.toString() : '';
        const normalized = text?.replace(/\s+/g, ' ').trim();

        if (normalized) {
          const separator = snippets.length > 0 ? 1 : 0;
          const chars: string[] = [];

          for (const char of normalized) {
            if (chars.length >= remainingText - separator) break;
            chars.push(char);
          }

          if (chars.length) {
            snippets.push(chars.join(''));
            remainingText -= chars.length + separator;
          }
        }
      }

      if (type === BlockType.ToggleListBlock &&
          parseBlockData<ToggleListBlockData>(block.get(YjsEditorKey.block_data))?.collapsed) continue;

      const childrenId = block.get(YjsEditorKey.block_children);
      const children = childrenId ? getChildrenArray(childrenId, sharedRoot)?.toArray() ?? [] : [];
      const count = Math.min(children.length, 120 - visited.size);

      for (let i = count - 1; i >= 0; i -= 1) pending.push(children[i]);
    }
  } catch {
    // Do not scan detached blocks: they can include collapsed or stale content.
  }

  return { imageUrl, text: snippets.join(' ') };
}

function useNearViewport(element: HTMLElement | null) {
  const [nearViewport, setNearViewport] = useState(false);

  useEffect(() => {
    if (!element) {
      setNearViewport(false);
      return;
    }

    if (typeof IntersectionObserver === 'undefined') {
      setNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        setNearViewport(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: '320px 0px' }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return nearViewport;
}

export function ListRowPreview({ mode, rowId }: { mode: ListCardPreviewMode; rowId: string }) {
  const { t } = useTranslation();
  const meta = useRowMetaSelector(rowId);
  const frameRef = useRef<HTMLElement | null>(null);
  const [observedElement, setObservedElement] = useState<HTMLElement | null>(null);
  const setFrameElement = useCallback((element: HTMLElement | null) => {
    frameRef.current = element;
    setObservedElement(element);
  }, []);
  const nearViewport = useNearViewport(observedElement);
  const {
    activeViewId, bindViewSync, databaseDoc, databasePageId, dataSource, eventEmitter,
    loadRowDocument, scheduleDeferredCleanup, workspaceId,
  } = useDatabaseContext();
  const [previewState, setPreviewState] = useState<{
    scope: string; value: { imageUrl: string | null; text: string };
  } | null>(null);
  const [failedScope, setFailedScope] = useState<string | null>(null);
  const [permissionEpoch, setPermissionEpoch] = useState(() => accessEpoch);
  const generation = useRef(0);
  const documentId = meta?.documentId;
  const showDocument = mode === 'content' || mode === 'image';
  const session = captureTokenSession();
  const databaseId = databaseDoc.getMap(YjsEditorKey.data_section)
    .get(YjsEditorKey.database)?.get(YjsDatabaseKey.id) || databaseDoc.guid;
  const databaseViewId = activeViewId || databasePageId;
  const scope = JSON.stringify([
    session.generation, session.userId, workspaceId, databaseId, databaseViewId,
    rowId, documentId, mode, permissionEpoch, dataSource?.type ?? 'live',
  ]);
  const preview = isTokenSessionCurrent(session) && previewState?.scope === scope ? previewState.value : null;
  const failed = failedScope === scope;

  useEffect(() => {
    const invalidate = () => {
      // Invalidate pending reads synchronously, before React applies state.
      generation.current += 1;
      setPreviewState(null);
      setFailedScope(null);
      setPermissionEpoch(accessEpoch);
    };

    const stopPermissions = subscribePermissionChanges(eventEmitter, invalidate);
    const stopSession = subscribeSessionChanges(invalidate);

    return () => { stopPermissions(); stopSession(); };
  }, [eventEmitter]);

  useEffect(() => {
    if (!showDocument || !nearViewport || !documentId || meta?.isEmptyDocument || !loadRowDocument ||
        dataSource?.type === 'history') return;

    const witness = captureTokenSession();
    const requestGeneration = ++generation.current;
    let cancelled = false;
    let doc: YDoc | null = null;
    let retained = false;
    const current = () => !cancelled && generation.current === requestGeneration && isTokenSessionCurrent(witness);
    const loader = loadRowDocument;
    const request = runPreviewRead(() => current()
      ? loader(documentId, {
          maxAttempts: 1,
          requireServerFetch: true,
          ...(databaseId && databaseViewId
            ? { rowDocumentSource: { database_id: databaseId, database_view_id: databaseViewId, row_id: rowId } }
            : {}),
        })
      : Promise.resolve(null));

    const update = () => {
      if (!doc || !current()) return;
      const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;

      setPreviewState({ scope, value: readDocumentPreview(root) });
      setFailedScope(null);
    };

    void request.then((loadedDoc) => {
      if (!current() || !loadedDoc) {
        if (current()) setFailedScope(scope);
        return;
      }

      doc = loadedDoc;
      if (bindViewSync && scheduleDeferredCleanup) {
        retained = Boolean(bindViewSync(loadedDoc, { retain: true }));
      }

      update();
      loadedDoc.on('update', update);
    });

    return () => {
      cancelled = true;
      doc?.off('update', update);
      if (doc && retained) scheduleDeferredCleanup?.(doc.guid);
    };
  }, [
    bindViewSync, databaseId, databaseViewId, dataSource?.type, documentId, loadRowDocument,
    meta?.isEmptyDocument, nearViewport, rowId, scheduleDeferredCleanup, scope, showDocument,
  ]);

  const imageSource = preview?.imageUrl && documentId ? resolveFileUrl(preview.imageUrl, workspaceId, documentId) : '';
  const authenticatedImage = useAuthenticatedImage(imageSource, { fit: 'cover', boxRef: frameRef });

  if (mode === 'none') return null;
  if (dataSource?.type === 'history') return <HistoricalRowDocumentNotice />;

  if (!meta || meta.isEmptyDocument) {
    return (
      <p className='mt-1.5 line-clamp-2 text-xs leading-[18px] text-text-tertiary' data-testid={`list-row-preview-${rowId}`}>
        {t(meta?.isEmptyDocument ? 'list.settings.previewEmpty' : 'list.settings.previewUnavailable',
          meta?.isEmptyDocument ? 'This page is empty' : 'Preview unavailable')}
      </p>
    );
  }

  if (mode === 'image' && authenticatedImage && preview?.imageUrl) {
    return (
      <div
        aria-label={t('list.settings.previewImage', 'Image')}
        className='mt-2 h-14 w-full max-w-[360px] overflow-hidden rounded-md bg-fill-content-hover'
        data-testid={`list-row-preview-${rowId}`}
        role='img'
        ref={setFrameElement}
      >
        <img alt='' className='h-full w-full object-cover' draggable={false} src={authenticatedImage} />
      </div>
    );
  }

  const text = failed
    ? t('list.settings.previewUnavailable', 'Preview unavailable')
    : preview?.text || (preview ? t('list.settings.previewNoText', 'No preview text') : t('list.settings.previewLoading', 'Loading preview…'));

  return (
    <p
      className={cn('mt-1.5 line-clamp-2 text-xs leading-[18px] text-text-secondary', failed && 'text-text-tertiary')}
      data-testid={`list-row-preview-${rowId}`}
      aria-live={!preview && !failed ? 'polite' : undefined}
      role={!preview && !failed ? 'status' : undefined}
      ref={setFrameElement}
    >
      {text}
    </p>
  );
}

export default ListRowPreview;
