import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';

type Credential={id:string;name:string;created_at:string;expires_at:string;revoked_at:string|null};
type Event={credential_id:string|null;actor_id:string;channel:'session'|'ci';version:number;digest:string;created_at:string};
type Request=(operation:string,value?:unknown)=>Promise<unknown>;

export function PublishCredentials({id,language,request,l}:{
  id:string;language:'fa'|'en';request:Request;l:(key:string)=>string;
}) {
  const [data,setData]=useState<{credentials:Credential[];events:Event[]}>();
  const [name,setName]=useState(''), [days,setDays]=useState('7');
  const [token,setToken]=useState<{id:string;value:string}>();
  const [confirm,setConfirm]=useState<'create'|string>();
  const [busy,setBusy]=useState(false), [error,setError]=useState(false), [copyError,setCopyError]=useState(false);

  async function load() {
    const result=await request('projectPublishCredentials',{id}) as typeof data;

    if (!result || !Array.isArray(result.credentials) || !Array.isArray(result.events)) throw new Error();
    setData(result);
  }

  useEffect(()=>{
    let active=true;

    request('projectPublishCredentials',{id}).then(value=>{
      if (!active) return;
      const result=value as typeof data;

      if (!result || !Array.isArray(result.credentials) || !Array.isArray(result.events)) throw new Error();
      setData(result);
    }).catch(()=>{if (active) setError(true);});
    return ()=>{active=false;};
  },[id,request]);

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

      await load();
    } catch {setError(true);}
    finally {setBusy(false);}
  }

  return <Card><VStack gap={3}>
    <Heading level={2}>{l('publishCredentials')}</Heading>
    <Text>{l('publishCredentialsNotice')}</Text>
    <Text type='supporting' color='secondary'>{l('publishProjectId')} · <bdi dir='ltr'>{id}</bdi></Text>
    {error && <Banner status='error' title={l('publishCredentialError')} />}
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
    <Button label={l('publishCredentialCreate')} isDisabled={busy || !name.trim() || name.trim().length>80 || !!token}
      onClick={()=>setConfirm('create')} />
    {data ? <>
      {data.credentials.length===0 && <Text>{l('publishCredentialsEmpty')}</Text>}
      {data.credentials.map(item=><Card key={item.id}><VStack gap={2}>
        <Text><bdi dir='auto'>{item.name}</bdi></Text>
        <Text type='supporting' color='secondary'>{l(item.revoked_at ? 'publishCredentialRevoked'
          : new Date(item.expires_at).getTime()<=Date.now() ? 'publishCredentialExpired' : 'publishCredentialExpires')} · {date(item.expires_at)}</Text>
        {!item.revoked_at && <Button variant='secondary' label={l('publishCredentialRevoke')} isDisabled={busy}
          onClick={()=>setConfirm(item.id)} />}
      </VStack></Card>)}

      <Heading level={3}>{l('publishAudit')}</Heading>
      {data.events.length ? data.events.map(event=><VStack key={event.version} gap={1}>
        <Text>{l('version')} · {new Intl.NumberFormat(language).format(event.version)} · {date(event.created_at)} ·
          {' '}{l(event.channel==='ci' ? 'publishChannelCi' : 'publishChannelSession')}
          {event.credential_id && <> · <bdi dir='auto'>
            {data.credentials.find(item=>item.id===event.credential_id)?.name ?? event.credential_id}
          </bdi></>}
        </Text>
        <Text type='supporting' color='secondary'>{l('publishActor')} · <bdi dir='ltr'>{event.actor_id}</bdi></Text>
        <Text type='supporting' color='secondary'><bdi dir='ltr'>{event.digest}</bdi></Text>
      </VStack>) : <Text>{l('publishAuditEmpty')}</Text>}
    </> : !error && <Text>{l('loading')}</Text>}
    <Button variant='secondary' label={l('reload')} isDisabled={busy} onClick={()=>{setError(false);void load().catch(()=>setError(true));}} />
    <AlertDialog isOpen={!!confirm} onOpenChange={open=>{if (!open) setConfirm(undefined);}}
      title={l(confirm==='create' ? 'publishCredentialCreate' : 'publishCredentialRevoke')}
      description={l(confirm==='create' ? 'publishCredentialCreateNotice' : 'publishCredentialRevokeNotice')}
      cancelLabel={l('cancel')} actionLabel={l('confirm')} onAction={()=>{if (confirm) void apply(confirm);}} />
  </VStack></Card>;
}
