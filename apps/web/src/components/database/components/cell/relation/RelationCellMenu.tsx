import { useCallback, useEffect, useState } from 'react';

import { useTranslation } from 'react-i18next';

import { RelationCell as RelationCellType } from '@/application/database-yjs/cell.type';

import { useDatabase, useDatabaseContext } from '@/application/database-yjs/context';
import { useResetInvoiceCatalogPrice, useUpdateRelationCell } from '@/application/database-yjs/dispatch/relation';
import type { RelationTypeOption } from '@/application/database-yjs/fields/relation/relation.type';
import { readInvoiceCatalogMapping } from '@/application/database-yjs/invoice-catalog-mapping';
import { normalizeRelationRowIds } from '@/application/database-yjs/relation/cell';
import { YjsDatabaseKey } from '@/application/types';
import LoadingDots from '@/components/_shared/LoadingDots';
import { notify } from '@/components/_shared/notify';
import NoDatabaseSelectedContent from '@/components/database/components/cell/relation/NoDatabaseSelectedContent';
import RelationCellMenuContent from '@/components/database/components/cell/relation/RelationCellMenuContent';
import { useRelationData } from '@/components/database/components/property/relation/useRelationData';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

function RelationCellMenu ({
  cell,
  fieldId,
  rowId,
  open,
  onOpenChange,
  existingTarget,
  subtable = false,
}: {
  cell?: RelationCellType;
  fieldId: string;
  rowId: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  existingTarget?: RelationTypeOption;
  subtable?: boolean;
}) {
  const { t } = useTranslation();
  const database = useDatabase();
  const { templateEditingRowId, canWrite, readOnly } = useDatabaseContext();
  // Y.Array mutates in place: a memo keyed by its identity leaves stale links
  // in the menu after an unlink or a concurrent edit from another session.
  const relationRowIds = normalizeRelationRowIds(cell?.data?.toArray() ?? []);

  // Delay hook activation to allow the popover to establish before data fetching
  const [hookEnabled, setHookEnabled] = useState(false);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => {
        setHookEnabled(true);
      }, 100);

      return () => clearTimeout(timer);
    } else {
      setHookEnabled(false);
    }
  }, [open]);

  // Use the enabled option to control when data fetching starts
  const {
    loading,
    relations,
    selectedView,
    setSelectedView,
    onUpdateDatabaseId,
    views,
    relatedDatabaseId,
  } = useRelationData(fieldId, { enabled: hookEnabled });

  const updateRelationCell = useUpdateRelationCell(rowId, fieldId, existingTarget);
  const resetInvoicePrice = useResetInvoiceCatalogPrice(rowId, fieldId, existingTarget);
  const [resettingPrice, setResettingPrice] = useState(false);
  const invoiceMapping = readInvoiceCatalogMapping(database?.get(YjsDatabaseKey.fields)?.get(fieldId));
  const canResetPrice = Boolean(invoiceMapping?.fields.unitPrice && relationRowIds.length === 1 &&
    canWrite === true && !readOnly && !templateEditingRowId);

  const onAddRelationRowId = useCallback((rowId: string) => {
    void updateRelationCell({ insertedRowIds: [rowId] });
  }, [updateRelationCell]);

  const onRemoveRelationRowId = useCallback((rowId: string) => {
    void updateRelationCell({ removedRowIds: [rowId] });
  }, [updateRelationCell]);

  const handleCloseMenu = useCallback(() => {
    onOpenChange?.(false);
  }, [onOpenChange]);

  // A List cell never configures or follows a different database while its
  // picker is open. The dispatch also checks the pinned option against Yjs.
  if (existingTarget && relatedDatabaseId !== existingTarget.database_id) return null;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger className={'absolute left-0 top-0 w-full h-full z-[-1]'} />
      <PopoverContent
        side="bottom"
        align="start"
        className="w-80 p-0"
        onOpenAutoFocus={subtable ? undefined : (e) => e.preventDefault()}
        onMouseDown={subtable ? undefined : (e) => e.preventDefault()}
      >
        {hookEnabled && canResetPrice && (
          <div className='border-b border-border-primary p-2'>
            <Button type='button' variant='ghost' size='sm' className='w-full justify-start' loading={resettingPrice}
              onClick={() => {
                setResettingPrice(true);
                void resetInvoicePrice().catch(() => notify.error(t('invoiceItems.catalogLoadFailed')))
                  .finally(() => setResettingPrice(false));
              }}>
              {t('invoiceItems.resetPrice')}
            </Button>
          </div>
        )}
        {/* Catalog refreshes keep the target's query and row bindings mounted.
            The content shows loading and blocks creation until they settle. */}
        {!hookEnabled || (loading && !relatedDatabaseId) ? (
          <div className="flex items-center justify-center min-h-[100px]">
            <LoadingDots />
          </div>
        ) : subtable && !relatedDatabaseId ? null : !relatedDatabaseId ? (
          // Choosing a target changes field schema and may create reciprocal
          // fields. Isolated row editors only stage cell selections.
          <fieldset disabled={!!templateEditingRowId} className='min-w-0 disabled:opacity-50'>
            <NoDatabaseSelectedContent
              loading={loading}
              views={views}
              onSelect={(view) => {
                if (templateEditingRowId) return;
                setSelectedView(view);
                const databaseId = Object.entries(relations || []).find(([, id]) => id === view.view_id)?.[0];

                if (databaseId) {
                  void onUpdateDatabaseId(databaseId);
                }
              }}
            />
          </fieldset>
        ) : (
          <RelationCellMenuContent
            relationRowIds={relationRowIds}
            selectedView={selectedView}
            relatedDatabaseId={relatedDatabaseId}
            loading={loading}
            existingRowsOnly={Boolean(existingTarget)}
            linkScope={JSON.stringify([rowId, fieldId])}
            onAddRelationRowId={onAddRelationRowId}
            onRemoveRelationRowId={onRemoveRelationRowId}
            onClose={handleCloseMenu}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

export default RelationCellMenu;
