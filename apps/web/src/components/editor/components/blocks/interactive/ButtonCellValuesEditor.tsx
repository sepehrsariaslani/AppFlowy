import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';

import { parseCells } from './button-data';

type Field = { id: string; name: string; field_type: string; type_option?: unknown };
type Schema = { fields: Field[] };

function options(field: Field): Array<{ id: string; name: string }> {
  try {
    let value = field.type_option as { content?: unknown; options?: unknown } | undefined;

    if (typeof value?.content === 'string') value = JSON.parse(value.content);
    return Array.isArray(value?.options) ? value.options.filter(option =>
      typeof option?.id === 'string' && typeof option?.name === 'string') : [];
  } catch { return []; }
}

function simpleType(field: Field) {
  return String(field.field_type).toLowerCase();
}

/** Edits common values by name. The JSON view also supports complex field values. */
export function ButtonCellValuesEditor({ workspace, databaseId, value, onChange }: {
  workspace: string; databaseId?: string; value: string; onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [fields, setFields] = useState<Field[]>([]);
  const [failed, setFailed] = useState(false);
  const [raw, setRaw] = useState(false);
  const [selected, setSelected] = useState('');

  useEffect(() => {
    let active = true;

    setFields([]); setFailed(false); setSelected('');
    if (databaseId) agentApi<Schema>(workspace, 'block-actions', 'POST', {
      type: 'database_fields', args: { database_id: databaseId },
    }).then(result => { if (active) setFields(Array.isArray(result.fields) ? result.fields : []); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [workspace, databaseId]);

  let cells: Record<string, unknown> | undefined;

  try { cells = parseCells(value); } catch { /* The raw editor can contain an unfinished JSON value. */ }
  const update = (id: string, next: unknown, remove = false) => {
    if (!cells) return;
    const updated = { ...cells, ...(!remove ? { [id]: next } : {}) };

    if (remove) delete updated[id];
    onChange(JSON.stringify(updated));
  };
  const supported = fields.filter(field => ['richtext', 'text', 'number', 'checkbox', 'url', 'datetime', 'date', 'singleselect', 'multiselect'].includes(simpleType(field)));

  return <div className='flex flex-col gap-2'>
    <div className='flex flex-wrap items-center justify-between gap-1'>
      <span className='text-sm text-text-secondary'>{t('interactiveTabs.propertyValues')}</span>
      <Button type='button' variant='ghost' size='sm' onClick={() => setRaw(!raw)}>
        {t(raw ? 'interactiveTabs.fieldView' : 'interactiveTabs.jsonView')}
      </Button>
    </div>
    {raw || !cells ? <textarea value={value} dir='ltr' aria-label={t('interactiveTabs.jsonView')}
      onChange={event => onChange(event.target.value)}
      className='min-h-20 rounded border border-border-primary bg-surface-primary p-2 text-text-primary' /> : <>
      {Object.entries(cells).map(([id, cell]) => {
        const field = fields.find(item => item.id === id);
        const type = field && simpleType(field);
        const choices = field ? options(field) : [];
        const label = field?.name || id;

        return <div key={id} className='flex flex-col gap-1 rounded border border-border-primary p-2'>
          <div className='flex items-center justify-between'>
            <span className='text-sm text-text-secondary'>{label}</span>
            <Button type='button' variant='ghost' size='sm' onClick={() => update(id, undefined, true)}>{t('interactiveBlocks.remove')}</Button>
          </div>
          {type === 'checkbox' ? <input type='checkbox' checked={cell === true} aria-label={label}
            onChange={event => update(id, event.target.checked)} /> :
            type === 'singleselect' && choices.length ? <select value={typeof cell === 'string' ? cell : (cell as { id?: string })?.id || ''}
              aria-label={label} onChange={event => update(id, { id: event.target.value })}
              className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
              <option value=''>{t('interactiveBlocks.select')}</option>
              {choices.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select> :
              type === 'multiselect' && choices.length ? <select multiple
                value={Array.isArray(cell) ? cell.map(item => typeof item === 'string' ? item : item?.id).filter(Boolean) : []}
                aria-label={label} onChange={event => update(id, Array.from(event.target.selectedOptions).map(option => ({ id: option.value })))}
                className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
                {choices.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
              </select> :
              ['richtext', 'text', 'number', 'url', 'datetime', 'date'].includes(type || '') ?
                <input aria-label={label} type={type === 'number' ? 'number' : 'text'} value={typeof cell === 'string' || typeof cell === 'number' ? cell : ''}
                  onChange={event => update(id, type === 'number' ? Number(event.target.value) : event.target.value)}
                  className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary' /> :
                <span className='text-xs text-text-secondary'>{t('interactiveTabs.complexValues')}</span>}
        </div>;
      })}
      {supported.some(field => !Object.hasOwn(cells!, field.id)) && <select value={selected} aria-label={t('interactiveTabs.addField')}
        onChange={event => {
          const field = supported.find(item => item.id === event.target.value);
          if (!field) return;
          const type = simpleType(field), first = options(field)[0]?.id || '';
          const initial = type === 'checkbox' ? false : type === 'number' ? 0 : type === 'multiselect' ? [] : type === 'singleselect' ? { id: first } : '';
          update(field.id, initial); setSelected('');
        }} className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
        <option value=''>{t('interactiveTabs.addField')}</option>
        {supported.filter(field => !Object.hasOwn(cells!, field.id)).map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
      </select>}
    </>}
    {failed && <span role='alert' className='text-sm text-text-error'>{t('interactiveBlocks.unavailable')}</span>}
  </div>;
}
