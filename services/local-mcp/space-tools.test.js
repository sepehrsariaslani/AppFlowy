import assert from 'node:assert/strict';
import test from 'node:test';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const spaceId = '12345678-1234-4234-8234-123456789aaa';
function fixture() {
  const space = { view_id: spaceId, name: 'مدیریت', is_space: true, is_private: true, extra: { is_space: true, space_permission: 1 } };
  const permission = { visibility: 'private', owner_access_level: 50, member_default_access_level: 30,
    everyone_else_access_level: null, invite_policy: 'owners_only', sidebar_edit_policy: 'owners_only',
    invite_link_enabled: false, security: { disable_guests: true, disable_public_links: true, disable_export: false } };
  let writes = 0, canManage = true;
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud'), p = url.pathname;
    if (p === '/api/workspace') return [{ workspace_id: ws, role: 'Owner' }];
    if (p.endsWith('/spaces/' + spaceId + '/permission')) {
      if (options.method === 'PATCH') { Object.assign(permission, options.body); writes++; }
      return { space_id: spaceId, permission: structuredClone(permission), can_manage_space: canManage };
    }
    if (p.endsWith('/folder')) return url.searchParams.has('root_view_id')
      ? { ...space, access_level: 50, is_locked: false } : { children: [space, { view_id: ws, is_space: false }] };
    if (p.endsWith('/page-view/' + spaceId)) return { view: structuredClone(space) };
    if (p.endsWith('/update-name')) { space.name = options.body.name; writes++; return null; }
    throw Error('unexpected path: ' + p);
  };
  return { context: { cloud, token: 'test', workspaceId: ws, userId: 'owner' }, writes: () => writes,
    deny: () => { canManage = false; } };
}

test('lists only spaces and updates names with revision checks', async () => {
  const f = fixture();
  const spaces = await executeExtended('list_spaces', {}, f.context);
  assert.equal(spaces.length, 1);
  const current = await executeExtended('get_space', { space_id: spaceId }, f.context);
  const args = { space_id: spaceId, name: 'نام تازه', expected_revision: current.revision, idempotency_key: 'space-name-1' };
  const updated = await executeExtended('update_space', args, f.context);
  assert.equal(updated.space.name, 'نام تازه');
  await assert.rejects(executeExtended('update_space', args, f.context), (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(f.writes(), 1);
});

test('requires space management permission and current policy revision', async () => {
  const f = fixture();
  const current = await executeExtended('get_space_permissions', { space_id: spaceId }, f.context);
  const args = { space_id: spaceId, permission: { ...current.permission, invite_link_enabled: true },
    expected_revision: current.revision, confirm: true, idempotency_key: 'space-policy-1' };
  f.deny();
  await assert.rejects(executeExtended('set_space_permissions', args, f.context), (e) => e.code === 'PERMISSION_DENIED');
  assert.equal(f.writes(), 0);
});

test('updates a confirmed space policy and rejects a stale policy revision', async () => {
  const f = fixture();
  const current = await executeExtended('get_space_permissions', { space_id: spaceId }, f.context);
  const args = { space_id: spaceId, permission: { ...current.permission, invite_link_enabled: true },
    expected_revision: current.revision, confirm: true, idempotency_key: 'space-policy-2' };
  const updated = await executeExtended('set_space_permissions', args, f.context);
  assert.equal(updated.permission.invite_link_enabled, true);
  assert.notEqual(updated.revision, current.revision);
  await assert.rejects(executeExtended('set_space_permissions', args, f.context), (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(f.writes(), 1);
});
