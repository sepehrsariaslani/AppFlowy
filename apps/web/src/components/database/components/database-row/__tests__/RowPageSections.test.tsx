import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import { RowPeekNavigationContext } from '@/components/database/row-peek/RowPeekNavigation';
import { RowPageSections } from '../RowPageSections';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function Draft() {
  const [value, setValue] = useState('');

  return <input aria-label='draft' value={value} onChange={(event) => setValue(event.target.value)} />;
}

it('switches temporary tabs without unmounting the content draft', async () => {
  render(
    <RowPageSections properties={<span>property value</span>} discussion={<span>discussion</span>} content={<Draft />} />
  );
  fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'نوشته آزمایشی' } });
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowPage.temporaryTabs' }));
  expect(await screen.findByRole('tab', { name: 'grid.rowPage.contentTab', selected: true })).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'grid.rowPage.propertiesTab' }));
  await waitFor(() =>
    expect(screen.getByRole('tab', { name: 'grid.rowPage.propertiesTab' }).getAttribute('aria-selected')).toBe('true')
  );
  expect(screen.getByLabelText('draft', { hidden: true }).value).toBe('نوشته آزمایشی');
  fireEvent.keyDown(screen.getByRole('tab', { name: 'grid.rowPage.propertiesTab' }), { key: 'ArrowLeft' });
  await waitFor(() =>
    expect(screen.getByRole('tab', { name: 'grid.rowPage.contentTab' }).getAttribute('aria-selected')).toBe('true')
  );
  expect(screen.getByLabelText('draft').value).toBe('نوشته آزمایشی');
});

it('does not switch when a pending editor refuses navigation', async () => {
  const navigation = { prepare: jest.fn().mockResolvedValue(false), register: jest.fn(), trackFocusedEditor: jest.fn() };

  render(
    <RowPeekNavigationContext.Provider value={navigation}>
      <RowPageSections properties='properties' discussion='discussion' content='content' />
    </RowPeekNavigationContext.Provider>
  );
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowPage.temporaryTabs' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByRole('tablist')).toBeNull();
  expect(navigation.prepare).toHaveBeenCalledTimes(1);
});
