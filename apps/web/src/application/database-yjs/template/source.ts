import type { RowId, YDatabase } from '@/application/types';

import type { Map as YMap } from 'yjs';
import type { DatabaseRowTemplate } from './types';

const PREFIX = 'hambaftTemplateSourceV1:';

export interface TemplateSource {
  templateId: string;
  name: string;
}

function parseSource(value: unknown): TemplateSource | undefined {
  if (typeof value !== 'string' || value.length > 2048) return;
  try {
    const source = JSON.parse(value) as Partial<TemplateSource> | null;

    if (source && typeof source.templateId === 'string' && source.templateId &&
        typeof source.name === 'string' && source.name.trim()) return source as TemplateSource;
  } catch {
    // Unknown or damaged metadata must never match a template.
  }
}

/** Separate keys allow concurrent row creations to merge without replacing a shared list. */
export function writeTemplateSource(database: YDatabase, rowId: RowId, template: Pick<DatabaseRowTemplate, 'templateId' | 'name'>) {
  if (!rowId || !template.templateId || !template.name.trim()) throw new Error('Invalid template source');
  (database as YMap<unknown>).set(
    PREFIX + rowId,
    JSON.stringify({ templateId: template.templateId, name: template.name })
  );
}

export function readTemplateSources(database: YDatabase): Map<RowId, TemplateSource> {
  const sources = new Map<RowId, TemplateSource>();

  (database as YMap<unknown>).forEach((value, key) => {
    if (!key.startsWith(PREFIX) || key.length === PREFIX.length) return;
    const source = parseSource(value);

    if (source) sources.set(key.slice(PREFIX.length), source);
  });
  return sources;
}

export function templateSourceRowIds(database: YDatabase, templateId: string): RowId[] {
  return [...readTemplateSources(database)].filter(([, source]) => source.templateId === templateId)
    .map(([rowId]) => rowId).sort();
}
