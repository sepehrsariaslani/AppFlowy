import { createContext, type ReactNode, useContext, useMemo } from 'react';

import { useCellSelector, useFieldsSelector } from '@/application/database-yjs';
import { FieldType, FieldVisibility } from '@/application/database-yjs/database.type';
import { Cell } from '@/components/database/components/cell/Cell';

const SUPPORTED_TYPES: readonly FieldType[] = [FieldType.Number, FieldType.Checkbox, FieldType.SingleSelect, FieldType.MultiSelect];
const NO_FIELDS: readonly string[] = [];
const CalendarPreviewFields = createContext<readonly string[]>(NO_FIELDS);

export function CalendarEventPropertyProvider({ allowed, children }: { allowed: ReadonlySet<string> | null; children: ReactNode }) {
  const fields = useFieldsSelector();
  const ids = useMemo(() => !allowed?.size ? NO_FIELDS : fields.filter((field) =>
    !field.isPrimary && field.visibility !== FieldVisibility.AlwaysHidden &&
    allowed.has(field.fieldId) && SUPPORTED_TYPES.includes(field.fieldType)
  ).slice(0, 2).map(({ fieldId }) => fieldId), [allowed, fields]);

  return <CalendarPreviewFields.Provider value={ids}>{children}</CalendarPreviewFields.Provider>;
}

function PreviewField({ fieldId, rowId }: { fieldId: string; rowId: string }) {
  const cell = useCellSelector({ fieldId, rowId });

  if (!cell || cell.data === undefined || cell.data === null || cell.data === '') return null;

  return (
    <div className='max-h-5 min-w-0 max-w-full overflow-hidden'>
      <Cell cell={cell} fieldId={fieldId} readOnly rowId={rowId} wrap={false} />
    </div>
  );
}

export function CalendarEventPropertyPreview({ rowId }: { rowId: string }) {
  const ids = useContext(CalendarPreviewFields);

  if (!ids.length) return null;
  return (
    <div className='pointer-events-none flex max-h-5 min-w-0 shrink-0 gap-1 overflow-hidden'>
      {ids.map((fieldId) => <PreviewField fieldId={fieldId} key={fieldId} rowId={rowId} />)}
    </div>
  );
}
