import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import FolderOutlined from '@mui/icons-material/FolderOutlined';
import HomeOutlined from '@mui/icons-material/HomeOutlined';
import SwipeableViews from '../../src/components/_shared/swipeable-views';
import { SwipeableDrawer } from '@mui/material';

import { useWebSocket } from '../../src/components/ws/useWebSocket';
import { createHotkey, HOT_KEY_NAME } from '../../src/utils/hotkeys';

function Probe() {
  const socket = useWebSocket(null, undefined, false);
  const escape = createHotkey(HOT_KEY_NAME.ESCAPE);
  const matched = escape(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27 }));
  const rejected = !escape(new KeyboardEvent('keydown', { key: 'a', keyCode: 65, which: 65 }));

  return createElement('output', { id: 'result' }, String(Boolean(socket) && matched && rejected),
    createElement(HomeOutlined), createElement(CalendarMonthOutlined), createElement(FolderOutlined),
    createElement(SwipeableViews, null, createElement('div', { 'data-testid': 'mobile-swipe-probe' })),
    createElement(SwipeableDrawer, { open: true, onOpen: () => undefined, onClose: () => undefined },
      createElement('div', { 'data-testid': 'mobile-drawer-probe' }, 'Drawer')));
}

document.getElementById('root')!.dataset.swipeTypes = `${typeof SwipeableViews},${typeof SwipeableDrawer}`;
createRoot(document.getElementById('root')!).render(createElement(Probe));
