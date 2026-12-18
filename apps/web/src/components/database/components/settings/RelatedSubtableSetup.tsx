import { nanoid } from 'nanoid';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';
import * as Y from 'yjs';

import { FieldType, useDatabase, useDatabaseContext } from '@/application/database-yjs';
import { resolveUserAttributionUid } from '@/application/database-yjs/attribution';
import { createCloudRow } from '@/application/database-yjs/creation/create-row';
import { FieldVisibility, RowMetaKey } from '@/application/database-yjs/database.type';
import { populateNewRowCells } from '@/application/database-yjs/dispatch/new-row-cells';
import { addFieldToAllViews, getRelationRowIdsFromCell, setRelationCellRowIds } from '@/application/database-yjs/dispatch/relation';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { RelationLimit } from '@/application/database-yjs/fields/relation/relation.type';
import { createRelationField, setRelationTypeOptionValues } from '@/application/database-yjs/fields/relation/utils';
import { getTypeOptions } from '@/application/database-yjs/fields/type_option';
import { runDatabaseAction } from '@/application/database-yjs/history';
import { type InvoiceCatalogSelection, writeInvoiceCatalogMapping } from '@/application/database-yjs/invoice-catalog-mapping';
import { ensureInvoiceLineItemSchema, ensureInvoiceTotalField, invoiceLineItemSchemaIds } from '@/application/database-yjs/invoice-line-item-schema';
import { readInvalidPendingSubtableCreationKeys, readPendingSubtableCreations, removeInvalidPendingSubtableCreation, removePendingSubtableCreation, writePendingSubtableCreation, type PendingSubtableCreation } from '@/application/database-yjs/pending-subtable-creation';
import { assertLineItemOwner, assertLineItemProduct, markRelatedSubtable, markRelatedSubtableIndependent, markRelatedSubtableLineItems, RELATED_SUBTABLE_PENDING_MIGRATION_KEY, RELATED_SUBTABLE_SOURCE_FIELD_KEY, unmarkRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { getLiveDatabaseRowIds } from '@/application/database-yjs/relation/row-orders';
import { initialDatabaseRow } from '@/application/database-yjs/row';
import { waitForDatabaseRowHydration } from '@/application/database-yjs/row.hydration';
import { generateRowMeta, getRowKey } from '@/application/database-yjs/row_meta';
import { migrationChildId, migrationPreviewIdentity, previewSubtableMigration, sameMigrationProducts, writeMigrationCheckpoint, type MigrationPreview } from '@/application/database-yjs/subtable-migration';
import { invalidateWorkspaceDatabaseCatalog } from '@/application/services/domains/view';
import { AccessLevel, ViewLayout, type YDatabase, type YDatabaseField, type YDatabaseFieldSettings, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';
import { getDatabaseIdFromExtra, isDatabaseContainer } from '@/application/view-utils';
import { loadRelationDatabaseCandidates, type RelationDatabaseCandidate } from '@/components/database/components/property/relation/relationDatabaseCandidates';
import { useCurrentUserOptional } from '@/components/main/app.hooks';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

type Choices = { state: 'loading' } | { state: 'error' } | { state: 'loaded'; items: RelationDatabaseCandidate[] };
type Destination = { id: string; name: string; viewId?: string };

function hideLineItemRelationFromViews(database: YDatabase, fieldId: string) {
  database.get(K.views)?.forEach((view) => {
    let settings = view.get(K.field_settings);

    if (!(settings instanceof Y.Map)) {
      settings = new Y.Map() as YDatabaseFieldSettings;
      view.set(K.field_settings, settings);
    }

    let setting = settings.get(fieldId) as Y.Map<unknown> | undefined;

    if (!setting) {
      setting = new Y.Map();
      settings.set(fieldId, setting);
    }

    setting.set(K.visibility, FieldVisibility.AlwaysHidden);
  });
}

export default function RelatedSubtableSetup({
  onClose,
  initialProductDatabaseId,
  initialName,
  replaceFieldId,
}: {
  onClose: () => void;
  initialProductDatabaseId?: string;
  initialName?: string;
  replaceFieldId?: string;
}) {
  const { t } = useTranslation();
  const context = useDatabaseContext();
  const database = useDatabase();
  const currentUser = useCurrentUserOptional();
  const actorUid = resolveUserAttributionUid(currentUser);
  const latest = useRef({ context, database });

  latest.current = { context, database };
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [choices, setChoices] = useState<Choices>({ state: 'loading' });
  const [mode, setMode] = useState<'existing' | 'new' | 'line-items'>(
    replaceFieldId ? 'line-items' : initialProductDatabaseId ? 'new' : 'existing'
  );
  const [selected, setSelected] = useState('');
  const [name, setName] = useState(initialName
    ? `${initialName} — ${t(replaceFieldId ? 'relatedSubtables.lineItemsSuffix' : 'relatedSubtables.independentSuffix')}`
    : '');
  const [productFieldId, setProductFieldId] = useState('');
  const [productDatabaseId, setProductDatabaseId] = useState(initialProductDatabaseId || '');
  const [catalogFields, setCatalogFields] = useState<Array<{ id: string; name: string; type: FieldType }>>([]);
  const [catalogSelection, setCatalogSelection] = useState<InvoiceCatalogSelection>({});
  const [showCatalogMapping, setShowCatalogMapping] = useState(false);
  const [catalogState, setCatalogState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [issued, setIssued] = useState<Destination | 'unconfirmed'>();
  const [activePendingId, setActivePendingId] = useState<string>();
  const [pendingToForget, setPendingToForget] = useState<PendingSubtableCreation>();
  const [invalidPendingToForget, setInvalidPendingToForget] = useState<string>();
  const [pendingCreations, setPendingCreations] = useState(() => readPendingSubtableCreations(database));
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [migrationPreview, setMigrationPreview] = useState<MigrationPreview>();
  const [migrationSelection, setMigrationSelection] = useState<Set<string>>(new Set());
  const [readyToFinalize, setReadyToFinalize] = useState(false);
  const busyRef = useRef(false);
  const pendingFieldIds = useRef(new Map<string, string>());

  const workspaceId = context.workspaceId;

  useEffect(() => {
    if (!database) return;
    const update = () => setPendingCreations(readPendingSubtableCreations(database));

    update();
    database.observe(update);
    return () => database.unobserve(update);
  }, [database]);

  useEffect(() => {
    let cancelled = false;
    const loadViews = latest.current.context.loadViews;

    void loadRelationDatabaseCandidates({ workspaceId, loadViews }).then(({ candidates }) => {
      if (!cancelled) setChoices({ state: 'loaded', items: candidates });
    }, () => {
      if (!cancelled) setChoices({ state: 'error' });
    });
    return () => { cancelled = true; };
  }, [workspaceId, catalogRevision]);

  const sourceId = database?.get(K.id) ?? context.databaseDoc.guid;
  const items = choices.state === 'loaded' ? choices.items.filter((item) => item.databaseId !== sourceId) : [];
  const target = items.find((item) => item.databaseId === selected);
  const productRelations = useMemo(() => {
    const result: Array<{ id: string; name: string; databaseId: string }> = [];

    database?.get(K.fields)?.forEach((field, id) => {
      if (Number(field.get(K.type)) !== FieldType.Relation) return;
      const databaseId = parseRelationTypeOption(field).database_id;

      if (databaseId && databaseId !== sourceId) result.push({ id, name: String(field.get(K.name) || id), databaseId });
    });

    return result;
  }, [database, sourceId]);
  const selectedProductRelation = productRelations.find((field) => field.id === productFieldId);
  const productDatabase = items.find((item) => item.databaseId === productDatabaseId);
  const productViewId = productDatabase?.viewId;
  const { loadView, loadViewMeta, getViewIdFromDatabaseId } = context;
  const relevantPending = pendingCreations.filter((item) => item.replaceFieldId === replaceFieldId);
  const invalidPendingKeys = readInvalidPendingSubtableCreationKeys(database);
  const disabled = busy || invalidPendingKeys.length > 0 || issued === 'unconfirmed' ||
    (!issued && !activePendingId && (relevantPending.length > 0 || (mode === 'new' ? !name.trim() :
      mode === 'line-items' ? !name.trim() || !productDatabaseId || Boolean(replaceFieldId && productDatabaseId !== initialProductDatabaseId) || (!selectedProductRelation && !productDatabase) : !target)));

  useEffect(() => {
    if (initialProductDatabaseId && !productFieldId && productDatabaseId === initialProductDatabaseId) {
      const matching = productRelations.find((field) => field.databaseId === initialProductDatabaseId);

      if (matching) { setProductFieldId(matching.id); setProductDatabaseId(matching.databaseId); }
    } else if (productRelations.length === 1 && !productDatabaseId) {
      setProductFieldId(productRelations[0].id);
      setProductDatabaseId(productRelations[0].databaseId);
    }
  }, [initialProductDatabaseId, productFieldId, productDatabaseId, productRelations]);

  useEffect(() => {
    let cancelled = false;

    setCatalogFields([]);
    if (!showCatalogMapping || mode !== 'line-items' || !productDatabaseId || !loadView || !loadViewMeta || !getViewIdFromDatabaseId) {
      setCatalogState('idle');
      return;
    }

    setCatalogState('loading');
    void (async () => {
      const viewId = productViewId || await getViewIdFromDatabaseId(productDatabaseId);

      if (!viewId) throw new Error('Catalog unavailable');
      const view = await loadViewMeta(viewId, undefined, { authoritative: true });

      if (!view || view.view_id !== viewId || (view.workspace_id && view.workspace_id !== workspaceId) ||
          (view.access_level ?? 0) < AccessLevel.ReadOnly) throw new Error('Catalog unavailable');
      const doc = await loadView(viewId, false, false, { databaseId: productDatabaseId, databaseMetadataOnly: true, forceFetch: true });
      const db = doc.getMap(E.data_section).get(E.database) as YDatabase | undefined;

      if (db?.get(K.id) !== productDatabaseId) throw new Error('Catalog unavailable');
      const fields: Array<{ id: string; name: string; type: FieldType }> = [];

      db.get(K.fields)?.forEach((field, id) => {
        const type = Number(field.get(K.type)) as FieldType;

        if (type === FieldType.RichText || type === FieldType.Number) fields.push({ id, name: field.get(K.name) || id, type });
      });
      if (!cancelled) { setCatalogFields(fields); setCatalogState('ready'); }
    })().catch(() => { if (!cancelled) setCatalogState('error'); });
    return () => { cancelled = true; };
  }, [showCatalogMapping, mode, productDatabaseId, productViewId, loadView, loadViewMeta, getViewIdFromDatabaseId, workspaceId]);

  useEffect(() => { setCatalogSelection({}); }, [productDatabaseId]);

  async function loadMigrationPreview(assertCurrent: () => void): Promise<MigrationPreview> {
    if (!database || !replaceFieldId || !productDatabaseId || !context.loadView || !context.loadViewMeta) {
      throw new Error('Migration source is unavailable');
    }

    const sourceField = database.get(K.fields)?.get(replaceFieldId) as YDatabaseField | undefined;

    if (!sourceField || Number(sourceField.get(K.type)) !== FieldType.Relation ||
        parseRelationTypeOption(sourceField).database_id !== productDatabaseId) throw new Error('Migration source changed');
    const sourceView = await context.loadViewMeta(context.databasePageId, undefined, { authoritative: true });
    const productViewId = productDatabase?.viewId ?? await context.getViewIdFromDatabaseId?.(productDatabaseId);

    assertCurrent();
    if (!sourceView || sourceView.view_id !== context.databasePageId || sourceView.is_locked ||
        (sourceView.workspace_id && sourceView.workspace_id !== workspaceId) ||
        (sourceView.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite || !productViewId) {
      throw new Error('Migration access is unavailable');
    }

    const productView = await context.loadViewMeta(productViewId, undefined, { authoritative: true });

    assertCurrent();
    if (!productView || productView.view_id !== productViewId ||
        (productView.workspace_id && productView.workspace_id !== workspaceId) ||
        (productView.access_level ?? 0) < AccessLevel.ReadOnly) throw new Error('Products are unavailable');
    const productDoc = await context.loadView(productViewId, false, false, {
      databaseId: productDatabaseId, databaseMetadataOnly: true, forceFetch: true,
    });

    assertCurrent();
    const productData = productDoc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;
    const ids = productData && getLiveDatabaseRowIds(productData);

    if (!ids || productData?.get(K.id) !== productDatabaseId) throw new Error('Products are unavailable');

    const preview = await previewSubtableMigration({
      database, fieldId: replaceFieldId, productIds: new Set(ids), assertCurrent,
      loadRow: async (id) => {
        const doc = context.rowMap?.[id] ?? await context.ensureRow?.(id);

        return doc ? (await waitForDatabaseRowHydration(doc)) ?? undefined : undefined;
      },
    });
    const [currentSource, currentProduct] = await Promise.all([
      context.loadViewMeta(context.databasePageId, undefined, { authoritative: true }),
      context.loadViewMeta(productViewId, undefined, { authoritative: true }),
    ]);

    assertCurrent();
    if (!currentSource || currentSource.view_id !== context.databasePageId || currentSource.is_locked ||
        (currentSource.workspace_id && currentSource.workspace_id !== workspaceId) ||
        (currentSource.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite ||
        !currentProduct || currentProduct.view_id !== productViewId ||
        (currentProduct.workspace_id && currentProduct.workspace_id !== workspaceId) ||
        (currentProduct.access_level ?? 0) < AccessLevel.ReadOnly) throw new Error('Migration access changed');
    return preview;
  }

  async function showMigrationPreview() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    const assertCurrent = () => {
      const current = latest.current;

      if (!mounted.current || current.database !== database || current.context.databaseDoc !== context.databaseDoc ||
          current.context.workspaceId !== workspaceId || current.context.databasePageId !== context.databasePageId ||
          current.context.activeViewId !== context.activeViewId || current.context.canWrite !== true ||
          current.context.readOnly || current.context.dataSource?.type === 'history') throw new Error('Source changed');
    };

    try {
      assertCurrent();
      const preview = await loadMigrationPreview(assertCurrent);

      assertCurrent();
      setMigrationPreview(preview);
      setMigrationSelection(new Set(preview.rows.filter((row) => !row.issue && !row.completed && row.productIds.length).map((row) => row.ownerId)));
      setReadyToFinalize(false);
    } catch {
      if (mounted.current) setError(String(t('subtableMigration.previewFailed')));
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function resumePending(pending: PendingSubtableCreation) {
    if (busyRef.current) return;
    const destination = pending.destinationDatabaseId && pending.destinationViewId
      ? { id: pending.destinationDatabaseId, viewId: pending.destinationViewId, name: pending.name }
      : undefined;

    setMode(pending.mode);
    setName(pending.name);
    setProductDatabaseId(pending.productDatabaseId);
    setProductFieldId(pending.productFieldId);
    setActivePendingId(pending.requestViewId);
    setIssued(destination);
    setError('');
  }

  async function forgetPending(pending: PendingSubtableCreation) {
    if (busyRef.current || !context.loadViewMeta || !database) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const source = await context.loadViewMeta(context.databasePageId, undefined, { authoritative: true });
      const current = latest.current;
      const saved = readPendingSubtableCreations(database).find((item) => item.requestViewId === pending.requestViewId);

      if (!mounted.current || current.database !== database || current.context.databaseDoc !== context.databaseDoc ||
          current.context.workspaceId !== workspaceId || current.context.databasePageId !== context.databasePageId ||
          current.context.activeViewId !== context.activeViewId ||
          current.context.canWrite !== true || current.context.readOnly || current.context.dataSource?.type === 'history' ||
          !source || source.view_id !== context.databasePageId || source.is_locked ||
          (source.workspace_id && source.workspace_id !== workspaceId) ||
          (source.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite ||
          !saved || JSON.stringify(saved) !== JSON.stringify(pending)) throw new Error('Pending setup changed');

      runDatabaseAction(context.databaseDoc, { type: 'relation.subtable.creation.forget', policy: 'skip' }, () => {
        removePendingSubtableCreation(database, pending.requestViewId);
      });
      if (activePendingId === pending.requestViewId) {
        setActivePendingId(undefined);
        setIssued(undefined);
      }
    } catch {
      if (mounted.current) setError(String(t('relatedSubtables.setupFailed')));
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function forgetInvalidPending(key: string) {
    if (busyRef.current || !context.loadViewMeta || !database) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const source = await context.loadViewMeta(context.databasePageId, undefined, { authoritative: true });
      const current = latest.current;

      if (!mounted.current || current.database !== database || current.context.databaseDoc !== context.databaseDoc ||
          current.context.workspaceId !== workspaceId || current.context.databasePageId !== context.databasePageId ||
          current.context.activeViewId !== context.activeViewId || current.context.canWrite !== true ||
          current.context.readOnly || current.context.dataSource?.type === 'history' || !source ||
          source.view_id !== context.databasePageId || source.is_locked ||
          (source.workspace_id && source.workspace_id !== workspaceId) ||
          (source.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite) throw new Error('Pending setup changed');

      let removed = false;

      runDatabaseAction(context.databaseDoc, { type: 'relation.subtable.creation.forget-invalid', policy: 'skip' }, () => {
        removed = removeInvalidPendingSubtableCreation(database, key);
      });
      if (!removed) throw new Error('Pending setup changed');
    } catch {
      if (mounted.current) setError(String(t('relatedSubtables.setupFailed')));
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function submit() {
    if (busyRef.current || disabled || !context.loadViewMeta || !database) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    let createdId = issued && typeof issued !== 'string' ? issued : undefined;
    let pendingRequestViewId = activePendingId;
    let newRequest = false;

    const assertCurrent = () => {
      const current = latest.current;

      if (!mounted.current || current.database !== database ||
        current.context.databaseDoc !== context.databaseDoc || current.context.workspaceId !== workspaceId ||
        current.context.databasePageId !== context.databasePageId || current.context.activeViewId !== context.activeViewId ||
        current.context.canWrite !== true || current.context.readOnly || current.context.dataSource?.type === 'history') {
        throw new Error('source changed');
      }

      if (readInvalidPendingSubtableCreationKeys(database).length > 0) {
        throw new Error('Pending subtable metadata is invalid');
      }

      if (pendingRequestViewId) {
        const pending = readPendingSubtableCreations(database).find((item) => item.requestViewId === pendingRequestViewId);

        if (!pending || pending.mode !== mode || pending.replaceFieldId !== replaceFieldId ||
            (mode === 'line-items' && (pending.productDatabaseId !== productDatabaseId || pending.productFieldId !== productFieldId)) ||
            (createdId && pending.destinationDatabaseId &&
              (pending.destinationDatabaseId !== createdId.id || pending.destinationViewId !== createdId.viewId))) {
          throw new Error('Pending subtable setup changed');
        }
      }
    };

    const getSource = async () => {
      const view = await context.loadViewMeta?.(context.databasePageId, undefined, { authoritative: true });

      assertCurrent();
      if (!view || view.view_id !== context.databasePageId || view.is_locked ||
          (view.workspace_id && view.workspace_id !== workspaceId) ||
          (view.access_level !== undefined && view.access_level < AccessLevel.ReadAndWrite)) {
        throw new Error('source not writable');
      }

      return view;
    };

    const loadDatabase = async (databaseId: string, preferredViewId?: string, requireWrite = false, forceFetch = false) => {
      if (!context.loadView || !context.loadViewMeta) throw new Error('Database loading is unavailable');
      const viewId = preferredViewId ?? await context.getViewIdFromDatabaseId?.(databaseId);

      if (!viewId) throw new Error('Database view is unavailable');
      const [doc, view] = await Promise.all([
        context.loadView(viewId, false, false, { databaseId, databaseMetadataOnly: true, forceFetch }),
        context.loadViewMeta(viewId, undefined, { authoritative: true }),
      ]);

      assertCurrent();
      const loaded = doc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;

      if (!doc || loaded?.get(K.id) !== databaseId || view?.view_id !== viewId ||
          (view.workspace_id && view.workspace_id !== workspaceId) || (requireWrite && view.is_locked) ||
          (requireWrite && (view.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite) ||
          (!requireWrite && (view.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadOnly)) {
        throw new Error(requireWrite ? 'Database is not writable' : 'Database is not readable');
      }

      const binding = context.scheduleDeferredCleanup ? context.bindViewSync?.(doc, { retain: true }) : undefined;

      return { doc, database: loaded, viewId, view, binding };
    };

    try {
      assertCurrent();
      const host = await getSource();
      let destination: Destination;
      const legacyBeforeMigration = replaceFieldId
        ? database.get(K.fields)?.get(replaceFieldId) as YDatabaseField | undefined
        : undefined;

      if (mode === 'line-items' && productFieldId) {
        const productField = database.get(K.fields)?.get(productFieldId) as YDatabaseField | undefined;

        if (!productField || Number(productField.get(K.type)) !== FieldType.Relation ||
            parseRelationTypeOption(productField).database_id !== productDatabaseId) {
          throw new Error('Product relation changed before setup');
        }
      }

      if (replaceFieldId && (!legacyBeforeMigration || Number(legacyBeforeMigration.get(K.type)) !== FieldType.Relation ||
          parseRelationTypeOption(legacyBeforeMigration).database_id !== productDatabaseId)) {
        throw new Error('Original product relation changed before conversion');
      }

      if (mode === 'line-items' && replaceFieldId) {
        if (!migrationPreview) throw new Error('Migration preview is required');
        const fresh = await loadMigrationPreview(assertCurrent);

        if (migrationPreviewIdentity(fresh) !== migrationPreviewIdentity(migrationPreview) ||
            fresh.rows.some((row, index) => row.completed !== migrationPreview.rows[index]?.completed)) {
          setMigrationPreview(undefined);
          setReadyToFinalize(false);
          throw new Error('migration-source-changed');
        }

        if (readyToFinalize && fresh.rows.some((row) => row.issue || (row.productIds.length > 0 && !row.completed))) {
          setReadyToFinalize(false);
          throw new Error('Migration is incomplete');
        }
      }

      const pendingMigrationTarget = (legacyBeforeMigration as Y.Map<unknown> | undefined)
        ?.get(RELATED_SUBTABLE_PENDING_MIGRATION_KEY);

      if (createdId) {
        if (pendingRequestViewId) {
          const pending = readPendingSubtableCreations(database).find((item) => item.requestViewId === pendingRequestViewId);

          if (!pending || pending.mode !== mode || pending.replaceFieldId !== replaceFieldId ||
              (mode === 'line-items' && (pending.productDatabaseId !== productDatabaseId || pending.productFieldId !== productFieldId)) ||
              (pending.destinationDatabaseId && (pending.destinationDatabaseId !== createdId.id || pending.destinationViewId !== createdId.viewId))) {
            throw new Error('Pending subtable setup changed');
          }

          const recoveredView = await context.loadViewMeta(pending.requestViewId, undefined, { authoritative: true });

          assertCurrent();
          if (!recoveredView || recoveredView.view_id !== pending.requestViewId ||
              recoveredView.parent_view_id !== pending.parentViewId || recoveredView.is_locked ||
              (recoveredView.workspace_id && recoveredView.workspace_id !== workspaceId) ||
              (recoveredView.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite ||
              getDatabaseIdFromExtra(recoveredView) !== createdId.id) {
            throw new Error('Pending subtable identity is not confirmed');
          }

          if (!pending.destinationDatabaseId) {
            runDatabaseAction(context.databaseDoc, { type: 'relation.subtable.creation.confirm', policy: 'skip' }, () => {
              writePendingSubtableCreation(database, {
                ...pending, destinationDatabaseId: createdId!.id, destinationViewId: createdId!.viewId,
              });
            });
          }
        }

        destination = createdId;
      } else if (mode === 'line-items' && replaceFieldId &&
        typeof pendingMigrationTarget === 'string') {
        const pendingTargetId = pendingMigrationTarget;
        const pendingViewId = await context.getViewIdFromDatabaseId?.(pendingTargetId);
        const pendingMeta = pendingViewId
          ? await context.loadViewMeta?.(pendingViewId, undefined, { authoritative: true })
          : null;

        assertCurrent();
        if (!pendingViewId || pendingMeta?.view_id !== pendingViewId) throw new Error('Pending child table is unavailable');
        destination = { id: pendingTargetId, name: pendingMeta.name || name.trim(), viewId: pendingViewId };
      } else if (mode === 'new' || mode === 'line-items') {
        if (!context.addPage || !host.parent_view_id) throw new Error('no writable parent');
        let parentId = host.parent_view_id;
        let parent = await context.loadViewMeta(parentId, undefined, { authoritative: true });

        assertCurrent();
        if (parent && isDatabaseContainer(parent) && parent.extra.database_id === sourceId && parent.parent_view_id) {
          parentId = parent.parent_view_id;
          parent = await context.loadViewMeta(parentId, undefined, { authoritative: true });
          assertCurrent();
        }

        if (!parent || parent.view_id !== parentId || isDatabaseContainer(parent) || parent.is_locked ||
            (parent.workspace_id && parent.workspace_id !== workspaceId) ||
            (parent.access_level !== undefined && parent.access_level < AccessLevel.ReadAndWrite)) {
          throw new Error('parent not writable');
        }

        if (readPendingSubtableCreations(database).some((item) =>
          item.requestViewId !== pendingRequestViewId && item.replaceFieldId === replaceFieldId
        )) {
          throw new Error('Pending subtable setup must be resolved first');
        }

        const savedPending = pendingRequestViewId
          ? readPendingSubtableCreations(database).find((item) => item.requestViewId === pendingRequestViewId)
          : undefined;

        if (savedPending && (savedPending.parentViewId !== parent.view_id || savedPending.mode !== mode ||
            savedPending.name !== name.trim() || savedPending.replaceFieldId !== replaceFieldId ||
            (mode === 'line-items' && (savedPending.productDatabaseId !== productDatabaseId || savedPending.productFieldId !== productFieldId)))) {
          throw new Error('Pending subtable setup no longer matches the saved request');
        }

        const requestViewId = savedPending?.requestViewId ?? uuidv4();
        const pending: PendingSubtableCreation = savedPending ?? {
          version: 1,
          requestViewId,
          parentViewId: parent.view_id,
          mode,
          name: name.trim(),
          productDatabaseId,
          productFieldId,
          replaceFieldId,
        };

        if (!savedPending) {
          runDatabaseAction(context.databaseDoc, { type: 'relation.subtable.creation.reserve', policy: 'skip' }, () => {
            writePendingSubtableCreation(database, pending);
          });
        }

        pendingRequestViewId = requestViewId;
        if (mounted.current) setActivePendingId(requestViewId);
        newRequest = true;
        const result = await context.addPage(parent.view_id, {
          layout: ViewLayout.Grid,
          name: name.trim(),
          initial_row_count: 0,
          view_id: requestViewId,
        });

        if (!result.database_id || !result.view_id) throw new Error('creation not confirmed');
        createdId = { id: result.database_id, name: name.trim(), viewId: result.view_id };
        assertCurrent();
        runDatabaseAction(context.databaseDoc, { type: 'relation.subtable.creation.confirm', policy: 'skip' }, () => {
          writePendingSubtableCreation(database, {
            ...pending, destinationDatabaseId: result.database_id!, destinationViewId: result.view_id,
          });
        });
        if (mounted.current) setIssued(createdId);
        destination = createdId;
      } else {
        if (!target || !context.loadView) throw new Error('target missing');
        const [targetDoc, targetView] = await Promise.all([
          context.loadView(target.viewId, false, false, {
          databaseId: target.databaseId, databaseMetadataOnly: true,
          }),
          context.loadViewMeta?.(target.viewId, undefined, { authoritative: true }),
        ]);

        assertCurrent();
        const loaded = targetDoc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;

        if (loaded?.get(K.id) !== target.databaseId) throw new Error('target database identity changed');

        if (targetView?.view_id !== target.viewId || targetView.is_locked ||
            (targetView.workspace_id && targetView.workspace_id !== workspaceId) ||
            (targetView.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite) {
          throw new Error('subtable-target-not-writable');
        }

        destination = { id: target.databaseId, name: target.displayView.name || t('relatedSubtables.title'), viewId: target.viewId };
      }

      if (mode === 'line-items' && replaceFieldId) {
        const legacy = database.get(K.fields)?.get(replaceFieldId) as YDatabaseField | undefined;
        const legacyMap = legacy as Y.Map<unknown> | undefined;
        const pendingTarget = legacyMap?.get(RELATED_SUBTABLE_PENDING_MIGRATION_KEY);

        if (!legacy || Number(legacy.get(K.type)) !== FieldType.Relation ||
            parseRelationTypeOption(legacy).database_id !== productDatabaseId ||
            (pendingTarget && pendingTarget !== destination.id)) {
          throw new Error('Original product relation changed before migration');
        }

        if (!pendingTarget) {
          runDatabaseAction(context.databaseDoc, {
            type: 'doctype.child-table.migration.reserve',
            policy: 'skip',
          }, () => legacyMap?.set(RELATED_SUBTABLE_PENDING_MIGRATION_KEY, destination.id));
        }
      }

      let lineItemSchemaIds: ReturnType<typeof invoiceLineItemSchemaIds> | undefined;
      let subtableReciprocalFieldId: string | undefined;
      let liveProductRowIds: Set<string> | undefined;

      if (mode === 'line-items') {
        if (!productDatabaseId || !context.loadView) throw new Error('Product database is unavailable');
        const product = await loadDatabase(productDatabaseId, productDatabase?.viewId, false);

        const productRowIds = getLiveDatabaseRowIds(product.database);

        liveProductRowIds = productRowIds ? new Set(productRowIds) : undefined;

        if (product.binding) context.scheduleDeferredCleanup?.(product.binding.doc.guid);
        const targetDatabase = await loadDatabase(destination.id, destination.viewId, true);

        try {
          const currentTarget = await context.loadViewMeta(targetDatabase.viewId, undefined, { authoritative: true });

          assertCurrent();
          if (!currentTarget || currentTarget.view_id !== targetDatabase.viewId || currentTarget.is_locked ||
              (currentTarget.workspace_id && currentTarget.workspace_id !== workspaceId) ||
              (currentTarget.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite) {
            throw new Error('Child table is no longer writable');
          }

          const schemaIds = invoiceLineItemSchemaIds(destination.id, productFieldId || productDatabaseId);

          runDatabaseAction(targetDatabase.doc, {
            type: 'doctype.child-table.initialize',
            policy: 'skip',
          }, () => {
            ensureInvoiceLineItemSchema(targetDatabase.database, productDatabaseId, schemaIds, {
              product: t('relatedSubtables.lineItemProduct'),
              quantity: t('relatedSubtables.lineItemQuantity'),
              unitPrice: t('relatedSubtables.lineItemUnitPrice'),
              description: t('invoiceItems.description'),
              unit: t('invoiceItems.unit'),
              percentDiscount: t('invoiceItems.percentDiscount'),
              discount: t('invoiceItems.discount'),
              amount: t('invoiceItems.amount'),
            });
            const productField = targetDatabase.database.get(K.fields)?.get(schemaIds.product);

            if (!productField) throw new Error('Invoice product field is unavailable');
            writeInvoiceCatalogMapping(productField, product.database, schemaIds, catalogSelection);
          });
          lineItemSchemaIds = schemaIds;
        } finally {
          if (targetDatabase.binding) context.scheduleDeferredCleanup?.(targetDatabase.binding.doc.guid);
        }
      }

      await getSource();
      const fields = database.get(K.fields);

      if (!fields || destination.id === sourceId) throw new Error('unexpected destination');
      const liveProductRelation = mode === 'line-items' && selectedProductRelation
        ? fields.get(selectedProductRelation.id) as YDatabaseField | undefined
        : undefined;
      const legacyField = mode === 'line-items' && replaceFieldId
        ? fields.get(replaceFieldId) as YDatabaseField | undefined
        : undefined;

      if (mode === 'line-items' && selectedProductRelation && (!liveProductRelation || Number(liveProductRelation.get(K.type)) !== FieldType.Relation ||
          parseRelationTypeOption(liveProductRelation).database_id !== productDatabaseId)) {
        throw new Error('Product relation changed before setup');
      }

      if (replaceFieldId && (!legacyField || Number(legacyField.get(K.type)) !== FieldType.Relation ||
          parseRelationTypeOption(legacyField).database_id !== productDatabaseId)) {
        throw new Error('Original product relation changed before conversion');
      }

      const pendingKey = JSON.stringify([sourceId, destination.id, mode, replaceFieldId]);
      const pendingMetadataKey = `hambaftPendingSubtable:${uuidv5(pendingKey, uuidv5.URL)}`;
      const databaseMetadata = database as Y.Map<unknown>;
      const persistedPendingId = databaseMetadata.get(pendingMetadataKey);
      const savedFieldId = typeof persistedPendingId === 'string' ? persistedPendingId : pendingFieldIds.current.get(pendingKey);
      const fieldId = savedFieldId || (replaceFieldId && mode === 'line-items'
        ? uuidv5(`${sourceId}:${replaceFieldId}:${destination.id}:subtable`, uuidv5.URL)
        : pendingRequestViewId
          ? uuidv5(`${sourceId}:${pendingRequestViewId}:subtable`, uuidv5.URL)
          : nanoid(6));

      if (!savedFieldId) {
        pendingFieldIds.current.set(pendingKey, fieldId);
        runDatabaseAction(context.databaseDoc, { type: 'relation.subtable.reserve', policy: 'skip' }, () => {
          databaseMetadata.set(pendingMetadataKey, fieldId);
        });
      }

      let subtableField = fields.get(fieldId) as YDatabaseField | undefined;

      if (subtableField && (Number(subtableField.get(K.type)) !== FieldType.Relation ||
          parseRelationTypeOption(subtableField).database_id !== destination.id ||
          (subtableField as Y.Map<unknown>).get(RELATED_SUBTABLE_SOURCE_FIELD_KEY) !== replaceFieldId)) {
        throw new Error('Subtable relation identity conflicts with the saved schema');
      }

      let targetDatabase: Awaited<ReturnType<typeof loadDatabase>>;

      try {
        targetDatabase = await loadDatabase(destination.id, destination.viewId, true);
      } catch {
        throw new Error('subtable-target-not-writable');
      }

      try {
        const targetFields = targetDatabase.database.get(K.fields);
        const reciprocalFieldId = uuidv5(`${destination.id}:${sourceId}:${fieldId}:subtable-reciprocal`, uuidv5.URL);

        subtableReciprocalFieldId = reciprocalFieldId;
        const parentName = host.name || sourceId;
        const reciprocalField = targetFields?.get(reciprocalFieldId) as YDatabaseField | undefined;

        if (reciprocalField && (Number(reciprocalField.get(K.type)) !== FieldType.Relation ||
            parseRelationTypeOption(reciprocalField).database_id !== sourceId ||
            parseRelationTypeOption(reciprocalField).reciprocal_field_id !== fieldId)) {
          throw new Error('Reciprocal subtable relation identity conflicts with the saved schema');
        }

        const ownerRelation = subtableField ?? createRelationField(fieldId, {
          name: destination.name,
          database_id: destination.id,
          is_two_way: true,
          reciprocal_field_id: reciprocalFieldId,
          reciprocal_field_name: parentName,
        });

        if (!targetFields) throw new Error('Relation schema is unavailable');

        if (replaceFieldId && mode === 'line-items') {
          (ownerRelation as Y.Map<unknown>).set(RELATED_SUBTABLE_SOURCE_FIELD_KEY, replaceFieldId);
        }

        const childRelation = reciprocalField ?? createRelationField(reciprocalFieldId, {
          name: parentName,
          database_id: sourceId,
          is_two_way: true,
          reciprocal_field_id: fieldId,
          reciprocal_field_name: destination.name,
        });

        runDatabaseAction(targetDatabase.doc, {
          type: 'relation.create-reciprocal-field',
          fieldId: reciprocalFieldId,
          policy: 'skip',
        }, () => {
          let current = targetFields.get(reciprocalFieldId) as YDatabaseField | undefined;

          if (!current) {
            targetFields.set(reciprocalFieldId, childRelation);
            current = childRelation;
          }

          const currentOptions = getTypeOptions(current, FieldType.Relation);

          if (!currentOptions) throw new Error('Reciprocal relation schema is unavailable');
          setRelationTypeOptionValues(currentOptions, {
            ...parseRelationTypeOption(current),
            is_two_way: true,
            reciprocal_field_id: fieldId,
            reciprocal_field_name: destination.name,
            ...(mode === 'line-items' ? { source_limit: RelationLimit.OneOnly } : {}),
          });
          addFieldToAllViews(targetDatabase.database, reciprocalFieldId);
        });

        runDatabaseAction(context.databaseDoc, {
          type: subtableField ? 'relation.subtable-link.configure' : 'relation.create-field',
          fieldId,
          policy: 'skip',
        }, () => {
          const current = fields.get(fieldId);

          if (!current) {
            fields.set(fieldId, ownerRelation);
          }

          const currentField = fields.get(fieldId) as YDatabaseField | undefined;
          const currentOptions = getTypeOptions(currentField, FieldType.Relation);

          if (!currentField || !currentOptions) throw new Error('Relation schema is unavailable');
          setRelationTypeOptionValues(currentOptions, {
            ...parseRelationTypeOption(currentField),
            is_two_way: true,
            reciprocal_field_id: reciprocalFieldId,
            reciprocal_field_name: parentName,
            ...(mode === 'line-items' ? { target_limit: RelationLimit.OneOnly } : {}),
          });
          markRelatedSubtable(currentField, destination.id);
          addFieldToAllViews(database, fieldId);
        });

        subtableField = ownerRelation;
      } finally {
        if (targetDatabase.binding) context.scheduleDeferredCleanup?.(targetDatabase.doc.guid);
      }

      const lineItemField = subtableField;

      if (mode === 'line-items' && lineItemField) {
        runDatabaseAction(context.databaseDoc, { type: 'relation.subtable-line-items.enable', fieldId, policy: 'skip' }, () => {
          markRelatedSubtableLineItems(lineItemField);
          hideLineItemRelationFromViews(database, fieldId);
          if (!replaceFieldId && lineItemSchemaIds) {
            ensureInvoiceTotalField(database, fieldId, lineItemSchemaIds.amount, t('invoiceItems.total'));
          }
        });
      } else if (mode === 'new' && lineItemField) {
        runDatabaseAction(context.databaseDoc, { type: 'relation.subtable-independent.enable', fieldId, policy: 'skip' }, () => {
          markRelatedSubtableIndependent(lineItemField);
        });
      }

      if (legacyField && replaceFieldId && mode === 'line-items') {
        const schemaIds = lineItemSchemaIds;

        if (!schemaIds) throw new Error('Child table schema is unavailable for migration');
        const child = await loadDatabase(destination.id, destination.viewId, true, true);

        try {
          const childIds = getLiveDatabaseRowIds(child.database);

          if (!childIds) throw new Error('Child table membership is unavailable');
          const childRowIds = new Set(childIds);
          const ownerRowIds = getLiveDatabaseRowIds(database);

          if (!ownerRowIds) throw new Error('Invoice row membership is unavailable');
          for (const ownerRowId of ownerRowIds) {
            assertCurrent();
            const migrationRow = migrationPreview?.rows.find((item) => item.ownerId === ownerRowId);

            if (!migrationRow || migrationRow.issue || (!migrationRow.completed && !migrationSelection.has(ownerRowId))) continue;
            const ownerDoc = context.rowMap?.[ownerRowId] ?? await context.ensureRow?.(ownerRowId);
            const ownerRow = ownerDoc?.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;
            const ownerCells = ownerRow?.get(K.cells);

            if (!ownerDoc || ownerRow?.get(K.id) !== ownerRowId || ownerRow?.get(K.database_id) !== sourceId || !ownerCells) {
              throw new Error('Invoice row could not be loaded for migration');
            }

            const productIds = getRelationRowIdsFromCell(ownerCells.get(replaceFieldId));

            if (!sameMigrationProducts(productIds, migrationRow.productIds)) throw new Error('migration-source-changed');

            if (productIds.length && !migrationRow.completed) {
              // Record every intended child before creating any of them, so an
              // interrupted batch can verify the same mapping on retry.
              runDatabaseAction(context.databaseDoc, { type: 'doctype.child-table.migration.reserve-row', policy: 'skip' }, () => {
                writeMigrationCheckpoint(legacyField, sourceId, replaceFieldId, destination.id, ownerRowId, productIds, 'pending');
              });
            }

            if (productIds.length > 0 && !context.createRow) throw new Error('Cloud row creation is unavailable');

            for (const productRowId of productIds) {
              if (!liveProductRowIds?.has(productRowId)) throw new Error('A linked product row is unavailable');
              const childRowId = migrationChildId(sourceId, replaceFieldId, destination.id, ownerRowId, productRowId);
              let mustVerifyExisting = childRowIds.has(childRowId);

              if (migrationRow.completed && !mustVerifyExisting) throw new Error('A checkpointed child row is missing');

              if (!mustVerifyExisting) {
                const rowDoc = new Y.Doc({ guid: childRowId }) as YDoc;

                try {
                  rowDoc.transact(() => {
                    initialDatabaseRow(childRowId, destination.id, rowDoc, actorUid);
                    const row = rowDoc.getMap(E.data_section).get(E.database_row) as YDatabaseRow;

                    populateNewRowCells({ row, database: child.database, cellsData: { [schemaIds.product]: productRowId } });
                    if (!subtableReciprocalFieldId ||
                        setRelationCellRowIds(rowDoc, subtableReciprocalFieldId, [ownerRowId], actorUid) !== 'written') {
                      throw new Error('Invoice row could not be linked to its child row');
                    }

                    const meta = rowDoc.getMap(E.data_section).get(E.meta) as Y.Map<unknown>;

                    Object.entries(generateRowMeta(childRowId, { [RowMetaKey.IsDocumentEmpty]: true })).forEach(([key, value]) => {
                      meta.set(key, value);
                    });
                  });
                  await createCloudRow({
                    workspaceId,
                    databaseId: destination.id,
                    databaseDoc: child.doc,
                    sourceViewId: child.viewId,
                    rowId: childRowId,
                    rowDoc,
                    rowKey: getRowKey(child.doc.guid, childRowId),
                    position: { kind: 'end' },
                    assertCurrent,
                    registerRow: () => context.createRow!(getRowKey(child.doc.guid, childRowId)),
                  });
                } catch (createError) {
                  const refreshed = await loadDatabase(destination.id, destination.viewId, true, true);

                  try {
                    const refreshedIds = getLiveDatabaseRowIds(refreshed.database);

                    if (!refreshedIds?.includes(childRowId)) throw createError;
                    refreshedIds.forEach((id) => childRowIds.add(id));
                    mustVerifyExisting = true;
                  } finally {
                    if (refreshed.binding) context.scheduleDeferredCleanup?.(refreshed.doc.guid);
                  }
                } finally {
                  rowDoc.destroy();
                }

                childRowIds.add(childRowId);
              }

              if (mustVerifyExisting) {
                if (!subtableReciprocalFieldId || !context.createRow) throw new Error('Invoice row could not be linked to its child row');
                const openedRowDoc = await context.createRow(getRowKey(child.doc.guid, childRowId));

                assertCurrent();
                const childRowDoc = await waitForDatabaseRowHydration(openedRowDoc);

                assertCurrent();
                if (!childRowDoc) throw new Error('Child row could not be loaded for migration');
                const childRow = childRowDoc.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;
                const childCells = childRow?.get(K.cells);

                if (childRow?.get(K.id) !== childRowId || childRow?.get(K.database_id) !== destination.id || !childCells) {
                  throw new Error('Child row could not be loaded for migration');
                }

                const currentOwners = getRelationRowIdsFromCell(childCells.get(subtableReciprocalFieldId));
                const currentProducts = getRelationRowIdsFromCell(childCells.get(schemaIds.product));

                assertLineItemProduct(currentProducts, productRowId);
                assertLineItemOwner(currentOwners, ownerRowId);
                if (!currentOwners.includes(ownerRowId)) {
                  const result = setRelationCellRowIds(childRowDoc, subtableReciprocalFieldId, [ownerRowId], actorUid);

                  if (result !== 'written' && result !== 'noop') throw new Error('Invoice row could not be linked to its child row');
                }
              }

              const currentChildren = getRelationRowIdsFromCell(ownerCells.get(fieldId));

              if (!currentChildren.includes(childRowId)) {
                const result = setRelationCellRowIds(ownerDoc, fieldId, [...currentChildren, childRowId], actorUid);

                if (result !== 'written' && result !== 'noop') throw new Error('Invoice row could not be linked to its child row');
              }
            }

            if (!sameMigrationProducts(getRelationRowIdsFromCell(ownerCells.get(replaceFieldId)), productIds)) {
              throw new Error('migration-source-changed');
            }

            if (productIds.length && !migrationRow.completed) {
              runDatabaseAction(context.databaseDoc, { type: 'doctype.child-table.migration.checkpoint', policy: 'skip' }, () => {
                writeMigrationCheckpoint(legacyField, sourceId, replaceFieldId, destination.id, ownerRowId, productIds, 'complete');
              });
            }
          }
        } finally {
          if (child.binding) context.scheduleDeferredCleanup?.(child.doc.guid);
        }
      }

      if (legacyField && replaceFieldId) {
        const verified = await loadMigrationPreview(assertCurrent);
        const complete = verified.rows.every((row) => !row.issue && (!row.productIds.length || row.completed));

        if (!migrationPreview || migrationPreviewIdentity(verified) !== migrationPreviewIdentity(migrationPreview)) {
          setMigrationPreview(undefined);
          setReadyToFinalize(false);
          throw new Error('migration-source-changed');
        }

        if (!complete) {
          // Keep the original column and recovery metadata for the remaining rows.
          onClose();
          return;
        }

        if (!readyToFinalize) {
          setMigrationPreview(verified);
          setMigrationSelection(new Set());
          setReadyToFinalize(true);
          return;
        }

        runDatabaseAction(context.databaseDoc, { type: 'doctype.child-table.migration.finish', policy: 'skip' }, () => {
          if (lineItemSchemaIds) ensureInvoiceTotalField(database, fieldId, lineItemSchemaIds.amount, t('invoiceItems.total'));
          database.get(K.views)?.forEach((view) => {
            let settings = view.get(K.field_settings);

            if (!(settings instanceof Y.Map)) {
              settings = new Y.Map() as YDatabaseFieldSettings;
              view.set(K.field_settings, settings);
            }

            let setting = settings.get(replaceFieldId) as Y.Map<unknown> | undefined;

            if (!setting) {
              setting = new Y.Map();
              settings.set(replaceFieldId, setting);
            }

            setting.set(K.visibility, FieldVisibility.AlwaysHidden);
          });
          (legacyField as Y.Map<unknown>).delete(RELATED_SUBTABLE_PENDING_MIGRATION_KEY);
          unmarkRelatedSubtable(legacyField);
        });
      }

      runDatabaseAction(context.databaseDoc, { type: 'relation.subtable.finish', policy: 'skip' }, () => {
        if (databaseMetadata.get(pendingMetadataKey) === fieldId) databaseMetadata.delete(pendingMetadataKey);
        if (pendingRequestViewId) removePendingSubtableCreation(database, pendingRequestViewId);
      });
      onClose();
    } catch (error) {
      console.error('RelatedSubtableSetup submit failed', (error as Error)?.message, error);
      if (mounted.current) {
        if (newRequest && !createdId) setIssued('unconfirmed');
        const errorKey = (error as Error)?.message === 'migration-source-changed'
          ? 'subtableMigration.sourceChanged'
          : (error as Error)?.message === 'subtable-target-not-writable'
            ? 'relatedSubtables.targetNotWritable'
            : (error as Error)?.message === 'Pending subtable identity is not confirmed'
              ? 'relatedSubtables.pendingIdentityMismatch'
              : createdId ? 'relatedSubtables.attachFailed'
                : newRequest ? 'relatedSubtables.createUnconfirmed' : 'relatedSubtables.setupFailed';

        setError(String(t(errorKey)));
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busyRef.current) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('relatedSubtables.add')}</DialogTitle>
          <DialogDescription>{t(mode === 'line-items' ? 'relatedSubtables.lineItemsAbout'
            : mode === 'new' ? 'relatedSubtables.independentAbout' : 'relatedSubtables.about')}</DialogDescription>
        </DialogHeader>
        {invalidPendingKeys.length > 0 && (
          <section aria-label={String(t('relatedSubtables.pendingCorruptTitle'))} className='flex flex-col gap-2 rounded border border-border-primary p-3'>
            <p role='alert' className='text-sm text-text-secondary'>{t('relatedSubtables.pendingCorruptAbout')}</p>
            {invalidPendingKeys.map((key) => (
              <Button key={key} type='button' size='sm' variant='outline' disabled={busy}
                onClick={() => setInvalidPendingToForget(key)}>{t('relatedSubtables.pendingForgetInvalid')}</Button>
            ))}
          </section>
        )}
        {relevantPending.length > 0 && (
          <section aria-label={String(t('relatedSubtables.pendingTitle'))} className='flex flex-col gap-2 rounded border border-border-primary p-3'>
            <p className='text-sm font-medium'>{t('relatedSubtables.pendingTitle')}</p>
            <p className='text-sm text-text-secondary'>{t('relatedSubtables.pendingAbout')}</p>
            <ul className='flex flex-col gap-3'>
              {relevantPending.map((pending) => (
                <li key={pending.requestViewId} className='flex flex-wrap items-center gap-2'>
                  <span className='min-w-0 flex-1 break-words'><bdi>{pending.name}</bdi></span>
                  <Button type='button' size='sm' variant='outline' disabled={busy}
                    onClick={() => resumePending(pending)}>{t('relatedSubtables.pendingResume')}</Button>
                  <Button type='button' size='sm' variant='outline' disabled={busy}
                    onClick={() => setPendingToForget(pending)}>{t('relatedSubtables.pendingForget')}</Button>
                </li>
              ))}
            </ul>
            {relevantPending.some((pending) => !pending.destinationDatabaseId) && (
              <Button type='button' size='sm' variant='outline' disabled={busy || choices.state === 'loading'}
                onClick={() => {
                  invalidateWorkspaceDatabaseCatalog(workspaceId);
                  setChoices({ state: 'loading' });
                  setCatalogRevision((revision) => revision + 1);
                }}>{t('relatedSubtables.pendingRefresh')}</Button>
            )}
          </section>
        )}
        {!issued && (
          <fieldset disabled={busy || Boolean(activePendingId)} className='flex min-w-0 flex-col gap-3'>
            <legend className='sr-only'>{t('relatedSubtables.destination')}</legend>
            {!replaceFieldId && <label className='flex items-center gap-2'>
              <input type='radio' name='related-subtable-mode' checked={mode === 'existing'} onChange={() => setMode('existing')} />
              {t('relatedSubtables.existing')}
            </label>}
            {mode === 'existing' && (
              <select aria-label={String(t('relatedSubtables.destination'))} value={selected} onChange={(event) => setSelected(event.target.value)}
                className='min-w-0 rounded border border-border-primary bg-background p-2'>
                <option value=''>{t(choices.state === 'error' ? 'relatedSubtables.catalogError'
                  : choices.state === 'loading' ? 'loading' : 'relatedSubtables.select')}</option>
                {items.map((item) => <option key={item.databaseId} value={item.databaseId}>
                  {item.path.join(' / ') || item.displayView.name}
                </option>)}
              </select>
            )}
            {context.addPage && !replaceFieldId && (
              <>
                <label className='flex items-center gap-2'>
                  <input type='radio' name='related-subtable-mode' checked={mode === 'new'} onChange={() => setMode('new')} />
                  {t('relatedSubtables.createIndependent')}
                </label>
                <label className='flex items-center gap-2'>
                  <input type='radio' name='related-subtable-mode' checked={mode === 'line-items'}
                    onChange={() => setMode('line-items')} />
                  {t('relatedSubtables.createInvoiceItems')}
                </label>
              </>
            )}
            {mode === 'line-items' && (
              <label className='flex flex-col gap-1'>
                <span>{t('relatedSubtables.productDatabase')}</span>
                <select aria-label={String(t('relatedSubtables.productDatabase'))} value={productDatabaseId}
                  onChange={(event) => {
                    const id = event.target.value;

                    setProductDatabaseId(id);
                    setProductFieldId(productRelations.find((field) => field.databaseId === id)?.id || '');
                  }} className='min-w-0 rounded border border-border-primary bg-background p-2'>
                  <option value=''>{t('relatedSubtables.select')}</option>
                  {items.map((item) => <option key={item.databaseId} value={item.databaseId}>
                    {item.path.join(' / ') || item.displayView.name}
                  </option>)}
                  {productRelations.filter((field) => !items.some((item) => item.databaseId === field.databaseId))
                    .map((field) => <option key={field.databaseId} value={field.databaseId}>{field.name}</option>)}
                </select>
              </label>
            )}
            {mode === 'line-items' && productDatabaseId && (
              <section className='flex flex-col gap-2' aria-label={String(t('invoiceItems.catalogMapping'))}>
                <p className='text-sm text-text-secondary'>{t('invoiceItems.catalogHelp')}</p>
                <Button type='button' variant='outline' size='sm' aria-expanded={showCatalogMapping}
                  onClick={() => setShowCatalogMapping((current) => !current)}>
                  {t('invoiceItems.catalogMapping')}
                </Button>
                {catalogState === 'error' && <p role='alert'>{t('invoiceItems.catalogLoadFailed')}</p>}
                {catalogState === 'loading' && <p>{t('loading')}</p>}
                {catalogState === 'ready' && (['description', 'unit', 'unitPrice'] as const).map((key) => (
                  <label key={key} className='flex flex-col gap-1'>
                    <span>{t(key === 'unitPrice' ? 'relatedSubtables.lineItemUnitPrice' : `invoiceItems.${key}`)}</span>
                    <select className='min-w-0 rounded border border-border-primary bg-background p-2'
                      value={catalogSelection[key] || ''}
                      onChange={(event) => setCatalogSelection((current) => ({ ...current, [key]: event.target.value }))}>
                      <option value=''>{t('invoiceItems.noMapping')}</option>
                      {catalogFields.filter((field) => field.type === (key === 'unitPrice' ? FieldType.Number : FieldType.RichText))
                        .map((field) => <option key={field.id} value={field.id}>{field.name}</option>)}
                    </select>
                  </label>
                ))}
              </section>
            )}
            {(mode === 'new' || mode === 'line-items') && (
              <Input dir='auto' value={name} maxLength={100} onChange={(event) => setName(event.target.value)}
                placeholder={String(t('relatedSubtables.name'))} aria-label={String(t('relatedSubtables.name'))} />
            )}
          </fieldset>
        )}
        {replaceFieldId && mode === 'line-items' && migrationPreview && (
          <section aria-label={String(t('subtableMigration.title'))} className='flex flex-col gap-2 rounded border border-border-primary p-3'>
            <p className='text-sm font-medium'>{t('subtableMigration.title')}</p>
            <p className='text-sm text-text-secondary'>
              {t('subtableMigration.summary', {
                owners: migrationPreview.rows.length,
                products: migrationPreview.rows.reduce((count, row) => count + row.productIds.length, 0),
                issues: migrationPreview.rows.filter((row) => row.issue).length,
              })}
            </p>
            <p className='text-sm text-text-secondary'>{t('subtableMigration.historyWarning')}</p>
            <ul className='flex max-h-48 flex-col gap-2 overflow-y-auto'>
              {migrationPreview.rows.map((row) => (
                <li key={row.ownerId}>
                  <label className='flex items-center gap-2 text-sm'>
                    <input type='checkbox' checked={row.completed || migrationSelection.has(row.ownerId)}
                      disabled={busy || readyToFinalize || Boolean(row.issue) || row.completed || !row.productIds.length}
                      onChange={(event) => {
                        const checked = event.target.checked;

                        setMigrationSelection((previous) => {
                          const next = new Set(previous);

                          if (checked) next.add(row.ownerId);
                          else next.delete(row.ownerId);
                          return next;
                        });
                      }} />
                    <span className='min-w-0 break-words'>
                      <bdi>{row.label || row.ownerId}</bdi>
                      {row.label && <small className='block text-text-secondary'><bdi>{row.ownerId}</bdi></small>}
                    </span>
                    <span className='text-text-secondary'>{row.issue ? t(`subtableMigration.${row.issue}`)
                      : row.completed ? t('subtableMigration.completed')
                      : t('subtableMigration.items', { count: row.productIds.length })}</span>
                  </label>
                </li>
              ))}
            </ul>
            {readyToFinalize && <p role='status' className='text-sm'>{t('subtableMigration.confirmAbout')}</p>}
            <Button type='button' variant='outline' size='sm' disabled={busy} onClick={() => void showMigrationPreview()}>
              {t('subtableMigration.refresh')}
            </Button>
          </section>
        )}
        {error && <p role='alert' className='text-sm text-text-secondary'>{error}</p>}
        <DialogFooter>
          <Button type='button' variant='outline' disabled={busy} onClick={onClose}>{t('button.cancel')}</Button>
          <Button type='button' disabled={disabled || Boolean(replaceFieldId && migrationPreview && !readyToFinalize &&
            !migrationSelection.size && migrationPreview.rows.some((row) => row.issue || (row.productIds.length && !row.completed)))}
            onClick={() => void (replaceFieldId && !migrationPreview ? showMigrationPreview() : submit())}>
            {t(busy ? 'loading' : replaceFieldId ? !migrationPreview ? 'subtableMigration.preview'
              : readyToFinalize ? 'subtableMigration.confirm' : 'subtableMigration.start' : 'relatedSubtables.add')}
          </Button>
        </DialogFooter>
        <AlertDialog open={Boolean(pendingToForget || invalidPendingToForget)} onOpenChange={(open) => {
          if (!open) { setPendingToForget(undefined); setInvalidPendingToForget(undefined); }
        }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('relatedSubtables.pendingForgetTitle')}</AlertDialogTitle>
              <AlertDialogDescription>{t('relatedSubtables.pendingForgetWarning')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('button.cancel')}</AlertDialogCancel>
              <AlertDialogAction onClick={() => {
                if (pendingToForget) void forgetPending(pendingToForget);
                else if (invalidPendingToForget) void forgetInvalidPending(invalidPendingToForget);
              }}>
                {t('relatedSubtables.pendingForget')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}
