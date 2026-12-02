import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import { useDatabaseContext } from '@/application/database-yjs/context';
import type { ViewExtra } from '@/application/types';

export type ListRowDensity = 'compact' | 'comfortable';
export type ListCardPreviewMode = 'none' | 'cover' | 'content' | 'image';

export interface ListViewSettings {
  rowDensity: ListRowDensity;
  cardPreview: ListCardPreviewMode;
  colorFieldId?: string;
}

export type ListViewSettingsChanges = Partial<Omit<ListViewSettings, 'colorFieldId'>> & {
  colorFieldId?: string | null;
};

export const DEFAULT_LIST_VIEW_SETTINGS: ListViewSettings = {
  rowDensity: 'compact',
  cardPreview: 'content',
};

const EXTRA_KEY = 'appflowy_list_view_settings';
const stores = new Map<string, ListViewSettingsStore>();
const updateQueues = new Map<string, Promise<void>>();
const refreshQueues = new Map<string, Promise<void>>();

class ListViewSettingsStore {
  private value = DEFAULT_LIST_VIEW_SETTINGS;
  private loaded = false;
  private revision = 0;
  private loading: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = () => this.value;

  get isLoaded() {
    return this.loaded;
  }

  getLoad() {
    return this.loading;
  }

  getRevision() {
    return this.revision;
  }

  setLoad(load: Promise<void>) {
    this.loading = load;
  }

  set(value: ListViewSettings) {
    this.value = value;
    this.loaded = true;
    this.revision += 1;
    this.loading = null;
    this.listeners.forEach((listener) => listener());
  }
}

function parseListViewSettings(extra: ViewExtra | null | undefined): ListViewSettings {
  const raw = extra?.[EXTRA_KEY];
  const settings: Record<string, unknown> = typeof raw === 'object' && raw !== null ? raw : {};
  const rawDensity = settings.row_density;
  const rawPreview = settings.card_preview;

  return {
    rowDensity: rawDensity === 'comfortable' ? 'comfortable' : 'compact',
    cardPreview:
      rawPreview === 'none' || rawPreview === 'cover' || rawPreview === 'image' || rawPreview === 'content'
        ? rawPreview
        : DEFAULT_LIST_VIEW_SETTINGS.cardPreview,
    ...(typeof settings.color_field_id === 'string' && settings.color_field_id
      ? { colorFieldId: settings.color_field_id }
      : {}),
  };
}

function storeFor(key: string) {
  let store = stores.get(key);

  if (!store) {
    store = new ListViewSettingsStore();
    stores.set(key, store);
  }

  return store;
}

function settingsQueueKey(workspaceId: string, viewId: string) {
  return `${workspaceId}/${viewId}`;
}

/** Read the same `View.extra` settings written by Flutter Desktop. */
export function useListViewSettings(): ListViewSettings {
  const { activeViewId, databasePageId, loadViewMeta, workspaceId } = useDatabaseContext();
  const viewId = activeViewId || databasePageId;
  const key = settingsQueueKey(workspaceId, viewId);
  const store = useMemo(() => storeFor(key), [key]);
  const settings = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    if (store.isLoaded || store.getLoad() || !loadViewMeta || !viewId) return;

    const revision = store.getRevision();
    const loading = loadViewMeta(viewId)
      .then((view) => {
        if (store.getRevision() === revision) store.set(parseListViewSettings(view?.extra));
      })
      .catch(() => {
        if (store.getRevision() === revision) store.set(DEFAULT_LIST_VIEW_SETTINGS);
      });

    store.setLoad(loading);
  }, [loadViewMeta, store, viewId]);

  useEffect(() => {
    if (!loadViewMeta || !viewId || typeof window === 'undefined') return;

    const refresh = () => {
      if (document.visibilityState === 'hidden' || store.getLoad() || refreshQueues.has(key)) return;

      const revision = store.getRevision();
      const request = loadViewMeta(viewId, undefined, { authoritative: true })
        .then((view) => {
          if (view && store.getRevision() === revision) store.set(parseListViewSettings(view.extra));
        })
        .catch(() => undefined)
        .finally(() => {
          if (refreshQueues.get(key) === request) refreshQueues.delete(key);
        });

      refreshQueues.set(key, request);
    };

    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);

    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [key, loadViewMeta, store, viewId]);

  return settings;
}

/**
 * Persist additively in the folder metadata shared with Flutter. Each view is
 * serialized locally and re-read before patching, preserving settings and
 * metadata written by other actions in this client.
 */
export function useUpdateListViewSettings() {
  const { activeViewId, databasePageId, loadViewMeta, updatePage, workspaceId } = useDatabaseContext();
  const viewId = activeViewId || databasePageId;

  return useCallback(
    async (changes: ListViewSettingsChanges) => {
      if (!loadViewMeta || !updatePage || !viewId) throw new Error('List settings are unavailable');

      const key = settingsQueueKey(workspaceId, viewId);
      const store = storeFor(key);
      const previous = updateQueues.get(key) ?? Promise.resolve();
      const next = previous.catch(() => undefined).then(async () => {
        const view = await loadViewMeta(viewId, undefined, { authoritative: true });

        if (!view) throw new Error('List view could not be loaded');

        const latestSettings = parseListViewSettings(view.extra);
        const { colorFieldId: changedColorFieldId, ...otherChanges } = changes;
        const mergedSettings = { ...latestSettings, ...otherChanges };

        if ('colorFieldId' in changes) {
          if (typeof changedColorFieldId === 'string' && changedColorFieldId) {
            mergedSettings.colorFieldId = changedColorFieldId;
          } else {
            delete mergedSettings.colorFieldId;
          }
        }
        const rawSettings = view.extra?.[EXTRA_KEY];
        const preservedSettings: NonNullable<ViewExtra['appflowy_list_view_settings']> =
          typeof rawSettings === 'object' && rawSettings !== null ? rawSettings : {};
        const persistedSettings: NonNullable<ViewExtra['appflowy_list_view_settings']> = {
          ...preservedSettings,
          row_density: mergedSettings.rowDensity,
          card_preview: mergedSettings.cardPreview,
        };

        if (mergedSettings.colorFieldId) persistedSettings.color_field_id = mergedSettings.colorFieldId;
        else delete persistedSettings.color_field_id;

        const extra: ViewExtra = {
          ...(view.extra ?? {}),
          [EXTRA_KEY]: persistedSettings,
        };

        await updatePage(viewId, { name: view.name, extra });
        store.set(mergedSettings);
      });

      updateQueues.set(key, next);

      try {
        await next;
      } finally {
        if (updateQueues.get(key) === next) updateQueues.delete(key);
      }
    },
    [loadViewMeta, updatePage, viewId, workspaceId]
  );
}
