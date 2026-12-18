import { ArrowDown, ArrowUp, Check, MousePointerClick, Plus, Settings2, Smile, Trash2, Zap } from 'lucide-react';
import { forwardRef, memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Element } from 'slate';
import { useReadOnly, useSlateStatic } from 'slate-react';

import { YjsEditor } from '@/application/slate-yjs';
import { CustomEditor } from '@/application/slate-yjs/command';
import { findSlateEntryByBlockId } from '@/application/slate-yjs/utils/editor';
import { BlockType } from '@/application/types';
import { agentApi, type Agent } from '@/components/app/agents/api';
import { BlockNode, EditorElementProps } from '@/components/editor/editor.type';
import { useEditorContext } from '@/components/editor/EditorContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

import { canEditInteractiveBlock } from './block-data';
import { ACTION_FIELDS, ACTION_TYPES, ButtonAction, ButtonActionType, readButtonActions, TemplateButtonData, validAction } from './button-data';
import { runButtonActions } from './button-runner';

const icons = { pointer: MousePointerClick, plus: Plus, check: Check, smile: Smile, zap: Zap };

type Choice = { id: string; label: string };
type Resource = 'pages' | 'forms' | 'databases' | 'rows' | 'members' | 'agents' | 'mail' | 'integrations' | 'integrationTools';

async function choices(workspace: string, resource: Resource, databaseId?: string, query = ''): Promise<Choice[]> {
  const request = <T,>(type: string, args: Record<string, string>) =>
    agentApi<T>(workspace, 'block-actions', 'POST', { type, args });

  if (resource === 'agents') return (await agentApi<Agent[]>(workspace, 'objects/agent'))
    .map(item => ({ id: item.id, label: item.data.name }));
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

function ResourcePicker({ workspace, resource, databaseId, value, onChange, label, multiple = false }: {
  workspace: string; resource: Resource; databaseId?: string; value: string; onChange: (value: string) => void; label: string; multiple?: boolean;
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
          <input type='checkbox' checked={selected.includes(item.id)} onChange={event =>
            onChange((event.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id)).join(','))} />
          {item.label}
        </label>)}
    </div> : <select value={value} onChange={event => onChange(event.target.value)} aria-label={label}
      className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary'>
      <option value=''>{t('interactiveBlocks.select')}</option>
      {value && !filtered.some(item => item.id === value) && <option value={value}>{known[value] || value}</option>}
      {filtered.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select>}
    {failed && <span role='alert' className='text-sm text-text-error'>{t('interactiveBlocks.unavailable')}</span>}
  </div>;
}

