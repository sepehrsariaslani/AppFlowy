import { randomUUID } from 'node:crypto';
import { digest, ToolError } from './tool-query.js';
import { readStoreCollections, updateStoreCollections } from './store.js';

export const MAX_WATCH_ROWS = 100;
export const MAX_WATCH_RULES = 8;
export const MAX_WATCH_EVENTS = 10;

// Rules that write another rule's trigger form a directed dependency graph.
// Check it inside the same store update that enables the new rule.
export function validateAutomationWatchSet(rules, candidate) {
  const active = rules.filter((rule) => rule.enabled && !rule.deleted && rule.trigger === 'field_changed' &&
    rule.workspace_id === candidate.workspace_id && rule.database_id === candidate.database_id &&
    rule.automation_id !== candidate.automation_id).concat(candidate);
  if (active.length > MAX_WATCH_RULES) throw new ToolError('LIMIT_EXCEEDED', 'تعداد محرک‌های فعال پایگاه بیش از حد مجاز است.');
  const edges = new Map(), visiting = new Set(), done = new Set();
  for (const rule of active) {
    const from = rule.trigger_field_id;
    if (!from) throw new ToolError('VALIDATION_ERROR', 'فیلد محرک معتبر نیست.');
    if (!edges.has(from)) edges.set(from, new Set());
    for (const field of Object.keys(rule.cells ?? {})) edges.get(from).add(field);
  }
  function visit(field) {
    if (visiting.has(field)) throw new ToolError('VALIDATION_ERROR', 'گردش‌کارها چرخه تغییر فیلد ایجاد می‌کنند.');
    if (done.has(field)) return;
    visiting.add(field);
    for (const next of edges.get(field) ?? []) visit(next);
    visiting.delete(field); done.add(field);
  }
  for (const field of edges.keys()) visit(field);
}

function disable(rule, now) {
  rule.enabled = false; delete rule.session_family_id;
  rule.version++; rule.updated_at = now;
  const { revision, ...content } = rule;
  rule.revision = digest(content);
}

// An interrupted scan may already have written data. Never replay it automatically.
export async function recoverAutomationWatches(store, now = Date.now()) {
  await updateStoreCollections(store, ['automations', 'automationWatches', 'automationWatchRuns'], (state) => {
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

// New rows establish a baseline. Intermediate changes
// between polls cannot be observed. All writes use the ordinary audited tool.
export async function pollAutomationWatch({ store, authorize, snapshot, execute, now = Date.now(), excludeIds = new Set() }) {
  const rule = await readStoreCollections(store, ['automations', 'automationWatches'], (state) => Object.values(state.automations ?? {})
    .filter((r) => r.enabled && !r.deleted && r.trigger === 'field_changed' && !excludeIds.has(r.automation_id) && state.automationWatches?.[r.automation_id])
    .sort((a, b) => state.automationWatches[a.automation_id].checked_at - state.automationWatches[b.automation_id].checked_at)[0]);
  if (!rule) return null;
  const id = rule.automation_id;
  let context, current;
  try {
    context = await authorize(rule);
    current = await snapshot(context, rule.database_id, rule.trigger_field_id);
  } catch (error) {
    await updateStoreCollections(store, ['automations', 'automationWatches', 'automationWatchRuns'], (state) => {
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
  const events = await updateStoreCollections(store, ['automations', 'automationWatches', 'automationWatchRuns'], (state) => {
    const r = state.automations?.[id], watch = state.automationWatches?.[id];
    if (!r?.enabled || r.revision !== rule.revision || !watch || watch.running) return null;
    const allChanged = Object.entries(current).filter(([row, value]) =>
      watch.snapshot[row] && watch.snapshot[row].value_hash !== value.value_hash);
    const changed = allChanged.slice(0, MAX_WATCH_EVENTS);
    const previous = watch.snapshot;
    watch.snapshot = { ...current };
    for (const [row] of allChanged.slice(MAX_WATCH_EVENTS)) watch.snapshot[row] = previous[row];
    watch.checked_at = now; watch.running = changed.length > 0;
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
    const claimed = await updateStoreCollections(store, ['automations', 'automationWatchRuns'], (state) => {
      const r = state.automations?.[id], run = state.automationWatchRuns?.find((x) => x.run_id === event.run_id);
      if (!r?.enabled || r.revision !== rule.revision || !run || run.status !== 'pending') return false;
      run.status = 'running'; return true;
    });
    if (!claimed) break;
    let status = 'completed', code;
    try { const result = await execute(context, rule, event); if (result?.status === 'skipped') status = 'skipped'; }
    catch (error) { status = 'unknown'; code = error instanceof ToolError ? error.code : 'UPSTREAM_ERROR'; }
    await updateStoreCollections(store, ['automations', 'automationWatchRuns'], (state) => {
      const run = state.automationWatchRuns?.find((x) => x.run_id === event.run_id);
      if (run) { run.status = status; run.finished_at = Date.now(); if (code) run.error_code = code; }
      const r = state.automations?.[id];
      if (status === 'unknown' && r?.revision === rule.revision) disable(r, Date.now());
    });
    if (status === 'unknown') break;
  }
  await updateStoreCollections(store, ['automationWatches', 'automationWatchRuns'], (state) => {
    const watch = state.automationWatches?.[id];
    if (watch) watch.running = false;
    for (const run of state.automationWatchRuns ?? []) {
      if (run.automation_id === id && run.status === 'pending') { run.status = 'skipped'; run.finished_at = Date.now(); }
    }
  });
  return { automation_id: id, status: 'checked', changes: events.length };
}

// Visit at most four rules per tick. Oldest checks run first across ticks.
export async function pollAutomationWatches(options) {
  const visited = new Set(), results = [];
  for (let i = 0; i < 4; i++) {
    const result = await pollAutomationWatch({ ...options, excludeIds: visited });
    if (!result) break;
    visited.add(result.automation_id); results.push(result);
  }
  return results;
}
