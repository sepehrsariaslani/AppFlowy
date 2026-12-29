import { motion } from 'framer-motion';
import { ComposerPrimitive, type AssistantRuntime } from '@assistant-ui/react';
import { Mic, MicOff } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { ReactComponent as StopIcon } from '@/assets/icons/ai_stop_answering.svg';
import { ReactComponent as EarthIcon } from '@/assets/icons/earth.svg';
import { ReactComponent as SendIcon } from '@/assets/icons/filled_round_arrow_up.svg';
import { ReactComponent as AutoTextIcon } from '@/assets/icons/text.svg';
import { ReactComponent as ImageTextIcon } from '@/assets/icons/text_image.svg';
import { useChatContext } from '@/components/chat/chat/context';
import { FormatGroup } from '@/components/chat/components/ui/format-group';
import LoadingDots from '@/components/chat/components/ui/loading-dots';
import { MESSAGE_VARIANTS } from '@/components/chat/lib/animations';
import { useMessagesHandlerContext } from '@/components/chat/provider/messages-handler-provider';
import { usePromptModal } from '@/components/chat/provider/prompt-modal-provider';
import { useResponseFormatContext } from '@/components/chat/provider/response-format-provider';
import { ChatInputMode } from '@/components/chat/types';
import { canUseWebSpeechDictation } from '@/components/chat/assistant-ui-adapters';
import { AiPrompt } from '@/components/chat/types/prompt';
import { LocalModelDictation } from '@/components/shared/LocalModelDictation';
import { transcriptInsertion } from '@/components/shared/local-dictation-utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

import { ModelSelector } from './model-selector';
import { PromptModal } from './prompt-modal';
import { RelatedViews } from './related-views';

const MAX_HEIGHT = 200;

