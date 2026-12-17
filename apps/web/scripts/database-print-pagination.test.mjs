import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import { generate } from '@pdfme/generator';
import { table, text } from '@pdfme/schemas';

const require = createRequire(import.meta.resolve('@pdfme/generator'));
const { PDFDocument } = require('@pdfme/pdf-lib');

test('a long table continues onto further pages and retains the following page', async () => {
  const schema = {
    ...table.propPanel.defaultSchema,
    name: 'items',
    position: { x: 12, y: 15 },
    width: 180,
    repeatHead: true,
  };
  const template = {
    basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] },
    schemas: [[schema], [{ ...text.propPanel.defaultSchema, name: 'following', content: 'Following page', position: { x: 20, y: 20 } }]],
  };
  const rows = Array.from({ length: 80 }, (_, index) => [`Item ${index}`, 'City', 'Description']);
  const pdf = await generate({ template, inputs: [{ items: JSON.stringify(rows) }], plugins: { table, text } });
  const document = await PDFDocument.load(pdf);
  const tableOnly = await generate({ template: { ...template, schemas: [template.schemas[0]] }, inputs: [{ items: JSON.stringify(rows) }], plugins: { table, text } });
  const tableDocument = await PDFDocument.load(tableOnly);

  assert.ok(tableDocument.getPageCount() > 1);
  assert.equal(document.getPageCount(), tableDocument.getPageCount() + 1);
});
