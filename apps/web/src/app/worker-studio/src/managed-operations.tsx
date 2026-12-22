import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Collapsible, CollapsibleGroup } from '@astryxdesign/core/Collapsible';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';

import type { ManagedDatabase, ProjectCapability } from './project-editor';

type Request = (operation:string,value?:unknown)=>Promise<unknown>;
type Labels = (key:string)=>string;
type Row = {binding:string;database_id:string|null;view_id:string|null;status:string;controlled:boolean;
  declaration:ManagedDatabase|null;properties:Record<string,string>|null;operation:unknown;
  backups?:{id:string;property:string;field_type:string;status:string}[]};
type Plan = {revision:string;planHash:string;additions:{property:string}[];renames:{from:string;to:string}[];
  typeChanges:{property:string;from:string;to:string;alreadyApplied:boolean;dataRows?:number}[];
  removals?:{property:string;dataRows?:number}[];
  optionUpdates:{property:string}[];conflicts:{property?:string;reason:string}[];
  fields:{id:string;name:string;field_type:string}[]};
type RestorePlan={backupId:string;property:string;revision:string;planHash:string;dataRows?:number;kind?:'type_change'};
type Action = 'detach'|'recover'|'migrate'|'restore';

function BindingOperations({binding,decl,row,request,workerId,l,onRefresh,onBound}:{
  binding:string;decl?:ManagedDatabase;row?:Row;request:Request;workerId:string;l:Labels;
  onRefresh:()=>Promise<void>;onBound:(binding:string,id:string|null)=>void;
}) {
  const [parent,setParent]=useState(''), [database,setDatabase]=useState(''), [view,setView]=useState('');
  const [renames,setRenames]=useState<Record<string,string>>({}), [adopt,setAdopt]=useState<Record<string,string>>({});
  const [typeChanges,setTypeChanges]=useState<Record<string,boolean>>({});
  const [removeFields,setRemoveFields]=useState<Record<string,boolean>>({});
  const [backupFieldData,setBackupFieldData]=useState(false);
  const [backupTypeData,setBackupTypeData]=useState(false);
  const includeFieldData=backupFieldData && Object.keys(removeFields).length>0;
  const includeTypeData=backupTypeData && Object.keys(typeChanges).length>0;
  const [restorePlan,setRestorePlan]=useState<RestorePlan|null>(null);
  const [plan,setPlan]=useState<Plan|null>(null), [confirm,setConfirm]=useState<Action|null>(null);
  const [busy,setBusy]=useState(false), [failed,setFailed]=useState(false);
  const call=(action:string,data:unknown)=>request(
    ['provision','attach'].includes(action) ? action : 'managedAction',
    {id:workerId,action,data});

  async function act(action:string,data:Record<string,unknown>={}) {
    setBusy(true); setFailed(false);
    try {
      const result=await call(action,{binding,...data}) as {database_id?:string};

      if (['provision','attach'].includes(action) && result.database_id) onBound(binding,result.database_id);
      if (action==='detach') onBound(binding,null);
      if (action==='plan') setPlan(result as Plan);
      else if (action==='restore-plan') {setRestorePlan(result as RestorePlan);setPlan(null);}
      else {setPlan(null);setRestorePlan(null);setRenames({});setAdopt({});setTypeChanges({});setRemoveFields({});setBackupFieldData(false);setBackupTypeData(false);setConfirm(null);await onRefresh();}
    } catch {setFailed(true);setConfirm(null);setPlan(null);setRestorePlan(null);if (!['plan','restore-plan'].includes(action)) await onRefresh();}
    finally {setBusy(false);}
  }

  const old=row?.declaration?.schema.properties ?? {};
  const current=decl?.schema.properties ?? {};
  const removed=Object.keys(old).filter(name=>!Object.hasOwn(current,name) && old[name].type!=='relation');
  const convertible=Object.keys(old).filter(name=>Object.hasOwn(current,name) && name!==decl?.primaryKeyProperty &&
    name!==row?.declaration?.primaryKeyProperty && old[name].type!==current[name].type &&
    ['text','number','date','select','multi_select','checkbox','url'].includes(old[name].type) &&
    (['text','number','checkbox','url'].includes(current[name].type) ||
      supportsConversion(old[name].type,current[name].type)));

  function supportsConversion(from:string,to:string) {
    return from!==to && (from==='text' && ['url','number','checkbox','date','select','multi_select'].includes(to) ||
      to==='text' && ['url','number','checkbox','date','select','multi_select'].includes(from) ||
      ['url','number','checkbox'].includes(from) && ['select','multi_select'].includes(to) ||
      ['select','multi_select'].includes(from) && ['url','number','checkbox'].includes(to) ||
      from==='select' && to==='multi_select' || from==='multi_select' && to==='select');
  }

  const supportsData=(name:string)=> {
    const from=old[name].type, to=current[name].type;

    return supportsConversion(from,to);
  };

  const requiresBackup=(name:string)=>['date','select','multi_select'].includes(current[name].type);

  const ready=!!row?.database_id && ['ready','unconfigured'].includes(row.status);
  const status=['pending','uncertain','migrating','ready','unconfigured','detached'].includes(row?.status ?? '') ? row!.status : 'none';
  const usablePlan=!!plan && !plan.conflicts.length;
  const confirmAction=()=> {
    if (confirm==='migrate' && plan) void act('migrate',{confirm:true,revision:plan.revision,planHash:plan.planHash,renames,adopt,typeChanges,removeFields,...(includeFieldData ? {backupFieldData:true} : {}),...(includeTypeData ? {backupTypeData:true} : {})});
    else if (confirm==='restore' && restorePlan) void act('restore',{confirm:true,...restorePlan});
    else if (confirm) void act(confirm,{confirm:true});
  };

  return <VStack gap={3}>
    <Text>{l('managedStatus_' + status)}</Text>
    {row?.database_id && <Text><bdi dir='ltr'>{row.database_id}</bdi></Text>}
    {failed && <Banner status='error' title={l('managedActionError')} />}
    {decl && ['none','detached'].includes(status) && decl.type==='managed' && <>
      <TextInput label={l('managedParent')} value={parent} onChange={setParent} />
      <Button label={l('provision')} isDisabled={!parent.trim() || busy} onClick={()=>void act('provision',{parentId:parent.trim(),confirm:true})} />
    </>}
    {(decl?.type==='attached' && ['none','detached'].includes(status) ||
      ['pending','uncertain'].includes(status) && !row?.database_id) && <>
      <Text>{l('managedAttachNotice')}</Text>
      <TextInput label={l('managedDatabaseId')} value={database} onChange={setDatabase} />
      <TextInput label={l('managedViewId')} value={view} onChange={setView} />
      <Button label={l('attach')} isDisabled={!database.trim() || busy} onClick={()=>
        void act('attach',{databaseId:database.trim(),...(view.trim() ? {viewId:view.trim()} : {}),confirm:true})} />
    </>}
    {ready && decl && <>
      {convertible.map(property=><CheckboxInput key={property}
        label={l(backupTypeData && supportsData(property) ? 'managedConvertField' : 'managedConvertEmpty')+' · '+property+' · '+l('managedType_'+current[property].type)}
        isDisabled={(backupTypeData && !supportsData(property) || !backupTypeData && requiresBackup(property)) && !typeChanges[property]}
        value={typeChanges[property]===true} onChange={checked=>{
          setTypeChanges(previous=>{
            const next={...previous};

            if (checked) next[property]=true;else delete next[property];
            return next;
          });
          setPlan(null);
        }} />)}
      {convertible.some(supportsData) && <CheckboxInput label={l('managedBackupTypeData')} value={backupTypeData}
        onChange={checked=>{
          setBackupTypeData(checked);
          setTypeChanges(previous=>Object.fromEntries(Object.entries(previous)
            .filter(([name])=>checked ? supportsData(name) : !requiresBackup(name))));
          setPlan(null);
        }} />}
      {(backupTypeData || convertible.some(requiresBackup)) && <Text type='supporting' color='secondary'>{l('managedBackupTypeNotice')}</Text>}
      {removed.map(from=><VStack key={from} gap={1}>
        <Text><bdi dir='auto'>{from}</bdi></Text>
        <Selector label={l('managedRenameTo')} value={renames[from] ?? ''}
          options={[{value:'',label:l('managedNoRename')},...Object.keys(current).filter(to=>
            !Object.hasOwn(old,to) && current[to].type===old[from].type &&
            !Object.entries(renames).some(([key,val])=>key!==from && val===to)).map(value=>({value,label:value}))]}
          onChange={to=>{setRenames(previous=>{
            const next={...previous};

            if (to) next[from]=to; else delete next[from];
            return next;
          });
            if (to) setRemoveFields(previous=>{
              const next={...previous};

              delete next[from];
              return next;
            });
            setPlan(null);
          }} />
        {from!==row?.declaration?.primaryKeyProperty && !renames[from] &&
          ['text','number','date','select','multi_select','checkbox','url'].includes(old[from].type) &&
          <CheckboxInput label={l(backupFieldData ? 'managedRemoveField' : 'managedRemoveEmpty')+' · '+from} value={removeFields[from]===true}
            onChange={checked=>{setRemoveFields(previous=>{
              const next={...previous};

              if (checked) next[from]=true; else delete next[from];
              return next;
            });setPlan(null);}} />}
      </VStack>)}
      {!!removed.length && <CheckboxInput label={l('managedBackupFieldData')} value={backupFieldData}
        onChange={checked=>{setBackupFieldData(checked);setPlan(null);}} />}
      {!!removed.length && backupFieldData && <Text type='supporting' color='secondary'>{l('managedBackupFieldDataNotice')}</Text>}
      {Object.entries(adopt).map(([name])=><HStack key={name} gap={2}>
        <Text><bdi dir='auto'>{name}</bdi></Text>
        <Button variant='secondary' label={l('removeSetting')} onClick={()=>{
          setAdopt(previous=>{
            const next={...previous};

            delete next[name];
            return next;
          });setPlan(null);
        }} />
      </HStack>)}
      <Button variant='secondary' label={l('managedReview')} isLoading={busy}
        onClick={()=>{setRestorePlan(null);void act('plan',{renames,adopt,typeChanges,removeFields,...(includeFieldData ? {backupFieldData:true} : {}),...(includeTypeData ? {backupTypeData:true} : {})});}} />
      {plan && <Card><VStack gap={2}>
        <Heading level={3}>{l('managedPlan')}</Heading>
        {!plan.additions.length && !plan.renames.length && !plan.typeChanges?.length && !plan.removals?.length && !plan.optionUpdates.length && !plan.conflicts.length &&
          <Text>{l('managedNoChanges')}</Text>}
        {plan.additions.map(item=><Text key={'add'+item.property}>{l('managedAddField')} · <bdi dir='auto'>{item.property}</bdi></Text>)}
        {plan.renames.map(item=><Text key={'rename'+item.from}>{l('managedRenameTo')} · <bdi dir='auto'>{item.from + ' → ' + item.to}</bdi></Text>)}
        {plan.typeChanges?.map(item=><Text key={'type'+item.property}>{l(item.dataRows===undefined ? 'managedConvertEmpty' : 'managedConvertField')} · <bdi dir='auto'>{item.property}</bdi> · {l('managedType_'+item.to)}
          {item.dataRows!==undefined && <> · {l('managedBackupRows')} {new Intl.NumberFormat(document.documentElement.lang).format(item.dataRows)}</>}</Text>)}
        {plan.removals?.map(item=><Text key={'remove'+item.property}>{l(item.dataRows===undefined ? 'managedRemoveEmpty' : 'managedRemoveField')} · <bdi dir='auto'>{item.property}</bdi>
          {item.dataRows!==undefined && <> · {l('managedBackupRows')} {new Intl.NumberFormat(document.documentElement.lang).format(item.dataRows)}</>}</Text>)}
        {plan.optionUpdates.map(item=><Text key={'options'+item.property}>{l('managedOption')} · <bdi dir='auto'>{item.property}</bdi></Text>)}
        {plan.conflicts.map((item,index)=><VStack key={index} gap={1}>
          <Text>{l('managedConflict_' + item.reason)} {item.property && <bdi dir='auto'>{item.property}</bdi>}</Text>
          {item.reason==='unmanaged_field' && plan.fields.some(field=>field.name===item.property) &&
            <Button variant='secondary' label={l('managedAdopt')} onClick={()=>{
              const field=plan.fields.find(field=>field.name===item.property);

              if (field) setAdopt(old=>({...old,[field.name]:field.id}));
              setPlan(null);
            }} />}
        </VStack>)}
        <Button label={l('managedApply')} isDisabled={!usablePlan || busy} onClick={()=>setConfirm('migrate')} />
      </VStack></Card>}
      {!!row?.backups?.length && <Card><VStack gap={2}>
        <Heading level={3}>{l('managedBackups')}</Heading>
        {row.backups.some(backup=>!['converted','conversion_pending'].includes(backup.status)) && <Text>{l('managedRestoreNotice')}</Text>}
        {row.backups.some(backup=>['converted','conversion_pending'].includes(backup.status)) && <Text>{l('managedRestoreTypeNotice')}</Text>}
        {row.backups.filter(backup=>['converted','conversion_pending'].includes(backup.status) || !Object.hasOwn(current,backup.property)).map(backup=><HStack key={backup.id} gap={2}>
          <Text><bdi dir='auto'>{backup.property}</bdi></Text>
          {backup.status==='conversion_pending' && <Text type='supporting'>{l('managedConversionPending')}</Text>}
          <Button variant='secondary' label={l(['converted','conversion_pending'].includes(backup.status) ? 'managedReviewTypeRestore' : 'managedReviewRestore')} isDisabled={busy} onClick={()=>{
            setRestorePlan(null);void act('restore-plan',{backupId:backup.id});
          }} />
        </HStack>)}
        {restorePlan && <>
          <Text>{l('managedReviewRestore')} · <bdi dir='auto'>{restorePlan.property}</bdi></Text>
          {restorePlan.dataRows!==undefined && <Text>{l('managedBackupRows')} {new Intl.NumberFormat(document.documentElement.lang).format(restorePlan.dataRows)}</Text>}
          <Button label={l(restorePlan.kind==='type_change' ? 'managedRestoreType' : 'managedRestore')} isDisabled={busy} onClick={()=>setConfirm('restore')} />
        </>}
      </VStack></Card>}
    </>}
    {['migrating','uncertain'].includes(status) && row?.database_id &&
      <Button variant='secondary' label={l('managedRecover')} isDisabled={busy} onClick={()=>setConfirm('recover')} />}
    {ready && <Button variant='secondary' label={l('managedDetach')} isDisabled={busy} onClick={()=>setConfirm('detach')} />}
    <AlertDialog isOpen={!!confirm} onOpenChange={open=>{if (!open && !busy) setConfirm(null);}}
      title={l('managedConfirm')} description={l(confirm==='detach' ? 'managedDetachNotice' :
        confirm==='recover' ? 'managedRecoverNotice' : confirm==='restore' ? restorePlan?.kind==='type_change' ? 'managedRestoreTypeNotice' : 'managedRestoreNotice' :
        Object.keys(removeFields).length ? includeFieldData ? 'managedRemoveDataNotice' : 'managedRemoveNotice' : 'managedApplyNotice')}
      actionLabel={l('confirm')} cancelLabel={l('cancel')} actionVariant={confirm==='detach' || confirm==='migrate' && Object.keys(removeFields).length ? 'destructive' : 'primary'}
      isActionLoading={busy} onAction={confirmAction} />
  </VStack>;
}

