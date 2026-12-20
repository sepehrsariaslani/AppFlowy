import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { agentApi, type Agent, type Connection } from '@/components/app/agents/api';
import { Button } from '@/components/ui/button';

import { ButtonFilterEditor } from './ButtonFilterEditor';
import { ButtonTextField, type ButtonMention } from './ButtonTextField';
import { ButtonCellValuesEditor } from './ButtonCellValuesEditor';
import { ACTION_FIELDS, ACTION_TYPES, ButtonAction, ButtonActionType } from './button-data';

type Choice = { id: string; label: string };
type Resource = 'pages' | 'forms' | 'databases' | 'rows' | 'members' | 'agents' | 'mail' | 'slack' | 'integrations' | 'integrationTools';

async function choices(workspace: string, resource: Resource, databaseId?: string, query = ''): Promise<Choice[]> {
  const request = <T,>(type: string, args: Record<string, string>) =>
    agentApi<T>(workspace, 'block-actions', 'POST', { type, args });

  if (resource === 'agents') return (await agentApi<Agent[]>(workspace, 'objects/agent'))
    .map(item => ({ id: item.id, label: item.data.name }));
  if (resource === 'slack') {
    const status = await agentApi<{ connections: Connection[] }>(workspace, 'status');
    return status.connections.filter(item => item.data.provider === 'slack')
      .map(item => ({ id: item.id, label: item.data.name }));
  }
  if (resource === 'mail') {
    const result = await agentApi<{ accounts: Array<{ id: string; data: { name?: string } }> }>(workspace, 'mail/accounts');

    return result.accounts.map(item => ({ id: item.id, label: item.data.name || item.id }));
  }

  if (resource === 'integrations') return await request<Choice[]>('list_integrations', {});
  if (resource === 'integrationTools') {
    if (!databaseId) return [];
    return (await request<Array<{ name: string }>>('integration_tools', { integration_id: databaseId }))
      .map(item => ({ id: item.name, label: item.name }));
  }

  if (resource === 'members') return (await request<Array<{ user_id: string; name: string }>>('list_members', {}))
    .map(item => ({ id: item.user_id, label: item.name || item.user_id }));
  if (resource === 'rows') {
    if (!databaseId) return [];
    const result = await request<{ rows: Array<{ id: string; cells?: Record<string, unknown> }> }>('list_rows', { database_id: databaseId, query });

    return result.rows.map(item => ({ id: item.id, label: Object.values(item.cells || {}).find(v => typeof v === 'string') as string || item.id }));
  }

  const result = resource === 'pages' || resource === 'forms'
    ? await request<Array<{ id: string; name: string }>>(resource === 'forms' ? 'search_forms' : 'search_pages', { query })
    : await request<Array<{ id: string; name: string }>>('list_databases', {});

  return result.map(item => ({ id: item.id, label: item.name || item.id }));
}

