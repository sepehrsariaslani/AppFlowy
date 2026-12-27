import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AgentError, agentApi } from '@/components/app/agents/api';
import { AppOperationsContext } from '@/components/app/contexts/AppOperationsContext';
import { Button } from '@/components/ui/button';

import { validWorkerCall, workerFrameDocument, workerLabel, workerPreviewCall, type WorkerPreviewCall } from './worker-frame';

export type WorkerKind = 'customBlock' | 'customView' | 'customPage';
export type WorkerPlacement = 'block' | 'view' | 'page' | 'row';
type WorkerContext = { placement: WorkerPlacement; target: { type: 'page' | 'database'; id: string }; viewer: { id: string }; readOnly?: boolean };

let fontData: Promise<string | undefined> | undefined;

type Grant = { approved: boolean; name: string; databases: Record<string,'read' | 'write'>; bindings: Record<string,string>;
  pages: Record<string,'read' | 'write'>; configuration: { pages: Record<string,string> };
  pageActions?: Record<string,('insert'|'archive'|'metadata'|'content'|'descendants'|'editDescendants')[]>;
  databasePages?: Record<string,'read'|'write'>;
  users?:{scope:'viewer'|'workspace';email?:boolean}; navigationOrigins?:string[];
  rowAccess: 'read' | 'write'; followLatest: boolean; updateAvailable: boolean; version: number; targetId: string; placement: WorkerPlacement };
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

const contrastMedia=()=>['(prefers-contrast: more)','(forced-colors: active)']
  .map(query=>window.matchMedia?.(query)).filter((m):m is MediaQueryList=>Boolean(m));
function currentTheme(frame:HTMLIFrameElement) {
  const tokens=getComputedStyle(frame);
  const high=contrastMedia().some(m=>m.matches);
  return {type:'theme',bg:tokens.getPropertyValue('--bg-body').trim(),text:tokens.getPropertyValue('--text-primary').trim(),
    border:tokens.getPropertyValue('--border-primary').trim(),dark:document.documentElement.dataset.darkMode==='true',
    contrast:high ? 'high' : 'standard'};
}

