import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { MultiSelector } from '@astryxdesign/core/MultiSelector';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useEffect, useState } from 'react';

import { request } from './studio';

type Access = {revision:string;names:string[];members:{id:string;name:string}[];grants:string[]};

export function SecretAccess({id,version,l,onDirty}:{
  id:string;version:number;l:(key:string)=>string;onDirty:(dirty:boolean)=>void;
}) {
  const [saved,setSaved]=useState<Access>();
  const [users,setUsers]=useState<string[]>([]);
  const [reload,setReload]=useState(0);
  const [error,setError]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const signature=(values:string[])=>JSON.stringify([...values].sort());
  const dirty=Boolean(saved && signature(saved.grants)!==signature(users));

  useEffect(()=>{onDirty(dirty);return ()=>onDirty(false);},[dirty,onDirty]);
  useEffect(()=>{
    let active=true;
    setSaved(undefined);setError(false);setUsers([]);
    void request('secretAccessGet',{id,version}).then(value=>{
      if (!active) return;
      const data=value as Access;
      if (typeof data.revision!=='string' || !Array.isArray(data.names) ||
          !Array.isArray(data.members) || !Array.isArray(data.grants)) throw new Error();
      setSaved(data);setUsers(data.grants);
    }).catch(()=>{if (active) setError(true);});
    return ()=>{active=false;};
  },[id,version,reload]);
  async function save() {
    if (!saved) return;
    setBusy(true);setError(false);
    try {
      const result=await request('secretAccessSet',{id,version,revision:saved.revision,users,confirm:true}) as {revision:string};
      setSaved({...saved,revision:result.revision,grants:users});
    } catch {setError(true);}
    finally {setBusy(false);setConfirm(false);}
  }
  if (saved && !saved.names.length) return null;
  return <Card><VStack gap={3}>
    <Heading level={2}>{l('secretAccessTitle')}</Heading>
    <Text>{l('secretAccessNotice')}</Text>
    {!saved && !error && <Text>{l('memberLoading')}</Text>}
    {error && <Banner title={l('secretAccessError')} status='error' />}
    {saved && <>
      <Text>{saved.names.join(' · ')}</Text>
      {!saved.members.length && <Text>{l('secretAccessNoMembers')}</Text>}
      {!!saved.members.length && <MultiSelector label={l('secretAccessTitle')} value={users}
        options={saved.members.map(member=>({value:member.id,label:member.name || member.id}))}
        onChange={setUsers} hasSearch searchPlaceholder={l('memberSearch')} hasClear
        emptyText={l('secretAccessNoMembers')} emptySearchText={l('memberEmpty')} />}
      <Button label={l('memberSave')} isDisabled={!dirty || busy} onClick={()=>setConfirm(true)} />
    </>}
    <Button variant='secondary' label={l('memberReload')} isDisabled={busy}
      onClick={()=>{if (!dirty || window.confirm(l('memberDiscard'))) setReload(n=>n+1);}} />
    <AlertDialog isOpen={confirm} onOpenChange={open=>{if (!busy) setConfirm(open);}}
      title={l('memberConfirm')} description={l('secretAccessNotice')} cancelLabel={l('memberCancel')}
      actionLabel={l('memberSave')} isActionLoading={busy} onAction={()=>void save()} />
  </VStack></Card>;
}
