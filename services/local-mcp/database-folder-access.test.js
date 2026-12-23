import assert from 'node:assert/strict';
import test from 'node:test';
import { createCloudApi, toolFailure } from './server.js';
import { databaseAccess } from './workspace-tools.js';

const workspace = '12345678-1234-4234-8234-123456789abc';
const database = '12345678-1234-4234-8234-123456789aaa';
const view = '12345678-1234-4234-8234-123456789bbb';
const base = '/api/workspace/' + workspace;
const isPermissionDenied = (error) => toolFailure(error).code === 'PERMISSION_DENIED';

function fixture({ writable = true, directCode = 1012, rootCode = 0, tree } = {}) {
  const calls = [];
  const cloud = createCloudApi({ cloudBaseUrl: 'http://cloud' }, async (url, options) => {
    calls.push({ path: url.pathname, query: url.searchParams, method: options.method });
    const reply = (code, data) => Response.json({ code, data });
    if (url.pathname === `${base}/collab/${database}/permission`) {
      return reply(0, { object_id: database, collab_type: 1, governing_view_id: view, can_read: true, can_write: writable });
    }
    if (url.pathname === `${base}/folder` && url.searchParams.has('root_view_id')) {
      assert.equal(url.searchParams.get('root_view_id'), view);
      return reply(directCode, { view_id: view, is_locked: false });
    }
    if (url.pathname === `${base}/folder`) {
      assert.equal(url.searchParams.get('depth'), '10');
      return reply(rootCode, tree ?? { view_id: workspace, children: [{ view_id: view, is_locked: false }] });
    }
    throw new Error('Unexpected request');
  });
  return { cloud, calls };
}

test('uses the exact unlocked view in the authorized workspace tree after a subtree denial', async () => {
  const { cloud, calls } = fixture();
  await databaseAccess(cloud, 'token', base, database, true);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(({ method }) => method === 'GET'));
});

test('does not request the tree when database write permission is denied', async () => {
  const { cloud, calls } = fixture({ writable: false });
  await assert.rejects(databaseAccess(cloud, 'token', base, database, true), isPermissionDenied);
  assert.equal(calls.length, 1);
});

test('rejects inaccessible, ambiguous, locked and incomplete workspace trees', async () => {
  for (const tree of [
    { view_id: 'another-workspace', children: [{ view_id: view, is_locked: false }] },
    { view_id: workspace, children: [] },
    { view_id: workspace, children: [{ view_id: view, is_locked: true }] },
    { view_id: workspace, children: [{ view_id: view }] },
    { view_id: workspace, children: [{ view_id: view, is_locked: false }, { view_id: view, is_locked: false }] },
  ]) {
    const { cloud } = fixture({ tree });
    await assert.rejects(databaseAccess(cloud, 'token', base, database, true), isPermissionDenied);
  }
  const denied = fixture({ rootCode: 1012 });
  await assert.rejects(databaseAccess(denied.cloud, 'token', base, database, true), (error) => toolFailure(error).code === 'PERMISSION_DENIED');
});

test('does not fall back for other Cloud errors or successful direct reads', async () => {
  const denied = fixture({ directCode: 1079 });
  await assert.rejects(databaseAccess(denied.cloud, 'token', base, database, true));
  assert.equal(denied.calls.length, 2);
  const direct = fixture({ directCode: 0 });
  await databaseAccess(direct.cloud, 'token', base, database, true);
  assert.equal(direct.calls.length, 2);
});
