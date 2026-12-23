import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

import { APP_EVENTS } from '@/application/constants';
import { useDatabaseContext } from '@/application/database-yjs/context';
import { resolveListOpenMode, type ListPageOpenMode } from '@/application/database-yjs/list-open-mode';
import { EventType, on } from '@/application/session/event';
import { captureTokenSession, isTokenSessionCurrent } from '@/application/session/token';
import type { View, ViewExtra } from '@/application/types';

export type ListRowDensity = 'compact' | 'comfortable';
export type ListCardPreviewMode = 'none' | 'cover' | 'content' | 'image';
export type { ListPageOpenMode } from '@/application/database-yjs/list-open-mode';

export interface ListViewSettings {
  rowDensity: ListRowDensity;
  cardPreview: ListCardPreviewMode;
  colorFieldId?: string;
  colorUnchecked?: boolean;
  visiblePropertyIds?: string[];
  openMode?: ListPageOpenMode;
  propertySelectionAvailable: boolean;
  settingsEditable: boolean;
}

export type ListViewSettingsChanges = Partial<Omit<ListViewSettings, 'colorFieldId' | 'colorUnchecked' | 'visiblePropertyIds' | 'propertySelectionAvailable' | 'settingsEditable'>> & {
  colorFieldId?: string | null;
  colorCheckboxMatch?: { fieldId: string; match: 'checked' | 'unchecked' };
  visiblePropertyIds?: string[] | null;
};

export const DEFAULT_LIST_VIEW_SETTINGS: ListViewSettings = {
  rowDensity: 'compact',
  cardPreview: 'content',
  propertySelectionAvailable: true,
  settingsEditable: true,
};

// Until metadata is confirmed, do not start private row-document previews.
const UNAVAILABLE_LIST_VIEW_SETTINGS: ListViewSettings = { rowDensity: 'compact', cardPreview: 'none', propertySelectionAvailable: false, settingsEditable: false };
// The history snapshot contains the view's field visibility, but not folder
// extra. Never fetch live extra or a live row document while viewing history.
const HISTORICAL_LIST_VIEW_SETTINGS: ListViewSettings = {
  rowDensity: 'compact', cardPreview: 'none', propertySelectionAvailable: true, settingsEditable: false,
};
const EXTRA_KEY = 'appflowy_list_view_settings';
const GALLERY_EXTRA_KEY = 'appflowy_gallery_view_settings';
const stores = new Map<string, ListViewSettingsStore>();
const updateQueues = new Map<string, Promise<void>>();
const refreshQueues = new Map<string, Promise<void>>();

class ListViewSettingsStore {
  private value = UNAVAILABLE_LIST_VIEW_SETTINGS;
  private loaded = false;
  private revision = 0;
  private loading: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getSnapshot = () => this.value;
  get isLoaded() { return this.loaded; }
  get canEvict() { return this.listeners.size === 0 && this.loading === null; }
  getLoad() { return this.loading; }
  getRevision() { return this.revision; }
  setLoad(load: Promise<void>) { this.loading = load; }

  set(value: ListViewSettings) {
    this.value = value;
    this.loaded = true;
    this.revision += 1;
    this.loading = null;
    this.listeners.forEach((listener) => listener());
  }

