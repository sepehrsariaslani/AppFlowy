import assert from 'node:assert/strict';
import test from 'node:test';
import { makeWorkerPrintTemplates } from './worker-print-templates.js';

const workspace='12345678-1234-4234-8234-123456789abc';
const owner='12345678-1234-4234-8234-123456789aaa';
const other='12345678-1234-4234-8234-123456789aab';
const database='12345678-1234-4234-8234-123456789bbb';
const id='template_12345678';
const template={basePdf:{width:210,height:297,padding:[12,12,12,12]},schemas:[[
  {name:'customer',type:'text',position:{x:10,y:10},width:80,height:12,appflowyFieldId:'customer-name'},
]]};

function fixture() {
  const rows=new Map(), accesses=[], operations=new Map();
  const pool={query:async(sql,params=[])=>{
    if (sql.includes('INSERT INTO hambaft_workers.print_templates')) {
      const [idValue,ws,user,databaseId,serialized]=params;
      if (rows.has(idValue)) return {rows:[],rowCount:0};
      const row={id:idValue,workspace_id:ws,owner_id:user,database_id:databaseId,revision:1,
        data:JSON.parse(serialized),created_at:'2026-12-29T00:00:00.000Z',updated_at:'2026-12-29T00:00:00.000Z'};
      rows.set(idValue,row); return {rows:[row],rowCount:1};
    }
    if (sql.includes('SELECT count(*)::integer AS value FROM hambaft_workers.print_templates')) {
      const [ws,user,databaseId]=params;
      return {rows:[{value:[...rows.values()].filter(row=>
        row.workspace_id===ws && row.owner_id===user && row.database_id===databaseId).length}]};
    }
    if (sql.includes('SELECT id,revision,data,created_at,updated_at') && sql.includes('ORDER BY updated_at')) {
      const [ws,user,databaseId]=params;
      return {rows:[...rows.values()].filter(row=>row.workspace_id===ws && row.owner_id===user && row.database_id===databaseId)};
    }
    if (sql.includes('SELECT id,revision,data,created_at,updated_at') && sql.includes('WHERE id=$1')) {
      const row=rows.get(params[0]);
      return {rows:row && row.workspace_id===params[1] && row.owner_id===params[2] && row.database_id===params[3] ? [row] : []};
    }
    if (sql.includes('UPDATE hambaft_workers.print_templates')) {
      const [idValue,ws,user,databaseId,serialized,expected]=params, row=rows.get(idValue);
      if (!row || row.workspace_id!==ws || row.owner_id!==user || row.database_id!==databaseId || row.revision!==expected)
        return {rows:[],rowCount:0};
      const updated={...row,data:JSON.parse(serialized),revision:row.revision+1,updated_at:'2026-12-29T00:01:00.000Z'};
      rows.set(idValue,updated); return {rows:[updated],rowCount:1};
    }
    if (sql.includes('DELETE FROM hambaft_workers.print_templates')) {
      const [idValue,ws,user,databaseId,expected]=params, row=rows.get(idValue);
      if (!row || row.workspace_id!==ws || row.owner_id!==user || row.database_id!==databaseId || row.revision!==expected)
        return {rows:[],rowCount:0};
      rows.delete(idValue); return {rows:[{id:idValue}],rowCount:1};
    }
    if (sql.includes('SELECT revision FROM hambaft_workers.print_templates')) {
      const row=rows.get(params[0]); return {rows:row ? [{revision:row.revision}] : []};
    }
    throw new Error('Unexpected SQL '+sql);
  },connect:async()=>({
    query:async(sql,params=[])=>{
      if (['BEGIN','COMMIT','ROLLBACK'].includes(sql)) return {rows:[],rowCount:0};
      if (sql.startsWith('SELECT pg_advisory_xact_lock')) return {rows:[],rowCount:1};
      if (sql.includes('SELECT request_hash,result FROM hambaft_workers.idempotency')) {
        const key=params.slice(0,4).join(':');
        const row=operations.get(key);
        return {rows:row ? [row] : []};
      }
      if (sql.includes('INSERT INTO hambaft_workers.idempotency')) {
        const key=params.slice(0,4).join(':');
        operations.set(key,{request_hash:params[4],result:JSON.parse(params[5])});
        return {rows:[],rowCount:1};
      }
      return pool.query(sql,params);
    },release:()=>{},
  })};
  const handle=makeWorkerPrintTemplates({pool,authorizeDatabase:async(p,id,write)=>accesses.push([p.user,id,write])});
  return {handle,rows,accesses,operations};
}

