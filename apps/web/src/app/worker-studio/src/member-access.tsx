import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Selector } from '@astryxdesign/core/Selector';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';

import { request } from './studio';

type Member = { id:string; name:string; owner:boolean };
type Grant = { user_id:string; level:'connect'|'manage'; source_access:boolean };
type Access = { revision:number; members:Member[]; grants:Grant[] };

export function MemberAccess({ type, id, l, onDirty }: {
  type:'worker'|'project'; id:string; l:(key:string)=>string; onDirty:(dirty:boolean)=>void;
}) {
  const [saved,setSaved]=useState<Access>();
  const [grants,setGrants]=useState<Grant[]>([]);
  const [query,setQuery]=useState('');
  const [revision,setRevision]=useState(0);
  const [error,setError]=useState('');
  const [confirm,setConfirm]=useState(false);
  const [pending,setPending]=useState(false);
  const signature=(items:Grant[])=>JSON.stringify([...items].sort((a,b)=>a.user_id.localeCompare(b.user_id)));
  const dirty=Boolean(saved && signature(saved.grants)!==signature(grants));

  useEffect(()=>{ onDirty(dirty); return ()=>onDirty(false); },[dirty,onDirty]);
  useEffect(()=>{
    let active=true;
    setSaved(undefined); setGrants([]); setError(''); setQuery('');
    void request('memberAccessGet',{type,id}).then(value=>{
      if (!active) return;
      const data=value as Access;
      if (!Array.isArray(data.members) || !Array.isArray(data.grants) || !Number.isSafeInteger(data.revision)) throw new Error();
      setSaved(data); setGrants(data.grants);
    }).catch(()=>{ if (active) setError('memberLoadError'); });
    return ()=>{active=false;};
  },[type,id,revision]);
  const update=(user:string,patch:Partial<Grant>)=>{
    setGrants(current=>current.map(g=>g.user_id===user ? {...g,...patch} : g)); setError('');
  };
  const available=saved?.members.filter(m=>!grants.some(g=>g.user_id===m.id) &&
    (m.name || m.id).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) ?? [];
  const save=async()=>{
    if (!saved || pending) return;
    setPending(true); setError('');
    try {
      const result=await request('memberAccessSet',{type,id,revision:saved.revision,grants,confirm:true}) as {revision:number};
      setSaved({...saved,revision:result.revision,grants}); setConfirm(false);
    } catch (e) {
      setError(e instanceof Error && e.message==='worker_conflict' ? 'memberConflict' : 'memberSaveError');
      setConfirm(false);
    } finally { setPending(false); }
  };
  return <Card><VStack gap={3}>
    <Heading level={2}>{l('memberAccess')}</Heading>
    <Text>{l('memberAccessNotice')}</Text>
    {!saved && !error && <Text>{l('memberLoading')}</Text>}
    {error && <Banner title={l(error)} status='error' />}
    {saved && <>
      <TextInput label={l('memberSearch')} value={query} onChange={setQuery} />
      <Selector label={l('memberAdd')} placeholder={l('memberAdd')} emptyText={l('memberEmpty')}
        emptySearchText={l('memberEmpty')} value='' options={available.map(m=>({value:m.id,label:m.name || m.id}))}
        onChange={user=>{ if (user) { setGrants(current=>[...current,{user_id:user,level:'connect',source_access:false}]); setQuery(''); } }} />
      {grants.length===0 && <Text>{l('memberEmptyGrants')}</Text>}
      {grants.map(g=><Card key={g.user_id}><VStack gap={2}>
        <Text>{saved.members.find(m=>m.id===g.user_id)?.name || g.user_id}</Text>
        <Selector label={l('memberLevel')} value={g.level} options={[
          {value:'connect',label:l('memberConnect')},{value:'manage',label:l('memberManage')}
        ]} onChange={level=>{ if (level==='connect' || level==='manage') update(g.user_id,{level}); }} />
        <CheckboxInput label={l('memberSource')} value={g.source_access}
          onChange={source_access=>update(g.user_id,{source_access})} />
        <Button variant='secondary' label={l('memberRemove')}
          onClick={()=>setGrants(current=>current.filter(item=>item.user_id!==g.user_id))} />
      </VStack></Card>)}
      <Button label={l('memberSave')} isDisabled={!dirty || pending} onClick={()=>setConfirm(true)} />
    </>}
    <Button variant='secondary' label={l('memberReload')} isDisabled={pending}
      onClick={()=>{ if (!dirty || window.confirm(l('memberDiscard'))) setRevision(n=>n+1); }} />
    <AlertDialog isOpen={confirm} onOpenChange={open=>{ if (!pending) setConfirm(open); }}
      title={l('memberConfirm')} description={l('memberConfirmNotice')} cancelLabel={l('memberCancel')}
      actionLabel={l('memberSave')} isActionLoading={pending} onAction={()=>void save()} />
  </VStack></Card>;
}
