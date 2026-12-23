import assert from 'node:assert/strict';
import test from 'node:test';
import * as Y from 'yjs';
import { configureCreatedDatabase, executeExtended } from './workspace-tools.js';
import { describeNativeFields, readNativeDatabase } from './native-database.js';

const ws = '12345678-1234-4234-8234-123456789abc';
const db = '12345678-1234-4234-8234-123456789aaa';
const view = '12345678-1234-4234-8234-123456789bbb';
const rowId = '12345678-1234-4234-8234-123456789ccc';
function fixture(nonempty = false, inlineMode) {
  const doc = new Y.Doc(), rowDoc = new Y.Doc(), database = new Y.Map(), fields = new Y.Map(), views = new Y.Map();
  doc.getMap('data').set('database', database);
  database.set('id', db); database.set('fields', fields); database.set('views', views);
  const v = new Y.Map(), orders = new Y.Array(), settings = new Y.Map(), rows = new Y.Array();
  views.set(view, v); v.set('id', view); v.set('database_id', db); v.set('name', 'جدول'); v.set('layout', 0);
  v.set('field_orders', orders); v.set('field_settings', settings); v.set('row_orders', rows);
  rows.push([{ id: rowId }]);
  for (const [id, name, ty, primary] of [['f_name_01', 'Name', 0, true], ['f_type_02', 'Type', 3, false], ['f_done_03', 'Done', 5, false]]) {
    const field = new Y.Map(), setting = new Y.Map();
    fields.set(id, field); field.set('id', id); field.set('name', name); field.set('ty', ty);
    field.set('is_primary', primary); field.set('type_option', new Y.Map());
    orders.push([{ id }]); settings.set(id, setting);
  }
  if (inlineMode) {
    const inlineId='12345678-1234-4234-8234-123456789abc', inline=v.clone(), metas=new Y.Map();
    inline.set('id',inlineId);
    views.set(inlineId,inline); database.set('metas',metas); metas.set('iid',inlineId);
    if (inlineMode==='different') inline.get('row_orders').push([{id:ws}]);
  }
  const row = new Y.Map(), cells = new Y.Map(), cell = new Y.Map();
  rowDoc.getMap('data').set('data', row); row.set('id', rowId); row.set('database_id', db); row.set('cells', cells);
  if (inlineMode) {
    const comment=new Y.Map();
    rowDoc.getMap('data').set('comment',comment);
    if (inlineMode==='comment') comment.set('content','existing');
  }
  cells.set('f_name_01', cell); cell.set('field_type', 0); cell.set('data', nonempty ? 'داده واقعی' : '');
  let writes = 0;
  const cloud = async (path, token, options = {}) => {
    const url = new URL(path, 'http://cloud');
    if (url.pathname.endsWith('/permission')) return { object_id: rowId, collab_type: 4, can_read: true, can_write: true };
    const id = url.pathname.split('/').at(url.pathname.endsWith('/web-update') ? -2 : -1);
    const target = id === db ? doc : id === rowId ? rowDoc : null;
    if (!target) throw Error('unexpected path');
    if (url.pathname.endsWith('/web-update')) { Y.applyUpdate(target, Uint8Array.from(options.body.doc_state)); writes++; return null; }
    return { object_id: id, version: 0, doc_state: Array.from(Y.encodeStateAsUpdate(target)) };
  };
  return { cloud, token: 'test', workspaceId: ws, databaseId: db, writes: () => writes,
    close() { doc.destroy(); rowDoc.destroy(); } };
}

test('creates a clean grid with a Persian primary field and view name', async (t) => {
  const f = fixture(); t.after(f.close);
  await configureCreatedDatabase(f, view, { create_default_fields: false, create_sample_rows: false,
    primary_field: { name: 'عنوان' }, default_view: { name: 'همه موارد', layout: 'grid' } });
  const state = await readNativeDatabase(f);
  try {
    assert.deepEqual(describeNativeFields(state).map(({ name }) => name), ['عنوان']);
    const v = state.database.get('views').get(view);
    assert.equal(v.get('name'), 'همه موارد'); assert.equal(v.get('row_orders').get(0).is_deleted, true);
    assert.equal(f.writes(), 1);
  } finally { state.doc.destroy(); }
});

test('initializes a Cloud grid with its matching internal inline view', async (t) => {
  const f=fixture(false,'matching'); t.after(f.close);
  await configureCreatedDatabase(f,view,{create_default_fields:false,create_sample_rows:false,
    primary_field:{name:'نام'},default_view:{name:'جدول',layout:'grid'}});
  const state=await readNativeDatabase(f);
  try {
    assert.deepEqual(describeNativeFields(state).map(({name})=>name),['نام']);
    assert.equal(state.database.get('views').size,2);
  } finally { state.doc.destroy(); }
});

test('refuses initialization when the internal view has different rows', async (t) => {
  const f=fixture(false,'different'); t.after(f.close);
  await assert.rejects(configureCreatedDatabase(f,view,{create_default_fields:false,create_sample_rows:false}),
    e=>e.code==='VERSION_CONFLICT');
  assert.equal(f.writes(),0);
});

test('preserves rows with comments in a Cloud grid', async (t) => {
  const f=fixture(false,'comment'); t.after(f.close);
  await assert.rejects(configureCreatedDatabase(f,view,{create_default_fields:false,create_sample_rows:false}),
    e=>e.code==='VERSION_CONFLICT');
  assert.equal(f.writes(),0);
});

test('resolves a Cloud database container to its visible tab after creation', async () => {
  const page='12345678-1234-4234-8234-123456789ddd';
  const cloud=async(path,_token,options={})=>{
    if (path==='/api/workspace?include_role=true') return [{workspace_id:ws,role:'Owner'}];
    if (path.includes('/folder?')) {
      const id=new URL(path,'http://cloud').searchParams.get('root_view_id');
      if (id===ws) return {view_id:ws,access_level:50};
      if (id===page) return {view_id:page,extra:{is_database_container:true,database_id:db},
        children:[{view_id:view,parent_view_id:page}]};
    }
    if (path.includes('/collab/'+db+'/permission')) return {
      object_id:db,collab_type:1,can_read:true,can_write:true,governing_view_id:page,
    };
    if (path.endsWith('/page-view') && options.method==='POST') return {view_id:page};
    if (path.endsWith('/database')) return [{id:db,views:[{view_id:view}]}];
    throw Error('unexpected request');
  };
  const result=await executeExtended('create_database',{parent_id:ws,name:'پایگاه',idempotency_key:'create-db-test'},
    {cloud,token:'test',workspaceId:ws,userId:ws,scope:'read write delete'});
  assert.equal(result.database_id,db);
  assert.equal(result.view_id,view);
  assert.equal(result.page_id,page);
});

test('refuses to remove defaults if a sample row contains data', async (t) => {
  const f = fixture(true); t.after(f.close);
  await assert.rejects(configureCreatedDatabase(f, view, { create_default_fields: false, create_sample_rows: false }),
    (e) => e.code === 'VERSION_CONFLICT');
  assert.equal(f.writes(), 0);
});