  invalidate() {
    this.value = { ...UNAVAILABLE_LIST_VIEW_SETTINGS };
    this.loaded = false;
    this.loading = null;
    this.revision += 1;
    this.listeners.forEach((listener) => listener());
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseListViewSettings(extra: ViewExtra | null | undefined, locked = false): ListViewSettings {
  if (extra !== null && extra !== undefined && !isRecord(extra)) return { ...UNAVAILABLE_LIST_VIEW_SETTINGS };
  const raw = extra?.[EXTRA_KEY];
  if (raw !== undefined && !isRecord(raw)) return { ...UNAVAILABLE_LIST_VIEW_SETTINGS };
  const settings = isRecord(raw) ? raw : {};
  const rawGallery = extra?.[GALLERY_EXTRA_KEY];
  const gallery = isRecord(rawGallery) ? rawGallery : undefined;
  const rawProperties = gallery?.visible_property_ids;
  const validProperties = (rawGallery === undefined || gallery !== undefined) &&
    (rawProperties === undefined || (Array.isArray(rawProperties) && rawProperties.every((id) => typeof id === 'string')));
  const rawDensity = settings.row_density;
  const rawPreview = settings.card_preview;
  const openMode = resolveListOpenMode(gallery);

  return {
    rowDensity: rawDensity === 'comfortable' ? 'comfortable' : 'compact',
    propertySelectionAvailable: validProperties,
    settingsEditable: !locked,
    ...(validProperties && Array.isArray(rawProperties) ? { visiblePropertyIds: rawProperties as string[] } : {}),
    ...(openMode ? { openMode } : {}),
    cardPreview:
      rawPreview === 'none' || rawPreview === 'cover' || rawPreview === 'image' || rawPreview === 'content'
        ? rawPreview
        : rawPreview === undefined ? DEFAULT_LIST_VIEW_SETTINGS.cardPreview : 'none',
    ...(typeof settings.color_field_id === 'string' && settings.color_field_id
      ? {
        colorFieldId: settings.color_field_id,
        ...(settings.color_unchecked_for_field_id === settings.color_field_id ? { colorUnchecked: true } : {}),
      }
      : {}),
  };
}

function storeFor(key: string) {
  let store = stores.get(key);
  if (!store) {
    // Evict only inactive entries; mounted views keep their subscription.
    if (stores.size >= 200) {
      for (const [candidate, entry] of stores) {
        if (entry.canEvict) { stores.delete(candidate); break; }
      }
    }
    store = new ListViewSettingsStore();
    stores.set(key, store);
  }
  return store;
}

function checkedExtra(view: View | null, viewId: string, workspaceId: string): ViewExtra {
  if (!view || view.view_id !== viewId || (view.workspace_id && view.workspace_id !== workspaceId) || view.is_locked) {
    throw new Error('List view is unavailable or locked');
  }
  if (view.extra !== null && view.extra !== undefined && !isRecord(view.extra)) {
    throw new Error('Invalid view metadata');
  }
  const extra = (view.extra ?? {}) as ViewExtra;

  if (EXTRA_KEY in extra && !isRecord(extra[EXTRA_KEY])) throw new Error('Invalid List metadata');
  return extra;
}

/** Read the same `View.extra` settings written by Flutter Desktop. */
export function useListViewSettings(): ListViewSettings {
  const { activeViewId, databasePageId, dataSource, eventEmitter, loadViewMeta, readOnly, readOnlyPresentation, workspaceId } = useDatabaseContext();
  const presentation = readOnly ? readOnlyPresentation?.listSettings : undefined;
  const viewId = activeViewId || databasePageId;
  const session = captureTokenSession();
  const key = JSON.stringify([session.generation, session.userId, workspaceId, viewId, dataSource?.id ?? 'live']);
  const store = useMemo(() => storeFor(key), [key]);
  const settings = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    if (presentation) return;

    const invalidate = () => store.invalidate();
    const onViewChanged = (view?: View) => {
      if (!view || view.view_id === viewId) invalidate();
    };
    const onAccessChanged = () => invalidate();
    eventEmitter?.on(APP_EVENTS.VIEW_META_CHANGED, onViewChanged);
    eventEmitter?.on(APP_EVENTS.PERMISSION_CHANGED, onAccessChanged);
    eventEmitter?.on(APP_EVENTS.VIEW_ACCESS_REVOKED, onAccessChanged);
    eventEmitter?.on(APP_EVENTS.VIEW_ACCESS_RESTORED, onAccessChanged);
    const unsubscribeInvalid = on(EventType.SESSION_INVALID, invalidate);
    const unsubscribeExpired = on(EventType.SESSION_EXPIRED, invalidate);
    const unsubscribeRefresh = on(EventType.SESSION_REFRESH, invalidate);
    return () => {
      eventEmitter?.off(APP_EVENTS.VIEW_META_CHANGED, onViewChanged);
      eventEmitter?.off(APP_EVENTS.PERMISSION_CHANGED, onAccessChanged);
      eventEmitter?.off(APP_EVENTS.VIEW_ACCESS_REVOKED, onAccessChanged);
      eventEmitter?.off(APP_EVENTS.VIEW_ACCESS_RESTORED, onAccessChanged);
      unsubscribeInvalid();
      unsubscribeExpired();
      unsubscribeRefresh();
    };
  }, [eventEmitter, presentation, store, viewId]);

  useEffect(() => {
    if (presentation || store.isLoaded || store.getLoad() || !loadViewMeta || !viewId || dataSource?.type === 'history') return;

    const witness = captureTokenSession();
    const revision = store.getRevision();
    const loading = loadViewMeta(viewId, undefined, { authoritative: true })
      .then((view) => {
        if (store.getRevision() !== revision || !isTokenSessionCurrent(witness)) return;
        if (!view || view.view_id !== viewId || (view.workspace_id && view.workspace_id !== workspaceId)) {
          store.set({ ...UNAVAILABLE_LIST_VIEW_SETTINGS });
          return;
        }
        store.set(parseListViewSettings(view.extra, view.is_locked));
      })
      .catch(() => {
        if (store.getRevision() === revision && isTokenSessionCurrent(witness)) store.set({ ...UNAVAILABLE_LIST_VIEW_SETTINGS });
      });
    store.setLoad(loading);
  }, [dataSource?.type, loadViewMeta, presentation, settings, store, viewId, workspaceId]);

