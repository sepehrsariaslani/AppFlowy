import assert from 'node:assert/strict';
import test from 'node:test';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const template = '12345678-1234-4234-8234-123456789aaa';
const space = '12345678-1234-4234-8234-123456789bbb';
const copy = '12345678-1234-4234-8234-123456789ccc';
const code = (expected) => (error) => error.code === expected;

function fixture() {
  let enabled = true, writable = true, layout = 0, isSpace = true, writes = 0;
  const cloud = async (path, token, options = {}) => {
    if (path.startsWith('/api/workspace?')) return [{ workspace_id: ws, role: 'Owner' }];
    if (path === '/api/template-center/template/' + template) {
      if (options.method) { writes++; return null; }
      return { view_id: template, name: 'قالب', related_templates: [] };
    }
    if (path.includes('/folder?')) {
      const id = new URL(path, 'http://cloud').searchParams.get('root_view_id');
      return { view_id: id, access_level: writable ? 50 : 10, is_space: isSpace };
    }
    if (path === '/api/workspace/v1/published-info/' + template) return {
      view_id: template, namespace: 'local', publish_name: 'template', duplicate_enabled: enabled,
    };
    if (path === '/api/workspace/v1/published/local/template') return { view: { view_id: template, layout } };
    if (path.endsWith('/published-duplicate')) {
      writes++;
      assert.deepEqual(options.body, { published_collab_type: layout === 0 ? 0 : 1,
        published_view_id: template, dest_view_id: space });
      return { view_id: copy, database_mappings: {} };
    }
    throw new Error('Unexpected cloud path: ' + path);
  };
    return { context: { cloud, token: 'test', workspaceId: ws, origin: 'https://app.example.com', scope: 'read admin delete' }, writes: () => writes,
    enable: (v) => { enabled = v; }, writable: (v) => { writable = v; },
    layout: (v) => { layout = v; }, space: (v) => { isSpace = v; } };
}

test('copies a published template into a writable space using the web contract', async () => {
  const f = fixture();
  assert.equal((await executeExtended('get_template', { template_id: template }, f.context)).name, 'قالب');
  const args = { template_id: template, parent_id: space, idempotency_key: 'template-copy-1' };
  assert.equal((await executeExtended('apply_template', args, f.context)).page_id, copy);
  f.layout(2);
  assert.equal((await executeExtended('apply_template', args, f.context)).page_id, copy);
  assert.equal(f.writes(), 2);
});

test('rejects disabled, unsupported and unauthorized template copies before writing', async () => {
  const f = fixture(), args = { template_id: template, parent_id: space, idempotency_key: 'template-copy-2' };
  f.enable(false);
  await assert.rejects(executeExtended('apply_template', args, f.context), code('PERMISSION_DENIED'));
  f.enable(true); f.writable(false);
  await assert.rejects(executeExtended('apply_template', args, f.context), code('PERMISSION_DENIED'));
  f.writable(true); f.space(false);
  await assert.rejects(executeExtended('apply_template', args, f.context), code('VALIDATION_ERROR'));
  f.space(true); f.layout(4);
  await assert.rejects(executeExtended('apply_template', args, f.context), code('UNSUPPORTED_CAPABILITY'));
  assert.equal(f.writes(), 0);
});

test('template metadata changes require a current revision and deletion permission', async () => {
  const f = fixture();
  const { revision } = await executeExtended('get_template', { template_id: template, include_revision: true }, f.context);
  const update = { template_id: template, name: 'قالب تازه', description: 'توضیح', about: 'درباره',
    creator_id: space, category_ids: [space], expected_revision: revision, confirm: true, idempotency_key: 'template-update-1' };
  await assert.rejects(executeExtended('update_template', { ...update, expected_revision: '0'.repeat(64) }, f.context), code('VERSION_CONFLICT'));
  await executeExtended('update_template', update, f.context);
  const remove = { template_id: template, expected_revision: revision, confirm: true, idempotency_key: 'template-delete-1' };
  await assert.rejects(executeExtended('delete_template', remove, { ...f.context, scope: 'read admin' }), code('PERMISSION_DENIED'));
  await assert.rejects(executeExtended('delete_template', { ...remove, confirm: false }, f.context), code('VALIDATION_ERROR'));
  await executeExtended('delete_template', remove, f.context);
  assert.equal(f.writes(), 2);
});
