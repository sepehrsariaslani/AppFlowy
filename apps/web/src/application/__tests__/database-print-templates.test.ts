import {
  buildDatabasePrintInput,
  createDefaultDatabasePrintTemplate,
  databasePrintDatabaseDescriptionKey,
  databasePrintFieldDescriptionKey,
  databasePrintRelatedFieldDescriptionKey,
  databasePrintSubtableInputKey,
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
    expect(input).toEqual({ af_print_page_1: '', af_label_title: 'Title', af_field_title: 'Invoice', af_label_count: 'Count', af_field_count: '12' });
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
    expect(buildDatabasePrintInput(template, { title: 'Invoice' })).toEqual({ 'Page 1': '', 'Label: Title': 'Title', 'Value: Title': 'Invoice' });

    const key = databasePrintTemplatesStorageKey('workspace', 'user', 'database');
    const localStorage = storage();
    const item = { id: 'template', name: 'Invoice', template, createdAt: 1, updatedAt: 2 };

    expect(writeDatabasePrintTemplates(localStorage, key, [item])).toBe(true);
    expect(buildDatabasePrintInput(readDatabasePrintTemplates(localStorage, key)[0].template, { title: 'Invoice' }))
      .toEqual({ 'Page 1': '', 'Label: Title': 'Title', 'Value: Title': 'Invoice' });
  });

  it('binds descriptions and selected subtable columns to their current PDF inputs', () => {
    const template = {
      basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] },
      schemas: [[
        { name: 'field-description', type: 'text', position: { x: 10, y: 10 }, width: 50, height: 10, appflowyDescriptionFieldId: 'name' },
        { name: 'database-description', type: 'text', position: { x: 10, y: 24 }, width: 50, height: 10, appflowyDatabaseDescription: true },
        {
          name: 'related-description',
          type: 'text',
          position: { x: 10, y: 38 },
          width: 50,
          height: 10,
          appflowyRelatedDescription: { relationFieldId: 'items', fieldId: 'price' },
        },
        {
          name: 'items-table',
          type: 'table',
          position: { x: 10, y: 52 },
          width: 180,
          height: 40,
          content: '[]',
          appflowySubtableBinding: {
            relationFieldId: 'items',
            columns: [
              { fieldId: 'title', source: 'database' },
              { fieldId: 'note', source: 'local' },
            ],
          },
        },
      ]],
    } as unknown as import('@pdfme/common').Template;
    const fieldValues = {
      [databasePrintFieldDescriptionKey('name')]: 'Customer name',
      [databasePrintDatabaseDescriptionKey()]: 'Orders database',
      [databasePrintRelatedFieldDescriptionKey('items', 'price')]: 'Unit price',
      [databasePrintSubtableInputKey('items')]: JSON.stringify([['Notebook', 'Priority']]),
    };

    expect(buildDatabasePrintInput(template, fieldValues)).toEqual({
      'field-description': 'Customer name',
      'database-description': 'Orders database',
      'related-description': 'Unit price',
      'items-table': '[["Notebook","Priority"]]',
    });
  });

  it('includes static text and manual table content without replacing bound row values', () => {
    const template = {
      basePdf: { width: 210, height: 297, padding: [12, 12, 12, 12] },
      schemas: [[
        { name: 'label', type: 'text', position: { x: 10, y: 10 }, width: 40, height: 10, content: 'نوع:' },
        { name: 'value', type: 'text', position: { x: 55, y: 10 }, width: 40, height: 10, content: 'نوع', appflowyFieldId: 'type' },
        { name: 'manual', type: 'table', position: { x: 10, y: 30 }, width: 100, height: 30, content: '[["الف","۱۲"]]' },
      ]],
    } as unknown as import('@pdfme/common').Template;

    expect(buildDatabasePrintInput(template, { type: 'مشتری' })).toEqual({
      label: 'نوع:', value: 'مشتری', manual: '[["الف","۱۲"]]',
    });
  });

  it('preserves a custom layer label and its field binding after saving', () => {
    const template = createDefaultDatabasePrintTemplate([{ id: 'type', name: 'نوع', type: FieldType.RichText }]);
    const value = template.schemas[0].find((item) => item.name === 'af_field_type');

    if (!value) throw new Error('Missing field');
    value.appflowyLayerLabel = 'وضعیت مشتری';
    const key = databasePrintTemplatesStorageKey('workspace', 'user', 'database');
    const localStorage = storage();

    expect(writeDatabasePrintTemplates(localStorage, key, [{ id: 't', name: 'T', template, createdAt: 1, updatedAt: 1 }])).toBe(true);
    const saved = readDatabasePrintTemplates(localStorage, key)[0].template;

    expect(saved.schemas[0].find((item) => item.name === 'af_field_type')?.appflowyLayerLabel).toBe('وضعیت مشتری');
    expect(buildDatabasePrintInput(saved, { type: 'فعال' }).af_field_type).toBe('فعال');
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
