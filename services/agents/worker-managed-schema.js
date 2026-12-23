import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { checkEmptyDatabaseFieldType, databaseAccess, executeExtended } from '../local-mcp/workspace-tools.js';
import { describeNativeFields, readNativeDatabase } from '../local-mcp/native-database.js';
import { managedFieldTypes, planManagedSchema, projectManagedRemovals, projectManagedRenames, projectManagedTypeChanges } from '../workers/sdk/managed-schema.js';
import { isName } from '../workers/sdk/contract.js';
import { Problem, hash, requireId } from './security.js';
import { managedFieldOperations } from './worker-managed-fields.js';
import { syncNamespace } from './worker-sync-namespace.js';

const denied = () => { throw new Problem(403,'worker_denied'); };
const conflict = () => { throw new Problem(409,'worker_managed_conflict'); };
const invalid = () => { throw new Problem(400,'invalid_worker'); };
const nativeTypes = {0:'text',1:'number',2:'date',3:'SingleSelect',4:'MultiSelect',5:'checkbox',
  6:'url',10:'Relation',14:'media',15:'person'};
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const conversionBackup = backup => {
  try { return JSON.parse(backup?.snapshot)?.kind==='type_change'; } catch { return false; }
};
const dataBackup = backup => typeof backup?.snapshot === 'string' && backup.snapshot.startsWith('{') && !conversionBackup(backup);
const lockKey = (workspace,owner,worker,binding) => JSON.stringify([workspace,owner,worker,binding]);
const keysFor = (p,def,binding) => [p.workspace,def.owner_id,def.id,binding];
const sharedMember=(p,def,binding)=>def.kind==='sync' && def.manifest.sync?.group!==undefined &&
  def.manifest.sync.binding===binding && ['connect','manage'].includes(def.member_level);
const context = (auth,token,p,databaseId) => ({cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,databaseId});

async function readSchema(native) {
  const state=await readNativeDatabase(native);
  try {
    return {revision:state.revision,fields:describeNativeFields(state).map(field=>({
      id:field.id,name:field.name,field_type:nativeTypes[field.type] ?? 'unsupported',
      is_primary:field.is_primary,type_option:field.options,
    }))};
  } finally { state.doc.destroy(); }
}

