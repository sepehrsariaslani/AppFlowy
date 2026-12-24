export const ROW_PAGE_LAYOUT_EXTRA_KEY = 'appflowy_row_page_layout_v1';
export const MAX_PINNED_ROW_PAGE_PROPERTIES = 15;
export const MAX_ROW_PAGE_TABS = 20;

export interface RowPageTab {
  id: string;
  name: string;
  fields: string[];
  linked_databases: string[];
}

export interface RowPageLayout {
  version: 2;
  structure: 'simple' | 'tabbed';
  pinned: string[];
  details: string[];
  tabs: RowPageTab[];
  discussions: boolean;
  full_width: boolean;
}

export const DEFAULT_ROW_PAGE_LAYOUT: RowPageLayout = {
  version: 2,
  structure: 'simple',
  pinned: [],
  details: [],
  tabs: [],
  discussions: true,
  full_width: false,
};

/** Orders a row-page property subset without changing the database schema order. */
export function orderRowPageProperties<T extends { id: string }>(properties: T[], fieldIds?: string[]): T[] {
  if (!fieldIds) return properties;

  const propertiesById = new Map(properties.map((property) => [property.id, property]));
  const used = new Set<string>();

  return fieldIds.flatMap((fieldId) => {
    const property = propertiesById.get(fieldId);

    if (!property || used.has(fieldId)) return [];
    used.add(fieldId);
    return [property];
  });
}

function uniqueIds(value: unknown, used: Set<string>): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => {
    if (typeof id !== 'string' || !id || used.has(id)) return false;
    used.add(id);
    return true;
  });
}

function parsePinnedAndDetails(value: Record<string, unknown>) {
  const usedFields = new Set<string>();
  const pinned = uniqueIds(value.pinned, usedFields).slice(0, MAX_PINNED_ROW_PAGE_PROPERTIES);
  const details = uniqueIds(value.details, usedFields);

  return { pinned, details, usedFields };
}

function parseVersionOne(value: Record<string, unknown>): RowPageLayout {
  const { pinned, details, usedFields } = parsePinnedAndDetails(value);
  const tabIds = new Set<string>();
  const tabs: RowPageTab[] = [];

  if (Array.isArray(value.groups)) {
    for (const item of value.groups) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof (item as Record<string, unknown>).id !== 'string' ||
        typeof (item as Record<string, unknown>).name !== 'string'
      ) {
        continue;
      }

      const group = item as Record<string, unknown>;
      const id = group.id as string;

      if (!id || tabIds.has(id) || tabs.length >= MAX_ROW_PAGE_TABS) continue;
      tabIds.add(id);
      tabs.push({
        id,
        name: (group.name as string).slice(0, 64),
        fields: uniqueIds(group.fields, usedFields),
        linked_databases: [],
      });
    }
  }

  const usedDatabases = new Set<string>();

  for (const fieldId of uniqueIds(value.linked_databases, usedDatabases)) {
    if (tabs.length >= MAX_ROW_PAGE_TABS) break;
    const id = `related:${fieldId}`;

    if (tabIds.has(id)) continue;
    tabIds.add(id);
    tabs.push({ id, name: '', fields: [], linked_databases: [fieldId] });
  }

  return {
    version: 2,
    structure: value.structure === 'tabbed' ? 'tabbed' : 'simple',
    pinned,
    details,
    tabs,
    discussions: value.discussions !== false,
    full_width: value.full_width === true,
  };
}

function parseVersionTwo(value: Record<string, unknown>): RowPageLayout {
  const { pinned, details, usedFields } = parsePinnedAndDetails(value);
  const usedDatabases = new Set<string>();
  const tabIds = new Set<string>();
  const tabs: RowPageTab[] = [];

  if (Array.isArray(value.tabs)) {
    for (const item of value.tabs) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof (item as Record<string, unknown>).id !== 'string' ||
        typeof (item as Record<string, unknown>).name !== 'string'
      ) {
        continue;
      }

      const tab = item as Record<string, unknown>;
      const id = tab.id as string;

      if (!id || tabIds.has(id) || tabs.length >= MAX_ROW_PAGE_TABS) continue;
      tabIds.add(id);
      const fields = uniqueIds(tab.fields, usedFields);
      const linkedDatabases = uniqueIds(tab.linked_databases, usedDatabases);

      tabs.push({ id, name: (tab.name as string).slice(0, 64), fields, linked_databases: linkedDatabases });
    }
  }

  return {
    version: 2,
    structure: value.structure === 'tabbed' ? 'tabbed' : 'simple',
    pinned,
    details,
    tabs,
    discussions: value.discussions !== false,
    full_width: value.full_width === true,
  };
}

export function parseRowPageLayout(extra: unknown): RowPageLayout {
  if (extra === null || extra === undefined) return { ...DEFAULT_ROW_PAGE_LAYOUT };

  if (typeof extra !== 'object' || Array.isArray(extra)) throw new Error('Invalid database page metadata');

  const raw = (extra as Record<string, unknown>)[ROW_PAGE_LAYOUT_EXTRA_KEY];

  if (raw === null || raw === undefined) return { ...DEFAULT_ROW_PAGE_LAYOUT };

  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Unsupported database page layout');

  const value = raw as Record<string, unknown>;

  if (value.version === 1) return parseVersionOne(value);
  if (value.version === 2) return parseVersionTwo(value);

  throw new Error('Unsupported database page layout');
}

export function mergeRowPageLayout(extra: Record<string, unknown>, layout: RowPageLayout): Record<string, unknown> {
  return {
    ...extra,
    [ROW_PAGE_LAYOUT_EXTRA_KEY]: {
      version: 2,
      structure: layout.structure,
      pinned: [...layout.pinned],
      details: [...layout.details],
      tabs: layout.tabs.map((tab) => ({
        id: tab.id,
        name: tab.name,
        fields: [...tab.fields],
        linked_databases: [...tab.linked_databases],
      })),
      discussions: layout.discussions,
      full_width: layout.full_width,
    },
  };
}
