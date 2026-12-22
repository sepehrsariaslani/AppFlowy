import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { List, ListItem } from '@astryxdesign/core/List';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useState } from 'react';
import { isPublicationPage, usePublicationPages } from './publication-pages';

type Publication = {
  id:string; actor_id:string; action:'publish'|'restore'; version:number;
  previous_version:number|null; digest:string; created_at:string;
};
type Request = (operation:string,value?:unknown)=>Promise<unknown>;
type Page = {events:Publication[];nextCursor:string|null};
const valid=(value:unknown):value is Page=>isPublicationPage(value);
const eventKey=(event:Publication)=>event.id;

export function WorkerPublicationHistory({id,version,language,request,onRestore,l}: {
  id:string; version:number; language:'fa'|'en'; request:Request;
  onRestore:(version:number)=>Promise<boolean>; l:(key:string)=>string;
}) {
  const {data,failed,moreError,loadingMore,refreshing,refresh,loadMore}=usePublicationPages<Page>(
    id,'workerPublicationHistory',request,valid,eventKey,version);
  const events=data?.events;
  const [target,setTarget]=useState<number>();
  const [busy,setBusy]=useState(false), [restoreError,setRestoreError]=useState(false), [restored,setRestored]=useState(false);

  async function restore(value:number) {
    setTarget(undefined);setBusy(true);setRestoreError(false);setRestored(false);
    try {
      if (!await onRestore(value)) {setRestoreError(true);return;}
      setRestored(true);
      await refresh().catch(()=>{});
    } catch {setRestoreError(true);}
    finally {setBusy(false);}
  }

  const number=(value:number)=>new Intl.NumberFormat(language).format(value);
  const date=(value:string)=>{
    const time=new Date(value);

    return Number.isFinite(time.getTime())
      ? new Intl.DateTimeFormat(language==='fa' ? 'fa-IR' : 'en-US',{dateStyle:'medium',timeStyle:'short'}).format(time) : '';
  };

  return <Card><VStack gap={3}>
    <Heading level={2}>{l('workerPublicationHistory')}</Heading>
    <Text type='supporting' color='secondary'>{l('workerPublicationNotice')}</Text>
    {restoreError && <Banner status='error' title={l('workerRestoreError')} />}
    {restored && <Banner status='success' title={l('workerRestoreSuccess')} />}
    {failed ? <Banner status='error' title={l('workerPublicationError')} /> : !events
      ? <Text>{l('loading')}</Text> : !events.length ? <Text>{l('workerPublicationEmpty')}</Text>
      : <List hasDividers density='balanced'>
        {events.map(event=><ListItem key={event.id} label={
          <Text weight='semibold'>{l(event.action==='restore' ? 'workerPublicationRestore' : 'workerPublicationPublish')}
            {' · '}{l('version')} {number(event.version)}</Text>
        } description={<VStack gap={1}>
          <Text type='supporting' color='secondary'>{date(event.created_at)}</Text>
          {event.previous_version !== null && <Text type='supporting' color='secondary'>
            {l('workerPublicationPrevious')} {number(event.previous_version)}
          </Text>}
          <Text type='supporting' color='secondary'>{l('workerPublicationActor')} · <bdi dir='ltr'>{event.actor_id}</bdi></Text>
          <Text type='supporting' color='secondary'><bdi dir='ltr'>{event.digest}</bdi></Text>
          {event.version!==version && <Button variant='secondary'
            label={l('publishAuditRestore')+' · '+number(event.version)}
            isDisabled={busy || loadingMore || refreshing} onClick={()=>setTarget(event.version)} />}
        </VStack>} />)}
      </List>}
    {data?.nextCursor && <Button variant='secondary' label={l('publicationLoadMore')} isDisabled={loadingMore || refreshing}
      onClick={()=>{void loadMore();}} />}
    {moreError && <Banner status='error' title={l('publicationMoreError')} />}
    <Button variant='secondary' label={l('reload')} isDisabled={busy || loadingMore || refreshing}
      onClick={()=>{void refresh().catch(()=>{});}} />
    <AlertDialog isOpen={target!==undefined} onOpenChange={open=>{if (!open) setTarget(undefined);}}
      title={l('publishAuditRestore')} description={l('workerRestoreNotice')}
      cancelLabel={l('cancel')} actionLabel={l('confirm')} actionVariant='primary'
      onAction={()=>{if (target!==undefined) void restore(target);}} />
  </VStack></Card>;
}
