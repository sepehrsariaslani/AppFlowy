import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_WATCH_EVENTS, MAX_WATCH_RULES, pollAutomationWatch, pollAutomationWatches, recoverAutomationWatches, validateAutomationWatchSet } from './automation-watches.js';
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

test('allows independent rules and rejects cycles and excessive rules in one database', () => {
  const rule = (id, from, to) => ({ automation_id: id, workspace_id: 'w', database_id: 'd', enabled: true,
    trigger: 'field_changed', trigger_field_id: from, cells: { [to]: 'value' } });
  const a = rule('a', 'status', 'label'), b = rule('b', 'label', 'amount');
  assert.doesNotThrow(() => validateAutomationWatchSet([a], b));
  assert.throws(() => validateAutomationWatchSet([a, b], rule('c', 'amount', 'status')), e => e.code === 'VALIDATION_ERROR');
  const full = Array.from({ length: MAX_WATCH_RULES }, (_, i) => rule(String(i), 'a' + i, 'b' + i));
  assert.throws(() => validateAutomationWatchSet(full, rule('extra', 'x', 'y')), e => e.code === 'LIMIT_EXCEEDED');
  assert.doesNotThrow(() => validateAutomationWatchSet([{ ...a, database_id: 'other' }], rule('c', 'label', 'status')));
});

test('defers excess changes without losing their baseline', async () => {
  const store = fixture(), calls = [];
  const size = MAX_WATCH_EVENTS + 3;
  await store.update(s => { s.automationWatches.a.snapshot = Object.fromEntries(Array.from({ length: size }, (_, i) =>
    ['row' + i, { value_hash: 'old', revision: '1' }])); });
  const current = Object.fromEntries(Array.from({ length: size }, (_, i) => ['row' + i, { value_hash: 'new', revision: '2' }]));
  const options = { store, authorize: async () => ({}), snapshot: async () => current,
    execute: async (_, rule, event) => { calls.push(event.row_id); } };
  assert.equal((await pollAutomationWatch(options)).changes, MAX_WATCH_EVENTS);
  assert.equal((await pollAutomationWatch(options)).changes, 3);
  assert.equal((await pollAutomationWatch(options)).changes, 0);
  assert.equal(new Set(calls).size, size);
});

test('rotates through rules without polling the same rule twice in one tick', async () => {
  const store = fixture();
  await store.update(s => {
    for (let i = 1; i < 6; i++) {
      const id = 'rule' + i;
      s.automations[id] = { ...s.automations.a, automation_id: id };
      s.automationWatches[id] = { snapshot: {}, checked_at: 1 };
    }
  });
  const options = { store, now: 10, authorize: async () => ({}), snapshot: async () => ({}), execute: async () => {} };
  const first = await pollAutomationWatches(options), second = await pollAutomationWatches(options);
  assert.equal(first.length, 4); assert.equal(new Set(first.map(r => r.automation_id)).size, 4);
  assert.ok(second.some(r => !first.some(p => p.automation_id === r.automation_id)));
});
