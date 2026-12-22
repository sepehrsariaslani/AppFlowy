import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Layout, LayoutContent, LayoutHeader } from '@astryxdesign/core/Layout';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { Table } from '@astryxdesign/core/Table';
import { useEffect, useState } from 'react';

import { request, type StudioInit } from './studio';
import { CreationPolicy } from './creation-policy';

type Summary = {
  enabled: boolean;
  definitions: { kind: string; count: number; shared: number }[];
  runs: { status: string; count: number; calls: number }[];
  jobs: { enabled: number; paused: number };
};
type Job = { id: string; kind: string; enabled: boolean; admin_paused: boolean; next_at: string; has_error: boolean; worker_name: string | null };
type JobPage = { jobs: Job[]; next: string | null };

export function WorkspaceAdmin({ init }: { init: StudioInit }) {
  const l = (key: string) => init.adminLabels?.[key] || key;
  const p = (key: string) => init.labels[key] || key;
  const locale = init.language === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US';
  const number = new Intl.NumberFormat(locale);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const [state, setState] = useState<'loading'|'ready'|'denied'|'error'>('loading');
  const [summary, setSummary] = useState<Summary>();
  const [page, setPage] = useState<JobPage>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Job>();
  const [policyChange, setPolicyChange] = useState<boolean>();
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState(false);
  const cursor = cursors.at(-1);

  useEffect(() => {
    let active = true;
    setState('loading');
    void (async () => {
      try {
        const data = await request('adminSummary') as Summary;
        const jobs = await request('adminJobs', cursor ? { before: cursor } : {}) as JobPage;
        if (active) { setSummary(data); setPage(jobs); setState('ready'); }
      } catch (error) {
        if (active) setState(error instanceof Error && error.message === 'access_denied' ? 'denied' : 'error');
      }
    })();
    return () => { active = false; };
  }, [cursor, revision]);

  const change = async () => {
    if (!selected || pending) return;
    setPending(true); setActionError(false);
    try {
      await request('adminChange', { id: selected.id, action: selected.admin_paused ? 'release' : 'pause' });
      setSelected(undefined); setRevision(n => n + 1);
    } catch { setActionError(true); } finally { setPending(false); }
  };
  const changePolicy = async () => {
    if (policyChange === undefined || pending) return;
    setPending(true); setActionError(false);
    try {
      await request('adminPolicy', { enabled:policyChange });
      setPolicyChange(undefined); setRevision(n => n + 1);
    } catch { setActionError(true); } finally { setPending(false); }
  };
  const knownKinds = ['database','sync','tool','webhook','oauth','pacer','customBlock','customView','customPage'];
  const knownStatuses = ['running','completed','uncertain','rate_limited'];
  const jobStatus = (job: Job) => l(job.admin_paused ? 'blocked' : job.has_error ? 'jobError' : job.enabled ? 'active' : 'paused');
  const select = (job: Job) => { setActionError(false); setSelected(job); };
  const jobName = (job: Job) => <VStack gap={1}>
    <Text>{job.worker_name ?? l('privateWorker')}</Text>
    {job.kind === 'schedule' && job.enabled && Number.isFinite(Date.parse(job.next_at)) &&
      <Text>{l('nextRun')}: {date.format(new Date(job.next_at))}</Text>}
  </VStack>;
  const jobAction = (job: Job) => (job.enabled || job.admin_paused) &&
    <Button label={job.admin_paused ? l('release') : p('pause')} onClick={() => select(job)} />;
  return <main className={init.workspaceSettings ? 'worker-studio worker-studio-settings' : 'worker-studio'}>
    <Layout height='auto' contentWidth={init.workspaceSettings ? 1440 : 960} header={<LayoutHeader hasDivider>
      <VStack gap={1}><Heading level={1}>{l('title')}</Heading><Text>{l('description')}</Text></VStack>
    </LayoutHeader>} content={<LayoutContent isScrollable={false} padding={2}>
      <VStack gap={4}>
        {state === 'loading' && <Text>{p('loadingDefinitions')}</Text>}
        {state === 'denied' && <Banner title={l('accessDenied')} status='error' />}
        {state === 'error' && <><Banner title={l('loadError')} status='error' />
          <Button label={p('retry')} onClick={() => setRevision(n => n + 1)} /></>}
        {state === 'ready' && summary && page && <>
          <Card><VStack gap={2}>
            <Heading level={2}>{l('policyTitle')}</Heading>
            <Text>{l(summary.enabled ? 'policyEnabled' : 'policyDisabled')}</Text>
            <Button label={l(summary.enabled ? 'disableWorkers' : 'enableWorkers')}
              onClick={() => { setActionError(false); setPolicyChange(!summary.enabled); }} />
          </VStack></Card>
          <CreationPolicy labels={{ ...init.labels, ...init.creationLabels }} />
          <Card><VStack gap={2}>
            <Text>{l('definitions')}: {number.format(summary.definitions.reduce((n, item) => n + item.count, 0))}</Text>
            <Text>{l('runs')}: {number.format(summary.runs.reduce((n, item) => n + item.count, 0))}</Text>
            <Text>{l('calls')}: {number.format(summary.runs.reduce((n, item) => n + item.calls, 0))}</Text>
            <Text>{l('byType')}</Text>
            {summary.definitions.map(item => <Text key={item.kind}>
              {knownKinds.includes(item.kind) ? p(item.kind) : l('unknown')}: {number.format(item.count)} · {l('shared')}: {number.format(item.shared)}
            </Text>)}
            <Text>{l('byStatus')}</Text>
            {summary.runs.map(item => <Text key={item.status}>
              {l(knownStatuses.includes(item.status) ? item.status : 'unknown')}: {number.format(item.count)}
            </Text>)}
          </VStack></Card>
          <Card><VStack gap={3}>
            <Heading level={2}>{l('jobs')}</Heading>
            <Text>{l('active')}: {number.format(summary.jobs.enabled)} · {l('paused')}: {number.format(summary.jobs.paused)}</Text>
            {page.jobs.length ? <>
              <div className='worker-admin-desktop'><Table data={page.jobs} idKey='id' density='compact' columns={[
                { key:'worker_name', header:l('worker'), renderCell:jobName },
                { key:'kind', header:p('kind'), renderCell: job => <Text>{l(job.kind === 'webhook' ? 'webhook' : 'schedule')}</Text> },
                { key:'enabled', header:l('status'), renderCell: job => <Text>{jobStatus(job)}</Text> },
                { key:'id', header:l('manage'), renderCell:jobAction },
              ]} /></div>
              <div className='worker-admin-mobile'><VStack gap={3}>
                {page.jobs.map(job => <div className='worker-admin-job' key={job.id}><VStack gap={2}>
                  {jobName(job)}
                  <Text>{l(job.kind === 'webhook' ? 'webhook' : 'schedule')} · {jobStatus(job)}</Text>
                  {jobAction(job)}
                </VStack></div>)}
              </VStack></div>
            </> : <Text>{l('noJobs')}</Text>}
            <HStack gap={2} className='worker-admin-pagination'>
              <Button label={l('previous')} isDisabled={!cursors.length} onClick={() => setCursors(items => items.slice(0, -1))} />
              <Button label={l('next')} isDisabled={!page.next} onClick={() => { if (page.next) setCursors(items => [...items, page.next!]); }} />
              <Button label={p('reload')} onClick={() => setRevision(n => n + 1)} />
            </HStack>
          </VStack></Card>
        </>}
        <AlertDialog isOpen={!!selected} onOpenChange={open => { if (!open && !pending) setSelected(undefined); }}
          title={l(selected?.admin_paused ? 'releaseTitle' : 'pauseTitle')}
          description={l(selected?.admin_paused ? 'releaseNotice' : 'pauseNotice') + (actionError ? ' ' + l('actionError') : '')}
          cancelLabel={p('cancel')} actionLabel={l('confirm')} isActionLoading={pending} onAction={() => void change()} />
        <AlertDialog isOpen={policyChange !== undefined} onOpenChange={open => { if (!open && !pending) setPolicyChange(undefined); }}
          title={l(policyChange ? 'enableTitle' : 'disableTitle')}
          description={l(policyChange ? 'enableNotice' : 'disableNotice') + (actionError ? ' ' + l('actionError') : '')}
          cancelLabel={p('cancel')} actionLabel={l('confirm')} isActionLoading={pending} onAction={() => void changePolicy()} />
      </VStack>
    </LayoutContent>} />
  </main>;
}
