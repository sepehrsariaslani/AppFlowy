import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

import { WorkerPropertyMapping, type WorkerProperty } from './WorkerPropertyMapping';
import { WorkerResourcePicker } from './WorkerResourcePicker';

import type { WorkerKind, WorkerPlacement } from './WorkerFrame';

type Definition = {
  id: string; name: string; kind: string; current_version: number;
  manifest: { databases: Record<string, 'read' | 'write'>; pages?: Record<string, 'read' | 'write'>;
    properties?: Record<string,Record<string,WorkerProperty>>; placements?: WorkerPlacement[] };
};
const defaultPlacement = { customBlock:'block',customView:'view',customPage:'page' } as const;

function pickerErrorKey(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';

  if (['worker_denied','access_denied','PERMISSION_DENIED'].includes(code)) return 'workerPlatform.permissionUnavailable';
  if (['worker_missing','RESOURCE_NOT_FOUND'].includes(code)) return 'workerPlatform.componentUnavailable';
  if (['invalid_id'].includes(code)) return 'workerPlatform.resourceUnavailable';
  if (code === 'invalid_worker') return 'workerPlatform.invalidComponent';
  if (code === 'worker_runner_unavailable') return 'workerPlatform.runnerUnavailable';
  if (code === 'worker_conflict') return 'workerPlatform.versionConflict';
  if (code === 'session_expired') return 'workerPlatform.sessionExpired';
  return 'workerPlatform.unavailable';
}

