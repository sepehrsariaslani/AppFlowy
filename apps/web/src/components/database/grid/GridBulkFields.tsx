import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { FieldType, parseSelectOptionTypeOptions, useDatabase, useFieldsSelector, useSelectFieldOptions } from '@/application/database-yjs';
import { YjsDatabaseKey } from '@/application/types';
import { useUpdateAnyCellDispatch } from '@/application/database-yjs/dispatch/cell';
import { createDatabaseHistoryGroup } from '@/application/database-yjs/history';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export function GridBulkFields({ ids, disabled, onBusyChange }: { ids: () => string[]; disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const fields = useFieldsSelector();

  return <>{fields.map((field) => {
    if (field.isPrimary || (field.fieldType !== FieldType.SingleSelect && field.fieldType !== FieldType.Checkbox)) return null;
    return <BulkField key={field.fieldId} fieldId={field.fieldId} name={field.fieldName || ''} type={field.fieldType} ids={ids} disabled={disabled} onBusyChange={onBusyChange} />;
  })}</>;
}

function BulkField({ fieldId, name, type, ids, disabled, onBusyChange }: { fieldId: string; name: string; type: FieldType; ids: () => string[]; disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const { t } = useTranslation();
  const options = useSelectFieldOptions(fieldId);
  const database = useDatabase();
  const update = useUpdateAnyCellDispatch();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = useRef(true);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const apply = async (value: string) => {
    if (busy || disabled) return;
    const selected = ids();

    if (!selected.length) return;
    setBusy(true);
    onBusyChange(true);
    const historyGroup = createDatabaseHistoryGroup();
    let failed = 0;

    for (const [index, id] of selected.entries()) {
      if (!active.current) {
        failed += selected.length - index;
        break;
      }

      const field = database?.get(YjsDatabaseKey.fields)?.get(fieldId);

      if (!field || Number(field.get(YjsDatabaseKey.type)) !== type ||
          (type === FieldType.SingleSelect && value && !parseSelectOptionTypeOptions(field).options.some((option) => option.id === value))) {
        failed += selected.length - index;
        break;
      }

      try {
        const result = await update(id, fieldId, value, { historyGroup });

        if (result !== 'written' && result !== 'noop') failed++;
      } catch {
        failed++;
      }
    }

    if (active.current) {
      onBusyChange(false);
      setBusy(false);
      setOpen(false);
    }

    if (failed) toast.error(t('grid.rowSelection.updateFailed', { count: failed }));
    else toast.success(t('grid.rowSelection.updated', { count: selected.length }));
  };

  return (
    <Popover open={open && (!disabled || busy)} onOpenChange={setOpen}>
      <PopoverTrigger asChild><button type='button' disabled={disabled || busy} className='shrink-0 rounded px-2 py-1 text-text-primary hover:bg-fill-content-hover disabled:opacity-50'>{name}</button></PopoverTrigger>
      <PopoverContent className='w-56 p-1' align='start'>
        <div className='px-2 py-1 text-xs text-text-secondary'>{t('grid.rowSelection.setProperty')}</div>
        {(type === FieldType.Checkbox ? [{ id: 'Yes', name: t('grid.rowSelection.checked') }, { id: 'No', name: t('grid.rowSelection.unchecked') }] : options).map((option) => (
          <button key={option.id} type='button' disabled={busy} onClick={() => void apply(option.id)} className='block w-full rounded px-2 py-1 text-start text-sm hover:bg-fill-content-hover disabled:opacity-50'>{option.name}</button>
        ))}
        {type === FieldType.SingleSelect && <button type='button' disabled={busy} onClick={() => void apply('')} className='block w-full rounded px-2 py-1 text-start text-sm text-text-secondary hover:bg-fill-content-hover'>{t('grid.rowSelection.clearProperty')}</button>}
      </PopoverContent>
    </Popover>
  );
}
