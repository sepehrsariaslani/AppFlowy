import dayjs from 'dayjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type translations from '@/@types/translations/en.json';
import { agentApi, AgentError } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { renderDateInAppLocale } from '@/utils/time';

type Account = { id: string; name: string };
type Site = { property: string; permission: string };
type Kind = 'query' | 'page' | 'pair';
type Report = { type: 'web' | 'image' | 'video' | 'news'; country: string; device: string; window: 'rolling' | 'fixed'; start: string; end: string };
type Field = { id: string; name: string; type: string; primary: boolean; target?: string; twoWay?: boolean };
type Database = { id: string; name: string; isPrivate: boolean };
type Schema = { id: string; isPrivate: boolean; fields: Field[] };
type Mapping = { databaseId: string; viewId?: string; fields: Record<string, string> };
type Job = { id: string; connectionId: string; config: { property: string; report: Report; tables: Partial<Record<Kind, Mapping>>;
  progress?: { spaceId: string; tables: Partial<Record<Kind, Mapping>> } };
  enabled: boolean; requested: boolean; pausedReason?: string; nextAt?: string; run?: { status: string; error?: string; counts?: Record<string, unknown> } };
type Result = { start: string; end: string; next: number | null; rows: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[] };
const kinds: Kind[] = ['query', 'page', 'pair'];

type SearchConsoleKey = keyof typeof translations.settings.searchConsole;
const oauthErrorKeys = ['google_oauth_cancelled', 'google_oauth_config', 'google_oauth_code', 'google_oauth_scope',
  'google_oauth_refresh', 'google_oauth_email', 'google_oauth_failed'];
const textFields = ['title', 'property', 'start', 'end', 'searchType', 'sourceKey', 'status'];
const numberFields = ['clicks', 'impressions', 'ctr', 'position'];
const allFields = [...textFields, ...numberFields];
const initialReport: Report = { type: 'web', country: '', device: '', window: 'rolling', start: '', end: '' };
const emptyMap = (): Record<Kind, Mapping> => ({ query: { databaseId: '', fields: {} }, page: { databaseId: '', fields: {} }, pair: { databaseId: '', fields: {} } });

function DateField({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type='button' variant='outline' aria-label={label} className='justify-start'>
          {value ? renderDateInAppLocale(dayjs(value).toDate(), 'YYYY/MM/DD') : t('settings.searchConsole.chooseDate')}
        </Button>
      </PopoverTrigger>
      <PopoverContent className='w-auto p-0' align='start'>
        <Calendar mode='single' selected={value ? dayjs(value).toDate() : undefined} onSelect={(date) => {
          onChange(date ? dayjs(date).format('YYYY-MM-DD') : '');
          setOpen(false);
        }} />
      </PopoverContent>
    </Popover>
  );
}

