import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { databases } from '@hambaft/workers';
import { useDatabase } from '@hambaft/workers/react';
import './style.css';

const fa = document.documentElement.lang === 'fa';
const l = (faText: string, enText: string) => fa ? faText : enText;
function dateLabel(value: unknown) {
  const raw = value && typeof value === 'object' && 'start' in value ? value.start : value;
  const date = typeof raw === 'number' ? new Date(raw * 1000) : new Date(String(raw ?? ''));
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat(fa ? 'fa-IR-u-ca-persian' : 'en-US',
    { dateStyle: 'long', timeZone: 'Asia/Tehran' }).format(date);
}
function Diary() {
  const { data, loading, error } = useDatabase('entries', { limit: 100 }, true);
  const [index, setIndex] = useState(0);
  const [editing, setEditing] = useState<'new' | 'edit' | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const entries = data?.rows ?? [];
  const position = Math.min(index, Math.max(0, entries.length - 1));
  const entry = entries[position];
  async function save() {
    if (!title.trim()) return;
    setBusy(true);
    try {
      const db = await databases.byKey('entries');
      if (editing === 'edit' && entry) {
        const current = await db.get(entry.id);
        await db.update(entry.id, { title: title.trim(), body }, current.revision);
      } else {
        await db.create({ title: title.trim(), body, date: new Date().toISOString() });
      }
      setEditing(null); setTitle(''); setBody('');
      setMessage(l('یادداشت ذخیره شد. فهرست به‌زودی به‌روز می‌شود.', 'Saved. The list will refresh shortly.'));
    } catch { setMessage(l('ذخیره انجام نشد.', 'Could not save.')); }
    finally { setBusy(false); }
  }
  if (loading) return <p>{l('در حال بارگیری…', 'Loading…')}</p>;
  if (error) return <p role="alert">{l('دسترسی به داده ممکن نیست.', 'Data is unavailable.')}</p>;
  return <section className="diary">
    {editing ? <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <input aria-label={l('عنوان', 'Title')} placeholder={l('عنوان', 'Title')} value={title}
        onChange={event => setTitle(event.target.value)} />
      <textarea aria-label={l('متن یادداشت', 'Entry text')} rows={6} value={body} onChange={event => setBody(event.target.value)} />
      <div><button disabled={busy || !title.trim()}>{l('ذخیره', 'Save')}</button>
      <button type="button" onClick={() => setEditing(null)}>{l('انصراف', 'Cancel')}</button></div>
    </form> : <>
      {entry ? <article key={entry.id} className="diary-page" aria-live="polite"><small>{dateLabel(entry.cells.date)}</small><h2>{String(entry.cells.title || '—')}</h2>
        <p>{String(entry.cells.body ?? '')}</p></article> : <p>{l('یادداشتی ثبت نشده است.', 'No entries yet.')}</p>}
      <nav aria-label={l('صفحه‌های دفتر', 'Diary pages')}>
        <button disabled={position === 0} onClick={() => setIndex(position - 1)}>{l('قبلی', 'Previous')}</button>
        <span>{entries.length ? position + 1 : 0} / {entries.length}</span>
        <button disabled={position + 1 >= entries.length} onClick={() => setIndex(position + 1)}>{l('بعدی', 'Next')}</button>
      </nav>
      <div className="diary-actions">
        <button onClick={() => { setTitle(''); setBody(''); setMessage(''); setEditing('new'); }}>{l('یادداشت تازه', 'New entry')}</button>
        {entry && <button onClick={() => { setTitle(String(entry.cells.title ?? '')); setBody(String(entry.cells.body ?? ''));
          setMessage(''); setEditing('edit'); }}>{l('ویرایش', 'Edit')}</button>}
      </div>
    </>}
    <p role="status">{message}</p>
  </section>;
}
export default function mount(root: HTMLElement) {
  const app = createRoot(root); app.render(<Diary />); return () => app.unmount();
}
