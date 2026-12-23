import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';

export type WorkerProperty = { name: string; type: string };
type Field = { id: string; name: string; field_type: string };
const fieldTypes: Record<string,string> = {
  text:'text',richtext:'text',number:'number',date:'date',datetime:'date',
  select:'select',singleselect:'select',multiselect:'multi_select',checkbox:'checkbox',url:'url',
};
const fieldType = (type: string) => fieldTypes[type.toLowerCase().replace(/[_\s]/g,'')];
const fieldName = (name: string) => name.trim().toLocaleLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک').replace(/\s+/g,' ');
const sameType = (a: string,b: string) => Boolean(fieldType(a) && fieldType(a) === fieldType(b)) || a.toLowerCase() === b.toLowerCase();

export function WorkerPropertyMapping({ workspaceId, databaseId, pageId, properties, value, disabled, onChange }: {
  workspaceId: string; databaseId: string; properties: Record<string,WorkerProperty>;
  pageId?: string;
  value: Record<string,string>; disabled?: boolean; onChange: (mapping: Record<string,string>) => void;
}) {
  const { t } = useTranslation();
  const [fields,setFields] = useState<Field[]>([]);
  const [failed,setFailed] = useState(false);
  const [loaded,setLoaded] = useState(false);
  const [confirm,setConfirm] = useState<string>();
  const [creating,setCreating] = useState(false);
  const [revision,setRevision] = useState(0);
  const change = useRef(onChange);
  const current = useRef(value);

  change.current = onChange;
  current.current = value;

  useEffect(() => {
    const controller = new AbortController();

    setFields([]); setFailed(false); setLoaded(false);
    void agentApi<Field[]>(workspaceId,'workers/catalog/database/' + databaseId,'GET',undefined,controller.signal).then(items => {
      if (controller.signal.aborted) return;
      setFields(items); setLoaded(true);
      const next = { ...current.current };

      for (const [key,property] of Object.entries(properties)) {
        const matches = items.filter(item => fieldName(item.name) === fieldName(property.name) &&
          sameType(item.field_type,property.type) && !Object.values(next).includes(item.id));
        const field = matches.length === 1 ? matches[0] : undefined;

        if (!next[key] && field) next[key] = field.id;
      }

      change.current(next);
    },() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [workspaceId,databaseId,properties,revision]);

  const create = async (key: string) => {
    const property = properties[key], type = property && fieldType(property.type);
    if (!pageId || !property || !type || creating || disabled) return;
    setCreating(true); setFailed(false);
    try {
      const field = await agentApi<Field>(workspaceId,'component-fields/' + databaseId,'POST',
        {pageId,name:property.name,type,confirm:true});
      setFields(previous => [...previous.filter(item => item.id !== field.id),field]);
      change.current({ ...current.current,[key]:field.id });
      setConfirm(undefined);
    } catch { setFailed(true); }
    finally { setCreating(false); }
  };
  const missing=Object.entries(properties).filter(([key,property])=>!value[key] && fieldType(property.type) &&
    !fields.some(field=>fieldName(field.name)===fieldName(property.name)));
  const createMissing=async () => {
    if (!pageId || !loaded || disabled || creating || !missing.length ||
        !window.confirm(t('workerRecovery.createFieldsConfirm',{names:missing.map(([,p])=>p.name).join('، ')}))) return;
    setCreating(true);setFailed(false);
    const next={...current.current};
    try {
      for (const [key,property] of missing) {
        const field=await agentApi<Field>(workspaceId,'component-fields/' + databaseId,'POST',
          {pageId,name:property.name,type:fieldType(property.type),confirm:true});
        next[key]=field.id;
        setFields(previous=>[...previous.filter(item=>item.id!==field.id),field]);
        change.current({...next});
      }
    } catch {setFailed(true);}
    finally {setCreating(false);}
  };
  return <div className='flex flex-col gap-2'>
    {pageId && loaded && missing.length>1 && <Button type='button' size='sm' variant='outline' className='self-start'
      disabled={disabled || creating} onClick={()=>void createMissing()}>{t('workerRecovery.createFields')}</Button>}
    {Object.entries(properties).map(([key,property]) => <div key={key} className='flex flex-col gap-1 text-sm'>
      <label className='flex flex-col gap-1'><span>{property.name}</span>
      <select value={value[key] ?? ''} disabled={disabled || creating} onChange={event => onChange({ ...value,[key]:event.target.value })}
        className='min-h-10 rounded-md border border-border-primary bg-surface-primary px-2 text-text-primary'>
        <option value=''>{t('workerPlatform.select')}</option>
        {fields.filter(field => sameType(field.field_type,property.type))
          .map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
      </select></label>
      {pageId && loaded && missing.length<=1 && !value[key] && fieldType(property.type) &&
        !fields.some(field => fieldName(field.name) === fieldName(property.name)) && (
        confirm === key ? <div className='flex flex-wrap gap-2'>
          <span className='w-full text-text-secondary'>{t('componentBuilder.createFieldNotice',{name:property.name})}</span>
          <Button type='button' size='sm' disabled={disabled || creating} onClick={() => void create(key)}>{t('button.confirm')}</Button>
          <Button type='button' size='sm' variant='ghost' disabled={creating} onClick={() => setConfirm(undefined)}>{t('workerPlatform.cancel')}</Button>
        </div> : <Button type='button' size='sm' variant='outline' className='self-start' disabled={disabled || creating}
          onClick={() => setConfirm(key)}>{t('componentBuilder.createField')}</Button>
      )}
    </div>)}
    {failed && <div role='alert' className='flex flex-wrap items-center gap-2'>
      <span className='text-xs text-text-error'>{t('workerPlatform.unavailable')}</span>
      <Button type='button' size='sm' variant='ghost' onClick={() => setRevision(n => n+1)}>{t('workerPlatform.retry')}</Button>
    </div>}
  </div>;
}