export function WorkerPicker({ open, onClose, workspaceId, kind, placement = defaultPlacement[kind], targetType, targetId, onCreated }: {
  open: boolean; onClose: () => void; workspaceId: string; kind: WorkerKind;
  placement?: WorkerPlacement;
  targetType: 'page' | 'database'; targetId: string; onCreated: (id: string, name: string) => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const [definitions, setDefinitions] = useState<Definition[]>([]);
  const [selected, setSelected] = useState('');
  const [bindings, setBindings] = useState<Record<string, string>>({});
  const [pages,setPages] = useState<Record<string,string>>({});
  const [properties,setProperties] = useState<Record<string,Record<string,string>>>({});
  const [busy, setBusy] = useState(false);
  const [loadingDefinitions,setLoadingDefinitions] = useState(false);
  const [definitionsError,setDefinitionsError] = useState(false);
  const [submitError,setSubmitError] = useState<string | null>(null);
  const generation = useRef(0);
  const item = definitions.find(d => d.id === selected);

  const loadDefinitions = useCallback(async (current: number, isCurrent = () => current === generation.current) => {
    setLoadingDefinitions(true);
    setDefinitionsError(false);
    setSubmitError(null);
    try {
      const rows = await agentApi<Definition[]>(workspaceId, 'workers/definitions');

      if (isCurrent()) setDefinitions(rows.filter(d => d.manifest.placements
        ? d.manifest.placements.includes(placement) : defaultPlacement[d.kind as WorkerKind] === placement));
    } catch {
      if (isCurrent()) setDefinitionsError(true);
    } finally {
      if (isCurrent()) setLoadingDefinitions(false);
    }
  },[placement,workspaceId]);

  useEffect(() => {
    const current = ++generation.current;
    let active = true;

    if (!open) return;
    setDefinitions([]); setSelected(''); setBindings({}); setPages({}); setProperties({}); setSubmitError(null); setBusy(false);
    void loadDefinitions(current,() => active && current === generation.current);
    return () => { active = false; };
  }, [open, loadDefinitions]);

  useEffect(() => {
    if (selected && !definitions.some(definition => definition.id === selected)) {
      setSelected(''); setBindings({}); setPages({}); setProperties({}); setSubmitError(null);
    }
  }, [definitions,selected]);

  const retryDefinitions = () => {
    const current = ++generation.current;

    void loadDefinitions(current);
  };

  useEffect(() => {
    if (!open) return;
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      const current = ++generation.current;

      void loadDefinitions(current);
    };

    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [loadDefinitions, open]);

  const openStudio = () => {
    const url = new URL('/app/' + encodeURIComponent(workspaceId), window.location.origin);

    url.searchParams.set('agents', 'agents');
    url.searchParams.set('workerStudio', '1');
    const studio = window.open(url.toString(), '_blank', 'noopener,noreferrer');

    if (!studio) window.location.assign(url.toString());
  };

  const choose = (id: string) => {
    const def = definitions.find(d => d.id === id);
    const names = Object.keys(def?.manifest.databases ?? {});

    setSelected(id); setSubmitError(null);
    setBindings(Object.fromEntries(names.map(name => [name, targetType === 'database' && names.length === 1 ? targetId : ''])));
    setPages(Object.fromEntries(Object.keys(def?.manifest.pages ?? {}).map(name => [name,''])));
    setProperties(Object.fromEntries(Object.keys(def?.manifest.properties ?? {}).map(name => [name,{}])));
  };

  const ready = item && Object.entries(bindings).every(([,value]) => !!value) &&
    Object.values(pages).every(Boolean) && Object.entries(item.manifest.properties ?? {}).every(([name,fields]) =>
      Object.keys(fields).every(key => !!properties[name]?.[key]) &&
      new Set(Object.values(properties[name] ?? {})).size === Object.keys(fields).length);
  const submit = async () => {
    if (!item || busy) return;
    const current = generation.current;

    setBusy(true); setSubmitError(null);
    try {
      const result = await agentApi<{ id: string }>(workspaceId, 'workers/instances', 'POST', {
        workerId: item.id, version: item.current_version, targetType, targetId, placement, bindings,
        configuration:{ pages,properties },
      });

      if (current !== generation.current) return;
      await onCreated(result.id, item.name);
      if (current === generation.current) onClose();
    } catch (error) { if (current === generation.current) setSubmitError(pickerErrorKey(error)); }
    finally { if (current === generation.current) setBusy(false); }
  };

  return <Dialog open={open} onOpenChange={value => { if (!value && !busy) onClose(); }}>
    <DialogContent className='max-h-[85dvh] overflow-y-auto'>
      <DialogTitle>{t('workerPlatform.choose')}</DialogTitle>
      <DialogDescription>{t('workerPlatform.consent')}</DialogDescription>
      {loadingDefinitions && <p role='status' className='text-sm text-text-secondary'>{t('workerPlatform.loadingDefinitions')}</p>}
      {definitionsError && <div className='flex flex-wrap items-center justify-between gap-2' role='alert'>
        <p className='text-sm text-text-error'>{t('workerPlatform.definitionsUnavailable')}</p>
        <Button type='button' size='sm' variant='ghost' onClick={retryDefinitions}>{t('workerPlatform.retry')}</Button>
      </div>}
      {!loadingDefinitions && !definitionsError && definitions.length === 0 && <div className='flex flex-col items-start gap-2'>
        <p className='text-sm text-text-secondary'>{t('workerPlatform.noDefinitions')}</p>
        <Button type='button' size='sm' variant='outline' onClick={openStudio}>{t('workerPlatform.openStudio')}</Button>
      </div>}
      <label className='flex flex-col gap-1 text-sm'>
        {t('workerPlatform.component')}
        <select value={selected} onChange={e => choose(e.target.value)} disabled={busy || loadingDefinitions || definitionsError || definitions.length === 0}
          className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'>
          <option value=''>{t('workerPlatform.select')}</option>
          {definitions.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      {item && Object.entries(item.manifest.databases).map(([name, access]) => <div key={name} className='flex flex-col gap-1 text-sm'>
        <span>{name} · {t('workerPlatform.' + access)}</span>
        <WorkerResourcePicker workspaceId={workspaceId} type='database' value={bindings[name] ?? ''} disabled={busy}
          onChange={value => {
            setBindings(previous => ({ ...previous,[name]:value }));
            setProperties(previous => ({ ...previous,[name]:{} }));
          }} />
        {bindings[name] && item.manifest.properties?.[name] && <WorkerPropertyMapping key={bindings[name]}
          workspaceId={workspaceId} databaseId={bindings[name]} properties={item.manifest.properties[name]}
          value={properties[name] ?? {}} onChange={mapping => setProperties(previous => ({ ...previous,[name]:mapping }))} />}
      </div>)}
      {item && Object.entries(item.manifest.pages ?? {}).map(([name,access]) => <div key={name} className='flex flex-col gap-1 text-sm'>
        <span>{name} · {t('workerPlatform.' + access)}</span>
        <WorkerResourcePicker workspaceId={workspaceId} type='page' value={pages[name] ?? ''} disabled={busy}
          onChange={value => setPages(previous => ({ ...previous,[name]:value }))} />
      </div>)}
      {submitError && <p role='alert' className='text-sm text-text-error'>{t(submitError)}</p>}
      <div className='flex justify-end gap-2'>
        <Button type='button' variant='ghost' disabled={busy} onClick={onClose}>{t('workerPlatform.cancel')}</Button>
        <Button type='button' disabled={!ready || busy} onClick={() => void submit()}>
          {t('workerPlatform.add')}
        </Button>
      </div>
    </DialogContent>
  </Dialog>;
}
