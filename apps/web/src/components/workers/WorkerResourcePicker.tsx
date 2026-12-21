import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Input } from '@/components/ui/input';

type Resource = { id: string; name: string };

export function WorkerResourcePicker({ workspaceId, type, value, disabled, onChange }: {
  workspaceId: string; type: 'database' | 'page'; value: string; disabled?: boolean; onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [query,setQuery] = useState('');
  const [items,setItems] = useState<Resource[]>([]);
  const [status,setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();

    setStatus('loading');
    const timer = setTimeout(() => {
      void agentApi<Resource[]>(workspaceId,'workers/catalog','POST',{type,query},controller.signal).then(result => {
        if (!controller.signal.aborted) { setItems(result); setStatus('ready'); }
      },() => { if (!controller.signal.aborted) setStatus('error'); });
    },250);

    return () => { clearTimeout(timer); controller.abort(); };
  }, [workspaceId,type,query]);
  return <div className='flex flex-col gap-1'>
    <Input value={query} disabled={disabled} onChange={event => setQuery(event.target.value)}
      placeholder={t('workerPlatform.searchResource')} aria-label={t('workerPlatform.searchResource')} />
    <select value={value} disabled={disabled || status === 'error'} onChange={event => onChange(event.target.value)}
      aria-label={t(type === 'database' ? 'workerPlatform.database' : 'workerPlatform.page')}
      className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'>
      <option value=''>{t('workerPlatform.select')}</option>
      {value && !items.some(item => item.id === value) && <option value={value}>{value}</option>}
      {items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
    {status === 'loading' && <span role='status' className='text-xs text-text-secondary'>{t('workerPlatform.loading')}</span>}
    {status === 'error' && <span role='alert' className='text-xs text-text-error'>{t('workerPlatform.unavailable')}</span>}
    {status === 'ready' && !items.length && <span className='text-xs text-text-secondary'>{t('workerPlatform.noResources')}</span>}
  </div>;
}
