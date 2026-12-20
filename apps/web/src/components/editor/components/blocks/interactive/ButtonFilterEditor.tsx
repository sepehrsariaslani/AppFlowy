import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';

type Field = { id: string; name: string; field_type: string };
type Condition = { field_id: string; operator: string; value?: string | number | boolean };
type Filter = { operator: 'and' | 'or'; conditions: Condition[] };
const common = ['equals', 'not_equals', 'is_empty', 'is_not_empty'];
const numeric = [...common, 'gt', 'gte', 'lt', 'lte'];
const text = [...common, 'contains', 'not_contains'];

function readFilter(value: string): Filter {
  try {
    const parsed = JSON.parse(value);
    if (parsed && ['and', 'or'].includes(parsed.operator) && Array.isArray(parsed.conditions) &&
        parsed.conditions.length <= 20 && parsed.conditions.every((c: Condition) =>
          c && typeof c.field_id === 'string' && typeof c.operator === 'string')) return parsed as Filter;
  } catch { /* Start with an empty filter. */ }
  return { operator: 'and', conditions: [] };
}

export function ButtonFilterEditor({ workspace, databaseId, value, onChange }: {
  workspace: string; databaseId?: string; value: string; onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [fields, setFields] = useState<Field[]>([]);
  const [failed, setFailed] = useState(false);
  const filter = readFilter(value);
  useEffect(() => {
    let active = true;
    setFields([]); setFailed(false);
    if (databaseId) agentApi<{ fields: Field[] }>(workspace, 'block-actions', 'POST', {
      type: 'database_fields', args: { database_id: databaseId },
    }).then(result => { if (active) setFields(result.fields.filter(field =>
      ['richtext', 'text', 'number', 'checkbox', 'url', 'singleselect', 'multiselect'].includes(String(field.field_type).toLowerCase()))); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [workspace, databaseId]);
  const save = (next: Filter) => onChange(JSON.stringify(next));
  const change = (index: number, patch: Partial<Condition>) =>
    save({ ...filter, conditions: filter.conditions.map((c, i) => i === index ? { ...c, ...patch } : c) });
  return <div className='flex flex-col gap-2'>
    <span className='text-sm text-text-secondary'>{t('interactiveButtonExtras.filterHelp')}</span>
    <select value={filter.operator} aria-label={t('interactiveButtonExtras.filterLogic')}
      onChange={event => save({ ...filter, operator: event.target.value as Filter['operator'] })}
      className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
      {(['and', 'or'] as const).map(op => <option key={op} value={op}>{t('interactiveButtonExtras.' + op)}</option>)}
    </select>
    {filter.conditions.map((condition, index) => {
      const field = fields.find(f => f.id === condition.field_id);
      const type = String(field?.field_type).toLowerCase();
      const operators = type === 'number' ? numeric : ['checkbox', 'singleselect', 'multiselect'].includes(type) ? common : text;
      return <div key={index} className='flex flex-wrap gap-1 rounded border border-border-primary p-2'>
        <select value={condition.field_id} aria-label={t('interactiveButtonExtras.filterField')}
          onChange={event => change(index, { field_id: event.target.value, operator: 'equals', value: '' })}
          className='rounded border border-border-primary bg-surface-primary p-1 text-text-primary'>
          <option value=''>{t('interactiveBlocks.select')}</option>
          {condition.field_id && !field && <option value={condition.field_id}>{condition.field_id}</option>}
          {fields.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <select value={condition.operator} aria-label={t('interactiveButtonExtras.filterOperator')}
          onChange={event => change(index, { operator: event.target.value })}
          className='rounded border border-border-primary bg-surface-primary p-1 text-text-primary'>
          {operators.map(op => <option key={op} value={op}>{t('interactiveButtonExtras.op_' + op)}</option>)}
        </select>
        {!['is_empty', 'is_not_empty'].includes(condition.operator) && (type === 'checkbox'
          ? <select aria-label={t('interactiveButtonExtras.filterValue')} value={String(condition.value ?? false)}
              onChange={event => change(index, { value: event.target.value === 'true' })}
              className='rounded border border-border-primary bg-surface-primary p-1 text-text-primary'>
              <option value='true'>{t('interactiveButtonExtras.checked')}</option><option value='false'>{t('interactiveButtonExtras.unchecked')}</option>
            </select>
          : <input aria-label={t('interactiveButtonExtras.filterValue')} value={String(condition.value ?? '')}
              inputMode={type === 'number' ? 'decimal' : 'text'}
              onChange={event => change(index, { value: event.target.value })}
              className='rounded border border-border-primary bg-surface-primary p-1 text-text-primary' />)}
        <Button type='button' variant='ghost' size='sm' onClick={() =>
          save({ ...filter, conditions: filter.conditions.filter((_, i) => i !== index) })}>{t('interactiveBlocks.remove')}</Button>
      </div>;
    })}
    <Button type='button' variant='outline' size='sm' disabled={!fields.length || filter.conditions.length >= 20}
      onClick={() => save({ ...filter, conditions: [...filter.conditions, { field_id: '', operator: 'equals', value: '' }] })}>
      {t('interactiveButtonExtras.addCondition')}
    </Button>
    {failed && <span role='alert'>{t('interactiveBlocks.unavailable')}</span>}
  </div>;
}
