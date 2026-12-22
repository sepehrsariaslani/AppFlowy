import test from 'node:test';
import assert from 'node:assert/strict';
import { validateManagedDatabases, planManagedSchema, projectManagedRemovals, projectManagedRenames, projectManagedTypeChanges,
  supportsManagedDataConversion } from './managed-schema.js';

const declaration = () => ({type:'managed',initialTitle:'مشتریان',primaryKeyProperty:'شناسه',
  schema:{properties:{نام:{type:'title'},شناسه:{type:'text'},وضعیت:{type:'select',options:[{name:'باز',color:'Blue'}]}}}});
const validate = value => validateManagedDatabases({contacts:value},{contacts:'write'},'sync');

test('allows populated conversions only for explicitly supported pairs',()=>{
  for (const type of ['url','number','checkbox','date','select','multi_select']) {
    assert.equal(supportsManagedDataConversion('text',type),true);
    assert.equal(supportsManagedDataConversion(type,'text'),true);
  }
  for (const [from,to] of [['text','text'],['number','checkbox'],['date','select'],['number','date']])
    assert.equal(supportsManagedDataConversion(from,to),false);
  assert.equal(supportsManagedDataConversion('select','multi_select'),true);
  assert.equal(supportsManagedDataConversion('multi_select','select'),true);
  for (const scalar of ['url','number','checkbox']) for (const choice of ['select','multi_select']) {
    assert.equal(supportsManagedDataConversion(scalar,choice),true);
    assert.equal(supportsManagedDataConversion(choice,scalar),true);
  }
});

test('validates scoped declarations and primary keys',()=>{
  assert.deepEqual(validate(declaration()).contacts,declaration());
  for (const change of [
    d=>{d.primaryKeyProperty='missing';},
    d=>{d.schema.properties.نام.type='text';},
    d=>{d.schema.properties.شناسه.type='number';},
    d=>{d.schema.properties.وضعیت.options.push({name:'باز'});},
    d=>{d.schema.properties.نام.options=[];},
    d=>{d.schema.properties.شناسه.type='formula';},
    d=>{d.schema.properties.شناسه.type='media';},
  ]) {
    const d=declaration(); change(d); assert.throws(()=>validate(d),/invalid_worker/);
  }
  assert.throws(()=>validateManagedDatabases({contacts:declaration()},{contacts:'read'},'sync'));
  assert.throws(()=>validateManagedDatabases({contacts:declaration()},{contacts:'write'},'tool'));
});

test('plans additions while preserving fields and detecting schema drift',()=>{
  const fields=[{id:'title',name:'نام',field_type:'Text',is_primary:true},
    {id:'key',name:'شناسه',field_type:'Text',is_primary:false},
    {id:'other',name:'یادداشت',field_type:'Text',is_primary:false}];
  const previous={primaryKeyProperty:'شناسه',properties:{نام:'title',شناسه:'key'}};
  assert.deepEqual(planManagedSchema(declaration(),fields,previous),{
    additions:[{property:'وضعیت',type:'select',options:[{name:'باز',color:'Blue'}]}],
    matches:{نام:'title',شناسه:'key'},conflicts:[],optionUpdates:[]});
  fields[1]={...fields[1],id:'replacement'};
  const changed=declaration(); delete changed.schema.properties.شناسه; changed.primaryKeyProperty='نام';
  const result=planManagedSchema(changed,fields,previous);
  assert.deepEqual(result.conflicts,[{reason:'primary_key_changed'},{property:'شناسه',reason:'field_removed'}]);
  assert.equal(planManagedSchema(declaration(),fields,previous).conflicts[0].reason,'field_changed');
  assert.equal(planManagedSchema(declaration(),[...fields,fields[0]]).conflicts[0].reason,'field_changed');
});

test('validates cross-database relation targets',()=>{
  const tasks=declaration(), projects=declaration();
  tasks.schema.properties.پروژه={type:'relation',target:'projects',twoWay:true,relatedPropertyName:'کارها'};
  assert.equal(validateManagedDatabases({tasks,projects},{tasks:'write',projects:'write'},'sync').tasks.schema.properties.پروژه.target,'projects');
  assert.throws(()=>validate(tasks),/invalid_worker/);
});

