import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';

import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './styles.css';

import { isRecord, type ExplorerInit } from '../contracts';
import { Explorer } from './Explorer';
import { explorerThemeTokens } from './theme';

function App() {
  const [init, setInit] = useState<ExplorerInit | null>(null);
  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (event.source !== window.parent || event.origin !== window.location.origin || !isRecord(event.data)) return;
      const data = event.data;
      if (data.type !== 'file-explorer-init' || !['fa', 'en'].includes(String(data.language))
        || !['light', 'dark'].includes(String(data.mode)) || !isRecord(data.labels) || !isRecord(data.tokens)
        || !Object.values(data.labels).every((v) => typeof v === 'string')
        || !Object.values(data.tokens).every((v) => typeof v === 'string')
        || typeof data.linkBase !== 'string' || typeof data.canWrite !== 'boolean'
        || !(data.initialId === null || typeof data.initialId === 'string')) return;
      setInit(data as unknown as ExplorerInit);
    };
    window.addEventListener('message', receive);
    window.parent.postMessage({ type: 'file-explorer-ready' }, window.location.origin);
    return () => window.removeEventListener('message', receive);
  }, []);
  const tokens = useMemo(() => init ? explorerThemeTokens(init.tokens) : null, [init]);
  useLayoutEffect(() => {
    if (!init || !tokens) return;
    const root = document.documentElement;
    root.lang = init.language;
    root.dir = init.language === 'fa' ? 'rtl' : 'ltr';
    for (const [key, value] of Object.entries(tokens)) root.style.setProperty(key, value);
    return () => { for (const key of Object.keys(tokens)) root.style.removeProperty(key); };
  }, [init, tokens]);
  if (!init || !tokens) return null;
  return <Theme theme={neutralTheme} mode={init.mode}>
    <div className='explorer-theme' style={tokens as CSSProperties}><Explorer init={init} /></div>
  </Theme>;
}

createRoot(document.getElementById('root')!).render(<App />);
