import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { databases, navigation } from '@hambaft/workers';
import { useDatabase } from '@hambaft/workers/react';
import './style.css';
import { compactImage } from './image';

const fa = document.documentElement.lang === 'fa';
const l = (faText: string, enText: string) => fa ? faText : enText;
const clamp = (n: unknown) => Math.max(0, Math.min(100, Number(n) || 0));
const safeImage = (value: unknown) => typeof value === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value) ? value : '';
function ImageMap() {
  const points = useDatabase('points', { limit: 100 }, true);
  const maps = useDatabase('maps', { limit: 1 }, true);
  const [point, setPoint] = useState<{ x: number; y: number }>();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<{ id: string; title: string }>();
  const [localImage, setLocalImage] = useState('');
  const [busy, setBusy] = useState(false);
  const map = maps.data?.rows[0];
  const image = localImage || safeImage(map?.cells.image);
  async function upload(file?: File) {
    if (!file) return;
    try {
      const url = await compactImage(file);
      const db = await databases.byKey('maps');
      if (map) { const current = await db.get(map.id); await db.update(map.id, { image: url }, current.revision); }
      else await db.create({ title: l('نقشه', 'Map'), image: url });
      setLocalImage(url); setMessage(l('تصویر ذخیره شد.', 'Image saved.'));
    } catch { setMessage(l('تصویر معتبر نیست یا ذخیره انجام نشد.', 'Invalid image or save failed.')); }
  }
  async function addPoint() {
    if (!point || !title.trim()) return;
    setBusy(true);
    try {
      const db = await databases.byKey('points');
      await db.create({ title: title.trim(), x: point.x, y: point.y });
      setPoint(undefined); setTitle(''); setMessage(l('نقطه ثبت شد. فهرست به‌زودی به‌روز می‌شود.', 'Point saved. The map will refresh shortly.'));
    } catch { setMessage(l('ذخیره انجام نشد.', 'Could not save.')); }
    finally { setBusy(false); }
  }
  if (points.error || maps.error) return <p role="alert">{l('دسترسی به داده ممکن نیست.', 'Data is unavailable.')}</p>;
  return <section className="image-map">
    <label>{l('تصویر نقشه', 'Map image')} <input type="file" accept="image/png,image/jpeg,image/webp,image/gif"
      onChange={event => void upload(event.target.files?.[0])} /></label>
    <div className="map-canvas" onClick={event => {
      const rect = event.currentTarget.getBoundingClientRect();
      setPoint({ x: Math.round(clamp((event.clientX - rect.left) / rect.width * 100)),
        y: Math.round(clamp((event.clientY - rect.top) / rect.height * 100)) });
    }}>
      {image && <img src={image} alt={l('تصویر نقشه', 'Map image')} />}
      {!image && <span>{l('برای نقشه تصویر انتخاب کنید.', 'Choose a map image.')}</span>}
      {(points.data?.rows ?? []).map(row => <button key={row.id} className="map-pin" style={{
        left: clamp(row.cells.x) + '%', top: clamp(row.cells.y) + '%'
      }} title={String(row.cells.title ?? '')} aria-label={String(row.cells.title ?? '')}
        onClick={event => { event.stopPropagation(); setSelected({id:row.id,title:String(row.cells.title ?? '')}); }}>●</button>)}
    </div>
    {selected && <div className="map-selected"><span role="status">{selected.title}</span>
      <button type="button" onClick={() => void navigation.openRow('points',selected.id).catch(() =>
        setMessage(l('صفحهٔ نقطه باز نشد.', 'Could not open the point page.')))}>
        {l('بازکردن ردیف', 'Open row')}
      </button></div>}
    {point && <form onSubmit={event => { event.preventDefault(); void addPoint(); }}>
      <input autoFocus aria-label={l('عنوان نقطه', 'Point title')} placeholder={l('عنوان نقطه', 'Point title')}
        value={title} onChange={event => setTitle(event.target.value)} />
      <button disabled={busy || !title.trim()}>{l('ثبت نقطه', 'Save point')}</button>
      <button type="button" onClick={() => setPoint(undefined)}>{l('انصراف', 'Cancel')}</button>
    </form>}
    <p role="status">{message}</p>
  </section>;
}
export default function mount(root: HTMLElement) {
  const app = createRoot(root); app.render(<ImageMap />); return () => app.unmount();
}
