import { createDatabasePrintPreset, createPrintPresetSample, matchPrintPresetFields } from '@/application/database-print-presets';
import { buildDatabasePrintInput, readDatabasePrintSubtableBinding } from '@/application/database-print-templates';
import { FieldType } from '@/application/database-yjs/database.type';

const labels = { salesInvoice: 'فاکتور فروش', purchaseInvoice: 'فاکتور خرید', quotation: 'پیش‌فاکتور', receipt: 'رسید',
  number: 'شماره', date: 'تاریخ', customer: 'مشتری', address: 'نشانی', total: 'جمع کل', notes: 'توضیحات',
  item: 'کالا', quantity: 'تعداد', price: 'قیمت', amount: 'مبلغ', sample_number: '۱۲', sample_item: 'نمونه' };

it('matches only unambiguous fields with compatible types', () => {
  expect(matchPrintPresetFields([
    { id: 'n', name: 'شماره', type: FieldType.RichText },
    { id: 'd', name: 'تاريخ', type: FieldType.DateTime },
    { id: 'a', name: 'آدرس', type: FieldType.RichText },
    { id: 'b', name: 'نشانی', type: FieldType.RichText },
    { id: 't', name: 'جمع کل', type: FieldType.Number },
  ])).toEqual({ number: 'n', date: 'd', total: 't' });
});

it('binds real fields and related columns without saving example data', () => {
  const template = createDatabasePrintPreset('salesInvoice', { ...labels, party: 'مشتری' }, { number: 'invoice-id', total: 'total-id' }, {
    relationFieldId: 'lines', name: 'اقلام', targetName: 'کالاها',
    fields: [{ id: 'product', name: 'کالا', source: 'database' }, { id: 'qty', name: 'تعداد', source: 'local' }],
  });
  const table = template.schemas[0].find((schema) => schema.name === 'invoice_items');
  expect(table && readDatabasePrintSubtableBinding(table)).toEqual({ relationFieldId: 'lines', columns: [
    { fieldId: 'product', source: 'database' }, { fieldId: 'qty', source: 'local' },
  ] });
  const input = buildDatabasePrintInput(template, { 'invoice-id': '۱۲۳', 'total-id': '۵۰۰' });
  expect(input.value_number).toBe('۱۲۳');
  expect(input.value_total).toBe('۵۰۰');
  expect(JSON.stringify(template)).not.toContain('نمونه');
  expect(createDatabasePrintPreset('receipt', labels).schemas[0].some((schema) => schema.type === 'table')).toBe(false);
});

it('keeps sample values separate from the editable preset', () => {
  const sample = createPrintPresetSample('salesInvoice', { ...labels, party: 'مشتری' });
  expect(buildDatabasePrintInput(sample.template, sample.values).value_number).toBe('۱۲');
  expect(JSON.stringify(createDatabasePrintPreset('salesInvoice', labels))).not.toContain('۱۲');
});