  useEffect(() => {
    if (presentation || !loadViewMeta || !viewId || dataSource?.type === 'history' || typeof window === 'undefined') return;


    const refresh = () => {
      if (document.visibilityState === 'hidden' || store.getLoad() || refreshQueues.has(key)) return;

      const revision = store.getRevision();
      const witness = captureTokenSession();
      const request = loadViewMeta(viewId, undefined, { authoritative: true })
        .then((view) => {
          if (store.getRevision() !== revision || !isTokenSessionCurrent(witness)) return;
          if (!view || view.view_id !== viewId || (view.workspace_id && view.workspace_id !== workspaceId)) {
            store.set({ ...UNAVAILABLE_LIST_VIEW_SETTINGS });
            return;
          }
          store.set(parseListViewSettings(view.extra, view.is_locked));
        })
        .catch(() => {
          if (store.getRevision() === revision && isTokenSessionCurrent(witness)) store.set({ ...UNAVAILABLE_LIST_VIEW_SETTINGS });
        })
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
  }, [dataSource?.type, key, loadViewMeta, presentation, store, viewId, workspaceId]);

  return presentation ?? (dataSource?.type === 'history' ? HISTORICAL_LIST_VIEW_SETTINGS : settings);
}

/**
 * Patch only requested keys after fresh reads. A second read detects observed
 * changes before the write; only server-side CAS can close the remaining race.
 */
export function useUpdateListViewSettings() {
  const { activeViewId, databasePageId, canWrite, dataSource, eventEmitter, loadViewMeta, readOnly, updatePage, workspaceId } = useDatabaseContext();
  const viewId = activeViewId || databasePageId;
  const current = useRef({ viewId, workspaceId, readOnly, canWrite, dataSource });
  current.current = { viewId, workspaceId, readOnly, canWrite, dataSource };
  const accessEpoch = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const invalidate = () => { accessEpoch.current += 1; };
    eventEmitter?.on(APP_EVENTS.PERMISSION_CHANGED, invalidate);
    eventEmitter?.on(APP_EVENTS.VIEW_ACCESS_REVOKED, invalidate);
    eventEmitter?.on(APP_EVENTS.VIEW_ACCESS_RESTORED, invalidate);
    return () => {
      mounted.current = false;
      accessEpoch.current += 1;
      eventEmitter?.off(APP_EVENTS.PERMISSION_CHANGED, invalidate);
      eventEmitter?.off(APP_EVENTS.VIEW_ACCESS_REVOKED, invalidate);
      eventEmitter?.off(APP_EVENTS.VIEW_ACCESS_RESTORED, invalidate);
    };
  }, [eventEmitter]);

  return useCallback(async (changes: ListViewSettingsChanges) => {
    if (!loadViewMeta || !updatePage || !viewId || !workspaceId) throw new Error('List settings are unavailable');
    const witness = captureTokenSession();
    const expectedEpoch = accessEpoch.current;
    const expectedSourceId = current.current.dataSource?.id ?? 'live';
    const assertCurrent = () => {
      const state = current.current;
      if (!mounted.current || accessEpoch.current !== expectedEpoch || !isTokenSessionCurrent(witness) ||
          state.viewId !== viewId || state.workspaceId !== workspaceId ||
          (state.dataSource?.id ?? 'live') !== expectedSourceId ||
          state.readOnly || state.canWrite === false || state.dataSource?.type === 'history') {
        throw new Error('List settings access changed');
      }
    };
    assertCurrent();
    const queueKey = JSON.stringify([workspaceId, viewId]);
    // The display store also includes the data source to isolate history.
    const sourceId = current.current.dataSource?.id ?? 'live';
    const displayStore = storeFor(JSON.stringify([witness.generation, witness.userId, workspaceId, viewId, sourceId]));
    const previous = updateQueues.get(queueKey) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(async () => {
      assertCurrent();
      const view = await loadViewMeta(viewId, undefined, { authoritative: true });
      assertCurrent();
      const originalExtra = checkedExtra(view, viewId, workspaceId);
      const rawSettings = originalExtra[EXTRA_KEY];
      const nextSettings: Record<string, unknown> = isRecord(rawSettings) ? { ...rawSettings } : {};
      const changesListSettings = ['rowDensity', 'cardPreview', 'colorFieldId', 'colorCheckboxMatch']
        .some((key) => Object.prototype.hasOwnProperty.call(changes, key));
      if (Object.prototype.hasOwnProperty.call(changes, 'rowDensity')) {
        if (changes.rowDensity !== 'compact' && changes.rowDensity !== 'comfortable') throw new Error('Invalid density');
        nextSettings.row_density = changes.rowDensity;
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'cardPreview')) {
        if (!['none', 'cover', 'content', 'image'].includes(changes.cardPreview ?? '')) throw new Error('Invalid preview');
        nextSettings.card_preview = changes.cardPreview;
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'colorFieldId')) {
        if (changes.colorFieldId == null || changes.colorFieldId === '') delete nextSettings.color_field_id;
        else if (typeof changes.colorFieldId === 'string') nextSettings.color_field_id = changes.colorFieldId;
        else throw new Error('Invalid color field');
        if (nextSettings.color_unchecked_for_field_id !== nextSettings.color_field_id) {
          delete nextSettings.color_unchecked_for_field_id;
        }
      }
      if (changes.colorCheckboxMatch) {
        const { fieldId, match } = changes.colorCheckboxMatch;
        if (!fieldId || nextSettings.color_field_id !== fieldId) throw new Error('List color field changed');
        if (match === 'unchecked') nextSettings.color_unchecked_for_field_id = fieldId;
        else if (match === 'checked') delete nextSettings.color_unchecked_for_field_id;
        else throw new Error('Invalid checkbox match');
      }
      let nextGallery: Record<string, unknown> | undefined;
      if (Object.prototype.hasOwnProperty.call(changes, 'visiblePropertyIds') ||
          Object.prototype.hasOwnProperty.call(changes, 'openMode')) {
        const rawGallery = originalExtra[GALLERY_EXTRA_KEY];
        if (rawGallery !== undefined && !isRecord(rawGallery)) throw new Error('Invalid Gallery metadata');
        nextGallery = isRecord(rawGallery) ? { ...rawGallery } : {};
        if (Object.prototype.hasOwnProperty.call(changes, 'visiblePropertyIds')) {
          const previousIds = nextGallery.visible_property_ids;
          if (previousIds !== undefined && (!Array.isArray(previousIds) || previousIds.some((id) => typeof id !== 'string'))) {
            throw new Error('Invalid property visibility');
          }
          if (changes.visiblePropertyIds == null) delete nextGallery.visible_property_ids;
          else if (Array.isArray(changes.visiblePropertyIds) && changes.visiblePropertyIds.every((id) => typeof id === 'string')) {
            nextGallery.visible_property_ids = [...new Set(changes.visiblePropertyIds)];
          } else throw new Error('Invalid property visibility');
        }
        if (Object.prototype.hasOwnProperty.call(changes, 'openMode')) {
          if (changes.openMode !== 'center' && changes.openMode !== 'side' && changes.openMode !== 'fullPage') {
            throw new Error('Invalid page opening mode');
          }
          nextGallery.open_mode = changes.openMode;
        }
      }
      const original = JSON.stringify(originalExtra);
      const latest = await loadViewMeta(viewId, undefined, { authoritative: true });
      assertCurrent();
      const latestExtra = checkedExtra(latest, viewId, workspaceId);
      if (!view || !latest || view.name !== latest.name || JSON.stringify(latestExtra) !== original) {
        throw new Error('List metadata changed');
      }
      const revision = displayStore.getRevision();
      const extra: ViewExtra = {
        ...latestExtra,
        ...(changesListSettings ? { [EXTRA_KEY]: nextSettings as NonNullable<ViewExtra['appflowy_list_view_settings']> } : {}),
        ...(nextGallery ? { [GALLERY_EXTRA_KEY]: nextGallery as NonNullable<ViewExtra['appflowy_gallery_view_settings']> } : {}),
      };
      await updatePage(viewId, { name: latest.name, extra });
      assertCurrent();
      // Read back authoritative metadata rather than publishing submitted
      // data as if the server had atomically accepted the whole extra.
      try {
        const saved = await loadViewMeta(viewId, undefined, { authoritative: true });
        assertCurrent();
        if (!saved || saved.view_id !== viewId || (saved.workspace_id && saved.workspace_id !== workspaceId)) {
          throw new Error('List settings readback is unavailable');
        }
        if (displayStore.getRevision() === revision) displayStore.set(parseListViewSettings(saved.extra, saved.is_locked));
      } catch (error) {
        if (displayStore.getRevision() === revision) displayStore.invalidate();
        throw error;
      }
    });
    updateQueues.set(queueKey, next);
    try {
      await next;
    } finally {
      if (updateQueues.get(queueKey) === next) updateQueues.delete(queueKey);
    }
  }, [loadViewMeta, updatePage, viewId, workspaceId]);
}
