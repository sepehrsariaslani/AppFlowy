'use client';

import HeroDesc from '@/components/shared/hero-desc';
import { Button } from '@/components/ui/button';
import { useClient } from '@/lib/hooks/use-client';
import { hambaftWorkspaceAction, webApplicationUrl } from '@/lib/web-application';
import React, { useEffect, useRef } from 'react';
import { useInView } from 'framer-motion';
import { collectEvent, EventName } from '@/lib/collect';
import Link from 'next/link';

function MainDownload({ showDesc = true, persian = false }: { showDesc?: boolean; persian?: boolean }) {
  const ref = useRef(null);
  const { isClient } = useClient();
  const inView = useInView(ref, {
    once: true,
  });

  useEffect(() => {
    if (inView && isClient) {
      collectEvent(EventName.homePageDownloadBtn, {
        type: 'view',
      });
    }
  }, [isClient, inView]);
  return (
    <div ref={ref} className={'flex flex-col items-center gap-5 max-sm:w-full'}>
      <div
        className={
          'flex w-full items-center justify-center gap-3 max-sm:mx-auto max-sm:w-full max-sm:max-w-[300px] max-sm:flex-col max-sm:gap-3'
        }
      >
        <Button
          asChild
          size={'xl'}
          className={
            'flex-1 rounded-lg bg-night-blue text-white transition-colors hover:bg-[#2C254C] max-sm:w-full max-sm:flex-none'
          }
        >
          <Link
            href={
              persian
                ? '/product'
                : 'https://appflowy.com/docs/Step-by-step-Self-Hosting-Guide---From-Zero-to-Production'
            }
            target={persian ? undefined : '_blank'}
            rel={persian ? undefined : 'noopener noreferrer'}
            onClick={() => {
              if (!persian) {
                collectEvent(EventName.homePageDownloadBtn, { type: 'click' });
              }
            }}
          >
            {persian ? 'آشنایی با امکانات هم‌بافت' : 'Self-host AppFlowy'}
          </Link>
        </Button>
        <Button asChild size={'xl'} variant={'outline'} className={'h-[48px] max-sm:w-full'}>
          <Link
            href={persian ? hambaftWorkspaceAction.href : webApplicationUrl}
            data-testid={persian ? 'hambaft-hero-workspace' : undefined}
            onClick={() => {
              if (persian && hambaftWorkspaceAction.href.startsWith('/#')) return;
              collectEvent(EventName.homePageTryForFreeBtn, { type: 'click' });
            }}
          >
            {persian ? hambaftWorkspaceAction.label : 'Get started free'}
          </Link>
        </Button>
      </div>

      {showDesc && <HeroDesc inView={inView} persian={persian} />}
    </div>
  );
}

export default MainDownload;
