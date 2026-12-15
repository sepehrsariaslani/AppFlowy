import { EditorData } from '@appflowyinc/editor';
import { findLast } from 'lodash-es';
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ConfirmDiscard } from '@/components/chat/components/ai-writer/confirm-discard';
import { ModelSelectorContext } from '@/components/chat/contexts/model-selector-context';
import { WriterRequest } from '@/components/chat/request';
import {
  AIAssistantType,
  ChatInputMode,
  CompletionResult,
  CompletionRole,
  OutputContent,
  OutputLayout,
  ResponseFormat,
} from '@/components/chat/types';
import { ApplyingState, type WriterOriginalSelection, WriterContext } from '@/components/chat/writer/context';
import { TooltipProvider } from '@/components/ui/tooltip';

import { usePromptModal } from './prompt-modal-provider';
import { ViewLoaderProvider } from './view-loader-provider';

const WRITER_MODEL_STORAGE_KEY = 'writer_selected_model';

function readWriterModelPreference(): string {
  try {
    return localStorage.getItem(WRITER_MODEL_STORAGE_KEY) || 'Auto';
  } catch {
    // The writer still works when browser storage is blocked.
    return 'Auto';
  }
}
const ORIGINAL_SELECTION_LIMIT = 4000;
const selectionRewriteTypes = new Set<AIAssistantType>([
  AIAssistantType.ImproveWriting, AIAssistantType.FixSpelling, AIAssistantType.MakeLonger, AIAssistantType.MakeShorter,
]);

