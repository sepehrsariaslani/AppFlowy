import assert from 'node:assert/strict';
import test from 'node:test';
import { createCloudApi, toolFailure } from './server.js';
import { databaseAccess } from './workspace-tools.js';

const workspace = '12345678-1234-4234-8234-123456789abc';
const database = '12345678-1234-4234-8234-123456789aaa';
const view = '12345678-1234-4234-8234-123456789bbb';
const base = '/api/workspace/' + workspace;
const isPermissionDenied = (error) => toolFailure(error).code === 'PERMISSION_DENIED';

function fixture({ writable = true, directCode = 1012, pageCode = 1012, pageView, rootCode = 0, tree } = {}) {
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
    if (url.pathname === `${base}/page-view/${view}`) {
      return reply(pageCode, { view: pageView ?? { view_id: view, layout: 2, is_locked: false } });
    }
    if (url.pathname === `${base}/folder`) {
      assert.equal(url.searchParams.get('depth'), '10');
      return reply(rootCode, tree ?? { view_id: workspace, children: [{ view_id: view, is_locked: false }] });
    }
    throw new Error('Unexpected request');
  });
  return { cloud, calls };
}

test('reads the specific unlocked database view without requiring a folder migration', async () => {
  const { cloud, calls } = fixture({ pageCode: 0 });
  await databaseAccess(cloud, 'token', base, database, true);
  assert.deepEqual(calls.map(({ path }) => path), [
    `${base}/collab/${database}/permission`, `${base}/folder`, `${base}/page-view/${view}`,
  ]);
  assert.ok(calls.every(({ method }) => method === 'GET'));
});

test('rejects locked, mismatched and orphaned page views even with database write access', async () => {
  for (const pageView of [
    { view_id: view, layout: 2, is_locked: true },
    { view_id: 'other', layout: 2, is_locked: false },
    { view_id: view, layout: 2 },
    { view_id: view, layout: 0, is_locked: false },
    { view_id: view, layout: 0, is_locked: false, extra: { is_database_container: true, database_id: 'other' } },
  ]) {
    const { cloud } = fixture({ pageCode: 0, pageView });
    await assert.rejects(databaseAccess(cloud, 'token', base, database, true), isPermissionDenied);
  }
  const container = fixture({ pageCode: 0, pageView: {
    view_id: view, layout: 0, is_locked: null, extra: { is_database_container: true, database_id: database },
  } });
  await databaseAccess(container.cloud, 'token', base, database, true);
});

test('uses the exact unlocked view in the authorized workspace tree when the page endpoint is denied', async () => {
  const { cloud, calls } = fixture();
  await databaseAccess(cloud, 'token', base, database, true);
  assert.equal(calls.length, 4);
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
  await assert.rejects(databaseAccess(denied.cloud, 'token', base, database, true), (error) => {
    assert.equal(toolFailure(error).code, 'PERMISSION_DENIED');
    assert.equal(error.diagnostics.lookup, 'workspace_tree_after_page_denial');
    return true;
  });
});

test('does not fall back for other Cloud errors or successful direct reads', async () => {
  const denied = fixture({ directCode: 1079 });
  await assert.rejects(databaseAccess(denied.cloud, 'token', base, database, true));
  assert.equal(denied.calls.length, 2);
  const direct = fixture({ directCode: 0 });
  await databaseAccess(direct.cloud, 'token', base, database, true);
  assert.equal(direct.calls.length, 2);
});
