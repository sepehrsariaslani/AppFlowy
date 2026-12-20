import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

const labels = [
  'studio','studioNotice','newWorker','kind','database','sync','tool','webhook','oauth','pacer','customBlock','customView',
  'customPage','component','package','publish','share','reload','version','rollback','run','bindings','input','interval','schedule',
  'jobConsent','webhookJob','connections','secretName','secretValue','saveSecret','provider','connect','continue',
  'disconnect','runs','jobs','jobId','pause','resume','saved','unavailable','managed','provision','attach','syncStatus','syncRecover','maintenance','secrets','deleteSecret',
] as const;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const id = (value: unknown) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new Error();
  return value;
};
const name = (value: unknown) => {
  if (typeof value !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value)) throw new Error();
  return value;
};

async function studioRequest(workspace: string, operation: string, value: unknown) {
  const v = record(value) ? value : {};
  const call = (path: string, method='GET', body?: unknown) => agentApi(workspace, 'workers/' + path, method, body);
  switch (operation) {
    case 'list': return call('definitions');
    case 'get': return call('definitions/' + id(v.id));
    case 'deploy': return v.id ? call('definitions/' + id(v.id),'PUT',{ ...(record(v.package) ? v.package : {}), expectedVersion:v.expectedVersion })
      : call('definitions','POST',v.package);
    case 'share': return call('definitions/' + id(v.id) + '/share','POST',{ shared:v.shared });
    case 'rollback': return call('definitions/' + id(v.id) + '/rollback','POST',{ version:v.version,expectedVersion:v.expectedVersion });
    case 'run': return call('run/' + id(v.id),'POST',{ version:v.version,bindings:v.bindings,input:v.input });
    case 'runs': return call('runs');
    case 'jobs': return call('jobs');
    case 'jobCreate': return call('jobs','POST',v);
    case 'jobToggle': return call('jobs/' + id(v.id),'POST',{ enabled:v.enabled,consent:v.consent });
    case 'secretSet': return call('secrets/' + name(v.name),'PUT',{ value:v.value });
    case 'managedStatus': return call('managed/' + id(v.id) + '/status');
    case 'provision': return call('managed/' + id(v.id) + '/provision','POST',v.data);
    case 'attach': return call('managed/' + id(v.id) + '/attach','POST',v.data);
    case 'syncStatus': return call('sync/' + id(v.id) + '/status');
    case 'syncRecover': return call('sync/' + id(v.id) + '/recover','POST',v.data);
    case 'secretList': return call('secrets');
    case 'secretDelete': return call('secrets/' + name(v.name),'DELETE',{});
    case 'oauthList': return call('oauth/connections');
    case 'oauthConnect': return call('oauth/connect/' + name(v.provider),'POST',{});
    case 'oauthDisconnect': return call('oauth/disconnect/' + name(v.provider),'POST',{});
    default: throw new Error();
  }
}

export function WorkerStudioDialog({ workspaceId }: { workspaceId: string }) {
  const { t, i18n } = useTranslation();
  const [open,setOpen] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const init = () => frame.current?.contentWindow?.postMessage({
      type:'worker-studio-init', language:i18n.language.startsWith('fa') ? 'fa' : 'en',
      mode:document.documentElement.getAttribute('data-dark-mode') === 'true' ? 'dark' : 'light',
      labels:Object.fromEntries(labels.map(key => [key,t('workerPlatform.' + key)])),
    },location.origin);
    const receive = (event: MessageEvent<unknown>) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin || !record(event.data)) return;
      const data = event.data;
      if (data.type === 'worker-studio-ready') { init(); return; }
      if (data.type !== 'worker-studio-request' || typeof data.id !== 'string' || typeof data.operation !== 'string') return;
      const target = frame.current?.contentWindow;
      void studioRequest(workspaceId,data.operation,data.value).then(
        result => { if (active) target?.postMessage({ type:'worker-studio-response',id:data.id,result },location.origin); },
        () => { if (active) target?.postMessage({ type:'worker-studio-response',id:data.id,error:true },location.origin); }
      );
    };
    addEventListener('message',receive);
    return () => { active = false; removeEventListener('message',receive); };
  }, [open,workspaceId,i18n.language,t]);

  return <>
    <Button type='button' variant='outline' size='sm' onClick={() => setOpen(true)}>{t('workerPlatform.studio')}</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className='max-w-[min(96vw,72rem)] overflow-hidden p-3'>
        <DialogTitle>{t('workerPlatform.studio')}</DialogTitle>
        {open && <iframe ref={frame} title={t('workerPlatform.studio')} src='/worker-studio/index.html'
          className='h-[75dvh] w-full border-0' />}
      </DialogContent>
    </Dialog>
  </>;
}