function ResourcePicker({ workspace, resource, databaseId, value, onChange, label, multiple = false, pageReferences = false }: {
  workspace: string; resource: Resource; databaseId?: string; value: string; onChange: (value: string) => void; label: string; multiple?: boolean; pageReferences?: boolean;
}) {
  const { t } = useTranslation();
  const [items, setItems] = useState<Choice[]>([]);
  const [known, setKnown] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const remoteSearch = ['pages', 'forms', 'rows'].includes(resource);

  useEffect(() => {
    let active = true;

    setFailed(false);
    const timer = setTimeout(() => {
      choices(workspace, resource, databaseId, remoteSearch ? query : '').then(result => {
        if (!active) return;
        setItems(result);
        setKnown(previous => ({ ...previous, ...Object.fromEntries(result.map(item => [item.id, item.label])) }));
      }).catch(() => { if (active) { setItems([]); setFailed(true); } });
    }, remoteSearch ? 250 : 0);

    return () => { active = false; clearTimeout(timer); };
  }, [workspace, resource, databaseId, query, remoteSearch]);
  const filtered = remoteSearch ? items : items.filter(item => item.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const selected = value ? value.split(',') : [];

  return <div className='flex flex-col gap-1'>
    <span className='text-sm text-text-secondary'>{label}</span>
    <input value={query} onChange={event => setQuery(event.target.value)} placeholder={t('interactiveBlocks.search')}
      aria-label={t('interactiveBlocks.search')} className='rounded border border-border-primary bg-surface-primary px-2 py-1 text-text-primary' />
    {multiple ? <div role='group' aria-label={label} className='max-h-40 overflow-auto rounded border border-border-primary p-2'>
      {[...selected.filter(id => !filtered.some(item => item.id === id)).map(id => ({ id, label: known[id] || id })), ...filtered].map(item =>
        <label key={item.id} className='flex items-center gap-2 py-1 text-sm text-text-primary'>
          <input type='checkbox' checked={selected.includes(item.id)} disabled={resource === 'members' && selected.length >= 20 && !selected.includes(item.id)} onChange={event =>
            onChange((event.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id)).join(','))} />
          {item.label}
        </label>)}
    </div> : <select value={value} onChange={event => onChange(event.target.value)} aria-label={label}
      className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
      <option value=''>{t('interactiveBlocks.select')}</option>
      {pageReferences && <>
        <option value='{{page_id}}'>{t('interactiveButtonExtras.mention_page_id')}</option>
        <option value='{{created_page_id}}'>{t('interactiveButtonExtras.mention_created_page_id')}</option>
      </>}
      {value && !(pageReferences && ['{{page_id}}', '{{created_page_id}}'].includes(value)) &&
        !filtered.some(item => item.id === value) && <option value={value}>{known[value] || value}</option>}
      {filtered.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>}
    {failed && <span role='alert' className='text-sm text-text-error'>{t('interactiveBlocks.unavailable')}</span>}
  </div>;
}

function ActionEditor({ action, workspace, rowDatabaseId, rowMode, rowFields, mentions, update }: {
  action: ButtonAction; workspace: string; rowDatabaseId?: string; rowMode: boolean;
  rowFields: Array<{ id: string; name: string; field_type?: string }>; mentions: ButtonMention[]; update: (action: ButtonAction) => void
}) {
  const { t } = useTranslation();

  if (action.type === 'unsupported') return <p role='alert'>{t('interactiveBlocks.unsupported')}</p>;
  const set = (key: string, value: string) => update({ ...action, [key]: value,
    ...(key === 'database_id' ? { row_ids: '', filter_json: '{"operator":"and","conditions":[]}', cells_json: '{}' } : {}),
    ...(key === 'connection_id' && action.type === 'send_slack' ? { channel: '' } : {}),
    ...(key === 'integration_id' ? { tool_name: '', arguments_json: '' } : {}) });
  const resources: Record<string, Resource> = { database_id: 'databases', row_ids: 'rows', page_id: action.type === 'open_form' ? 'forms' : 'pages',
    user_id: 'members', agent_id: 'agents', connection_id: action.type === 'send_slack' ? 'slack' : 'mail', integration_id: 'integrations', tool_name: 'integrationTools' };

  return <div className='flex flex-col gap-2'>
    {action.type === 'send_webhook' && <WebhookOrigins workspace={workspace} />}
    {action.type === 'define_variables' && action.mode === 'formula' &&
      <p className='text-xs text-text-secondary'>{t('interactiveButtonExtras.formulaHelp')}</p>}
    {ACTION_FIELDS[action.type].map(field => {
      if (field === 'recipient_mode') {
        if (!rowMode && action.recipient_mode !== 'property') return null;
        return <label key={field} className='flex flex-col gap-1 text-sm text-text-secondary'>
          {t('interactiveButtonExtras.recipientMode')}
          <select value={action.recipient_mode || 'ids'} onChange={event => set(field, event.target.value)}
            className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
            <option value='ids'>{t('interactiveButtonExtras.selectedPeople')}</option>
            {rowMode && <option value='property'>{t('interactiveButtonExtras.peopleProperty')}</option>}
          </select>
        </label>;
      }
      if (field === 'user_id' && action.recipient_mode === 'property') return null;
      if (field === 'person_field_id') {
        if (action.recipient_mode !== 'property') return null;
        const people = rowFields.filter(item => String(item.field_type).toLowerCase() === 'person');
        return <label key={field} className='flex flex-col gap-1 text-sm text-text-secondary'>
          {t('interactiveButtonExtras.peopleProperty')}
          <select value={action.person_field_id || ''} onChange={event => set(field, event.target.value)}
            className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
            <option value=''>{t('interactiveBlocks.select')}</option>
            {people.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>;
      }
      if (field === 'position') {
        if (rowMode) return null;
        return <label key={field} className='flex flex-col gap-1 text-sm text-text-secondary'>
          {t('interactiveButtonExtras.position')}
          <select value={action.position || 'below'} onChange={event => set(field, event.target.value)}
            className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
            {['above','below','top','bottom'].map(pos => <option key={pos} value={pos}>{t('interactiveButtonExtras.' + pos)}</option>)}
          </select>
        </label>;
      }
      if (field === 'mode') {
        const modes = action.type === 'edit_pages' ? ['ids','filter'] : ['text','formula'];
        return <label key={field} className='flex flex-col gap-1 text-sm text-text-secondary'>
          {t('interactiveButtonExtras.mode')}
          <select value={action.mode || modes[0]} onChange={event => set(field, event.target.value)}
            className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
            {modes.map(mode => <option key={mode} value={mode}>{t('interactiveButtonExtras.' + mode)}</option>)}
          </select>
        </label>;
      }
      if (field === 'row_ids' && action.mode === 'filter' || field === 'filter_json' && action.mode !== 'filter') return null;
      if (field === 'filter_json') return <ButtonFilterEditor key={field} workspace={workspace} databaseId={action.database_id}
        value={action.filter_json || '{"operator":"and","conditions":[]}'} onChange={value => set(field, value)} />;
      if (field === 'headers_json') return <div key={field} className='flex flex-col gap-1'>
        <label className='text-sm text-text-secondary'>{t('interactiveButtonExtras.headers')}
          <textarea dir='ltr' value={action.headers_json || '{}'} maxLength={4000} onChange={event => set(field, event.target.value)}
            className='mt-1 block w-full rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />
        </label>
        <span className='text-xs text-text-secondary'>{t('interactiveButtonExtras.webhookHelp')}</span>
      </div>;
      const label = field === 'channel' ? t('interactiveButtonExtras.channel') :
        field === 'connection_id' && action.type === 'send_slack' ? t('interactiveButtonExtras.slackConnection') :
          t('interactiveBlocks.field.' + field);

      if (field === 'cells_json') return <ButtonCellValuesEditor key={field} workspace={workspace}
        databaseId={action.type === 'edit_current_row' ? rowDatabaseId : action.database_id}
        value={action.cells_json || '{}'} onChange={value => set(field, value)} />;
      if (field === 'channel') return <SlackChannelField key={field} workspace={workspace}
        connection={action.connection_id} value={action.channel || ''} onChange={value => set(field, value)} />;
      if (resources[field]) return <ResourcePicker key={field} workspace={workspace} resource={resources[field]}
        databaseId={field === 'tool_name' ? action.integration_id : action.database_id} multiple={field === 'row_ids' || field === 'user_id'}
        pageReferences={field === 'page_id' && action.type !== 'open_form'}
        value={action[field] || ''} label={label} onChange={value => set(field, value)} />;
      const multiline = ['markdown', 'message', 'cells_json', 'arguments_json', 'value'].includes(field);
      if (field !== 'arguments_json') return <ButtonTextField key={field} label={label} value={action[field] || ''}
        multiline={multiline} maxLength={field === 'markdown' ? 100000 : multiline ? 20000 : 500}
        mentions={mentions} onChange={value => set(field, value)} />;
      return <label key={field} className='flex flex-col gap-1 text-sm text-text-secondary'>
        {label}
        {multiline
          ? <textarea value={action[field] || ''} maxLength={field === 'markdown' ? 100000 : 20000}
              dir={field.endsWith('_json') ? 'ltr' : 'auto'} onChange={event => set(field, event.target.value)}
              placeholder={field.endsWith('_json') ? '{}' : undefined}
              className='min-h-16 rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />
          : <input value={action[field] || ''} maxLength={500} dir='auto' onChange={event => set(field, event.target.value)}
              className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />}
      </label>;
    })}
    {action.type === 'run_integration' && action.integration_id && action.tool_name &&
      <IntegrationDetails workspace={workspace} integrationId={action.integration_id} toolName={action.tool_name} />}
  </div>;
}

function SlackChannelField({ workspace, connection, value, onChange }: {
  workspace: string; connection?: string; value: string; onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [channels, setChannels] = useState<Array<{ id: string; label: string }>>([]);
  const [failed, setFailed] = useState(false);
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    let active = true;
    setChannels([]); setFailed(false); setTruncated(false);
    if (connection) agentApi<{ channels: Array<{ id: string; label: string }>; truncated: boolean }>(
      workspace, 'block-actions', 'POST', { type: 'list_slack_channels', args: { connection_id: connection } }
    ).then(result => { if (active) { setChannels(result.channels); setTruncated(result.truncated); } })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [workspace, connection]);
  return <div className='flex flex-col gap-1'>
    <label className='flex flex-col gap-1 text-sm text-text-secondary'>{t('interactiveButtonExtras.channel')}
      <input list={id} dir='ltr' value={value} maxLength={100} onChange={event => onChange(event.target.value)}
        className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />
    </label>
    <datalist id={id}>{channels.map(channel => <option key={channel.id} value={channel.id}>{channel.label}</option>)}</datalist>
    {(failed || truncated) && <span className='text-xs text-text-secondary'>{t(failed ? 'interactiveBlocks.unavailable' : 'interactiveButtonExtras.channelLimit')}</span>}
  </div>;
}

function WebhookOrigins({ workspace }: { workspace: string }) {
  const { t } = useTranslation();
  const [origins, setOrigins] = useState<string[]>();
  useEffect(() => {
    let active = true;
    agentApi<string[]>(workspace, 'block-actions', 'POST', { type: 'webhook_origins', args: {} })
      .then(items => { if (active) setOrigins(items); }).catch(() => { if (active) setOrigins([]); });
    return () => { active = false; };
  }, [workspace]);
  return <p className='text-xs text-text-secondary'>{origins?.length
    ? t('interactiveButtonExtras.allowedOrigins', { origins: origins.join(', ') })
    : t('interactiveButtonExtras.noOrigins')}</p>;
}

function IntegrationDetails({ workspace, integrationId, toolName }: { workspace: string; integrationId: string; toolName: string }) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    setDetail(''); setFailed(false);
    agentApi<Array<{ name: string; description?: string; parameters: unknown }>>(workspace, 'block-actions', 'POST', {
      type: 'integration_tools', args: { integration_id: integrationId },
    }).then(tools => {
      const selected = tools.find(tool => tool.name === toolName);

      if (active && selected) setDetail(JSON.stringify(selected, null, 2));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [workspace, integrationId, toolName]);
  return <details><summary className='cursor-pointer text-sm text-text-secondary'>{t('interactiveBlocks.fields')}</summary>
    {failed && <p role='alert'>{t('interactiveBlocks.unavailable')}</p>}
    {detail && <pre dir='ltr' className='max-h-40 overflow-auto text-xs'>{detail}</pre>}
  </details>;
}

function buttonActionLabel(t: ReturnType<typeof useTranslation>['t'], type: string) {
  return type === 'send_webhook' ? t('interactiveButtonExtras.sendWebhook') :
    type === 'send_slack' ? t('interactiveButtonExtras.sendSlack') : t('interactiveBlocks.action.' + type);
}

export function ButtonActionsEditor({ workspace, actions, onChange, rowMode = false, rowDatabaseId }: {
  workspace: string; actions: ButtonAction[]; onChange: (actions: ButtonAction[]) => void; rowMode?: boolean; rowDatabaseId?: string;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [fields, setFields] = useState<Array<{ id: string; name: string; field_type?: string }>>([]);
  useEffect(() => {
    let active = true;
    setFields([]);
    if (rowDatabaseId) agentApi<{ fields: Array<{ id: string; name: string; field_type?: string }> }>(workspace, 'block-actions', 'POST', {
      type: 'database_fields', args: { database_id: rowDatabaseId },
    }).then(result => { if (active) setFields(result.fields); }).catch(() => {});
    return () => { active = false; };
  }, [workspace, rowDatabaseId]);
  const mentionsFor = (index: number): ButtonMention[] => [
    ...['workspace_id','page_id','user_id','now',
      ...(rowMode ? ['row_id','database_id'] : [])].map(token => ({ token, label: t('interactiveButtonExtras.mention_' + token) })),
    ...fields.map(field => ({ token: 'property:' + field.id, label: field.name })),
    ...actions.slice(0, index).filter(action => action.type === 'define_variables' &&
      /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(action.variable || '')).map(action => ({ token: action.variable, label: action.variable })),
    ...(actions.slice(0, index).some(action => action.type === 'add_page' || action.type === 'create_child_page')
      ? ['created_page_id','created_page_url'].map(token => ({ token, label: t('interactiveButtonExtras.mention_' + token) })) : []),
  ];

  const change = (index: number, action: ButtonAction) => onChange(actions.map((item, i) => i === index ? action : item));
  const move = (index: number, offset: number) => {
    const next = [...actions], target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  return <>
    <p className='text-xs text-text-secondary'>{t(rowMode ? 'interactiveTabs.rowVariableHelp' : 'interactiveBlocks.variableHelp', { name: '{{name}}', row: '{{row_id}}', database: '{{database_id}}' })}</p>
    {actions.map((action, index) => <section key={index + ':' + action.type}
      className='flex flex-col gap-2 rounded-lg border border-border-primary p-3'>
      <div className='flex items-center justify-between gap-1'>
        <span className='font-medium text-text-primary'>{buttonActionLabel(t, action.type)}</span>
        <div className='flex gap-1'>
          <Button type='button' variant='ghost' size='icon-sm' disabled={!index} aria-label={t('interactiveBlocks.moveUp')}
            onClick={() => move(index, -1)}><ArrowUp size={14} /></Button>
          <Button type='button' variant='ghost' size='icon-sm' disabled={index === actions.length - 1} aria-label={t('interactiveBlocks.moveDown')}
            onClick={() => move(index, 1)}><ArrowDown size={14} /></Button>
          <Button type='button' variant='ghost' size='icon-sm' aria-label={t('interactiveBlocks.remove')}
            onClick={() => onChange(actions.filter((_, i) => i !== index))}><Trash2 size={14} /></Button>
        </div>
      </div>
      <ActionEditor action={action} workspace={workspace} rowDatabaseId={rowDatabaseId} rowMode={rowMode} rowFields={fields} mentions={mentionsFor(index)}
        update={value => change(index, value)} />
    </section>)}
    {actions.length < 8 && <>
      <input value={search} onChange={event => setSearch(event.target.value)} placeholder={t('interactiveBlocks.searchActions')}
        aria-label={t('interactiveBlocks.searchActions')}
        className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />
      <div className='grid grid-cols-1 gap-1 sm:grid-cols-2'>
        {ACTION_TYPES.filter(type => (rowMode || type !== 'edit_current_row') && buttonActionLabel(t, type).toLocaleLowerCase().includes(search.toLocaleLowerCase()))
          .map((type: ButtonActionType) => <Button key={type} type='button' variant='ghost' className='justify-start'
            onClick={() => {
              const action: ButtonAction = { type };
              if (type === 'add_page' || type === 'edit_pages' || type === 'edit_current_row') action.cells_json = '{}';
              if (type === 'run_integration') action.arguments_json = '{}';
              if (type === 'send_webhook') action.headers_json = '{}';
              if (type === 'edit_pages') { action.mode = 'ids'; action.filter_json = '{"operator":"and","conditions":[]}'; }
              if (type === 'define_variables') action.mode = 'text';
              onChange([...actions, action]); setSearch('');
            }}>
            <Plus size={14} />{buttonActionLabel(t, type)}
          </Button>)}
      </div>
    </>}
  </>;
}
