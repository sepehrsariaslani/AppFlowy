import { randomUUID } from 'node:crypto';
import { digest, ToolError } from './tool-query.js';

function disable(rule, now) {
  rule.enabled = false; delete rule.session_family_id;
  rule.version++; rule.updated_at = now;
  const { revision, ...content } = rule;
  rule.revision = digest(content);
}

// An interrupted scan may already have written data. Never replay it automatically.
export async function recoverAutomationWatches(store, now = Date.now()) {
  await store.update((state) => {
    for (const [id, watch] of Object.entries(state.automationWatches ?? {})) {
      if (!watch.running) continue;
      const rule = state.automations?.[id];
      if (rule?.enabled) disable(rule, now);
      watch.running = false;
      for (const run of state.automationWatchRuns ?? []) {
        if (run.automation_id === id && ['running', 'pending'].includes(run.status)) {
          run.status = run.status === 'running' ? 'unknown' : 'skipped'; run.finished_at = now;
        }
      }
    }
  });
}

// Poll one rule per tick. New rows establish a baseline. Intermediate changes
// between polls cannot be observed. All writes use the ordinary audited tool.
export async function pollAutomationWatch({ store, authorize, snapshot, execute, now = Date.now() }) {
  const rule = await store.read((state) => Object.values(state.automations ?? {})
    .filter((r) => r.enabled && !r.deleted && r.trigger === 'field_changed' && state.automationWatches?.[r.automation_id])
    .sort((a, b) => state.automationWatches[a.automation_id].checked_at - state.automationWatches[b.automation_id].checked_at)[0]);
  if (!rule) return null;
  const id = rule.automation_id;
  let context, current;
  try {
    context = await authorize(rule);
    current = await snapshot(context, rule.database_id, rule.trigger_field_id);
  } catch (error) {
    await store.update((state) => {
      const r = state.automations?.[id], watch = state.automationWatches?.[id];
      if (r?.revision === rule.revision && watch) {
        disable(r, now); watch.error_code = error instanceof ToolError ? error.code : 'UPSTREAM_ERROR';
        watch.checked_at = now;
        state.automationWatchRuns ??= [];
        state.automationWatchRuns.push({ run_id: randomUUID(), automation_id: id, user_id: rule.user_id,
          workspace_id: rule.workspace_id, started_at: now, finished_at: now, status: 'disabled', error_code: watch.error_code });
        if (state.automationWatchRuns.length > 2000) state.automationWatchRuns = state.automationWatchRuns.slice(-2000);
      }
    });
    return { automation_id: id, status: 'disabled' };
  }
  const events = await store.update((state) => {
    const r = state.automations?.[id], watch = state.automationWatches?.[id];
    if (!r?.enabled || r.revision !== rule.revision || !watch || watch.running) return null;
    const changed = Object.entries(current).filter(([row, value]) =>
      watch.snapshot[row] && watch.snapshot[row].value_hash !== value.value_hash);
    watch.snapshot = current; watch.checked_at = now; watch.running = changed.length > 0;
    state.automationWatchRuns ??= [];
    const runs = changed.map(([row, value]) => ({ run_id: randomUUID(), automation_id: id,
      user_id: rule.user_id, workspace_id: rule.workspace_id, row_id: row, row_revision: value.revision,
      key: 'watch-' + digest([id, rule.revision, row, value.value_hash, value.revision]),
      started_at: now, status: 'pending' }));
    state.automationWatchRuns.push(...runs);
    if (state.automationWatchRuns.length > 2000) state.automationWatchRuns = state.automationWatchRuns.slice(-2000);
    return runs;
  });
  if (!events) return { automation_id: id, status: 'changed' };
  for (const event of events) {
    const claimed = await store.update((state) => {
      const r = state.automations?.[id], run = state.automationWatchRuns?.find((x) => x.run_id === event.run_id);
      if (!r?.enabled || r.revision !== rule.revision || !run || run.status !== 'pending') return false;
      run.status = 'running'; return true;
    });
    if (!claimed) break;
    let status = 'completed', code;
    try { const result = await execute(context, rule, event); if (result?.status === 'skipped') status = 'skipped'; }
    catch (error) { status = 'unknown'; code = error instanceof ToolError ? error.code : 'UPSTREAM_ERROR'; }
    await store.update((state) => {
      const run = state.automationWatchRuns?.find((x) => x.run_id === event.run_id);
      if (run) { run.status = status; run.finished_at = Date.now(); if (code) run.error_code = code; }
      const r = state.automations?.[id];
      if (status === 'unknown' && r?.revision === rule.revision) disable(r, Date.now());
    });
    if (status === 'unknown') break;
  }
  await store.update((state) => {
    const watch = state.automationWatches?.[id];
    if (watch) watch.running = false;
    for (const run of state.automationWatchRuns ?? []) {
      if (run.automation_id === id && run.status === 'pending') { run.status = 'skipped'; run.finished_at = Date.now(); }
    }
  });
  return { automation_id: id, status: 'checked', changes: events.length };
}
