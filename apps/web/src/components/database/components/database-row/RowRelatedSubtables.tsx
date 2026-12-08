import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  FieldType,
  useCellSelector,
  useDatabaseContext,
  useDatabaseSelector,
  useFieldSelector,
  useIsRowLoaded,
} from '@/application/database-yjs';
import type { RelationCell } from '@/application/database-yjs/cell.type';
import {
  filterRelatedSubtableIds,
  getRelatedSubtableSnapshot,
  readRelatedSubtable,
} from '@/application/database-yjs/related-subtables';
import { YjsDatabaseKey as K } from '@/application/types';
import RelationCellMenu from '@/components/database/components/cell/relation/RelationCellMenu';
import RelationItems from '@/components/database/components/cell/relation/RelationItems';
import { Button } from '@/components/ui/button';

const EMPTY_RELATION_CELL: RelationCell = {
  fieldType: FieldType.Relation,
  data: undefined as unknown as RelationCell['data'],
  createdAt: 0,
  lastModified: 0,
};

function LinkedRows({ rowId, fieldId }: { rowId: string; fieldId: string }) {
  const { t } = useTranslation();
  const context = useDatabaseContext();
  const loaded = useIsRowLoaded(rowId);
  const cell = useCellSelector({ rowId, fieldId }) as RelationCell | undefined;
  const [adding, setAdding] = useState(false);
  const canAdd = loaded && context.canWrite === true && !context.readOnly && Boolean(context.createRow);
  const relationCell = cell ?? EMPTY_RELATION_CELL;

  return (
    <div className='mt-2 min-w-0'>
      {!loaded ? (
        <p role='status'>{t('loading')}</p>
      ) : (
        <>
          <RelationItems cell={relationCell} fieldId={fieldId} wrap subtable />
          {canAdd && (
            <div className='relative mt-2 w-fit'>
              <Button type='button' size='sm' variant='outline' onClick={() => setAdding(true)}>
                {t('relatedSubtables.addRow')}
              </Button>
              {adding && (
                <RelationCellMenu
                  cell={cell}
                  fieldId={fieldId}
                  rowId={rowId}
                  open={adding}
                  onOpenChange={setAdding}
                  subtable
                />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function RelatedSubtableSection({
  rowId,
  fieldId,
  display = 'disclosure',
}: {
  rowId: string;
  fieldId: string;
  display?: 'disclosure' | 'tab' | 'inline';
}) {
  const { t } = useTranslation();
  const { field } = useFieldSelector(fieldId);
  const target = readRelatedSubtable(field);
  const [opened, setOpened] = useState(false);

  if (!target) return null;

  const name = field?.get(K.name) || t('relatedSubtables.title');

  if (display === 'tab' || display === 'inline') {
    return (
      <section className='min-w-0' aria-label={name} data-testid={`row-related-subtable-tab-${fieldId}`}>
        <h2 className={display === 'tab' ? 'sr-only' : 'mb-2 text-lg font-semibold'}>
          <bdi>{name}</bdi>
        </h2>
        <LinkedRows key={JSON.stringify([rowId, target])} rowId={rowId} fieldId={fieldId} />
      </section>
    );
  }

  return (
    <details
      className='mx-2 my-2 min-w-0 rounded-lg border border-border-primary p-3'
      onToggle={(event) => setOpened(event.currentTarget.open)}
    >
      <summary className='cursor-pointer break-words font-medium'>
        <bdi>{name}</bdi>
        <span className='ms-2 text-sm text-text-secondary'>{t('relatedSubtables.title')}</span>
      </summary>
      {opened && <LinkedRows key={JSON.stringify([rowId, target])} rowId={rowId} fieldId={fieldId} />}
    </details>
  );
}

export function RowRelatedSubtableTab({ rowId, fieldId }: { rowId: string; fieldId: string }) {
  return <RelatedSubtableSection rowId={rowId} fieldId={fieldId} display='tab' />;
}

export default function RowRelatedSubtables({ rowId, fieldIds }: { rowId: string; fieldIds?: string[] }) {
  const context = useDatabaseContext();
  const snapshot = useDatabaseSelector(getRelatedSubtableSnapshot);
  const label = useId();
  const { t } = useTranslation();
  const ids = filterRelatedSubtableIds(JSON.parse(snapshot) as string[], fieldIds);

  if (
    !ids.length ||
    context.dataSource?.type === 'history' ||
    context.templateEditingRowId ||
    context.isDashboardWidget ||
    !context.workspaceId ||
    !context.getViewIdFromDatabaseId
  )
    return null;

  return (
    <section aria-labelledby={label} data-testid='row-related-subtables'>
      <h2 id={label} className='sr-only'>
        {t('relatedSubtables.title')}
      </h2>
      {ids.map((fieldId) => (
        <RelatedSubtableSection key={fieldId} fieldId={fieldId} rowId={rowId} display='inline' />
      ))}
    </section>
  );
}
