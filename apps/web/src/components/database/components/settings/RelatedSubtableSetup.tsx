import { nanoid } from 'nanoid';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { v5 as uuidv5 } from 'uuid';
import * as Y from 'yjs';

import { FieldType, useDatabase, useDatabaseContext } from '@/application/database-yjs';
import { ensureChildTableSchema } from '@/application/database-yjs/child-table-schema';
import { FieldVisibility } from '@/application/database-yjs/database.type';
import { addFieldToAllViews } from '@/application/database-yjs/dispatch/relation';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { runDatabaseAction } from '@/application/database-yjs/history';
import { markRelatedSubtable, unmarkRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { AccessLevel, ViewLayout, type YDatabase, type YDatabaseField, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';
import { isDatabaseContainer } from '@/application/view-utils';
import { loadRelationDatabaseCandidates, type RelationDatabaseCandidate } from '@/components/database/components/property/relation/relationDatabaseCandidates';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

type Choices = { state: 'loading' } | { state: 'error' } | { state: 'loaded'; items: RelationDatabaseCandidate[] };
type Destination = { id: string; name: string; viewId?: string };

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
  const latest = useRef({ context, database });

  latest.current = { context, database };
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [choices, setChoices] = useState<Choices>({ state: 'loading' });
  const [mode, setMode] = useState<'existing' | 'new' | 'line-items'>(initialProductDatabaseId ? 'line-items' : 'existing');
  const [selected, setSelected] = useState('');
  const [name, setName] = useState(initialName ? `${initialName} — ${t('relatedSubtables.lineItemsSuffix')}` : '');
  const [productFieldId, setProductFieldId] = useState('');
  const [productDatabaseId, setProductDatabaseId] = useState(initialProductDatabaseId || '');
  const [error, setError] = useState('');
  const [issued, setIssued] = useState<Destination | 'unconfirmed'>();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const workspaceId = context.workspaceId;

  useEffect(() => {
    let cancelled = false;
    const loadViews = latest.current.context.loadViews;

    void loadRelationDatabaseCandidates({ workspaceId, loadViews }).then(({ candidates }) => {
      if (!cancelled) setChoices({ state: 'loaded', items: candidates });
    }, () => {
      if (!cancelled) setChoices({ state: 'error' });
    });
    return () => { cancelled = true; };
  }, [workspaceId]);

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
  const disabled = busy || issued === 'unconfirmed' || (!issued && (mode === 'new' ? !name.trim() :
    mode === 'line-items' ? !name.trim() || !productDatabaseId || Boolean(replaceFieldId && productDatabaseId !== initialProductDatabaseId) || (!selectedProductRelation && !productDatabase) : !target));

  useEffect(() => {
    if (initialProductDatabaseId && !productFieldId && productDatabaseId === initialProductDatabaseId) {
      const matching = productRelations.find((field) => field.databaseId === initialProductDatabaseId);

      if (matching) { setProductFieldId(matching.id); setProductDatabaseId(matching.databaseId); }
    } else if (productRelations.length === 1 && !productDatabaseId) {
      setProductFieldId(productRelations[0].id);
      setProductDatabaseId(productRelations[0].databaseId);
    }
  }, [initialProductDatabaseId, productFieldId, productDatabaseId, productRelations]);

  async function submit() {
    if (busyRef.current || disabled || !context.loadViewMeta || !database) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    let createdId = issued && issued !== 'unconfirmed' ? issued : undefined;
    let newRequest = false;

    const assertCurrent = () => {
      const current = latest.current;

      if (!mounted.current || current.database !== database ||
        current.context.databaseDoc !== context.databaseDoc || current.context.workspaceId !== workspaceId ||
        current.context.databasePageId !== context.databasePageId || current.context.activeViewId !== context.activeViewId ||
        current.context.canWrite !== true || current.context.readOnly || current.context.dataSource?.type === 'history') {
        throw new Error('source changed');
      }
    };

    const getSource = async () => {
      const view = await context.loadViewMeta?.(context.databasePageId, undefined, { authoritative: true });

      assertCurrent();
      if (!view || view.view_id !== context.databasePageId || view.is_locked ||
          (view.access_level !== undefined && view.access_level < AccessLevel.ReadAndWrite)) {
        throw new Error('source not writable');
      }

      return view;
    };

    const loadDatabase = async (databaseId: string, preferredViewId?: string, requireWrite = false) => {
      if (!context.loadView || !context.loadViewMeta) throw new Error('Database loading is unavailable');
      const viewId = preferredViewId ?? await context.getViewIdFromDatabaseId?.(databaseId);

      if (!viewId) throw new Error('Database view is unavailable');
      const [doc, view] = await Promise.all([
        context.loadView(viewId, false, false, { databaseId, databaseMetadataOnly: true }),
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

      if (createdId) {
        destination = createdId;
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
            (parent.access_level !== undefined && parent.access_level < AccessLevel.ReadAndWrite)) {
          throw new Error('parent not writable');
        }

        newRequest = true;
        const result = await context.addPage(parent.view_id, {
          layout: ViewLayout.Grid,
          name: name.trim(),
          initial_row_count: 0,
        });

        if (!result.database_id || !result.view_id) throw new Error('creation not confirmed');
        createdId = { id: result.database_id, name: name.trim(), viewId: result.view_id };
        if (mounted.current) setIssued(createdId);
        assertCurrent();
        destination = createdId;
      } else {
        if (!target || !context.loadView) throw new Error('target missing');
        const targetDoc = await context.loadView(target.viewId, false, false, {
          databaseId: target.databaseId, databaseMetadataOnly: true,
        });

        assertCurrent();
        const loaded = targetDoc?.getMap(E.data_section).get(E.database) as YDatabase | undefined;

        if (loaded?.get(K.id) !== target.databaseId) {
          throw new Error('target not readable');
        }

        destination = { id: target.databaseId, name: target.displayView.name || t('relatedSubtables.title'), viewId: target.viewId };
      }

      if (mode === 'line-items') {
        if (!productDatabaseId || !context.loadView) throw new Error('Product database is unavailable');
        const product = await loadDatabase(productDatabaseId, productDatabase?.viewId, false);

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

          const schemaIds = {
            product: uuidv5(`${destination.id}:${selectedProductRelation?.id ?? productDatabaseId}:product`, uuidv5.URL),
            quantity: uuidv5(`${destination.id}:${selectedProductRelation?.id ?? productDatabaseId}:quantity`, uuidv5.URL),
            unitPrice: uuidv5(`${destination.id}:${selectedProductRelation?.id ?? productDatabaseId}:unit-price`, uuidv5.URL),
          };

          runDatabaseAction(targetDatabase.doc, {
            type: 'doctype.child-table.initialize',
            policy: 'skip',
          }, () => ensureChildTableSchema(targetDatabase.database, productDatabaseId, schemaIds, {
            product: t('relatedSubtables.lineItemProduct'),
            quantity: t('relatedSubtables.lineItemQuantity'),
            unitPrice: t('relatedSubtables.lineItemUnitPrice'),
          }));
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

      const fieldId = nanoid(6);

      runDatabaseAction(context.databaseDoc, { type: 'relation.create-field', fieldId, policy: 'skip' }, () => {
        if (legacyField && replaceFieldId) {
          const settingViews = database.get(K.views);

          settingViews?.forEach((view) => {
            let settings = view.get(K.field_settings);

            if (!(settings instanceof Y.Map)) {
              settings = new Y.Map();
              view.set(K.field_settings, settings);
            }

            let setting = settings.get(replaceFieldId) as Y.Map<unknown> | undefined;

            if (!setting) {
              setting = new Y.Map();
              settings.set(replaceFieldId, setting);
            }

            setting.set(K.visibility, FieldVisibility.AlwaysHidden);
          });
          // Keep the old product cell values intact while replacing their presentation.
          unmarkRelatedSubtable(legacyField);
        }

        const field = createRelationField(fieldId, { name: destination.name, database_id: destination.id });

        fields.set(fieldId, field);
        markRelatedSubtable(field, destination.id);
        addFieldToAllViews(database, fieldId);
      });
      onClose();
    } catch {
      if (mounted.current) {
        if (newRequest && !createdId) setIssued('unconfirmed');
        setError(t(createdId ? 'relatedSubtables.attachFailed'
          : newRequest ? 'relatedSubtables.createUnconfirmed' : 'relatedSubtables.setupFailed'));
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
          <DialogDescription>{t(mode === 'line-items' ? 'relatedSubtables.lineItemsAbout' : 'relatedSubtables.about')}</DialogDescription>
        </DialogHeader>
        {!issued && (
          <fieldset disabled={busy} className='flex min-w-0 flex-col gap-3'>
            <legend className='sr-only'>{t('relatedSubtables.destination')}</legend>
            <label className='flex items-center gap-2'>
              <input type='radio' name='related-subtable-mode' checked={mode === 'existing'} onChange={() => setMode('existing')} />
              {t('relatedSubtables.existing')}
            </label>
            {mode === 'existing' && (
              <select aria-label={t('relatedSubtables.destination')} value={selected} onChange={(event) => setSelected(event.target.value)}
                className='min-w-0 rounded border border-border-primary bg-background p-2'>
                <option value=''>{t(choices.state === 'error' ? 'relatedSubtables.catalogError'
                  : choices.state === 'loading' ? 'loading' : 'relatedSubtables.select')}</option>
                {items.map((item) => <option key={item.databaseId} value={item.databaseId}>
                  {item.path.join(' / ') || item.displayView.name}
                </option>)}
              </select>
            )}
            {context.addPage && (
              <>
                <label className='flex items-center gap-2'>
                  <input type='radio' name='related-subtable-mode' checked={mode === 'new'} onChange={() => setMode('new')} />
                  {t('relatedSubtables.new')}
                </label>
                <label className='flex items-center gap-2'>
                  <input type='radio' name='related-subtable-mode' checked={mode === 'line-items'}
                    onChange={() => setMode('line-items')} />
                  {t('relatedSubtables.createLineItems')}
                </label>
              </>
            )}
            {mode === 'line-items' && (
              <label className='flex flex-col gap-1'>
                <span>{t('relatedSubtables.productDatabase')}</span>
                <select aria-label={t('relatedSubtables.productDatabase')} value={productDatabaseId}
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
            {(mode === 'new' || mode === 'line-items') && (
              <Input dir='auto' value={name} maxLength={100} onChange={(event) => setName(event.target.value)}
                placeholder={t('relatedSubtables.name')} aria-label={t('relatedSubtables.name')} />
            )}
          </fieldset>
        )}
        {error && <p role='alert' className='text-sm text-text-secondary'>{error}</p>}
        <DialogFooter>
          <Button type='button' variant='outline' disabled={busy} onClick={onClose}>{t('button.cancel')}</Button>
          <Button type='button' disabled={disabled} onClick={() => void submit()}>{t(busy ? 'loading' : 'relatedSubtables.add')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
