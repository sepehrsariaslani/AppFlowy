import { useCallback, useSyncExternalStore } from 'react';

export type PageDocumentViewMode = 'text' | 'tree';

const modes = new Map<string, PageDocumentViewMode>();
const subscribers = new Map<string, Set<() => void>>();

export function getPageDocumentViewMode(viewId: string): PageDocumentViewMode {
  return modes.get(viewId) ?? 'text';
}

export function setPageDocumentViewMode(viewId: string, mode: PageDocumentViewMode) {
  if (getPageDocumentViewMode(viewId) === mode) return;
  if (mode === 'text') modes.delete(viewId);
  else modes.set(viewId, mode);
  subscribers.get(viewId)?.forEach((notify) => notify());
}

export function usePageDocumentViewMode(viewId: string): PageDocumentViewMode {
  const subscribe = useCallback(
    (notify: () => void) => {
      const listeners = subscribers.get(viewId) ?? new Set<() => void>();

      listeners.add(notify);
      subscribers.set(viewId, listeners);
      return () => {
        listeners.delete(notify);
        if (listeners.size === 0) subscribers.delete(viewId);
      };
    },
    [viewId]
  );
  const getSnapshot = useCallback(() => getPageDocumentViewMode(viewId), [viewId]);

  return useSyncExternalStore(subscribe, getSnapshot, () => 'text');
}
