import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { v4 as uuidv4 } from 'uuid';

import { APP_EVENTS } from '@/application/constants';
import {
  useDatabase,
  useDatabaseContext,
  useDatabaseSelector,
  usePrimaryFieldId,
  usePropertiesSelector,
} from '@/application/database-yjs';
import { getRelatedSubtableSnapshot } from '@/application/database-yjs/related-subtables';
import {
  DEFAULT_ROW_PAGE_LAYOUT,
  MAX_PINNED_ROW_PAGE_PROPERTIES,
  mergeRowPageLayout,
  parseRowPageLayout,
  type RowPageLayout,
  type RowPagePropertyGroup,
} from '@/application/database-yjs/row-page-layout';
import { updateExtraIfUnchanged } from '@/application/services/domains/page';
import { executeAPIVoidRequest, getAxios, type APIResponse } from '@/application/services/js-services/http/core';
import { AccessLevel, YjsDatabaseKey } from '@/application/types';
import type { View } from '@/application/types';
import RowRelatedSubtables, { RowRelatedSubtableTab } from '@/components/database/components/database-row/RowRelatedSubtables';
import { RowPeekNavigationContext } from '@/components/database/row-peek/RowPeekNavigation';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { WorkerFrame } from '@/components/workers/WorkerFrame';
import { WorkerPicker } from '@/components/workers/WorkerPicker';
import { useCustomBlockBuilder } from '@/components/workers/CustomBlockBuilderContext';

import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';

interface PropertyRenderOptions {
  fieldIds?: string[];
  excludedFieldIds?: string[];
  showAuxiliary?: boolean;
  relatedSubtableFieldIds?: string[];
  displayMode?: 'list' | 'cards';
}

type PropertySlot = ReactNode | ((options?: PropertyRenderOptions) => ReactNode);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function renderPropertySlot(properties: PropertySlot, options?: PropertyRenderOptions): ReactNode {
  return typeof properties === 'function' ? properties(options) : properties;
}

function newGroup(): RowPagePropertyGroup {
  return { id: uuidv4(), name: '', fields: [] };
}

function relatedDatabaseTabId(fieldId: string): string {
  return `related:${fieldId}`;
}

