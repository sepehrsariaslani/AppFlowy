export function makeWorker({store,runtime,scheduler,events}) {
  const active=new Set();
  let running=false,timer,dispatching,scheduling,planning,requested=false,replan=false;
  let claimFailed=false,scheduleFailed=false;
  let listener,connecting,reconnectTimer;

  function arm(delay) {
    if (!running) return;
    clearTimeout(timer);
    timer=setTimeout(tick,delay);
  }

  // Notifications make new work immediate. The timer also covers due
  // schedules, expired leases and notifications lost during reconnects.
  function plan() {
    if (!running) return;
    if (planning) { replan=true; return; }
    planning=(async()=>{
      await scheduling;
      await dispatching;
      if (!running) return;
      if (!listener || claimFailed || scheduleFailed) { arm(1000); return; }
      const delay=await store.nextWakeDelay(active.size<4);
      arm(Number.isFinite(delay) ? Math.min(30000,Math.max(1000,Math.ceil(delay))) : 30000);
    })().catch(()=>arm(1000)).finally(()=>{
      planning=undefined;
      if (replan) { replan=false; plan(); }
    });
  }

  function wake() {
    if (!running) return;
    if (dispatching) { requested=true; return; }
    dispatching=(async()=>{
      try {
        while (running && active.size<4) {
          const row=await store.claim();
          claimFailed=false;
          if (!row) break;
          const task=Promise.resolve().then(()=>runtime.run(row)).catch(()=>{});
          active.add(task);
          void task.then(()=>{ active.delete(task); wake(); });
        }
      } catch { claimFailed=true; }
    })().finally(()=>{
      dispatching=undefined;
      if (requested) { requested=false; wake(); }
      plan();
    });
  }

  function tick() {
    if (!running) return;
    if (!scheduling) {
      scheduling=Promise.resolve().then(()=>scheduler.tick()).then(
        ()=>{ scheduleFailed=false; },()=>{ scheduleFailed=true; }
      ).finally(()=>{
        scheduling=undefined;
        wake();
      });
    }
    wake();
    plan();
  }

  function notification(message) {
    if (message.channel==='hambaft_agents_events') { events?.notify(message.payload); return; }
    if (message.channel!=='hambaft_agents_work') return;
    if (message.payload==='schedule') tick();
    else if (message.payload==='queue') wake();
  }

  function retryListener() {
    if (!running || reconnectTimer) return;
    reconnectTimer=setTimeout(()=>{ reconnectTimer=undefined; connectListener(); },5000);
    reconnectTimer.unref?.();
  }

  function connectionLost() {
    if (listener!==this) return;
    listener=undefined;
    events?.setReady(false);
    this.removeListener('notification',notification);
    this.release(true);
    tick();
    retryListener();
  }

  function connectListener() {
    if (!running || listener || connecting || !store.pool?.connect) return;
    connecting=(async()=>{
      let client;
      try {
        client=await store.pool.connect();
        client.on('error',connectionLost);
        client.on('end',connectionLost);
        client.on('notification',notification);
        await client.query('LISTEN hambaft_agents_work');
        await client.query('LISTEN hambaft_agents_events');
        // Older schemas must retain the one-second polling fallback.
        const ready=await client.query(`SELECT count(*)=2 AS ready FROM pg_trigger
          WHERE NOT tgisinternal AND tgenabled IN ('O','A') AND
          ((tgrelid='hambaft_agents.runs'::regclass AND tgname='agent_runs_wake') OR
           (tgrelid='hambaft_agents.schedules'::regclass AND tgname='agent_schedules_wake'))`);
        if (!running || !ready.rows[0]?.ready) return;
        listener=client;
        client=undefined;
        events?.setReady(true);
        tick();
      } catch { /* Keep polling while the listener is unavailable. */ }
      finally {
        if (client) {
          client.removeListener('notification',notification);
          client.release(true);
        }
      }
    })().finally(()=>{
      connecting=undefined;
      if (running && !listener) retryListener();
    });
  }

  function start() {
    if (running) return;
    running=true;
    tick();
    connectListener();
  }

  async function stop() {
    running=false;
    events?.setReady(false);
    clearTimeout(timer);
    clearTimeout(reconnectTimer);
    reconnectTimer=undefined;
    await connecting;
    if (listener) {
      const client=listener;
      listener=undefined;
      client.removeListener('notification',notification);
      client.release(true);
    }
    await planning;
    await dispatching;
    await scheduling;
    await Promise.all(active);
  }

  return {start,stop,wake};
}
