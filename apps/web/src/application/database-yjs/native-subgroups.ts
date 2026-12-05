export const NATIVE_SUBGROUP_KEY = 'databaseSubgroupV1';

export interface NativeSubgroupSettings {
  fieldId: string;
  hideEmpty: boolean;
}

export type NativeSubgroupField =
  | { kind: 'checkbox' }
  | { kind: 'singleSelect' | 'multiSelect'; options: readonly { id: string; name: string }[] };

export type NativeSubgroupSection<Row> = {
  id: string;
  /** Localize built-in status groups at the rendering boundary. */
  label?: string;
  rows: Row[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The installed client stores secondary grouping per view, separately from primary groups. */
export function readNativeSubgroupSettings(extra: unknown): NativeSubgroupSettings | null {
  if (!isRecord(extra)) return null;
  const settings = extra[NATIVE_SUBGROUP_KEY];

  if (!isRecord(settings) || settings.version !== 1 || typeof settings.fieldId !== 'string' ||
      !settings.fieldId.trim() || (settings.hideEmpty != null && typeof settings.hideEmpty !== 'boolean')) {
    return null;
  }

  return { fieldId: settings.fieldId, hideEmpty: settings.hideEmpty === true };
}

/**
 * A loaded empty value is null; absence from the map cannot establish the value.
 * Use stable option IDs so renaming options neither merges buckets nor sorts rows.
 */
export function partitionNativeSubgroups<Row extends { id: string }>(
  rows: readonly Row[],
  field: NativeSubgroupField,
  values: ReadonlyMap<string, boolean | readonly string[] | null>,
  hideEmpty: boolean
): NativeSubgroupSection<Row>[] {
  const sections = new Map<string, NativeSubgroupSection<Row>>();
  const addSection = (id: string, label?: string) => {
    if (!sections.has(id)) sections.set(id, { id, label, rows: [] });
  };
  const optionId = (id: string) => `option:${id}`;

  if (field.kind === 'checkbox') {
    addSection('checked');
    addSection('unchecked');
  } else {
    for (const option of field.options) {
      if (option.id) addSection(optionId(option.id), option.name);
    }
    addSection('empty');
  }
  addSection('unknown');

  const seen = new Set<string>();

  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);

    const value = values.get(row.id);
    let keys: string[];

    if (field.kind === 'checkbox') {
      keys = value === true ? ['checked'] : value === false || value === null ? ['unchecked'] : ['unknown'];
    } else if (value === null || (Array.isArray(value) && !value.length)) {
      keys = ['empty'];
    } else if (!Array.isArray(value) || (field.kind === 'singleSelect' && new Set(value).size > 1)) {
      keys = ['unknown'];
    } else {
      keys = value.map((id) => typeof id === 'string' && sections.has(optionId(id)) ? optionId(id) : 'unknown');
    }

    for (const key of new Set(keys)) sections.get(key)?.rows.push(row);
  }

  return [...sections.values()].filter(({ id, rows }) => rows.length > 0 || (id !== 'unknown' && !hideEmpty));
}

export interface NativeBoardLane<Row> {
  id: string;
  label?: string;
  /** Sparse: the renderer treats an absent column as an empty intersection. */
  rowsByColumn: ReadonlyMap<string, readonly Row[]>;
  uniqueCount: number;
}

/**
 * Project the installed Board's secondary groups across the current primary
 * columns. Use the visible, filter-aware column IDs, not the row-doc cache,
 * to decide which rows can appear. No loading or copy of any row is required.
 */
export function buildNativeBoardLanes<Row extends { id: string }>({
  visibleColumnIds, groupResult, field, values, hideEmpty,
}: {
  visibleColumnIds: readonly string[];
  groupResult: ReadonlyMap<string, readonly Row[]>;
  field: NativeSubgroupField;
  values: ReadonlyMap<string, boolean | readonly string[] | null>;
  hideEmpty: boolean;
}): NativeBoardLane<Row>[] {
  const lanes = new Map<string, {
    label?: string;
    rowsByColumn: Map<string, Row[]>;
    uniqueRows: Set<string>;
  }>();
  const addLane = (id: string, label?: string) => {
    const lane = { label, rowsByColumn: new Map<string, Row[]>(), uniqueRows: new Set<string>() };

    lanes.set(id, lane);
    return lane;
  };

  // Seed in property option order, even if the first column has no matches.
  for (const { id, label } of partitionNativeSubgroups<Row>([], field, values, false)) addLane(id, label);

  for (const columnId of new Set(visibleColumnIds)) {
    const rows = groupResult.get(columnId);

    if (!rows?.length) continue;

    for (const section of partitionNativeSubgroups(rows, field, values, true)) {
      // Only 'unknown' is absent from the seed; it stays last.
      const lane = lanes.get(section.id) ?? addLane(section.id, section.label);

      lane.rowsByColumn.set(columnId, section.rows);
      for (const row of section.rows) lane.uniqueRows.add(row.id);
    }
  }

  return [...lanes]
    .filter(([, lane]) => !hideEmpty || lane.uniqueRows.size > 0)
    .map(([id, { label, rowsByColumn, uniqueRows }]) => ({
      id, label, rowsByColumn, uniqueCount: uniqueRows.size,
    }));
}
