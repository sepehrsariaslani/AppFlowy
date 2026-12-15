import Tooltip from '@mui/material/Tooltip';
import { memo, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ReactComponent as MoreIcon } from '@/assets/ai-transcript/summary-more.svg';
import { Popover } from '@/components/_shared/popover';
import { Button } from '@/components/ui/button';

import type { CopyMeta } from './ai-meeting.utils';

interface AIMeetingMoreMenuProps {
  activeCopyItem: CopyMeta;
  onCopy: () => Promise<boolean | void>;
  onDownloadTranscript?: () => void;
  onDownloadSubtitles?: () => void;
}

export const AIMeetingMoreMenu = memo(({ activeCopyItem, onCopy, onDownloadTranscript, onDownloadSubtitles }: AIMeetingMoreMenuProps) => {
  const { t } = useTranslation();
  const [menuSession, setMenuSession] = useState<{ anchor: HTMLElement } | null>(null);
  const menuOpen = Boolean(menuSession);
  const handleMenuClose = useCallback(() => setMenuSession(null), []);

  const handleCopyClick = useCallback(async () => {
    await onCopy();
    setMenuSession((current) => current === menuSession ? null : current);
  }, [menuSession, onCopy]);

  return (
    <>
      <Button
        type='button'
        variant='ghost'
        size='icon-lg'
        aria-label={t('document.aiMeeting.regenerate.moreActions')}
        aria-expanded={menuOpen}
        onClick={(event) => setMenuSession({ anchor: event.currentTarget })}
        className='rounded-lg p-1.5 text-icon-secondary'
      >
        <MoreIcon aria-hidden className="h-5 w-5 [&_[fill='#6F748C']]:fill-current [&_[stroke]]:stroke-current" />
      </Button>
      <Popover
        open={menuOpen}
        anchorEl={menuSession?.anchor ?? null}
        onClose={handleMenuClose}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'right',
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'right',
        }}
      >
        <div className="flex w-[240px] flex-col p-2 text-sm">
          {activeCopyItem.hasContent ? (
            <button
              type="button"
              className="flex items-center gap-2 rounded-md px-3 py-2 text-start text-text-primary hover:bg-fill-list-hover"
              onClick={() => { void handleCopyClick(); }}
            >
              {t(activeCopyItem.labelKey)}
            </button>
          ) : (
            <Tooltip title={t('document.aiMeeting.copy.noContent')}>
              <span>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-start text-text-tertiary"
                  disabled
                >
                  {t(activeCopyItem.labelKey)}
                </button>
              </span>
            </Tooltip>
          )}
          {onDownloadTranscript && (
            <button type='button' className='rounded-md px-3 py-2 text-start text-text-primary hover:bg-fill-list-hover'
              onClick={() => { onDownloadTranscript(); handleMenuClose(); }}>
              {t('document.aiMeeting.downloadTranscript.label')}
            </button>
          )}
          {onDownloadSubtitles && (
            <button type='button' className='rounded-md px-3 py-2 text-start text-text-primary hover:bg-fill-list-hover'
              onClick={() => { onDownloadSubtitles(); handleMenuClose(); }}>
              {t('document.aiMeeting.downloadTranscript.subtitles')}
            </button>
          )}
        </div>
      </Popover>
    </>
  );
});

AIMeetingMoreMenu.displayName = 'AIMeetingMoreMenu';
