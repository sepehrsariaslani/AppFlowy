import { listVisibleSprintRows, readNativeSprintPlan, readSprintCheckbox, sprintDay, visibleRowSprint } from '@/application/database-yjs/native-sprint-plan';

const sprint = { id: 's1', name: 'Release', start: '2026-12-01', end: '2026-12-07', phase: 'active' };
function metadata(sprints: unknown[], assignments: Record<string, unknown>) {
  return { databaseSprintsV1: { version: 1, sprints, assignments, doneField: 'done' } };
}

describe('installed sprint assignments in Web', () => {
  it('shows only the visible row’s assigned sprint and does not expose unfiltered totals', () => {
    const plan = readNativeSprintPlan(metadata([
      { ...sprint, phase: 'closed', closedTotal: 3, closedDone: 2, closedCompletion: { private: true } },
    ], { open: 's1', private: 's1' }));
    const visible = new Set(['open']);

    expect(visibleRowSprint(plan, 'open', visible)).toEqual({ ...sprint, phase: 'closed' });
    expect(visibleRowSprint(plan, 'private', visible)).toBeNull();
  });

  it('distinguishes completed, unfinished and unsnapshotted rows at sprint close', () => {
    const plan = readNativeSprintPlan(metadata([
      { ...sprint, phase: 'closed', closedTotal: 2, closedDone: 1, closedCompletion: { done: true, open: false } },
    ], { done: 's1', open: 's1', legacy: 's1' }));
    const visible = new Set(['done', 'open', 'legacy']);

    expect(visibleRowSprint(plan, 'done', visible)?.completedAtClose).toBe(true);
    expect(visibleRowSprint(plan, 'open', visible)?.completedAtClose).toBe(false);
    expect(visibleRowSprint(plan, 'legacy', visible)?.completedAtClose).toBeUndefined();
    expect(visibleRowSprint(plan, 'done', new Set(['open']))).toBeNull();
  });

  it('summarizes archival progress from visible rows, keeping missing snapshots distinct from unfinished', () => {
    const plan = readNativeSprintPlan(metadata([
      { ...sprint, phase: 'closed', closedTotal: 3, closedDone: 2,
        closedCompletion: { done: true, hidden: true, open: false } },
    ], { done: 's1', hidden: 's1', open: 's1', missing: 's1' }));

    if (!plan) throw new Error('Expected valid fixture');
    const { sprints, backlog } = listVisibleSprintRows(plan, ['open', 'done', 'done', 'missing', 'backlog']);

    expect(sprints[0].rows).toEqual(['open', 'done', 'missing']);
    expect(sprints[0].atClose).toEqual({ completed: 1, unknown: 1 });
    expect(backlog).toEqual(['backlog']);
  });

  it('decodes stored checkboxes without mislabeling unsupported cell data', () => {
    const plan = readNativeSprintPlan(metadata([sprint], { open: 's1' }));

    expect(plan?.doneField).toBe('done');
    expect(['Yes', true, '1', 1].map(readSprintCheckbox)).toEqual([true, true, true, true]);
    expect([undefined, '', 'No', false, 0].map(readSprintCheckbox)).toEqual([false, false, false, false, false]);
    expect(['pending', 2, {}, []].map(readSprintCheckbox)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('rejects invalid days without silently projecting to a different date', () => {
    expect(sprintDay('2026-02-30')).toBeNull();
    expect(sprintDay('2024-02-29')?.toISOString()).toBe('2024-02-29T00:00:00.000Z');
  });

  it('rejects incompatible plans and leaves unassigned tasks without a sprint', () => {
    expect(readNativeSprintPlan(metadata([sprint, { ...sprint, id: 's2' }], {}))).toBeNull();
    expect(readNativeSprintPlan(metadata([sprint], { orphan: 'unknown' }))).toBeNull();
    expect(readNativeSprintPlan(metadata([{ ...sprint, phase: 'closed' }], {}))).toBeNull();
    const plan = readNativeSprintPlan(metadata([sprint], {}));

    expect(visibleRowSprint(plan, 'open', new Set(['open']))).toBeNull();
  });
});
