import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Columns3, Database, File as FileIcon, Folder, GalleryHorizontal, Grid2X2, Image, Layers, List as ListIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { ExplorerInit, FileSource, SourceEntry, SourceLocation, SourcePage } from '../contracts';
import { request } from './rpc';

type Root = 'personal' | 'databases' | 'pages';
type Place = { location: SourceLocation; name: string; href?: string; parentEntries: SourceEntry[] };

function blobType(blob: Blob, mime: string) {
  return mime.endsWith('/*') ? (/^(image|audio|video)\/[a-z0-9.+-]+$/i.test(blob.type) ? blob.type : mime) : mime;
}

export function SourceNavigation({ init, value, onChange }: { init: ExplorerInit; value: Root; onChange: (root: Root) => void }) {
  const l = (key: string) => init.labels[key] || key;
  return <SegmentedControl label={l('title')} value={value} onChange={(v) => {
    if (v === 'personal' || v === 'databases' || v === 'pages') onChange(v);
  }}>
    <SegmentedControlItem value='personal' label={l('myFiles')} />
    <SegmentedControlItem value='databases' label={l('databaseSources')} />
    <SegmentedControlItem value='pages' label={l('pageSources')} />
  </SegmentedControl>;
}

function SourceThumbnail({ id, source, mime }: { id: string; source: FileSource; mime: string }) {
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState('');
  const image = mime.startsWith('image/');
  useEffect(() => {
    if (!image || !element.current) return;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setVisible(true); });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [image]);
  useEffect(() => {
    let live = true;
    let objectUrl = '';
    if (image && visible) void request<Blob>({ op: 'source-content', id, source }).then((blob) => {
      if (!live) return;
      objectUrl = URL.createObjectURL(new Blob([blob], { type: blobType(blob, mime) }));
      setUrl(objectUrl);
    }).catch(() => {});
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id, source, mime, image, visible]);
  return <div ref={element} className='thumbnail' aria-hidden='true'>
    {url ? <img src={url} alt='' /> : image ? <Image size={20} /> : <Folder size={20} />}
  </div>;
}

