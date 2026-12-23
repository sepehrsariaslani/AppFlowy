import { getTheme as getWorkerTheme } from './index.js';

const current = () => {
  const theme=getWorkerTheme();
  if (!theme || typeof theme.dark!=='boolean') throw new Error('worker_not_initialized');
  return theme;
};
export const getTheme = () => current().dark ? 'dark' : 'light';
export const getContrastMode = () => current().contrast==='high' ? 'high' : 'standard';
function subscribe(read,listener) {
  let previous=read();
  const update=()=>{const value=read();if (value!==previous) {previous=value;listener(value);}};
  globalThis.addEventListener('hambaft:theme',update);
  listener(previous);
  return ()=>globalThis.removeEventListener('hambaft:theme',update);
}
export const subscribeToTheme = listener => subscribe(getTheme,listener);
export const subscribeToContrastMode = listener => subscribe(getContrastMode,listener);
