import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { nanoid } from 'nanoid';

import { useDatabase, useDatabaseContext } from '@/application/database-yjs';
import { addFieldToAllViews } from '@/application/database-yjs/dispatch/relation';
import { createRelationField } from '@/application/database-yjs/fields/relation/utils';
import { runDatabaseAction } from '@/application/database-yjs/history';
import { markRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { AccessLevel, ViewLayout, type YDatabase, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';
import { isDatabaseContainer } from '@/application/view-utils';
import { loadRelationDatabaseCandidates, type RelationDatabaseCandidate } from '@/components/database/components/property/relation/relationDatabaseCandidates';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

type Choices = { state: 'loading' } | { state: 'error' } | { state: 'loaded'; items: RelationDatabaseCandidate[] };
type Destination = { id: string; name: string };

export default function RelatedSubtableSetup({ onClose }: { onClose: () => void }) {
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
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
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
  const disabled = busy || issued === 'unconfirmed' || (!issued && (mode === 'new' ? !name.trim() : !target));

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

    try {
      assertCurrent();
      const host = await getSource();
      let destination: Destination;
      if (createdId) {
        destination = createdId;
      } else if (mode === 'new') {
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
        const result = await context.addPage(parent.view_id, { layout: ViewLayout.Grid, name: name.trim() });
        if (!result.database_id || !result.view_id) throw new Error('creation not confirmed');
        createdId = { id: result.database_id, name: name.trim() };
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
        destination = { id: target.databaseId, name: target.displayView.name || t('relatedSubtables.title') };
      }

      await getSource();
      const fields = database.get(K.fields);
      if (!fields || destination.id === sourceId) throw new Error('unexpected destination');
      const fieldId = nanoid(6);
      runDatabaseAction(context.databaseDoc, { type: 'relation.create-field', fieldId, policy: 'skip' }, () => {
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
          <DialogDescription>{t('relatedSubtables.about')}</DialogDescription>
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
              <label className='flex items-center gap-2'>
                <input type='radio' name='related-subtable-mode' checked={mode === 'new'} onChange={() => setMode('new')} />
                {t('relatedSubtables.new')}
              </label>
            )}
            {mode === 'new' && <Input dir='auto' value={name} maxLength={100} onChange={(event) => setName(event.target.value)}
              placeholder={t('relatedSubtables.name')} aria-label={t('relatedSubtables.name')} />}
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
