import { PortableTemplateError, readPortableTemplatePackage, writePortableTemplatePackage } from '../portable-package';
import { FieldType } from '../../database.type';

const target = [
  { id: 'title', name: 'Title', type: FieldType.RichText },
  { id: 'done', name: 'Done', type: FieldType.Checkbox },
  { id: 'hours', name: 'Hours', type: FieldType.Number },
  { id: 'state', name: 'State', type: FieldType.SingleSelect, options: [{ id: 'new-id', name: 'Ready' }] },
];

function fixture() {
  return {
    format: 'appflowy.database_row_templates',
    version: 1,
    source_view_id: 'old-view',
    fields: {
      a: { name: 'Title', type: FieldType.RichText },
      b: { name: 'Done', type: FieldType.Checkbox },
      c: { name: 'Hours', type: FieldType.Number },
      d: { name: 'State', type: FieldType.SingleSelect, options: [{ id: 'old-id', name: 'Ready' }] },
    },
    templates: [{ id: 'native-template', name: 'Launch', description: '', body_markdown: '',
      values: { a: 'Project', b: false, c: '۱٬۲۳۴٫۵', d: 'old-id' } }],
  };
}

describe('native portable row-template files', () => {
  it('maps defaults into the current database without copying field/option IDs from another view', () => {
    expect(readPortableTemplatePackage(JSON.stringify(fixture()), 'new-view', target)).toEqual([{
      name: 'Launch',
      defaultCells: {
        title: { type: 'text', value: 'Project' },
        done: { type: 'checkbox', value: false },
        hours: { type: 'number', value: '1234.5' },
        state: { type: 'select', value: ['new-id'] },
      },
    }]);
  });

  it('preserves the source Markdown for snapshot validation and still rejects descriptions', () => {
    const data = fixture();

    data.templates[0].body_markdown = '# Keep me';
    expect(readPortableTemplatePackage(JSON.stringify(data), 'new-view', target)[0].bodyMarkdown).toBe('# Keep me');
    data.templates[0].description = 'Not represented in the web registry';
    expect(() => readPortableTemplatePackage(JSON.stringify(data), 'new-view', target))
      .toThrow(new PortableTemplateError('unsupported'));
  });

  it('fails when a field has no unique destination', () => {
    expect(() => readPortableTemplatePackage(JSON.stringify(fixture()), 'new-view', [
      ...target, { id: 'ambiguous', name: 'State', type: FieldType.SingleSelect },
    ])).toThrow(new PortableTemplateError('unmapped'));
  });

  it('exports native v1 shape and round-trips property-only defaults', () => {
    const defaults = { done: { type: 'checkbox' as const, value: true },
      state: { type: 'select' as const, value: ['new-id'] } };
    const file = writePortableTemplatePackage('view', target, {
      templateId: 'template', name: 'Release', defaultCells: defaults,
    });

    expect(JSON.parse(file).templates[0].values).toEqual({ done: true, state: 'new-id' });
    expect(readPortableTemplatePackage(file, 'view', target)).toEqual([{ name: 'Release', defaultCells: defaults }]);
  });

  it('does not silently export unsupported cell types', () => {
    expect(() => writePortableTemplatePackage('view', target, {
      templateId: 'template', name: 'Release', defaultCells: { title: { type: 'relation', value: ['row'] } },
    })).toThrow(new PortableTemplateError('unsupported'));
  });

  it('imports native dates using local midnight or the explicit offset, then exports an ISO instant', () => {
    const fields = [{ id: 'date', name: 'Due', type: FieldType.DateTime }];
    const data = {
      ...fixture(),
      source_view_id: 'view',
      fields: { date: { name: 'Due', type: FieldType.DateTime } },
      templates: [
        { id: 'native-date', name: 'Deadline', description: '', body_markdown: '',
          values: { date: '2026-12-04' } },
        { id: 'native-timed-date', name: 'Local deadline', description: '', body_markdown: '',
          values: { date: '2026-12-04T03:30:00+03:30' } },
      ],
    };
    const [local, offset] = readPortableTemplatePackage(JSON.stringify(data), 'view', fields);

    expect(local.defaultCells.date).toEqual({
      type: 'date_time', value: Math.trunc(new Date('2026-12-04T00:00:00').getTime() / 1000),
    });
    expect(offset.defaultCells.date).toEqual({ type: 'date_time', value: Date.UTC(2026, 11, 4) / 1000 });
    const exported = writePortableTemplatePackage('view', fields, { ...offset, templateId: 'installed-date' });

    expect(JSON.parse(exported).templates[0].values.date).toBe('2026-12-04T00:00:00.000Z');
    data.templates[0].values.date = '2026-02-30';
    expect(() => readPortableTemplatePackage(JSON.stringify(data), 'view', fields))
      .toThrow(new PortableTemplateError('invalid'));
  });

  it('rejects malformed grouping and foreign option IDs', () => {
    const invalidNumber = fixture();
    const invalidOption = fixture();

    invalidNumber.templates[0].values.c = '12,34';
    invalidOption.templates[0].values.d = 'not an option';
    for (const value of [invalidNumber, invalidOption]) {
      expect(() => readPortableTemplatePackage(JSON.stringify(value), 'new-view', target))
        .toThrow(new PortableTemplateError('invalid'));
    }
  });
});
