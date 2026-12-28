'use client';
import { hambaftWorkspaceAction } from '@/lib/web-application';
import React, { useEffect, useMemo, useState } from 'react';
import HambaftWordmark from '@/components/layout/hambaft-wordmark';
import { navigation } from '@/lib/config/navigation';
import Link from 'next/link';
// import GithubBtn from '@/components/shared/github-btn';
import { Button } from '@/components/ui/button';
import useScroll from '@/lib/hooks/use-scroll';
import debounce from 'lodash-es/debounce';
import NavbarItem from '@/components/layout/nav/navbar-item';
import NavbarPopover from '@/components/layout/nav/navbar-popover';
import Menu from '@/components/icons/menu';
import DrawerNavbar from '@/components/layout/nav/drawer-nav';
import { collectEvent, EventName } from '@/lib/collect';
import { useInView } from 'framer-motion';

const closeDuration = 200;

function Navbar() {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, {
    once: true,
  });
  const scrolled = useScroll();
  const [popoverType, setPopoverType] = useState<string | undefined>();
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | undefined>();
  const [keyboardMenu, setKeyboardMenu] = useState(false);
  const debounceClose = useMemo(() => debounce(() => setAnchorEl(undefined), closeDuration), []);
  const restoreFocus = React.useRef<HTMLButtonElement>();

  useEffect(() => () => debounceClose.cancel(), [debounceClose]);

  const openPopover = (key: string, anchor: HTMLButtonElement, keyboard: boolean) => {
    debounceClose.cancel();
    restoreFocus.current = undefined;
    setPopoverType(key);
    setAnchorEl(anchor);
    setKeyboardMenu(keyboard);
  };

  const closePopover = (restore: boolean) => {
    debounceClose.cancel();
    restoreFocus.current = restore ? anchorEl : undefined;
    setAnchorEl(undefined);
    setKeyboardMenu(false);
  };
  const [openDrawer, setOpenDrawer] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => { setReady(true); }, []);
  useEffect(() => {
    if (!inView) return;
    collectEvent(EventName.navigatorStartForFreeBtn, {
      type: 'view',
    });
  }, [inView]);

  return (

    <nav lang='fa' dir='rtl' aria-label='منوی اصلی هم‌بافت' className={`appflowy-navbar ${scrolled ? 'sticky' : ''}`}>
      {/* Logo */}
      <div className={'logo-wrapper'}>
        <Link
          href={'/'}
          className={'logo inline-flex items-center text-black dark:text-white'}
          aria-label={'خانهٔ هم‌بافت'}
        >
          <HambaftWordmark />
        </Link>
      </div>

      {/* Navigation */}
      <div className={'navigation'}>
        {navigation.map((item) => (
          <NavbarItem
            item={item}
            ready={ready}
            onMouseEnter={(event) => {
              if (!keyboardMenu) openPopover(item.key, event.currentTarget, false);
            }}
            onMouseLeave={() => {
              if (!keyboardMenu) debounceClose();
            }}
            onOpen={(anchor, keyboard) => openPopover(item.key, anchor, keyboard)}
            key={item.key}
            isPopoverOpen={item.key === popoverType && anchorEl !== undefined}
          />
        ))}
      </div>
      <div className={'navbar-right flex items-center'}>
        {/* Star Button */}
        {/* <div className={'navbar-btn-github'}>
          <GithubBtn />
        </div> */}

        <div className='navbar-contact max-lg:hidden'>
          <Button variant='outline' size='lg' asChild>
            <Link href='/help/contact' data-testid='hambaft-header-contact'>راهنما و پشتیبانی</Link>
          </Button>
        </div>

        {/* باز کردن نسخهٔ وب Button */}
        <div
          ref={ref}
          className={'navbar-btn-download'}
        >
          <Button
            asChild
            size={'lg'}
            className={'rounded-lg bg-primary px-5 text-sm text-white transition-colors hover:bg-[#345781]'}
          >
            <Link
              onClick={() => {
                collectEvent(EventName.navigatorStartForFreeBtn, {
                  type: 'click',
                });
              }}
              data-testid='hambaft-header-workspace'
              href={hambaftWorkspaceAction.href}
            >
              {hambaftWorkspaceAction.label}
            </Link>
          </Button>
        </div>
        <button
          type='button'
          aria-label='باز کردن منو'
          aria-controls='hambaft-mobile-menu'
          aria-expanded={openDrawer}
          disabled={!ready}
          onClick={() => setOpenDrawer(true)}
          className={'trigger-btn'}
        >
          <Menu />
        </button>
      </div>
      <NavbarPopover
        type={popoverType}
        anchorEl={anchorEl}
        keyboardMenu={keyboardMenu}
        onClose={closePopover}
        onExited={() => {
          const target = restoreFocus.current;

          restoreFocus.current = undefined;
          if (target?.isConnected) target.focus({ preventScroll: true });
        }}
        debounceClose={debounceClose}
      />
      <DrawerNavbar
        onClose={() => setOpenDrawer(false)}
        open={openDrawer}
      />
    </nav>
  );
}

export default Navbar;
