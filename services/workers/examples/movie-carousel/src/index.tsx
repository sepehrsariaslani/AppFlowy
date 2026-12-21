import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { databases, navigation } from '@hambaft/workers';
import { useDatabase } from '@hambaft/workers/react';
import './style.css';
import { compactImage } from './image';

const fa = document.documentElement.lang === 'fa';
const l = (faText: string, enText: string) => fa ? faText : enText;
const image = (value: unknown) => typeof value === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value) ? value : '';

function Carousel() {
  const [index, setIndex] = useState(0);
  const [cursor, setCursor] = useState<string>();
  const { data, loading, error } = useDatabase('movies', { limit: 15, cursor }, true);
  const [history, setHistory] = useState<Array<string | undefined>>([]);
  const [message, setMessage] = useState('');
  const [cover, setCover] = useState<Record<string, string>>({});
  const [playing, setPlaying] = useState(true);
  const movies = data?.rows ?? [];
  const position = Math.min(index, Math.max(0, movies.length - 1));
  const movie = movies[position];
  useEffect(() => {
    if (!playing || movies.length < 2) return;
    const timer = setInterval(() => setIndex(current => (current + 1) % movies.length), 4500);
    return () => clearInterval(timer);
  }, [playing, movies.length]);
  const move = (delta: number) => {
    if (delta > 0 && position + 1 >= movies.length && data?.next_cursor) {
      setHistory(previous => [...previous, cursor]); setCursor(data.next_cursor); setIndex(0);
    } else if (delta < 0 && position === 0 && history.length) {
      setCursor(history[history.length - 1]); setHistory(previous => previous.slice(0, -1)); setIndex(14);
    } else if (movies.length) setIndex((position + delta + movies.length) % movies.length);
  };
  async function upload(file?: File) {
    if (!file || !movie) return;
    try {
      const url = await compactImage(file);
      const db = await databases.byKey('movies');
      const current = await db.get(movie.id);
      await db.update(movie.id, { cover: url }, current.revision);
      setCover(previous => ({ ...previous, [movie.id]: url }));
      setMessage(l('تصویر ذخیره شد.', 'Cover saved.'));
    } catch { setMessage(l('تصویر معتبر نیست یا ذخیره انجام نشد.', 'Invalid image or save failed.')); }
  }
  if (loading) return <p>{l('در حال بارگیری…', 'Loading…')}</p>;
  if (error) return <p role="alert">{l('دسترسی به داده ممکن نیست.', 'Data is unavailable.')}</p>;
  if (!movie) return <p>{l('فیلمی در پایگاه نیست.', 'No movies in this database.')}</p>;
  const src = image(cover[movie.id] || movie.cells.cover);
  return <section className="movie-carousel" aria-label={l('گردونهٔ فیلم', 'Movie carousel')} onKeyDown={event => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      move((event.key === 'ArrowRight' ? 1 : -1) * (fa ? -1 : 1));
    }
  }}>
    <div className="movie-cover" aria-live="polite">{src ? <img key={movie.id + src} src={src} alt={l('پوستر فیلم', 'Movie cover')} /> :
      <span>{l('بدون پوستر', 'No cover')}</span>}</div>
    <div className="movie-info">
      <small>{position + 1} / {movies.length}</small>
      <h2>{String(movie.cells.title || l('بدون عنوان', 'Untitled'))}</h2>
      <p>{String(movie.cells.year ?? '—')} · {l('امتیاز', 'Rating')} {String(movie.cells.rating ?? '—')}</p>
      <div className="movie-actions">
        <button onClick={() => move(-1)} disabled={movies.length < 2 && !history.length}>{l('قبلی', 'Previous')}</button>
        <button onClick={() => move(1)} disabled={movies.length < 2 && !data?.next_cursor}>{l('بعدی', 'Next')}</button>
        <button type="button" aria-pressed={playing} disabled={movies.length < 2} onClick={() => setPlaying(value => !value)}>
          {playing ? l('توقف نمایش', 'Pause slideshow') : l('ادامهٔ نمایش', 'Resume slideshow')}
        </button>
        <button type="button" onClick={() => void navigation.openRow('movies', movie.id).catch(() =>
          setMessage(l('صفحهٔ فیلم باز نشد.', 'Could not open the movie page.')))}>
          {l('بازکردن صفحهٔ فیلم', 'Open movie page')}
        </button>
        <label className="movie-upload">{l('تغییر پوستر', 'Change cover')}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event => void upload(event.target.files?.[0])} />
        </label>
      </div>
      <p role="status">{message}</p>
    </div>
  </section>;
}
export default function mount(root: HTMLElement) {
  const app = createRoot(root);
  app.render(<Carousel />);
  return () => app.unmount();
}
