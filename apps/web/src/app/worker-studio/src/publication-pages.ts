import { useCallback, useEffect, useRef, useState } from 'react';

type Request = (operation:string,value?:unknown)=>Promise<unknown>;
type Page = {events:unknown[];nextCursor:string|null};

export function usePublicationPages<T extends Page>(id:string, operation:string, request:Request,
  valid:(value:unknown)=>value is T, eventKey:(event:T['events'][number])=>string, revision=0) {
  const [data,setData]=useState<T>();
  const [failed,setFailed]=useState(false), [moreError,setMoreError]=useState(false);
  const [loadingMore,setLoadingMore]=useState(false), [refreshing,setRefreshing]=useState(false);
  const generation=useRef(0), pending=useRef(false), refreshPending=useRef(false);

  const refresh=useCallback(async()=>{
    const current=++generation.current;

    pending.current=false;refreshPending.current=true;
    setRefreshing(true);setLoadingMore(false);setFailed(false);setMoreError(false);
    try {
      const result=await request(operation,{id});

      if (!valid(result)) throw new Error();
      if (current===generation.current) setData(result);
    } catch (error) {
      if (current===generation.current) setFailed(true);
      throw error;
    } finally {
      if (current===generation.current) {refreshPending.current=false;setRefreshing(false);}
    }
  },[id,operation,request,valid]);

  useEffect(()=>{
    setData(undefined);
    void refresh().catch(()=>{});
    return ()=>{generation.current++;};
  },[refresh,revision]);

  const loadMore=useCallback(async()=>{
    if (!data?.nextCursor || pending.current || refreshPending.current) return;
    const current=generation.current, before=data.nextCursor;

    pending.current=true;
    setLoadingMore(true);setMoreError(false);
    try {
      const result=await request(operation,{id,before});

      if (!valid(result) || result.nextCursor===before) throw new Error();
      if (current!==generation.current) return;
      setData(previous=>{
        if (!previous) return previous;
        const seen=new Set(previous.events.map(eventKey));
        const additions=result.events.filter(event=>{
          const key=eventKey(event);

          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });

        return {...previous,events:[...previous.events,...additions],nextCursor:result.nextCursor};
      });
    } catch {
      if (current===generation.current) setMoreError(true);
    } finally {
      if (current===generation.current) {pending.current=false;setLoadingMore(false);}
    }
  },[data,eventKey,id,operation,request,valid]);

  return {data,failed,moreError,loadingMore,refreshing,refresh,loadMore};
}

export function isPublicationPage(value:unknown):value is Page & Record<string,unknown> {
  if (!value || typeof value!=='object') return false;
  const page=value as Partial<Page>;

  return Array.isArray(page.events) && (page.nextCursor===null ||
    typeof page.nextCursor==='string' && /^[1-9]\d{0,18}$/.test(page.nextCursor));
}