function SourcePreview({ entry, labels }: { entry: SourceEntry; labels: Record<string, string> }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const file = entry.file;
  useEffect(() => {
    let live = true;
    let objectUrl = '';
    setUrl(''); setFailed(false);
    if (file && !file.externalUrl && /^(image\/|audio\/|video\/|application\/pdf$)/.test(file.mime)) {
      void request<Blob>({ op: 'source-content', id: entry.id, source: file.source }).then((blob) => {
        if (!live) return;
        objectUrl = URL.createObjectURL(new Blob([blob], { type: blobType(blob, file.mime) }));
        setUrl(objectUrl);
      }).catch(() => { if (live) setFailed(true); });
    }
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [entry.id, file]);
  if (failed) return <p role='alert'>{labels.failed}</p>;
  if (!file || file.externalUrl) return null;
  if (!url) return <p className='muted'>{labels.noPreview}</p>;
  if (file.mime.startsWith('image/')) return <img className='preview-image' src={url} alt={entry.name || '—'} />;
  if (file.mime.startsWith('audio/')) return <audio controls src={url} />;
  if (file.mime.startsWith('video/')) return <video className='preview-image' controls src={url} />;
  return <iframe className='pdf-preview' title={labels.preview} sandbox='' src={url} />;
}

export function SourcesExplorer({ init, root, onRoot }: {
  init: ExplorerInit; root: Exclude<Root, 'personal'>; onRoot: (root: Root) => void;
}) {
  const l = (key: string) => init.labels[key] || key;
  const [places, setPlaces] = useState<Place[]>([]);
  const [entries, setEntries] = useState<SourceEntry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [selected, setSelected] = useState<SourceEntry | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState(false);
  const [view, setView] = useState<'columns' | 'grid' | 'list' | 'gallery'>('columns');
  const [revision, setRevision] = useState(0);
  const current: SourceLocation = places[places.length - 1]?.location ?? { kind: root };
  const generation = useRef(0);

  const load = async (location: SourceLocation, offset: number, version: number) => {
    setLoading(true); setError(false);
    try {
      let cursor = offset;
      let result: SourcePage;
      do {
        result = await request<SourcePage>({ op: 'sources', location, offset: cursor });
        if (generation.current !== version) return;
        if (result.next !== null && result.next <= cursor) throw new Error('Invalid cursor');
        if (result.entries.length || result.next === null) break;
        cursor = result.next;
      } while (true);
      setEntries((old) => offset ? [...old, ...result.entries] : result.entries);
      setNext(result.next);
    } catch { if (generation.current === version) setError(true); }
    finally { if (generation.current === version) setLoading(false); }
  };

  useEffect(() => {
    const version = ++generation.current;
    setEntries([]); setNext(null); setSelected(null); setNotice(false);
    void load(current, 0, version);
    return () => { generation.current++; };
    // A place changes only when the user navigates or refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, root, revision]);

  const open = (entry: SourceEntry) => {
    if (entry.location) setPlaces((old) => [...old, { location: entry.location!, name: entry.name || '—', href: entry.href, parentEntries: entries }]);
    else if (entry.file) { setSelected(entry); setNotice(false); setError(false); }
  };
  const saveCopy = async () => {
    if (!selected?.file || selected.file.externalUrl || !init.canWrite) return;
    setError(false); setNotice(false); setLoading(true);
    try {
      const blob = await request<Blob>({ op: 'source-content', id: selected.id, source: selected.file.source });
      if (blob.size > 25 * 1024 * 1024) throw new Error('too_large');
      await request({ op: 'upload', file: new File([blob], selected.name, { type: blobType(blob, selected.file.mime) }), parent_id: null });
      setNotice(true);
    } catch { setError(true); } finally { setLoading(false); }
  };
  const download = async () => {
    if (!selected?.file || selected.file.externalUrl) return;
    setError(false); setLoading(true);
    try {
      const blob = await request<Blob>({ op: 'source-content', id: selected.id, source: selected.file.source });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = selected.name; a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch { setError(true); } finally { setLoading(false); }
  };
  const sourceHref = places[places.length - 1]?.href;
  return <main className='explorer' dir={init.language === 'fa' ? 'rtl' : 'ltr'} lang={init.language}>
    <header className='explorer-header'>
      <div className='title-row'><h1>{l('title')}</h1>
        <SourceNavigation init={init} value={root} onChange={onRoot} />
      </div>
      <div className='source-toolbar'>
        <nav className='source-breadcrumbs' aria-label={l('location')}>
          <Button variant='ghost' label={l(root === 'databases' ? 'databaseSources' : 'pageSources')}
            onClick={() => setPlaces([])} />
          {places.map((place, index) => <Button key={index} variant='ghost' label={place.name}
            onClick={() => setPlaces(places.slice(0, index + 1))} />)}
        </nav>
        <div className='source-tools'>
          {sourceHref?.startsWith('/app/') && <a className='source-link' href={sourceHref} target='_top'>{l('openSource')}</a>}
          <Button variant='ghost' label={l('refresh')} onClick={() => setRevision((n) => n + 1)} />
          <SegmentedControl label={l('title')} value={view} onChange={(v) => { if (v === 'columns' || v === 'grid' || v === 'list' || v === 'gallery') setView(v); }}>
            {([['columns', Columns3], ['grid', Grid2X2], ['list', ListIcon], ['gallery', GalleryHorizontal]] as const).map(([key, Icon]) =>
              <SegmentedControlItem key={key} value={key} label={l(key)} icon={<Icon size={16} />} isLabelHidden />)}
          </SegmentedControl>
        </div>
      </div>
    </header>
    {(error || notice) && <div className='status-bar' role={error ? 'alert' : 'status'}>{l(error ? 'failed' : 'copySaved')}</div>}
    <div className='explorer-body'>
      <div className='browser-area'>
        {view === 'columns' && <div className='columns'>
          {places.map((place, index) => <section className='column' key={index} aria-label={index ? places[index - 1].name : l(root === 'databases' ? 'databaseSources' : 'pageSources')}>
            {place.parentEntries.map((entry) => <button key={entry.id} type='button' className='source-list-item' onClick={() => {
              setPlaces((old) => old.slice(0, index));
              if (entry.location) setPlaces((old) => [...old, { location: entry.location!, name: entry.name || '—', href: entry.href, parentEntries: place.parentEntries }]);
            }}>{entry.file ? <FileIcon size={18} /> : <Folder size={18} />}<span dir='auto'>{entry.name || '—'}</span></button>)}
          </section>)}
          <section className='column' aria-label={places.at(-1)?.name ?? l(root === 'databases' ? 'databaseSources' : 'pageSources')}>
            {entries.map((entry) => <button key={entry.id} type='button' className='source-list-item' onClick={() => open(entry)}>
              {entry.file ? <FileIcon size={18} /> : <Folder size={18} />}<span dir='auto'>{entry.name || '—'}</span>
              {entry.description && <small className='muted' dir='auto'>{entry.description}</small>}
            </button>)}
          </section>
        </div>}
        {entries.length > 0 && view !== 'columns' && (view === 'gallery' || view === 'grid' ? <div className={'tiles ' + (view === 'gallery' ? 'gallery' : '')}>
          {entries.map((entry) => <Card key={entry.id}>
            <button type='button' className={'tile ' + (selected?.id === entry.id ? 'selected' : '')} onClick={() => open(entry)}>
              {view === 'gallery' && entry.cover ? <SourceThumbnail {...entry.cover} />
                : view === 'gallery' && entry.file && !entry.file.externalUrl && entry.file.mime.startsWith('image/')
                  ? <SourceThumbnail id={entry.id} source={entry.file.source} mime={entry.file.mime} />
                  : <div className='thumbnail' aria-hidden='true'>{entry.file ? <FileIcon size={20} />
                    : entry.location?.kind === 'rows' ? <Database size={20} /> : <Layers size={20} />}</div>}
              <strong dir='auto'>{entry.name || '—'}</strong>
              {entry.description && <small className='muted' dir='auto'>{entry.description}</small>}
            </button>
          </Card>)}
        </div> : <div className='source-list'>{entries.map((entry) => <button key={entry.id} type='button'
          className='source-list-item' onClick={() => open(entry)}>
          {entry.file ? <FileIcon size={18} /> : <Folder size={18} />}<span dir='auto'>{entry.name || '—'}</span>
          {entry.description && <small className='muted' dir='auto'>{entry.description}</small>}
        </button>)}</div>)}
        {!entries.length && !loading && next === null && !error && <p className='empty'>{l('sourceEmpty')}</p>}
        {loading && <p className='empty' role='status'>{l('loading')}</p>}
        {error && <Button variant='ghost' label={l('retry')} onClick={() => setRevision((n) => n + 1)} />}
        {next !== null && !loading && <div className='source-more'>
          <Button label={l('loadMore')} onClick={() => void load(current, next, generation.current)} />
        </div>}
      </div>
      {selected && <aside className='details'>
        <h2>{l('details')}</h2><strong dir='auto'>{selected.name}</strong>
        <div className='preview'><SourcePreview entry={selected} labels={init.labels} /></div>
        <div className='detail-actions'>
          {selected.href?.startsWith('/app/') && <a className='source-link' href={selected.href} target='_top'>{l('openSource')}</a>}
          {selected.file?.externalUrl && <a className='source-link' href={selected.file.externalUrl} target='_blank' rel='noopener noreferrer'>{l('openExternal')}</a>}
          {selected.file && !selected.file.externalUrl && <>
            <Button label={l('download')} isDisabled={loading} onClick={() => void download()} />
            {init.canWrite && <Button label={l('saveCopy')} isDisabled={loading} onClick={() => void saveCopy()} />}
          </>}
          <Button variant='ghost' label={l('close')} onClick={() => setSelected(null)} />
        </div>
      </aside>}
    </div>
  </main>;
}
