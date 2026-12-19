import { randomUUID } from 'node:crypto';
import { digest, ToolError } from './tool-query.js';
import { readStoreCollections, readStoreEntry, updateStoreCollections } from './store.js';

export function recurringRevision(item) {
  const { revision, ...rest } = item;
  return digest(rest);
}

export function parseRecurringStart(value, now = Date.now()) {
  // Require an explicit timezone to avoid ambiguous local times.
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
    throw new ToolError('VALIDATION_ERROR', 'زمان آغاز باید تاریخ و ساعت همراه منطقه زمانی باشد.');
  }
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time < now || time > now + 366 * 86400000) {
    throw new ToolError('VALIDATION_ERROR', 'زمان آغاز باید در یک سال آینده باشد.');
  }
  return time;
}

export function publicRecurring(item) {
  const { session_family_id, user_id, ...safe } = item;
  return safe;
}

// The store is single-instance. On startup, a claimed occurrence has an
// uncertain outcome and must never be retried automatically.
export async function recoverRecurringRuns(store, now = Date.now()) {
  await updateStoreCollections(store, ['recurringRuns', 'recurringTemplates'], (state) => {
    for (const run of state.recurringRuns ?? []) {
      if (run.status !== 'running') continue;
      run.status = 'unknown'; run.finished_at = now;
      const rule = state.recurringTemplates?.[run.schedule_id];
      if (rule?.running_id === run.run_id) {
        rule.enabled = false; delete rule.running_id;
        rule.updated_at = now; rule.revision = recurringRevision(rule);
      }
    }
  });
}

// Claim each occurrence durably before calling the local Cloud service.
// An interrupted or uncertain execution is disabled for manual review.
export async function runDueRecurringTemplates({ store, execute, now = Date.now() }) {
  const due = await readStoreCollections(store, ['recurringTemplates'], (state) => Object.values(state.recurringTemplates ?? {})
    .filter((r) => !r.deleted && r.enabled && r.next_run_at <= now).slice(0, 10).map((r) => r.id));
  const results = [];
  for (const id of due) {
    const claim = await updateStoreCollections(store, ['recurringRuns', 'recurringTemplates'], (state) => {
      const rule = state.recurringTemplates?.[id];
      if (!rule || rule.deleted || !rule.enabled || rule.next_run_at > now) return null;
      state.recurringRuns ??= [];
      // A previous process may have stopped after claiming this occurrence.
      const prior = state.recurringRuns.find((run) => run.schedule_id === id && run.status === 'running');
      if (prior) {
        prior.status = 'unknown'; prior.finished_at = now;
        rule.enabled = false; rule.updated_at = now; rule.revision = recurringRevision(rule);
        return null;
      }
      const run = { run_id: randomUUID(), schedule_id: id, user_id: rule.user_id, workspace_id: rule.workspace_id,
        due_at: rule.next_run_at, started_at: now, status: 'running' };
      state.recurringRuns.push(run);
      if (state.recurringRuns.length > 2000) state.recurringRuns = state.recurringRuns.slice(-2000);
      // Do not catch up missed periods by creating many pages.
      rule.next_run_at = now + rule.interval_seconds * 1000;
      rule.running_id = run.run_id;
      rule.updated_at = now; rule.revision = recurringRevision(rule);
      return { rule: structuredClone(rule), run };
    });
    if (!claim) continue;
    let status = 'completed', pageId, code;
    try {
      const current = await readStoreEntry(store, 'recurringTemplates', id);
      if (!current?.enabled || current.running_id !== claim.run.run_id) throw new ToolError('PERMISSION_DENIED', 'زمان‌بندی متوقف شده است.');
      const result = await execute(claim.rule, claim.run);
      pageId = result.page_id;
    } catch (error) {
      status = 'unknown'; code = error instanceof ToolError ? error.code : 'UPSTREAM_ERROR';
    }
    await updateStoreCollections(store, ['recurringRuns', 'recurringTemplates'], (state) => {
      const run = state.recurringRuns?.find((r) => r.run_id === claim.run.run_id);
      const rule = state.recurringTemplates?.[id];
      if (run) Object.assign(run, { status, finished_at: now, ...(pageId ? { page_id: pageId } : {}), ...(code ? { error_code: code } : {}) });
      if (rule?.running_id === claim.run.run_id) {
        delete rule.running_id;
        if (status !== 'completed') rule.enabled = false;
        rule.updated_at = now; rule.revision = recurringRevision(rule);
      }
    });
    results.push({ schedule_id: id, status });
  }
  return results;
}