function ActionEditor({ action, workspace, update }: { action: ButtonAction; workspace: string; update: (action: ButtonAction) => void }) {
  const { t } = useTranslation();

  if (action.type === 'unsupported') return <p role='alert'>{t('interactiveBlocks.unsupported')}</p>;
  const set = (key: string, value: string) => update({ ...action, [key]: value,
    ...(key === 'database_id' ? { row_ids: '' } : {}), ...(key === 'integration_id' ? { tool_name: '', arguments_json: '' } : {}) });
  const resources: Record<string, Resource> = { database_id: 'databases', row_ids: 'rows', page_id: action.type === 'open_form' ? 'forms' : 'pages',
    user_id: 'members', agent_id: 'agents', connection_id: 'mail', integration_id: 'integrations', tool_name: 'integrationTools' };

  return <div className='flex flex-col gap-2'>
    {ACTION_FIELDS[action.type].map(field => {
      const label = t('interactiveBlocks.field.' + field);

      if (resources[field]) return <ResourcePicker key={field} workspace={workspace} resource={resources[field]}
        databaseId={field === 'tool_name' ? action.integration_id : action.database_id} multiple={field === 'row_ids'} value={action[field] || ''} label={label} onChange={value => set(field, value)} />;
      const multiline = ['markdown', 'message', 'cells_json', 'arguments_json', 'value'].includes(field);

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
    {(action.type === 'add_page' || action.type === 'edit_pages') && action.database_id &&
      <SchemaDetails workspace={workspace} databaseId={action.database_id} />}
    {action.type === 'run_integration' && action.integration_id && action.tool_name &&
      <IntegrationDetails workspace={workspace} integrationId={action.integration_id} toolName={action.tool_name} />}
  </div>;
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

function SchemaDetails({ workspace, databaseId }: { workspace: string; databaseId: string }) {
  const { t } = useTranslation();
  const [schema, setSchema] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => { setSchema(''); setFailed(false); }, [databaseId]);
  return <details onToggle={event => {
    if (!event.currentTarget.open || schema) return;
    agentApi(workspace, 'block-actions', 'POST', { type: 'database_fields', args: { database_id: databaseId } })
      .then(result => setSchema(JSON.stringify(result, null, 2))).catch(() => setFailed(true));
  }}>
    <summary className='cursor-pointer text-sm text-text-secondary'>{t('interactiveBlocks.fields')}</summary>
    {failed && <p role='alert'>{t('interactiveBlocks.unavailable')}</p>}
    {schema && <pre dir='ltr' className='max-h-40 overflow-auto text-xs'>{schema}</pre>}
  </details>;
}

export const TemplateButton = memo(forwardRef<HTMLDivElement, EditorElementProps<BlockNode>>(
  ({ node, children, ...attributes }, ref) => {
    const { t } = useTranslation();
    const editor = useSlateStatic() as YjsEditor;
    const context = useEditorContext();
    const readOnly = useReadOnly() || editor.isElementReadOnly(node as unknown as Element);
    const data = (node.data || {}) as TemplateButtonData;
    const [open, setOpen] = useState(false);
    const [label, setLabel] = useState('');
    const [icon, setIcon] = useState('pointer');
    const [actions, setActions] = useState<ButtonAction[]>([]);
    const [snapshot, setSnapshot] = useState('');
    const [search, setSearch] = useState('');
    const [error, setError] = useState('');
    const [running, setRunning] = useState(false);
    const [notice, setNotice] = useState('');
    const busy = useRef(false);
    const editable = () => !readOnly && canEditInteractiveBlock(editor, node.blockId, BlockType.TemplateButtonBlock);
    const Icon = icons[data.icon as keyof typeof icons] || MousePointerClick;
    const openEditor = () => {
      if (!editable()) return;
      setLabel(data.label || t('interactiveBlocks.newButton')); setIcon(data.icon || 'pointer');
      setActions(readButtonActions(data)); setSnapshot(JSON.stringify(data)); setSearch(''); setError(''); setOpen(true);
    };

    const save = () => {
      if (!editable() || !label.trim() || actions.length > 8 || actions.some(action => !validAction(action))) {
        setError('invalidAction'); return;
      }

      const live = findSlateEntryByBlockId(editor, node.blockId);

      if (!live || JSON.stringify(live[0].data || {}) !== snapshot) { setError('changed'); return; }

      CustomEditor.setBlockData(editor, node.blockId, { label: label.trim(), icon, actions });
      setOpen(false);
    };

    const run = async () => {
      if (busy.current || !editable()) return;
      const configured = readButtonActions(data);

      if (!configured.length || configured.some(action => !validAction(action))) { openEditor(); return; }

      busy.current = true; setRunning(true); setNotice('');
      let count = 0;

      try {
        const outcome = await runButtonActions(editor, node.blockId, context, configured,
          (message, reason) => window.confirm(reason === 'agent' ? t('interactiveBlocks.confirmAgent', { message }) :
            reason === 'email' ? t('interactiveBlocks.confirmEmail', { message }) :
              reason === 'integration' ? t('interactiveBlocks.confirmIntegration', { message }) : message), n => { count = n; });

        setNotice(outcome === 'completed' ? t('interactiveBlocks.completed') : t('interactiveBlocks.cancelled', { count }));
      } catch (failure) {
        const code = failure instanceof Error ? failure.message : '';

        setNotice(!count && ['invalidUrl', 'undefinedVariable', 'invalidAction'].includes(code)
          ? t('interactiveBlocks.' + code) : t('interactiveBlocks.failed', { count }));
      } finally { busy.current = false; setRunning(false); }
    };

    const change = (index: number, action: ButtonAction) => setActions(items => items.map((item, i) => i === index ? action : item));
    const move = (index: number, offset: number) => setActions(items => {
      const next = [...items], target = index + offset;

      if (target < 0 || target >= next.length) return items;
      [next[index], next[target]] = [next[target], next[index]]; return next;
    });

    return <div {...attributes} ref={ref} className='relative w-full'>
      <div contentEditable={false} className='my-2 flex flex-wrap items-center gap-2'>
        <Button type='button' variant='outline' loading={running} disabled={readOnly} onClick={() => { void run(); }}>
          <Icon size={16} aria-hidden />{data.label || t('interactiveBlocks.newButton')}
        </Button>
        {!readOnly && <Button type='button' variant='ghost' size='icon' aria-label={t('interactiveBlocks.configure')}
          onClick={openEditor}><Settings2 size={16} aria-hidden /></Button>}
        {notice && <span role='status' className='text-sm text-text-secondary'>{notice}</span>}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent size='lg' className='gap-3 overflow-y-auto'>
            <DialogTitle>{t('interactiveBlocks.configure')}</DialogTitle>
            <label className='flex flex-col gap-1 text-sm text-text-secondary'>{t('interactiveBlocks.buttonName')}
              <input value={label} maxLength={120} dir='auto' onChange={event => setLabel(event.target.value)}
                className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />
            </label>
            <div className='flex flex-wrap gap-1' aria-label={t('interactiveBlocks.icon')}>
              {(Object.keys(icons) as Array<keyof typeof icons>).map(key => {
                const Choice = icons[key];

                return <Button key={key} type='button' size='icon' variant={icon === key ? 'outline' : 'ghost'}
                  aria-label={t('interactiveBlocks.iconName.' + key)} aria-pressed={icon === key} onClick={() => setIcon(key)}>
                  <Choice size={16} aria-hidden />
                </Button>;
              })}
            </div>
            <div className='rounded-lg border border-border-primary p-3 text-sm text-text-primary'>
              <div className='text-text-secondary'>{t('interactiveBlocks.when')}</div>
              <div className='mt-1 flex items-center gap-2'><MousePointerClick size={16} />{t('interactiveBlocks.clicked')}</div>
            </div>
            <div className='text-sm text-text-secondary'>{t('interactiveBlocks.do')}</div>
            <p className='text-xs text-text-secondary'>{t('interactiveBlocks.variableHelp', { name: '{{name}}' })}</p>
            {actions.map((action, index) => <section key={index + ':' + action.type}
              className='flex flex-col gap-2 rounded-lg border border-border-primary p-3'>
              <div className='flex items-center justify-between gap-1'>
                <span className='font-medium text-text-primary'>{t('interactiveBlocks.action.' + action.type)}</span>
                <div className='flex gap-1'>
                  <Button type='button' variant='ghost' size='icon-sm' disabled={!index} aria-label={t('interactiveBlocks.moveUp')}
                    onClick={() => move(index, -1)}><ArrowUp size={14} /></Button>
                  <Button type='button' variant='ghost' size='icon-sm' disabled={index === actions.length - 1} aria-label={t('interactiveBlocks.moveDown')}
                    onClick={() => move(index, 1)}><ArrowDown size={14} /></Button>
                  <Button type='button' variant='ghost' size='icon-sm' aria-label={t('interactiveBlocks.remove')}
                    onClick={() => setActions(items => items.filter((_, i) => i !== index))}><Trash2 size={14} /></Button>
                </div>
              </div>
              <ActionEditor action={action} workspace={context.workspaceId} update={value => change(index, value)} />
            </section>)}
            {actions.length < 8 && <>
              <input value={search} onChange={event => setSearch(event.target.value)} placeholder={t('interactiveBlocks.searchActions')}
                aria-label={t('interactiveBlocks.searchActions')}
                className='rounded border border-border-primary bg-surface-primary p-2 text-text-primary' />
              <div className='grid grid-cols-1 gap-1 sm:grid-cols-2'>
                {ACTION_TYPES.filter(type => t('interactiveBlocks.action.' + type).toLocaleLowerCase().includes(search.toLocaleLowerCase()))
                  .map((type: ButtonActionType) => <Button key={type} type='button' variant='ghost' className='justify-start'
                    onClick={() => {
                      const action: ButtonAction = { type };

                      if (type === 'add_page' || type === 'edit_pages') action.cells_json = '{}';
                      if (type === 'run_integration') action.arguments_json = '{}';
                      setActions(items => [...items, action]); setSearch('');
                    }}>
                    <Plus size={14} />{t('interactiveBlocks.action.' + type)}
                  </Button>)}
              </div>
            </>}
            {error && <p role='alert' className='text-sm text-text-error'>{t('interactiveBlocks.' + error)}</p>}
            <div className='flex justify-end gap-2'>
              <Button type='button' variant='ghost' onClick={() => setOpen(false)}>{t('interactiveBlocks.cancel')}</Button>
              <Button type='button' onClick={save}>{t('interactiveBlocks.save')}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <div className='absolute h-px w-px overflow-hidden opacity-0'>{children}</div>
    </div>;
  }
));
TemplateButton.displayName = 'TemplateButton';
