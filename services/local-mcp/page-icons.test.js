import test from 'node:test';
import assert from 'node:assert/strict';
import { encodePageIcon, listPageIcons, recolorPageIcon } from './page-icons.js';
import { executeExtended } from './workspace-tools.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const tab = '12345678-1234-4234-8234-123456789bbb';
const container = '12345678-1234-4234-8234-123456789ccc';
const other = '12345678-1234-4234-8234-123456789ddd';
const icon = { type: 'icon', value: 'work_education/task-list', color: '#2ac985' };
function fixture() {
  const calls = [];
  const pages = new Map([
    [tab, { view_id: tab, parent_view_id: container, name: 'نما' }],
    [container, { view_id: container, parent_view_id: other, name: 'پروژه‌ها',
      extra: { is_database_container: true, database_id: db }, icon: null }],
    [other, { view_id: other, name: 'والد', extra: {} }],
  ]);
  let writable = true, locked = false, confirm = true;
  const cloud = async (path, token, options = {}) => {
    calls.push({ path, ...options });
    const url = new URL(path, 'http://cloud');
    if (url.pathname === '/api/workspace') return [{ workspace_id: ws, role: 'Owner' }];
    if (url.pathname.endsWith('/permission')) return { object_id: db, collab_type: 1,
      governing_view_id: tab, can_read: true, can_write: writable };
    if (url.pathname.endsWith('/folder')) return { view_id: url.searchParams.get('root_view_id'),
      access_level: writable ? 50 : 10, is_locked: locked };
    const match = url.pathname.match(/\/page-view\/([^/]+)(\/update-icon)?$/);
    if (match && pages.has(match[1])) {
      const page = pages.get(match[1]);
      if (match[2] && options.method === 'POST') {
        if (confirm) page.icon = options.body.icon;
        return {};
      }
      return { view: structuredClone(page) };
    }
    throw new Error('Unexpected cloud request ' + path);
  };
  return { calls, pages, context: { cloud, token: 'test', workspaceId: ws, userId: 'owner' },
    setWritable: (v) => { writable = v; }, setLocked: (v) => { locked = v; }, setConfirm: (v) => { confirm = v; } };
}
const key = 'icon-test-001';

test('web catalog search, pagination and native icon encoding', () => {
  const found = listPageIcons({ query: 'تسک', limit: 1 });
  assert.equal(found.icons[0].id, icon.value);
  const first = listPageIcons({ limit: 2 });
  const second = listPageIcons({ limit: 2, offset: first.next_offset });
  assert.notEqual(first.icons[0].id, second.icons[0].id);
  assert.ok(first.colors.includes('#2AC985'));
  const encoded = encodePageIcon(icon);
  assert.deepEqual(encoded, { ty: 2, value: '{"color":"#2AC985","groupName":"work_education","iconName":"task-list"}' });
  assert.deepEqual(recolorPageIcon(encoded, ''), encodePageIcon({ ...icon, color: '' }));
  assert.deepEqual(encodePageIcon({ type: 'icon', value: '{"color":"0xFF2AC985","groupName":"work_education","iconName":"task-list"}' }), encoded);
  for (const bad of [{ ...icon, value: 'unknown/icon' }, { ...icon, color: 'red' }, { type: 'icon', value: 'null' },
    { type: 'url', value: 'http://example.test/a' }, { type: 'emoji', value: 'x', color: '#123456' }]) {
    assert.throws(() => encodePageIcon(bad), (error) => error.code === 'VALIDATION_ERROR');
  }
  assert.throws(() => recolorPageIcon({ ty: 0, value: 'x' }, '#123456'), (error) => error.code === 'VALIDATION_ERROR');
});

test('database icon resolves its own container, writes and reads back, then changes color', async () => {
  const f = fixture();
  const before = await executeExtended('get_database_icon', { database_id: db }, f.context);
  assert.equal(before.page_id, container);
  const result = await executeExtended('set_database_icon', { database_id: db, icon, expected_revision: before.revision, idempotency_key: key }, f.context);
  assert.equal(result.page_id, container);
  assert.deepEqual(result.icon, encodePageIcon(icon));
  const color = await executeExtended('set_database_icon_color', { database_id: db, color: '#409BF8',
    expected_revision: result.revision, idempotency_key: key + '-color' }, f.context);
  assert.equal(JSON.parse(color.icon.value).color, '#409BF8');
  assert.equal(f.pages.get(tab).icon, undefined);
  f.pages.get(container).extra.database_id = other;
  const unrelated = await executeExtended('get_database_icon', { database_id: db }, f.context);
  assert.equal(unrelated.page_id, tab);
});

test('locked resources, stale revisions and unconfirmed writes fail safely', async () => {
  const f = fixture();
  f.setLocked(true);
  await assert.rejects(executeExtended('set_page_icon', { page_id: container, icon, idempotency_key: key }, f.context),
    (error) => error.code === 'PERMISSION_DENIED');
  assert.equal(f.calls.filter((call) => call.method === 'POST').length, 0);
  f.setLocked(false);
  await assert.rejects(executeExtended('set_page_icon', { page_id: container, icon,
    expected_revision: 'a'.repeat(64), idempotency_key: key }, f.context), (error) => error.code === 'VERSION_CONFLICT');
  assert.equal(f.calls.filter((call) => call.method === 'POST').length, 0);
  f.setWritable(false);
  await assert.rejects(executeExtended('set_database_icon', { database_id: db, icon, idempotency_key: key }, f.context),
    (error) => error.code === 'PERMISSION_DENIED');
  f.setWritable(true);
  f.setConfirm(false);
  await assert.rejects(executeExtended('set_page_icon', { page_id: container, icon, idempotency_key: key }, f.context),
    (error) => error.code === 'PARTIAL_FAILURE');
});
