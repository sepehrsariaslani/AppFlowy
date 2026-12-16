import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ReactComponent as CopyIcon } from '@/assets/icons/copy.svg';
import { useChatContext } from '@/components/chat/chat/context';
import { convertToAppFlowyFragment } from '@/components/chat/lib/copy';
import { convertToPageData } from '@/components/chat/lib/utils';
import { useEditorContext } from '@/components/chat/provider/editor-provider';
import { useChatMessagesContext } from '@/components/chat/provider/messages-provider';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import AddMessageTo from '../chat-messages/add-message-to';
import Regenerations from '../chat-messages/regenerations';
import { ReadAloudButton } from '../chat-messages/read-aloud-button';

import { copyRichChatAnswer, copyPlainChatAnswer } from './answer-clipboard';


export function MessageActions({ id, isHovered }: { id: number; isHovered: boolean }) {
  const { getMessage, messageIds } = useChatMessagesContext();

  const { chatId, selectionMode, workspaceId } = useChatContext();

  const { getEditor } = useEditorContext();

  const isLast = messageIds.indexOf(id) === 0;
  const [visible, setVisible] = useState(false);

  const ref = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();
  const copyScope = useRef(0);

  useLayoutEffect(() => () => {
    copyScope.current += 1;
  }, [chatId, id, workspaceId]);

  useEffect(() => {
    if (isLast) {
      setVisible(true);
      return;
    }

    setVisible(isHovered);
  }, [isLast, isHovered]);

  const message = getMessage(id);

  const reportCopy = useCallback((copied: boolean, scope: number) => {
    if (scope !== copyScope.current) return;
    if (copied) toast.success(t('chat.success.copied'), { duration: 2000 });
    else toast.error(t('chat.errors.copied'), { duration: 2000 });
  }, [t]);

  const handleCopy = useCallback(async () => {
    const answer = getMessage(id)?.content;

    if (typeof answer !== 'string' || !answer.trim()) return;

    const scope = copyScope.current;
    let copied = false;
    try {
      const editor = getEditor(id);

      if (editor) {
        const data = editor.getData();
        const appflowy = convertToAppFlowyFragment(data);
        const json = JSON.stringify(convertToPageData(data), null, 2);

        copied = copyRichChatAnswer([
          ['text/plain', answer],
          ['application/json', json],
          [appflowy.key, appflowy.value],
        ]);
      }
    } catch {
      // If editor data cannot be serialized, allow the user to copy the text.
    }
    reportCopy(copied || await copyPlainChatAnswer(answer), scope);
  }, [getEditor, getMessage, id, reportCopy]);

  const handleCopyText = useCallback(async () => {
    const answer = getMessage(id)?.content;

    if (typeof answer !== 'string' || !answer.trim()) return;
    const scope = copyScope.current;
    reportCopy(await copyPlainChatAnswer(answer), scope);
  }, [getMessage, id, reportCopy]);

  if (selectionMode) return null;

  return (
    <>
      {typeof message?.content === 'string' && message.content.trim() && (
        <div className='mt-1 flex flex-wrap items-start gap-1 sm:hidden'>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='min-h-10 gap-2 px-2 text-text-secondary'
          data-testid='chat-copy-answer-mobile'
          onClick={handleCopyText}
        >
          <CopyIcon aria-hidden='true' className='h-4 w-4 text-icon-secondary' />
          {t('chat.button.copyAnswerText')}
        </Button>
        {message?.content.trim() && <ReadAloudButton text={message.content} />}
        <AddMessageTo id={id} mobile />
        </div>
      )}
      <div
        ref={ref}
        className={cn(
          'flex w-fit min-w-0 gap-2 max-sm:hidden',
          isLast
            ? `mt-2 min-h-[28px]`
            : `absolute -bottom-[34px] ml-0.5 min-h-[34px] ${
                isHovered ? 'rounded-[8px] border border-border-primary p-0.5 shadow-popover' : ''
              }`
        )}
      >
        {visible && message && (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  type='button'
                  variant={'ghost'}
                  size={'icon'}
                  aria-label={t('chat.button.copyClipboard')}
                  onClick={handleCopy}
                >
                  <CopyIcon className='h-5 w-5 text-icon-secondary' />
                </Button>
              </TooltipTrigger>

              <TooltipContent align={'center'} side={'bottom'}>
                {t('chat.button.copyClipboard')}
              </TooltipContent>
            </Tooltip>
            <Regenerations id={id} sideOffset={isLast ? 4 : 8} />
            {message.content.trim() && <ReadAloudButton text={message.content} />}
            <AddMessageTo id={id} />
          </>
        )}
      </div>
    </>
  );
}
