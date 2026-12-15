import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRecurringStart, recoverRecurringRuns, runDueRecurringTemplates } from './recurring-templates.js';
import { executeExtended } from './workspace-tools.js';
import { ToolError } from './tool-query.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const template = '12345678-1234-4234-8234-123456789aaa';
const parent = '12345678-1234-4234-8234-123456789bbb';
const user = '12345678-1234-4234-8234-123456789ccc';
function memoryStore() {
  let state = {}, queue = Promise.resolve();
  return {
    async read(fn) { await queue; return fn(structuredClone(state)); },
    async update(fn) {
      const op = queue.then(async () => { const next = structuredClone(state), result = await fn(next); state = next; return result; });
      queue = op.catch(() => {}); return op;
    },
  };
}

test('creates disabled schedules, requires consent and runs each occurrence once', async () => {
  const store = memoryStore();
  const cloud = async (path) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path.includes('/template-center/template/')) return { view_id: template };
    if (path.includes('/published-info/')) return { view_id: template, duplicate_enabled: true, namespace: 'test', publish_name: 'name' };
    if (path.includes('/folder?')) return { view_id: parent, access_level: 50, is_space: true };
    throw Error('Unexpected request ' + path);
  };
  const ctx = { cloud, token: 'test', workspaceId: ws, userId: user, scope: 'read write offline_access', sessionId: 'session', store };
  const first = Date.now() + 60000;
  const create = { name: 'قالب هفتگی', template_id: template, parent_id: parent,
    first_run_at: new Date(first).toISOString(), interval_seconds: 3600, idempotency_key: 'recurring-create-1' };
  const rule = await executeExtended('create_recurring_template', create, ctx);
  assert.equal(rule.enabled, false);
  await assert.rejects(executeExtended('enable_recurring_template', { schedule_id: rule.id, expected_revision: rule.revision,
    confirm: true, idempotency_key: 'recurring-enable-1' }, { ...ctx, scope: 'read write' }), e => e.code === 'PERMISSION_DENIED');
  const enabled = await executeExtended('enable_recurring_template', { schedule_id: rule.id, expected_revision: rule.revision,
    confirm: true, idempotency_key: 'recurring-enable-1' }, ctx);
  assert.equal(enabled.enabled, true); assert.equal(enabled.session_family_id, undefined);
  let calls = 0;
  const execute = async (r) => { calls++; assert.equal(r.session_family_id, 'session'); return { page_id: parent }; };
  await Promise.all([runDueRecurringTemplates({ store, execute, now: first }), runDueRecurringTemplates({ store, execute, now: first })]);
  assert.equal(calls, 1);
  const runs = await executeExtended('get_recurring_template_runs', { schedule_id: rule.id }, ctx);
  assert.equal(runs[0].status, 'completed');
  await runDueRecurringTemplates({ store, now: first + 3600000, execute: async () => { throw new ToolError('PERMISSION_DENIED', 'denied'); } });
  const stopped = await executeExtended('get_recurring_template', { schedule_id: rule.id }, ctx);
  assert.equal(stopped.enabled, false);
  assert.equal((await executeExtended('get_recurring_template_runs', { schedule_id: rule.id }, ctx))[0].status, 'unknown');
  await assert.rejects(executeExtended('get_recurring_template', { schedule_id: rule.id }, { ...ctx, userId: 'other' }),
    e => e.code === 'RESOURCE_NOT_FOUND');
});

test('rejects ambiguous time and recovers interrupted occurrences without retrying', async () => {
  assert.throws(() => parseRecurringStart('2027-01-01T10:00:00'), e => e.code === 'VALIDATION_ERROR');
  const store = memoryStore();
  await store.update((s) => {
    s.recurringTemplates = { a: { id: 'a', enabled: true, running_id: 'r', next_run_at: 1 } };
    s.recurringRuns = [{ run_id: 'r', schedule_id: 'a', status: 'running' }];
  });
  await recoverRecurringRuns(store, 10);
  const state = await store.read(s => s);
  assert.equal(state.recurringTemplates.a.enabled, false);
  assert.equal(state.recurringRuns[0].status, 'unknown');
  assert.deepEqual(await runDueRecurringTemplates({ store, now: 20, execute: () => { throw Error('unexpected'); } }), []);
});
