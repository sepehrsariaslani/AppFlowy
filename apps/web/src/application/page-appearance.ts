export const PAGE_APPEARANCE_EXTRA_KEY = 'appflowy_page_appearance_v1';

export type PageFontStyle = 'default' | 'serif' | 'mono';

export interface PageAppearance {
  version: 1;
  font: PageFontStyle;
  small_text: boolean;
  table_of_contents: boolean;
}

export const DEFAULT_PAGE_APPEARANCE: PageAppearance = {
  version: 1,
  font: 'default',
  small_text: false,
  table_of_contents: true,
};

export function parsePageAppearance(extra: unknown): PageAppearance {
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return { ...DEFAULT_PAGE_APPEARANCE };

  const raw = (extra as Record<string, unknown>)[PAGE_APPEARANCE_EXTRA_KEY];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_PAGE_APPEARANCE };

  const appearance = raw as Record<string, unknown>;

  return {
    version: 1,
    font: appearance.font === 'serif' || appearance.font === 'mono' ? appearance.font : 'default',
    small_text: appearance.small_text === true,
    table_of_contents: appearance.table_of_contents !== false,
  };
}

export function mergePageAppearance(extra: Record<string, unknown>, appearance: PageAppearance): Record<string, unknown> {
  return {
    ...extra,
    [PAGE_APPEARANCE_EXTRA_KEY]: {
      version: 1,
      font: appearance.font,
      small_text: appearance.small_text,
      table_of_contents: appearance.table_of_contents,
    },
  };
}