test('print templates are persisted per user and database with safe revision updates',async()=>{
  const f=fixture(), principal={workspace,user:owner};
  const created=await f.handle(principal,[database],'POST',{id,name:'Invoice',template});
  assert.equal(created.id,id);
  assert.equal(created.revision,1);
  assert.equal((await f.handle(principal,[database],'GET')).length,1);
  assert.deepEqual((await f.handle(principal,[database,id],'GET')).template,template);

  const updated=await f.handle(principal,[database,id],'PUT',{expectedRevision:1,name:'Invoice revised'});
  assert.equal(updated.revision,2);
  await assert.rejects(f.handle(principal,[database,id],'PUT',{expectedRevision:1,name:'Stale'}),{code:'print_template_conflict'});
  assert.equal((await f.handle({workspace,user:other},[database],'GET')).length,0);
  assert.deepEqual(f.accesses.every(([,target,write])=>target===database && write===false),true);
});

test('same create retry is idempotent and delete requires confirmation and current revision',async()=>{
  const f=fixture(), principal={workspace,user:owner}, input={id,name:'Invoice',template};
  const created=await f.handle(principal,[database],'POST',input);
  const replay=await f.handle(principal,[database],'POST',input);
  assert.equal(replay.id,created.id);
  assert.equal(replay.revision,created.revision);
  await assert.rejects(f.handle(principal,[database,id],'DELETE',{expectedRevision:1,confirm:false}),{code:'invalid_print_template'});
  assert.deepEqual(await f.handle(principal,[database,id],'DELETE',{expectedRevision:1,confirm:true}),{id,deleted:true});
  await assert.rejects(f.handle(principal,[database,id],'GET'),{code:'print_template_missing'});
});

test('MCP mutation keys replay exact create, update and delete results and reject changed requests',async()=>{
  const f=fixture(),principal={workspace,user:owner},key='print-operation-0001';
  const created=await f.handle(principal,[database],'POST',{name:'Invoice',template,idempotencyKey:key});
  const replay=await f.handle(principal,[database],'POST',{name:'Invoice',template,idempotencyKey:key});
  assert.deepEqual(replay,created);
  assert.equal(f.rows.size,1);
  await assert.rejects(f.handle(principal,[database],'POST',{name:'Other',template,idempotencyKey:key}),{code:'print_template_conflict'});

  const updateKey='print-operation-0002';
  const updated=await f.handle(principal,[database,created.id],'PUT',{expectedRevision:1,name:'Invoice v2',idempotencyKey:updateKey});
  assert.deepEqual(await f.handle(principal,[database,created.id],'PUT',
    {expectedRevision:1,name:'Invoice v2',idempotencyKey:updateKey}),updated);
  assert.equal((await f.handle(principal,[database,created.id],'GET')).revision,2);

  const deleteKey='print-operation-0003';
  const removed=await f.handle(principal,[database,created.id],'DELETE',
    {expectedRevision:2,confirm:true,idempotencyKey:deleteKey});
  assert.deepEqual(await f.handle(principal,[database,created.id],'DELETE',
    {expectedRevision:2,confirm:true,idempotencyKey:deleteKey}),removed);
  assert.equal(f.rows.size,0);
});

test('invalid pdfme structures and oversized templates are rejected',async()=>{
  const f=fixture(), principal={workspace,user:owner};
  await assert.rejects(f.handle(principal,[database],'POST',{id,name:'Invoice',template:{basePdf:{},schemas:[]}}),{code:'invalid_print_template'});
  await assert.rejects(f.handle(principal,[database],'POST',{id,name:'Invoice',template:{...template,extra:'x'.repeat(2_500_000)}}),{code:'invalid_print_template'});
});
