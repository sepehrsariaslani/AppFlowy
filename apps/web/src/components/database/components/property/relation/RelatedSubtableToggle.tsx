import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldType, useDatabase, useDatabaseContext, useFieldSelector } from '@/application/database-yjs';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { runDatabaseAction } from '@/application/database-yjs/history';
import { markRelatedSubtable, readRelatedSubtable, unmarkRelatedSubtable } from '@/application/database-yjs/related-subtables';
import { AccessLevel, YjsDatabaseKey as K } from '@/application/types';
import RelatedSubtableSetup from '@/components/database/components/settings/RelatedSubtableSetup';
import { DropdownMenuItem, DropdownMenuItemTick } from '@/components/ui/dropdown-menu';


export default function RelatedSubtableToggle({ fieldId }: { fieldId: string }) {
  const { t } = useTranslation();
  const context = useDatabaseContext();
  const database = useDatabase();
  const { field } = useFieldSelector(fieldId);
  const current = useRef({ context, database, field });

  current.current = { context, database, field };
  const mounted = useRef(true);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [settingUpLineItems, setSettingUpLineItems] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const target = field && Number(field.get(K.type)) === FieldType.Relation ? parseRelationTypeOption(field).database_id : '';
  const enabled = Boolean(readRelatedSubtable(field));
  const allowed = context.canWrite === true && !context.readOnly && !context.isDashboardWidget &&
    !context.isDocumentBlock && !context.templateEditingRowId && context.dataSource?.type !== 'history';

  if (!target || !field || !allowed || !context.loadViewMeta) return null;

  async function save() {
    if (busy.current || !field || !target) return;
    busy.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const page = await context.loadViewMeta?.(context.databasePageId, undefined, { authoritative: true });
      const latest = current.current;
      const actual = latest.database?.get(K.fields)?.get(fieldId);

      if (!mounted.current || !page || page.view_id !== context.databasePageId || page.is_locked ||
          (page.access_level !== undefined && page.access_level < AccessLevel.ReadAndWrite) ||
          !actual || actual !== field || latest.field !== field || latest.database !== database ||
          latest.context.databaseDoc !== context.databaseDoc || latest.context.workspaceId !== context.workspaceId ||
          latest.context.activeViewId !== context.activeViewId || latest.context.databasePageId !== context.databasePageId ||
          latest.context.dataSource?.type === 'history' || latest.context.canWrite !== true || latest.context.readOnly ||
          latest.context.isDashboardWidget || latest.context.isDocumentBlock || latest.context.templateEditingRowId ||
          Number(actual.get(K.type)) !== FieldType.Relation || parseRelationTypeOption(actual).database_id !== target ||
          Boolean(readRelatedSubtable(actual)) !== enabled) {
        throw new Error('configuration changed');
      }

      runDatabaseAction(context.databaseDoc, { type: 'relation.update-type-option', fieldId, policy: 'skip' }, () => {
        if (enabled) unmarkRelatedSubtable(actual);
        else markRelatedSubtable(actual, target);
      });
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <>
      <DropdownMenuItem role='menuitemcheckbox' aria-checked={enabled} disabled={saving}
        onSelect={(event) => { event.preventDefault(); void save(); }}>
        <span className='flex-1'>{t('relatedSubtables.showRelation')}</span>
        {enabled && <DropdownMenuItemTick />}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={saving} onSelect={(event) => {
        event.preventDefault();
        setSettingUpLineItems(true);
      }}>
        <span className='flex-1'>{t('relatedSubtables.createLineItems')}</span>
      </DropdownMenuItem>
      {failed && <p role='alert' className='px-2 text-sm text-text-secondary'>{t('relatedSubtables.setupFailed')}</p>}
      {settingUpLineItems && <RelatedSubtableSetup
        initialProductDatabaseId={target}
        initialName={String(field.get(K.name) || t('relatedSubtables.title'))}
        replaceFieldId={fieldId}
        onClose={() => setSettingUpLineItems(false)}
      />}
    </>
  );
}
