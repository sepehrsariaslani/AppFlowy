import assert from 'node:assert/strict';
import test from 'node:test';
import { pollAutomationWatch, recoverAutomationWatches } from './automation-watches.js';
import { ToolError } from './tool-query.js';

function fixture() {
  let state = { automations: { a: { automation_id: 'a', user_id: 'u', workspace_id: 'w', database_id: 'd',
    trigger: 'field_changed', trigger_field_id: 'status', enabled: true, session_family_id: 's', version: 1, revision: 'r' } },
  automationWatches: { a: { snapshot: { row: { value_hash: 'old', revision: '1' } }, checked_at: 1 } } };
  let queue = Promise.resolve();
  return {
    async read(fn) { await queue; return fn(structuredClone(state)); },
    async update(fn) {
      const op = queue.then(async () => { const next = structuredClone(state), result = await fn(next); state = next; return result; });
      queue = op.catch(() => {}); return op;
    },
  };
}

test('records observed changes once and baselines new rows', async () => {
  const store = fixture(), calls = [];
  const options = { store, now: 10, authorize: async () => ({}),
    snapshot: async () => ({ row: { value_hash: 'new', revision: '2' }, added: { value_hash: 'x', revision: '3' } }),
    execute: async (_, rule, event) => { calls.push(event.row_id); return { status: 'skipped' }; } };
  assert.equal((await pollAutomationWatch(options)).changes, 1);
  assert.equal((await pollAutomationWatch(options)).changes, 0);
  assert.deepEqual(calls, ['row']);
  const runs = await store.read(s => s.automationWatchRuns);
  assert.equal(runs[0].status, 'skipped');
});

test('disables on lost access and never retries an uncertain execution', async () => {
  const store = fixture();
  await pollAutomationWatch({ store, authorize: async () => { throw new ToolError('PERMISSION_DENIED', 'denied'); },
    snapshot: async () => { throw Error('unexpected'); }, execute: async () => { throw Error('unexpected'); } });
  assert.equal(await store.read(s => s.automations.a.enabled), false);
  assert.equal(await store.read(s => s.automationWatchRuns[0].error_code), 'PERMISSION_DENIED');
  const second = fixture(); let attempts = 0;
  const options = { store: second, authorize: async () => ({}),
    snapshot: async () => ({ row: { value_hash: 'new', revision: '2' } }),
    execute: async () => { attempts++; throw Error('connection lost'); } };
  await pollAutomationWatch(options); assert.equal(await pollAutomationWatch(options), null);
  assert.equal(attempts, 1);
  assert.equal(await second.read(s => s.automationWatchRuns[0].status), 'unknown');
});

test('recovers interrupted scans without replaying pending or running actions', async () => {
  const store = fixture();
  await store.update(s => { s.automationWatches.a.running = true; s.automationWatchRuns = [
    { automation_id: 'a', status: 'running' }, { automation_id: 'a', status: 'pending' },
  ]; });
  await recoverAutomationWatches(store, 20);
  const state = await store.read(s => s);
  assert.equal(state.automations.a.enabled, false);
  assert.equal(state.automations.a.session_family_id, undefined);
  assert.deepEqual(state.automationWatchRuns.map(r => r.status), ['unknown', 'skipped']);
});
