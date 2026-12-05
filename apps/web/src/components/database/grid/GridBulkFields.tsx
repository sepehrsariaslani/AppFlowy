import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { FieldType, parseSelectOptionTypeOptions, useDatabase, useDatabaseContext, useFieldsSelector, useReadOnly, useSelectFieldOptions } from '@/application/database-yjs';
import { YjsDatabaseKey } from '@/application/types';
import { useUpdateAnyCellDispatch } from '@/application/database-yjs/dispatch/cell';
import { createDatabaseHistoryGroup } from '@/application/database-yjs/history';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

import { GRID_BULK_EDIT_MAX_ROWS } from './grid-bulk-limits';
import { parseGridBulkNumber } from './grid-bulk-number';
import { parseGridBulkUrl } from './grid-bulk-url';

export function GridBulkFields({ ids, disabled, onBusyChange }: { ids: () => string[]; disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const fields = useFieldsSelector();

  return <>{fields.map((field) => {
    if (field.isPrimary || ![FieldType.SingleSelect, FieldType.MultiSelect, FieldType.Checkbox, FieldType.Number, FieldType.URL].includes(field.fieldType)) return null;
    return <BulkField key={field.fieldId} fieldId={field.fieldId} name={field.fieldName || ''} type={field.fieldType} ids={ids} disabled={disabled} onBusyChange={onBusyChange} />;
  })}</>;
}

function BulkField({ fieldId, name, type, ids, disabled, onBusyChange }: { fieldId: string; name: string; type: FieldType; ids: () => string[]; disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const { t } = useTranslation();
  const isNumber = type === FieldType.Number;
  const isUrl = type === FieldType.URL;
  const parseValue = isNumber ? parseGridBulkNumber : isUrl ? parseGridBulkUrl : undefined;
  const options = useSelectFieldOptions(type === FieldType.SingleSelect || type === FieldType.MultiSelect ? fieldId : '');
  const database = useDatabase();
  const { activeViewId, canWrite, dataSource, databaseDoc } = useDatabaseContext();
  const readOnly = useReadOnly() || canWrite === false || dataSource?.type === 'history';
  const sourceId = dataSource?.id;
  const current = useRef({ activeViewId, databaseDoc, sourceId, readOnly, ids });
  current.current = { activeViewId, databaseDoc, sourceId, readOnly, ids };
  const multi = type === FieldType.MultiSelect;
  const [scalarInput, setScalarInput] = useState('');
  const scalarValue = parseValue?.(scalarInput) ?? null;
  const [operation, setOperation] = useState<'replace' | 'add' | 'remove'>('replace');
  const [selectedOptions, setSelectedOptions] = useState<ReadonlySet<string>>(() => new Set());
  const update = useUpdateAnyCellDispatch();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const running = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const apply = async (input: string | readonly string[], patch?: 'add' | 'remove') => {
    if (running.current || disabled || readOnly) return;
    const selected = ids();

    if (!selected.length || selected.length > GRID_BULK_EDIT_MAX_ROWS) return;
    const expectedIds = new Set(selected);
    const optionIds = typeof input === 'string' ? (input ? [input] : []) : input;
    if (patch && (!multi || !optionIds.length)) return;
    const value = optionIds.join(',');
    if (parseValue && value !== '' && parseValue(value) === null) return;
    const shouldWrite = () => {
      const updated = current.current;
      const field = database?.get(YjsDatabaseKey.fields)?.get(fieldId);

      if (!active.current || updated.readOnly || updated.activeViewId !== activeViewId ||
          updated.databaseDoc !== databaseDoc || updated.sourceId !== sourceId || !field || Number(field.get(YjsDatabaseKey.type)) !== type) return false;

      const latestIds = updated.ids();

      if (latestIds.length !== expectedIds.size || latestIds.some((id) => !expectedIds.has(id))) return false;
      if (type === FieldType.Checkbox) return value === 'Yes' || value === 'No';
      if (parseValue) return true;

      const options = parseSelectOptionTypeOptions(field).options;

      return Array.isArray(options) && optionIds.every((id) => id !== '' && !id.includes(',') && options.some((option) => option?.id === id));
    };

    running.current = true;
    setBusy(true);
    onBusyChange(true);
    const historyGroup = createDatabaseHistoryGroup();
    let failed = 0;

    for (const [index, id] of selected.entries()) {
      if (!shouldWrite()) {
        failed += selected.length - index;
        break;
      }

      try {
        const result = await update(id, fieldId, value, { historyGroup, shouldWrite, ...(patch ? { multiSelectPatch: patch } : {}) });

        if (result !== 'written' && result !== 'noop') failed++;
      } catch {
        failed++;
      }
    }

    running.current = false;
    onBusyChange(false);
    if (active.current) {
      setBusy(false);
      setOpen(false);
      setSelectedOptions(new Set());
      setOperation('replace');
      setScalarInput('');
    }

    if (failed) toast.error(t('grid.rowSelection.updateFailed', { count: failed }));
    else toast.success(t('grid.rowSelection.updated', { count: selected.length }));
  };

  return (
    <Popover open={open && (!disabled || busy)} onOpenChange={(value) => {
      setOpen(value);
      if (!value) {
        setSelectedOptions(new Set());
        setOperation('replace');
        setScalarInput('');
      }
    }}>
      <PopoverTrigger asChild><button type='button' disabled={disabled || busy || readOnly} className='shrink-0 rounded px-2 py-1 text-text-primary hover:bg-fill-content-hover disabled:opacity-50'>{name}</button></PopoverTrigger>
      <PopoverContent className='w-56 p-1' align='start'>
        <div className='px-2 py-1 text-xs text-text-secondary'>{t('grid.rowSelection.setProperty')}</div>
        {parseValue ? (
          <>
            <label className='flex flex-col gap-1 px-2 py-1 text-xs text-text-secondary'>
              {t(isNumber ? 'grid.rowSelection.numberValue' : 'grid.rowSelection.urlValue')}
              <input
                aria-invalid={Boolean(scalarInput.trim() && scalarValue === null)}
                className='rounded border border-border-primary bg-surface-primary p-1 text-text-primary'
                dir='ltr'
                disabled={busy}
                inputMode={isNumber ? 'decimal' : 'url'}
                onChange={(event) => setScalarInput(event.currentTarget.value)}
                type='text'
                value={scalarInput}
              />
            </label>
            {scalarInput.trim() && scalarValue === null ? (
              <p className='px-2 text-xs text-text-error' role='status'>{t(isNumber ? 'grid.rowSelection.invalidNumber' : 'grid.rowSelection.invalidUrl')}</p>
            ) : null}
            <button
              className='block w-full rounded px-2 py-1 text-start text-sm hover:bg-fill-content-hover disabled:opacity-50'
              disabled={busy || scalarValue === null}
              onClick={() => { if (scalarValue !== null) void apply(scalarValue); }}
              type='button'
            >
              {t('button.apply')}
            </button>
          </>
        ) : multi ? (
          <>
            <label className='flex flex-col gap-1 px-2 py-1 text-xs text-text-secondary'>
              {t('grid.rowSelection.multiOperation')}
              <select
                className='rounded border border-border-primary bg-surface-primary p-1 text-text-primary'
                disabled={busy}
                onChange={(event) => {
                  const value = event.currentTarget.value;

                  if (value === 'replace' || value === 'add' || value === 'remove') setOperation(value);
                }}
                value={operation}
              >
                <option value='replace'>{t('grid.rowSelection.multiReplace')}</option>
                <option value='add'>{t('grid.rowSelection.multiAdd')}</option>
                <option value='remove'>{t('grid.rowSelection.multiRemove')}</option>
              </select>
            </label>
            {operation === 'replace' ? <p className='px-2 py-1 text-xs text-text-secondary'>{t('grid.rowSelection.replaceMultiOptions')}</p> : null}
            <div className='max-h-48 overflow-y-auto'>
              {options.map((option) => (
                <label className='flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-fill-content-hover' key={option.id}>
                  <input
                    checked={selectedOptions.has(option.id)}
                    disabled={busy}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;

                      setSelectedOptions((current) => {
                        const next = new Set(current);

                        if (checked) next.add(option.id);
                        else next.delete(option.id);
                        return next;
                      });
                    }}
                    type='checkbox'
                  />
                  {option.name}
                </label>
              ))}
            </div>
            <button type='button' disabled={busy || !selectedOptions.size} onClick={() => void apply([...selectedOptions], operation === 'replace' ? undefined : operation)} className='block w-full rounded px-2 py-1 text-start text-sm hover:bg-fill-content-hover disabled:opacity-50'>{t('button.apply')}</button>
          </>
        ) : (
          (type === FieldType.Checkbox ? [{ id: 'Yes', name: t('grid.rowSelection.checked') }, { id: 'No', name: t('grid.rowSelection.unchecked') }] : options).map((option) => (
          <button key={option.id} type='button' disabled={busy} onClick={() => void apply(option.id)} className='block w-full rounded px-2 py-1 text-start text-sm hover:bg-fill-content-hover disabled:opacity-50'>{option.name}</button>
          ))
        )}
        {type !== FieldType.Checkbox && (!multi || operation === 'replace') && <button type='button' disabled={busy} onClick={() => void apply('')} className='block w-full rounded px-2 py-1 text-start text-sm text-text-secondary hover:bg-fill-content-hover'>{t('grid.rowSelection.clearProperty')}</button>}
      </PopoverContent>
    </Popover>
  );
}