export function SearchConsolePanel({ workspaceId }: { workspaceId: string }) {
  const { t, i18n } = useTranslation();
  const tr = (key: string): string => String(t(`settings.searchConsole.${key}` as `settings.searchConsole.${SearchConsoleKey}`));
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [available, setAvailable] = useState(false);
  const [account, setAccount] = useState('');
  const [sites, setSites] = useState<Site[]>([]);
  const [property, setProperty] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [report, setReport] = useState<Report>(initialReport);
  const [kind, setKind] = useState<Kind>('query');
  const [result, setResult] = useState<Result>();
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState('');
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [databases, setDatabases] = useState<Database[]>([]);
  const [schemas, setSchemas] = useState<Record<string, Schema>>({});
  const [mapping, setMapping] = useState(emptyMap);
  const [shared, setShared] = useState(false);
  const [daily, setDaily] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [callbackCopied, setCallbackCopied] = useState(false);
  const [target, setTarget] = useState<{ type: 'disconnect' | 'delete'; id: string }>();
  const popup = useRef<Window | null>(null);
  const popupTimer = useRef<ReturnType<typeof setInterval>>();
  const requestId = useRef('');
  const call = useCallback(<T,>(path: string, method = 'GET', data?: unknown) =>
    agentApi<T>(workspaceId, 'search-console/' + path, method, data), [workspaceId]);
  const showError = useCallback((e: unknown) => {
    setError(e instanceof AgentError ? e.code : 'unavailable');
  }, []);
  const reload = useCallback(async () => {
    const [a, j] = await Promise.all([
      call<{ available: boolean; connections: Account[] }>('connections'), call<Job[]>('jobs'),
    ]);

    setAvailable(a.available); setAccounts(a.connections); setJobs(j);
    setAccount((current) => a.connections.some((item) => item.id === current) ? current : a.connections[0]?.id ?? '');
  }, [call]);

  useEffect(() => {
    let live = true;

    void reload().catch((e) => { if (live) showError(e); });

    return () => { live = false; };
  }, [reload, showError]);
  useEffect(() => {
    if (!account) { setSites([]); setProperty(''); return; }

    let live = true;

    setSites([]); setProperty(''); setResult(undefined);
    void call<Site[]>('connections/' + account + '/sites').then((s) => {
      if (live) { setSites(s); setProperty(s[0]?.property ?? ''); }
    }).catch((e) => { if (live) showError(e); });

    return () => { live = false; };
  }, [account, call, showError]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== popup.current ||
          event.data?.type !== 'hambaft:search-console-oauth') return;
      clearInterval(popupTimer.current); popup.current = null; setBusy(false);
      if (!event.data.ok) {
        const code = typeof event.data.error === 'string' && oauthErrorKeys.includes(event.data.error)
          ? event.data.error : 'provider_reconnect';

        setError(code);
      }

      void reload().catch(showError);
    };

    window.addEventListener('message', receive);

    return () => {
      window.removeEventListener('message', receive);
      clearInterval(popupTimer.current);
      popup.current?.close(); popup.current = null;
    };
  }, [reload, showError]);
  useEffect(() => {
    if (!jobs.some((job) => job.requested || job.run?.status === 'running')) return;
    const timer = setInterval(() => { void reload().catch(showError); }, 10000);

    return () => clearInterval(timer);
  }, [jobs, reload, showError]);
  useEffect(() => {
    const refresh = () => { void reload().catch(showError); };

    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [reload, showError]);

  async function connect(reconnectId?: string) {
    const win = window.open('about:blank', 'search-console-oauth', 'popup,width=560,height=720');

    if (!win) { setError('popup_blocked'); return; }

    popup.current = win; setBusy(true); setError('');
    try {
      const response = await agentApi<{ url: string }>(workspaceId, 'oauth/google-search-console', 'POST', { reconnectId });

      win.location.href = response.url;
      popupTimer.current = setInterval(() => {
        if (win.closed) {
          clearInterval(popupTimer.current); popup.current = null; setBusy(false);
          void reload().catch(showError);
        }
      }, 1000);
    } catch (e) { win.close(); popup.current = null; setBusy(false); showError(e); }
  }

  async function copyCallbackUrl() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/agent-api/oauth/callback`);
      setCallbackCopied(true);
      setError('');
    } catch {
      setCallbackCopied(false);
      setError('copy_failed');
    }
  }

  async function perform(action: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await action(); } catch (e) { showError(e); } finally { setBusy(false); }
  }

  function changeReport<K extends keyof Report>(key: K, value: Report[K]) {
    setReport((old) => ({ ...old, [key]: value })); setResult(undefined); setOffset(0); setConfirmed(false); requestId.current = '';
  }

  async function preview(nextOffset: number) {
    await perform(async () => {
      const data = await call<Result>('connections/' + account + '/report', 'POST', { property, report, kind, offset: nextOffset });

      setResult(data); setOffset(nextOffset);
    });
  }

  async function chooseMode(value: 'new' | 'existing') {
    setMode(value); setConfirmed(false); setShared(false); requestId.current = '';
    if (value === 'existing' && !databases.length) {
      await perform(async () => setDatabases(await call<Database[]>('databases')));
    }
  }

  async function chooseDatabase(k: Kind, id: string) {
    setMapping((old) => ({ ...old, [k]: { databaseId: id, fields: {} } }));
    setConfirmed(false); setShared(false); requestId.current = '';
    if (id && !schemas[id]) {
      await perform(async () => {
        const s = await call<Schema>('databases/' + id);

        setSchemas((old) => ({ ...old, [id]: s }));
      });
    }
  }

  function chooseField(k: Kind, key: string, id: string) {
    setMapping((old) => ({ ...old, [k]: { ...old[k], fields: { ...old[k].fields, [key]: id } } }));
    setConfirmed(false); requestId.current = '';
  }

  const required = (k: Kind) => [...allFields, ...(k === 'pair' ? ['queryRelation', 'pageRelation'] : [])];
  const mappingReady = kinds.every((k) => mapping[k].databaseId && required(k).every((key) => mapping[k].fields[key]) &&
    new Set(required(k).map((key) => mapping[k].fields[key])).size === required(k).length) &&
    new Set(kinds.map((k) => mapping[k].databaseId)).size === 3;
  const sharedNeeded = kinds.some((k) => mapping[k].databaseId && schemas[mapping[k].databaseId]?.isPrivate === false);

  function matching(k: Kind, key: string, f: Field) {
    const type = f.type.toLowerCase();

    if (key === 'queryRelation' || key === 'pageRelation') {
      return type === 'relation' && !f.twoWay && f.target === mapping[key === 'queryRelation' ? 'query' : 'page'].databaseId;
    }

    if (numberFields.includes(key)) return type === 'number';
    return ['text', 'richtext'].includes(type) && (key === 'title' ? f.primary : !f.primary);
  }

  async function create() {
    if (!requestId.current) requestId.current = crypto.randomUUID();
    await perform(async () => {
      try {
        await call('jobs', 'POST', { requestId: requestId.current, connectionId: account, property, report,
          destination: mode === 'new' ? { mode } : { mode, tables: mapping }, daily, confirm: confirmed, sharedConfirmed: shared,
          locale: i18n.resolvedLanguage?.startsWith('fa') ? 'fa' : 'en' });
        requestId.current = ''; setConfirmed(false);
      } finally { await reload().catch(showError); }

    });
  }

  async function jobAction(id: string, data: { run?: boolean; enabled?: boolean }) {

    await perform(async () => { await call('jobs/' + id, 'POST', { ...data, confirm: true }); await reload(); });
  }

  async function confirmTarget() {
    if (!target) return;
    await perform(async () => {
      if (target.type === 'delete') await call('jobs/' + target.id, 'DELETE', { confirm: true });
      else await agentApi(workspaceId, 'objects/connection/' + target.id, 'DELETE');
      if (target.type === 'delete') requestId.current = '';

      setTarget(undefined); await reload();
    });
  }

  const selectClass = 'min-h-9 w-full rounded-300 border border-border-primary bg-fill-content px-2 text-sm text-text-primary focus-visible:ring-2 focus-visible:ring-border-theme-thick';
  const labelClass = 'flex min-w-0 flex-col gap-1 text-sm text-text-secondary';
  const number = (n: number) => new Intl.NumberFormat(i18n.resolvedLanguage).format(n);
  const percent = (n: number) => new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent', maximumFractionDigits: 2 }).format(n);
  const errorKeys = ['session_expired', 'provider_reconnect', ...oauthErrorKeys, 'search_console_access', 'search_console_quota', 'search_console_no_final_data',
    'search_console_row_changed', 'search_console_uncertain', 'search_console_limit', 'search_console_provision', 'invalid_mapping',
    'invalid_date_range', 'shared_confirmation_required', 'popup_blocked', 'access_denied', 'sync_running',
    'provision_failed', 'provisioning', 'user_paused', 'connection_missing', 'search_console_unstable', 'search_console_unavailable',
    'search_console_sync_failed', 'search_console_cloud_unsupported'];

  return (
    <section className='mb-8 space-y-4 border-b border-border-primary pb-6' aria-label='Google Search Console'>
      <div>
        <h3 className='font-semibold text-text-primary'>Google Search Console</h3>
        <p className='mt-1 text-sm text-text-secondary'>{tr('description')}</p>
      </div>
      {error && <p role='alert' className='text-sm text-text-error'>{tr(errorKeys.includes(error) ? error : 'error')}</p>}
      <div className='flex flex-wrap gap-2'>
        <Button variant='outline' disabled={busy || !available} onClick={() => void connect()}>{tr('connect')}</Button>
        {account && <Button variant='ghost' disabled={busy} onClick={() => void connect(account)}>{tr('reconnect')}</Button>}
        {account && <Button variant='destructive-outline' disabled={busy} onClick={() => setTarget({ type: 'disconnect', id: account })}>{tr('disconnect')}</Button>}
      </div>
      {!available && <div className='space-y-3 rounded-400 border border-border-primary bg-fill-content p-4'>
        <p className='text-sm text-text-secondary'>{tr('unavailable')}</p>
        <details open className='space-y-3 text-sm text-text-secondary'>
          <summary className='cursor-pointer font-medium text-text-primary'>{tr('setupGuide')}</summary>
          <ol className='list-inside list-decimal space-y-2 ps-1'>
            <li>{tr('setupProject')}</li>
            <li>{tr('setupClient')} <a className='text-text-action hover:underline' href='https://console.cloud.google.com/auth/clients'
              target='_blank' rel='noreferrer'>{tr('openGoogleCloud')}</a></li>
            <li>{tr('setupOrigin')} <code dir='ltr' className='break-all rounded-100 bg-fill-default px-1'>{window.location.origin}</code></li>
            <li>{tr('setupRedirect')}</li>
          </ol>
          <div className='flex flex-wrap items-center gap-2 rounded-200 bg-fill-default p-2'>
            <code dir='ltr' className='min-w-0 flex-1 break-all text-xs text-text-primary'>
              {window.location.origin}/agent-api/oauth/callback
            </code>
            <Button type='button' variant='outline' onClick={() => void copyCallbackUrl()}>{tr(callbackCopied ? 'copied' : 'copyCallback')}</Button>
          </div>
          <p>{tr('setupCredentials')} <code dir='ltr'>AGENTS_GOOGLE_CLIENT_ID</code> · <code dir='ltr'>AGENTS_GOOGLE_CLIENT_SECRET</code></p>
          <p>{tr('setupScope')} <code dir='ltr'>https://www.googleapis.com/auth/webmasters.readonly</code></p>
          <p>{tr('setupComplete')}</p>
        </details>
      </div>}
      {accounts.length > 0 && <label className={labelClass}>{tr('account')}
        <select className={selectClass} value={account} onChange={(e) => { setAccount(e.target.value); setConfirmed(false); }}>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>}
      {account && sites.length === 0 && <p className='text-sm text-text-secondary'>{tr('noSites')}</p>}
      {sites.length > 0 && <>
        <label className={labelClass}>{tr('property')}
          <select className={selectClass} value={property} onChange={(e) => {
            setProperty(e.target.value); setResult(undefined); setConfirmed(false); requestId.current = '';
          }}>
            {sites.map((s) => <option key={s.property} value={s.property}>{s.property}</option>)}
          </select>
        </label>
        <a className='text-sm text-text-action hover:underline' target='_blank' rel='noreferrer'
          href={'https://search.google.com/search-console?' + new URLSearchParams({ resource_id: property })}>
          {tr('openGoogle')}
        </a>
        <div className='grid gap-3 sm:grid-cols-2'>
          <label className={labelClass}>{tr('type')}
            <select className={selectClass} value={report.type} onChange={(e) => changeReport('type', e.target.value as Report['type'])}>
              {(['web', 'image', 'video', 'news'] as const).map((v) => <option key={v} value={v}>{tr(v)}</option>)}
            </select>
          </label>
          <label className={labelClass}>{tr('country')}
            <Input value={report.country} maxLength={3} placeholder='IRN' onChange={(e) => changeReport('country', e.target.value.toUpperCase())} />
          </label>
          <label className={labelClass}>{tr('device')}
            <select className={selectClass} value={report.device} onChange={(e) => changeReport('device', e.target.value)}>
              {['', 'DESKTOP', 'MOBILE', 'TABLET'].map((v) => <option key={v} value={v}>{tr(v || 'all')}</option>)}
            </select>
          </label>
          <label className={labelClass}>{tr('window')}
            <select className={selectClass} value={report.window} onChange={(e) => changeReport('window', e.target.value as Report['window'])}>
              <option value='rolling'>{tr('rolling')}</option><option value='fixed'>{tr('fixed')}</option>
            </select>
          </label>
          {report.window === 'fixed' && <>
            <div className={labelClass}>{tr('start')}<DateField label={tr('start')} value={report.start} onChange={(v) => changeReport('start', v)} /></div>
            <div className={labelClass}>{tr('end')}<DateField label={tr('end')} value={report.end} onChange={(v) => changeReport('end', v)} /></div>
          </>}
        </div>
        <div className='flex flex-wrap items-end gap-2'>
          <label className={labelClass}>{tr('view')}
            <select className={selectClass} value={kind} onChange={(e) => { setKind(e.target.value as Kind); setResult(undefined); }}>
              {kinds.map((k) => <option key={k} value={k}>{tr(k)}</option>)}
            </select>
          </label>
          <Button variant='outline' disabled={busy} onClick={() => void preview(0)}>{tr('preview')}</Button>
        </div>
        {result && <div className='space-y-2 rounded-400 border border-border-primary p-3'>
          <p className='text-sm text-text-secondary'>{renderDateInAppLocale(dayjs(result.start).toDate(), 'YYYY/MM/DD')} – {renderDateInAppLocale(dayjs(result.end).toDate(), 'YYYY/MM/DD')}</p>
          <Input value={filter} placeholder={tr('filter')} aria-label={tr('filter')} onChange={(e) => setFilter(e.target.value)} />
          <div className='overflow-x-auto'>
            <table className='w-full text-start text-sm text-text-primary'>
              <thead><tr>{[kind === 'pair' ? 'query' : kind, ...(kind === 'pair' ? ['page'] : []), ...numberFields].map((k) =>
                <th key={k} className='border-b border-border-primary p-2 text-start font-medium'>{tr(k)}</th>)}</tr></thead>
              <tbody>{result.rows.filter((r) => r.keys.some((v) => v.toLowerCase().includes(filter.toLowerCase()))).map((r) =>
                <tr key={JSON.stringify(r.keys)}>{[...r.keys, number(r.clicks), number(r.impressions), percent(r.ctr), number(r.position)].map((v, i) =>
                  <td key={i} className='max-w-64 break-words border-b border-border-primary p-2'>{v}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {!result.rows.length && <p className='text-sm text-text-secondary'>{tr('noRows')}</p>}
          <div className='flex gap-2'>
            <Button variant='outline' disabled={busy || offset === 0} onClick={() => void preview(Math.max(0, offset - 50))}>{tr('previous')}</Button>
            <Button variant='outline' disabled={busy || result.next === null} onClick={() => void preview(result.next ?? 0)}>{tr('next')}</Button>
          </div>
        </div>}
        <div className='space-y-3 rounded-400 border border-border-primary p-4'>
          <h4 className='font-medium text-text-primary'>{tr('sync')}</h4>
          <label className={labelClass}>{tr('destination')}
            <select className={selectClass} value={mode} onChange={(e) => void chooseMode(e.target.value as 'new' | 'existing')}>
              <option value='new'>{tr('newTables')}</option><option value='existing'>{tr('existingTables')}</option>
            </select>
          </label>
          {mode === 'existing' && kinds.map((k) => <details key={k} open>
            <summary className='cursor-pointer text-sm font-medium text-text-primary'>{tr(k)}</summary>
            <label className={labelClass}>{tr('database')}
              <select className={selectClass} value={mapping[k].databaseId} onChange={(e) => void chooseDatabase(k, e.target.value)}>
                <option value=''>{tr('choose')}</option>
                {databases.map((d) => <option key={d.id} value={d.id}>{d.name} · {tr(d.isPrivate ? 'private' : 'shared')}</option>)}
              </select>
            </label>
            {schemas[mapping[k].databaseId] && <div className='mt-2 grid gap-2 sm:grid-cols-2'>
              {required(k).map((key) => <label key={key} className={labelClass}>{tr(key)}
                <select className={selectClass} value={mapping[k].fields[key] ?? ''} onChange={(e) => chooseField(k, key, e.target.value)}>
                  <option value=''>{tr('choose')}</option>
                  {schemas[mapping[k].databaseId].fields.filter((f) => matching(k, key, f)).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              </label>)}
            </div>}
          </details>)}
          {(mode === 'new' || sharedNeeded) && <label className='flex gap-2 text-sm text-text-primary'>
            <input type='checkbox' checked={shared} onChange={(e) => setShared(e.target.checked)} />{tr('sharedConfirm')}
          </label>}
          <label className='flex gap-2 text-sm text-text-primary'>
            <input type='checkbox' checked={daily} onChange={(e) => setDaily(e.target.checked)} />{tr('daily')}
          </label>
          <label className='flex gap-2 text-sm text-text-primary'>
            <input type='checkbox' checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{tr('confirmSync')}
          </label>
          <Button disabled={busy || !confirmed || !property || mode === 'existing' && (!mappingReady || sharedNeeded && !shared)}
            onClick={() => void create()}>{tr('createSync')}</Button>
        </div>
      </>}
      {target && <div role='alert' className='space-y-2 rounded-400 border border-border-primary p-3 text-sm text-text-primary'>
        <p>{tr(target.type === 'delete' ? 'confirmDelete' : 'confirmDisconnect')}</p>
        <div className='flex gap-2'>
          <Button variant='destructive' disabled={busy} onClick={() => void confirmTarget()}>{tr('confirm')}</Button>
          <Button variant='outline' onClick={() => setTarget(undefined)}>{t('button.cancel')}</Button>
        </div>
      </div>}
      {jobs.map((job) => <div key={job.id} className='space-y-2 rounded-400 border border-border-primary p-3'>
        <p className='break-words text-sm font-medium text-text-primary'>{job.config.property}</p>
        <p className='text-sm text-text-secondary'>{tr(job.pausedReason ? 'paused' : job.enabled ? 'scheduled' : 'manual')}
          {job.pausedReason && ' · ' + tr(errorKeys.includes(job.pausedReason) ? job.pausedReason : 'error')}
        </p>
        {job.run && <p className='text-sm text-text-secondary'>{tr('lastRun')} · {tr('run_' + job.run.status)}
          {job.run.error && ' · ' + tr(errorKeys.includes(job.run.error) ? job.run.error : 'error')}
        </p>}
        <div className='flex flex-wrap gap-3'>
          {job.config.progress?.spaceId && <a className='text-sm text-text-action hover:underline'
            href={'/app/' + workspaceId + '/' + job.config.progress.spaceId}>{tr('openSpace')}</a>}
          {kinds.map((k) => {
            const viewId = (job.config.tables[k] ?? job.config.progress?.tables[k])?.viewId;

            return viewId && <a key={k} className='text-sm text-text-action hover:underline'
              href={'/app/' + workspaceId + '/' + viewId}>{tr(k)}</a>;
          })}
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button variant='outline' disabled={busy || job.requested || job.run?.status === 'running'} onClick={() => void jobAction(job.id, { run: true })}>{tr('runNow')}</Button>
          <Button variant='outline' disabled={busy} onClick={() => void jobAction(job.id, { enabled: !job.enabled })}>{tr(job.enabled ? 'pause' : 'resume')}</Button>
          <Button variant='ghost' disabled={busy} onClick={() => setTarget({ type: 'delete', id: job.id })}>{tr('remove')}</Button>
        </div>
      </div>)}
      <p className='text-xs text-text-secondary'>{tr('limits')}</p>
    </section>
  );
}