export function makeManagedSchemas({pool,auth,read=readSchema,execute=executeExtended,checkType=checkEmptyDatabaseFieldType,
  fieldOperations=managedFieldOperations}) {
  async function withLock(p,def,binding,shared,fn) {
    if (!isName(binding)) denied();
    const client=await pool.connect(), keys=keysFor(p,def,binding), lock=lockKey(...keys);
    let held=false;
    try {
      const fnName=shared ? 'pg_try_advisory_lock_shared' : 'pg_try_advisory_lock';
      held=(await client.query('SELECT '+fnName+'(hashtextextended($1,1)) AS locked',[lock])).rows[0].locked;
      if (!held) conflict();
      const get=async()=>(await client.query(`SELECT * FROM hambaft_workers.managed_databases
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4`,keys)).rows[0];
      return await fn({client,keys,get});
    } finally {
      if (held) await client.query('SELECT '+(shared ? 'pg_advisory_unlock_shared' : 'pg_advisory_unlock')+
        '(hashtextextended($1,1))',[lock]).catch(()=>{});
      client.release();
    }
  }
  async function claim(client,keys,databaseId,fn) {
    const lock=JSON.stringify([keys[0],databaseId]);
    const held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,2)) AS locked',[lock])).rows[0].locked;
    if (!held) conflict();
    try {
      const other=(await client.query(`SELECT 1 FROM hambaft_workers.managed_databases
        WHERE workspace_id=$1 AND database_id=$5 AND status<>'detached'
          AND NOT (user_id=$2 AND worker_id=$3 AND binding=$4) LIMIT 1`,[...keys,databaseId])).rowCount;
      if (other) conflict();
      return await fn();
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtextextended($1,2))',[lock]).catch(()=>{});
    }
  }
  async function save(client,keys,patch) {
    const allowed=['database_id','view_id','status','declaration','properties','operation','controlled'];
    const entries=Object.entries(patch);
    if (!entries.length || entries.some(([name])=>!allowed.includes(name))) invalid();
    const values=entries.map(([name,value])=>['declaration','properties','operation'].includes(name) && value!==null
      ? JSON.stringify(value) : value);
    await client.query('UPDATE hambaft_workers.managed_databases SET '+
      entries.map(([name],i)=>name+'=$'+(i+5)).join(',')+
      ',updated_at=now() WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4',[...keys,...values]);
  }
  function declaration(p,def,binding,owner=true) {
    if (owner && def.owner_id!==p.user || !['database','sync'].includes(def.kind) || !isName(binding) ||
        def.manifest.databases[binding]!=='write' || !Object.hasOwn(def.manifest.managedDatabases ?? {},binding)) denied();
    return def.manifest.managedDatabases[binding];
  }
  async function targetsFor(client,keys,decl) {
    const targets={};
    for (const field of Object.values(decl.schema.properties)) {
      if (field.type!=='relation' || Object.hasOwn(targets,field.target)) continue;
      const row=(await client.query(`SELECT database_id,status FROM hambaft_workers.managed_databases
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4`,[...keys.slice(0,3),field.target])).rows[0];
      if (row?.database_id && ['ready','unconfigured'].includes(row.status)) targets[field.target]=row.database_id;
    }
    return targets;
  }
  async function handle(p,def,action,input) {
    const binding=input.binding;
    if (def.owner_id!==p.user || !['database','sync'].includes(def.kind) || !isName(binding)) denied();
    const decl=['detach','recover'].includes(action) ? null : declaration(p,def,binding);
    if (!['plan','restore-plan'].includes(action) && input.confirm!==true) denied();
    return withLock(p,def,binding,false,async({client,keys,get})=>{
      let row=await get();
      const token=await auth.workspace(p), base='/api/workspace/'+p.workspace;
      const cloudContext={cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'write'};
      const saveRow=patch=>save(client,keys,patch);
      const getBackup=async id=>(await client.query(`SELECT * FROM hambaft_workers.managed_field_backups
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND id=$5 AND database_id=$6`,
      [...keys,requireId(id),row?.database_id])).rows[0];
      const backupStatus=async(id,status)=>client.query(`UPDATE hambaft_workers.managed_field_backups SET status=$6
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND id=$5`,[...keys,id,status]);
      if (action==='provision') {
        if (decl.type!=='managed') denied();
        const parent=requireId(input.parentId);
        if (row && row.status!=='detached') {
          if (['ready','unconfigured'].includes(row.status) && row.database_id)
            return {database_id:row.database_id,view_id:row.view_id,status:row.status};
          conflict();
        }
        await client.query(`INSERT INTO hambaft_workers.managed_databases
          (workspace_id,user_id,worker_id,binding,status,controlled) VALUES($1,$2,$3,$4,'pending',true)
          ON CONFLICT(workspace_id,user_id,worker_id,binding) DO UPDATE SET
          database_id=NULL,view_id=NULL,status='pending',controlled=true,declaration=NULL,properties=NULL,operation=NULL,updated_at=now()`,keys);
        try {
          const title=Object.entries(decl.schema.properties).find(([,field])=>field.type==='title')[0];
          const result=await execute('create_database',{parent_id:parent,name:decl.initialTitle,
            primary_field:{name:title,type:'text'},create_default_fields:false,create_sample_rows:false,
            idempotency_key:randomUUID()},cloudContext);
          await databaseAccess(auth.cloud,token,base,result.database_id,true);
          await claim(client,keys,result.database_id,()=>saveRow({database_id:result.database_id,
            view_id:result.view_id,status:'unconfigured',declaration:null,properties:null,operation:null}));
          return {database_id:result.database_id,view_id:result.view_id,status:'unconfigured'};
        } catch (error) {
          await saveRow({status:'uncertain',operation:{action:'provision'}}).catch(()=>{});
          throw error instanceof Problem ? error : new Problem(409,'worker_managed_conflict');
        }
      }
      if (action==='attach') {
        // A managed declaration may attach only to recover an interrupted creation.
        if (decl.type!=='attached' && !['pending','uncertain'].includes(row?.status)) denied();
        if (row && !['detached','pending','uncertain'].includes(row.status)) conflict();
        const db=requireId(input.databaseId);
        await databaseAccess(auth.cloud,token,base,db,true);
        const views=await execute('list_database_views',{database_id:db},cloudContext);
        const view=input.viewId ? requireId(input.viewId) : views[0]?.view_id;
        if (!view || !views.some(item=>item.view_id===view)) denied();
        await claim(client,keys,db,async()=>{
          await client.query(`INSERT INTO hambaft_workers.managed_databases
            (workspace_id,user_id,worker_id,binding,database_id,view_id,status,controlled,properties)
            VALUES($1,$2,$3,$4,$5,$6,'unconfigured',true,'{}'::jsonb)
            ON CONFLICT(workspace_id,user_id,worker_id,binding) DO UPDATE SET
            database_id=EXCLUDED.database_id,view_id=EXCLUDED.view_id,status='unconfigured',controlled=true,
            declaration=NULL,properties='{}'::jsonb,operation=NULL,updated_at=now()`,[...keys,db,view]);
        });
        return {database_id:db,view_id:view,status:'unconfigured'};
      }
      if (!row || !row.database_id) conflict();
      await databaseAccess(auth.cloud,token,base,row.database_id,true);
      if (action==='recover') {
        if (!['migrating','uncertain'].includes(row.status)) conflict();
        // The operator must inspect the remote database before acknowledging the journal.
        const current=await read(context(auth,token,p,row.database_id));
        if (['convert','restore-type'].includes(row.operation?.action)) {
          const backup=await getBackup(row.operation.backupId);
          if (!backup || !conversionBackup(backup)) conflict();
          await backupStatus(backup.id,'conversion_pending');
        } else if (['delete','restore'].includes(row.operation?.action)) {
          const backup=await getBackup(row.operation.backupId);
          if (!backup) conflict();
          const field=current.fields.find(item=>item.id===backup.field_id);
          if (field && (field.name!==backup.property ||
              String(field.field_type).toLowerCase()!==managedFieldTypes[backup.field_type]?.toLowerCase())) conflict();
          if (row.operation.action==='delete') {
            const properties={...row.properties}, saved=structuredClone(row.declaration);
            if (!field) {delete properties[backup.property]; if (saved) delete saved.schema.properties[backup.property];}
            await saveRow({properties,declaration:saved});
            await backupStatus(backup.id,field ? 'cancelled' : 'deleted');
          } else {
            const complete=field && (!dataBackup(backup) ||
              await fieldOperations.inspectRestoredData(context(auth,token,p,row.database_id),backup,current.revision));
            await backupStatus(backup.id,complete ? 'restored' : field ? 'restore_pending' : 'deleted');
          }
        }
        await saveRow({status:'unconfigured',operation:{...row.operation,recoveredRevision:current.revision}});
        return {status:'unconfigured',revision:current.revision};
      }
      // A partially converted field can have mixed cell types. Keep normal
      // migrations and detachment closed until its journal is rolled back.
      const pending=(await client.query(`SELECT id FROM hambaft_workers.managed_field_backups
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5
        AND status='conversion_pending' LIMIT 1`,[...keys,row.database_id])).rows[0];
      if (pending && (!['restore-plan','restore'].includes(action) || input.backupId!==pending.id)) conflict();
      if (['restore-plan','restore'].includes(action)) {
        if (!['ready','unconfigured'].includes(row.status)) conflict();
        const backup=await getBackup(input.backupId);
        const converting=conversionBackup(backup);
        if (!backup || (converting
          ? !['converted','conversion_pending'].includes(backup.status) || row.properties?.[backup.property]!==backup.field_id ||
            !row.declaration?.schema?.properties?.[backup.property]
          : !['deleted','restore_pending'].includes(backup.status) || Object.hasOwn(decl.schema.properties,backup.property) ||
            Object.hasOwn(row.properties ?? {},backup.property))) conflict();
        const sourceProperty=converting ? JSON.parse(backup.snapshot).sourceProperty : undefined;
        if (sourceProperty && sourceProperty.type!==backup.field_type ||
            converting && ['select','multi_select'].includes(backup.field_type) && !Array.isArray(sourceProperty?.options)) conflict();
        const native=context(auth,token,p,row.database_id);
        const prepared=converting
          ? await fieldOperations.prepareConversionRestore(native,backup,(await read(native)).revision)
          : dataBackup(backup)
          ? await fieldOperations.prepareRestoreWithData(native,backup,(await read(native)).revision)
          : {revision:await fieldOperations.prepareRestore(native,backup)};
        const {revision,dataRevision,dataRows,kind}=prepared;
        const planHash=hash(JSON.stringify({keys,backupId:backup.id,fieldId:backup.field_id,property:backup.property,
          snapshotHash:hash(backup.snapshot),revision,dataRevision}));
        if (action==='restore-plan') return {backupId:backup.id,property:backup.property,revision,planHash,
          ...(dataRows===undefined ? {} : {dataRows}),...(kind ? {kind} : {})};
        if (input.revision!==revision || input.planHash!==planHash) conflict();
        const previousStatus=row.status;
        await saveRow({status:'migrating',operation:{action:converting ? 'restore-type' : 'restore',backupId:backup.id,planHash}});
        try {
          if (converting) await fieldOperations.restoreConversion(native,backup,revision,dataRevision);
          else if (dataBackup(backup)) await fieldOperations.restoreWithData(native,backup,revision,dataRevision);
          else await fieldOperations.restore(native,backup,revision);
          const after=await read(native);
          if (!after.fields.some(field=>field.id===backup.field_id && field.name===backup.property &&
              String(field.field_type).toLowerCase()===managedFieldTypes[backup.field_type].toLowerCase())) conflict();
          await backupStatus(backup.id,'restored');
          if (converting) {
            const saved=structuredClone(row.declaration);
            saved.schema.properties[backup.property]=sourceProperty ?? {type:backup.field_type};
            await saveRow({status:'unconfigured',declaration:saved,operation:null});
          } else await saveRow({status:previousStatus,operation:null});
          return {status:'restored',backupId:backup.id,revision:after.revision};
        } catch (error) {
          await saveRow({status:'uncertain'}).catch(()=>{});
          throw error instanceof Problem ? error : new Problem(409,'worker_managed_conflict');
        }
      }
      if (action==='detach') {
        if (!['ready','unconfigured'].includes(row.status)) conflict();
        const linked=def.project_id ? (await client.query(`SELECT DISTINCT l.namespace_id FROM hambaft_workers.sync_links l
          JOIN hambaft_workers.project_capabilities pc ON pc.worker_id=l.worker_id WHERE l.workspace_id=$1
          AND l.user_id=$2 AND l.database_id=$3 AND pc.project_id=$4`,[p.workspace,def.owner_id,row.database_id,def.project_id])).rows : [];
        if (linked.length>1) conflict();
        const group=def.manifest.sync?.binding===binding && def.manifest.sync?.group;
        const namespace=linked[0]?.namespace_id ?? (group ? syncNamespace(p,def,binding,row.database_id).keys[2] : null);
        const detach=async()=>{
          await client.query('BEGIN');
          try {
            await client.query(`UPDATE hambaft_workers.jobs SET enabled=false,last_error='worker_database_detached'
              WHERE workspace_id=$1 AND worker_id=$2 AND bindings->>$3::text=$4::text`,
            [p.workspace,def.id,binding,row.database_id]);
            for (const table of ['sync_state','sync_cycles'])
              await client.query('DELETE FROM hambaft_workers.'+table+
                ' WHERE workspace_id=$1 AND worker_id=$2 AND binding=$3 AND database_id=$4',
              [p.workspace,def.id,binding,row.database_id]);
            if (namespace) {
              await client.query(`UPDATE hambaft_workers.jobs j SET enabled=false,last_error='worker_database_detached'
                FROM hambaft_workers.project_capabilities pc,hambaft_workers.versions v
                WHERE j.workspace_id=$1 AND j.kind='sync_run' AND pc.project_id=$2 AND pc.worker_id=j.worker_id
                  AND v.worker_id=j.worker_id AND v.version=j.version
                  AND j.bindings->>(v.manifest->'sync'->>'binding')=$3`,[p.workspace,def.project_id,row.database_id]);
              await client.query(`DELETE FROM hambaft_workers.sync_cycles c USING hambaft_workers.project_capabilities pc,
                hambaft_workers.definitions d,hambaft_workers.versions v WHERE c.workspace_id=$1 AND c.database_id=$2
                AND pc.project_id=$3 AND pc.worker_id=c.worker_id AND d.id=c.worker_id AND v.worker_id=d.id
                AND v.version=d.current_version AND c.binding=v.manifest->'sync'->>'binding'`,[p.workspace,row.database_id,def.project_id]);
              await client.query(`DELETE FROM hambaft_workers.sync_links WHERE workspace_id=$1 AND user_id=$2
                AND namespace_id=$3 AND database_id=$4`,[p.workspace,def.owner_id,namespace,row.database_id]);
              await client.query(`DELETE FROM hambaft_workers.sync_state WHERE workspace_id=$1 AND user_id=$2
                AND worker_id=$3 AND binding='shared' AND database_id=$4`,[p.workspace,def.owner_id,namespace,row.database_id]);
            }
            await saveRow({status:'detached',declaration:null,properties:null,operation:null});
            await client.query('COMMIT');
          } catch (error) { await client.query('ROLLBACK'); throw error; }
        };
        if (namespace) await claim(client,keys,row.database_id,detach); else await detach();
        return {status:'detached',database_id:row.database_id};
      }
      if (!['plan','migrate'].includes(action) || !['ready','unconfigured'].includes(row.status)) conflict();
      if (input.backupFieldData!==undefined && typeof input.backupFieldData!=='boolean') invalid();
      if (input.backupFieldData===true && !Object.keys(input.removeFields ?? {}).length) invalid();
      if (input.backupTypeData!==undefined && typeof input.backupTypeData!=='boolean') invalid();
      if (input.backupTypeData===true && !Object.keys(input.typeChanges ?? {}).length) invalid();
      const adopted=input.adopt ?? {};
      if (!record(adopted) || Object.entries(adopted).some(([name,id])=>
        !Object.hasOwn(decl.schema.properties,name) || Object.hasOwn(row.properties ?? {},name) ||
        typeof id!=='string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) ||
        new Set(Object.values(adopted)).size!==Object.keys(adopted).length) invalid();
      if (Object.values(input.renames ?? {}).some(name=>Object.hasOwn(adopted,name))) invalid();
      const targets=await targetsFor(client,keys,decl);
      const native=context(auth,token,p,row.database_id), schema=await read(native);
      if (Object.entries(adopted).some(([name,id])=>!schema.fields.some(field=>field.id===id && field.name===name))) invalid();
      const previous=row.declaration || row.properties ? {
        primaryKeyProperty:row.declaration?.primaryKeyProperty ?? decl.primaryKeyProperty,
        properties:row.properties ?? {},declaration:row.declaration,
      } : null;
      let projected, converted, removed;
      try {
        projected=projectManagedRenames(decl,schema.fields,previous,input.renames ?? {});
        converted=projectManagedTypeChanges(decl,projected.fields,projected.previous,input.typeChanges ?? {});
        removed=projectManagedRemovals(decl,converted.fields,converted.previous,input.removeFields ?? {});
      } catch { invalid(); }
      const renames=projected.operations, typeChanges=converted.operations, removals=removed.operations;
      const plan=planManagedSchema(decl,removed.fields,removed.previous,targets,adopted);
      const separateConversion=input.backupTypeData===true && (typeChanges.length!==1 || removals.length>0);
      if (separateConversion) plan.conflicts.push({reason:'field_conversion_separate'});
      for (const change of typeChanges) {
        if (separateConversion) continue;
        if (!input.backupTypeData && ['date','select','multi_select'].includes(change.to) && !change.alreadyApplied) {
          plan.conflicts.push({property:change.property,reason:'field_conversion_requires_backup'});
          continue;
        }
        try {
          if (change.alreadyApplied) {
            // A lost response can be acknowledged only while the switched field is still empty.
            await checkType(native,change.fieldId,change.to==='text' ? 'checkbox' : 'text',schema.revision);
          } else if (input.backupTypeData===true) {
            const prepared=await fieldOperations.prepareConversion(native,change.fieldId,change.from,change.to,schema.revision,{
              source:projected.previous.declaration.schema.properties[change.property],
              target:decl.schema.properties[change.property],
            });
            change.dataRevision=prepared.dataRevision;
            change.dataRows=prepared.dataRows;
          } else await checkType(native,change.fieldId,change.to,schema.revision);
        }
        catch (error) {
          const reason=['field_conversion_value','field_conversion_number','field_conversion_checkbox',
            'field_conversion_select','field_conversion_date'].includes(error.details?.reason) ? error.details.reason :
            error.details?.reason==='field_not_empty' ? 'field_not_empty' :
            error.code==='LIMIT_EXCEEDED' ? input.backupTypeData===true ? 'field_data_limit' : 'field_type_limit' :
            input.backupTypeData===true && error.code==='UNSUPPORTED_CAPABILITY' ? 'field_conversion_unsupported' :
            error.code==='VALIDATION_ERROR' || error.code==='UNSUPPORTED_CAPABILITY' ? 'field_type_dependency' : null;
          if (!reason) throw error;
          plan.conflicts.push({property:change.property,reason});
        }
      }
      for (const removal of removals) {
        try {
          if (input.backupFieldData===true) {
            const prepared=await fieldOperations.prepareRemoveWithData(native,removal.fieldId,schema.revision);
            removal.dataRevision=prepared.dataRevision;
            removal.dataRows=prepared.dataRows;
          } else await fieldOperations.prepareRemove(native,removal.fieldId,schema.revision);
        }
        catch (error) {
          const reason=error.details?.reason==='field_not_empty' ? 'field_not_empty' :
            error.code==='LIMIT_EXCEEDED' ? input.backupFieldData===true ? 'field_data_limit' : 'field_type_limit' :
            error.code==='VALIDATION_ERROR' || error.code==='UNSUPPORTED_CAPABILITY' ? 'field_type_dependency' : null;
          if (!reason) throw error;
          plan.conflicts.push({property:removal.property,reason});
        }
      }
      const planHash=hash(JSON.stringify({declaration:decl,previous,targets,adopted,renames,typeChanges,removals,revision:schema.revision,plan}));
      if (action==='plan') return {...plan,renames,typeChanges,removals,revision:schema.revision,planHash,adopted,
        fields:schema.fields.map(({id,name,field_type,is_primary})=>({id,name,field_type,is_primary}))};
      if (input.planHash!==planHash || input.revision!==schema.revision || plan.conflicts.length) conflict();
      // Acquire target locks before modifying either side of a relation.
      const targetLocks=[];
      try {
        for (const target of [...new Set(Object.keys(targets))].sort()) {
          if (target===binding) continue;
          const key=lockKey(p.workspace,def.owner_id,def.id,target);
          const held=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,1)) AS locked',[key])).rows[0].locked;
          if (!held) conflict();
          targetLocks.push(key);
        }
        // Check target bindings again after acquiring their locks.
        if (!isDeepStrictEqual(targets,await targetsFor(client,keys,decl))) conflict();
        const renamedTargets=new Set(renames.map(item=>item.to));
        const tracked={...row.properties,...Object.fromEntries(Object.entries(plan.matches)
          .filter(([name])=>!renamedTargets.has(name)))};
        let savedDeclaration=row.declaration ? structuredClone(row.declaration) : null;
        await claim(client,keys,row.database_id,()=>saveRow({status:'migrating',controlled:true,
          properties:tracked,operation:{planHash,phase:'start'}}));
        try {
          const run=async(name,args,operation)=>{
            await saveRow({operation:{planHash,...operation}});
            const current=await read(native);
            return execute(name,{...args,...(Object.hasOwn(args,'expected_revision') ? {expected_revision:current.revision} : {}),
              idempotency_key:randomUUID()},cloudContext);
          };
          for (const rename of renames) {
            const current=await read(native), field=current.fields.find(item=>item.id===rename.fieldId);
            if (!field || ![rename.from,rename.to].includes(field.name) ||
                current.fields.some(item=>item.id!==field.id && item.name===rename.to)) conflict();
            if (field.name!==rename.to)
              await run('update_database_field',{database_id:row.database_id,field_id:field.id,
                name:rename.to,expected_revision:current.revision},{action:'rename',property:rename.from,target:rename.to});
            const after=await read(native);
            if (!after.fields.some(item=>item.id===field.id && item.name===rename.to)) conflict();
            delete tracked[rename.from]; tracked[rename.to]=field.id;
            if (savedDeclaration) {
              const props=savedDeclaration.schema.properties;
              props[rename.to]=props[rename.from]; delete props[rename.from];
              if (savedDeclaration.primaryKeyProperty===rename.from) savedDeclaration.primaryKeyProperty=rename.to;
            }
            await saveRow({properties:tracked,declaration:savedDeclaration});
          }
          for (const change of typeChanges) {
            const current=await read(native), field=current.fields.find(item=>item.id===change.fieldId);
            const actual=String(field?.field_type).toLowerCase();
            if (!field || field.name!==change.property || field.is_primary ||
                actual!==managedFieldTypes[change.from].toLowerCase() && actual!==managedFieldTypes[change.to].toLowerCase()) conflict();
            if (change.dataRevision && actual!==managedFieldTypes[change.from].toLowerCase()) conflict();
            let conversionId;
            if (actual!==managedFieldTypes[change.to].toLowerCase()) {
              if (change.dataRevision) {
                const prepared=await fieldOperations.prepareConversion(native,field.id,change.from,change.to,current.revision,{
                  source:savedDeclaration?.schema.properties[change.property],target:decl.schema.properties[change.property],
                });
                if (prepared.dataRevision!==change.dataRevision || typeof prepared.snapshot!=='string' ||
                    Buffer.byteLength(prepared.snapshot)>1024*1024) conflict();
                conversionId=randomUUID();
                await client.query('BEGIN');
                try {
                  await client.query(`INSERT INTO hambaft_workers.managed_field_backups
                    (id,workspace_id,user_id,worker_id,binding,database_id,field_id,property,field_type,snapshot,status)
                    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending')`,
                  [conversionId,...keys,row.database_id,field.id,change.property,change.from,prepared.snapshot]);
                  await saveRow({operation:{action:'convert',backupId:conversionId,property:change.property,planHash}});
                  await client.query('COMMIT');
                } catch (error) {await client.query('ROLLBACK');throw error;}
                await fieldOperations.applyConversion(native,{field_id:field.id,property:change.property,
                  field_type:change.from,snapshot:prepared.snapshot},current.revision,change.dataRevision);
              } else await run('change_database_field_type',{database_id:row.database_id,field_id:field.id,
                  new_type:change.to,expected_revision:current.revision},
                {action:'type',property:change.property,from:change.from,to:change.to});
            }
            const after=await read(native);
            if (!after.fields.some(item=>item.id===field.id && item.name===change.property &&
                String(item.field_type).toLowerCase()===managedFieldTypes[change.to].toLowerCase())) conflict();
            if (!savedDeclaration) conflict();
            savedDeclaration.schema.properties[change.property]=structuredClone(decl.schema.properties[change.property]);
            await saveRow({declaration:savedDeclaration});
            if (conversionId) await backupStatus(conversionId,'converted');
          }
          for (const removal of removals) {
            const current=await read(native), field=current.fields.find(item=>item.id===removal.fieldId);
            if (!field || field.name!==removal.property || field.is_primary ||
                String(field.field_type).toLowerCase()!==managedFieldTypes[removal.type].toLowerCase()) conflict();
            const prepared=removal.dataRevision
              ? await fieldOperations.prepareRemoveWithData(native,field.id,current.revision)
              : {snapshot:await fieldOperations.prepareRemove(native,field.id,current.revision)};
            if (removal.dataRevision && prepared.dataRevision!==removal.dataRevision) conflict();
            const {snapshot}=prepared, backupId=randomUUID();
            if (typeof snapshot!=='string' || !snapshot.length ||
                Buffer.byteLength(snapshot)>(removal.dataRevision ? 1024*1024 : 65536)) conflict();
            await client.query('BEGIN');
            try {
              await client.query(`INSERT INTO hambaft_workers.managed_field_backups
                (id,workspace_id,user_id,worker_id,binding,database_id,field_id,property,field_type,snapshot,status)
                VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending')`,
              [backupId,...keys,row.database_id,field.id,removal.property,removal.type,snapshot]);
              await saveRow({operation:{action:'delete',backupId,property:removal.property,planHash}});
              await client.query('COMMIT');
            } catch (error) {await client.query('ROLLBACK');throw error;}
            if (removal.dataRevision) await fieldOperations.removeWithData(native,field.id,current.revision,removal.dataRevision);
            else await fieldOperations.remove(native,field.id,current.revision);
            const after=await read(native);
            if (after.fields.some(item=>item.id===field.id) || !savedDeclaration) conflict();
            delete tracked[removal.property]; delete savedDeclaration.schema.properties[removal.property];
            await saveRow({properties:tracked,declaration:savedDeclaration});
            await backupStatus(backupId,'deleted');
          }
          for (const addition of plan.additions) {
            const current=await read(native);
            if (current.fields.some(field=>field.name===addition.property)) conflict();
            const {property,type}=addition;
            if (type==='relation') {
              if (!targets[addition.target]) conflict();
              await run('create_relation_field',{database_id:row.database_id,name:property,
                target_database_id:targets[addition.target],expected_revision:current.revision,
                ...(addition.twoWay ? {two_way:true,reciprocal_name:addition.relatedPropertyName} : {})},
              {action:'add',property});
            } else {
              const fieldType=managedFieldTypes[type];
              const apiType={SingleSelect:'select',MultiSelect:'multi_select'}[fieldType] ?? fieldType;
              if (apiType==='title') conflict();
              await run('create_database_field',{database_id:row.database_id,name:property,type:apiType,
                ...(type==='person' && addition.singlePerson!==undefined ? {single_person:addition.singlePerson} : {})},
              {action:'add',property});
            }
            const after=await read(native), found=after.fields.filter(field=>field.name===property);
            if (found.length!==1 || String(found[0].field_type).toLowerCase()!==managedFieldTypes[type].toLowerCase() ||
                found[0].is_primary) conflict();
            tracked[property]=found[0].id;
            await saveRow({properties:tracked});
          }
          const intermediate=await read(native);
          const next=planManagedSchema(decl,intermediate.fields,{
            primaryKeyProperty:decl.primaryKeyProperty,properties:tracked,declaration:savedDeclaration,
          },targets);
          if (next.conflicts.length || next.additions.length) conflict();
          for (const update of next.optionUpdates) {
            const current=await read(native);
            await run('set_database_select_options',{database_id:row.database_id,field_id:update.fieldId,
              options:update.options,expected_revision:current.revision},{action:'options',property:update.property});
          }
          const final=await read(native);
          const verify=planManagedSchema(decl,final.fields,{
            primaryKeyProperty:decl.primaryKeyProperty,properties:tracked,declaration:savedDeclaration,
          },targets);
          if (verify.conflicts.length || verify.additions.length || verify.optionUpdates.length) conflict();
          await saveRow({status:'ready',declaration:decl,properties:tracked,operation:null});
          return {status:'ready',database_id:row.database_id,properties:tracked,revision:final.revision};
        } catch (error) {
          await saveRow({status:'uncertain'}).catch(()=>{});
          throw error instanceof Problem ? error : new Problem(409,'worker_managed_conflict');
        }
      } finally {
        for (const key of targetLocks.reverse())
          await client.query('SELECT pg_advisory_unlock(hashtextextended($1,1))',[key]).catch(()=>{});
      }
    });
  }
  async function assertBindings(p,def,bindings) {
    if (def.owner_id!==p.user && Object.keys(def.manifest.managedDatabases ?? {}).some(binding=>!sharedMember(p,def,binding))) denied();
    for (const [binding,decl] of Object.entries(def.manifest.managedDatabases ?? {})) {
      const row=(await pool.query(`SELECT database_id,status,declaration FROM hambaft_workers.managed_databases
        WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4`,keysFor(p,def,binding))).rows[0];
      if (!row || row.status!=='ready' || row.database_id!==bindings[binding] ||
          !isDeepStrictEqual(row.declaration,decl)) conflict();
    }
  }
  async function withBinding(p,def,binding,db,fn,exclusive=false) {
    if (def.owner_id!==p.user && !sharedMember(p,def,binding)) denied();
    const decl=declaration(p,def,binding,false);
    return withLock(p,def,binding,!exclusive,async({get,client})=>{
      const row=await get();
      if (!row || row.status!=='ready' || row.database_id!==db || !isDeepStrictEqual(row.declaration,decl)) conflict();
      const token=await auth.workspace(p), native=context(auth,token,p,db);
      await databaseAccess(auth.cloud,token,'/api/workspace/'+p.workspace,db,true);
      const keys=keysFor(p,def,binding), targets=await targetsFor(client,keys,decl), held=[];
      try {
        for (const target of Object.keys(targets).sort()) {
          if (target===binding) continue;
          const key=lockKey(p.workspace,def.owner_id,def.id,target);
          const locked=(await client.query('SELECT pg_try_advisory_lock_shared(hashtextextended($1,1)) AS locked',[key])).rows[0].locked;
          if (!locked) conflict();
          held.push(key);
          const other=(await client.query(`SELECT database_id,status,declaration FROM hambaft_workers.managed_databases
            WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4`,
          [p.workspace,def.owner_id,def.id,target])).rows[0];
          if (!other || other.status!=='ready' || other.database_id!==targets[target] ||
              !isDeepStrictEqual(other.declaration,def.manifest.managedDatabases[target])) conflict();
        }
        const schema=await read(native);
        const plan=planManagedSchema(decl,schema.fields,{primaryKeyProperty:decl.primaryKeyProperty,
          properties:row.properties,declaration:row.declaration},targets);
        if (plan.conflicts.length || plan.additions.length || plan.optionUpdates.length) conflict();
        return await fn(row,targets,client);
      } finally {
        for (const key of held.reverse())
          await client.query('SELECT pg_advisory_unlock_shared(hashtextextended($1,1))',[key]).catch(()=>{});
      }
    });
  }
  // A second sync in the same project can use the schema owned by the first.
  async function withSyncGroupBinding(p,def,binding,db,fn) {
    if (def.kind!=='sync' || !def.project_id || !def.manifest.sync?.group || def.manifest.sync.binding!==binding ||
        def.owner_id!==p.user && !sharedMember(p,def,binding)) denied();
    const rows=(await pool.query(`SELECT m.*,pc.project_id,d.owner_id AS control_owner,v.manifest AS control_manifest
      FROM hambaft_workers.managed_databases m
      LEFT JOIN hambaft_workers.definitions d ON d.id=m.worker_id AND d.workspace_id=m.workspace_id
      LEFT JOIN hambaft_workers.project_capabilities pc ON pc.worker_id=d.id AND pc.active
      LEFT JOIN hambaft_workers.versions v ON v.worker_id=d.id AND v.version=d.current_version
      WHERE m.workspace_id=$1 AND m.database_id=$2 AND
        (m.controlled AND m.status<>'detached' OR m.status='detached' AND pc.project_id=$3 AND d.owner_id=$4)`,
    [p.workspace,db,def.project_id,def.owner_id])).rows;
    if (!rows.length) return null;
    const active=rows.filter(row=>row.status!=='detached');
    if (active.length!==1) conflict();
    const row=active[0],manifest=row.control_manifest;
    if (row.status!=='ready' || row.project_id!==def.project_id || row.control_owner!==def.owner_id || row.user_id!==def.owner_id ||
        manifest?.kind!=='sync' || manifest.sync?.group!==def.manifest.sync.group || manifest.sync.binding!==row.binding ||
        !isDeepStrictEqual(row.declaration,manifest.managedDatabases?.[row.binding])) conflict();
    const control={id:row.worker_id,owner_id:row.user_id,project_id:row.project_id,kind:'sync',manifest,member_level:def.member_level};
    return withBinding(p,control,row.binding,db,(managedRow,targets,client)=>fn(control,row.binding,managedRow,targets,client));
  }
  async function directWrite(p,def,binding,db,method,args,fn) {
    if (def.kind!=='database' || !['database.create','database.update'].includes(method)) denied();
    return withBinding(p,def,binding,db,async row=>{
      if (!record(args.cells) || !Object.keys(args.cells).length ||
          Object.keys(args.cells).some(id=>!Object.values(row.properties).includes(id))) invalid();
      const primary=row.properties[def.manifest.managedDatabases[binding].primaryKeyProperty];
      if (!primary) conflict();
      if (method==='database.update' && Object.hasOwn(args.cells,primary)) denied();
      if (method==='database.create') {
        const key=args.cells[primary];
        if (typeof key!=='string' || !key.trim() || key.length>200 || /[\0-\x1f]/.test(key)) invalid();
        const token=await auth.workspace(p);
        const matches=await execute('query_database',{database_id:db,limit:1,filters:{operator:'and',
          conditions:[{field_id:primary,operator:'equals',value:key}]}},
        {cloud:auth.cloud,token,workspaceId:p.workspace,userId:p.user,scope:'read'});
        if (!Array.isArray(matches?.rows)) conflict();
        if (matches.rows.length) conflict();
      }
      return fn(row);
    },true);
  }
  async function withUnmanagedWrite(p,db,fn,cellSets=[]) {
    const client=await pool.connect(), held=[];
    const lockDatabase=async databaseId=>{
      const lock=JSON.stringify([p.workspace,databaseId]);
      const locked=(await client.query('SELECT pg_try_advisory_lock_shared(hashtextextended($1,2)) AS locked',[lock])).rows[0].locked;
      if (!locked) conflict();
      held.push(lock);
      const owned=(await client.query(`SELECT 1 FROM hambaft_workers.managed_databases
        WHERE workspace_id=$1 AND database_id=$2 AND controlled AND status<>'detached' LIMIT 1`,
      [p.workspace,databaseId])).rowCount;
      if (owned) denied();
    };
    try {
      await lockDatabase(db);
      // Two-way relations also write to their target. Protect that database
      // against a concurrent claim and against writes from unrelated workers.
      const controlled=cellSets.length && (await client.query(`SELECT 1 FROM hambaft_workers.managed_databases
        WHERE workspace_id=$1 AND controlled AND status<>'detached' LIMIT 1`,[p.workspace])).rowCount;
      if (controlled) {
        const token=await auth.workspace(p);
        await databaseAccess(auth.cloud,token,'/api/workspace/'+p.workspace,db,true);
        const schema=await read(context(auth,token,p,db));
        const targets=new Set();
        for (const field of schema.fields) {
          if (String(field.field_type).toLowerCase()!=='relation' || !field.type_option?.is_two_way ||
              !cellSets.some(cells=>cells && Object.hasOwn(cells,field.id))) continue;
          const target=requireId(field.type_option.database_id);
          if (target!==db) targets.add(target);
        }
        for (const target of [...targets].sort()) await lockDatabase(target);
      }
      return await fn(client);
    } finally {
      for (const lock of held.reverse())
        await client.query('SELECT pg_advisory_unlock_shared(hashtextextended($1,2))',[lock]).catch(()=>{});
      client.release();
    }
  }
  async function records(p,def,binding,rows,managedRow,targets,client) {
    const decl=def.manifest.managedDatabases[binding], props=decl.schema.properties;
    const converted=[];
    for (const row of rows) {
      const cells={};
      for (const [name,value] of Object.entries(row.cells)) {
        if (!Object.hasOwn(props,name) || !managedRow.properties[name]) invalid();
        if (props[name].type==='relation') {
          if (!Array.isArray(value) || value.length>100 || value.some(key=>typeof key!=='string' || !key || key.length>200)) invalid();
          const target=props[name].target, targetDb=targets[target];
          if (!targetDb) conflict();
          const keys=target===binding && def.manifest.sync?.group!==undefined
            ? syncNamespace(p,def,target,targetDb).keys : [p.workspace,def.owner_id,def.id,target,targetDb];
          const saved=(await client.query(`SELECT value FROM hambaft_workers.sync_state
            WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3 AND binding=$4 AND database_id=$5`,
          keys)).rows[0]?.value;
          if (!Array.isArray(saved?.rows) || saved.pending) conflict();
          const ids=new Map(saved.rows.map(item=>[item.key,item.rowId]));
          if (value.some(key=>!ids.has(key))) conflict();
          cells[managedRow.properties[name]]=value.map(key=>ids.get(key));
        } else cells[managedRow.properties[name]]=value;
      }
      const keyField=managedRow.properties[decl.primaryKeyProperty];
      if (!keyField || Object.hasOwn(cells,keyField) && cells[keyField]!==row.key) invalid();
      cells[keyField]=row.key;
      converted.push({...row,cells});
    }
    return converted;
  }
  async function status(p,def) {
    if (def.owner_id!==p.user) denied();
    return (await pool.query(`SELECT binding,database_id,view_id,status,declaration,properties,operation,controlled
      FROM hambaft_workers.managed_databases WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3`,
    [p.workspace,p.user,def.id])).rows;
  }
  async function backups(p,workerId) {
    return (await pool.query(`SELECT id,binding,database_id,field_id,property,field_type,status,created_at
      FROM hambaft_workers.managed_field_backups WHERE workspace_id=$1 AND user_id=$2 AND worker_id=$3
      AND status IN ('deleted','restore_pending','converted','conversion_pending') ORDER BY created_at DESC LIMIT 100`,[p.workspace,p.user,workerId])).rows;
  }
  return {handle,assertBindings,withUnmanagedWrite,withBinding,withSyncGroupBinding,directWrite,records,status,backups,claim};
}
