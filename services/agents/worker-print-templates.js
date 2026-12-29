import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Problem, requireId } from './security.js';

const MAX_TEMPLATES = 24;
const MAX_TEMPLATE_BYTES = 2_400_000;
const TEMPLATE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_.:-]{8,128}$/;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const invalid = () => { throw new Problem(400,'invalid_print_template'); };
const missing = () => { throw new Problem(404,'print_template_missing'); };
const conflict = () => { throw new Problem(409,'print_template_conflict'); };

function templateId(value) {
  if (typeof value !== 'string' || !TEMPLATE_ID.test(value)) invalid();
  return value;
}

function jsonValue(value, depth=0, budget={nodes:0}) {
  if (++budget.nodes>30_000 || depth>32) invalid();
  if (value===null || typeof value==='string' || typeof value==='boolean') return;
  if (typeof value==='number') { if (!Number.isFinite(value)) invalid(); return; }
  if (Array.isArray(value)) {
    if (value.length>20_000) invalid();
    for (const item of value) jsonValue(item,depth+1,budget);
    return;
  }
  if (!record(value) || Object.keys(value).length>2_000 ||
      Object.keys(value).some(key=>['__proto__','prototype','constructor'].includes(key))) invalid();
  for (const item of Object.values(value)) jsonValue(item,depth+1,budget);
}

function templateValue(value) {
  if (!record(value) || !Array.isArray(value.schemas) || value.schemas.length<1 || value.schemas.length>32) invalid();
  if (typeof value.basePdf!=='string' && !record(value.basePdf)) invalid();
  let elements=0;
  for (const page of value.schemas) {
    if (!Array.isArray(page) || page.length>512) invalid();
    elements+=page.length;
    for (const schema of page) {
      if (!record(schema) || typeof schema.name!=='string' || !schema.name.trim() || schema.name.length>128 ||
          typeof schema.type!=='string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(schema.type) ||
          !record(schema.position) || !Number.isFinite(schema.position.x) || !Number.isFinite(schema.position.y) ||
          !Number.isFinite(schema.width) || schema.width<=0 || !Number.isFinite(schema.height) || schema.height<=0) invalid();
    }
  }
  if (elements>4_000) invalid();
  jsonValue(value);
  if (Buffer.byteLength(JSON.stringify(value))>MAX_TEMPLATE_BYTES) invalid();
  return value;
}

function templateData(input, previous) {
  if (!record(input)) invalid();
  const name=input.name===undefined ? previous?.name : input.name;
  const template=input.template===undefined ? previous?.template : templateValue(input.template);
  if (typeof name!=='string' || !name.trim() || name.length>120 || /[\u0000-\u001f\u007f]/.test(name) || !template) invalid();
  const result={name:name.trim(),template,createdAt:previous?.createdAt ?? Date.now(),updatedAt:Date.now()};
  if (Buffer.byteLength(JSON.stringify(result))>MAX_TEMPLATE_BYTES) invalid();
  return result;
}

function parsedData(row) {
  let data;
  try { data=typeof row?.data==='string' ? JSON.parse(row.data) : row?.data; } catch { invalid(); }
  if (!record(data) || typeof data.name!=='string' || !record(data.template)) invalid();
  return data;
}

function summary(row,includeTemplate=false) {
  const data=parsedData(row);
  const result={id:row.id,revision:row.revision,name:data.name,
    createdAt:Number.isSafeInteger(data.createdAt) ? data.createdAt : Date.parse(row.created_at),
    updatedAt:Number.isSafeInteger(data.updatedAt) ? data.updatedAt : Date.parse(row.updated_at)};
  return includeTemplate ? {...result,template:data.template} : result;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return '['+value.map(canonicalJson).join(',')+']';
  if (record(value)) return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonicalJson(value[key])).join(',')+'}';
  return JSON.stringify(value);
}

function idempotencyId(principal,key) {
  const hex=createHash('sha256').update(JSON.stringify([principal.workspace,principal.user,key])).digest('hex').split('');
  hex[12]='4'; hex[16]='8';
  const value=hex.join('').slice(0,32);
  return [value.slice(0,8),value.slice(8,12),value.slice(12,16),value.slice(16,20),value.slice(20)].join('-');
}

async function transaction(pool,run) {
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const result=await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally { client.release(); }
}

async function idempotent(pool,principal,operation,key,request,run) {
  if (typeof key!=='string' || !IDEMPOTENCY_KEY.test(key)) invalid();
  const operationKey=idempotencyId(principal,key);
  const requestHash=createHash('sha256').update(canonicalJson(request)).digest('hex');
  return transaction(pool,async client=>{
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
      [[principal.workspace,principal.user,operation,operationKey].join(':')]);
    const previous=(await client.query(`SELECT request_hash,result FROM hambaft_workers.idempotency
      WHERE workspace_id=$1 AND owner_id=$2 AND operation=$3 AND operation_key=$4`,
    [principal.workspace,principal.user,operation,operationKey])).rows[0];
    if (previous) {
      if (previous.request_hash!==requestHash) conflict();
      return previous.result;
    }
    const result=await run(client);
    await client.query(`INSERT INTO hambaft_workers.idempotency
      (workspace_id,owner_id,operation,operation_key,request_hash,result) VALUES($1,$2,$3,$4,$5,$6)`,
    [principal.workspace,principal.user,operation,operationKey,requestHash,JSON.stringify(result)]);
    return result;
  });
}

