import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudApi, toolFailure } from './server.js';

const path = '/api/workspace/test/collab/object/permission?collab_type=1';

test('Cloud code 1012 is reported as a permission failure without retrying', async () => {
  let calls = 0;
  const cloud = createCloudApi({ cloudBaseUrl: 'http://cloud' }, async () => {
    calls++;
    return Response.json({ code: 1012, message: 'Not enough permissions' });
  });
  await assert.rejects(cloud(path, 'token'), (error) => {
    const result = toolFailure(error);
    assert.equal(result.code, 'PERMISSION_DENIED');
    assert.equal(result.retryable, false);
    assert.equal(result.details.cloud_code, 1012);
    assert.equal(result.details.stage, 'permission_read');
    return true;
  });
  assert.equal(calls, 1);
});

test('unknown Cloud code 1079 remains visible without guessing its meaning', async () => {
  let calls = 0;
  const cloud = createCloudApi({ cloudBaseUrl: 'http://cloud' }, async () => {
    calls++;
    return Response.json({ code: 1079 });
  });
  await assert.rejects(cloud(path, 'token'), (error) => {
    const result = toolFailure(error);
    assert.equal(result.code, 'UPSTREAM_ERROR');
    assert.equal(result.retryable, true);
    assert.equal(result.details.cloud_code, 1079);
    return true;
  });
  assert.equal(calls, 1);
});

test('refreshes only an expired permission proof and still requires a successful response', async () => {
  let calls = 0;
  const busy = { code: 1079, message: 'permission resolver is busy: permission proof expired while completing the batch; retry later' };
  const cloud = createCloudApi({ cloudBaseUrl: 'http://cloud' }, async () =>
    Response.json(++calls < 3 ? busy : { code: 0, data: { can_read: true } }));
  assert.deepEqual(await cloud(path, 'token'), { can_read: true });
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(cloud(path, 'token', { method: 'POST' }), (error) => error.diagnostics.cloud_code === 1079);
  assert.equal(calls, 1);
});

test('HTTP rate limiting remains a rate limit after bounded retries', async () => {
  let calls = 0;
  const cloud = createCloudApi({ cloudBaseUrl: 'http://cloud' }, async () => { calls++; return new Response('', { status: 429 }); });
  await assert.rejects(cloud(path, 'token'), (error) => {
    const result = toolFailure(error);
    assert.equal(result.code, 'RATE_LIMITED');
    assert.equal(result.details.upstream_status, 429);
    return true;
  });
  assert.equal(calls, 3);
});

test('safe diagnostics distinguish field, row and profile requests without exposing identifiers', async () => {
  const cloud = createCloudApi({ cloudBaseUrl: 'http://cloud' }, async () => Response.json({ code: 1012 }));
  for (const [url, method, stage] of [
    ['/api/workspace/w/database/private-id/fields', 'GET', 'database_fields_read'],
    ['/api/workspace/w/database/private-id/row', 'POST', 'database_rows_write'],
    ['/api/workspace/w/folder?root_view_id=private-id&depth=1', 'GET', 'folder_read'],
    ['/api/user/profile', 'GET', 'user_profile_read'],
  ]) {
    await assert.rejects(cloud(url, 'token', { method }), (error) => {
      const details = toolFailure(error).details;
      assert.equal(details.stage, stage);
      assert.equal(details.method, method);
      assert.doesNotMatch(JSON.stringify(details), /private-id|token/);
      return true;
    });
  }
});
