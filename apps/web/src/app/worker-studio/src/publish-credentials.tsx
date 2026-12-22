import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useState } from 'react';
import { isPublicationPage, usePublicationPages } from './publication-pages';

type Credential={id:string;name:string;created_at:string;expires_at:string;revoked_at:string|null};
type Event={credential_id:string|null;actor_id:string;channel:'session'|'ci';version:number;digest:string;created_at:string;
  action?:'publish'|'restore'|null;restored_from_version?:number|null};
type Request=(operation:string,value?:unknown)=>Promise<unknown>;
type Page={credentials:Credential[];events:Event[];nextCursor:string|null};
const valid=(value:unknown):value is Page=>isPublicationPage(value) && Array.isArray(value.credentials);
const eventKey=(event:Event)=>String(event.version);

export function PublishCredentials({id,version,language,request,onRestore,l}:{
  id:string;version:number;language:'fa'|'en';request:Request;onRestore:(version:number)=>Promise<boolean>;l:(key:string)=>string;
}) {
  const {data,failed,moreError,loadingMore,refreshing,refresh,loadMore}=usePublicationPages<Page>(
    id,'projectPublishCredentials',request,valid,eventKey);
  const [name,setName]=useState(''), [days,setDays]=useState('7');
  const [token,setToken]=useState<{id:string;value:string}>();
  const [confirm,setConfirm]=useState<'create'|string>();
  const [busy,setBusy]=useState(false), [error,setError]=useState(false), [copyError,setCopyError]=useState(false);
  const [restoreVersion,setRestoreVersion]=useState<number>();
  const [restoreError,setRestoreError]=useState(false), [restored,setRestored]=useState(false);

  const date=(value:string)=>{
    const time=new Date(value);

    return Number.isFinite(time.getTime())
      ? new Intl.DateTimeFormat(language==='fa' ? 'fa-IR' : 'en-US',{dateStyle:'medium',timeStyle:'short'}).format(time) : '';
  };

  async function apply(action:string) {
    setBusy(true);setError(false);setCopyError(false);setConfirm(undefined);
    try {
      if (action==='create') {
        const result=await request('projectCreatePublishCredential',{id,name:name.trim(),days:Number(days),confirm:true}) as
          {credential:Credential;token:string};

        if (!result.credential?.id || !result.token) throw new Error();

        setToken({id:result.credential.id,value:result.token});
        setName('');
      } else {
        await request('projectRevokePublishCredential',{id,credentialId:action,confirm:true});
        if (token?.id===action) setToken(undefined);
      }

      await refresh();
    } catch {setError(true);}
    finally {setBusy(false);}
  }

  async function restore(target:number) {
    setRestoreVersion(undefined);setBusy(true);setRestoreError(false);setRestored(false);
    try {
      if (!await onRestore(target)) {setRestoreError(true);return;}
      setRestored(true);
      await refresh().catch(()=>{});
    } catch {setRestoreError(true);}
    finally {setBusy(false);}
  }

  return <Card><VStack gap={3}>
    <Heading level={2}>{l('publishCredentials')}</Heading>
    <Text>{l('publishCredentialsNotice')}</Text>
    <Text type='supporting' color='secondary'>{l('publishProjectId')} · <bdi dir='ltr'>{id}</bdi></Text>
    {(error || failed) && <Banner status='error' title={l('publishCredentialError')} />}
    {token && <VStack gap={2}>
      <Banner status='warning' title={l('publishTokenNotice')} />
      <TextInput label={l('publishToken')} value={token.value} isReadOnly />
      <HStack gap={2}>
        <Button label={l('publishTokenCopy')} onClick={()=>{
          if (!navigator.clipboard) {setCopyError(true);return;}

          void navigator.clipboard.writeText(token.value).then(()=>setCopyError(false)).catch(()=>setCopyError(true));
        }} />
        <Button variant='secondary' label={l('publishTokenDismiss')} onClick={()=>setToken(undefined)} />
      </HStack>
      {copyError && <Text>{l('publishTokenCopyError')}</Text>}
    </VStack>}
    <TextInput label={l('publishCredentialName')} value={name} onChange={setName} />
    <Selector label={l('publishCredentialExpiry')} value={days} options={['1','7','30'].map(value=>({
      value,label:l('publishDays'+value),
    }))} onChange={value=>setDays(value ?? '7')} />
    <Button label={l('publishCredentialCreate')} isDisabled={busy || loadingMore || refreshing || !name.trim() || name.trim().length>80 || !!token}
      onClick={()=>setConfirm('create')} />
    {data ? <>
      {data.credentials.length===0 && <Text>{l('publishCredentialsEmpty')}</Text>}
      {data.credentials.map(item=><Card key={item.id}><VStack gap={2}>
        <Text><bdi dir='auto'>{item.name}</bdi></Text>
        <Text type='supporting' color='secondary'>{l(item.revoked_at ? 'publishCredentialRevoked'
          : new Date(item.expires_at).getTime()<=Date.now() ? 'publishCredentialExpired' : 'publishCredentialExpires')} · {date(item.expires_at)}</Text>
        {!item.revoked_at && <Button variant='secondary' label={l('publishCredentialRevoke')} isDisabled={busy || loadingMore || refreshing}
          onClick={()=>setConfirm(item.id)} />}
      </VStack></Card>)}

      <Heading level={3}>{l('publishAudit')}</Heading>
      {restoreError && <Banner status='error' title={l('publishAuditRestoreError')} />}
      {restored && <Banner status='success' title={l('publishAuditRestored')} />}
      {data.events.length ? data.events.map(event=><VStack key={event.version} gap={1}>
        <Text>{l('version')} · {new Intl.NumberFormat(language).format(event.version)} · {date(event.created_at)} ·
          {' '}{l(event.channel==='ci' ? 'publishChannelCi' : 'publishChannelSession')}
          {event.credential_id && <> · <bdi dir='auto'>
            {data.credentials.find(item=>item.id===event.credential_id)?.name ?? event.credential_id}
          </bdi></>}
        </Text>
        <Text type='supporting' color='secondary'>{event.action==='restore' && typeof event.restored_from_version==='number'
          ? l('publishAuditActionRestore')+' · '+new Intl.NumberFormat(language).format(event.restored_from_version)
          : l(event.action==='publish' ? 'publishAuditActionPublish' : 'publishAuditActionUnknown')}</Text>
        <Text type='supporting' color='secondary'>{l('publishActor')} · <bdi dir='ltr'>{event.actor_id}</bdi></Text>
        <Text type='supporting' color='secondary'><bdi dir='ltr'>{event.digest}</bdi></Text>
        {event.version<version && <Button variant='secondary'
          label={l('publishAuditRestore')+' · '+new Intl.NumberFormat(language).format(event.version)}
          isDisabled={busy || loadingMore || refreshing} onClick={()=>setRestoreVersion(event.version)} />}
      </VStack>) : <Text>{l('publishAuditEmpty')}</Text>}
      {data.nextCursor && <Button variant='secondary' label={l('publicationLoadMore')} isDisabled={busy || loadingMore || refreshing}
        onClick={()=>{void loadMore();}} />}
      {moreError && <Banner status='error' title={l('publicationMoreError')} />}
    </> : !error && !failed && <Text>{l('loading')}</Text>}
    <Button variant='secondary' label={l('reload')} isDisabled={busy || loadingMore || refreshing}
      onClick={()=>{setError(false);void refresh().catch(()=>{});}} />
    <AlertDialog isOpen={!!confirm} onOpenChange={open=>{if (!open) setConfirm(undefined);}}
      title={l(confirm==='create' ? 'publishCredentialCreate' : 'publishCredentialRevoke')}
      description={l(confirm==='create' ? 'publishCredentialCreateNotice' : 'publishCredentialRevokeNotice')}
      cancelLabel={l('cancel')} actionLabel={l('confirm')} onAction={()=>{if (confirm) void apply(confirm);}} />
    <AlertDialog isOpen={restoreVersion!==undefined} onOpenChange={open=>{if (!open) setRestoreVersion(undefined);}}
      title={l('publishAuditRestore')} description={l('publishAuditRestoreNotice')}
      cancelLabel={l('cancel')} actionLabel={l('confirm')} actionVariant='primary'
      onAction={()=>{if (restoreVersion!==undefined) void restore(restoreVersion);}} />
  </VStack></Card>;
}
