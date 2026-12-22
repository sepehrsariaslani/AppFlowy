import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './styles.css';
import { Studio } from './studio';
import type { Init } from './types';

function App() {
  const [init, setInit] = useState<Init>();
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== parent || event.origin !== location.origin || event.data?.type !== 'agent-studio-init' ||
          !['fa','en'].includes(event.data.language) || !['light','dark'].includes(event.data.mode)) return;
      document.documentElement.lang = event.data.language;
      document.documentElement.dir = event.data.language === 'fa' ? 'rtl' : 'ltr';
      setInit(event.data as Init);
    };
    addEventListener('message', receive);
    parent.postMessage({ type: 'agent-studio-ready' }, location.origin);
    return () => removeEventListener('message', receive);
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(() => parent.postMessage({
      type: 'agent-studio-height', height: Math.ceil(document.getElementById('root')?.scrollHeight ?? 0),
    }, location.origin));
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);
  return init ? <Theme theme={neutralTheme} mode={init.mode}><Studio init={init} /></Theme> : null;
}
createRoot(document.getElementById('root')!).render(<App />);
