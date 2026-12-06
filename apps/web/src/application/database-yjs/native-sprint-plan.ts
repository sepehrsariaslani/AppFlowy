export const SPRINT_METADATA_KEY = 'databaseSprintsV1';

export type NativeSprintPhase = 'planned' | 'active' | 'closed';
export type NativeSprint = {
  id: string;
  name: string;
  start: string;
  end: string;
  phase: NativeSprintPhase;
};
export type NativeSprintPlan = {
  sprints: ReadonlyMap<string, NativeSprint>;
  assignments: ReadonlyMap<string, string>;
  doneField?: string;
  closedCompletion: ReadonlyMap<string, ReadonlyMap<string, boolean>>;
};

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

export function sprintDay(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(value + 'T00:00:00.000Z');

  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value ? day : null;
}

/** Read the installed client's versioned sprint assignments without exposing other rows. */
export function readNativeSprintPlan(extra: unknown): NativeSprintPlan | null {
  if (!isRecord(extra)) return null;
  const plan = extra[SPRINT_METADATA_KEY];

  if (!isRecord(plan) || plan.version !== 1 || !Array.isArray(plan.sprints) || !isRecord(plan.assignments) ||
    (plan.doneField != null && (typeof plan.doneField !== 'string' || !plan.doneField))) return null;
  const sprints = new Map<string, NativeSprint>();
  const snapshots = new Map<string, ReadonlyMap<string, boolean>>();
  let active = false;

  for (const raw of plan.sprints) {
    if (!isRecord(raw)) return null;
    const { id, name, start, end, phase, closedTotal, closedDone, closedCompletion } = raw;

    if (typeof id !== 'string' || !id || sprints.has(id) || typeof name !== 'string' || !name.trim() ||
      typeof start !== 'string' || typeof end !== 'string' || !sprintDay(start) || !sprintDay(end) || start > end ||
      (phase !== 'planned' && phase !== 'active' && phase !== 'closed')) return null;
    if (closedCompletion != null) {
      if (!isRecord(closedCompletion)) return null;
      const snapshot = new Map<string, boolean>();

      for (const [rowId, done] of Object.entries(closedCompletion)) {
        if (typeof done !== 'boolean') return null;
        snapshot.set(rowId, done);
      }
      if (phase === 'closed') snapshots.set(id, snapshot);
    }
    if (phase === 'closed') {
      if (typeof closedTotal !== 'number' || typeof closedDone !== 'number' ||
        !Number.isSafeInteger(closedTotal) || !Number.isSafeInteger(closedDone) || closedDone < 0 ||
        closedTotal < closedDone) return null;
    } else if (closedTotal != null || closedDone != null) return null;
    if (phase === 'active') {
      if (active) return null;
      active = true;
    }
    sprints.set(id, { id, name, start, end, phase });
  }

  const assignments = new Map<string, string>();

  for (const [rowId, sprintId] of Object.entries(plan.assignments)) {
    if (!rowId || typeof sprintId !== 'string' || !sprints.has(sprintId)) return null;
    assignments.set(rowId, sprintId);
  }
  return {
    sprints,
    assignments,
    closedCompletion: snapshots,
    doneField: typeof plan.doneField === 'string' ? plan.doneField : undefined,
  };
}

/** An empty loaded checkbox is unchecked; unavailable or unrecognized data is not a result. */
export function readSprintCheckbox(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return false;
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  if (typeof value !== 'string') return undefined;
  const normalized = value.toLowerCase();

  if (['yes', '1', 'true'].includes(normalized)) return true;
  if (['no', '0', 'false'].includes(normalized)) return false;
  return undefined;
}

export type VisibleRowSprint = NativeSprint & { completedAtClose?: boolean };

export function visibleRowSprint(
  plan: NativeSprintPlan | null,
  rowId: string,
  visibleIds: ReadonlySet<string>
): VisibleRowSprint | null {
  if (!plan || !visibleIds.has(rowId)) return null;
  const assigned = plan.assignments.get(rowId);
  const sprint = assigned ? plan.sprints.get(assigned) : undefined;

  if (!sprint) return null;
  const snapshot = sprint.phase === 'closed' ? plan.closedCompletion.get(sprint.id)?.get(rowId) : undefined;

  return snapshot === undefined ? sprint : { ...sprint, completedAtClose: snapshot };
}

/** Count only authorized rows from the current view; never use saved sprint totals here. */
export function listVisibleSprintRows(plan: NativeSprintPlan, ids: Iterable<string>) {
  const rowsBySprint = new Map<string, string[]>();
  const backlog: string[] = [];

  for (const id of new Set(ids)) {
    const sprintId = plan.assignments.get(id);

    if (!sprintId) {
      backlog.push(id);
      continue;
    }
    const rows = rowsBySprint.get(sprintId);

    if (rows) rows.push(id);
    else rowsBySprint.set(sprintId, [id]);
  }

  const sprints = Array.from(plan.sprints.values()).flatMap((sprint) => {
    const rows = rowsBySprint.get(sprint.id);

    if (!rows?.length) return [];
    const snapshot = sprint.phase === 'closed' ? plan.closedCompletion.get(sprint.id) : undefined;
    const atClose = sprint.phase === 'closed' ? { completed: 0, unknown: 0 } : undefined;

    const visibleCompletion = atClose ? new Map<string, boolean>() : undefined;

    if (atClose) {
      for (const id of rows) {
        const done = snapshot?.get(id);

        if (done !== undefined) visibleCompletion?.set(id, done);
        if (done === true) atClose.completed += 1;
        else if (done === undefined) atClose.unknown += 1;
      }
    }

    return [{ sprint, rows, atClose, visibleCompletion }];
  });

  return { sprints, backlog };
}
