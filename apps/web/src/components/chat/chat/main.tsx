// Code: Chat main component
import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useMemo, useRef } from 'react';
import { AssistantRuntimeProvider, ThreadPrimitive, useExternalStoreRuntime } from '@assistant-ui/react';
import { useTranslation } from 'react-i18next';

import { ChatInput } from '@/components/chat/components/chat-input';
import { ChatMessages } from '@/components/chat/components/chat-messages';
import { ModelSelectorContext } from '@/components/chat/contexts/model-selector-context';
import { EditorProvider } from '@/components/chat/provider/editor-provider';
import { MessageAnimationProvider } from '@/components/chat/provider/message-animation-provider';
import {
  MessagesHandlerProvider,
  useMessagesHandlerContext,
} from '@/components/chat/provider/messages-handler-provider';
import { ChatMessagesProvider, useChatMessagesContext } from '@/components/chat/provider/messages-provider';
import { PromptModalProvider, usePromptModal } from '@/components/chat/provider/prompt-modal-provider';
import { ResponseFormatProvider } from '@/components/chat/provider/response-format-provider';
import { SelectionModeProvider } from '@/components/chat/provider/selection-mode-provider';
import { SuggestionsProvider } from '@/components/chat/provider/suggestions-provider';
import { ViewLoaderProvider } from '@/components/chat/provider/view-loader-provider';
import { ChatProps, User } from '@/components/chat/types';
import { cn } from '@/lib/utils';

import { ChatContext, useChatContext } from './context';
import { getAssistantMessageText, toAssistantThreadMessages } from '@/components/chat/assistant-ui-bridge';
import { createAssistantSpeechAdapters } from '@/components/chat/assistant-ui-adapters';

// Component to bridge ModelSelector with MessagesHandler
function ChatContentWithModelSync({ currentUser, selectionMode }: { currentUser?: User; selectionMode?: boolean }) {
  const { i18n } = useTranslation();
  const { chatSettings, selectedModelName, setSelectedModelName, updateChatSettings, submitQuestion,
    questionSending, answerApplying, ragScopeState } = useMessagesHandlerContext();
  const { messageIds, messageRevision, getMessage } = useChatMessagesContext();
  const { updateCurrentPromptId } = usePromptModal();
  const { requestInstance, chatId } = useChatContext();
  const speechLanguage = i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US';
  const speechAdapters = useMemo(() => createAssistantSpeechAdapters(speechLanguage), [speechLanguage]);
  const savedModelRef = useRef<string>();

  const runtime = useExternalStoreRuntime({
    messages: useMemo(() => toAssistantThreadMessages(messageIds, getMessage), [messageIds, messageRevision, getMessage]),
    convertMessage: (message) => message,
    isRunning: answerApplying,
    isSendDisabled: questionSending || answerApplying || ragScopeState.status !== 'ready',
    adapters: speechAdapters,
    onNew: async (message) => {
      const text = getAssistantMessageText(message);

      if (!text.trim()) return;
      try {
        await submitQuestion(text);
        updateCurrentPromptId(null);
      } catch {
        if (!runtime.thread.composer.getState().text) runtime.thread.composer.setText(text);
      }
    },
  });

  savedModelRef.current = chatSettings?.metadata?.ai_model as string | undefined;
  const modelRequestInstance = useMemo(
    () => ({
      getModelList: () => requestInstance.getModelList(),
      getCurrentModel: async () => savedModelRef.current || '',
      setCurrentModel: async (modelName: string) => {
        await updateChatSettings({
          metadata: {
            ai_model: modelName,
          },
        });
      },
    }),
    [requestInstance, updateChatSettings]
  );
  const modelSelectorValue = useMemo(
    () => ({
      selectedModelName,
      setSelectedModelName,
      requestInstance: modelRequestInstance,
      chatId,
    }),
    [selectedModelName, setSelectedModelName, modelRequestInstance, chatId]
  );

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root dir={i18n.dir()} className='relative flex h-full w-full flex-col bg-background-primary text-text-primary'>
        <ModelSelectorContext.Provider value={modelSelectorValue}>
          <div className={'relative flex h-full w-full flex-col'}>
            <ChatMessages currentUser={currentUser} />
            <motion.div layout className={cn('relative flex w-full justify-center pb-6 max-sm:hidden')}>
              <AnimatePresence mode='wait'>{!selectionMode && <ChatInput runtime={runtime} />}</AnimatePresence>
            </motion.div>
          </div>
        </ModelSelectorContext.Provider>
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  );
}

function Main(props: ChatProps) {
  const {
    workspaceId,
    chatId,
    requestInstance,
    currentUser,
    openingViewId,
    onOpenView,
    onCloseView,
    selectionMode,
    onOpenSelectionMode,
    onCloseSelectionMode,
    loadDatabasePrompts,
    testDatabasePromptConfig,
  } = props;
  const chatContextValue = useMemo<ChatProps>(
    () => ({
      workspaceId,
      chatId,
      requestInstance,
      currentUser,
      openingViewId,
      onOpenView,
      onCloseView,
      selectionMode,
      onOpenSelectionMode,
      onCloseSelectionMode,
      loadDatabasePrompts,
      testDatabasePromptConfig,
    }),
    [
      workspaceId,
      chatId,
      requestInstance,
      currentUser,
      openingViewId,
      onOpenView,
      onCloseView,
      selectionMode,
      onOpenSelectionMode,
      onCloseSelectionMode,
      loadDatabasePrompts,
      testDatabasePromptConfig,
    ]
  );
  const getView = useCallback(
    (viewId: string, forceRefresh?: boolean) => requestInstance.getView(viewId, forceRefresh),
    [requestInstance]
  );
  const fetchViews = useCallback(
    (forceRefresh?: boolean) => requestInstance.fetchViews(forceRefresh),
    [requestInstance]
  );

  return (
    <ChatContext.Provider value={chatContextValue}>
      <ChatMessagesProvider key={`${workspaceId}:${chatId}`}>
        <MessageAnimationProvider>
          <SuggestionsProvider>
            <EditorProvider>
              <ViewLoaderProvider getView={getView} fetchViews={fetchViews}>
                <SelectionModeProvider>
                  <ResponseFormatProvider>
                    <PromptModalProvider
                      workspaceId={workspaceId}
                      loadDatabasePrompts={loadDatabasePrompts}
                      testDatabasePromptConfig={testDatabasePromptConfig}
                    >
                      <MessagesHandlerProvider>
                        <ChatContentWithModelSync currentUser={currentUser} selectionMode={selectionMode} />
                      </MessagesHandlerProvider>
                    </PromptModalProvider>
                  </ResponseFormatProvider>
                </SelectionModeProvider>
              </ViewLoaderProvider>
            </EditorProvider>
          </SuggestionsProvider>
        </MessageAnimationProvider>
      </ChatMessagesProvider>
    </ChatContext.Provider>
  );
}

export default Main;
