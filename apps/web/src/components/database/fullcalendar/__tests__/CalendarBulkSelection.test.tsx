import { fireEvent, render, screen } from '@testing-library/react';

import { CalendarBulkToolbar, CalendarSelectionCard, useCalendarBulkSelection } from '../CalendarBulkSelection';

jest.mock('@/components/database/grid/GridBulkFields', () => ({
  GridBulkFields: ({ ids }: { ids: () => string[] }) => <output data-testid='selected-rows'>{ids().join(',')}</output>,
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const rows = new Set(['task', 'other']);

function TestCalendar({ writable = true, scope = 'month', rowIds = rows }: { writable?: boolean; scope?: string; rowIds?: ReadonlySet<string> }) {
  const mode = useCalendarBulkSelection({ canSelect: writable, scope, rowIds });

  return (
    <>
      <CalendarBulkToolbar canSelect={writable} mode={mode} />
      <button type='button' onClick={() => mode.changeRange('next')}>Next range</button>
      {mode.active && (
        <>
          <CalendarSelectionCard rowId='task' title='Morning task' selection={mode.selection} busy={mode.busy} />
          <CalendarSelectionCard rowId='task' title='Same task' selection={mode.selection} busy={mode.busy} />
          <CalendarSelectionCard rowId='other' title='Other task' selection={mode.selection} busy={mode.busy} />
        </>
      )}
    </>
  );
}

it('deduplicates event segments, removes missing rows, and clears on range change', () => {
  const { rerender } = render(<TestCalendar />);
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.begin' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Morning task' }));
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Same task' }).checked).toBe(true);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Other task' }));
  expect(screen.getByTestId('selected-rows').textContent).toBe('task,other');

  rerender(<TestCalendar rowIds={new Set(['other'])} />);
  expect(screen.getByTestId('selected-rows').textContent).toBe('other');
  fireEvent.click(screen.getByRole('button', { name: 'Next range' }));
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(screen.queryByTestId('selected-rows')).toBeNull();
});

it('stops selection when changing view or losing write access', () => {
  const { rerender } = render(<TestCalendar />);
  const begin = () => fireEvent.click(screen.getByRole('button', { name: 'grid.rowSelection.begin' }));

  begin();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Morning task' }));
  rerender(<TestCalendar scope='week' />);
  expect(screen.queryByTestId('selected-rows')).toBeNull();
  begin();
  rerender(<TestCalendar scope='week' writable={false} />);
  expect(screen.queryByTestId('calendar-bulk-toolbar')).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
});
