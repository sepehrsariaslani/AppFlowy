import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseContext, useRowMetaSelector } from '@/application/database-yjs';
import { getBlock, getBlocks, getChildrenArray, getPageId, getText } from '@/application/slate-yjs/utils/yjs';
import { BlockType, YjsEditorKey } from '@/application/types';
import { useAuthenticatedImage } from '@/components/_shared/hooks/useAuthenticatedImage';
import { cn } from '@/lib/utils';
import { resolveFileUrl } from '@/utils/file-storage-url';

import type { ListCardPreviewMode } from '@/application/database-yjs/list-view-settings';
import type { ImageBlockData, ToggleListBlockData, YDoc, YSharedRoot } from '@/application/types';

const rowDocumentLoads = new Map<string, Promise<YDoc | null>>();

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
  let scanned = 0;

  const visit = (blockId: string) => {
    if (!blockId || visited.has(blockId) || scanned >= 120) return;
    visited.add(blockId);
    scanned += 1;

    const block = getBlock(blockId, sharedRoot);
    if (!block) return;

    if (!imageUrl && block.get(YjsEditorKey.block_type) === BlockType.ImageBlock) {
      const data = parseBlockData<ImageBlockData>(block.get(YjsEditorKey.block_data));
      if (typeof data?.url === 'string') imageUrl = data.url;
    }

    if (block.get(YjsEditorKey.block_external_type) === YjsEditorKey.text) {
      const externalId = block.get(YjsEditorKey.block_external_id);
      const text = externalId ? getText(externalId, sharedRoot)?.toString() : '';
      const normalized = text?.replace(/\s+/g, ' ').trim();
      if (normalized) snippets.push(normalized);
    }

    if (
      block.get(YjsEditorKey.block_type) === BlockType.ToggleListBlock &&
      parseBlockData<ToggleListBlockData>(block.get(YjsEditorKey.block_data))?.collapsed
    ) {
      return;
    }

    const childrenId = block.get(YjsEditorKey.block_children);
    const children = childrenId ? getChildrenArray(childrenId, sharedRoot)?.toArray() ?? [] : [];
    children.forEach(visit);
  };

  try {
    visit(getPageId(sharedRoot));
  } catch {
    // A row document can arrive before page metadata; map order is the safe fallback.
  }

  if (scanned === 0) {
    for (const blockId of getBlocks(sharedRoot).keys()) {
      visit(blockId);
      if (scanned >= 120) break;
    }
  }

  return { imageUrl, text: snippets.join(' ').slice(0, 240) };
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
  const { bindViewSync, loadRowDocument, scheduleDeferredCleanup, workspaceId } = useDatabaseContext();
  const [preview, setPreview] = useState<{ imageUrl: string | null; text: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const documentId = meta?.documentId;
  const showDocument = mode === 'content' || mode === 'image';

  useEffect(() => {
    setPreview(null);
    setFailed(false);
  }, [documentId, mode, rowId]);

  useEffect(() => {
    if (!showDocument || !nearViewport || !documentId || meta?.isEmptyDocument || !loadRowDocument) return;

    let cancelled = false;
    let doc: YDoc | null = null;
    const cacheKey = `${workspaceId}/${documentId}`;
    let request = rowDocumentLoads.get(cacheKey);

    if (!request) {
      const pending = loadRowDocument(documentId, { maxAttempts: 1, requireServerFetch: true }).catch(() => null);
      rowDocumentLoads.set(cacheKey, pending);
      void pending.then(() => {
        if (rowDocumentLoads.get(cacheKey) === pending) rowDocumentLoads.delete(cacheKey);
      });
      request = pending;
    }

    const update = () => {
      if (!doc || cancelled) return;
      const root = doc.getMap(YjsEditorKey.data_section) as YSharedRoot;
      setPreview(readDocumentPreview(root));
    };

    void request.then((loadedDoc) => {
      if (cancelled || !loadedDoc) {
        if (!cancelled) setFailed(true);
        return;
      }

      doc = loadedDoc;
      bindViewSync?.(loadedDoc, { retain: true });
      update();
      loadedDoc.on('update', update);
    });

    return () => {
      cancelled = true;
      doc?.off('update', update);
      if (doc) scheduleDeferredCleanup?.(doc.guid);
    };
  }, [
    bindViewSync,
    documentId,
    loadRowDocument,
    meta?.isEmptyDocument,
    nearViewport,
    scheduleDeferredCleanup,
    showDocument,
    workspaceId,
  ]);

  const imageSource = preview?.imageUrl && documentId ? resolveFileUrl(preview.imageUrl, workspaceId, documentId) : '';
  const authenticatedImage = useAuthenticatedImage(imageSource, { fit: 'cover', boxRef: frameRef });

  if (mode === 'none') return null;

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
