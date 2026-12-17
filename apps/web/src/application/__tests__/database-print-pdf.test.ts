jest.mock('@pdfme/generator', () => ({ generate: jest.fn(async () => new Uint8Array([37, 80, 68, 70, 45])) }));
jest.mock('@pdfme/schemas', () => ({
  barcodes: { qrcode: {}, code128: {} },
  ellipse: {},
  image: {},
  line: {},
  rectangle: {},
  table: { marker: 'table-plugin' },
  text: {},
}));
jest.mock('@/application/peyda-print-font', () => ({
  loadPeydaPrintFont: async () => new Uint8Array([1, 2, 3]),
  loadPeydaPrintWeights: async () => ({ medium: new Uint8Array([4]), semibold: new Uint8Array([5]), bold: new Uint8Array([6]) }),
}));

import { generate } from '@pdfme/generator';
import { createDefaultDatabasePrintTemplate } from '@/application/database-print-templates';
import { generateDatabaseRowPdf } from '@/application/database-print-pdf';
import { FieldType } from '@/application/database-yjs/database.type';

describe('database row PDF adapter', () => {
  it('passes bound row values and the Persian font to pdfme', async () => {
    const template = createDefaultDatabasePrintTemplate([
      { id: 'title', name: 'عنوان', type: FieldType.RichText },
    ]);
    const pdf = await generateDatabaseRowPdf(template, { title: 'فاکتور شماره ۱۲' });

    expect(Array.from(pdf)).toEqual([37, 80, 68, 70, 45]);
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({
      template,
      inputs: [{ af_print_page_1: '', af_label_title: 'عنوان', af_field_title: 'فاکتور شماره ۱۲' }],
      plugins: expect.objectContaining({ table: { marker: 'table-plugin' } }),
      options: expect.objectContaining({
        lang: 'ar',
        font: expect.objectContaining({
          Peyda: { data: expect.any(Uint8Array), fallback: true },
          'Peyda Medium': { data: expect.any(Uint8Array) },
          'Peyda SemiBold': { data: expect.any(Uint8Array) },
          'Peyda Bold': { data: expect.any(Uint8Array) },
        }),
      }),
    }));
  });
});