export function makeWorkerPrintTemplates({pool,authorizeDatabase}) {
  return async (p,route,method,input={}) => {
    const [databaseId,id]=route;
    requireId(databaseId);
    if (route.length>2) invalid();
    await authorizeDatabase(p,databaseId,false);
    const scope=[p.workspace,p.user,databaseId];
    const mutation=['POST','PUT','DELETE'].includes(method);
    const operation='print-template.'+method+':'+databaseId+(id ? ':'+id : '');
    const run=async db=>{

    if (method==='GET' && route.length===1) {
      const rows=await db.query(`SELECT id,revision,data,created_at,updated_at
        FROM hambaft_workers.print_templates WHERE workspace_id=$1 AND owner_id=$2 AND database_id=$3
        ORDER BY updated_at DESC,id LIMIT $4`,[...scope,MAX_TEMPLATES]);
      return rows.rows.map(row=>summary(row));
    }
    if (method==='POST' && route.length===1) {
      const id=input.id===undefined ? randomUUID() : templateId(input.id);
      const data=templateData(input);
      const lockedScope=[p.workspace,p.user,databaseId].join(':');
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[lockedScope]);
      const count=(await db.query(`SELECT count(*)::integer AS value FROM hambaft_workers.print_templates
        WHERE workspace_id=$1 AND owner_id=$2 AND database_id=$3`,scope)).rows[0]?.value;
      if (Number(count)>=MAX_TEMPLATES) {
        const existing=(await db.query(`SELECT id,revision,data,created_at,updated_at
          FROM hambaft_workers.print_templates WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND database_id=$4`,
        [id,...scope])).rows[0];
        const previous=existing ? parsedData(existing) : null;
        if (existing && isDeepStrictEqual({name:previous.name,template:previous.template},{name:data.name,template:data.template}))
          return summary(existing);
        throw new Problem(409,'print_template_limit');
      }
      const saved=await db.query(`INSERT INTO hambaft_workers.print_templates(id,workspace_id,owner_id,database_id,revision,data)
        VALUES($1,$2,$3,$4,1,$5::jsonb) ON CONFLICT(id) DO NOTHING
        RETURNING id,revision,data,created_at,updated_at`,[id,...scope,JSON.stringify(data)]);
      if (saved.rows[0]) return summary(saved.rows[0]);
      const existing=(await db.query(`SELECT id,revision,data,created_at,updated_at
        FROM hambaft_workers.print_templates WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND database_id=$4`,
      [id,...scope])).rows[0];
      const previous=existing ? parsedData(existing) : null;
      if (existing && isDeepStrictEqual({name:previous.name,template:previous.template},{name:data.name,template:data.template}))
        return summary(existing);
      conflict();
    }
    if (!id) invalid();
    templateId(id);
    const current=(await db.query(`SELECT id,revision,data,created_at,updated_at
      FROM hambaft_workers.print_templates WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND database_id=$4`,
    [id,...scope])).rows[0];
    if (!current) missing();
    if (method==='GET' && route.length===2) return summary(current,true);
    if (method==='PUT' && route.length===2) {
      if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision<1 ||
          input.name===undefined && input.template===undefined) invalid();
      if (current.revision!==input.expectedRevision) conflict();
      const data=templateData(input,parsedData(current));
      const saved=await db.query(`UPDATE hambaft_workers.print_templates SET data=$5::jsonb,revision=revision+1,updated_at=now()
        WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND database_id=$4 AND revision=$6
        RETURNING id,revision,data,created_at,updated_at`,[id,...scope,JSON.stringify(data),input.expectedRevision]);
      return saved.rows[0] ? summary(saved.rows[0]) : conflict();
    }
    if (method==='DELETE' && route.length===2) {
      if (input.confirm!==true || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision<1) invalid();
      const deleted=await db.query(`DELETE FROM hambaft_workers.print_templates
        WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND database_id=$4 AND revision=$5 RETURNING id`,
      [id,...scope,input.expectedRevision]);
      if (!deleted.rowCount) {
        const latest=(await db.query(`SELECT revision FROM hambaft_workers.print_templates
          WHERE id=$1 AND workspace_id=$2 AND owner_id=$3 AND database_id=$4`,[id,...scope])).rows[0];
        if (!latest) missing();
        conflict();
      }
      return {id,deleted:true};
    }
    invalid();
    };
    if (mutation && input.idempotencyKey!==undefined) {
      const request={route,method,...input};
      delete request.idempotencyKey;
      return idempotent(pool,p,operation,input.idempotencyKey,request,run);
    }
    if (mutation) return transaction(pool,run);
    return run(pool);
  };
}
