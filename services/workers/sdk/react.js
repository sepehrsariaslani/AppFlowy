import { useEffect, useState, useSyncExternalStore } from 'react';
import { databases, getContext, getTheme, pages, rows, users } from './index.js';
import { getTheme as themeMode, getContrastMode } from './preferences.js';
import { subscribeViewDatabase } from './view-data.js';

const watchAccess = listener => {
  globalThis.addEventListener('hambaft:access',listener);
  return () => globalThis.removeEventListener('hambaft:access',listener);
};
export const useWorkerContext = () => useSyncExternalStore(watchAccess,getContext,()=>null);
const watchTheme = listener => {
  globalThis.addEventListener('hambaft:theme',listener);
  return () => globalThis.removeEventListener('hambaft:theme',listener);
};
export const useWorkerTheme = () => useSyncExternalStore(watchTheme,getTheme,() => null);
export const useTheme = () => useSyncExternalStore(watchTheme,themeMode,()=>'light');
export const useContrastMode = () => useSyncExternalStore(watchTheme,getContrastMode,()=>'standard');
export const useViewer = () => getContext()?.viewer ?? null;

function useUserField(user,field) {
  const id=typeof user==='string' ? user : user?.id;
  const key=id+':'+field;
  const [state,setState]=useState(null);
  useEffect(()=>{
    let active=true;
    if (!id) {setState({key,status:'error',error:new Error('worker_user_required')});return ()=>{active=false;};}
    const request=field==='avatarUrl' ? users.avatar(id).then(avatarUrl=>({avatarUrl})) : users.get(id,field==='email' ? {includeEmail:true} : {});
    void request.then(
      value=>{if (active) setState({key,status:'success',[field]:value[field] ?? null});},
      error=>{if (active) setState({key,status:'error',error});}
    );
    return ()=>{active=false;};
  },[id,field,key]);
  return state?.key===key ? state : {status:'loading'};
}
export const useUserName = user=>useUserField(user,'name');
export const useUserAvatarUrl = user=>useUserField(user,'avatarUrl');
export const useUserEmail = user=>useUserField(user,'email');

function usePageSnapshot(binding, content) {
  const [state,setState] = useState({ loading:true });
  useEffect(() => {
    setState({ loading:true });
    const accept = data => setState({ loading:false,data });
    const fail = error => setState({ loading:false,error });
    return (content ? pages.subscribeContent : pages.subscribe)(binding,accept,fail);
  },[binding,content]);
  return state;
}
export const usePage = binding => usePageSnapshot(binding,false);
export const usePageContent = binding => usePageSnapshot(binding,true);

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
        if (getContext()?.placement==='view') {
          stop = subscribeViewDatabase(binding,JSON.parse(signature),accept,fail);
        } else if (keyed) {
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
