import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';

import { validWorkerCall, workerFrameDocument } from './worker-frame';

export type WorkerKind = 'customBlock' | 'customView' | 'customPage';

let fontData: Promise<string | undefined> | undefined;
type Grant = { approved: boolean; name: string; databases: Record<string,'read' | 'write'>; bindings: Record<string,string> };
function peydaFont() {
  return fontData ??= fetch('/fonts/peyda/Peyda-Regular.ttf').then(async response => {
    if (!response.ok) return undefined;
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192)
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    return 'data:font/ttf;base64,' + btoa(binary);
  }).catch(() => undefined);
}

export function WorkerFrame({ workspaceId, instanceId, kind, readOnly = false }: {
  workspaceId: string; instanceId: string; kind: WorkerKind; readOnly?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const iframe = useRef<HTMLIFrameElement>(null);
  const channel = useRef<MessagePort>();
  const generation = useRef(0);
  const [asset, setAsset] = useState<{ id: string; bundle: string; name: string }>();
  const [grant, setGrant] = useState<Grant>();
  const [reload,setReload] = useState(0);
  const [error, setError] = useState(false);
  const [height, setHeight] = useState(200);
  const source = useMemo(() => asset?.id === instanceId ? workerFrameDocument(asset.bundle) : '', [asset, instanceId]);

  const sendTheme = useCallback((port: MessagePort) => {
    if (!iframe.current) return;
    const tokens = getComputedStyle(iframe.current);
    const theme = { type:'theme', bg:tokens.getPropertyValue('--bg-body').trim(),
      text:tokens.getPropertyValue('--text-primary').trim(), border:tokens.getPropertyValue('--border-primary').trim(),
      dark:document.documentElement.dataset.darkMode === 'true' };
    port.postMessage(theme);
    void peydaFont().then(font => { if (font && channel.current === port) port.postMessage({ type:'theme', font }); });
  }, []);

  useEffect(() => {
    if (!source) return;
    const observer = new MutationObserver(() => { if (channel.current) sendTheme(channel.current); });
    observer.observe(document.documentElement, { attributes:true, attributeFilter:['class','style','data-dark-mode','data-theme'] });
    return () => observer.disconnect();
  }, [source,sendTheme]);

  useEffect(() => {
    const current = ++generation.current;

    setAsset(undefined); setGrant(undefined); setError(false); setHeight(200);
    void agentApi<Grant>(workspaceId, 'workers/instances/' + instanceId + '/grants').then(async result => {
      if (current !== generation.current) return;
      setGrant(result);
      if (!result.approved) return;
      const item = await agentApi<{ bundle: string; name: string }>(workspaceId, 'workers/instances/' + instanceId);
      if (current === generation.current) setAsset({ id:instanceId,...item });
    }).catch(() => { if (current === generation.current) setError(true); });
    return () => { generation.current++; channel.current?.close(); channel.current = undefined; };
  }, [workspaceId, instanceId,reload]);

  const approve = async () => {
    const current = generation.current;
    try {
      await agentApi(workspaceId,'workers/instances/' + instanceId + '/grants','POST',{confirm:true});
      if (current === generation.current) setReload(n => n + 1);
    } catch { if (current === generation.current) setError(true); }
  };
  const revoke = async () => {
    const current = generation.current;
    try {
      await agentApi(workspaceId,'workers/instances/' + instanceId + '/grants','DELETE',{});
      if (current === generation.current) setReload(n => n + 1);
    } catch { if (current === generation.current) setError(true); }
  };

  const connect = () => {
    if (!iframe.current?.contentWindow) return;
    channel.current?.close();
    const pair = new MessageChannel();
    const port = pair.port1;
    let calls = 0;
    let windowStart = Date.now();
    let inFlight = 0;

    channel.current = port;
    port.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!data || typeof data !== 'object' || channel.current !== port) return;
      const message = data as Record<string, unknown>;

      if (message.type === 'resize' && typeof message.height === 'number' && Number.isFinite(message.height)) {
        setHeight(Math.max(120, Math.min(1600, Math.ceil(message.height)))); return;
      }
      if (message.type === 'error') { setError(true); return; }
      if (!validWorkerCall(message)) return;
      const now = Date.now();
      if (now - windowStart >= 60000) { windowStart = now; calls = 0; }
      if (++calls > 200 || inFlight >= 8 || readOnly && ['database.create', 'database.update'].includes(message.method)) {
        port.postMessage({ id: message.id, error: true }); return;
      }
      inFlight++;
      void agentApi(workspaceId, 'workers/instances/' + instanceId + '/call', 'POST',
        { method: message.method, args: message.args }).then(
        result => { if (channel.current === port) port.postMessage({ id: message.id, result }); },
        () => { if (channel.current === port) port.postMessage({ id: message.id, error: true }); }
      ).finally(() => { inFlight--; });
    };
    port.start();
    iframe.current.contentWindow.postMessage({
      type: 'hambaft:init', kind, lang: i18n.language.startsWith('fa') ? 'fa' : 'en',
      dir: document.documentElement.dir, dark: document.documentElement.dataset.darkMode === 'true',
    }, '*', [pair.port2]);
    sendTheme(port);
  };

  if (error) return <p role='alert' className='text-sm text-text-secondary'>{t('workerPlatform.unavailable')}</p>;
  if (grant && !grant.approved) return <div className='space-y-2 text-sm text-text-primary'>
    <p>{t('workerPlatform.grantNotice',{name:grant.name})}</p>
    {Object.entries(grant.databases).map(([name,access]) => <p key={name}>{name} · {t('workerPlatform.' + access)} · <bdi>{grant.bindings[name]}</bdi></p>)}
    <Button type='button' size='sm' onClick={() => void approve()}>{t('workerPlatform.grantAccess')}</Button>
  </div>;
  if (!source) return <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.loading')}</p>;
  return <><iframe ref={iframe} title={asset?.name || t('workerPlatform.customBlock')} sandbox='allow-scripts'
    referrerPolicy='no-referrer' allow="camera 'none'; microphone 'none'; geolocation 'none'"
    srcDoc={source} onLoad={connect} style={{ height }} className='w-full border-0' />
    <Button type='button' variant='ghost' size='sm' onClick={() => void revoke()}>{t('workerPlatform.revokeAccess')}</Button></>;
}
