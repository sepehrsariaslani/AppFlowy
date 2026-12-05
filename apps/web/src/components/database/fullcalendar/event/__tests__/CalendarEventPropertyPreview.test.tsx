import { render, screen } from '@testing-library/react';

import { CalendarEventPropertyPreview, CalendarEventPropertyProvider } from '../CalendarEventPropertyPreview';

jest.mock('@/application/database-yjs', () => ({
  FieldType: { Number: 1, Checkbox: 5, SingleSelect: 3, MultiSelect: 4 },
  FieldVisibility: { AlwaysHidden: 2 },
  useFieldsSelector: () => [
    { fieldId: 'title', fieldType: 1, isPrimary: true },
    { fieldId: 'hidden', fieldType: 1, visibility: 2 },
    { fieldId: 'media', fieldType: 99 },
    { fieldId: 'priority', fieldType: 3 },
    { fieldId: 'budget', fieldType: 1 },
    { fieldId: 'approved', fieldType: 5 },
  ],
  useCellSelector: ({ fieldId }: { fieldId: string }) => ({ data: fieldId }),
}));
jest.mock('@/components/database/components/cell/Cell', () => ({
  Cell: ({ fieldId, readOnly }: { fieldId: string; readOnly: boolean }) => <span data-read-only={readOnly}>{fieldId}</span>,
}));

it('previews at most two already-visible supported properties, in field order and read-only', () => {
  const view = (allowed: ReadonlySet<string> | null) => (
    <CalendarEventPropertyProvider allowed={allowed}>
      <CalendarEventPropertyPreview rowId='row' />
    </CalendarEventPropertyProvider>
  );
  const { rerender } = render(view(new Set(['budget', 'priority', 'approved', 'title', 'hidden', 'media'])));

  expect(screen.getByText('priority').getAttribute('data-read-only')).toBe('true');
  expect(screen.getByText('budget').getAttribute('data-read-only')).toBe('true');
  ['title', 'hidden', 'media', 'approved'].forEach((id) => expect(screen.queryByText(id)).toBeNull());

  rerender(view(null));
  expect(screen.queryByText('priority')).toBeNull();
});
