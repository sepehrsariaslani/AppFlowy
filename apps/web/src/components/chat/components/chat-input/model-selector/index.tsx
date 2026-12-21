import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  ChatGPTModelSelector,
  getChatGPTModelSelectorLabels,
  type ChatGPTSelectorOption,
  type ChatGPTSelectorStatus,
} from '@/components/app/agents/ChatGPTModelSelector';
import { useModelSelectorContext } from '@/components/chat/contexts/model-selector-context';
import { ModelCache } from '@/components/chat/lib/model-cache';
import { AvailableModel } from '@/components/chat/types/ai-model';

type ModelCatalogState = {
  request: { getModelList: () => Promise<{ models: AvailableModel[] }> };
  chatId: string | undefined;
  status: 'loading' | 'ready' | 'error';
  models: AvailableModel[];
};

function readCatalogModels(value: unknown): AvailableModel[] {
  if (!Array.isArray(value)) throw new Error('Invalid model list');
  const models: AvailableModel[] = [];

  for (const entry of value as unknown[]) {
    if (!entry || typeof entry !== 'object') continue;
    const { name, provider, metadata } = entry as Record<string, unknown>;

    if (typeof name !== 'string' || !name.trim()) continue;
    const model: AvailableModel = { name };

    if (typeof provider === 'string') model.provider = provider;
    if (metadata && typeof metadata === 'object') {
      const { desc, is_default } = metadata as Record<string, unknown>;

      if (typeof desc === 'string') model.metadata = { desc, is_default: is_default === true };
    }

    models.push(model);
  }

  if (value.length && !models.length) throw new Error('Invalid model list');
  return models;
}

interface ModelSelectorProps {
  className?: string;
  disabled?: boolean;
}

