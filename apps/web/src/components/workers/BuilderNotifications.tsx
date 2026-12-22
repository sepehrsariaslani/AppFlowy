import { Bell } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { agentApi } from '@/components/app/agents/api';
import { AppOperationsContext } from '@/components/app/contexts/AppOperationsContext';
import { Button } from '@/components/ui/button';

type Completion = { id: string; chat_id: string; page_id: string | null; status: string };
const openChats = new Map<string,number>();
const chatKey = (workspace: string, chat: string) => workspace + ':' + chat;

export function useBuilderPresence(workspace: string, chat?: string) {
  useEffect(() => {
    if (!chat) return;
    const key = chatKey(workspace,chat);
    openChats.set(key,(openChats.get(key) ?? 0)+1);
    return () => {
      const count = (openChats.get(key) ?? 1)-1;
      if (count) openChats.set(key,count);
      else openChats.delete(key);
    };
  }, [workspace,chat]);
}

export function BuilderNotificationPermission() {
  const { t } = useTranslation();
  const [permission,setPermission] = useState(() => typeof Notification === 'undefined' ? 'unavailable' : Notification.permission);
  if (permission !== 'default') return null;
  return <Button type='button' variant='ghost' size='icon' aria-label={t('componentBuilder.enableNotifications')}
    title={t('componentBuilder.enableNotifications')} onClick={() => {
      void Notification.requestPermission().then(setPermission).catch(() => setPermission('denied'));
    }}><Bell size={18} /></Button>;
}

export function BuilderNotifications({ workspace }: { workspace?: string }) {
  const { t } = useTranslation();
  const operations = useContext(AppOperationsContext);
  useEffect(() => {
    if (!workspace) return;
    const controller = new AbortController();
    let running = false;
    const poll = async () => {
      if (running) return;
      running = true;
      try {
        const prefix = workspace + ':';
        const open = document.visibilityState === 'visible'
          ? [...openChats.keys()].filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length)) : [];
        const items = await agentApi<Completion[]>(workspace,'builder-notifications','POST',{openChats:open},controller.signal);
        if (controller.signal.aborted) return;
        for (const item of items) {
          if (document.visibilityState === 'visible' && openChats.has(chatKey(workspace,item.chat_id))) continue;
          const message = t(item.status === 'approval' ? (item.page_id ? 'componentBuilder.needsApproval' : 'componentBuilder.chatNeedsApproval')
            : item.page_id ? (item.status === 'completed' ? 'componentBuilder.completed' : 'componentBuilder.failed')
              : (item.status === 'completed' ? 'componentBuilder.chatCompleted' : 'componentBuilder.chatFailed'));
          const open = () => {
            if (item.page_id && operations) void operations.toView(item.page_id);
            else window.dispatchEvent(new CustomEvent('hambaft-open-agent-chat',{detail:{workspace,chatId:item.chat_id}}));
          };
          const options = { action:{label:t(item.page_id && operations ? 'componentBuilder.openPage' : 'componentBuilder.openChat'),onClick:open} };
          if (item.status === 'approval') toast.info(message,options);
          else if (item.status === 'completed') toast.success(message,options);
          else toast.error(message,options);
          if (document.visibilityState === 'hidden' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              const notification = new Notification(message,{tag:'hambaft-builder-'+item.id});
              notification.onclick = () => { window.focus(); open(); notification.close(); };
            } catch { /* The in-app notification remains available. */ }
          }
        }
      } catch { /* A later poll retries when the service is available. */ }
      finally { running = false; }
    };
    void poll();
    const timer = window.setInterval(() => void poll(),15000);
    const onFocus = () => void poll();
    window.addEventListener('focus',onFocus);
    document.addEventListener('visibilitychange',onFocus);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus',onFocus);
      document.removeEventListener('visibilitychange',onFocus);
    };
  }, [workspace,operations,t]);
  return null;
}