export function ManagedOperations({workerId,declarations,request,l,onBound}:{
  workerId:string;declarations:ProjectCapability['managedDatabases'];request:Request;l:Labels;
  onBound:(binding:string,id:string|null)=>void;
}) {
  const [rows,setRows]=useState<Row[]|null>(null), [failed,setFailed]=useState(false);
  const refresh=async()=>{
    try {setRows(await request('managedStatus',{id:workerId}) as Row[]);setFailed(false);}
    catch {setFailed(true);}
  };

  useEffect(()=>{
    let active=true;

    void request('managedStatus',{id:workerId}).then(result=>{if (active) {setRows(result as Row[]);setFailed(false);}})
      .catch(()=>{if (active) setFailed(true);});
    return ()=>{active=false;};
  },[workerId,request]);
  const bindings=[...new Set([...Object.keys(declarations ?? {}),...(rows ?? []).filter(row=>row.controlled).map(row=>row.binding)])];

  if (!bindings.length && !failed) return null;
  return <Card><VStack gap={3}>
    <Heading level={2}>{l('managedSettings')}</Heading>
    <Text>{l('managedOperationNotice')}</Text>
    {failed && <><Banner status='error' title={l('managedActionError')} />
      <Button variant='secondary' label={l('retry')} onClick={()=>void refresh()} /></>}
    {!rows && !failed && <Text>{l('loading')}</Text>}
    <CollapsibleGroup type='multiple' hasDividers>
      {rows && bindings.map(binding=><Collapsible key={binding} value={binding} trigger={binding}>
        <BindingOperations binding={binding} decl={declarations?.[binding]} row={rows?.find(row=>row.binding===binding)}
          workerId={workerId} request={request} l={l} onRefresh={refresh} onBound={onBound} />
      </Collapsible>)}
    </CollapsibleGroup>
  </VStack></Card>;
}
