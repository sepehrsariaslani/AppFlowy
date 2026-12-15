import { useEffect, useState } from 'react';

import { stringToColor } from '@/components/chat/lib/utils';
import { User } from '@/components/chat/types';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';


function HumanQuestion({
  content,
  userId,
  fetchMember,
}: {
  content: string;
  userId: string;
  fetchMember: (uuid: string) => Promise<User>;
}) {
  const [loaded, setLoaded] = useState<{ userId: string; fetchMember: typeof fetchMember; member: User } | null>(null);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const member = await fetchMember(userId);
        if (current) setLoaded({ userId, fetchMember, member });
      } catch {
        // Keep the existing anonymous avatar if a member is unavailable here.
      }
    })();
    return () => { current = false; };
  }, [fetchMember, userId]);

  const name = loaded?.userId === userId && loaded.fetchMember === fetchMember
    ? loaded.member.name || 'Anonymous'
    : 'Anonymous';

  return (
    <div className={`flex w-full gap-2`}>
      <div className={'flex flex-1 items-center justify-end'}>
        <div
          dir='auto'
          className='w-fit max-w-[83%] whitespace-pre-wrap rounded-[16px] bg-muted px-4 py-2 [overflow-wrap:anywhere]'
        >
          {content}
        </div>
      </div>
      <Avatar className={'h-9 w-9 border border-border'}>
        <AvatarFallback
          style={{
            background: stringToColor(name),
          }}
        >
          {name[0]}
        </AvatarFallback>
      </Avatar>
    </div>
  );
}

export default HumanQuestion;
