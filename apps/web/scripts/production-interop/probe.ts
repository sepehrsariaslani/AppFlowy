import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { useWebSocket } from '../../src/components/ws/useWebSocket';
import { createHotkey, HOT_KEY_NAME } from '../../src/utils/hotkeys';

function Probe() {
  const socket = useWebSocket(null, undefined, false);
  const escape = createHotkey(HOT_KEY_NAME.ESCAPE);
  const matched = escape(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27 }));
  const rejected = !escape(new KeyboardEvent('keydown', { key: 'a', keyCode: 65, which: 65 }));

  return createElement('output', { id: 'result' }, String(Boolean(socket) && matched && rejected));
}

createRoot(document.getElementById('root')!).render(createElement(Probe));
