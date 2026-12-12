'use client';
import Check from '@/components/icons/check';
import LinkIcon from '@/components/icons/link-icon';
import LinkedInIcon from '@/components/icons/linked-in-icon';
import Twitter from '@/components/icons/twitter';
import { cn, shareToLinkedIn, shareToTwitter } from '@/lib/utils';
import { Tooltip } from '@mui/material';
import React, { useEffect, useMemo } from 'react';

function Share({ compact = false, content, copyLinkIcon, persian = false }: {
  compact?: boolean;
  content: string;
  copyLinkIcon?: React.ReactNode;
  persian?: boolean;
}) {
  const link = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return window.location.href;
  }, []);
  const [copyState, setCopyState] = React.useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const copyInFlight = React.useRef(false);
  const [ready, setReady] = React.useState(false);

  useEffect(() => setReady(true), []);
  const copiedLink = copyState === 'copied';
  const copyLabel = persian ? 'کپی پیوند قالب' : 'Copy article link';
  const copiedLabel = persian ? 'پیوند کپی شد.' : 'Link copied.';
  const failedLabel = persian ? 'پیوند کپی نشد. دوباره امتحان کنید.' : 'The link could not be copied. Try again.';
  const copyLink = async () => {
    if (!ready || copyInFlight.current) return;
    copyInFlight.current = true;
    setCopyState('copying');
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    } finally {
      copyInFlight.current = false;
    }
  };

  return (
    <>
      <div className={cn('share', compact && 'share-compact')}>
        <button aria-label={persian ? 'اشتراک‌گذاری در ایکس' : 'Share on X'} onClick={() => shareToTwitter(link, content)} disabled={!ready} type='button'>
          <Twitter />
        </button>
        <button aria-label={persian ? 'اشتراک‌گذاری در لینکدین' : 'Share on LinkedIn'} onClick={() => shareToLinkedIn(link, content)} disabled={!ready} type='button'>
          <LinkedInIcon />
        </button>

        <Tooltip title={ready ? (copiedLink ? copiedLabel : copyLabel) : ''} placement={'top'}>
          <button
            aria-label={copyLabel}
            aria-busy={copyState === 'copying'}
            disabled={!ready}
            onClick={() => void copyLink()}
            type='button'
          >
            {copiedLink ? <Check /> : copyLinkIcon ?? <LinkIcon />}
          </button>
        </Tooltip>
      </div>
      <p role='status' data-testid='share-copy-status' className={copyState === 'failed' ? 'mt-1 text-xs' : 'sr-only'}>
        {copiedLink ? copiedLabel : copyState === 'failed' ? failedLabel : ''}
      </p>
    </>
  );
}

export default Share;
