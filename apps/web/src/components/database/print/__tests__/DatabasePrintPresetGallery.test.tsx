import { fireEvent, render, screen } from '@testing-library/react';

import { FieldType } from '@/application/database-yjs/database.type';
import DatabasePrintPresetGallery from '@/components/database/print/DatabasePrintPresetGallery';

jest.mock('react-i18next', () => { const t = (key: string) => key;

 return { useTranslation: () => ({ t }) }; });

it('previews the selected default and opens a template bound to the selected field', () => {
  const onUse = jest.fn();

  render(<DatabasePrintPresetGallery fields={[{ id: 'number', name: 'شماره', type: FieldType.RichText }]}
    subtables={[]} disabled={false} onUse={onUse} />);
  expect(screen.getByRole('img', { name: 'databasePrint.presets.labels.salesInvoice' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'databasePrint.presets.labels.purchaseInvoice' }));
  expect(screen.getByRole('img', { name: 'databasePrint.presets.labels.purchaseInvoice' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'databasePrint.presets.use' }));
  expect(onUse).toHaveBeenCalledWith('databasePrint.presets.labels.purchaseInvoice', expect.objectContaining({
    schemas: [expect.arrayContaining([expect.objectContaining({ name: 'value_number', appflowyFieldId: 'number' })])],
  }));
});

it('does not allow using a preset when storage is unavailable', () => {
  render(<DatabasePrintPresetGallery fields={[]} subtables={[]} disabled onUse={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'databasePrint.presets.use' })).toHaveProperty('disabled', true);
});
