import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';

import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './styles.css';
import { Studio, type StudioInit } from './studio';
import { WorkspaceAdmin } from './workspace-admin';
import { explorerThemeTokens } from '../../file-explorer/src/theme';
import type { CSSProperties } from 'react';

function App() {
  const [init, setInit] = useState<StudioInit>();
  useEffect(() => {
    const receive = (event: MessageEvent<unknown>) => {
      if (event.source !== parent || event.origin !== location.origin || !event.data || typeof event.data !== 'object') return;
      const data = event.data as StudioInit;
      if (data.type !== 'worker-studio-init' || !['fa','en'].includes(data.language) ||
          !['light','dark'].includes(data.mode) || !data.labels) return;
      document.documentElement.lang = data.language;
      document.documentElement.dir = data.language === 'fa' ? 'rtl' : 'ltr';
      setInit(data);
    };
    addEventListener('message',receive);
    parent.postMessage({ type:'worker-studio-ready' },location.origin);
    return () => removeEventListener('message',receive);
  }, []);
  if (!init) return null;
  return <Theme theme={neutralTheme} mode={init.mode}><div style={explorerThemeTokens({}) as CSSProperties}>
    {init.workspaceAdmin ? <WorkspaceAdmin init={init} /> : <Studio init={init} />}
  </div></Theme>;
}
createRoot(document.getElementById('root')!).render(<App />);