test('renames preserve field identity and require explicit compatible mappings',()=>{
  const old=declaration(), next=declaration();
  next.schema.properties['شناسه جدید']=next.schema.properties.شناسه;
  delete next.schema.properties.شناسه;
  next.primaryKeyProperty='شناسه جدید';
  const fields=[{id:'title',name:'نام',field_type:'Text',is_primary:true},
    {id:'key',name:'شناسه',field_type:'Text',is_primary:false}];
  const previous={primaryKeyProperty:'شناسه',properties:{نام:'title',شناسه:'key'},declaration:old};
  const result=projectManagedRenames(next,fields,previous,{'شناسه':'شناسه جدید'});
  assert.deepEqual(result.operations,[{from:'شناسه',to:'شناسه جدید',fieldId:'key',alreadyApplied:false}]);
  assert.equal(result.previous.primaryKeyProperty,'شناسه جدید');
  assert.equal(result.fields[1].name,'شناسه جدید');
  assert.equal(projectManagedRenames(next,result.fields,previous,{'شناسه':'شناسه جدید'}).operations[0].alreadyApplied,true);
  assert.throws(()=>projectManagedRenames(next,fields,previous,{'نام':'شناسه جدید'}),/invalid_worker/);
});

test('projects only explicit supported conversions of tracked non-key properties',()=>{
  const old=declaration(), next=declaration();
  next.schema.properties.وضعیت={type:'checkbox'};
  const fields=[{id:'title',name:'نام',field_type:'text',is_primary:true},
    {id:'key',name:'شناسه',field_type:'text',is_primary:false},
    {id:'status',name:'وضعیت',field_type:'SingleSelect',is_primary:false}];
  const previous={primaryKeyProperty:'شناسه',properties:{نام:'title',شناسه:'key',وضعیت:'status'},declaration:old};
  const projected=projectManagedTypeChanges(next,fields,previous,{وضعیت:true});
  assert.deepEqual(projected.operations,[{property:'وضعیت',fieldId:'status',from:'select',to:'checkbox',alreadyApplied:false}]);
  assert.equal(projected.fields[2].field_type,'checkbox');
  assert.equal(previous.declaration.schema.properties.وضعیت.type,'select');
  assert.equal(projectManagedTypeChanges(next,projected.fields,previous,{وضعیت:true}).operations[0].alreadyApplied,true);
  for (const change of [{نام:true},{شناسه:true},{missing:true},{وضعیت:false}])
    assert.throws(()=>projectManagedTypeChanges(next,fields,previous,change),/invalid_worker/);
  assert.throws(()=>projectManagedTypeChanges(next,[...fields.slice(0,2),{...fields[2],field_type:'number'}],previous,{وضعیت:true}),/invalid_worker/);
});

test('projects select options for a reviewed type change without changing the prior declaration',()=>{
  const old=declaration(), next=declaration();
  old.schema.properties.وضعیت={type:'text'};
  const fields=[{id:'title',name:'نام',field_type:'text',is_primary:true},
    {id:'key',name:'شناسه',field_type:'text',is_primary:false},
    {id:'status',name:'وضعیت',field_type:'text',is_primary:false,type_option:{}}];
  const previous={primaryKeyProperty:'شناسه',properties:{نام:'title',شناسه:'key',وضعیت:'status'},declaration:old};
  const result=projectManagedTypeChanges(next,fields,previous,{وضعیت:true});
  const plan=planManagedSchema(next,result.fields,result.previous);
  assert.deepEqual(plan.conflicts,[]);
  assert.deepEqual(plan.optionUpdates,[]);
  assert.equal(previous.declaration.schema.properties.وضعیت.type,'text');
  assert.equal(fields[2].field_type,'text');
});

test('removals require an explicit tracked non-key simple property',()=>{
  const old=declaration(),next=declaration();delete next.schema.properties.وضعیت;
  const fields=[{id:'title',name:'نام',field_type:'text',is_primary:true},
    {id:'key',name:'شناسه',field_type:'text',is_primary:false},
    {id:'status',name:'وضعیت',field_type:'SingleSelect',is_primary:false}];
  const previous={primaryKeyProperty:'شناسه',properties:{نام:'title',شناسه:'key',وضعیت:'status'},declaration:old};
  const result=projectManagedRemovals(next,fields,previous,{وضعیت:true});
  assert.deepEqual(result.operations,[{property:'وضعیت',fieldId:'status',type:'select'}]);
  assert.equal(result.fields.length,2);assert.ok(previous.properties.وضعیت);
  for (const request of [{نام:true},{شناسه:true},{missing:true},{وضعیت:false}])
    assert.throws(()=>projectManagedRemovals(next,fields,previous,request),/invalid_worker/);
});
