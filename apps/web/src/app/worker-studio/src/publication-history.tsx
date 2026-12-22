import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { List, ListItem } from '@astryxdesign/core/List';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useEffect, useState } from 'react';

type Publication = {
  id:string; actor_id:string; action:'publish'|'restore'; version:number;
  previous_version:number|null; digest:string; created_at:string;
};
type Request = (operation:string,value?:unknown)=>Promise<unknown>;

export function WorkerPublicationHistory({id,version,language,request,l}: {
  id:string; version:number; language:'fa'|'en'; request:Request; l:(key:string)=>string;
}) {
  const [events,setEvents]=useState<Publication[]>();
  const [failed,setFailed]=useState(false);
  const [revision,setRevision]=useState(0);

  useEffect(()=>{
    let active=true;

    setEvents(undefined);
    setFailed(false);
    void request('workerPublicationHistory',{id}).then(value=>{
      if (!active) return;
      if (!Array.isArray(value)) throw new Error();
      setEvents(value as Publication[]);
    }).catch(()=>{if (active) setFailed(true);});
    return ()=>{active=false;};
  },[id,version,revision,request]);

  const number=(value:number)=>new Intl.NumberFormat(language).format(value);
  const date=(value:string)=>{
    const time=new Date(value);

    return Number.isFinite(time.getTime())
      ? new Intl.DateTimeFormat(language==='fa' ? 'fa-IR' : 'en-US',{dateStyle:'medium',timeStyle:'short'}).format(time) : '';
  };

  return <Card><VStack gap={3}>
    <Heading level={2}>{l('workerPublicationHistory')}</Heading>
    <Text type='supporting' color='secondary'>{l('workerPublicationNotice')}</Text>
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
        </VStack>} />)}
      </List>}
    <Button variant='secondary' label={l('reload')} onClick={()=>setRevision(value=>value+1)} />
  </VStack></Card>;
}
