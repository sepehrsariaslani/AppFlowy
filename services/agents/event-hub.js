export function makeEventHub() {
  const subscriptions=new Map();
  let ready=false;

  function subscribe(id) {
    const key=id.toLowerCase(), listeners=subscriptions.get(key) ?? new Set();
    subscriptions.set(key,listeners);
    let pending=false, closed=false, schedule, finish, lastWake=0;
    const signal=()=>{ pending=true; schedule?.(); };
    listeners.add(signal);
    return {
      wait(timeout) {
        if (closed) return Promise.resolve();
        return new Promise(resolve=>{
          const deadline=Date.now()+timeout;
          let timer;
          finish=()=>{
            clearTimeout(timer);
            schedule=finish=undefined;
            pending=false;
            lastWake=Date.now();
            resolve();
          };
          schedule=()=>{
            clearTimeout(timer);
            const now=Date.now();
            // Coalesce bursts while allowing the first notification through promptly.
            const due=pending ? Math.min(deadline,Math.max(now,lastWake+700)) : deadline;
            timer=setTimeout(()=>finish?.(),Math.max(0,due-now));
          };
          schedule();
        });
      },
      close() {
        if (closed) return;
        closed=true;
        listeners.delete(signal);
        if (!listeners.size) subscriptions.delete(key);
        finish?.();
      },
    };
  }

  function notify(id) {
    for (const signal of subscriptions.get(id?.toLowerCase()) ?? []) signal();
  }
  function setReady(value) {
    if (ready===value) return;
    ready=value;
    for (const listeners of subscriptions.values()) for (const signal of listeners) signal();
  }
  return {subscribe,notify,setReady,get ready(){return ready;}};
}
