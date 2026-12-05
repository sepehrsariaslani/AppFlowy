export const TASK_DEPENDENCY_METADATA_KEY = 'databaseTaskDependenciesV1';

export type NativeTaskDependencies = {
  enabled: boolean;
  prerequisites: ReadonlyMap<string, readonly string[]>;
  dependents: ReadonlyMap<string, readonly string[]>;
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Read the same finish-to-start graph as Flutter, without rewriting metadata. */
export function readNativeTaskDependencies(extra: unknown): NativeTaskDependencies | null {
  if (!record(extra)) return null;
  const value = extra[TASK_DEPENDENCY_METADATA_KEY];

  if (!record(value) || value.version !== 1 || !record(value.prerequisites) ||
    (value.enabled != null && typeof value.enabled !== 'boolean')) return null;

  const prerequisites = new Map<string, string[]>();
  const dependents = new Map<string, string[]>();
  const remaining = new Map<string, number>();

  for (const [task, rawIds] of Object.entries(value.prerequisites)) {
    if (!task || !Array.isArray(rawIds)) return null;
    const incoming = new Set<string>();

    for (const id of rawIds) {
      if (typeof id !== 'string' || !id || id === task || incoming.has(id)) return null;
      incoming.add(id);
    }
    if (!incoming.size) continue;
    prerequisites.set(task, Array.from(incoming));
    remaining.set(task, incoming.size);
    for (const id of incoming) {
      if (!remaining.has(id)) remaining.set(id, 0);
      const downstream = dependents.get(id);

      if (downstream) downstream.push(task);
      else dependents.set(id, [task]);
    }
  }

  // Topological validation also rejects a corrupt cycle with no root.
  const ready = Array.from(remaining, ([id, count]) => count === 0 ? id : null).filter((id): id is string => id !== null);

  for (let index = 0; index < ready.length; index += 1) {
    for (const child of dependents.get(ready[index]) ?? []) {
      const count = (remaining.get(child) ?? 0) - 1;

      remaining.set(child, count);
      if (count === 0) ready.push(child);
    }
  }
  if (ready.length !== remaining.size) return null;
  return { enabled: typeof value.enabled === 'boolean' ? value.enabled : prerequisites.size > 0, prerequisites, dependents };
}

export function visibleTaskDependencies(
  graph: NativeTaskDependencies | null,
  rowId: string,
  visibleIds: ReadonlySet<string>
) {
  if (!graph?.enabled || !visibleIds.has(rowId)) return { before: [], after: [] };
  return {
    before: (graph.prerequisites.get(rowId) ?? []).filter((id) => visibleIds.has(id)),
    after: (graph.dependents.get(rowId) ?? []).filter((id) => visibleIds.has(id)),
  };
}
