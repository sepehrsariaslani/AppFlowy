import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { makeManagedSchemas } from './worker-managed-schema.js';
import { validatePackage } from '../workers/sdk/contract.js';

const url=process.env.AGENTS_TEST_DATABASE_URL;
const typeMap={text:'text',number:'number',date:'date',checkbox:'checkbox',url:'url',
  select:'SingleSelect',multi_select:'MultiSelect',person:'person',media:'media',relation:'Relation'};

test('managed schemas provision, migrate, relate and detach without deleting Cloud data',
  {skip:!url,timeout:120000},async()=>{
  const pool=new pg.Pool({connectionString:url,max:8});
  const p={workspace:randomUUID(),user:randomUUID(),session:randomUUID()};
  const worker=randomUUID(), parent=randomUUID(), databases=new Map();
  let writes=[], failAfter, blockedType=false, blockedRemove=false, dedicated=false, writable=true;
  let rowDataVersion=1, restoredData=true;
  let convertedType='text', conversionReason;
  const directKeys=new Map();
  const auth={workspace:async()=>p.user,cloud:async path=>{
    const match=path.match(/\/collab\/([0-9a-f-]+)\/permission/);
    if (match) return {object_id:match[1],collab_type:1,can_read:true,can_write:writable,governing_view_id:match[1]};
    const view=path.match(/root_view_id=([0-9a-f-]+)/)?.[1];
    return {view_id:view,is_locked:false};
  }};
  const revision=db=>String(db.version).padStart(64,'0');
  const read=async({databaseId})=>{
    const db=databases.get(databaseId);
    assert.ok(db);
    return {revision:revision(db),fields:structuredClone(db.fields)};
  };
  const execute=async(name,args)=>{
    writes.push(name);
    if (name==='create_database') {
      const id=randomUUID(), view=randomUUID();
      databases.set(id,{view,version:1,fields:[{id:'title',name:args.primary_field.name,field_type:'text',is_primary:true,type_option:{}}]});
      return {database_id:id,view_id:view};
    }
    if (name==='query_database') {
      const key=args.filters.conditions[0].value;
      return {rows:directKeys.get(args.database_id)?.has(key) ? [{id:randomUUID()}] : []};
    }
    const db=databases.get(args.database_id);
    assert.ok(db);
    if (name==='list_database_views') return [{view_id:db.view}];
    if (args.expected_revision) assert.equal(args.expected_revision,revision(db));
    if (name==='update_database_field') {
      db.fields.find(field=>field.id===args.field_id).name=args.name;
      db.version++;
      return {};
    }
    if (name==='change_database_field_type') {
      const field=db.fields.find(item=>item.id===args.field_id);
      field.field_type=typeMap[args.new_type]; db.version++;
      if (failAfter==='type') {failAfter=null;throw Error('lost response');}
      return {};
    }
    if (name==='create_database_field' || name==='create_relation_field') {
      const relation=name==='create_relation_field';
      const id=randomUUID().replaceAll('-','').slice(0,12);
      const option=relation ? {database_id:args.target_database_id,is_two_way:!!args.two_way,
        reciprocal_field_name:args.reciprocal_name} :
        ['select','multi_select'].includes(args.type) ? {content:JSON.stringify({options:[]})} :
        args.type==='person' ? {is_single_select:!!args.single_person} : {};
      db.fields.push({id,name:args.name,field_type:relation ? 'Relation' : typeMap[args.type],is_primary:false,type_option:option});
      db.version++;
      if (relation && args.two_way) {
        const target=databases.get(args.target_database_id);
        target.fields.push({id:randomUUID().replaceAll('-','').slice(0,12),name:args.reciprocal_name,
          field_type:'Relation',is_primary:false,type_option:{database_id:args.database_id,is_two_way:true}});
        target.version++;
      }
      if (failAfter===args.name) { failAfter=null; throw Error('lost response'); }
      return {field_id:id};
    }
    if (name==='set_database_select_options') {
      const field=db.fields.find(f=>f.id===args.field_id);
      field.type_option={content:JSON.stringify({options:args.options.map(o=>({...o,id:o.id ?? randomUUID()}))})};
      db.version++;
      return {};
    }
    throw Error('Unexpected operation '+name);
  };
  const checkType=async()=>{
    if (blockedType) throw Object.assign(Error('cell'),{code:'UNSUPPORTED_CAPABILITY',details:{reason:'field_not_empty'}});
  };
  const fieldOperations={
    async prepareRemove({databaseId},id,expected) {
      const db=databases.get(databaseId);assert.equal(revision(db),expected);
      if (blockedRemove) throw Object.assign(Error('cell'),{code:'UNSUPPORTED_CAPABILITY',details:{reason:'field_not_empty'}});
      return Buffer.from(JSON.stringify(db.fields.find(field=>field.id===id))).toString('base64');
    },
    async remove({databaseId},id,expected) {
      const db=databases.get(databaseId);assert.equal(revision(db),expected);
      db.fields=db.fields.filter(field=>field.id!==id);db.version++;
      if (failAfter==='delete') {failAfter=null;throw Error('lost response');}
    },
    async prepareRestore({databaseId},backup) {
      const db=databases.get(databaseId);
      assert.ok(!db.fields.some(field=>field.id===backup.field_id || field.name===backup.property));
      return revision(db);
    },
    async restore({databaseId},backup,expected) {
      const db=databases.get(databaseId);assert.equal(revision(db),expected);
      db.fields.push(JSON.parse(Buffer.from(backup.snapshot,'base64').toString()));db.version++;
      if (failAfter==='restore') {failAfter=null;throw Error('lost response');}
    },
    async prepareRemoveWithData({databaseId},id,expected) {
      const db=databases.get(databaseId);assert.equal(revision(db),expected);
      return {snapshot:JSON.stringify({field:db.fields.find(field=>field.id===id)}),dataRevision:String(rowDataVersion),dataRows:1};
    },
    async removeWithData(native,id,expected,dataRevision) {
      assert.equal(dataRevision,String(rowDataVersion));
      await fieldOperations.remove(native,id,expected);restoredData=false;
    },
    async prepareRestoreWithData({databaseId},backup,expected) {
      const db=databases.get(databaseId);assert.equal(revision(db),expected);
      if (backup.status!=='restore_pending') assert.ok(!db.fields.some(field=>field.id===backup.field_id));
      return {revision:expected,dataRevision:String(rowDataVersion),dataRows:1};
    },
    async restoreWithData({databaseId},backup,expected,dataRevision) {
      const db=databases.get(databaseId);assert.equal(revision(db),expected);assert.equal(dataRevision,String(rowDataVersion));
      if (!db.fields.some(field=>field.id===backup.field_id)) {db.fields.push(JSON.parse(backup.snapshot).field);db.version++;}
      if (failAfter==='restorePartial') {failAfter=null;throw Error('lost response');}
      restoredData=true;
    },
    async inspectRestoredData() {return restoredData;},
    async prepareConversion({databaseId},id,from,to,expected,properties) {
      assert.equal(revision(databases.get(databaseId)),expected);
      if (conversionReason) throw Object.assign(Error('invalid value'),{code:'VALIDATION_ERROR',details:{reason:conversionReason}});
      const sourceField=structuredClone(databases.get(databaseId).fields.find(field=>field.id===id));
      return {snapshot:JSON.stringify({version:2,kind:'type_change',from,to,id,sourceField,
        sourceProperty:properties?.source,targetProperty:properties?.target}),dataRevision:String(rowDataVersion),dataRows:1};
    },
    async applyConversion({databaseId},backup,expected,dataRevision) {
      const db=databases.get(databaseId);assert.equal(revision(db),expected);assert.equal(dataRevision,String(rowDataVersion));
      const data=JSON.parse(backup.snapshot),field=db.fields.find(field=>field.id===backup.field_id);
      field.field_type=typeMap[data.to];
      field.type_option=['select','multi_select'].includes(data.to)
        ? {content:JSON.stringify({options:data.targetProperty.options.map((option,index)=>({id:'option'+index,...option}))})} : {};
      db.version++;convertedType=data.to;
      if (failAfter==='conversion') {failAfter=null;throw Error('lost response');}
    },
    async prepareConversionRestore({databaseId},backup,expected) {
      assert.equal(revision(databases.get(databaseId)),expected);
      return {revision:expected,dataRevision:String(rowDataVersion),dataRows:1,kind:'type_change'};
    },
    async restoreConversion({databaseId},backup,expected,dataRevision) {
      const db=databases.get(databaseId);assert.equal(revision(db),expected);assert.equal(dataRevision,String(rowDataVersion));
      const index=db.fields.findIndex(field=>field.id===backup.field_id);
      db.fields[index]=JSON.parse(backup.snapshot).sourceField;db.version++;convertedType=backup.field_type;
      if (failAfter==='restoreConversion') {failAfter=null;throw Error('lost response');}
    },
  };
  const service=makeManagedSchemas({pool,auth,read,execute,checkType,fieldOperations});
  const declaration=(type='managed')=>({type,initialTitle:'Contacts',primaryKeyProperty:'ID',
    schema:{properties:{Name:{type:'title'},ID:{type:'text'},Status:{type:'select',options:[{name:'Open',color:'Blue'}]}}}});
  const def={id:worker,owner_id:p.user,kind:'sync',manifest:{kind:'sync',databases:{contacts:'write',projects:'write'},
    managedDatabases:{contacts:declaration(),projects:declaration()}}};
  const call=(action,binding='contacts',extra={})=>service.handle(p,def,action,{binding,confirm:true,...extra});
  const migrate=async binding=>{
    const plan=await call('plan',binding);
    assert.deepEqual(plan.conflicts,[]);
    return call('migrate',binding,{planHash:plan.planHash,revision:plan.revision});
  };
  try {
    assert.match((await pool.query('SELECT current_database() AS name')).rows[0].name,/^hambaft_agents_test_/);
    dedicated=true;
    await pool.query(await readFile(new URL('./workers-schema.sql',import.meta.url),'utf8'));
    validatePackage({manifest:{...def.manifest,name:'Sync',entry:'index.ts'},files:{'index.ts':'export default () => null'}});
    await assert.rejects(service.handle(p,def,'provision',{binding:'contacts',parentId:parent}),{code:'worker_denied'});
    const created=await call('provision','contacts',{parentId:parent});
    const db=created.database_id;
    await assert.rejects(service.assertBindings(p,def,{contacts:db}),{code:'worker_managed_conflict'});
    const plan=await call('plan');
    assert.deepEqual(plan.additions.map(a=>a.property),['ID','Status']);
    databases.get(db).version++;
    await assert.rejects(call('migrate','contacts',{planHash:plan.planHash,revision:plan.revision}),{code:'worker_managed_conflict'});
    const ready=await migrate('contacts');
    const project=await call('provision','projects',{parentId:parent});
    await migrate('projects');
    await service.assertBindings(p,def,{contacts:db,projects:project.database_id});
    await assert.rejects(service.withUnmanagedWrite(p,db,()=>{}),{code:'worker_denied'});
    const external=randomUUID();
    databases.set(external,{version:1,fields:[{id:'link',name:'Link',field_type:'Relation',is_primary:false,
      type_option:{database_id:db,is_two_way:true}}]});
    await assert.rejects(service.withUnmanagedWrite(p,external,()=>assert.fail('controlled target was written'),
      [{link:[randomUUID()]}]),{code:'worker_denied'});
    assert.equal(await service.withUnmanagedWrite(p,external,()=>true,[{other:'value'}]),true);
    const converted=await service.withBinding(p,def,'contacts',db,(row,targets,client)=>
      service.records(p,def,'contacts',[{key:'external-1',cells:{Name:'Ali'}}],row,targets,client));
    assert.equal(converted[0].cells[ready.properties.ID],'external-1');
    await assert.rejects(service.withBinding(p,def,'contacts',db,(row,targets,client)=>
      service.records(p,def,'contacts',[{key:'external-1',cells:{ID:'wrong'}}],row,targets,client)),{code:'invalid_worker'});

    // A concurrent detach must wait for the active writer to finish.
    let release, entered;
    const gate=new Promise(resolve=>{release=resolve;});
    const started=new Promise(resolve=>{entered=resolve;});
    const active=service.withBinding(p,def,'contacts',db,async()=>{entered();await gate;});
    await started;
    await assert.rejects(call('detach'),{code:'worker_managed_conflict'});
    release(); await active;

    def.manifest.managedDatabases.contacts.schema.properties.Project={type:'relation',target:'projects',
      twoWay:true,relatedPropertyName:'Contacts'};
    const related=await migrate('contacts');
    const targetRow=randomUUID();
    await pool.query(`INSERT INTO hambaft_workers.sync_state(workspace_id,user_id,worker_id,binding,database_id,value)
      VALUES($1,$2,$3,'projects',$4,$5)`,[p.workspace,p.user,worker,project.database_id,
      JSON.stringify({rows:[{key:'project-1',rowId:targetRow,revision:'r',fingerprint:'f'}],pending:null})]);
    const linked=await service.withBinding(p,def,'contacts',db,(row,targets,client)=>
      service.records(p,def,'contacts',[{key:'external-2',cells:{Project:['project-1']}}],row,targets,client));
    assert.deepEqual(linked[0].cells[related.properties.Project],[targetRow]);
    await assert.rejects(service.withBinding(p,def,'contacts',db,(row,targets,client)=>
      service.records(p,def,'contacts',[{key:'external-2',cells:{Project:['missing']}}],row,targets,client)),
      {code:'worker_managed_conflict'});

    // A lost response leaves a journal and requires an explicit inspection.
    def.manifest.managedDatabases.contacts.schema.properties.Note={type:'text'};
    failAfter='Note';
    const interrupted=await call('plan');
    await assert.rejects(call('migrate','contacts',{planHash:interrupted.planHash,revision:interrupted.revision}),
      {code:'worker_managed_conflict'});
    const status=(await service.status(p,def)).find(row=>row.binding==='contacts');
    assert.equal(status.status,'uncertain'); assert.equal(status.operation.property,'Note');
    await call('recover');
    assert.equal((await call('plan')).conflicts[0].reason,'unmanaged_field');
    const note=databases.get(db).fields.find(field=>field.name==='Note');
    const adopted=await call('plan','contacts',{adopt:{Note:note.id}});
    await call('migrate','contacts',{adopt:{Note:note.id},planHash:adopted.planHash,revision:adopted.revision});
    const schema=def.manifest.managedDatabases.contacts;
    schema.schema.properties['External ID']=schema.schema.properties.ID;
    delete schema.schema.properties.ID;
    schema.primaryKeyProperty='External ID';
    const renames={ID:'External ID'}, rename=await call('plan','contacts',{renames});
    assert.equal(rename.renames[0].fieldId,ready.properties.ID);
    await call('migrate','contacts',{renames,planHash:rename.planHash,revision:rename.revision});
    assert.equal(databases.get(db).fields.find(field=>field.id===ready.properties.ID).name,'External ID');
    schema.schema.properties['External ID'].type='number';
    assert.ok((await call('plan')).conflicts.some(item=>item.reason==='field_type_changed'));
    schema.schema.properties['External ID'].type='text';

    // A restored select keeps its full declaration and native option identities.
    schema.schema.properties.Status={type:'text'};
    const statusConversion={typeChanges:{Status:true},backupTypeData:true};
    const statusPlan=await call('plan','contacts',statusConversion);
    assert.deepEqual(statusPlan.conflicts,[]);
    await call('migrate','contacts',{...statusConversion,planHash:statusPlan.planHash,revision:statusPlan.revision});
    const [statusBackup]=await service.backups(p,worker);
    const statusRestore=await call('restore-plan','contacts',{backupId:statusBackup.id});
    await call('restore','contacts',{backupId:statusBackup.id,planHash:statusRestore.planHash,revision:statusRestore.revision});
    const restoredStatus=(await service.status(p,def)).find(row=>row.binding==='contacts');
    assert.deepEqual(restoredStatus.declaration.schema.properties.Status,{type:'select',options:[{name:'Open',color:'Blue'}]});
    schema.schema.properties.Status={type:'select',options:[{name:'Open',color:'Blue'}]};

    // An empty property can be converted after explicit review. A lost
    // response is recovered by adopting the already-applied type by ID.
    schema.schema.properties.Status={type:'checkbox'};
    const typeChanges={Status:true};
    blockedType=true;
    const blocked=await call('plan','contacts',{typeChanges});
    assert.ok(blocked.conflicts.some(item=>item.reason==='field_not_empty'));
    await assert.rejects(call('migrate','contacts',{typeChanges,planHash:blocked.planHash,revision:blocked.revision}),
      {code:'worker_managed_conflict'});
    blockedType=false;
    const conversion=await call('plan','contacts',{typeChanges});
    assert.deepEqual(conversion.conflicts,[]);
    assert.equal(conversion.typeChanges[0].fieldId,ready.properties.Status);
    failAfter='type';
    await assert.rejects(call('migrate','contacts',{typeChanges,planHash:conversion.planHash,revision:conversion.revision}),
      {code:'worker_managed_conflict'});
    await call('recover');
    blockedType=true;
    const changedAfterSwitch=await call('plan','contacts',{typeChanges});
    assert.ok(changedAfterSwitch.conflicts.some(item=>item.reason==='field_not_empty'));
    blockedType=false;
    const resumed=await call('plan','contacts',{typeChanges});
    assert.equal(resumed.typeChanges[0].alreadyApplied,true);
    await call('migrate','contacts',{typeChanges,planHash:resumed.planHash,revision:resumed.revision});
    assert.equal((await service.status(p,def)).find(row=>row.binding==='contacts').declaration.schema.properties.Status.type,'checkbox');

    schema.schema.properties.Website={type:'text'};
    await migrate('contacts');
    schema.schema.properties.Website={type:'url'};
    const conversionOptions={typeChanges:{Website:true},backupTypeData:true};
    schema.schema.properties.Status={type:'text'};
    const combined=await call('plan','contacts',{typeChanges:{Website:true,Status:true},backupTypeData:true});
    assert.ok(combined.conflicts.some(item=>item.reason==='field_conversion_separate'));
    schema.schema.properties.Status={type:'checkbox'};
    await assert.rejects(call('plan','contacts',{backupTypeData:true}),{code:'invalid_worker'});
    const withData=await call('plan','contacts',conversionOptions);
    assert.equal(withData.typeChanges[0].dataRows,1);
    rowDataVersion++;
    await assert.rejects(call('migrate','contacts',{...conversionOptions,planHash:withData.planHash,revision:withData.revision}),
      {code:'worker_managed_conflict'});
    const freshConversion=await call('plan','contacts',conversionOptions);
    failAfter='conversion';
    await assert.rejects(call('migrate','contacts',{...conversionOptions,planHash:freshConversion.planHash,revision:freshConversion.revision}),
      {code:'worker_managed_conflict'});
    await call('recover');
    const [conversionBackup]=await service.backups(p,worker);
    assert.equal(conversionBackup.status,'conversion_pending');
    await assert.rejects(call('plan'),{code:'worker_managed_conflict'});
    await assert.rejects(call('detach'),{code:'worker_managed_conflict'});
    const rollback=await call('restore-plan','contacts',{backupId:conversionBackup.id});
    assert.equal(rollback.kind,'type_change');
    failAfter='restoreConversion';
    await assert.rejects(call('restore','contacts',{backupId:conversionBackup.id,planHash:rollback.planHash,revision:rollback.revision}),
      {code:'worker_managed_conflict'});
    await call('recover');
    const resumeRollback=await call('restore-plan','contacts',{backupId:conversionBackup.id});
    await call('restore','contacts',{backupId:conversionBackup.id,planHash:resumeRollback.planHash,revision:resumeRollback.revision});
    assert.equal(convertedType,'text');
    const retryConversion=await call('plan','contacts',conversionOptions);
    await call('migrate','contacts',{...conversionOptions,planHash:retryConversion.planHash,revision:retryConversion.revision});
    const [completedConversion]=await service.backups(p,worker);
    assert.equal(completedConversion.status,'converted');assert.equal(convertedType,'url');
    const completedRollback=await call('restore-plan','contacts',{backupId:completedConversion.id});
    await call('restore','contacts',{backupId:completedConversion.id,planHash:completedRollback.planHash,revision:completedRollback.revision});
    schema.schema.properties.Website={type:'text'};
    assert.deepEqual(await service.backups(p,worker),[]);

    for (const [type,reason] of [['number','field_conversion_number'],['checkbox','field_conversion_checkbox'],
      ['date','field_conversion_date'],['select','field_conversion_select'],['multi_select','field_conversion_select']]) {
      schema.schema.properties.Website={type,...(['select','multi_select'].includes(type)
        ? {options:[{name:'Open',color:'Blue'}]} : {})};
      if (['date','select','multi_select'].includes(type)) {
        const requiresBackup=await call('plan','contacts',{typeChanges:{Website:true}});
        assert.ok(requiresBackup.conflicts.some(item=>item.reason==='field_conversion_requires_backup'));
      }
      conversionReason=reason;
      const invalidPlan=await call('plan','contacts',conversionOptions);
      assert.ok(invalidPlan.conflicts.some(item=>item.reason===reason));
      conversionReason=null;
      const scalarPlan=await call('plan','contacts',conversionOptions);
      await call('migrate','contacts',{...conversionOptions,planHash:scalarPlan.planHash,revision:scalarPlan.revision});
      const [scalarBackup]=await service.backups(p,worker);
      assert.equal(convertedType,type);assert.equal(scalarBackup.status,'converted');
      const scalarRestore=await call('restore-plan','contacts',{backupId:scalarBackup.id});
      await call('restore','contacts',{backupId:scalarBackup.id,planHash:scalarRestore.planHash,revision:scalarRestore.revision});
      assert.equal(convertedType,'text');
    }
    schema.schema.properties.Website={type:'text'};
    assert.deepEqual(await service.backups(p,worker),[]);

    delete schema.schema.properties.Note;
    const removeFields={Note:true};
    blockedRemove=true;
    const blockedRemoval=await call('plan','contacts',{removeFields});
    assert.ok(blockedRemoval.conflicts.some(item=>item.reason==='field_not_empty'));
    await assert.rejects(call('migrate','contacts',{removeFields,planHash:blockedRemoval.planHash,revision:blockedRemoval.revision}),
      {code:'worker_managed_conflict'});
    blockedRemove=false;
    const removal=await call('plan','contacts',{removeFields});
    assert.deepEqual(removal.conflicts,[]);assert.equal(removal.removals[0].fieldId,note.id);
    failAfter='delete';
    await assert.rejects(call('migrate','contacts',{removeFields,planHash:removal.planHash,revision:removal.revision}),
      {code:'worker_managed_conflict'});
    await call('recover');
    const [backup]=await service.backups(p,worker);
    assert.equal(backup.property,'Note');assert.equal(backup.field_id,note.id);assert.equal(backup.snapshot,undefined);
    assert.ok(!databases.get(db).fields.some(field=>field.id===note.id));
    await assert.rejects(call('restore-plan','projects',{backupId:backup.id}),{code:'worker_managed_conflict'});
    const restore=await call('restore-plan','contacts',{backupId:backup.id,confirm:false});
    await assert.rejects(call('restore','contacts',{backupId:backup.id,planHash:restore.planHash,
      revision:restore.revision,confirm:false}),{code:'worker_denied'});
    await assert.rejects(call('restore','contacts',{backupId:backup.id,planHash:restore.planHash,revision:'bad'}),
      {code:'worker_managed_conflict'});
    failAfter='restore';
    await assert.rejects(call('restore','contacts',{backupId:backup.id,planHash:restore.planHash,revision:restore.revision}),
      {code:'worker_managed_conflict'});
    await call('recover');
    assert.deepEqual(await service.backups(p,worker),[]);
    assert.equal(databases.get(db).fields.find(field=>field.id===note.id).name,'Note');
    assert.ok(!(await service.status(p,def)).find(row=>row.binding==='contacts').properties.Note);

    // A populated property requires explicit opt-in and a fresh row revision.
    schema.schema.properties.Note={type:'text'};
    const readopt=await call('plan','contacts',{adopt:{Note:note.id}});
    await call('migrate','contacts',{adopt:{Note:note.id},planHash:readopt.planHash,revision:readopt.revision});
    delete schema.schema.properties.Note;
    await assert.rejects(call('plan','contacts',{backupFieldData:true}),{code:'invalid_worker'});
    const options={removeFields:{Note:true},backupFieldData:true};
    const dataPlan=await call('plan','contacts',options);
    assert.equal(dataPlan.removals[0].dataRows,1);
    rowDataVersion++;
    await assert.rejects(call('migrate','contacts',{...options,planHash:dataPlan.planHash,revision:dataPlan.revision}),
      {code:'worker_managed_conflict'});
    const fresh=await call('plan','contacts',options);
    await call('migrate','contacts',{...options,planHash:fresh.planHash,revision:fresh.revision});
    const [dataBackup]=await service.backups(p,worker);
    assert.equal(dataBackup.property,'Note');
    const dataRestore=await call('restore-plan','contacts',{backupId:dataBackup.id});
    assert.equal(dataRestore.dataRows,1);
    failAfter='restorePartial';
    await assert.rejects(call('restore','contacts',{backupId:dataBackup.id,planHash:dataRestore.planHash,revision:dataRestore.revision}),
      {code:'worker_managed_conflict'});
    await call('recover');
    assert.equal((await service.backups(p,worker))[0].status,'restore_pending');
    const resumeData=await call('restore-plan','contacts',{backupId:dataBackup.id});
    await call('restore','contacts',{backupId:dataBackup.id,planHash:resumeData.planHash,revision:resumeData.revision});
    assert.deepEqual(await service.backups(p,worker),[]);
    assert.equal(restoredData,true);

    const before=structuredClone(databases.get(db)), count=writes.length;
    await call('detach');
    assert.deepEqual(databases.get(db),before); assert.equal(writes.length,count);
    assert.equal((await service.status(p,def)).find(row=>row.binding==='contacts').status,'detached');
    await service.withUnmanagedWrite(p,db,()=>{});
    await assert.rejects(service.assertBindings(p,def,{contacts:db}),{code:'worker_managed_conflict'});
    const other={...def,id:randomUUID(),manifest:{...def.manifest,managedDatabases:{contacts:declaration('attached')}}};
    await service.handle(p,other,'attach',{binding:'contacts',databaseId:db,confirm:true});
    const attached=await service.handle(p,other,'plan',{binding:'contacts'});
    assert.ok(attached.conflicts.some(item=>item.reason==='unmanaged_field' && item.property==='Name'));
    const title=databases.get(db).fields.find(field=>field.is_primary);
    const adoptedTitle=await service.handle(p,other,'plan',{binding:'contacts',adopt:{Name:title.id}});
    assert.ok(!adoptedTitle.conflicts.some(item=>item.property==='Name'));
    await assert.rejects(call('attach','contacts',{databaseId:db}),{code:'worker_denied'});
    await service.handle(p,other,'detach',{binding:'contacts',confirm:true});
    const databaseDef={...def,id:randomUUID(),kind:'database',manifest:{kind:'database',
      databases:{contacts:'write'},managedDatabases:{contacts:declaration()}}};
    const direct=(action,input={})=>service.handle(p,databaseDef,action,{binding:'contacts',confirm:true,...input});
    const directDb=(await direct('provision',{parentId:parent})).database_id;
    const directPlan=await direct('plan');
    const directReady=await direct('migrate',{planHash:directPlan.planHash,revision:directPlan.revision});
    const primary=directReady.properties.ID, keys=new Set(); directKeys.set(directDb,keys);
    await service.directWrite(p,databaseDef,'contacts',directDb,'database.create',{cells:{[primary]:'unique'}},
      ()=>{keys.add('unique');return true;});
    await assert.rejects(service.directWrite(p,databaseDef,'contacts',directDb,'database.create',
      {cells:{[primary]:'unique'}},()=>assert.fail()),{code:'worker_managed_conflict'});
    await assert.rejects(service.directWrite(p,databaseDef,'contacts',directDb,'database.update',
      {cells:{[primary]:'changed'}},()=>assert.fail()),{code:'worker_denied'});
    await assert.rejects(service.directWrite(p,databaseDef,'contacts',directDb,'database.create',
      {cells:{unknown:'value'}},()=>assert.fail()),{code:'invalid_worker'});
    await assert.rejects(service.directWrite(p,def,'projects',project.database_id,'database.create',
      {cells:{}},()=>assert.fail()),{code:'worker_denied'});
    writable=false;
    await assert.rejects(service.handle(p,other,'attach',{binding:'contacts',databaseId:db,confirm:true}),{code:'PERMISSION_DENIED'});
  } finally {
    try {
      if (dedicated) for (const table of ['sync_state','sync_cycles','managed_field_backups','managed_databases'])
        await pool.query('DELETE FROM hambaft_workers.'+table+' WHERE workspace_id=$1',[p.workspace]);
    } finally { await pool.end(); }
  }
});
