import { ArrowDownUp, BookOpen, Bot, Columns3, Download, FileText, LayoutGrid, Plus, Settings2, Table2, Upload } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SearchInput } from '@/components/ui/search-input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDateForLocale } from '@/utils/time';

import { AgentError, agentApi, notifyAgentsChanged, saveItem, type Named } from './api';
import { useAgentTranslation } from './i18n';
import { useAgentNav } from './navigation';
import { serializeSkill } from './skill-import';
import { defaultSkillView, groupSkills, layouts, skillQuery, type LibrarySkill, type SkillLayout, type SkillPage, type SkillSort, type SkillView, type SkillViewConfig } from './skill-library';
import { SkillImportDialog } from './SkillImportDialog';

const layoutIcons = { table: Table2, gallery: LayoutGrid, board: Columns3 };
const selectClass = 'min-h-9 rounded-300 border border-border-primary bg-background-primary px-2 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick';
const tagColors = [
  'bg-tag-fill-01-light text-tag-text-01-light', 'bg-tag-fill-02-light text-tag-text-02-light',
  'bg-tag-fill-03-light text-tag-text-03-light', 'bg-tag-fill-04-light text-tag-text-04-light',
  'bg-tag-fill-05-light text-tag-text-05-light', 'bg-tag-fill-06-light text-tag-text-06-light',
  'bg-tag-fill-07-light text-tag-text-07-light', 'bg-tag-fill-08-light text-tag-text-08-light',
  'bg-tag-fill-09-light text-tag-text-09-light', 'bg-tag-fill-10-light text-tag-text-10-light',
];

function categoryStyle(value: string) {
  let hash = 0;

  for (const char of value.trim().toLocaleLowerCase()) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;

  return tagColors[hash % tagColors.length];
}

const cellButton = 'min-h-9 w-full rounded-300 px-2 py-1 text-start text-sm text-text-primary hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className='flex flex-col gap-1 text-sm text-text-primary'><span className='font-medium'>{label}</span>{children}</label>;
}

function errorKey(error: unknown) {
  return error instanceof AgentError && error.code === 'version_conflict' ? 'skillLibrary.conflict'
    : error instanceof AgentError && error.code === 'skill_in_use' ? 'skillLibrary.skillInUse'
    : error instanceof AgentError && error.code === 'view_exists' ? 'skillLibrary.viewExists'
    : error instanceof AgentError && error.code === 'view_limit' ? 'skillLibrary.viewLimit' : 'skillLibrary.failed';
}

