import {
  DEFAULT_PAGE_APPEARANCE,
  mergePageAppearance,
  PAGE_APPEARANCE_EXTRA_KEY,
  parsePageAppearance,
} from '../page-appearance';

describe('page appearance metadata', () => {
  it('uses the default style and table of contents when no settings exist', () => {
    expect(parsePageAppearance({})).toEqual(DEFAULT_PAGE_APPEARANCE);
  });

  it('reads supported font and display options and ignores invalid values', () => {
    expect(parsePageAppearance({
      [PAGE_APPEARANCE_EXTRA_KEY]: { version: 1, font: 'mono', small_text: true, table_of_contents: false },
    })).toEqual({ version: 1, font: 'mono', small_text: true, table_of_contents: false });
    expect(parsePageAppearance({
      [PAGE_APPEARANCE_EXTRA_KEY]: { version: 1, font: 'comic', small_text: 'yes', table_of_contents: null },
    })).toEqual({ version: 1, font: 'default', small_text: false, table_of_contents: true });
  });

  it('preserves metadata owned by other page features when saving', () => {
    const appearance = { version: 1 as const, font: 'serif' as const, small_text: true, table_of_contents: true };
    const merged = mergePageAppearance({ extension: { enabled: true } }, appearance);

    expect(merged.extension).toEqual({ enabled: true });
    expect(parsePageAppearance(merged)).toEqual(appearance);
  });
});
