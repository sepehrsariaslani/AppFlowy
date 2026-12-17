import { generate } from '@pdfme/generator';
import { barcodes, ellipse, image, line, rectangle, table, text } from '@pdfme/schemas';

import { buildDatabasePrintInput } from '@/application/database-print-templates';
import { loadPeydaPrintFont } from '@/application/peyda-print-font';

import type { Font, Template } from '@pdfme/common';

function printPlugins() {
  return {
    text,
    table,
    image,
    qrcode: barcodes.qrcode,
    code128: barcodes.code128,
    line,
    rectangle,
    ellipse,
  };
}

export async function generateDatabaseRowPdf(template: Template, fieldValues: Record<string, string>): Promise<Uint8Array> {
  const peyda = await loadPeydaPrintFont();
  const font: Font = {
    Peyda: { data: peyda, fallback: true },
    // pdfme's Text plugin defaults to Roboto. The alias keeps that default
    // readable for Persian content while the designer is open.
    Roboto: { data: peyda },
  };

  return generate({
    template,
    inputs: [buildDatabasePrintInput(template, fieldValues)],
    plugins: printPlugins(),
    options: { font, lang: 'ar' },
  });
}

export function createPdfObjectUrl(pdf: Uint8Array): string {
  const bytes = new Uint8Array(pdf.byteLength);

  bytes.set(pdf);
  return URL.createObjectURL(new Blob([bytes.buffer], { type: 'application/pdf' }));
}
