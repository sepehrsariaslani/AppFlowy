import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import type { WorkerKind } from './WorkerFrame';

type Definition = {
  id: string; name: string; kind: string; current_version: number;
  manifest: { databases: Record<string, 'read' | 'write'> };
};

export function WorkerPicker({ open, onClose, workspaceId, kind, targetType, targetId, onCreated }: {
  open: boolean; onClose: () => void; workspaceId: string; kind: WorkerKind;
  targetType: 'page' | 'database'; targetId: string; onCreated: (id: string, name: string) => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const [definitions, setDefinitions] = useState<Definition[]>([]);
  const [selected, setSelected] = useState('');
  const [bindings, setBindings] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const item = definitions.find(d => d.id === selected);

  useEffect(() => {
    const current = ++generation.current;

    if (!open) return;
    setDefinitions([]); setSelected(''); setBindings({}); setError(false); setBusy(false);
    agentApi<Definition[]>(workspaceId, 'workers/definitions').then(
      rows => { if (current === generation.current) setDefinitions(rows.filter(d => d.kind === kind)); },
      () => { if (current === generation.current) setError(true); }
    );
    return () => { generation.current++; };
  }, [open, workspaceId, kind]);

  const choose = (id: string) => {
    const def = definitions.find(d => d.id === id);
    const names = Object.keys(def?.manifest.databases ?? {});

    setSelected(id); setError(false);
    setBindings(Object.fromEntries(names.map(name => [name, targetType === 'database' && names.length === 1 ? targetId : ''])));
  };
  const submit = async () => {
    if (!item || busy) return;
    const current = generation.current;

    setBusy(true); setError(false);
    try {
      const result = await agentApi<{ id: string }>(workspaceId, 'workers/instances', 'POST', {
        workerId: item.id, version: item.current_version, targetType, targetId, bindings,
      });

      if (current !== generation.current) return;
      await onCreated(result.id, item.name);
      if (current === generation.current) onClose();
    } catch { if (current === generation.current) setError(true); }
    finally { if (current === generation.current) setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={value => { if (!value && !busy) onClose(); }}>
    <DialogContent className='max-h-[85dvh] overflow-y-auto'>
      <DialogTitle>{t('workerPlatform.choose')}</DialogTitle>
      <DialogDescription>{t('workerPlatform.consent')}</DialogDescription>
      {!error && definitions.length === 0 && <p className='text-sm text-text-secondary'>{t('workerPlatform.noDefinitions')}</p>}
      <label className='flex flex-col gap-1 text-sm'>
        {t('workerPlatform.component')}
        <select value={selected} onChange={e => choose(e.target.value)} disabled={busy}
          className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'>
          <option value=''>{t('workerPlatform.select')}</option>
          {definitions.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      {item && Object.entries(item.manifest.databases).map(([name, access]) => <label key={name} className='flex flex-col gap-1 text-sm'>
        <span>{name} · {t('workerPlatform.' + access)}</span>
        <Input dir='ltr' value={bindings[name] ?? ''} disabled={busy} placeholder={t('workerPlatform.databaseId')}
          onChange={e => setBindings(previous => ({ ...previous, [name]: e.target.value.trim() }))} />
      </label>)}
      {error && <p role='alert' className='text-sm text-text-error'>{t('workerPlatform.unavailable')}</p>}
      <div className='flex justify-end gap-2'>
        <Button type='button' variant='ghost' disabled={busy} onClick={onClose}>{t('workerPlatform.cancel')}</Button>
        <Button type='button' disabled={!item || busy || Object.values(bindings).some(v => !v)} onClick={() => void submit()}>
          {t('workerPlatform.add')}
        </Button>
      </div>
    </DialogContent>
  </Dialog>;
}
