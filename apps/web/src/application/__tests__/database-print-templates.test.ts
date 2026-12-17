import {
  buildDatabasePrintInput,
  createDefaultDatabasePrintTemplate,
  databasePrintTemplatesStorageKey,
  parseDatabasePrintTemplates,
  readDatabasePrintTemplates,
  writeDatabasePrintTemplates,
} from '@/application/database-print-templates';
import { FieldType } from '@/application/database-yjs/database.type';

describe('database print templates', () => {
  const storage = () => {
    const values = new Map<string, string>();

    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
  };

  it('scopes saved templates to the account, workspace and database', () => {
    const key = databasePrintTemplatesStorageKey('workspace', 'user-1', 'database');

    expect(key).toBeTruthy();
    expect(databasePrintTemplatesStorageKey('workspace', 'user-2', 'database')).not.toBe(key);
    expect(databasePrintTemplatesStorageKey('workspace', 'user-1', 'database-2')).not.toBe(key);
    expect(databasePrintTemplatesStorageKey('', 'user-1', 'database')).toBeNull();
  });

  it('creates stable field bindings for printable properties', () => {
    const template = createDefaultDatabasePrintTemplate([
      { id: 'title', name: 'Title', type: FieldType.RichText },
      { id: 'count', name: 'Count', type: FieldType.Number },
      { id: 'relation', name: 'Related', type: FieldType.Relation },
    ]);
    const input = buildDatabasePrintInput(template, { title: 'Invoice', count: '12', relation: 'ignored' });

    expect(template.schemas).toHaveLength(1);
    expect(input).toEqual({ af_field_title: 'Invoice', af_field_count: '12' });
    expect(template.schemas.flat().map((schema) => schema.name)).not.toContain('af_field_relation');
  });

  it('keeps row data bound when the designer uses readable schema names', () => {
    const template = createDefaultDatabasePrintTemplate(
      [{ id: 'title', name: 'Title', type: FieldType.RichText }],
      {
        pageName: (number) => `Page ${number}`,
        labelName: (field) => `Label: ${field.name}`,
        valueName: (field) => `Value: ${field.name}`,
      }
    );

    expect(template.schemas.flat().map((schema) => schema.name)).toEqual([
      'Page 1',
      'Label: Title',
      'Value: Title',
    ]);
    expect(buildDatabasePrintInput(template, { title: 'Invoice' })).toEqual({ 'Value: Title': 'Invoice' });

    const key = databasePrintTemplatesStorageKey('workspace', 'user', 'database');
    const localStorage = storage();
    const item = { id: 'template', name: 'Invoice', template, createdAt: 1, updatedAt: 2 };

    expect(writeDatabasePrintTemplates(localStorage, key, [item])).toBe(true);
    expect(buildDatabasePrintInput(readDatabasePrintTemplates(localStorage, key)[0].template, { title: 'Invoice' }))
      .toEqual({ 'Value: Title': 'Invoice' });
  });

  it('round-trips saved templates and rejects malformed or oversized input', () => {
    const localStorage = storage();
    const key = databasePrintTemplatesStorageKey('workspace', 'user', 'database');
    const item = {
      id: 'template-1',
      name: 'Invoice',
      template: createDefaultDatabasePrintTemplate([{ id: 'title', name: 'Title', type: FieldType.RichText }]),
      createdAt: 1,
      updatedAt: 2,
    };

    expect(writeDatabasePrintTemplates(localStorage, key, [item])).toBe(true);
    expect(readDatabasePrintTemplates(localStorage, key)).toEqual([item]);
    expect(parseDatabasePrintTemplates('{invalid')).toEqual([]);
    expect(parseDatabasePrintTemplates(JSON.stringify({ version: 99, templates: [item] }))).toEqual([]);
    expect(writeDatabasePrintTemplates(localStorage, null, [item])).toBe(false);

    const throwingStorage = {
      getItem: () => null,
      setItem: () => { throw new Error('quota exceeded'); },
    };

    expect(writeDatabasePrintTemplates(throwingStorage, key, [item])).toBe(false);
  });
});