export function ChatInput({ runtime }: { runtime: AssistantRuntime }) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const subscribeToComposer = useCallback((listener: () => void) => runtime.thread.composer.subscribe(listener), [runtime]);
  const readComposerText = useCallback(() => runtime.thread.composer.getState().text, [runtime]);
  const message = useSyncExternalStore(subscribeToComposer, readComposerText, () => '');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isComposing = useRef(false);
  const ignoreNextEnter = useRef(false);

  const {
    cancelAnswerStream,
    answerApplying,
    questionSending,
    chatSettings,
    updateChatSettings,
    ragScopeState,
  } = useMessagesHandlerContext();
  const { responseFormat, responseMode, setResponseFormat, setResponseMode } = useResponseFormatContext();
  const { openModal, currentPromptId, updateCurrentPromptId, reloadDatabasePrompts } = usePromptModal();
  const { chatId, workspaceId } = useChatContext();

  const webSearchEnabled = chatSettings?.web_search_enabled ?? false;
  const dictationSupported = canUseWebSpeechDictation();

  const handleToggleWebSearch = useCallback(() => {
    void updateChatSettings({ web_search_enabled: !webSearchEnabled });
  }, [webSearchEnabled, updateChatSettings]);

  const disabled = questionSending || answerApplying || ragScopeState.status !== 'ready';
  const showWebNotice = webSearchEnabled && ragScopeState.status === 'ready';

  useLayoutEffect(() => {
    runtime.thread.composer.setText('');
  }, [chatId, workspaceId, runtime]);

  const adjustHeight = useCallback(() => {
    const textarea = textareaRef.current;

    if (!textarea) return;

    // reset height
    textarea.style.height = 'auto';

    // calculate height
    const newHeight = Math.min(textarea.scrollHeight, MAX_HEIGHT);

    textarea.style.height = `${newHeight}px`;

    // toggle overflowY
    textarea.style.overflowY = textarea.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden';

    // adjust container height
    if (containerRef.current) {
      containerRef.current.style.height = `${
        newHeight + (responseMode === ChatInputMode.FormatResponse ? 54 + 20 : 30 + 16)
      }px`; // 32px padding
    }
  }, [responseMode]);

  const handleInput = () => {
    adjustHeight();
  };

  const handleLocalModelTranscript = (transcript: string) => {
    const textarea = textareaRef.current;
    const current = runtime.thread.composer.getState().text;
    const start = textarea?.selectionStart ?? current.length;
    const end = textarea?.selectionEnd ?? start;
    const insertion = transcriptInsertion(current, start, end, transcript);

    runtime.thread.composer.setText(insertion.text);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(insertion.caret, insertion.caret);
      adjustHeight();
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Do not turn the IME's confirmation Enter into a send action.
    const imeEnter = event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.keyCode === 229;

    if (isComposing.current || imeEnter || ignoreNextEnter.current) {
      ignoreNextEnter.current = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      runtime.thread.composer.send();
    }
  };

  useEffect(() => {
    const handleResize = () => {
      if (message) {
        adjustHeight();
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [adjustHeight, message]);

  const formatTooltip =
    responseMode === ChatInputMode.FormatResponse ? t('chat.input.button.auto') : t('chat.input.button.format');
  const FormatIcon = responseMode === ChatInputMode.FormatResponse ? AutoTextIcon : ImageTextIcon;

  useEffect(() => {
    adjustHeight();
  }, [adjustHeight, currentPromptId, message]);

  const handleUsePrompt = useCallback(
    (prompt: AiPrompt) => {
      updateCurrentPromptId(prompt.id);
      setResponseMode(ChatInputMode.Auto);
      runtime.thread.composer.setText(prompt.content);
    },
    [runtime, setResponseMode, updateCurrentPromptId]
  );

  return (
    <motion.div
      variants={MESSAGE_VARIANTS.getInputVariants()}
      initial='hidden'
      animate='visible'
      exit='hidden'
      className={'w-full'}
    >
      <ComposerPrimitive.Root
        ref={containerRef}
        className={`relative flex flex-col justify-between gap-1 border ${
          focused ? 'border-primary ring-1 ring-ring' : 'ring-0'
        } w-full rounded-[12px] border-border px-2 py-1 focus:border-primary`}
      >
        {responseMode === ChatInputMode.FormatResponse && (
          <FormatGroup
            setOutputLayout={(newOutLayout) => {
              setResponseFormat({
                ...responseFormat,
                output_layout: newOutLayout,
              });
            }}
            setOutputContent={(newOutContent) => {
              setResponseFormat({
                ...responseFormat,
                output_content: newOutContent,
              });
            }}
            outputContent={responseFormat.output_content}
            outputLayout={responseFormat.output_layout}
          />
        )}
        <ComposerPrimitive.Input
          autoFocus
          onInput={handleInput}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => { isComposing.current = true; }}
          onCompositionEnd={() => { isComposing.current = false; ignoreNextEnter.current = true; }}
          ref={textareaRef}
          onFocus={() => {
            setFocused(true);
          }}
          placeholder={t('chat.input.placeholder')}
          onBlur={() => {
            setFocused(false);
          }}
          minRows={1}
          maxRows={7}
          submitMode='none'
          data-testid='chat-input-textarea'
          className={
            'h-full min-h-[32px] w-full resize-none !border-none !px-1.5 !py-1 !text-sm caret-primary !shadow-none !outline-none !ring-0'
          }
        />

        <div className={'flex items-center justify-between gap-4'}>
          <div className={'flex items-center gap-1'}>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  variant={'ghost'}
                  size={'icon'}
                  data-testid='chat-input-format-toggle'
                  onClick={() => {
                    setResponseMode(
                      responseMode === ChatInputMode.FormatResponse ? ChatInputMode.Auto : ChatInputMode.FormatResponse
                    );
                  }}
                >
                  <FormatIcon className='h-5 w-5 text-icon-secondary' />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{formatTooltip}</TooltipContent>
            </Tooltip>

            <ModelSelector className={'h-7'} disabled={disabled || answerApplying} />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  variant={'ghost'}
                  size={'icon'}
                  disabled={disabled || answerApplying}
                  aria-pressed={webSearchEnabled}
                  aria-label={t('chat.webSearch.label')}
                  data-testid='chat-input-web-search-toggle'
                  onClick={handleToggleWebSearch}
                >
                  <EarthIcon aria-hidden='true' className={`h-5 w-5 ${webSearchEnabled ? 'text-primary' : 'text-icon-secondary'}`} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {webSearchEnabled ? t('chat.webSearch.active') : t('chat.webSearch.label')}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  onMouseDown={(e) => {
                    e.preventDefault();
                  }}
                  variant={'ghost'}
                  className={'h-7 text-xs text-text-secondary'}
                  data-testid='chat-input-browse-prompts'
                  onClick={() => {
                    reloadDatabasePrompts();
                    openModal();
                  }}
                >
                  {t('chat.customPrompt.browsePrompts')}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('chat.customPrompt.browsePrompts')}</TooltipContent>
            </Tooltip>

            <PromptModal
              onUsePrompt={handleUsePrompt}
              returnFocus={() => {
                setFocused(true);
                setTimeout(() => {
                  textareaRef.current?.focus();
                }, 200);
              }}
            />
          </div>

          <div className={'flex items-center gap-2'}>
            <RelatedViews />
            {dictationSupported ? <>
              <ComposerPrimitive.Dictate asChild>
                <Button type='button' variant='ghost' size='icon' className='min-h-11 min-w-11'
                  aria-label={t('chat.input.dictate')} title={t('chat.input.dictate')}>
                  <Mic aria-hidden='true' className='h-5 w-5' />
                </Button>
              </ComposerPrimitive.Dictate>
              <ComposerPrimitive.StopDictation asChild>
                <Button type='button' variant='ghost' size='icon' className='min-h-11 min-w-11'
                  aria-label={t('chat.input.stopDictation')} title={t('chat.input.stopDictation')}>
                  <MicOff aria-hidden='true' className='h-5 w-5 animate-pulse motion-reduce:animate-none' />
                </Button>
              </ComposerPrimitive.StopDictation>
            </> : <Button type='button' variant='ghost' size='icon' className='min-h-11 min-w-11'
              disabled aria-label={t('chat.input.dictationUnavailable')} title={t('chat.input.dictationUnavailable')}>
              <Mic aria-hidden='true' className='h-5 w-5' />
            </Button>}
            <LocalModelDictation workspaceId={workspaceId} onTranscript={handleLocalModelTranscript} disabled={questionSending || answerApplying}
              size='icon' className='min-h-11 min-w-11' />
            {answerApplying ? (
              <Button
                onClick={cancelAnswerStream}
                size={'icon'}
                variant={'link'}
                className={'p-0 text-fill-theme-thick'}
                aria-label={t('chat.input.button.stop')}
                title={t('chat.input.button.stop')}
              >
                <StopIcon className='h-7 w-7' />
              </Button>
            ) : (
              <ComposerPrimitive.Send asChild>
                <Button
                  size={'icon'}
                  variant={'link'}
                  className={'p-0 text-fill-theme-thick'}
                  disabled={!message.trim() || disabled}
                  aria-label={t('chat.input.button.send')}
                  title={t('chat.input.button.send')}
                  data-testid='chat-input-send'
                >
                  {questionSending ? <LoadingDots /> : <SendIcon className='h-7 w-7' />}
                </Button>
              </ComposerPrimitive.Send>
            )}
          </div>
        </div>
      </ComposerPrimitive.Root>
      <p role='status' className={showWebNotice ? 'mt-1 px-2 text-xs text-text-secondary' : 'sr-only'}>
        {showWebNotice ? t('chat.webSearch.composerNotice') : ''}
      </p>
    </motion.div>
  );
}
