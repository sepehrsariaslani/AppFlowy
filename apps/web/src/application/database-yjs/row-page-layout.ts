export const ROW_PAGE_LAYOUT_EXTRA_KEY = 'appflowy_row_page_layout_v1';
export const MAX_PINNED_ROW_PAGE_PROPERTIES = 15;

export interface RowPagePropertyGroup {
  id: string;
  name: string;
  fields: string[];
}

export interface RowPageLayout {
  version: 1;
  structure: 'simple' | 'tabbed';
  pinned: string[];
  details: string[];
  groups: RowPagePropertyGroup[];
  linked_databases: string[];
  discussions: boolean;
  full_width: boolean;
}

export const DEFAULT_ROW_PAGE_LAYOUT: RowPageLayout = {
  version: 1,
  structure: 'simple',
  pinned: [],
  details: [],
  groups: [],
  linked_databases: [],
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

export function parseRowPageLayout(extra: unknown): RowPageLayout {
  if (extra === null || extra === undefined) return { ...DEFAULT_ROW_PAGE_LAYOUT };

  if (typeof extra !== 'object' || Array.isArray(extra)) throw new Error('Invalid database page metadata');

  const raw = (extra as Record<string, unknown>)[ROW_PAGE_LAYOUT_EXTRA_KEY];

  if (raw === null || raw === undefined) return { ...DEFAULT_ROW_PAGE_LAYOUT };

  if (typeof raw !== 'object' || Array.isArray(raw) || (raw as Record<string, unknown>).version !== 1) {
    throw new Error('Unsupported database page layout');
  }

  const value = raw as Record<string, unknown>;
  const usedFields = new Set<string>();
  const pinned = uniqueIds(value.pinned, usedFields).slice(0, MAX_PINNED_ROW_PAGE_PROPERTIES);
  const details = uniqueIds(value.details, usedFields);
  const groupIds = new Set<string>();
  const groups = Array.isArray(value.groups)
    ? value.groups.flatMap((item): RowPagePropertyGroup[] => {
        if (
          !item ||
          typeof item !== 'object' ||
          typeof (item as Record<string, unknown>).id !== 'string' ||
          typeof (item as Record<string, unknown>).name !== 'string'
        ) {
          return [];
        }

        const group = item as Record<string, unknown>;
        const id = group.id as string;

        if (!id || groupIds.has(id)) return [];

        groupIds.add(id);
        return [{ id, name: (group.name as string).slice(0, 64), fields: uniqueIds(group.fields, usedFields) }];
      })
    : [];

  return {
    version: 1,
    structure: value.structure === 'tabbed' ? 'tabbed' : 'simple',
    pinned,
    details,
    groups,
    linked_databases: uniqueIds(value.linked_databases, new Set()),
    discussions: value.discussions !== false,
    full_width: value.full_width === true,
  };
}

export function mergeRowPageLayout(extra: Record<string, unknown>, layout: RowPageLayout): Record<string, unknown> {
  return {
    ...extra,
    [ROW_PAGE_LAYOUT_EXTRA_KEY]: {
      version: 1,
      structure: layout.structure,
      pinned: layout.pinned,
      details: layout.details,
      groups: layout.groups.map((group) => ({ ...group, fields: [...group.fields] })),
      linked_databases: [...layout.linked_databases],
      discussions: layout.discussions,
      full_width: layout.full_width,
    },
  };
}
