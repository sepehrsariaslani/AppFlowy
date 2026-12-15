import type { EditorData } from '@appflowyinc/editor';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { useChatContext } from '@/components/chat/chat/context';
import { SearchInput } from '@/components/chat/components/ui/search-input';
import { useViewContentInserter } from '@/components/chat/hooks/use-view-content-inserter';
import { useEditorContext } from '@/components/chat/provider/editor-provider';
import { useViewLoader } from '@/components/chat/provider/view-loader-provider';
import { ChatMessage } from '@/components/chat/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';

import { SpaceList } from '../add-messages-to-page-wrapper/space-list';

type SavePlan = {
  scope: string;
  target: string;
  title: string;
  mode: 'append' | 'new';
  newPageName?: string;
  blocks: EditorData;
  messages: Array<{ id: number; text: string }>;
};

function wordSnapshot(messages: ChatMessage[]) {
  return [...messages].reverse().map(({ message_id, content }) => ({
    id: message_id,
    text: typeof content === 'string' ? content : '',
  }));
}

export function AddMessageToPageWrapper({
  onFinished,
  messages,
  children,
}: {
  messages: ChatMessage[];
  children?: React.ReactNode;
  onFinished?: () => void;
}) {
  const { openingViewId, chatId, workspaceId } = useChatContext();
  const { getView } = useViewLoader();
  const { getEditor } = useEditorContext();
  const { createViewWithContent, insertContentToView } = useViewContentInserter();
  const { t } = useTranslation();
  const scope = JSON.stringify([workspaceId, chatId, openingViewId]);
  const latest = useRef({ scope, messages });
  latest.current = { scope, messages };
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const [searchValue, setSearchValue] = useState('');
  const [chooseOpen, setChooseOpen] = useState(false);
  const [pending, setPending] = useState<SavePlan>();
  const [saving, setSaving] = useState(false);
  const [saveUnconfirmed, setSaveUnconfirmed] = useState(false);
  const attempt = useRef(0);
  const busy = useRef(false);
  const active = pending?.scope === scope ? pending : undefined;

  async function prepare(target: string, mode: 'append' | 'new') {
    if (!target || busy.current) return;
    const revision = ++attempt.current;
    const current = () => mounted.current && latest.current.scope === scope && attempt.current === revision;
    try {
      const selected = wordSnapshot(messages);
      const source = selected.map(({ id }) => getEditor(id)?.getData());
      if (!source.length || source.some((blocks) => !blocks?.length)) {
        toast.error(t('chat.addMessageToPage.notReady'));
        return;
      }
      const blocks = JSON.parse(JSON.stringify(source.flat())) as EditorData;
      const destination = await getView(target, false);
      if (!current()) return;
      if (!destination || destination.view_id !== target) {
        toast.error(t('chat.addMessageToPage.destinationUnavailable'));
        return;
      }
      const chat = mode === 'new' ? await getView(chatId, false) : undefined;
      if (!current()) return;
      const newPageName = mode === 'new' ? t('chat.addMessageToPage.snapshotTitle', {
        name: chat?.name || t('chat.view.placeholder'),
      }) : undefined;
      setChooseOpen(false);
      setSaveUnconfirmed(false);
      setPending({ scope, target, title: destination.name || t('chat.view.placeholder'), mode, newPageName, blocks, messages: selected });
    } catch {
      if (current()) toast.error(t('chat.addMessageToPage.notReady'));
    }
  }

  async function confirm(plan: SavePlan) {
    if (busy.current || saveUnconfirmed || latest.current.scope !== plan.scope) return;
    if (JSON.stringify(wordSnapshot(latest.current.messages)) !== JSON.stringify(plan.messages)) {
      toast.error(t('chat.addMessageToPage.answerChanged'));
      setPending(undefined);
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      if (plan.mode === 'new' && plan.newPageName) await createViewWithContent(plan.target, plan.newPageName, plan.blocks);
      else await insertContentToView(plan.target, plan.blocks);
      if (!mounted.current || latest.current.scope !== plan.scope) return;
      toast.success(t('chat.success.addMessageToPage', { name: plan.newPageName || plan.title }));
      setPending(undefined);
      onFinished?.();
    } catch {
      // A network failure need not mean that the server discarded the request.
      if (mounted.current && latest.current.scope === plan.scope) setSaveUnconfirmed(true);
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return (
    <>
      {openingViewId ? <div onClick={() => void prepare(openingViewId, 'append')}>{children}</div> : (
        <Popover modal open={chooseOpen} onOpenChange={(open) => {
          if (!open) attempt.current += 1;
          setChooseOpen(open);
        }}>
          <PopoverTrigger asChild><div className='h-7'>{children}</div></PopoverTrigger>
          <PopoverContent onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}>
            <div className='flex h-fit max-h-[360px] min-h-[200px] w-[min(300px,calc(100vw-2rem))] flex-col'>
              <Label className='px-2 pt-2 font-normal'>{t('chat.addMessageToPage.placeholder')}</Label>
              <SearchInput value={searchValue} onChange={setSearchValue} className='m-2'/>
              <Separator />
              <div className='appflowy-scrollbar flex-1 overflow-y-auto overflow-x-hidden p-2'>
                <SpaceList onCreateViewWithContent={(id) => void prepare(id, 'new')}
                  onInsertContentToView={(id) => void prepare(id, 'append')} searchValue={searchValue} />
              </div>
            </div>
          </PopoverContent>
        </Popover>
      )}
      {active && (
        <Dialog open onOpenChange={(open) => { if (!open && !busy.current) setPending(undefined); }}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('chat.addMessageToPage.reviewTitle')}</DialogTitle>
              <DialogDescription>
                {t(active.mode === 'new' ? 'chat.addMessageToPage.parentPage' : 'chat.addMessageToPage.destination')}
                {' '}<bdi>{active.title}</bdi>
              </DialogDescription>
            </DialogHeader>
            {active.newPageName && <p className='text-sm text-text-secondary'><bdi>{active.newPageName}</bdi></p>}
            <ul className='max-h-56 space-y-2 overflow-auto text-sm text-text-primary'>
              {active.messages.map(({ id, text }) => (
                <li key={id} dir='auto' className='whitespace-pre-wrap break-words rounded border border-border-primary p-2'>
                  {text.length > 400 ? text.slice(0, 400) + '…' : text}
                </li>
              ))}
            </ul>
            <p className='text-xs text-text-secondary'>{t('chat.addMessageToPage.previewLimit')}</p>
            {saveUnconfirmed && <p role='alert' className='text-sm text-text-secondary'>{t('chat.addMessageToPage.saveUnconfirmed')}</p>}
            <DialogFooter>
              <Button type='button' variant='outline' onClick={() => setPending(undefined)} disabled={saving}>{t('button.cancel')}</Button>
              <Button type='button' onClick={() => void confirm(active)} disabled={saving || saveUnconfirmed}>
                {t(saving ? 'loading' : 'chat.addMessageToPage.confirmSave')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