export function ModelSelector({ className, disabled }: ModelSelectorProps) {
  const [selectedModel, setSelectedModel] = useState<string>('Auto'); // Start with Auto as default
  const { t, i18n } = useTranslation();
  const [catalog, setCatalog] = useState<ModelCatalogState>();
  const [retry, setRetry] = useState(0);
  const [isInitialized, setIsInitialized] = useState(false);

  // Get unified context for model selection
  const context = useModelSelectorContext();

  if (!context) {
    throw new Error('ModelSelector must be used within a ModelSelectorContext.Provider');
  }

  const requestInstance = context.requestInstance;
  const chatId = context.chatId;
  const scopedCatalog = catalog?.request === requestInstance && catalog.chatId === chatId ? catalog : undefined;
  const models = scopedCatalog?.models ?? [];
  const setSelectedModelName = context.setSelectedModelName;
  const contextSelectedModel = context.selectedModelName;

  // Track whether user has explicitly selected a model (prevents async init from overwriting)
  const userHasSelected = useRef(false);
  const saveAttempt = useRef(0);

  useLayoutEffect(() => () => {
    saveAttempt.current += 1;
  }, [chatId, requestInstance]);

  // Initialize: Load cached model or sync with context
  useEffect(() => {
    // Sync with context's selected model
    if (contextSelectedModel) {
      setSelectedModel(contextSelectedModel);
    }

    // If we have chat capabilities, load from server
    if (!chatId || isInitialized) {
      // For contexts without chatId, ensure Auto is used as default if nothing is set
      if (!contextSelectedModel && selectedModel !== 'Auto') {
        setSelectedModel('Auto');
        setSelectedModelName?.('Auto', false);
      }

      setIsInitialized(true);
      return;
    }

    // Step 1: Load from cache immediately for instant UI
    const cachedModel = ModelCache.get(chatId);

    if (cachedModel) {
      setSelectedModel(cachedModel);
      setSelectedModelName?.(cachedModel, false);
    }

    // Step 2: Fetch current model in background to get the truth
    let cancelled = false;
    const loadCurrentModel = async () => {
      if (!requestInstance.getCurrentModel) {
        // No model persistence available, use Auto as default
        if (!cachedModel) {
          setSelectedModel('Auto');
          setSelectedModelName?.('Auto', false);
        }

        return;
      }

      try {
        const currentModel = await requestInstance.getCurrentModel();

        // Skip if cancelled or user has already selected a model
        if (cancelled || userHasSelected.current) return;

        if (currentModel) {
          // Saved model found, use it
          setSelectedModel(currentModel);
          setSelectedModelName?.(currentModel, false);
          if (chatId) {
            ModelCache.set(chatId, currentModel);
          }
        } else if (!cachedModel) {
          // No saved model and no cache, use Auto as default
          setSelectedModel('Auto');
          setSelectedModelName?.('Auto', false);
        }
        // If no model saved but we have cache, keep using cache
      } catch (error) {
        if (cancelled || userHasSelected.current) return;
        console.warn('Failed to load current model', error);
        // Keep cached model if available, otherwise use Auto as default
        if (!cachedModel) {
          setSelectedModel('Auto');
          setSelectedModelName?.('Auto', false);
        }
      }
    };

    void loadCurrentModel();
    setIsInitialized(true);

    return () => {
      cancelled = true;
    };
  }, [chatId, requestInstance, isInitialized, setSelectedModelName, contextSelectedModel, selectedModel]);

  useEffect(() => {
    let cancelled = false;

    setCatalog({ request: requestInstance, chatId, status: 'loading', models: [] });
    void (async () => {
      try {
        const result = await requestInstance.getModelList();

        const models = readCatalogModels(result?.models);

        if (!cancelled) setCatalog({ request: requestInstance, chatId, status: 'ready', models });
      } catch {
        if (!cancelled) setCatalog({ request: requestInstance, chatId, status: 'error', models: [] });
      }
    })();

    return () => { cancelled = true; };
  }, [chatId, requestInstance, retry]);

  const handleSelect = useCallback(
    async (modelName: string) => {
      // Mark as user-initiated to prevent async init from overwriting
      userHasSelected.current = true;
      const attempt = ++saveAttempt.current;

      // Update UI immediately
      setSelectedModel(modelName);

      // Update context if available (works for both chat and writer contexts)
      // Pass explicit=true to mark this as a user-initiated selection
      if (setSelectedModelName) {
        setSelectedModelName(modelName, true);
      }

      // Persist model selection using unified interface
      if (requestInstance.setCurrentModel) {
        // Update cache for chat context
        if (chatId) {
          ModelCache.set(chatId, modelName);
        }

        try {
          await requestInstance.setCurrentModel(modelName);
        } catch {
          if (attempt === saveAttempt.current) {
            toast.error(t('chat.modelPicker.saveError'));
          }
        }
      }
    },
    [setSelectedModelName, chatId, requestInstance, t]
  );

  // Use writer's model if in writer context, otherwise use local selected model
  const currentModel = contextSelectedModel || selectedModel;
  const selectedModelData = models.find((m) => m.name === currentModel);
  const displayText = selectedModelData?.name || currentModel || 'Auto';
  const modelOptions: ChatGPTSelectorOption[] = models.map((model) => ({
    value: model.name,
    label: model.name,
    description: model.metadata?.desc,
    searchTerms: model.provider,
  }));
  const modelStatus: ChatGPTSelectorStatus = !scopedCatalog || scopedCatalog.status === 'loading'
    ? 'loading'
    : scopedCatalog.status === 'error' ? 'error' : models.length ? 'ready' : 'empty';

  return <ChatGPTModelSelector modelName={displayText} modelOptions={modelOptions} effortOptions={[]}
    selectedModel={currentModel} selectedEffort='' labels={{
      ...getChatGPTModelSelectorLabels(t), model: t('chat.modelPicker.label'), dialog: t('chat.modelPicker.label'),
    }} disabled={disabled ?? false} dir={i18n.dir()} modelOnly modelStatus={modelStatus}
    onRetryModels={() => setRetry((value) => value + 1)} onModelChange={handleSelect} onEffortChange={() => undefined}
    className={`min-w-0 max-w-full align-middle ${className ?? ''}`} testId='model-selector-button' />;
}

export default ModelSelector;
