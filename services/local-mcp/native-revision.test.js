import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { nativeRevision, requireRevision, withNativeWriteLock } from './native-revision.js';
import { cloudDiagnostics } from './cloud-diagnostics.js';

test('native revisions describe visible data, independent of Yjs history and key insertion order', () => {
  const a = new Y.Doc(), b = new Y.Doc();
  try {
    const first = a.getMap('data'), second = b.getMap('data');
    first.set('z', { b: 2, a: 1 }); first.set('a', 'متن');
    first.set('temporary', 'old'); first.delete('temporary');
    second.set('a', 'متن'); second.set('z', { a: 1, b: 2 });
    assert.notDeepEqual(Y.encodeStateAsUpdate(a), Y.encodeStateAsUpdate(b));
    assert.equal(nativeRevision(a), nativeRevision(b));
    const before = nativeRevision(a);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(a));
    assert.equal(nativeRevision(a), before);
    first.set('a', 'تغییر');
    assert.notEqual(nativeRevision(a), before);
    assert.throws(() => requireRevision(nativeRevision(a), before), (e) =>
      e.code === 'VERSION_CONFLICT' && e.details.expected_revision === before &&
      e.details.current_revision === nativeRevision(a));
  } finally { a.destroy(); b.destroy(); }
});

test('native revisions retain rich text formatting and binary differences', () => {
  const doc = new Y.Doc(), root = doc.getMap('data');
  try {
    const text = new Y.Text(); root.set('text', text); text.insert(0, 'hello');
    root.set('bytes', Uint8Array.from([1, 2]));
    const before = nativeRevision(doc);
    text.format(0, 5, { bold: true });
    assert.notEqual(nativeRevision(doc), before);
    const formatted = nativeRevision(doc);
    root.set('bytes', Uint8Array.from([1, 3]));
    assert.notEqual(nativeRevision(doc), formatted);
  } finally { doc.destroy(); }
});

test('serializes writes per resource and releases the lock after failure', async () => {
  const events = [];
  const first = withNativeWriteLock('db', async () => { events.push('first'); await new Promise((r) => setTimeout(r, 10)); throw Error('failed'); });
  const second = withNativeWriteLock('db', async () => { events.push('second'); });
  await assert.rejects(first); await second;
  assert.deepEqual(events, ['first', 'second']);
});

test('cloud diagnostics expose safe codes and stages without relaying private payloads', () => {
  const response = new Response('', { status: 500, headers: { 'x-request-id': '12345678-1234-4234-8234-123456789abc' } });
  const result = cloudDiagnostics('/api/workspace/v1/private/collab/id/web-update', 'POST', response,
    { code: 1055, message: 'Bearer secret-token user@example.com' }, 'http');
  assert.equal(result.stage, 'collab_write'); assert.equal(result.cloud_code, 1055);
  assert.equal(result.upstream_status, 500); assert.equal(result.request_id, '12345678-1234-4234-8234-123456789abc');
  assert.doesNotMatch(JSON.stringify(result), /secret|example|Bearer/);
  assert.equal(cloudDiagnostics('/collab/id', 'GET', response, { code: -2, message: 'Record not found' }).cloud_message, 'Record not found');
});

test('normalizes count calls without modifying quoted properties or comments', async () => {
  const { normalizeFormulaInput } = await import('./formula-input.js');
  const { validateFormula, previewFormula } = await import('./formula-validator.js');
  const fields = [{ id: 'r', name: 'count(کالا)', type: 10 }];
  const expression = normalizeFormulaInput('count(prop("count(کالا)")) /* count(x) */');
  assert.equal(expression, 'length(prop("count(کالا)")) /* count(x) */');
  assert.equal(validateFormula(expression, fields), 'number');
  assert.equal(previewFormula(expression, fields, { r: ['الف', 'ب'] }).value.value, 2);
});