function LayoutEditor({
  initial,
  fields,
  linkedDatabases,
  saving,
  error,
  onCancel,
  onSave,
}: {
  initial: RowPageLayout;
  fields: Array<{ id: string; name: string }>;
  linkedDatabases: Array<{ id: string; name: string }>;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (layout: RowPageLayout) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  const updateGroup = (groupId: string, update: (group: RowPagePropertyGroup) => RowPagePropertyGroup) => {
    setDraft((current) => ({
      ...current,
      groups: current.groups.map((group) => (group.id === groupId ? update(group) : group)),
    }));
  };

  const toggleField = (groupId: string, fieldId: string, checked: boolean) => {
    setDraft((current) => ({
      ...current,
      pinned: checked ? current.pinned.filter((id) => id !== fieldId) : current.pinned,
      details: checked ? current.details.filter((id) => id !== fieldId) : current.details,
      groups: current.groups.map((group) => {
        const fields = group.fields.filter((id) => id !== fieldId);

        if (group.id === groupId && checked) fields.push(fieldId);
        return { ...group, fields };
      }),
    }));
  };

  const togglePinnedProperty = (fieldId: string, checked: boolean) => {
    setDraft((current) => ({
      ...current,
      pinned: checked
        ? [...current.pinned.filter((id) => id !== fieldId), fieldId].slice(0, MAX_PINNED_ROW_PAGE_PROPERTIES)
        : current.pinned.filter((id) => id !== fieldId),
      details: checked ? current.details.filter((id) => id !== fieldId) : current.details,
      groups: checked
        ? current.groups.map((group) => ({ ...group, fields: group.fields.filter((id) => id !== fieldId) }))
        : current.groups,
    }));
  };

  const toggleDetailProperty = (fieldId: string, checked: boolean) => {
    setDraft((current) => ({
      ...current,
      details: checked
        ? [...current.details.filter((id) => id !== fieldId), fieldId]
        : current.details.filter((id) => id !== fieldId),
      pinned: checked ? current.pinned.filter((id) => id !== fieldId) : current.pinned,
      groups: checked
        ? current.groups.map((group) => ({ ...group, fields: group.fields.filter((id) => id !== fieldId) }))
        : current.groups,
    }));
  };

  const moveGroup = (groupIndex: number, direction: -1 | 1) => {
    setDraft((current) => {
      const target = groupIndex + direction;

      if (target < 0 || target >= current.groups.length) return current;
      const groups = [...current.groups];

      [groups[groupIndex], groups[target]] = [groups[target], groups[groupIndex]];
      return { ...current, groups };
    });
  };

  const moveField = (groupId: string, fieldId: string, direction: -1 | 1) => {
    setDraft((current) => ({
      ...current,
      groups: current.groups.map((group) => {
        if (group.id !== groupId) return group;

        const fieldIndex = group.fields.indexOf(fieldId);
        const targetIndex = fieldIndex + direction;

        if (fieldIndex < 0 || targetIndex < 0 || targetIndex >= group.fields.length) return group;

        const fields = [...group.fields];

        [fields[fieldIndex], fields[targetIndex]] = [fields[targetIndex], fields[fieldIndex]];
        return { ...group, fields };
      }),
    }));
  };

  const toggleLinkedDatabase = (fieldId: string, checked: boolean) => {
    setDraft((current) => ({
      ...current,
      structure: checked ? 'tabbed' : current.structure,
      linked_databases: checked
        ? [...current.linked_databases.filter((id) => id !== fieldId), fieldId]
        : current.linked_databases.filter((id) => id !== fieldId),
    }));
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onCancel()}>
      <DialogContent size="lg" className="overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('grid.rowPage.customizeLayout')}</DialogTitle>
          <DialogDescription>{t('grid.rowPage.layoutAppliesToAllRows')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium text-text-primary">{t('grid.rowPage.layoutStructure')}</legend>
            {(['simple', 'tabbed'] as const).map((structure) => (
              <label
                key={structure}
                className="flex cursor-pointer items-start gap-2 rounded-300 px-2 py-2 hover:bg-fill-content-hover"
              >
                <input
                  type="radio"
                  name="row-page-structure"
                  value={structure}
                  checked={draft.structure === structure}
                  onChange={() => setDraft((current) => ({ ...current, structure }))}
                  className="mt-1 accent-fill-theme-thick"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm text-text-primary">{t(`grid.rowPage.${structure}Layout`)}</span>
                  <span className="text-xs text-text-tertiary">{t(`grid.rowPage.${structure}LayoutDescription`)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <section className="flex flex-col gap-3" aria-label={t('grid.rowPage.pinnedProperties')}>
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium text-text-primary">{t('grid.rowPage.pinnedProperties')}</h3>
              <p className="text-xs text-text-tertiary">
                {t('grid.rowPage.pinnedPropertiesDescription', { count: MAX_PINNED_ROW_PAGE_PROPERTIES })}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {fields.map((field) => {
                const selected = draft.pinned.includes(field.id);

                return (
                  <label
                    key={field.id}
                    className="flex min-h-9 items-center gap-2 rounded-300 px-2 text-sm text-text-secondary hover:bg-fill-content-hover"
                  >
                    <input
                      type="checkbox"
                      aria-label={t('grid.rowPage.pinPropertyOption', { name: field.name })}
                      checked={selected}
                      disabled={!selected && draft.pinned.length >= MAX_PINNED_ROW_PAGE_PROPERTIES}
                      onChange={(event) => togglePinnedProperty(field.id, event.target.checked)}
                      className="accent-fill-theme-thick"
                    />
                    <span className="truncate"><bdi>{field.name}</bdi></span>
                  </label>
                );
              })}
              {fields.length === 0 && (
                <p className="col-span-full px-2 text-sm text-text-tertiary">{t('grid.rowPage.noProperties')}</p>
              )}
            </div>
          </section>

          <section className="flex flex-col gap-3" aria-label={t('grid.rowPage.detailsPanel')}>
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium text-text-primary">{t('grid.rowPage.detailsPanel')}</h3>
              <p className="text-xs text-text-tertiary">{t('grid.rowPage.detailsPanelDescription')}</p>
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {fields.map((field) => {
                const selected = draft.details.includes(field.id);

                return (
                  <label
                    key={field.id}
                    className="flex min-h-9 items-center gap-2 rounded-300 px-2 text-sm text-text-secondary hover:bg-fill-content-hover"
                  >
                    <input
                      type="checkbox"
                      aria-label={t('grid.rowPage.detailPropertyOption', { name: field.name })}
                      checked={selected}
                      onChange={(event) => toggleDetailProperty(field.id, event.target.checked)}
                      className="accent-fill-theme-thick"
                    />
                    <span className="truncate"><bdi>{field.name}</bdi></span>
                  </label>
                );
              })}
              {fields.length === 0 && (
                <p className="col-span-full px-2 text-sm text-text-tertiary">{t('grid.rowPage.noProperties')}</p>
              )}
            </div>
          </section>

          <section className="flex flex-col gap-3" aria-label={t('grid.rowPage.propertyGroups')}>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium text-text-primary">{t('grid.rowPage.propertyGroups')}</h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={draft.groups.length >= 20}
                onClick={() => setDraft((current) => ({ ...current, structure: 'tabbed', groups: [...current.groups, newGroup()] }))}
              >
                {t('grid.rowPage.addGroup')}
              </Button>
            </div>
            {draft.groups.map((group, index) => (
              <fieldset key={group.id} className="flex flex-col gap-3 rounded-400 border border-border-primary p-3">
                <legend className="sr-only">{t('grid.rowPage.groupNumber', { count: index + 1 })}</legend>
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={t('grid.rowPage.groupName')}
                    value={group.name}
                    maxLength={64}
                    placeholder={t('grid.rowPage.groupNamePlaceholder')}
                    onChange={(event) => updateGroup(group.id, (current) => ({ ...current, name: event.target.value }))}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('grid.rowPage.moveGroupUp')}
                    disabled={index === 0}
                    onClick={() => moveGroup(index, -1)}
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('grid.rowPage.moveGroupDown')}
                    disabled={index === draft.groups.length - 1}
                    onClick={() => moveGroup(index, 1)}
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('grid.rowPage.removeGroup', { name: group.name || index + 1 })}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        groups: current.groups.filter((item) => item.id !== group.id),
                      }))
                    }
                  >
                    ×
                  </Button>
                </div>
                <div className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                  {fields.map((field) => {
                    const selected = group.fields.includes(field.id);

                    return (
                      <label
                        key={field.id}
                        className="flex min-h-9 items-center gap-2 rounded-300 px-2 text-sm text-text-secondary hover:bg-fill-content-hover"
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={(event) => toggleField(group.id, field.id, event.target.checked)}
                          className="accent-fill-theme-thick"
                        />
                        <span className="truncate">{field.name}</span>
                      </label>
                    );
                  })}
                  {fields.length === 0 && (
                    <span className="col-span-full px-2 text-sm text-text-tertiary">
                      {t('grid.rowPage.noProperties')}
                    </span>
                  )}
                </div>
                {group.fields.length > 0 && (
                  <div className="flex flex-col gap-1" aria-label={t('grid.rowPage.selectedGroupFields')}>
                    <h4 className="text-xs font-medium text-text-secondary">{t('grid.rowPage.selectedGroupFields')}</h4>
                    {group.fields.map((fieldId, fieldIndex) => {
                      const field = fields.find((item) => item.id === fieldId);

                      if (!field) return null;

                      return (
                        <div key={fieldId} className="flex min-h-11 items-center gap-2 rounded-300 px-2 text-sm text-text-secondary">
                          <span className="min-w-0 flex-1 truncate"><bdi>{field.name}</bdi></span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="min-h-11 min-w-11"
                            aria-label={t('grid.rowPage.moveFieldUp', { name: field.name })}
                            disabled={fieldIndex === 0}
                            onClick={() => moveField(group.id, fieldId, -1)}
                          >
                            ↑
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="min-h-11 min-w-11"
                            aria-label={t('grid.rowPage.moveFieldDown', { name: field.name })}
                            disabled={fieldIndex === group.fields.length - 1}
                            onClick={() => moveField(group.id, fieldId, 1)}
                          >
                            ↓
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </fieldset>
            ))}
            {draft.groups.length === 0 && <p className="text-sm text-text-tertiary">{t('grid.rowPage.noGroups')}</p>}
          </section>

          <section className="flex flex-col gap-3" aria-label={t('grid.rowPage.linkedDatabaseTabs')}>
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium text-text-primary">{t('grid.rowPage.linkedDatabaseTabs')}</h3>
              <p className="text-xs text-text-tertiary">{t('grid.rowPage.linkedDatabaseTabsDescription')}</p>
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {linkedDatabases.map((database) => (
                <label
                  key={database.id}
                  className="flex min-h-9 items-center gap-2 rounded-300 px-2 text-sm text-text-secondary hover:bg-fill-content-hover"
                >
                  <input
                    type="checkbox"
                    aria-label={t('grid.rowPage.linkedDatabaseTabOption', { name: database.name })}
                    checked={draft.linked_databases.includes(database.id)}
                    onChange={(event) => toggleLinkedDatabase(database.id, event.target.checked)}
                    className="accent-fill-theme-thick"
                  />
                  <span className="truncate"><bdi>{database.name}</bdi></span>
                </label>
              ))}
              {linkedDatabases.length === 0 && (
                <p className="col-span-full px-2 text-sm text-text-tertiary">{t('grid.rowPage.noLinkedDatabaseTabs')}</p>
              )}
            </div>
          </section>

          <label className="flex min-h-10 items-center gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              checked={draft.discussions}
              onChange={(event) => setDraft((current) => ({ ...current, discussions: event.target.checked }))}
              className="accent-fill-theme-thick"
            />
            {t('grid.rowPage.showComments')}
          </label>
          <label className="flex min-h-10 items-center gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              checked={draft.full_width}
              onChange={(event) => setDraft((current) => ({ ...current, full_width: event.target.checked }))}
              className="accent-fill-theme-thick"
            />
            {t('grid.rowPage.fullWidth')}
          </label>
          {error && (
            <p role="alert" className="text-sm text-text-error">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            {t('button.cancel')}
          </Button>
          <Button type="button" loading={saving} onClick={() => onSave(draft)}>
            {t('button.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A database-wide row page layout stored on the database's default view. */
export function RowPageSections({
  rowId,
  properties,
  discussion,
  content,
  onFullWidthChange,
}: {
  rowId: string;
  properties: PropertySlot;
  discussion: ReactNode;
  content: ReactNode;
  onFullWidthChange?: (fullWidth: boolean) => void;
}) {
  const { t } = useTranslation();
  const navigation = useContext(RowPeekNavigationContext);
  const builder = useCustomBlockBuilder();
  const context = useDatabaseContext();
  const relatedSubtableSnapshot = useDatabaseSelector(getRelatedSubtableSnapshot);
  const {
    activeViewId,
    canWrite,
    dataSource,
    databasePageId,
    eventEmitter,
    getViewIdFromDatabaseId,
    loadViewMeta,
    readOnly,
    workspaceId,
  } = context;
  const database = useDatabase();
  const primaryFieldId = usePrimaryFieldId();
  const { properties: visibleProperties, hiddenProperties } = usePropertiesSelector(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const [layout, setLayout] = useState<RowPageLayout>(DEFAULT_ROW_PAGE_LAYOUT);
  const [ownerViewId, setOwnerViewId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadingError, setLoadingError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rowWorker,setRowWorker] = useState<string>();
  const [workerPicker,setWorkerPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [active, setActive] = useState('content');
  const [pending, setPending] = useState(false);
  const [navigationError, setNavigationError] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const focusTab = useRef<string | null>(null);
  const loadRevision = useRef(0);
  const access = useRef({ readOnly, canWrite, ownerViewId });

  access.current = { readOnly, canWrite, ownerViewId };

  const databaseId = database?.get(YjsDatabaseKey.id) as string | undefined;
  const relatedSubtableIds = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(relatedSubtableSnapshot);

      return Array.isArray(parsed) ? [...new Set(parsed.filter((fieldId): fieldId is string => typeof fieldId === 'string'))] : [];
    } catch {
      return [];
    }
  }, [relatedSubtableSnapshot]);
  const assignedFields = useMemo(() => layout.groups.flatMap((group) => group.fields), [layout.groups]);
  const fields = useMemo(() => {
    const allFields = [...visibleProperties, ...hiddenProperties];
    const unique = new Map<string, { id: string; name: string }>();

    allFields.forEach((field) => {
      if (field.id !== primaryFieldId && field.name) unique.set(field.id, { id: field.id, name: field.name });
    });
    return [...unique.values()];
  }, [hiddenProperties, primaryFieldId, visibleProperties]);
  const validFieldIds = useMemo(() => new Set(fields.map((field) => field.id)), [fields]);
  const activePinnedFields = useMemo(
    () => layout.pinned.filter((fieldId) => validFieldIds.has(fieldId)),
    [layout.pinned, validFieldIds]
  );
  const activeDetailsFields = useMemo(
    () => layout.details.filter((fieldId) => validFieldIds.has(fieldId)),
    [layout.details, validFieldIds]
  );
  const canRenderRelatedSubtables =
    dataSource?.type !== 'history' &&
    !context.templateEditingRowId &&
    !context.isDashboardWidget &&
    Boolean(workspaceId && getViewIdFromDatabaseId);
  const linkedDatabases = useMemo(() => {
    const names = new Map(fields.map((field) => [field.id, field.name]));

    return canRenderRelatedSubtables
      ? relatedSubtableIds.map((fieldId) => ({
          id: fieldId,
          name: names.get(fieldId) || t('relatedSubtables.untitledField'),
        }))
      : [];
  }, [canRenderRelatedSubtables, fields, relatedSubtableIds, t]);
  const activeLinkedDatabases = useMemo(() => {
    const available = new Set(linkedDatabases.map(({ id }) => id));

    return layout.linked_databases.filter((fieldId) => available.has(fieldId));
  }, [layout.linked_databases, linkedDatabases]);
  const linkedDatabaseIdsRef = useRef(new Set<string>());

  linkedDatabaseIdsRef.current = new Set(linkedDatabases.map(({ id }) => id));
  const tabIds = useMemo(
    () => ['content', 'properties', ...layout.groups.map((group) => group.id), ...activeLinkedDatabases.map(relatedDatabaseTabId)],
    [activeLinkedDatabases, layout.groups]
  );

  const loadLayout = useCallback(async () => {
    const revision = ++loadRevision.current;
    const defaultViewId = databaseId && getViewIdFromDatabaseId
      ? await getViewIdFromDatabaseId(databaseId)
      : null;
    const viewId = defaultViewId || databasePageId || activeViewId;

    if (!mounted.current || revision !== loadRevision.current) return;
    if (!viewId || !loadViewMeta) {
      setOwnerViewId(viewId ?? null);
      setLoaded(true);
      setLoadingError(false);
      setLayout(DEFAULT_ROW_PAGE_LAYOUT);
      setRowWorker(undefined);
      return;
    }

    const view = await loadViewMeta(viewId, undefined, { authoritative: true });

    if (!mounted.current || revision !== loadRevision.current) return;
    if (!view || view.view_id !== viewId || (view.workspace_id && view.workspace_id !== workspaceId)) {
      throw new Error('Database page layout is unavailable');
    }

    setOwnerViewId(viewId);
    setLayout(parseRowPageLayout(view.extra));
    setRowWorker(view.extra?.hambaft_worker_row_v1?.instanceId);
    setLoaded(true);
    setLoadingError(false);
  }, [activeViewId, databasePageId, databaseId, getViewIdFromDatabaseId, loadViewMeta, workspaceId]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (dataSource?.type === 'history') {
      loadRevision.current += 1;
      setLoaded(true);
      setOwnerViewId(null);
      setLayout(DEFAULT_ROW_PAGE_LAYOUT);
      setRowWorker(undefined);
      return;
    }

    let activeEffect = true;

    setLoaded(false);
    void loadLayout().catch(() => {
      if (!activeEffect) return;
      setLoadingError(true);
      setLoaded(true);
    });
    return () => {
      activeEffect = false;
    };
  }, [dataSource?.id, dataSource?.type, loadLayout]);

  useEffect(() => {
    const onChanged = (view?: View) => {
      if (!view || view.view_id === ownerViewId) {
        void loadLayout().catch(() => setLoadingError(true));
      }
    };

    eventEmitter?.on(APP_EVENTS.VIEW_META_CHANGED, onChanged);
    eventEmitter?.on(APP_EVENTS.VIEW_ACCESS_REVOKED, onChanged);
    eventEmitter?.on(APP_EVENTS.VIEW_ACCESS_RESTORED, onChanged);
    return () => {
      eventEmitter?.off(APP_EVENTS.VIEW_META_CHANGED, onChanged);
      eventEmitter?.off(APP_EVENTS.VIEW_ACCESS_REVOKED, onChanged);
      eventEmitter?.off(APP_EVENTS.VIEW_ACCESS_RESTORED, onChanged);
    };
  }, [eventEmitter, loadLayout, ownerViewId]);

  useEffect(() => {
    onFullWidthChange?.(layout.full_width);
  }, [layout.full_width, onFullWidthChange]);

  useEffect(() => {
    if (!tabIds.includes(active)) setActive('content');
    if (!pending && layout.structure === 'tabbed' && focusTab.current) {
      document.getElementById(`${id}-${focusTab.current}-tab`)?.focus();
      focusTab.current = null;
    }
  }, [active, id, layout.structure, pending, tabIds]);

  const change = async (action: () => void) => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setNavigationError(false);
    try {
      const focused = document.activeElement;

      if (!navigation && focused instanceof HTMLElement && root.current?.contains(focused)) focused.blur();
      if (navigation && !(await navigation.prepare(root.current))) {
        if (mounted.current) setNavigationError(true);
        return;
      }

      if (mounted.current) action();
    } catch {
      if (mounted.current) setNavigationError(true);
    } finally {
      running.current = false;
      if (mounted.current) setPending(false);
    }
  };

  const openEditor = () => {
    void change(() => {
      setSaveError(null);
      setEditing(true);
    });
  };

  const saveRowWorker = async (instanceId?: string) => {
    if (!databaseId || !ownerViewId || !loadViewMeta || readOnly || canWrite !== true || dataSource?.type === 'history')
      throw new Error('unavailable');
    const view = await loadViewMeta(ownerViewId,undefined,{ authoritative:true });

    if (!view || view.view_id !== ownerViewId || view.is_locked ||
        (view.workspace_id && view.workspace_id !== workspaceId) ||
        (view.access_level !== undefined && view.access_level < AccessLevel.ReadAndWrite) ||
        view.extra?.hambaft_worker_row_v1?.instanceId !== rowWorker) throw new Error('changed');
    const expected = isRecord(view.extra) ? view.extra : {};
    const extra: Record<string, unknown> = { ...expected };

    if (instanceId) extra.hambaft_worker_row_v1 = { instanceId };
    else delete extra.hambaft_worker_row_v1;
    await executeAPIVoidRequest(() => getAxios()?.post<APIResponse>(
      '/api/workspace/' + workspaceId + '/page-view/' + ownerViewId + '/update-extra-if-unchanged',
      { expected_extra:expected,extra }));
    setRowWorker(instanceId);
  };

  const saveLayout = async (draft: RowPageLayout) => {
    const targetViewId = ownerViewId;

    if (
      !targetViewId ||
      !context.loadViewMeta ||
      !context.workspaceId ||
      context.readOnly ||
      context.canWrite !== true ||
      context.dataSource?.type === 'history'
    ) {
      setSaveError(t('grid.rowPage.layoutSaveDenied'));
      return;
    }

    const validFieldIds = new Set(fields.map((field) => field.id));
    const usedFieldIds = new Set<string>();
    const pinned = draft.pinned
      .filter((fieldId) => validFieldIds.has(fieldId) && !usedFieldIds.has(fieldId))
      .slice(0, MAX_PINNED_ROW_PAGE_PROPERTIES);

    pinned.forEach((fieldId) => usedFieldIds.add(fieldId));
    const details = draft.details.filter((fieldId) => {
      if (!validFieldIds.has(fieldId) || usedFieldIds.has(fieldId)) return false;
      usedFieldIds.add(fieldId);
      return true;
    });
    const groups = draft.groups
      .map((group) => ({
        ...group,
        name: group.name.trim().slice(0, 64),
        fields: group.fields.filter((fieldId) => {
          if (!validFieldIds.has(fieldId) || usedFieldIds.has(fieldId)) return false;
          usedFieldIds.add(fieldId);
          return true;
        }),
      }))
      .filter((group) => group.name.length > 0);

    setSaving(true);
    setSaveError(null);
    try {
      const latest = await context.loadViewMeta(targetViewId, undefined, { authoritative: true });
      const currentAccess = access.current;

      if (
        !latest ||
        latest.view_id !== targetViewId ||
        (latest.workspace_id && latest.workspace_id !== context.workspaceId) ||
        latest.is_locked ||
        (latest.access_level !== undefined && latest.access_level < AccessLevel.ReadAndWrite) ||
        currentAccess.ownerViewId !== targetViewId ||
        currentAccess.readOnly ||
        currentAccess.canWrite !== true
      ) {
        throw new Error('Database page layout access changed');
      }

      const currentExtra = isRecord(latest.extra) ? latest.extra : {};
      const nextLayout = {
        ...draft,
        pinned,
        details,
        groups,
        linked_databases: draft.linked_databases.filter((fieldId) => linkedDatabaseIdsRef.current.has(fieldId)),
      };
      const nextExtra = mergeRowPageLayout(currentExtra, nextLayout);

      await updateExtraIfUnchanged(context.workspaceId, targetViewId, currentExtra, nextExtra);
      const saved = await context.loadViewMeta(targetViewId, undefined, { authoritative: true });

      if (
        !saved ||
        saved.view_id !== targetViewId ||
        (saved.workspace_id && saved.workspace_id !== context.workspaceId)
      ) {
        throw new Error('Database page layout could not be verified');
      }

      const savedLayout = parseRowPageLayout(saved.extra);

      if (JSON.stringify(savedLayout) !== JSON.stringify(parseRowPageLayout(nextExtra))) {
        throw new Error('Database page layout changed while saving');
      }

      if (mounted.current) {
        setLayout(savedLayout);
        setEditing(false);
      }
    } catch {
      if (mounted.current) setSaveError(t('grid.rowPage.layoutSaveConflict'));
    } finally {
      if (mounted.current) setSaving(false);
    }
  };

  const selectTab = (name: string) => {
    if (active === name) return;
    void change(() => {
      focusTab.current = name;
      setActive(name);
    });
  };

  const keyDown = (event: KeyboardEvent<HTMLButtonElement>, name: string) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = tabIds.indexOf(name);
    const isRtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
        ? tabIds.length - 1
        : (index + (event.key === 'ArrowRight' ? (isRtl ? -1 : 1) : isRtl ? 1 : -1) + tabIds.length) % tabIds.length;

    selectTab(tabIds[nextIndex]);
  };

  const contentBlock = (
    <div className="flex flex-col gap-4">
      {layout.discussions && discussion}
      <div className="row-document-divider px-[var(--row-page-inset,96px)] max-sm:px-6">
        <Separator />
      </div>
      <div className="min-w-0 px-[var(--row-page-inset,96px)] max-sm:px-6">
        <RowRelatedSubtables rowId={rowId} fieldIds={linkedDatabases.map(({ id }) => id).filter((fieldId) => !activeLinkedDatabases.includes(fieldId) || layout.structure !== 'tabbed')} />
      </div>
      {content}
    </div>
  );
  const propertyContent = (groupId?: string) => {
    const group = groupId ? layout.groups.find((item) => item.id === groupId) : undefined;

    return renderPropertySlot(
      properties,
      group
        ? { fieldIds: group.fields, showAuxiliary: false }
        : {
            excludedFieldIds: [...assignedFields, ...activePinnedFields, ...activeDetailsFields],
            showAuxiliary: true,
            relatedSubtableFieldIds: [],
          }
    );
  };

  const pinnedContent = renderPropertySlot(properties, {
    fieldIds: activePinnedFields,
    showAuxiliary: false,
    displayMode: 'cards',
  });
  const detailsContent = renderPropertySlot(properties, {
    fieldIds: activeDetailsFields,
    showAuxiliary: false,
  });

  return (
    <div ref={root} className="row-page-body flex w-full flex-1 flex-col gap-4">
      {context.canWrite === true &&
        !context.readOnly &&
        context.dataSource?.type !== 'history' &&
        context.loadViewMeta &&
        ownerViewId && (
          <div key="row-layout-toolbar" className="flex items-center justify-end px-[var(--row-page-inset,96px)] max-sm:px-6">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!loaded || loadingError || saving}
              onClick={openEditor}
            >
              {t('grid.rowPage.customizeLayout')}
            </Button>
            {databaseId && <Button type='button' variant='ghost' size='sm' disabled={!loaded || loadingError || saving}
              onClick={() => {
                if (!builder || !ownerViewId) { setWorkerPicker(true); return; }
                builder.open({ workspaceId, pageId:ownerViewId, blockId:'row:' + rowId,
                  kind:'customView', targetId:databaseId, placement:'row', rowId, instanceId:rowWorker, onCreated:saveRowWorker });
              }}>
              {t(rowWorker ? 'workerPlatform.replaceRow' : 'workerPlatform.customRow')}
            </Button>}
            {rowWorker && <Button type='button' variant='ghost' size='sm' onClick={() => {
              if (window.confirm(t('workerPlatform.removeRowNotice')))
                void saveRowWorker().catch(() => setSaveError(t('grid.rowPage.layoutSaveConflict')));
            }}>{t('workerPlatform.removeRow')}</Button>}
          </div>
        )}
      {rowWorker && databaseId && <div className='min-w-0 px-[var(--row-page-inset,96px)] max-sm:px-6'>
        <WorkerFrame workspaceId={workspaceId} instanceId={rowWorker} kind='customView' placement='row'
          targetId={databaseId} rowId={rowId} readOnly={readOnly || canWrite !== true} />
      </div>}
      {workerPicker && databaseId && <WorkerPicker open onClose={() => setWorkerPicker(false)} workspaceId={workspaceId}
        kind='customView' placement='row' targetType='database' targetId={databaseId} rowId={rowId} onCreated={saveRowWorker} />}
      {saveError && !editing && <p role='alert' className='text-sm text-text-error'>{saveError}</p>}
      {loadingError && (
        <p key="row-layout-unavailable" role="status" className="px-[var(--row-page-inset,96px)] text-xs text-text-tertiary max-sm:px-6">
          {t('grid.rowPage.layoutUnavailable')}
        </p>
      )}
      {navigationError && (
        <div key="row-layout-navigation-error" role="alert" className="px-[var(--row-page-inset,96px)] text-sm text-text-error max-sm:px-6">
          {t('grid.rowPage.tabChangeFailed')}
        </div>
      )}

      {activePinnedFields.length > 0 && (
        <section aria-label={t('grid.rowPage.pinnedProperties')}>
          {pinnedContent}
        </section>
      )}
      <div
        className={
          activeDetailsFields.length > 0
            ? 'flex min-w-0 flex-1 flex-col gap-6 lg:flex-row lg:rtl:flex-row-reverse'
            : 'flex min-w-0 flex-1 flex-col'
        }
      >
        <div className="min-w-0 flex-1">
      {layout.structure === 'tabbed' && (
        <div
          key="row-layout-tablist"
          role="tablist"
          aria-label={t('grid.rowPage.sections')}
          className="flex gap-1 overflow-x-auto px-[var(--row-page-inset,96px)] max-sm:px-6"
        >
          {tabIds.map((name) => {
            const group = layout.groups.find((item) => item.id === name);
            const relatedId = name.startsWith('related:') ? name.slice('related:'.length) : undefined;
            const relatedDatabase = linkedDatabases.find((database) => database.id === relatedId);
            const label =
              name === 'content'
                ? t('grid.rowPage.contentTab')
                : name === 'properties'
                ? t('grid.rowPage.propertiesTab')
                : group?.name ?? relatedDatabase?.name ?? '';

            return (
              <button
                key={name}
                type="button"
                role="tab"
                id={`${id}-${name}-tab`}
                aria-controls={`${id}-${name}-panel`}
                aria-selected={active === name}
                tabIndex={active === name ? 0 : -1}
                onKeyDown={(event) => keyDown(event, name)}
                className="min-h-9 whitespace-nowrap rounded-300 px-3 py-1 text-sm text-text-secondary hover:bg-fill-content-hover aria-selected:bg-fill-content-hover aria-selected:text-text-primary"
                disabled={pending}
                onClick={() => selectTab(name)}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      <div key="row-layout-properties" className="flex flex-col gap-3">
        {layout.groups.map((group) => {
          const visible = layout.structure === 'simple' || active === group.id;

          return (
            <div
              key={group.id}
              id={`${id}-${group.id}-panel`}
              role={layout.structure === 'tabbed' ? 'tabpanel' : undefined}
              aria-labelledby={layout.structure === 'tabbed' ? `${id}-${group.id}-tab` : undefined}
              hidden={!visible}
              style={{ display: visible ? undefined : 'none' }}
              className="flex flex-col gap-2"
            >
              {layout.structure === 'simple' && (
                <h3 className="px-[var(--row-page-inset,96px)] text-sm font-medium text-text-secondary max-sm:px-6">
                  {group.name}
                </h3>
              )}
              {propertyContent(group.id)}
            </div>
          );
        })}
        <div
          id={`${id}-properties-panel`}
          role={layout.structure === 'tabbed' ? 'tabpanel' : undefined}
          aria-labelledby={layout.structure === 'tabbed' ? `${id}-properties-tab` : undefined}
          hidden={layout.structure === 'tabbed' && active !== 'properties'}
          style={{ display: layout.structure === 'tabbed' && active !== 'properties' ? 'none' : undefined }}
        >
          {propertyContent()}
        </div>
        {activeLinkedDatabases.map((fieldId) => {
          const tabId = relatedDatabaseTabId(fieldId);
          const visible = layout.structure === 'tabbed' && active === tabId;

          return (
            <div
              key={tabId}
              id={`${id}-${tabId}-panel`}
              role={layout.structure === 'tabbed' ? 'tabpanel' : undefined}
              aria-labelledby={layout.structure === 'tabbed' ? `${id}-${tabId}-tab` : undefined}
              hidden={!visible}
              style={{ display: visible ? undefined : 'none' }}
            >
              {visible && <RowRelatedSubtableTab rowId={rowId} fieldId={fieldId} />}
            </div>
          );
        })}
      </div>
      <div
        key="row-layout-divider"
        className="row-properties-divider px-[var(--row-page-inset,96px)] max-sm:px-6"
        hidden={layout.structure === 'tabbed'}
        style={{ display: layout.structure === 'tabbed' ? 'none' : undefined }}
      >
        <Separator />
      </div>
      <div
        key="row-layout-content"
        id={`${id}-content-panel`}
        role={layout.structure === 'tabbed' ? 'tabpanel' : undefined}
        aria-labelledby={layout.structure === 'tabbed' ? `${id}-content-tab` : undefined}
        hidden={layout.structure === 'tabbed' && active !== 'content'}
        style={{ display: layout.structure === 'tabbed' && active !== 'content' ? 'none' : undefined }}
      >
        {contentBlock}
      </div>
        </div>
        {activeDetailsFields.length > 0 && (
          <aside
            aria-label={t('grid.rowPage.detailsPanel')}
            className="min-w-0 rounded-400 border border-border-primary p-3 lg:sticky lg:top-4 lg:w-72 lg:shrink-0 lg:self-start"
            style={{ '--row-page-inset': '12px' } as CSSProperties}
          >
            <h2 className="mb-2 text-sm font-medium text-text-primary">{t('grid.rowPage.detailsPanel')}</h2>
            {detailsContent}
          </aside>
        )}
      </div>
      {editing && (
        <LayoutEditor
          key="row-layout-editor"
          initial={layout}
          fields={fields}
          linkedDatabases={linkedDatabases}
          saving={saving}
          error={saveError}
          onCancel={() => setEditing(false)}
          onSave={(draft) => void saveLayout(draft)}
        />
      )}
    </div>
  );
}
