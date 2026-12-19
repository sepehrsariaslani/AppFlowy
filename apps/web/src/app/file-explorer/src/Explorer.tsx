import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { IconButton } from '@astryxdesign/core/IconButton';
import { List, ListItem } from '@astryxdesign/core/List';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Toolbar } from '@astryxdesign/core/Toolbar';
import {
  ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Columns3, File as FileIcon, FileText,
  Folder, FolderPlus, GalleryHorizontal, Grid2X2, Image, List as ListIcon, Music, Star,
  Upload, Video,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { ExplorerInit, ExplorerItem, ExplorerOperation } from '../contracts';
import {
  destinationFolders, folderColumns, folderLabels, formatSize, itemPath, matchesSearch, previewKind, sortItems, validPath,
  type ExplorerTab, type SortMode, type ViewMode,
} from './navigation';
import { request } from './rpc';
import { SourceNavigation, SourcesExplorer } from './SourcesExplorer';

type DialogAction = 'folder' | 'rename' | 'move' | 'tags' | 'trash' | 'purge';
type History = { entries: string[][]; index: number };
type Labels = Record<string, string>;
type UploadOperation = Extract<ExplorerOperation, { op: 'upload' }>;

function FileSymbol({ item }: { item: ExplorerItem }) {
  const kind = previewKind(item.mime_type);
  const Icon = !item.mime_type ? Folder : kind === 'image' ? Image : kind === 'audio' ? Music
    : kind === 'video' ? Video : kind === 'text' || kind === 'pdf' ? FileText : FileIcon;
  return <Icon size={18} strokeWidth={1.7} aria-hidden='true' />;
}

function formatDate(value: string, language: 'fa' | 'en') {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(
    language === 'fa' ? 'fa-IR-u-ca-persian' : 'en', { dateStyle: 'medium' }
  ).format(date);
}

function Preview({ item, labels }: { item: ExplorerItem; labels: Labels }) {
  const kind = previewKind(item.mime_type);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    let objectUrl = '';
    setUrl(''); setText(''); setFailed(false);
    if (!kind) return;
    void request<Blob>({ op: 'content', id: item.id }).then(async (blob) => {
      if (!live) return;
      if (kind === 'text') {
        const value = await blob.slice(0, 128 * 1024).text();
        if (live) setText(value);
      } else {
        objectUrl = URL.createObjectURL(new Blob([blob], { type: item.mime_type || 'application/octet-stream' }));
        setUrl(objectUrl);
      }
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [item.id, item.mime_type, kind]);
  if (!kind || failed) return <p className='muted'>{labels.noPreview}</p>;
  if (kind === 'text') return text ? <pre className='text-preview' dir='auto'>{text}</pre> : null;
  if (!url) return null;
  if (kind === 'image') return <img className='preview-image' src={url} alt={item.name} />;
  if (kind === 'audio') return <audio controls src={url} />;
  if (kind === 'video') return <video className='preview-image' controls src={url} />;
  return <iframe className='pdf-preview' title={labels.preview} sandbox='' src={url} />;
}

function Thumbnail({ item }: { item: ExplorerItem }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState('');
  const image = previewKind(item.mime_type) === 'image';
  useEffect(() => {
    const element = ref.current;
    if (!image || !element) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setVisible(true); });
    observer.observe(element);
    return () => observer.disconnect();
  }, [image]);
  useEffect(() => {
    let live = true;
    let objectUrl = '';
    if (!image || !visible) return;
    void request<Blob>({ op: 'content', id: item.id }).then((blob) => {
      if (!live) return;
      objectUrl = URL.createObjectURL(new Blob([blob], { type: item.mime_type || 'application/octet-stream' }));
      setUrl(objectUrl);
    }).catch(() => {});
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [image, visible, item.id, item.mime_type]);
  return <div ref={ref} className='thumbnail' aria-hidden='true'>
    {url ? <img src={url} alt='' /> : <FileSymbol item={item} />}
  </div>;
}

export function Explorer({ init }: { init: ExplorerInit }) {
  const l = (key: string) => init.labels[key] || key;
  const [items, setItems] = useState<ExplorerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingUploads, setPendingUploads] = useState<UploadOperation[]>([]);
  const [history, setHistory] = useState<History>({ entries: [[]], index: 0 });
  const [tab, setTab] = useState<ExplorerTab>('files');
  const [sourceRoot, setSourceRoot] = useState<'personal' | 'databases' | 'pages'>('personal');
  const [view, setView] = useState<ViewMode>('columns');
  const [sort, setSort] = useState<SortMode>('name');
  const [group, setGroup] = useState(false);
  const [query, setQuery] = useState('');
  const [flatId, setFlatId] = useState<string | null>(null);
  const [action, setAction] = useState<DialogAction | null>(null);
  const [value, setValue] = useState('');
  const [destination, setDestination] = useState('root');
  const uploadRef = useRef<HTMLInputElement>(null);
  const initialized = useRef(false);
  const path = validPath(items, history.entries[history.index]);
  const flat = tab !== 'files' || Boolean(query.trim());
  const last = items.find((item) => item.id === path[path.length - 1]);
  const folderId = last?.mime_type === null ? last.id : last?.parent_id ?? null;
  const selected = items.find((item) => item.id === (flat ? flatId : last?.id));

  const navigate = useCallback((next: string[]) => {
    setHistory((h) => ({ entries: [...h.entries.slice(0, h.index + 1), next], index: h.index + 1 }));
    setTab('files'); setQuery(''); setFlatId(null);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await request<ExplorerItem[]>({ op: 'list' });
      setItems(result); setError('');
      return result;
    } catch (e) {
      setError(e instanceof Error && e.message === 'too_large' ? 'tooLarge' : 'failed');
      return null;
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { if (sourceRoot === 'personal') void load(); }, [load, sourceRoot]);
  useEffect(() => {
    if (initialized.current || loading || !items.length) return;
    initialized.current = true;
    const target = items.find((item) => item.id === init.initialId && !item.trashed_at);
    if (target) navigate(itemPath(items, target.id));
  }, [items, loading, init.initialId, navigate]);

  const active = useMemo(() => items.filter((item) => !item.trashed_at), [items]);
  const columns = folderColumns(active, path);
  const folderNames = useMemo(() => folderLabels(active), [active]);
  const ordered = (values: ExplorerItem[]) => sortItems(values, sort, init.language, group);
  const flatItems = ordered(items.filter((item) => {
    if (tab === 'trash') return item.trash_root_id === item.id && matchesSearch(item, query);
    if (item.trashed_at || (tab === 'favorites' && !item.favorite)) return false;
    return matchesSearch(item, query);
  }));
  const currentItems = ordered(active.filter((item) => item.parent_id === folderId));
  const select = (item: ExplorerItem, column?: number) => {
    if (flat) { setFlatId(item.id); return; }
    if (column !== undefined) navigate([...path.slice(0, column), item.id]);
    else navigate(itemPath(active, item.id));
  };

  const perform = async (operations: ExplorerOperation[], message = 'changed') => {
    if (busy) return false;
    setPendingUploads([]);
    setBusy(true); setError(''); setNotice('');
    try {
      for (const operation of operations) await request(operation);
      await load();
      setNotice(message);
      return true;
    } catch (e) {
      await load();
      setError(e instanceof Error && e.message === 'too_large' ? 'tooLarge' : 'failed');
      return false;
    } finally { setBusy(false); }
  };

  const openAction = (next: DialogAction) => {
    setValue(next === 'rename' ? selected?.name ?? '' : next === 'tags' ? selected?.tags.join(', ') ?? '' : '');
    setDestination('root'); setAction(next);
  };
  const submit = async () => {
    if (!action) return;
    const name = value.trim();
    if ((action === 'folder' || action === 'rename') && (!name || name === '.' || name === '..' ||
      Array.from(name).length > 255 || /[\\/\u0000-\u001f]/.test(name))) {
      setError('nameRequired'); return;
    }
    let operation: ExplorerOperation | null = null;
    if (action === 'folder') operation = { op: 'folder', name, parent_id: folderId };
    if (selected) {
      if (action === 'rename') operation = { op: 'update', id: selected.id, changes: { name } };
      if (action === 'tags') operation = {
        op: 'update', id: selected.id, changes: { tags: [...new Set(name.split(',').map((tag) => tag.trim()).filter(Boolean))] },
      };
      if (action === 'move') operation = {
        op: 'update', id: selected.id,
        changes: destination === 'root' ? { move_to_root: true } : { parent_id: destination },
      };
      if (action === 'trash') operation = { op: 'trash', id: selected.id };
      if (action === 'purge') operation = { op: 'purge', id: selected.id };
    }
    if (!operation) return;
    if (await perform([operation])) {
      if (action === 'move' && selected) {
        navigate([...(destination === 'root' ? [] : itemPath(active, destination)), selected.id]);
      }
      if (action === 'trash' || action === 'purge') {
        setFlatId(null);
        if (!flat) navigate(path.slice(0, -1));
      }
      setAction(null);
    }
  };

  const uploadFiles = async (operations: UploadOperation[]) => {
    if (!init.canWrite || busy || !operations.length) return;
    setBusy(true); setError(''); setNotice(''); setPendingUploads([]);
    let index = 0;
    try {
      for (; index < operations.length; index++) await request(operations[index]);
      await load();
      setNotice('uploaded');
    } catch (e) {
      await load();
      const tooLarge = e instanceof Error && e.message === 'too_large';
      if (!tooLarge) setPendingUploads(operations.slice(index));
      setError(tooLarge ? 'tooLarge' : 'failed');
    } finally { setBusy(false); }
  };
  const upload = (files: FileList | File[]) => {
    if (!init.canWrite || busy || flat) return;
    const list = Array.from(files);
    if (list.some((file) => file.size > 25 * 1024 * 1024)) {
      setPendingUploads([]); setError('tooLarge'); setNotice(''); return;
    }
    void uploadFiles(list.map((file) => ({ op: 'upload', file, parent_id: folderId })));
  };
  const download = async (item: ExplorerItem) => {
    setError('');
    try {
      const blob = await request<Blob>({ op: 'content', id: item.id });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = item.name; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch { setError('failed'); }
  };
  const copyLink = async (item: ExplorerItem) => {
    try {
      await navigator.clipboard.writeText(init.linkBase + encodeURIComponent(item.id));
      setNotice('linkCopied');
    } catch { setError('linkFailed'); }
  };
  const setMode = (mode: string) => { if (['columns', 'grid', 'list', 'gallery'].includes(mode)) setView(mode as ViewMode); };
  const setSection = (section: string) => {
    if (['files', 'favorites', 'trash'].includes(section)) {
      setTab(section as ExplorerTab); setFlatId(null); setQuery(''); setError(''); setNotice('');
    }
  };
  const back = (delta: number) => setHistory((h) => ({ ...h, index: Math.max(0, Math.min(h.entries.length - 1, h.index + delta)) }));
  const direction = init.language === 'fa' ? 'rtl' : 'ltr';
  const previousIcon = direction === 'rtl' ? <ArrowRight size={16} /> : <ArrowLeft size={16} />;
  const nextIcon = direction === 'rtl' ? <ArrowLeft size={16} /> : <ArrowRight size={16} />;
  const viewOptions = [
    ['columns', Columns3], ['grid', Grid2X2], ['list', ListIcon], ['gallery', GalleryHorizontal],
  ] as const;
  const actionTitle = action === 'folder' ? l('newFolder') : action === 'trash' ? l('confirmTrash')
    : action === 'purge' ? l('confirmDelete') : action ? l(action) : '';
  const row = (item: ExplorerItem, column?: number) => <ListItem key={item.id} label={<span dir='auto'>{item.name}</span>}
    startContent={<FileSymbol item={item} />} isSelected={selected?.id === item.id}
    onClick={() => select(item, column)}
    endContent={item.mime_type === null && column !== undefined
      ? (direction === 'rtl' ? <ChevronLeft size={15} /> : <ChevronRight size={15} />) : undefined} />;

  const renderRows = (values: ExplorerItem[], column?: number) => <List density='compact' hasDividers={false}>
    {values.map((item, index) => <Fragment key={item.id}>
      {group && (index === 0 || values[index - 1].mime_type !== item.mime_type) &&
        <li className='group-heading'>{item.mime_type ?? l('folder')}</li>}
      {row(item, column)}
    </Fragment>)}
  </List>;

  if (sourceRoot !== 'personal') return <SourcesExplorer key={sourceRoot} init={init} root={sourceRoot} onRoot={setSourceRoot} />;

  return <main className='explorer' dir={direction} lang={init.language}
    onDragOver={(event) => { if (init.canWrite && !flat) event.preventDefault(); }}
    onDrop={(event) => { event.preventDefault(); if (event.dataTransfer.files.length) void upload(event.dataTransfer.files); }}>
    <header className='explorer-header'>
      <div className='title-row'><h1>{l('title')}</h1>
        <SourceNavigation init={init} value={sourceRoot} onChange={setSourceRoot} />
      </div>
      <div className='source-toolbar'>
        <SegmentedControl label={l('title')} value={tab} onChange={setSection}>
          <SegmentedControlItem value='files' label={l('myFiles')} />
          <SegmentedControlItem value='favorites' label={l('favorites')} />
          <SegmentedControlItem value='trash' label={l('trash')} />
        </SegmentedControl>
      </div>
      <Toolbar label={l('actions')} dividers={['bottom']} startContent={<>
        <IconButton label={l('back')} icon={previousIcon} variant='ghost' isDisabled={tab !== 'files' || history.index === 0} onClick={() => back(-1)} />
        <IconButton label={l('forward')} icon={nextIcon} variant='ghost' isDisabled={tab !== 'files' || history.index === history.entries.length - 1} onClick={() => back(1)} />
        <span className='location' dir='auto'>{tab === 'files' ? (last?.mime_type === null ? last.name :
          items.find((item) => item.id === folderId)?.name ?? l('myFiles')) : l(tab)}</span>
      </>} centerContent={<SegmentedControl label={l('title')} value={view} onChange={setMode}>
        {viewOptions.map(([key, Icon]) => <SegmentedControlItem key={key} value={key} label={l(key)}
          icon={<Icon size={16} />} isLabelHidden />)}
      </SegmentedControl>} endContent={<>
        <Button label={l('newFolder')} icon={<FolderPlus size={16} />} variant='ghost' isDisabled={!init.canWrite || busy || flat} onClick={() => openAction('folder')} />
        <Button label={l('upload')} icon={<Upload size={16} />} variant='primary' isDisabled={!init.canWrite || busy || flat} onClick={() => uploadRef.current?.click()} />
        <input ref={uploadRef} type='file' multiple hidden onChange={(event) => {
          if (event.currentTarget.files) void upload(event.currentTarget.files);
          event.currentTarget.value = '';
        }} />
      </>} />
      <div className='filters'>
        <TextInput label={l('search')} isLabelHidden placeholder={l('search')} value={query} onChange={(v) => { setQuery(v); setFlatId(null); }} />
        <Selector label={l('sort')} isLabelHidden value={sort} onChange={(v) => setSort(v as SortMode)}
          options={[{ value: 'name', label: l('sortName') }, { value: 'modified', label: l('sortModified') }, { value: 'size', label: l('sortSize') }]} />
        <Selector label={l('group')} isLabelHidden value={group ? 'type' : 'none'} onChange={(v) => setGroup(v === 'type')}
          options={[{ value: 'none', label: l('groupNone') }, { value: 'type', label: l('groupType') }]} />
      </div>
    </header>
    {(error || notice || busy || !init.canWrite) && <div className='status-bar' role={error ? 'alert' : 'status'}>
      {error ? l(error) : busy ? l('working') : notice ? l(notice) : l('readOnly')}
      {error && error !== 'tooLarge' && <Button label={l('retry')} variant='ghost' onClick={() => {
        if (pendingUploads.length) void uploadFiles(pendingUploads);
        else void load();
      }} />}
    </div>}
    <div className='explorer-body'>
      <div className='browser-area'>
        {loading && !items.length ? <p className='empty' role='status'>{l('loading')}</p>
          : flat && !flatItems.length ? <p className='empty'>{l(tab === 'trash' && !query ? 'emptyTrash' : 'noResults')}</p>
          : !flat && view === 'columns' ? <div className='columns'>
            {columns.map((parent, column) => {
              const values = ordered(active.filter((item) => item.parent_id === parent));
              return <section className='column' key={parent ?? 'root'} aria-label={parent ? items.find((item) => item.id === parent)?.name : l('myFiles')}>
                {values.length ? renderRows(values, column) : <p className='empty'>{l(parent ? 'folderEmpty' : 'empty')}</p>}
              </section>;
            })}
          </div> : (() => {
            const values = flat ? flatItems : currentItems;
            if (!values.length) return <p className='empty'>{l(folderId ? 'folderEmpty' : 'empty')}</p>;
            if (view === 'grid' || view === 'gallery') return <div className={'tiles ' + (view === 'gallery' ? 'gallery' : '')}>
              {values.map((item) => <Card key={item.id}>
                <button className={'tile ' + (selected?.id === item.id ? 'selected' : '')} onClick={() => select(item)} type='button'>
                  {view === 'gallery' ? <Thumbnail item={item} /> : <FileSymbol item={item} />}
                  <span dir='auto'>{item.name}</span>
                </button>
              </Card>)}
            </div>;
            return <div className='list-view'>{renderRows(values)}</div>;
          })()}
      </div>
      {selected && <aside className='details'>
        <h2>{l('details')}</h2>
        <div className='detail-name'><FileSymbol item={selected} /><strong dir='auto'>{selected.name}</strong></div>
        {!selected.trashed_at && selected.mime_type && <div className='preview'><Preview item={selected} labels={init.labels} /></div>}
        <MetadataList>
          <MetadataListItem label={l('kind')}>{selected.mime_type ?? l('folder')}</MetadataListItem>
          {selected.mime_type && <MetadataListItem label={l('size')}>{formatSize(selected.size, init.language,
            [l('unitByte'), l('unitKibibyte'), l('unitMebibyte'), l('unitGibibyte')])}</MetadataListItem>}
          <MetadataListItem label={l('created')}>{formatDate(selected.created_at, init.language)}</MetadataListItem>
          <MetadataListItem label={l('modified')}>{formatDate(selected.updated_at, init.language)}</MetadataListItem>
          {selected.tags.length > 0 && <MetadataListItem label={l('tags')}>{selected.tags.join(', ')}</MetadataListItem>}
        </MetadataList>
        <div className='detail-actions'>
          {selected.trashed_at ? init.canWrite && <>
            <Button label={l('restore')} isDisabled={busy} onClick={() => void perform([{ op: 'restore', id: selected.id }]).then((ok) => { if (ok) setFlatId(null); })} />
            <Button label={l('delete')} variant='destructive' isDisabled={busy} onClick={() => openAction('purge')} />
          </> : <>
            {flat && selected.mime_type === null && <Button label={l('open')} onClick={() => navigate(itemPath(active, selected.id))} />}
            {selected.mime_type && <Button label={l('download')} onClick={() => void download(selected)} />}
            <Button label={l('copyLink')} variant='ghost' onClick={() => void copyLink(selected)} />
            {init.canWrite && <>
              <IconButton label={l(selected.favorite ? 'removeFavorite' : 'addFavorite')} icon={<Star size={16} fill={selected.favorite ? 'currentColor' : 'none'} />}
                variant='ghost' isDisabled={busy} onClick={() => void perform([{ op: 'update', id: selected.id, changes: { favorite: !selected.favorite } }])} />
              {(['rename', 'move', 'tags', 'trash'] as const).map((key) => <Button key={key}
                label={l(key === 'trash' ? 'moveToTrash' : key)} variant='ghost' isDisabled={busy} onClick={() => openAction(key)} />)}
            </>}
          </>}
        </div>
      </aside>}
    </div>
    {action && <Dialog isOpen onOpenChange={(open) => { if (!open && !busy) setAction(null); }} purpose='form'>
      <DialogHeader title={actionTitle} onOpenChange={(open) => { if (!open && !busy) setAction(null); }} />
      <form className='dialog-form' onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        {(action === 'folder' || action === 'rename' || action === 'tags') && <TextInput
          label={l(action === 'folder' ? 'folderName' : action === 'tags' ? 'tags' : 'name')} value={value}
          onChange={setValue} placeholder={action === 'tags' ? l('tagsHint') : undefined} />}
        {action === 'move' && selected && <Selector label={l('destination')} value={destination} onChange={setDestination}
          options={[{ value: 'root', label: l('root') }, ...destinationFolders(active, selected.id).map((folder) => ({
            value: folder.id, label: folderNames.get(folder.id) ?? folder.name,
          }))]} />}
        {(action === 'trash' || action === 'purge') && <p>{l(action === 'trash' ? 'trashWarning' : 'deleteWarning')}</p>}
        {error && <p role='alert'>{l(error)}</p>}
        <div className='dialog-actions'>
          <Button type='button' label={l('cancel')} variant='ghost' isDisabled={busy} onClick={() => setAction(null)} />
          <Button type='submit' label={l(action === 'purge' ? 'delete' : action === 'trash' ? 'moveToTrash' : 'save')}
            variant={action === 'purge' ? 'destructive' : 'primary'} isDisabled={busy} />
        </div>
      </form>
    </Dialog>}
  </main>;
}