export const AIAssistantProvider = ({
  isGlobalDocument,
  viewId,
  request,
  children,
  onReplace,
  onInsertBelow,
  captureSelectionGuard,
  onExit,
  scrollContainer,
  enabled = true,
}: {
  viewId: string;
  children: ReactNode;
  request: WriterRequest;
  onInsertBelow?: (data: EditorData) => void;
  onReplace?: (data: EditorData) => void;
  captureSelectionGuard?: () => (() => boolean);
  onExit?: () => void;
  isGlobalDocument?: boolean;
  scrollContainer?: HTMLElement;
  enabled?: boolean;
}) => {
  const { t } = useTranslation();
  const completionHistoryRef = useRef<CompletionResult[]>([]);
  const scopedWrite = useRef<{
    request: WriterRequest;
    viewId: string;
    valid: () => boolean;
    pending: boolean;
    closed: boolean;
  }>();
  const warnSelectionChanged = useCallback(() => {
    toast.error(t('chat.writer.selectionChanged'));
  }, [t]);
  const [placeholderContent, setPlaceholderContent] = useState<string>('');
  const [originalSelection, setOriginalSelection] = useState<
    (WriterOriginalSelection & { viewId: string; request: WriterRequest }) | undefined
  >();
  const [comment, setComment] = useState<string>('');
  const [error, setError] = useState<{
    code: number;
    message: string;
  } | null>(null);
  const [editorData, setEditorData] = useState<EditorData>();
  const [assistantType, setAssistantType] = useState<AIAssistantType | undefined>(undefined);
  const lastAssistantTypeRef = useRef<AIAssistantType | undefined>(undefined);
  const [isFetching, setFetching] = useState<boolean>(false);
  const [responseMode, setResponseMode] = useState<ChatInputMode>(ChatInputMode.Auto);
  const [responseFormat, setResponseFormat] = useState<ResponseFormat>({
    output_layout: OutputLayout.BulletList,
    output_content: OutputContent.TEXT,
  });

  const [openDiscard, setOpenDiscard] = useState<boolean>(false);
  const [ragIds, setRagIds] = useState<string[]>([]);
  const [applyingState, setApplyingState] = useState<ApplyingState>(ApplyingState.idle);
  const isApplying = applyingState === ApplyingState.applying;
  const reviewOriginalSelection = useMemo(() => {
    if (!enabled || !assistantType || !selectionRewriteTypes.has(assistantType) || originalSelection?.viewId !== viewId ||
        originalSelection.request !== request || applyingState !== ApplyingState.completed || !placeholderContent.trim()) {
      return undefined;
    }

    return { text: originalSelection.text, truncated: originalSelection.truncated };
  }, [applyingState, assistantType, enabled, originalSelection, placeholderContent, request, viewId]);
  const cancelRef = useRef<(() => void) | undefined>();
  const initialScrollTopRef = useRef<number | null>(null);
  const [selectedModelName, setSelectedModelName] = useState<string>(readWriterModelPreference);

  const { currentPromptId, updateCurrentPromptId, prompts } = usePromptModal();

  useEffect(() => {
    setOriginalSelection((prior) => prior?.viewId === viewId && prior.request === request ? prior : undefined);
  }, [request, viewId]);

  useEffect(() => {
    if (enabled) return;

    cancelRef.current?.();
    cancelRef.current = undefined;
    completionHistoryRef.current = [];
    scopedWrite.current = undefined;
    lastAssistantTypeRef.current = undefined;
    setAssistantType(undefined);
    setFetching(false);
    setApplyingState(ApplyingState.idle);
    setPlaceholderContent('');
    setOriginalSelection(undefined);
    setComment('');
    setEditorData(undefined);
    setError(null);
    setOpenDiscard(false);
  }, [enabled]);

  useEffect(() => {
    if (!assistantType) {
      cancelRef.current = undefined;
      completionHistoryRef.current = [];
      setResponseMode(ChatInputMode.Auto);
      setError(null);
      setResponseFormat({
        output_layout: OutputLayout.BulletList,
        output_content: OutputContent.TEXT,
      });
    }
  }, [assistantType]);

  const scrollToView = useCallback(() => {
    if (!initialScrollTopRef.current) {
      return;
    }

    const rect = document.getElementById('appflowy-ai-writer')?.getBoundingClientRect();

    if (rect && rect.top < 100) {
      scrollContainer?.scrollTo({
        top: initialScrollTopRef.current,
      });
    }

    initialScrollTopRef.current = null;
  }, [scrollContainer]);

  const handleMessageChange = useCallback(
    (text: string, comment: string, done?: boolean) => {
      setFetching(false);

      setPlaceholderContent(text);
      setComment(comment);
      setApplyingState(ApplyingState.applying);

      if (initialScrollTopRef.current === null) {
        initialScrollTopRef.current = scrollContainer?.scrollTop || null;
      }

      if (done) {
        cancelRef.current = undefined;
        setApplyingState(ApplyingState.completed);
        completionHistoryRef.current.push({
          role: CompletionRole.AI,
          content: text,
        });
      }
    },
    [scrollContainer]
  );

  const fetchRequest = useCallback(
    async (assistantType: AIAssistantType, content: string) => {
      if (!enabled) {
        return () => undefined;
      }

      // Bind a selection rewrite to the exact original editor selection.
      // Follow-ups still review the original selection, never a newly selected range.
      if (!scopedWrite.current && captureSelectionGuard && isGlobalDocument === false &&
          selectionRewriteTypes.has(assistantType)) {
        scopedWrite.current = { request, viewId, valid: captureSelectionGuard(), pending: false, closed: false };
      }
      const write = scopedWrite.current;

      if (write && (write.request !== request || write.viewId !== viewId || write.closed || !write.valid())) {
        warnSelectionChanged();
        return () => undefined;
      }
      if (write?.pending) return () => undefined;
      if (write) write.pending = true;

      // Do not change assistant type if there is already an AI response
      if (
        !completionHistoryRef.current.some((item) => {
          return item.role === CompletionRole.AI;
        })
      ) {
        lastAssistantTypeRef.current = assistantType;
        setAssistantType(assistantType);
        if (isGlobalDocument === false && selectionRewriteTypes.has(assistantType) && content.trim()) {
          setOriginalSelection((prior) => {
            if (prior?.viewId === viewId && prior.request === request) return prior;
            const shortened = content.slice(0, ORIGINAL_SELECTION_LIMIT).replace(/[\uD800-\uDBFF]$/, '');

            return { viewId, request, text: shortened, truncated: shortened.length < content.length };
          });
        }
      }

      setFetching(true);
      setError(null);
      try {
        setApplyingState(ApplyingState.analyzing);
        // Find the selected prompt to get its content for custom_prompt
        const selectedPrompt = currentPromptId
          ? prompts.find((p) => p.id === currentPromptId)
          : undefined;
        const { cancel, streamPromise } = await request.fetchAIAssistant(
          {
            inputText: content,
            assistantType: lastAssistantTypeRef.current || assistantType,
            format: responseMode === ChatInputMode.FormatResponse ? responseFormat : undefined,
            ragIds,
            completionHistory: completionHistoryRef.current,
            promptId: currentPromptId || undefined,
            customPrompt: selectedPrompt?.content,
            modelName: selectedModelName,
          },
          (text, comment, done) => {
            if (!write || (scopedWrite.current === write && !write.closed)) {
              handleMessageChange(text, comment, done);
            }
          }
        );

        if (write && (scopedWrite.current !== write || write.closed)) {
          cancel();
          await streamPromise;
          return () => undefined;
        }

        completionHistoryRef.current.push({
          role: CompletionRole.Human,
          content,
        });

        cancelRef.current = cancel;
        await streamPromise;
        return cancel;
        // eslint-disable-next-line
      } catch (e: any) {
        // Stop and exit already set the intended writer state.
        if (e?.name !== 'AbortError' && (!write || (scopedWrite.current === write && !write.closed))) {
          setError(e);
          setApplyingState(ApplyingState.failed);
        }
      } finally {
        if (write) write.pending = false;
        if (!write || (scopedWrite.current === write && !write.closed)) {
          setFetching(false);
          updateCurrentPromptId(null);
        }
      }

      return () => undefined;
    },
    [
      currentPromptId,
      handleMessageChange,
      prompts,
      ragIds,
      request,
      responseFormat,
      responseMode,
      selectedModelName,
      updateCurrentPromptId,
      isGlobalDocument,
      captureSelectionGuard,
      warnSelectionChanged,
      viewId,
      enabled,
    ]
  );

  const improveWriting = useCallback(
    async (content: string) => {
      return fetchRequest(AIAssistantType.ImproveWriting, content);
    },
    [fetchRequest]
  );

  const askAIAnything = useCallback((content: string) => {
    if (!enabled) return;

    completionHistoryRef.current.push({
      role: CompletionRole.Human,
      content,
    });
    setAssistantType(AIAssistantType.AskAIAnything);
  }, [enabled]);

  const askAIAnythingWithRequest = useCallback(
    (content: string) => {
      setApplyingState(ApplyingState.idle);
      setPlaceholderContent('');
      setComment('');
      setEditorData(undefined);
      scrollToView();
      return fetchRequest(AIAssistantType.AskAIAnything, content);
    },
    [scrollToView, fetchRequest]
  );

  const continueWriting = useCallback(
    async (content: string) => {
      return fetchRequest(AIAssistantType.ContinueWriting, content);
    },
    [fetchRequest]
  );

  const explain = useCallback(
    (content: string) => {
      return fetchRequest(AIAssistantType.Explain, content);
    },
    [fetchRequest]
  );

  const fixSpelling = useCallback(
    (content: string) => {
      return fetchRequest(AIAssistantType.FixSpelling, content);
    },
    [fetchRequest]
  );

  const makeLonger = useCallback(
    (content: string) => {
      return fetchRequest(AIAssistantType.MakeLonger, content);
    },
    [fetchRequest]
  );

  const makeShorter = useCallback(
    (content: string) => {
      return fetchRequest(AIAssistantType.MakeShorter, content);
    },
    [fetchRequest]
  );

  const stop = useCallback(() => {
    cancelRef.current?.();
    setApplyingState(ApplyingState.idle);
  }, []);

  const exit = useCallback(
    (scrollLocked?: boolean) => {
      cancelRef.current?.();
      setApplyingState(ApplyingState.idle);
      cancelRef.current = undefined;
      completionHistoryRef.current = [];
      const write = scopedWrite.current;

      if (write) write.closed = true;
      setFetching(false);
      setOriginalSelection(undefined);

      setTimeout(() => {
        if (scopedWrite.current === write) scopedWrite.current = undefined;
        lastAssistantTypeRef.current = undefined;
        setAssistantType(undefined);
        setPlaceholderContent('');
        if (!scrollLocked) {
          scrollToView();
        }

        setComment('');
        setEditorData(undefined);
        onExit?.();
      }, 0);
    },
    [onExit, scrollToView]
  );

  const canApply = useCallback(() => {
    if (!enabled) return false;
    const write = scopedWrite.current;

    if (!write) return true;
    if (write.pending || write.closed || applyingState !== ApplyingState.completed ||
        write.request !== request || write.viewId !== viewId || !write.valid()) {
      warnSelectionChanged();
      return false;
    }

    return true;
  }, [applyingState, enabled, request, viewId, warnSelectionChanged]);

  const keep = useCallback(() => {
    if (!editorData || !canApply()) {
      return;
    }

    completionHistoryRef.current = [];

    if (isGlobalDocument && !scopedWrite.current) {
      onReplace?.(editorData);
    } else {
      onInsertBelow?.(editorData);
    }

    exit(true);
  }, [editorData, isGlobalDocument, exit, onReplace, onInsertBelow, canApply]);

  const accept = useCallback(() => {
    if (!editorData || !canApply()) {
      return;
    }

    completionHistoryRef.current = [];
    onReplace?.(editorData);
    exit(true);
  }, [editorData, onReplace, exit, canApply]);

  const rewrite = useCallback(() => {
    if (!enabled) return;

    if (!assistantType) {
      toast.error(t('chat.writer.errors.noAssistantType'));
      return;
    }

    setApplyingState(ApplyingState.idle);
    setPlaceholderContent('');
    setComment('');
    setEditorData(undefined);
    scrollToView();
    const content =
      findLast(completionHistoryRef.current, (item) => {
        return item.role === CompletionRole.Human;
      })?.content || '';

    switch (assistantType) {
      case AIAssistantType.ImproveWriting:
        return improveWriting(content);
      case AIAssistantType.AskAIAnything:
        return askAIAnythingWithRequest(content);
      case AIAssistantType.ContinueWriting:
        return continueWriting(content);
      case AIAssistantType.Explain:
        return explain(content);
      case AIAssistantType.FixSpelling:
        return fixSpelling(content);
      case AIAssistantType.MakeLonger:
        return makeLonger(content);
      case AIAssistantType.MakeShorter:
        return makeShorter(content);
    }
  }, [
    scrollToView,
    assistantType,
    t,
    improveWriting,
    askAIAnythingWithRequest,
    continueWriting,
    explain,
    fixSpelling,
    makeLonger,
    makeShorter,
    enabled,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'c') {
        stop();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [stop]);

  const hasAIAnswer = useCallback(() => {
    return completionHistoryRef.current.some((item) => item.role === CompletionRole.AI);
  }, []);
  const modelRequestInstance = useMemo(
    () => ({
      getModelList: () => request.getModelList(),
      getCurrentModel: async () => {
        return readWriterModelPreference();
      },
      setCurrentModel: async (modelName: string) => {
        localStorage.setItem(WRITER_MODEL_STORAGE_KEY, modelName);
      },
    }),
    [request]
  );
  const modelSelectorValue = useMemo(
    () => ({
      selectedModelName,
      setSelectedModelName,
      requestInstance: modelRequestInstance,
    }),
    [selectedModelName, setSelectedModelName, modelRequestInstance]
  );
  const writerContextValue = useMemo(
    () => ({
      viewId,
      fetchViews: request.fetchViews,
      placeholderContent,
      originalSelection: reviewOriginalSelection,
      comment,
      improveWriting,
      assistantType,
      isFetching,
      isApplying,
      askAIAnything,
      continueWriting,
      explain,
      fixSpelling,
      makeLonger,
      makeShorter,
      askAIAnythingWithRequest,
      setOpenDiscard,
      applyingState,
      setRagIds,
      exit,
      setEditorData,
      keep,
      accept,
      rewrite,
      stop,
      responseMode,
      setResponseMode,
      responseFormat,
      setResponseFormat,
      isGlobalDocument,
      error,
      scrollContainer,
      hasAIAnswer,
      selectedModelName,
      setSelectedModelName,
    }),
    [
      viewId,
      request.fetchViews,
      placeholderContent,
      reviewOriginalSelection,
      comment,
      improveWriting,
      assistantType,
      isFetching,
      isApplying,
      askAIAnything,
      continueWriting,
      explain,
      fixSpelling,
      makeLonger,
      makeShorter,
      askAIAnythingWithRequest,
      setOpenDiscard,
      applyingState,
      setRagIds,
      exit,
      setEditorData,
      keep,
      accept,
      rewrite,
      stop,
      responseMode,
      setResponseMode,
      responseFormat,
      setResponseFormat,
      isGlobalDocument,
      error,
      scrollContainer,
      hasAIAnswer,
      selectedModelName,
      setSelectedModelName,
    ]
  );

  const getView = useCallback(
    (viewId: string) => request.getView(viewId),
    [request]
  );
  const fetchViews = useCallback(
    () => request.fetchViews(),
    [request]
  );
  const handleCloseDiscard = useCallback(() => {
    setOpenDiscard(false);
  }, []);

  return (
    <ModelSelectorContext.Provider value={modelSelectorValue}>
      <WriterContext.Provider value={writerContextValue}>
        <TooltipProvider>
          <ViewLoaderProvider
            getView={getView}
            fetchViews={fetchViews}
          >
            {children}
            <ConfirmDiscard open={openDiscard} onClose={handleCloseDiscard} />
          </ViewLoaderProvider>
        </TooltipProvider>
      </WriterContext.Provider>
    </ModelSelectorContext.Provider>
  );
};
