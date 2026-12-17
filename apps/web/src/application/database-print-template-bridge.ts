import type { Template } from '@pdfme/common';

export function isTrustedPrintEditorMessage(
  event: Pick<MessageEvent, 'origin' | 'source'>,
  frame: Window | null | undefined,
  origin: string,
): boolean {
  return Boolean(frame && event.origin === origin && event.source === frame);
}

export function readDatabasePrintTemplate(value: unknown): Template | null {
  if (typeof value !== 'object' || value === null || !Array.isArray((value as Template).schemas)) return null;
  return value as Template;
}
