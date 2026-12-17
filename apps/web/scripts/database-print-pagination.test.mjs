import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import { generate } from '@pdfme/generator';
import { image, rectangle, table, text } from '@pdfme/schemas';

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

test('generates a PDF containing a colored table, shape and embedded image', async () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0y8AAAAASUVORK5CYII=';
  const tableSchema = {
    ...table.propPanel.defaultSchema, name: 'table', position: { x: 10, y: 70 },
    headStyles: { ...table.propPanel.defaultSchema.headStyles, backgroundColor: '#112233', fontColor: '#ffffff' },
    bodyStyles: { ...table.propPanel.defaultSchema.bodyStyles, backgroundColor: '#ffeecc', borderColor: '#aa4400' },
  };
  const shape = { ...rectangle.propPanel.defaultSchema, name: 'shape', position: { x: 10, y: 10 }, color: '#ff0000', borderColor: '#0000ff', borderWidth: 1 };
  const picture = { ...image.propPanel.defaultSchema, name: 'logo', position: { x: 80, y: 10 }, content: tinyPng };
  const template = { basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] }, schemas: [[shape, picture, tableSchema]] };
  const pdf = await generate({ template, inputs: [{ logo: tinyPng, table: JSON.stringify([['A', 'B', 'C']]) }], plugins: { image, rectangle, table } });

  assert.equal((await PDFDocument.load(pdf)).getPageCount(), 1);
});
