export function makeWorker({store,runtime,scheduler}) {
  const active=new Set();
  let running=false,timer,dispatching,scheduling,requested=false;

  function wake() {
    if (!running) return;
    if (dispatching) { requested=true; return; }
    dispatching=(async()=>{
      try {
        // Leave database connections available for authorization and event writes.
        while (running && active.size<4) {
          const row=await store.claim();
          if (!row) break;
          const task=Promise.resolve().then(()=>runtime.run(row)).catch(()=>{});
          active.add(task);
          void task.then(()=>{ active.delete(task); wake(); });
        }
      } catch { /* Retry a failed claim on the next wake. */ }
    })().finally(()=>{
      dispatching=undefined;
      if (requested) { requested=false; wake(); }
    });
  }

  function tick() {
    if (!scheduling) {
      scheduling=Promise.resolve().then(()=>scheduler.tick()).catch(()=>{}).finally(()=>{ scheduling=undefined; wake(); });
    }
    wake();
  }

  function start() {
    if (running) return;
    running=true;
    timer=setInterval(tick,1000);
    tick();
  }

  async function stop() {
    running=false;
    clearInterval(timer);
    await dispatching;
    await scheduling;
    await Promise.all(active);
  }

  return {start,stop,wake};
}
