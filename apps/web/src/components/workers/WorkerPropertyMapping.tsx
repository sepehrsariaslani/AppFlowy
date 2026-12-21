import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';

export type WorkerProperty = { name: string; type: string };
type Field = { id: string; name: string; field_type: string };

export function WorkerPropertyMapping({ workspaceId, databaseId, properties, value, disabled, onChange }: {
  workspaceId: string; databaseId: string; properties: Record<string,WorkerProperty>;
  value: Record<string,string>; disabled?: boolean; onChange: (mapping: Record<string,string>) => void;
}) {
  const { t } = useTranslation();
  const [fields,setFields] = useState<Field[]>([]);
  const [failed,setFailed] = useState(false);
  const change = useRef(onChange);
  const current = useRef(value);

  change.current = onChange;
  current.current = value;

  useEffect(() => {
    const controller = new AbortController();

    setFields([]); setFailed(false);
    void agentApi<Field[]>(workspaceId,'workers/catalog/database/' + databaseId,'GET',undefined,controller.signal).then(items => {
      if (controller.signal.aborted) return;
      setFields(items);
      const next = { ...current.current };

      for (const [key,property] of Object.entries(properties)) {
        const field = items.find(item => item.name.toLocaleLowerCase() === property.name.toLocaleLowerCase() &&
          item.field_type.toLowerCase() === property.type.toLowerCase() && !Object.values(next).includes(item.id));

        if (!next[key] && field) next[key] = field.id;
      }

      change.current(next);
    },() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [workspaceId,databaseId,properties]);
  return <div className='flex flex-col gap-2'>
    {Object.entries(properties).map(([key,property]) => <label key={key} className='flex flex-col gap-1 text-sm'>
      <span>{property.name} · {key}</span>
      <select value={value[key] ?? ''} disabled={disabled} onChange={event => onChange({ ...value,[key]:event.target.value })}
        className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'>
        <option value=''>{t('workerPlatform.select')}</option>
        {fields.filter(field => field.field_type.toLowerCase() === property.type.toLowerCase())
          .map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
      </select>
    </label>)}
    {failed && <span role='alert' className='text-xs text-text-error'>{t('workerPlatform.unavailable')}</span>}
  </div>;
}