function SkillEditor({ workspace, item, open, onClose, onChanged, categories }: {
  workspace: string; item?: Named; open: boolean; onClose: () => void; onChanged: () => void; categories: string[];
}) {
  const { t, i18n } = useAgentTranslation();
  const categoryList = useId();
  const [current, setCurrent] = useState(item);
  const [name, setName] = useState(current?.data.name ?? '');
  const [description, setDescription] = useState(current?.data.description ?? '');
  const [category, setCategory] = useState(current?.data.category ?? '');
  const [instructions, setInstructions] = useState(current?.data.instructions ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => {
    const changed = name !== (current?.data.name ?? '') || description !== (current?.data.description ?? '') ||
      category !== (current?.data.category ?? '') || instructions !== (current?.data.instructions ?? '');

    if (!busy && (!changed || window.confirm(t('agentChatExperience.discardDraft')))) onClose();
  };

  const save = async () => {
    setBusy(true); setError('');
    try {
      await saveItem(workspace, 'skill', { name, description, category, instructions }, current);
      onChanged(); onClose();
    } catch (cause) { setError(errorKey(cause)); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    if (!current || !window.confirm(t('agentStudio.confirmDelete'))) return;
    setBusy(true); setError('');
    try {
      await agentApi(workspace, 'skill-library/items/' + current.id, 'DELETE', { version: current.version });
      notifyAgentsChanged(workspace); onChanged(); onClose();
    } catch (cause) { setError(errorKey(cause)); }
    finally { setBusy(false); }
  };

  const reload = async () => {
    if (!current || !window.confirm(t('agentChatExperience.discardDraft'))) return;
    setBusy(true);
    try {
      const latest = await agentApi<Named>(workspace, 'objects/skill/' + current.id);

      setCurrent(latest); setName(latest.data.name); setDescription(latest.data.description ?? '');
      setCategory(latest.data.category ?? ''); setInstructions(latest.data.instructions ?? ''); setError('');
      onChanged();
    } catch (cause) { setError(errorKey(cause)); }
    finally { setBusy(false); }
  };

  const exportSkill = () => {
    const blob = new Blob([serializeSkill({ name, description, instructions })], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url; link.download = name.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-') + '-SKILL.md';
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <Dialog open={open} onOpenChange={value => { if (!value) close(); }}>
    <DialogContent dir={i18n.dir()} size='lg' className='overflow-y-auto'>
      <DialogHeader>
        <DialogTitle>{t(item ? 'skillLibrary.editSkill' : 'agentStudio.newSkill')}</DialogTitle>
        <DialogDescription>{t('skillLibrary.editorHelp')}</DialogDescription>
      </DialogHeader>
      <div className='flex flex-col gap-3'>
        <Field label={t('agentStudio.name')}><Input size='md' dir='auto' maxLength={160} value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label={t('skillLibrary.category')}><Input size='md' dir='auto' list={categoryList} maxLength={80} value={category} onChange={e => setCategory(e.target.value)} /></Field>
        <datalist id={categoryList}>{categories.map(value => <option key={value} value={value} />)}</datalist>
        <Field label={t('agentStudio.description')}><Input size='md' dir='auto' maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} /></Field>
        <Field label={t('agentStudio.instructions')}><textarea dir='auto' rows={9} maxLength={20000}
          className='w-full rounded-400 border border-border-primary bg-background-primary p-3 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
          value={instructions} onChange={e => setInstructions(e.target.value)} /></Field>
        {error && <p role='alert' className='text-sm text-text-error'>{t(error)}</p>}
        {error === 'skillLibrary.conflict' && current && <Button type='button' variant='outline' disabled={busy}
          onClick={() => void reload()}>{t('skillLibrary.reload')}</Button>}
        <div className='flex flex-wrap gap-2'>
          <Button type='button' disabled={busy || !name.trim() || !instructions.trim()} onClick={() => void save()}>{t('agentStudio.save')}</Button>
          <Button type='button' variant='outline' disabled={busy || !name.trim() || !instructions.trim()} onClick={exportSkill}>
            <Download size={16} aria-hidden='true' />{t('agentChatExperience.exportSkill')}
          </Button>
          {item && <Button type='button' variant='destructive-outline' disabled={busy} onClick={() => void remove()}>{t('agentStudio.delete')}</Button>}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}

function ViewEditor({ initial, existing, onClose, onSave, onDelete, onReload }: {
  initial: SkillViewConfig; existing?: SkillView; onClose: () => void;
  onSave: (name: string, config: SkillViewConfig, existing?: SkillView) => Promise<void>;
  onDelete: (view: SkillView) => Promise<void>;
  onReload: () => Promise<void>;
}) {
  const { t, i18n } = useAgentTranslation();
  const [name, setName] = useState(existing?.name ?? '');
  const [config, setConfig] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (operation: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await operation(); onClose(); }
    catch (cause) { setError(errorKey(cause)); }
    finally { setBusy(false); }
  };

  return <Dialog open onOpenChange={value => { if (!value && !busy) onClose(); }}>
    <DialogContent dir={i18n.dir()}>
      <DialogHeader>
        <DialogTitle>{t(existing ? 'skillLibrary.editView' : 'skillLibrary.addView')}</DialogTitle>
        <DialogDescription>{t('skillLibrary.viewHelp')}</DialogDescription>
      </DialogHeader>
      <div className='flex flex-col gap-3'>
        <Field label={t('skillLibrary.viewName')}><Input size='md' dir='auto' maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label={t('skillLibrary.layout')}>
          <select className={selectClass} value={config.layout} onChange={e => setConfig({ ...config, layout: e.target.value as SkillLayout })}>
            {layouts.map(layout => <option key={layout} value={layout}>{t('skillLibrary.' + layout)}</option>)}
          </select>
        </Field>
        {error && <p role='alert' className='text-sm text-text-error'>{t(error)}</p>}
        {error === 'skillLibrary.conflict' && <Button type='button' variant='outline' disabled={busy}
          onClick={() => { if (window.confirm(t('agentChatExperience.discardDraft'))) void run(onReload); }}>{t('skillLibrary.reload')}</Button>}
        <div className='flex flex-wrap gap-2'>
          <Button type='button' disabled={busy || !name.trim()} onClick={() => void run(() => onSave(name.trim(), config, existing))}>{t('agentStudio.save')}</Button>
          {existing && <Button type='button' variant='destructive-outline' disabled={busy}
            onClick={() => { if (window.confirm(t('skillLibrary.deleteViewConfirm'))) void run(() => onDelete(existing)); }}>{t('agentStudio.delete')}</Button>}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}

function EditableCell({ value, label, maxLength, onSave, tag = false }: {
  value: string; label: string; maxLength: number; onSave: (value: string) => Promise<boolean>; tag?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const pending = useRef(false);
  const commit = async () => {
    if (pending.current) return;
    if (draft.trim() === value) { setEditing(false); return; }

    pending.current = true;
    try { if (await onSave(draft.trim())) setEditing(false); }
    finally { pending.current = false; }
  };

  return editing ? <Input size='sm' autoFocus dir='auto' aria-label={label} maxLength={maxLength} value={draft}
    onChange={e => setDraft(e.target.value)} onBlur={() => void commit()}
    onKeyDown={e => {
      if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void commit(); }

      if (e.key === 'Escape') { e.preventDefault(); setEditing(false); }
    }} /> : <button type='button' className={cellButton} aria-label={label} onClick={() => { setDraft(value); setEditing(true); }}>
    <span dir='auto' className={tag && value ? 'inline-block max-w-full truncate rounded-300 px-2 py-0.5 ' + categoryStyle(value) : 'block truncate'}>{value || '—'}</span>
  </button>;
}

function SkillResults({ workspace, config, search, onEdit, onChanged, onError, onCategories, onSort }: {
  workspace: string; config: SkillViewConfig; search: string; onEdit: (item: Named) => void; onChanged: () => void; onError: (key: string) => void;
  onCategories: (values: string[]) => void; onSort: (sort: SkillSort) => void;
}) {
  const { t, i18n } = useAgentTranslation();
  const { go } = useAgentNav();
  const [page, setPage] = useState<SkillPage>();
  const [items, setItems] = useState<LibrarySkill[]>([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true); setError(false);
    agentApi<SkillPage>(workspace, 'skill-library/items?' + skillQuery(config, search, offset), 'GET', undefined, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setPage(result); onCategories(result.categories); setItems(old => offset ? [...old, ...result.items] : result.items);
      }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [workspace, config, search, offset, retry, onCategories]);

  const updateCell = async (item: LibrarySkill, field: 'category' | 'description', value: string) => {
    try {
      await saveItem(workspace, 'skill', { ...item.data, [field]: value }, item);
      onChanged(); return true;
    } catch (cause) { onError(errorKey(cause)); return false; }
  };

  const agents = (item: LibrarySkill) => <div className='flex flex-wrap gap-1'>
    {item.agents.length ? item.agents.map(agent => <button key={agent.id} type='button' dir='auto'
      className='inline-flex min-h-7 items-center gap-1 rounded-300 px-1.5 text-xs text-text-secondary hover:bg-fill-content-hover hover:text-text-primary'
      onClick={() => go('agents', agent.id)}><Bot size={14} aria-hidden='true' />{agent.name}</button>) : <span className='text-text-tertiary'>—</span>}
  </div>;
  const card = (item: LibrarySkill) => <div key={item.id} className='flex min-w-0 flex-col gap-2 rounded-400 border border-border-primary bg-background-primary p-3'>
    <button type='button' className='flex items-center gap-2 text-start font-medium text-text-primary hover:underline' onClick={() => onEdit(item)}>
      <BookOpen size={17} className='shrink-0 text-icon-secondary' aria-hidden='true' /><span dir='auto' className='truncate'>{item.data.name}</span>
    </button>
    {item.data.description && <p dir='auto' className='line-clamp-3 text-sm text-text-secondary'>{item.data.description}</p>}
    {item.data.category && <span dir='auto' className={'w-fit rounded-300 px-2 py-1 text-xs ' + categoryStyle(item.data.category)}>{item.data.category}</span>}
    {agents(item)}
  </div>;

  return <div className='flex flex-col gap-3'>
    {error && <div role='alert' className='flex items-center gap-2 text-sm text-text-error'>{t('skillLibrary.failed')}
      <Button size='sm' variant='outline' onClick={() => setRetry(n => n + 1)}>{t('skillLibrary.retry')}</Button></div>}
    {!loading && !error && !items.length && <div className='rounded-400 border border-dashed border-border-primary px-4 py-10 text-center text-sm text-text-secondary'>
      {t(search || config.category ? 'skillLibrary.noMatches' : 'skillLibrary.empty')}
    </div>}
    {config.layout === 'table' && items.length > 0 && <div className='overflow-x-auto rounded-300 border border-border-primary'>
      <table className='w-full min-w-[720px] table-fixed border-collapse text-start text-sm'>
        <thead className='bg-fill-content text-text-secondary'>
          <tr>{['name','category','description','agents','updated'].map((column, i) => {
            const sortable = column === 'name' || column === 'category' || column === 'updated';
            const label = t(column === 'name' ? 'agentStudio.name' : column === 'description' ? 'agentStudio.description' : 'skillLibrary.' + column);

            return <th key={column} scope='col' aria-sort={sortable ? config.sort === column
              ? config.direction === 'asc' ? 'ascending' : 'descending' : 'none' : undefined}
              className={`border-b border-e border-border-primary px-3 py-2 text-start font-medium last:border-e-0 ${['w-[22%]','w-[16%]','w-[30%]','w-[20%]','w-[12%]'][i]}`}>
              {sortable ? <button type='button' className='inline-flex min-h-8 items-center gap-1 rounded-300 hover:bg-fill-content-hover'
                onClick={() => onSort(column)}>{label}<ArrowDownUp size={13} aria-hidden='true' /></button> : label}
            </th>;
          })}</tr>
        </thead>
        <tbody>{items.map(item => <tr key={item.id} className='border-b border-border-primary last:border-b-0 hover:bg-fill-content-hover'>
          <td className='border-e border-border-primary px-1'>
            <button type='button' className={cellButton + ' flex items-center gap-2 font-medium'} onClick={() => onEdit(item)}>
              <FileText size={16} className='shrink-0 text-icon-secondary' aria-hidden='true' /><span dir='auto' className='truncate'>{item.data.name}</span>
            </button>
          </td>
          <td className='border-e border-border-primary px-1'><EditableCell value={item.data.category ?? ''} label={t('skillLibrary.editCategory')} tag
            maxLength={80} onSave={value => updateCell(item, 'category', value)} /></td>
          <td className='border-e border-border-primary px-1'><EditableCell value={item.data.description ?? ''} label={t('skillLibrary.editDescription')}
            maxLength={2000} onSave={value => updateCell(item, 'description', value)} /></td>
          <td className='border-e border-border-primary px-2 py-1'>{agents(item)}</td>
          <td className='px-2 py-1 text-xs text-text-secondary'>{item.updated_at && !Number.isNaN(Date.parse(item.updated_at))
            ? formatDateForLocale(new Date(item.updated_at), 'YYYY-MM-DD', i18n.language) : '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    {config.layout === 'gallery' && <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'>{items.map(card)}</div>}
    {config.layout === 'board' && <div className='flex items-start gap-3 overflow-x-auto pb-2'>
      {groupSkills(items).map(group => <section key={group.category} className='flex w-64 shrink-0 flex-col gap-2 rounded-400 bg-fill-content p-2'>
        <h3 dir='auto' className='px-1 text-sm font-medium text-text-secondary'>{group.category || t('skillLibrary.uncategorized')} · {new Intl.NumberFormat(i18n.language).format(group.skills.length)}</h3>
        {group.skills.map(card)}
      </section>)}
    </div>}
    {loading && <p role='status' className='text-sm text-text-secondary'>{t('agentStudio.loading')}</p>}
    {!loading && !error && page && page.nextOffset !== null && <Button type='button' variant='outline' className='self-start'
      onClick={() => setOffset(page.nextOffset!)}>{t('skillLibrary.loadMore')}</Button>}
    {page && <p className='text-xs text-text-tertiary'>{t('skillLibrary.total')}{' '}{new Intl.NumberFormat(i18n.language).format(page.total)}</p>}
  </div>;
}

export function SkillLibrary({ workspace, onChanged }: { workspace: string; onChanged: () => void }) {
  const { t, i18n } = useAgentTranslation();
  const [views, setViews] = useState<SkillView[]>();
  const [viewError, setViewError] = useState(false);
  const [viewReload, setViewReload] = useState(0);
  const [active, setActive] = useState<string>('table');
  const [config, setConfig] = useState<SkillViewConfig>(() => defaultSkillView('table'));
  const [viewEditor, setViewEditor] = useState<'new' | 'edit'>();
  const [editor, setEditor] = useState<{ item?: Named }>();
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [settings, setSettings] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryInput, setCategoryInput] = useState('');
  const categoryList = useId();
  const selected = views?.find(view => view.id === active);
  const original = selected?.config ?? defaultSkillView(layouts.includes(active as SkillLayout) ? active as SkillLayout : 'table');
  const dirty = JSON.stringify(config) !== JSON.stringify(original);

  useEffect(() => {
    const controller = new AbortController();

    setViewError(false);
    agentApi<SkillView[]>(workspace, 'skill-library/views', 'GET', undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setViews(result); })
      .catch(() => { if (!controller.signal.aborted) setViewError(true); });
    return () => controller.abort();
  }, [workspace, viewReload]);
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 250);

    return () => window.clearTimeout(timer);
  }, [search]);
  const changed = () => { setRevision(n => n + 1); onChanged(); };

  const switchView = (value: string) => {
    if (value === active || (dirty && !window.confirm(t('agentChatExperience.discardDraft')))) return;
    const saved = views?.find(view => view.id === value);

    if (!saved && !layouts.includes(value as SkillLayout)) return;
    setActive(value); setConfig(saved?.config ?? defaultSkillView(value as SkillLayout));
    setSettings(false); setNotice(''); setCategoryInput(saved?.config.category ?? '');
  };

  const saveView = async (name: string, value: SkillViewConfig, existing?: SkillView) => {
    const saved = await agentApi<SkillView>(workspace, 'skill-library/views' + (existing ? '/' + existing.id : ''),
      existing ? 'PUT' : 'POST', { name, ...value, ...(existing ? { version: existing.version } : {}) });

    setViews(old => existing ? (old ?? []).map(view => view.id === saved.id ? saved : view) : [...(old ?? []), saved]);
    setActive(saved.id); setConfig(saved.config); setCategoryInput(saved.config.category); setNotice(''); setSettings(false);
  };

  const reloadView = async () => {
    const latest = await agentApi<SkillView[]>(workspace, 'skill-library/views');
    const view = latest.find(item => item.id === active);

    setViews(latest); setActive(view?.id ?? 'table');
    setConfig(view?.config ?? defaultSkillView('table')); setCategoryInput(view?.config.category ?? '');
    setSettings(false);
  };

  const deleteView = async (view: SkillView) => {
    await agentApi(workspace, 'skill-library/views/' + view.id, 'DELETE', { version: view.version });
    setViews(old => old?.filter(item => item.id !== view.id));
    setActive('table'); setConfig(defaultSkillView('table')); setCategoryInput(''); setSettings(false);
  };

  return <section dir={i18n.dir()} className='flex min-w-0 flex-col gap-4 text-text-primary' aria-label={t('skillLibrary.title')}>
    <p className='text-sm text-text-secondary'>{t('skillLibrary.help')}</p>
    <div className='flex flex-wrap items-center justify-between gap-2'>
      <Button type='button' onClick={() => setEditor({})}><Plus size={16} aria-hidden='true' />{t('agentStudio.newSkill')}</Button>
      <Button type='button' variant='outline' onClick={() => setImportOpen(true)}><Upload size={16} aria-hidden='true' />{t('agentChatExperience.importTitle')}</Button>
    </div>
    <Tabs value={active} onValueChange={switchView} className='min-w-0 gap-3'>
      <div className='flex min-w-0 items-center gap-2 border-b border-border-primary'>
        <TabsList aria-label={t('skillLibrary.views')} className='min-w-0 justify-start overflow-x-auto'>
          {layouts.map(layout => {
            const Icon = layoutIcons[layout];

            return <TabsTrigger key={layout} value={layout} className='items-center px-2'><Icon size={16} aria-hidden='true' />{t('skillLibrary.' + layout)}</TabsTrigger>;
          })}
          {views?.map(view => {
            const Icon = layoutIcons[view.config.layout] ?? Table2;

            return <TabsTrigger key={view.id} value={view.id} className='items-center px-2'><Icon size={16} aria-hidden='true' /><span dir='auto'>{view.name}</span></TabsTrigger>;
          })}
        </TabsList>
        <Button type='button' size='sm' variant='ghost' aria-label={t('skillLibrary.addView')} title={t('skillLibrary.addView')}
          disabled={!views || viewError} onClick={() => setViewEditor('new')}><Plus size={17} aria-hidden='true' /></Button>
      </div>
      <TabsContent value={active} className='flex min-w-0 flex-col gap-3'>
        <div className='flex flex-wrap items-center gap-2'>
          <SearchInput size='sm' type='search' aria-label={t('skillLibrary.search')} placeholder={t('skillLibrary.search')}
            value={search} onChange={e => setSearch(e.target.value)} />
          <Button type='button' size='sm' variant={settings ? 'outline' : 'ghost'} aria-expanded={settings}
            onClick={() => setSettings(value => !value)}><Settings2 size={16} aria-hidden='true' />{t('skillLibrary.settings')}</Button>
          {(dirty || selected) && <Button type='button' size='sm' variant='outline' disabled={!views || viewError}
            onClick={() => setViewEditor(selected ? 'edit' : 'new')}>{t(selected ? 'skillLibrary.editView' : 'skillLibrary.saveView')}</Button>}
        </div>
        {settings && <div className='flex flex-wrap items-end gap-3 rounded-400 border border-border-primary bg-background-primary p-3'>
          <Field label={t('skillLibrary.filterCategory')}><Input size='sm' dir='auto' maxLength={80} list={categoryList}
            value={categoryInput} onChange={e => setCategoryInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) setConfig({ ...config, category: categoryInput.trim() }); }} /></Field>
          <datalist id={categoryList}>{categories.map(value => <option key={value} value={value} />)}</datalist>
          <Button type='button' size='sm' variant='outline' disabled={categoryInput.trim() === config.category}
            onClick={() => setConfig({ ...config, category: categoryInput.trim() })}>{t('skillLibrary.applyFilter')}</Button>
          <Field label={t('skillLibrary.sortBy')}>
            <select className={selectClass} value={config.sort} onChange={e => setConfig({ ...config, sort: e.target.value as SkillSort })}>
              {(['updated','name','category'] as const).map(sort => <option key={sort} value={sort}>
                {t(sort === 'name' ? 'agentStudio.name' : 'skillLibrary.' + sort)}</option>)}
            </select>
          </Field>
          <Button type='button' size='sm' variant='outline' onClick={() => setConfig({ ...config, direction: config.direction === 'asc' ? 'desc' : 'asc' })}>
            <ArrowDownUp size={15} aria-hidden='true' />{t(config.direction === 'asc' ? 'skillLibrary.ascending' : 'skillLibrary.descending')}
          </Button>
          {(config.category || dirty) && <Button type='button' size='sm' variant='ghost'
            onClick={() => { setCategoryInput(''); setConfig({ ...config, category: '' }); }}>{t('skillLibrary.clearFilter')}</Button>}
        </div>}
        {viewError && <p role='alert' className='text-sm text-text-error'>{t('skillLibrary.viewsFailed')}{' '}
          <Button type='button' size='sm' variant='outline' onClick={() => setViewReload(n => n + 1)}>{t('skillLibrary.retry')}</Button></p>}
        {notice && <p role='alert' className='text-sm text-text-error'>{t(notice)}{' '}
          <Button type='button' size='sm' variant='ghost' onClick={() => { setNotice(''); setRevision(n => n + 1); }}>{t('skillLibrary.retry')}</Button></p>}
        <SkillResults key={JSON.stringify([workspace,config.sort,config.direction,config.category,query,revision])}
          workspace={workspace} config={config} search={query} onEdit={item => setEditor({ item })}
          onChanged={changed} onError={setNotice} onCategories={setCategories}
          onSort={sort => setConfig(current => ({ ...current, sort,
            direction: current.sort === sort ? current.direction === 'asc' ? 'desc' : 'asc' : sort === 'updated' ? 'desc' : 'asc' }))} />
      </TabsContent>
    </Tabs>
    {editor && <SkillEditor key={editor.item?.id ?? 'new'} workspace={workspace} item={editor.item} open
      onClose={() => setEditor(undefined)} onChanged={changed} categories={categories} />}
    <SkillImportDialog workspace={workspace} open={importOpen} onOpenChange={setImportOpen} onImported={skill => { changed(); setEditor({ item: skill }); }} />
    {viewEditor && <ViewEditor initial={config} existing={viewEditor === 'edit' ? selected : undefined}
      onClose={() => setViewEditor(undefined)} onSave={saveView} onDelete={deleteView} onReload={reloadView} />}
  </section>;
}
