import { Folder } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { isExplorerRequest, type ExplorerInit } from '@/app/file-explorer/contracts';
import { getTokenParsed } from '@/application/session/token';
import { Role } from '@/application/types';
import { Button } from '@/components/ui/button';
import { useCurrentWorkspaceId, useUserWorkspaceInfo } from '@/components/app/app.hooks';
import { sidebarNavigationItem } from '@/components/app/sidebar-navigation';
import { runExplorerOperation } from './fileExplorerApi';

export function FileExplorerNavButton({ onNavigate }: { onNavigate?: () => void } = {}) {
  const { t } = useTranslation();
  const workspace = useCurrentWorkspaceId();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const active = params.get('files') === '1';

  return <button type='button' data-haf-analytics-target='file-explorer' disabled={!workspace} aria-current={active ? 'page' : undefined}
    className={sidebarNavigationItem(active)}
    onClick={() => { if (!workspace) return; navigate(`/app/${workspace}?files=1`); onNavigate?.(); }}>
    <Folder aria-hidden='true' className='h-5 w-5 shrink-0' /><span>{t('fileExplorer.title')}</span>
  </button>;
}

function hostTokens(): Record<string, string> {
  const css = getComputedStyle(document.documentElement);
  const read = (key: string) => css.getPropertyValue(key).trim();
  const surface = read('--bg-body');
  const text = read('--text-primary');
  const primary = read('--primary');

  return {
    ...(surface ? { '--color-background-surface': surface, '--color-background-body': surface } : {}),
    ...(text ? { '--color-text-primary': text } : {}),
    ...(primary ? { '--color-accent': primary.includes(' ') ? `hsl(${primary})` : primary } : {}),
    '--font-family-body': 'Peyda, sans-serif',
    '--font-family-heading': 'Peyda, sans-serif',
  };
}

export function FileExplorerPage() {
  const { t, i18n } = useTranslation();
  const workspace = useCurrentWorkspaceId();
  const workspaceInfo = useUserWorkspaceInfo();
  const user = getTokenParsed()?.user.id;
  const [params] = useSearchParams();
  const initialId = params.get('file');
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const canWrite = Boolean(workspaceInfo && workspaceInfo.selectedWorkspace.role !== Role.Guest);
  const sendInit = useCallback(() => {
    if (!workspace || !frame.current?.contentWindow) return;
    const message: ExplorerInit = {
      type: 'file-explorer-init',
      language: (i18n.resolvedLanguage || i18n.language).toLowerCase().startsWith('fa') ? 'fa' : 'en',
      mode: document.documentElement.getAttribute('data-dark-mode') === 'true' ? 'dark' : 'light',
      labels: t('fileExplorer', { returnObjects: true }) as unknown as Record<string, string>,
      tokens: hostTokens(),
      initialId,
      linkBase: `${window.location.origin}/app/${encodeURIComponent(workspace)}?files=1&file=`,
      canWrite,
    };

    frame.current.contentWindow.postMessage(message, window.location.origin);
  }, [workspace, i18n.language, i18n.resolvedLanguage, t, initialId, canWrite]);

  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      const target = frame.current?.contentWindow;

      if (!workspace || !target || event.source !== target || event.origin !== window.location.origin) return;
      if (event.data && typeof event.data === 'object' && 'type' in event.data
        && event.data.type === 'file-explorer-ready') {
        setReady(true); setFailed(false);
        sendInit();
        return;
      }

      if (!isExplorerRequest(event.data)) return;
      const { requestId, operation } = event.data;

      if (!canWrite && !['list', 'content', 'sources', 'source-content'].includes(operation.op)) {
        target.postMessage({ type: 'file-explorer-response', requestId, error: 'failed' }, window.location.origin);
        return;
      }

      void runExplorerOperation(workspace, operation).then((data) => {
        if (frame.current?.contentWindow === target && getTokenParsed()?.user.id === user) {
          target.postMessage({ type: 'file-explorer-response', requestId, data }, window.location.origin);
        }
      }).catch((error: unknown) => {
        const tooLarge = error instanceof RangeError ||
          (typeof error === 'object' && error !== null && 'response' in error &&
            (error.response as { status?: number } | undefined)?.status === 413);

        if (frame.current?.contentWindow === target) {
          target.postMessage({ type: 'file-explorer-response', requestId, error: tooLarge ? 'too_large' : 'failed' }, window.location.origin);
        }
      });
    };

    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [workspace, user, canWrite, sendInit]);

  useEffect(() => {
    sendInit();
    const observer = new MutationObserver(sendInit);

    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-dark-mode', 'class', 'style'] });
    return () => observer.disconnect();
  }, [sendInit]);

  useEffect(() => {
    setReady(false); setFailed(false);
    const timer = window.setTimeout(() => setFailed(true), 20_000);

    return () => window.clearTimeout(timer);
  }, [workspace, user, attempt]);

  if (!workspace) return <p role='status'>{t('fileExplorer.unavailable')}</p>;
  return <section className='relative min-w-0 flex-1' aria-label={t('fileExplorer.title')}>
    <iframe key={`${workspace}:${user ?? ''}:${attempt}`} ref={frame} title={t('fileExplorer.title')}
      src='/astryx-file-explorer/index.html' onLoad={sendInit}
      className='block h-[calc(100dvh-56px)] min-h-[360px] w-full border-0 max-md:h-[calc(100dvh-112px-env(safe-area-inset-bottom))] max-md:min-h-0' />
    {!ready && <div className='absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background-primary text-text-secondary'
      role={failed ? 'alert' : 'status'}>
      {t(failed ? 'fileExplorer.failed' : 'fileExplorer.loading')}
      {failed && <Button variant='outline' onClick={() => setAttempt((n) => n + 1)}>{t('fileExplorer.retry')}</Button>}
    </div>}
  </section>;
}
