import Drawer from '@mui/material/Drawer';
import type { ReactNode } from 'react';

import { ReactComponent as AIChatMark } from '@/assets/icons/ai_chat.svg';

export const chatComposerSurfaceClass = 'relative rounded-2xl border border-border-primary bg-background-primary shadow-sm transition-colors focus-within:border-border-theme-thick';

export function ChatComposerSurface({ children }: { children: ReactNode }) {
  return <div className={chatComposerSurfaceClass}>{children}</div>;
}

export function ChatSidePanel({ children, label, testId, direction, elevated = false }: {
  children: ReactNode; label: string; testId?: string; direction?: string; elevated?: boolean;
}) {
  return <Drawer anchor='right' variant='persistent' open
    PaperProps={{
      className: 'flex h-full flex-col overflow-hidden border-l border-border-primary bg-background-primary text-text-primary',
      sx: { width: 'min(520px, 100vw)', ...(elevated ? { zIndex:1350 } : {}) },
    }}>
    <aside dir={direction} data-testid={testId} aria-label={label} className='flex h-full min-h-0 flex-col'>
      {children}
    </aside>
  </Drawer>;
}

export function ChatPanelHeader({ children }: { children: ReactNode }) {
  return <header className='relative z-20 flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-border-primary px-3'>
    {children}
  </header>;
}

export function ChatPanelMark() {
  return <div aria-hidden='true' className='flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border-primary bg-background-primary shadow-sm'>
    <AIChatMark className='h-5 w-5 text-text-primary' />
  </div>;
}
