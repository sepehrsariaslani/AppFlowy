import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import Popover from '@/components/shared/popover';
import { navigation } from '@/lib/config/navigation';
import { DebouncedFunc } from 'lodash-es';
import Link from 'next/link';
import FeaturedCarousel from '@/components/layout/nav/featured-carousel';

function NavbarPopover({
  anchorEl,
  keyboardMenu,
  onClose,
  onExited,
  debounceClose,
  type,
}: {
  debounceClose: DebouncedFunc<() => void>;
  keyboardMenu: boolean;
  onClose: (restoreFocus: boolean) => void;
  onExited: () => void;
  anchorEl?: HTMLButtonElement;
  type?: string;
}) {
  const open = Boolean(anchorEl);
  const panelRef = useRef<HTMLDivElement>(null);
  const pendingKeyboardFocus = useRef(false);
  const focusFirstLink = useCallback(() => {
    if (!pendingKeyboardFocus.current) return;
    const link = panelRef.current?.querySelector<HTMLAnchorElement>('a[href]');

    if (!link) return;
    pendingKeyboardFocus.current = false;
    link.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    pendingKeyboardFocus.current = open && keyboardMenu;
    if (!pendingKeyboardFocus.current) return;
    const frame = requestAnimationFrame(focusFirstLink);

    return () => cancelAnimationFrame(frame);
  }, [open, keyboardMenu, anchorEl, focusFirstLink]);
  const item = useMemo(() => navigation.find((item) => item.key === type), [type]);
  const horizontal = item?.placement === 'left' ? 'right' : item?.placement === 'right' ? 'left' : 'center';
  const renderPopoverContent = useCallback(() => {
    const children = item?.children;

    return (
      <div ref={panelRef} id={`hambaft-nav-panel-${type}`} lang='fa' dir='rtl' className='menu-popover-content'>
        {children?.map((group) =>
          group.key === 'featured' ? (
            <div
              key={group.name}
              className={'group featured'}
            >
              <FeaturedCarousel
                items={group.children || []}
                onNavigate={() => onClose(false)}
              />
            </div>
          ) : (
            <div
              key={group.name}
              className={'group'}
            >
              <p className='py-3 px-6 text-style-h5 font-bold'>{group.name}</p>
              {group.children?.map((item) => (
                <Link
                  target={item.href?.startsWith('https') ? '_blank' : ''}
                  href={item.href || ''}
                  key={item.name}
                  onClick={() => onClose(false)}
                  className={`group-item ${item.desc ? '' : 'items-center'}`}
                >
                  {item.icon && <div className='flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#d6d6d6] bg-white'>{item.icon}</div>}
                  <div className='ms-[16px] flex max-w-[280px] flex-col justify-center gap-1'>
                    <p className='text-font-size-body-standard font-medium'>{item.name}</p>
                    {item.desc && <div className='text-text-style-caption text-text-secondary'>{item.desc}</div>}
                  </div>
                </Link>
              ))}

            </div>
          )
        )}
      </div>
    );
  }, [item, onClose, type]);

  return (
    <Popover
      open={open}
      disableAutoFocus={true}
      disableRestoreFocus={true}
      transformOrigin={{
        vertical: -10,
        horizontal,
      }}
      anchorOrigin={{
        vertical: 'bottom',
        horizontal,
      }}
      anchorEl={anchorEl}
      onClose={(_, reason) => onClose(reason === 'escapeKeyDown' && keyboardMenu)}
      onMouseEnterPaper={() => debounceClose.cancel()}
      onMouseLeavePaper={() => { if (!keyboardMenu) debounceClose(); }}
      TransitionProps={{ onEntered: focusFirstLink, onExited }}
    >
      {renderPopoverContent()}
    </Popover>
  );
}

export default NavbarPopover;
