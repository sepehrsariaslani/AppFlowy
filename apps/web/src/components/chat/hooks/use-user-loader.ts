import { useCallback, useMemo } from 'react';

import { useChatContext } from '@/components/chat/chat/context';
import { User } from '@/components/chat/types';

export function useUserLoader() {
  const { requestInstance, chatId } = useChatContext();
  // Only share lookups within the current chat/request. An older response
  // can settle its own promise but never populate the new cache.
  const users = useMemo(() => new Map<string, Promise<User>>(), [chatId, requestInstance]);

  const fetchMember = useCallback((uuid: string) => {
    const existing = users.get(uuid);
    if (existing) return existing;

    const pending = requestInstance.getMember(uuid).catch((error: unknown) => {
      users.delete(uuid);
      throw error;
    });

    users.set(uuid, pending);
    return pending;
  }, [requestInstance, users]);

  return { fetchMember };
}
