// Adapted from Nod src/web/components/browser-screen.tsx (Apache-2.0).
// Copyright 2026 n8n GmbH. See licenses/nod/LICENSE and NOTICE.
import { useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Card } from '@astryxdesign/core/Card';
import type { Labels } from '../labels';
import type { BrowserSession } from '../types';
import { rpc } from '../rpc';

export function BrowserScreen({ session, labels: l, onStopped, onSaved }: {
  session: BrowserSession; labels: Labels; onStopped: () => void; onSaved: () => void;
}) {
  const [error, setError] = useState(false);
  const [screen, setScreen] = useState('');
  const [text, setText] = useState('');
  const [key, setKey] = useState('Enter');
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  const finished = useRef(false);
  useEffect(() => {
    live.current = true;
    let timer: ReturnType<typeof setTimeout>;
    async function frame() {
      if (!live.current) return;
      if (!document.hidden) {
        try {
          const result = await rpc<{ frame: string }>('browserFrame', { id: session.id });
          if (live.current) { setScreen(result.frame); setError(false); }
        } catch { if (live.current) { setScreen(''); setError(true); } }
      }
      if (live.current) timer = setTimeout(() => void frame(), 1500);
    }
    void frame();
    return () => {
      live.current = false; clearTimeout(timer);
      if (!finished.current) void rpc('browserClose',{id:session.id}).catch(()=>{});
    };
  }, [session.id]);
  async function action(operation: string, value: Record<string, unknown>, finish?: () => void) {
    setBusy(true);
    try { await rpc(operation, { id: session.id, ...value }); setError(false); if (finish) { finished.current=true; finish(); } }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  return <Card><div className="studio-stack">
    <strong>{l.browserView}</strong><p className="muted">{l.browserNotice}</p>
    {error && <p role="alert">{l.error}</p>}
    {screen && <img className="browser-frame" src={screen} alt={l.browserView} onClick={event => {
      if (busy) return;
      const image = event.currentTarget, rect = image.getBoundingClientRect();
      void action('browserInput', { type:'click',
        x:Math.floor((event.clientX - rect.left) * image.naturalWidth / rect.width),
        y:Math.floor((event.clientY - rect.top) * image.naturalHeight / rect.height) });
    }} />}
    <TextInput label={l.browserInput} type="password" value={text} onChange={setText} />
    <div className="studio-row">
      <Button label={l.send} isDisabled={busy || !text} onClick={() => void action('browserInput', { type:'text', text }, () => setText(''))} />
      <TextInput label={l.key} value={key} onChange={setKey} />
      <Button label={l.send} isDisabled={busy} onClick={() => void action('browserInput', { type:'key', text:key })} />
    </div>
    <div className="studio-row">
      <Button label={l.finishLogin} variant="primary" isDisabled={busy} onClick={() => void action('browserSave', {}, onSaved)} />
      <Button label={l.close} variant="secondary" isDisabled={busy} onClick={() => void action('browserClose', {}, onStopped)} />
    </div>
  </div></Card>;
}
