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

  it('uses shared defaults when the view has no layout', () => {
    expect(parseRowPageLayout({})).toEqual(DEFAULT_ROW_PAGE_LAYOUT);
  });

  it('migrates version one groups and relation tabs into mixed version two tabs', () => {
    expect(
      parseRowPageLayout({
        [ROW_PAGE_LAYOUT_EXTRA_KEY]: {
          version: 1,
          structure: 'tabbed',
          pinned: ['field-pinned'],
          details: ['field-detail'],
          groups: [
            { id: 'group-a', name: 'اطلاعات', fields: ['field-a', 'field-b'] },
            { id: 'group-b', name: 'پیگیری', fields: ['field-b', 'field-c'] },
          ],
          linked_databases: ['relation-a', 'relation-b', 'relation-a', '', 42],
          discussions: false,
          full_width: true,
        },
      })
    ).toEqual({
      version: 2,
      structure: 'tabbed',
      pinned: ['field-pinned'],
      details: ['field-detail'],
      tabs: [
        { id: 'group-a', name: 'اطلاعات', fields: ['field-a', 'field-b'], linked_databases: [] },
        { id: 'group-b', name: 'پیگیری', fields: ['field-c'], linked_databases: [] },
        { id: 'related:relation-a', name: '', fields: [], linked_databases: ['relation-a'] },
        { id: 'related:relation-b', name: '', fields: [], linked_databases: ['relation-b'] },
      ],
      discussions: false,
      full_width: true,
    });
  });

  it('keeps mixed tab contents unique while parsing version two metadata', () => {
    expect(
      parseRowPageLayout({
        [ROW_PAGE_LAYOUT_EXTRA_KEY]: {
          version: 2,
          tabs: [
            { id: 'tab-a', name: 'Course details', fields: ['field-a', 'field-b'], linked_databases: ['relation-a'] },
            { id: 'tab-b', name: 'Follow-up', fields: ['field-b', 'field-c'], linked_databases: ['relation-a', 'relation-b'] },
          ],
        },
      })
    ).toMatchObject({
      version: 2,
      tabs: [
        { id: 'tab-a', name: 'Course details', fields: ['field-a', 'field-b'], linked_databases: ['relation-a'] },
        { id: 'tab-b', name: 'Follow-up', fields: ['field-c'], linked_databases: ['relation-b'] },
      ],
    });
  });

  it('does not let invalid or duplicate tabs consume properties from later tabs', () => {
    const layout = parseRowPageLayout({
      [ROW_PAGE_LAYOUT_EXTRA_KEY]: {
        version: 2,
        tabs: [
          { id: 'tab-a', name: 'First', fields: ['field-a'] },
          { id: 'tab-a', name: 'Duplicate id', fields: ['field-b'] },
          { id: 'tab-b', name: 'Second', fields: ['field-b'] },
        ],
      },
    });

    expect(layout.tabs).toEqual([
      { id: 'tab-a', name: 'First', fields: ['field-a'], linked_databases: [] },
      { id: 'tab-b', name: 'Second', fields: ['field-b'], linked_databases: [] },
    ]);
  });

  it('limits pinned properties before assigning the remaining fields', () => {
    const pinned = Array.from({ length: 18 }, (_, index) => `field-${index}`);
    const layout = parseRowPageLayout({
      [ROW_PAGE_LAYOUT_EXTRA_KEY]: {
        version: 2,
        pinned,
        details: ['field-17', 'detail-field'],
      },
    });

    expect(layout.pinned).toHaveLength(15);
    expect(layout.details).toEqual(['detail-field']);
  });

  it('preserves metadata owned by other view features when saving a layout', () => {
    const layout = {
      ...DEFAULT_ROW_PAGE_LAYOUT,
      structure: 'tabbed' as const,
      tabs: [{ id: 'course-info', name: 'Course info', fields: ['field-a'], linked_databases: ['relation-a'] }],
    };
    const merged = mergeRowPageLayout(
      { appflowy_list_view_settings: { row_density: 'compact' }, extension: { enabled: true } },
      layout
    );

    expect(merged.appflowy_list_view_settings).toEqual({ row_density: 'compact' });
    expect(merged.extension).toEqual({ enabled: true });
    expect(parseRowPageLayout(merged)).toEqual(layout);
  });

  it('refuses unknown layout versions instead of overwriting them', () => {
    expect(() => parseRowPageLayout({ [ROW_PAGE_LAYOUT_EXTRA_KEY]: { version: 3 } })).toThrow(
      'Unsupported database page layout'
    );
  });
});