export function WorkerFrame({ workspaceId, instanceId, kind, targetId, placement, rowId, preview = false, readOnly = false, refreshData,
  heightOverride, resizing = false, onContentHeight, onRuntimeError, onPreviewExpired, onPreviewCall }: {
  workspaceId: string; instanceId: string; kind: WorkerKind; targetId: string; placement: WorkerPlacement;
  rowId?: string; preview?: boolean; readOnly?: boolean; refreshData?: boolean; onRuntimeError?: (diagnostic: string) => void;
  onPreviewCall?: (outcome: WorkerPreviewCall) => void;
  heightOverride?: number; resizing?: boolean; onContentHeight?: (height: number) => void;
  onPreviewExpired?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const iframe = useRef<HTMLIFrameElement>(null);
  const channel = useRef<MessagePort>();
  const previewCallHandler=useRef(onPreviewCall);
  previewCallHandler.current=onPreviewCall;
  const access = useRef({ preview, readOnly });
  access.current = { preview, readOnly };
  const generation = useRef(0);
  const operations = useContext(AppOperationsContext);
  const [asset, setAsset] = useState<{ id: string; bundle: string; name: string; context: WorkerContext }>();
  const [grant, setGrant] = useState<Grant>();
  const [reload,setReload] = useState(0);
  const [error, setError] = useState<'disabled' | 'unavailable' | 'expired'>();
  const reportError = useCallback((cause?: unknown) => {
    setError(cause instanceof AgentError && cause.code === 'worker_workspace_disabled' ? 'disabled' :
      preview && cause instanceof AgentError && cause.code === 'worker_missing' ? 'expired' : 'unavailable');
  }, [preview]);
  const [height, setHeight] = useState(200);
  const displayHeight = heightOverride === undefined ? height :
    Number.isSafeInteger(heightOverride) ? Math.min(10000, Math.max(100, heightOverride)) : height;
  const source = useMemo(() => asset?.id === instanceId ? workerFrameDocument(asset.bundle) : '', [asset, instanceId]);

  const sendTheme = useCallback((port: MessagePort) => {
    if (!iframe.current) return;
    port.postMessage(currentTheme(iframe.current));
    void peydaFont().then(font => { if (font && channel.current === port) port.postMessage({ type:'theme', font }); });
  }, []);

  useEffect(() => {
    channel.current?.postMessage({ type:'access', readOnly:preview || readOnly });
  }, [preview, readOnly]);

  useEffect(() => {
    if (refreshData !== undefined) channel.current?.postMessage({ type:'databaseChanged' });
  }, [refreshData]);

  useEffect(() => {
    if (!source) return;
    const observer = new MutationObserver(() => { if (channel.current) sendTheme(channel.current); });
    const media=contrastMedia();
    const update=()=>{if (channel.current) sendTheme(channel.current);};

    observer.observe(document.documentElement, { attributes:true, attributeFilter:['class','style','data-dark-mode','data-theme'] });
    media.forEach(m=>m.addEventListener('change',update));
    return () => {observer.disconnect();media.forEach(m=>m.removeEventListener('change',update));};
  }, [source,sendTheme]);

  useEffect(() => {
    const current = ++generation.current;
    let active = true;

    setAsset(undefined); setGrant(undefined); setError(undefined); setHeight(200);
    if (preview) {
      void agentApi<{ bundle: string; name: string; kind: WorkerKind; context: WorkerContext }>(workspaceId, 'workers/previews/' + instanceId).then(item => {
        if (!active || current !== generation.current) return;
        if (item.kind !== kind || item.context.target.id !== targetId || item.context.placement !== placement)
          throw new Error('placement_changed');
        setAsset({ id:instanceId,...item });
      }).catch(cause => { if (active && current === generation.current) reportError(cause); });
      return () => { active = false; channel.current?.close(); channel.current = undefined; };
    }

    void agentApi<Grant>(workspaceId, 'workers/instances/' + instanceId + '/grants').then(async result => {
      if (!active || current !== generation.current) return;
      if (result.targetId !== targetId || result.placement !== placement) throw new Error('placement_changed');
      setGrant(result);
      if (!result.approved) return;
      const item = await agentApi<{ bundle: string; name: string; context: WorkerContext }>(workspaceId, 'workers/instances/' + instanceId);

      if (item.context.target.id !== targetId || item.context.placement !== placement) throw new Error('placement_changed');
      if (active && current === generation.current) setAsset({ id:instanceId,...item });
    }).catch(cause => { if (active && current === generation.current) reportError(cause); });
    return () => { active = false; channel.current?.close(); channel.current = undefined; };
  }, [workspaceId, instanceId,reload,targetId,placement,preview,kind,reportError]);

  useEffect(() => {
    if (preview || !grant?.approved) return;
    let active = true;
    const timer = setInterval(() => {
      void agentApi<Grant>(workspaceId,'workers/instances/' + instanceId + '/grants').then(next => {
        if (active && (next.version !== grant.version || !next.approved || next.followLatest !== grant.followLatest))
          setReload(n => n + 1);
      },cause => { if (active) reportError(cause); });
    },60000);

    return () => { active = false; clearInterval(timer); };
  }, [workspaceId,instanceId,preview,grant,reportError]);

  const approve = async () => {
    const current = generation.current;

    try {
      await agentApi(workspaceId,'workers/instances/' + instanceId + '/grants','POST',{confirm:true});
      if (current === generation.current) setReload(n => n + 1);
    } catch (cause) { if (current === generation.current) reportError(cause); }
  };

  const revoke = async () => {
    const current = generation.current;

    try {
      await agentApi(workspaceId,'workers/instances/' + instanceId + '/grants','DELETE',{});
      if (current === generation.current) setReload(n => n + 1);
    } catch (cause) { if (current === generation.current) reportError(cause); }
  };

  const changeVersionPolicy = async () => {
    if (!grant || !window.confirm(t('workerPlatform.versionPolicyNotice'))) return;
    try {
      await agentApi(workspaceId,'workers/instances/' + instanceId + '/version-policy','POST',
        { followLatest:!grant.followLatest,confirm:true });
      setReload(n => n + 1);
    } catch (cause) { reportError(cause); }
  };

  const connect = () => {
    if (!iframe.current?.contentWindow) return;
    channel.current?.close();
    const pair = new MessageChannel();
    const port = pair.port1;
    let calls = 0;
    let windowStart = Date.now();
    let inFlight = 0;
    let externalPending=false, blockedUntil=0;
    let pageActionPending=false;
    let declines:number[]=[];

    channel.current = port;
    port.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!data || typeof data !== 'object' || channel.current !== port) return;
      const message = data as Record<string, unknown>;

      if (message.type === 'resize' && typeof message.height === 'number' && Number.isFinite(message.height)) {
        const nextHeight = Math.max(120, Math.min(1600, Math.ceil(message.height)));

        setHeight(nextHeight);
        onContentHeight?.(nextHeight);
        return;
      }

      if (message.type === 'error') { reportError(); return; }
      if (message.type === 'runtimeError') {
        if (preview && onRuntimeError && typeof message.diagnostic === 'string') onRuntimeError(message.diagnostic.slice(0,200));
        else reportError();
        return;
      }

      if (!validWorkerCall(message)) {
        if (message?.type==='call' && Number.isSafeInteger(message.id))
          port.postMessage({id:message.id,error:true,code:'worker_invalid_request',stage:'host'});
        return;
      }
      const now = Date.now();

      if (now - windowStart >= 60000) { windowStart = now; calls = 0; }

      const readOnlyWrite=(access.current.preview || access.current.readOnly) &&
        ['database.create', 'database.update', 'database.pageAppend', 'database.pageUpdateBlock', 'page.rename', 'page.updateBlock',
          'page.appendBlocks', 'page.insertBlocks', 'page.create', 'page.metadata', 'page.archive', 'page.restore', 'row.update'].includes(message.method);
      const rateLimited=++calls > 200 || inFlight >= 8;
      if (rateLimited || readOnlyWrite) {
        const code=readOnlyWrite ? 'worker_denied' : 'worker_rate_limited';
        const outcome=preview && workerPreviewCall(message.method,message.args,message.id,undefined,code);
        if (outcome) previewCallHandler.current?.(outcome);
        port.postMessage({ id: message.id, error: true, code, stage:'host' }); return;
      }
      }

      const external=message.method==='navigation.open' && message.args.resource==='external';
      if (external && (externalPending || now<blockedUntil)) {
        port.postMessage({id:message.id,result:{status:'error',error:{code:externalPending ? 'pending_navigation' : 'navigation_unavailable'}}});
        return;
      }
      if (external) externalPending=true;
      inFlight++;
      const path='workers/' + (preview ? 'previews/' : 'instances/') + instanceId + '/call';
      const request=async () => {
        if (message.method!=='page.archive' && message.method!=='page.restore')
          return agentApi(workspaceId,path,'POST',{method:message.method,args:message.args,rowId});
        if (pageActionPending || Date.now()<blockedUntil || typeof message.args.binding!=='string') throw new Error('cancelled');
        pageActionPending=true;
        try {
          const binding=message.args.binding;
          const ref={binding,...(Object.hasOwn(message.args,'pageId') ? {pageId:message.args.pageId} : {})};
          const preview=await agentApi<{name:string;revision:string}>(workspaceId,path,'POST',
            {method:message.method+'Preview',args:ref,rowId});
          if (channel.current!==port) throw new Error('cancelled');
          const notice=message.method==='page.archive' ? 'workerPageActions.confirmArchive' : 'workerPageActions.confirmRestore';
          if (!window.confirm(t(notice,{name:preview.name}))) {
            const time=Date.now();declines=[...declines.filter(t=>time-t<10000),time];
            if (declines.length>=3) {blockedUntil=time+60000;declines=[];}
            throw new Error('cancelled');
          }
          return await agentApi(workspaceId,path,'POST',
            {method:message.method,args:{...ref,revision:preview.revision},rowId,confirmed:true});
        } finally { pageActionPending=false; }
      };
      void request().then(
        async result => {
          let response = result;
          const outcome=preview && workerPreviewCall(message.method,message.args,message.id,result);
          if (outcome) previewCallHandler.current?.(outcome);

          if (message.method === 'navigation.open') {
            const destination = result as { id: string; type?: string; rowId?: string;url?:string };
            if (external) {
              if (destination.type==='external' && destination.url) {
                const url=new URL(destination.url);
                if (url.protocol!=='https:' || url.username || url.password || url.href.length>2048) throw new Error('invalid_url');
                if (window.confirm(t('workerPlatform.externalNavigationNotice',{url:url.href}))) {
                  const link=document.createElement('a');
                  link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
                  document.body.appendChild(link);link.click();link.remove();
                  response={status:'success'};
                } else {
                  const time=Date.now();declines=[...declines.filter(t=>time-t<10000),time];
                  if (declines.length>=3) {blockedUntil=time+60000;declines=[];}
                  response={status:'error',error:{code:'user_decline'}};
                }
              }
            } else {
              if (!operations || !window.confirm(t('workerPlatform.navigationNotice'))) throw new Error('cancelled');
              await operations.toView(destination.id, destination.type === 'row' ? destination.rowId : undefined);
              response = null;
            }
          }

          if (channel.current === port) port.postMessage({ id: message.id, result:response });
        },
        cause => {
          if (channel.current !== port) return;
          const outcome=preview && workerPreviewCall(message.method,message.args,message.id,undefined,
            cause instanceof AgentError ? cause.code : 'worker_call_failed');
          if (outcome) previewCallHandler.current?.(outcome);
          if (preview && cause instanceof AgentError && cause.code === 'worker_missing') {
            port.close(); channel.current = undefined; reportError(cause); return;
          }
          const code=cause instanceof Error && cause.message==='cancelled' ? 'worker_cancelled'
            : cause instanceof AgentError && ['worker_operation_uncertain','worker_conflict','worker_denied',
            'worker_grant_required','worker_rate_limited','session_expired'].includes(cause.code)
            ? cause.code : cause instanceof AgentError && cause.code==='PERMISSION_DENIED' ? 'worker_denied'
              : cause instanceof AgentError && cause.code==='VERSION_CONFLICT' ? 'worker_conflict'
                : cause instanceof AgentError && cause.code==='RATE_LIMITED' ? 'worker_rate_limited'
                  : cause instanceof AgentError && ['invalid_worker','VALIDATION_ERROR'].includes(cause.code)
                    ? 'worker_invalid_request' : 'worker_unavailable';
          port.postMessage({ id: message.id, error: true, code, ...(code==='worker_cancelled' ? {stage:'host'} : {}) });
          if (cause instanceof AgentError && cause.code === 'worker_workspace_disabled') reportError(cause);
        }
      ).catch(() => { if (channel.current === port) port.postMessage({ id: message.id, error:true }); })
      .finally(() => { inFlight--;if (external) externalPending=false; });
    };

    port.start();
    iframe.current.contentWindow.postMessage({
      type: 'hambaft:init', kind, lang: i18n.language.startsWith('fa') ? 'fa' : 'en',
      dir: document.documentElement.dir, dark: document.documentElement.dataset.darkMode === 'true',
      context:asset ? { ...asset.context, readOnly:preview || readOnly } : undefined,
      theme:currentTheme(iframe.current),
    }, '*', [pair.port2]);
    sendTheme(port);
  };

  if (error) return <div role='alert' className='flex flex-wrap items-center gap-2 text-sm text-text-secondary'>
    <span>{t(error === 'disabled' ? 'workerAdmin.policyDisabled' : error === 'expired' ? 'workerPlatform.previewExpired' : 'workerPlatform.unavailable')}</span>
    {error === 'expired' && onPreviewExpired && <Button type='button' variant='ghost' size='sm' onClick={onPreviewExpired}>
      {t('workerPlatform.retry')}
    </Button>}
    {error === 'unavailable' && <Button type='button' variant='ghost' size='sm' onClick={() => setReload(n => n + 1)}>
      {t('workerPlatform.retry')}
    </Button>}
  </div>;
  if (grant && !grant.approved) return <div className='space-y-2 text-sm text-text-primary'>
    <p>{t('workerPlatform.grantNotice',{name:grant.name})}</p>
    {Object.entries(grant.databases).map(([name,access]) => <p key={name}>{name} · {workerLabel(t,'workerPlatform.' + access)} · <bdi>{grant.bindings[name]}</bdi></p>)}
    {Object.entries(grant.pages ?? {}).map(([name,access]) => <p key={name}>{name} · {workerLabel(t,'workerPlatform.' + access)} · <bdi>{grant.configuration.pages[name]}</bdi></p>)}
    {Object.entries(grant.pageActions ?? {}).map(([name,actions])=><p key={name}>{name} ·
      {' '}{actions.map(action=>workerLabel(t,'workerPageActions.'+action)).join(' · ')}</p>)}
    {Object.entries(grant.databasePages ?? {}).map(([name,access])=><p key={name}>{name} ·
      {' '}{t('workerPageActions.databasePages')} · {workerLabel(t,'workerPlatform.'+access)}</p>)}
    {grant.users && <p>{workerLabel(t,'workerPlatform.users_' + grant.users.scope)}{grant.users.email && ' · ' + t('workerPlatform.userEmail')}</p>}
    {grant.navigationOrigins?.map(origin=><p key={origin}>{t('workerPlatform.externalOrigin')} · <bdi dir='ltr'>{origin}</bdi></p>)}
    {grant.placement === 'row' && <p>{t('workerPlatform.currentRow')} · {workerLabel(t,'workerPlatform.' + grant.rowAccess)}</p>}
    <Button type='button' size='sm' onClick={() => void approve()}>{t('workerPlatform.grantAccess')}</Button>
  </div>;
  if (!source) return <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.loading')}</p>;
  return <><iframe ref={iframe} title={asset?.name || t('workerPlatform.customBlock')} sandbox='allow-scripts'
    referrerPolicy='no-referrer' allow="camera 'none'; microphone 'none'; geolocation 'none'"
    srcDoc={source} onLoad={connect} style={{ height:displayHeight, pointerEvents:resizing ? 'none' : undefined }} className='w-full border-0' />
    {!preview && <div className='flex flex-wrap gap-1'>
      <Button type='button' variant='ghost' size='sm' onClick={() => void revoke()}>{t('workerPlatform.revokeAccess')}</Button>
      {!readOnly && <Button type='button' variant='ghost' size='sm' onClick={() => void changeVersionPolicy()}>
        {t(grant?.followLatest ? 'workerPlatform.pinVersion' : 'workerPlatform.followLatest')}
      </Button>}
      {grant?.updateAvailable && <span className='text-xs text-text-secondary'>{t('workerPlatform.updateAvailable')}</span>}
    </div>}</>;
}
