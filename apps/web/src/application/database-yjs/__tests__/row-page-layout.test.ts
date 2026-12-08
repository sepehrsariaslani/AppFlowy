import {
  DEFAULT_ROW_PAGE_LAYOUT,
  mergeRowPageLayout,
  parseRowPageLayout,
  ROW_PAGE_LAYOUT_EXTRA_KEY,
} from '../row-page-layout';

describe('row page layout metadata', () => {
  it('uses the shared native defaults when the view has no layout', () => {
    expect(parseRowPageLayout({})).toEqual(DEFAULT_ROW_PAGE_LAYOUT);
  });

  it('reads native groups and drops duplicate field assignments', () => {
    expect(
      parseRowPageLayout({
        [ROW_PAGE_LAYOUT_EXTRA_KEY]: {
          version: 1,
          structure: 'tabbed',
          groups: [
            { id: 'group-a', name: 'اطلاعات', fields: ['field-a', 'field-b'] },
            { id: 'group-b', name: 'پیگیری', fields: ['field-b', 'field-c'] },
          ],
          linked_databases: ['relation-a', 'relation-b', 'relation-a', '', 42],
        },
      })
    ).toMatchObject({
      structure: 'tabbed',
      linked_databases: ['relation-a', 'relation-b'],
      groups: [
        { id: 'group-a', name: 'اطلاعات', fields: ['field-a', 'field-b'] },
        { id: 'group-b', name: 'پیگیری', fields: ['field-c'] },
      ],
    });
  });

  it('preserves metadata owned by other view features when saving a layout', () => {
    const merged = mergeRowPageLayout(
      { appflowy_list_view_settings: { row_density: 'compact' }, extension: { enabled: true } },
      { ...DEFAULT_ROW_PAGE_LAYOUT, structure: 'tabbed', linked_databases: ['relation-field'] }
    );

    expect(merged.appflowy_list_view_settings).toEqual({ row_density: 'compact' });
    expect(merged.extension).toEqual({ enabled: true });
    expect(parseRowPageLayout(merged)).toMatchObject({ structure: 'tabbed', linked_databases: ['relation-field'] });
  });

  it('refuses unknown layout versions instead of overwriting them', () => {
    expect(() => parseRowPageLayout({ [ROW_PAGE_LAYOUT_EXTRA_KEY]: { version: 2 } })).toThrow(
      'Unsupported database page layout'
    );
  });
});
