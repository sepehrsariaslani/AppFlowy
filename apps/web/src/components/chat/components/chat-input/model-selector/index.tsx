import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ReactComponent as AISparksIcon } from '@/assets/icons/ai.svg';
import { useModelSelectorContext } from '@/components/chat/contexts/model-selector-context';
import { MESSAGE_VARIANTS } from '@/components/chat/lib/animations';
import { ModelCache } from '@/components/chat/lib/model-cache';
import { AvailableModel, toModelDisplayInfo } from '@/components/chat/types/ai-model';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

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
  triggerContent?: ReactNode;
}

export function ModelSelector({ className, disabled, triggerContent }: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('Auto'); // Start with Auto as default
  const { t } = useTranslation();
  const [catalog, setCatalog] = useState<ModelCatalogState>();
  const [retry, setRetry] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [isInitialized, setIsInitialized] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  // Focus search input when popover opens
  useEffect(() => {
    if (open && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
    } else if (!open) {
      setSearchQuery('');
    }
  }, [open]);

  const handleSelect = useCallback(
    async (modelName: string) => {
      // Mark as user-initiated to prevent async init from overwriting
      userHasSelected.current = true;
      const attempt = ++saveAttempt.current;

      // Update UI immediately
      setSelectedModel(modelName);
      setOpen(false);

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

  const filteredModels = models.filter((model) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();

    return (
      model.name.toLowerCase().includes(query) ||
      model.metadata?.desc?.toLowerCase().includes(query) ||
      model.provider?.toLowerCase().includes(query)
    );
  });

  // Use writer's model if in writer context, otherwise use local selected model
  const currentModel = contextSelectedModel || selectedModel;
  const selectedModelData = models.find((m) => m.name === currentModel);
  const displayText = selectedModelData?.name || currentModel || 'Auto';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant='ghost'
              className={cn('h-7 gap-1 px-2 text-xs font-normal text-text-secondary', className)}
              onMouseDown={(e) => e.preventDefault()}
              disabled={disabled}
              data-testid='model-selector-button'
              aria-label={t('chat.modelPicker.label')}
            >
              {triggerContent ?? (
                <>
                  <AISparksIcon className='h-5 w-5 text-icon-secondary' />
                  <span className='max-w-[120px] truncate'>{displayText}</span>
                </>
              )}
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{t('chat.modelPicker.label')}</TooltipContent>
      </Tooltip>
      <PopoverContent asChild className='w-[380px] max-w-[calc(100vw_-_24px)] rounded-lg p-0' align='start' side='top' sideOffset={8}>
        <motion.div
          variants={MESSAGE_VARIANTS.getSelectorVariants()}
          initial='hidden'
          animate={open ? 'visible' : 'exit'}
        >
          {/* Search Input */}
          <div className='border-b border-border-primary px-3 py-2'>
            <input
              ref={searchInputRef}
              type='text'
              placeholder={t('chat.modelPicker.search')}
              aria-label={t('chat.modelPicker.search')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className='w-full bg-transparent px-2 py-1 text-sm outline-none placeholder:text-text-placeholder'
              data-testid='model-search-input'
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setOpen(false);
                }
              }}
            />
          </div>

          {/* Models List */}
          <div className='appflowy-scrollbar max-h-[380px] overflow-y-auto py-1'>
            {!scopedCatalog || scopedCatalog.status === 'loading' ? (
              <div role='status' className='px-3 py-8 text-center text-sm text-text-secondary'>
                {t('chat.modelPicker.loading')}
              </div>
            ) : scopedCatalog.status === 'error' ? (
              <div className='space-y-2 px-3 py-6 text-center text-sm text-text-secondary'>
                <p role='status'>{t('chat.modelPicker.loadError')}</p>
                <Button type='button' variant='ghost' onClick={() => setRetry((value) => value + 1)}>
                  {t('chat.modelPicker.retry')}
                </Button>
              </div>
            ) : filteredModels.length === 0 ? (
              <div className='px-3 py-8 text-center text-sm text-text-secondary'>
                {t(models.length === 0 ? 'chat.modelPicker.empty' : 'chat.modelPicker.noMatch')}
              </div>
            ) : (
              filteredModels.map((model) => {
                const displayInfo = toModelDisplayInfo(model);
                const isSelected = currentModel === model.name;

                return (
                  <button
                    key={displayInfo.id}
                    onClick={() => handleSelect(model.name)}
                    className={cn(
                      'w-full px-3 py-2.5 text-start transition-colors hover:bg-fill-content-hover',
                      'group flex items-start justify-between',
                      'focus:bg-fill-content-hover focus:outline-none',
                      isSelected && 'bg-fill-content-select'
                    )}
                    type='button'
                    aria-pressed={isSelected}
                    data-testid={`model-option-${model.name}`}
                  >
                    <div className='min-w-0 flex-1'>
                      <span className={cn('text-sm font-medium', isSelected && 'text-primary')}>{model.name}</span>
                      {model.metadata?.desc && (
                        <p className='mt-0.5 truncate pe-2 text-xs text-muted-foreground'>{model.metadata.desc}</p>
                      )}
                    </div>
                    {isSelected && <Check className='ms-2 mt-0.5 h-4 w-4 flex-shrink-0 text-primary' />}
                  </button>
                );
              })
            )}
          </div>
        </motion.div>
      </PopoverContent>
    </Popover>
  );
}

export default ModelSelector;
