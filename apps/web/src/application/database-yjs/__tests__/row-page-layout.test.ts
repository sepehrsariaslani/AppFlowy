import {
  DEFAULT_ROW_PAGE_LAYOUT,
  mergeRowPageLayout,
  orderRowPageProperties,
  parseRowPageLayout,
  ROW_PAGE_LAYOUT_EXTRA_KEY,
} from '../row-page-layout';

describe('row page layout metadata', () => {
  it('orders selected properties by their saved tab order without duplicating missing fields', () => {
    const properties = [{ id: 'field-a' }, { id: 'field-b' }, { id: 'field-c' }];

    expect(orderRowPageProperties(properties, ['field-c', 'missing', 'field-a', 'field-c'])).toEqual([
      { id: 'field-c' },
      { id: 'field-a' },
    ]);
    expect(orderRowPageProperties(properties)).toBe(properties);
  });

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

  it('limits pinned properties to the supported maximum before assigning other fields', () => {
    const pinned = Array.from({ length: 18 }, (_, index) => `field-${index}`);
    const layout = parseRowPageLayout({
      [ROW_PAGE_LAYOUT_EXTRA_KEY]: {
        version: 1,
        pinned,
        details: ['field-17', 'detail-field'],
      },
    });

    expect(layout.pinned).toHaveLength(15);
    expect(layout.details).toEqual(['detail-field']);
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
