import { useEffect, useState, useSyncExternalStore } from 'react';
import { databases, getContext, getTheme, rows } from './index.js';

export const useWorkerContext = () => getContext();
const watchTheme = listener => {
  globalThis.addEventListener('hambaft:theme',listener);
  return () => globalThis.removeEventListener('hambaft:theme',listener);
};
export const useWorkerTheme = () => useSyncExternalStore(watchTheme,getTheme,() => null);

export function useDatabase(binding, options = {}, keyed = false) {
  const [state,setState] = useState({ loading:true });
  const signature = JSON.stringify(options);
  useEffect(() => {
    let active = true, stop;
    setState({ loading:true });
    const accept = data => { if (active) setState({ loading:false,data }); };
    const fail = error => { if (active) setState({ loading:false,error }); };
    void (async () => {
      try {
        if (keyed) {
          const db = await databases.byKey(binding);
          if (active) stop = db.subscribe(JSON.parse(signature),accept,fail);
        } else stop = databases.subscribe(binding,JSON.parse(signature),accept,fail);
      } catch (error) { fail(error); }
    })();
    return () => { active = false; stop?.(); };
  },[binding,signature,keyed]);
  return state;
}

export function useCurrentRow() {
  const [state,setState] = useState({ loading:true });
  useEffect(() => {
    let active = true, timer;
    const poll = async () => {
      try {
        const data = await rows.current();
        if (active) setState({ loading:false,data });
      } catch (error) { if (active) setState({ loading:false,error }); }
      if (active) timer = setTimeout(poll,15000);
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  },[]);
  return state;
}
