import React, { useContext, useEffect } from 'react';
import Link from 'next/link';
import { GitContext } from '@/lib/hooks/use-git-context';
import { collectEvent, EventName } from '@/lib/collect';

function HeroDesc({ inView, persian = false }: { inView?: boolean; persian?: boolean }) {
  const gitData = useContext(GitContext);

  useEffect(() => {
    if (inView) {
      [EventName.homePageMorePlatformsLink, EventName.homePageWhatIsNewLink, EventName.homePageGetTemplatesLink].forEach(
        (eventName) => {
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore
          collectEvent(eventName, {
            type: 'view',
          });
        }
      );
    }
  }, [inView]);

  const onClick = (eventName: EventName) => {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    collectEvent(eventName, {
      type: 'click',
    });
  };

  return (
    <div
      className={`hero-desc text-style-caption flex flex-col gap-2 text-center sm:flex-row sm:gap-4 ${
        persian ? 'text-text-secondary' : 'text-[#854CFF]'
      }`}
    >
      <Link
        className={`text-sm no-underline ${
          persian ? 'text-text-secondary hover:text-text-primary' : 'hover:text-[#6931E2]'
        }`}
        onClick={() => onClick(EventName.homePageWhatIsNewLink)}
        href={persian ? '/updates' : '/what-is-new'}
      >
        {persian ? 'تازه‌های نسخه' : gitData?.lastVersion ? `What's new in ${gitData.lastVersion}` : "What's new"}
      </Link>
      <span className='hidden text-gray-300 sm:flex'>{`|`}</span>
      <Link
        className={`text-sm no-underline ${
          persian ? 'text-text-secondary hover:text-text-primary' : 'hover:text-[#6931E2]'
        }`}
        onClick={() => onClick(EventName.homePageGetTemplatesLink)}
        href={persian ? '/starter-kits' : '/templates'}
      >
        {persian ? 'قالب‌های آماده' : 'Get templates'}
      </Link>
      <span className='hidden text-gray-300 sm:flex'>{`|`}</span>
      <Link
        className={`text-sm no-underline ${
          persian ? 'text-text-secondary hover:text-text-primary' : 'hover:text-[#6931E2]'
        }`}
        onClick={() => onClick(EventName.homePageMorePlatformsLink)}
        href={'/download#across'}
      >
        {persian ? 'نسخه‌های هم‌بافت' : 'More platforms'}
      </Link>
    </div>
  );
}

export default HeroDesc;
