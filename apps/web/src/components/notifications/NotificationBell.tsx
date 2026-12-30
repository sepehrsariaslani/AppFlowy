import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Bell, Inbox } from 'lucide-react';

import { useAppLocale } from '@/i18n/useAppLocale';
import { getTextDirection } from '@/i18n/document-locale';
import { useCurrentWorkspaceIdOptional } from '@/components/app/app.hooks';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import NotificationPanel from './NotificationPanel';
import { useNotifications } from './useNotifications';

function NotificationBell({ mobileNav = false }: { mobileNav?: boolean } = {}) {
  const { t } = useTranslation();
  const locale = useAppLocale();
  const workspaceId = useCurrentWorkspaceIdOptional();
  const hook = useNotifications(workspaceId);
  const { hasLoaded, isLoading, refresh, unreadCount } = hook;
  const [open, setOpen] = useState(false);
  const handleClose = useCallback(() => setOpen(false), []);
  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);

      if (nextOpen && !hasLoaded && !isLoading) {
        void refresh();
      }
    },
    [hasLoaded, isLoading, refresh]
  );

  if (!workspaceId) return null;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      {mobileNav ? (
        <PopoverTrigger asChild>
          <button
            type='button'
            data-haf-analytics-target='mobile-notifications'
            aria-label={t('mobileNavigation.notifications')}
            aria-expanded={open}
            className='relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-icon-secondary hover:bg-fill-content-hover hover:text-icon-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-theme-thick'
          >
            <Bell aria-hidden='true' className='h-5 w-5' />
            {unreadCount > 0 && <span className='absolute right-[calc(50%-14px)] top-2 h-2 w-2 rounded-full bg-fill-error-thick' />}
            <span className='max-w-full truncate text-[11px] leading-4'>{t('mobileNavigation.notifications')}</span>
          </button>
        </PopoverTrigger>
      ) : (
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            {/* Desktop: SizedBox.square(28), Stack with bell + red dot top-right */}
            <button
              data-haf-analytics-target='desktop-notifications'
              aria-label={t('settings.notifications.tabs.inbox')}
              aria-expanded={open}
              className={
                'relative flex h-7 w-7 shrink-0 items-center justify-center rounded-300 text-icon-secondary hover:bg-fill-content-hover hover:text-icon-primary'
              }
            >
              <Inbox aria-hidden='true' className={'h-5 w-5'} />
              {unreadCount > 0 && (
                <span
                  className={
                    'absolute right-0 top-0 h-2 w-2 rounded-full bg-fill-error-thick'
                  }
                />
              )}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>
          {t('settings.notifications.tabs.inbox')}
        </TooltipContent>
      </Tooltip>
      )}
      <PopoverContent
        align={mobileNav ? 'center' : 'start'}
        side={mobileNav ? 'top' : getTextDirection(locale) === 'rtl' ? 'left' : 'right'}
        sideOffset={mobileNav ? 10 : 8}
        collisionPadding={8}
        className={mobileNav ? 'max-h-[min(78dvh,640px)] w-[min(380px,calc(100vw-16px))] overflow-y-auto p-0' : 'w-auto max-w-[calc(100vw-16px)] p-0'}
      >
        <NotificationPanel hook={hook} onClose={handleClose} />
      </PopoverContent>
    </Popover>
  );
}

export default NotificationBell;
