import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useState } from 'react';

import { request } from './studio';

type Delivery = { id:string; status:string; attempts:number; created_at:string; run_id?:string|null };
type Verification = { enabled:boolean; failures:number; blocked:boolean };
const validId=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

export function WebhookDeliveries({ jobId,l,language }: {
  jobId:string; l:(key:string)=>string; language:'fa'|'en';
}) {
  const [rows,setRows]=useState<Delivery[]>();
  const [verification,setVerification]=useState<Verification>();
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState(false);
  const load=async()=>{
    const result=await request('webhookDeliveries',{jobId}) as Delivery[];
    if (!Array.isArray(result)) throw new Error();
    setRows(result);
    try {
      const status=await request('webhookVerificationGet',{jobId}) as Verification;
      if (typeof status?.enabled!=='boolean' || typeof status.failures!=='number') throw new Error();
      setVerification(status);
    } catch (error) {
      setVerification(undefined);
      if (!(error instanceof Error) || error.message!=='worker_conflict') throw error;
    }
  };
  const action=async(retryId?:string,enabled?:boolean)=>{
    setBusy(true); setError(false);
    try {
      if (retryId) await request('webhookRetry',{jobId,deliveryId:retryId,confirm:true});
      if (enabled!==undefined) await request('webhookVerificationSet',{jobId,enabled,confirm:true});
      await load();
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  const dates=new Intl.DateTimeFormat(language==='fa' ? 'fa-IR-u-ca-persian' : 'en-US',{dateStyle:'medium',timeStyle:'short'});
  const numbers=new Intl.NumberFormat(language);
  return <VStack gap={3}>
    <Button variant='secondary' label={l('webhookDeliveries')} isDisabled={!validId(jobId) || busy}
      onClick={()=>void action()} />
    {error && <Banner status='error' title={l('webhookDeliveryError')} />}
    {rows && <>
      <Heading level={3}>{l('webhookDeliveries')}</Heading>
      {verification && <Card><VStack gap={2}>
        <Heading level={3}>{l('webhookVerification')}</Heading>
        <Text>{l(verification.blocked ? 'webhookVerificationBlocked' :
          verification.enabled ? 'webhookVerificationEnabled' : 'webhookVerificationDisabled')}</Text>
        <Text>{l('webhookVerificationFailures')} {numbers.format(verification.failures)}</Text>
        <Button variant='secondary' label={l(verification.blocked ? 'webhookVerificationReset' : 'webhookVerificationToggle')}
          isDisabled={busy} onClick={()=>{
          if (window.confirm(l(verification.blocked ? 'webhookVerificationResetNotice' : 'webhookVerificationToggleNotice')))
            void action(undefined,verification.blocked || !verification.enabled);
        }} />
      </VStack></Card>}
      {!rows.length && <Text>{l('webhookNoDeliveries')}</Text>}
      {rows.map(row=>{
        const date=new Date(row.created_at);
        const status=['pending','running','completed','failed','uncertain'].includes(row.status) ? row.status : 'unknown';
        return <Card key={row.id}><VStack gap={2}>
          <Text>{l('webhookStatus_' + status)}</Text>
          <Text><bdi dir='ltr'>{row.id}</bdi></Text>
          <Text>{l('webhookAttempts')} {numbers.format(row.attempts)}</Text>
          {!Number.isNaN(date.getTime()) && <Text>{dates.format(date)}</Text>}
          {['failed','uncertain'].includes(row.status) && <Button variant='secondary' label={l('webhookRetry')}
            isDisabled={busy} onClick={()=>{if (window.confirm(l('webhookRetryNotice'))) void action(row.id);}} />}
        </VStack></Card>;
      })}
    </>}
  </VStack>;
}
