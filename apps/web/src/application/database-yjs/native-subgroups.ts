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
