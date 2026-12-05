export const SUB_ITEM_METADATA_KEY = 'databaseSubItemsV1';

export type NativeSubItemTree = { enabled: boolean; parents: ReadonlyMap<string, string> };
export type ProjectedSubItem = { id: string; depth: number; childCount: number };

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

/** Same versioned View.extra shape as Flutter. Unknown or invalid data stays flat. */
export function readNativeSubItems(extra: unknown): NativeSubItemTree | null {
  if (!isRecord(extra) || !Object.prototype.hasOwnProperty.call(extra, SUB_ITEM_METADATA_KEY)) return null;
  const raw = extra[SUB_ITEM_METADATA_KEY];

  if (
    !isRecord(raw) ||
    raw.version !== 1 ||
    !isRecord(raw.parents) ||
    (raw.enabled != null && typeof raw.enabled !== 'boolean')
  ) {
    return null;
  }

  const parents = new Map<string, string>();

  for (const [child, parent] of Object.entries(raw.parents)) {
    if (!child || typeof parent !== 'string' || !parent || child === parent) return null;
    parents.set(child, parent);
  }

  const done = new Set<string>();

  for (const id of parents.keys()) {
    const path = new Set<string>();
    let current: string | undefined = id;

    while (current !== undefined && !done.has(current)) {
      if (path.has(current)) return null;
      path.add(current);
      current = parents.get(current);
    }
    path.forEach((rowId) => done.add(rowId));
  }

  return { parents, enabled: typeof raw.enabled === 'boolean' ? raw.enabled : parents.size > 0 };
}

/** Project only already-visible IDs; never resurrect a filtered or missing row. */
export function projectNativeSubItems(
  rowIds: Iterable<string>,
  tree: NativeSubItemTree,
  collapsed: ReadonlySet<string>
): ProjectedSubItem[] {
  const visible = new Set([...rowIds].filter(Boolean));

  if (!tree.enabled) return Array.from(visible, (id) => ({ id, depth: 0, childCount: 0 }));
  const children = new Map<string, string[]>();
  const roots: string[] = [];

  for (const id of visible) {
    const parent = tree.parents.get(id);

    if (!parent || !visible.has(parent)) {
      roots.push(id);
      continue;
    }
    const siblings = children.get(parent);

    if (siblings) siblings.push(id);
    else children.set(parent, [id]);
  }

  const result: ProjectedSubItem[] = [];
  const stack = roots.reverse().map((id) => ({ id, depth: 0 }));

  while (stack.length) {
    const entry = stack.pop();

    if (!entry) break;
    const descendants = children.get(entry.id) ?? [];

    result.push({ ...entry, childCount: descendants.length });
    if (!collapsed.has(entry.id)) {
      for (let index = descendants.length - 1; index >= 0; index -= 1) {
        stack.push({ id: descendants[index], depth: entry.depth + 1 });
      }
    }
  }

  return result;
}

export type FlatSubItemInclude = 'all' | 'parents' | 'children';

/** Classify only the authorized, filtered rows of the supplied view/group. */
export function projectFlatSubItems(
  rowIds: Iterable<string>,
  tree: NativeSubItemTree,
  include: Exclude<FlatSubItemInclude, 'all'>
): ProjectedSubItem[] {
  const visible = new Set([...rowIds].filter(Boolean));
  const counts = new Map<string, number>();
  const entries: ProjectedSubItem[] = [];

  for (const id of visible) {
    const parent = tree.parents.get(id);

    if (include === 'parents' && parent && visible.has(parent)) {
      counts.set(parent, (counts.get(parent) ?? 0) + 1);
    }
    if (include === 'parents' ? !parent : Boolean(parent)) {
      entries.push({ id, depth: 0, childCount: 0 });
    }
  }

  return include === 'parents' ? entries.map((entry) => ({ ...entry, childCount: counts.get(entry.id) ?? 0 })) : entries;
}
