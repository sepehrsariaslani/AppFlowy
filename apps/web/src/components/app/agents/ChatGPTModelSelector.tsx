import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

import './vendor/chatgpt-model-selector.js';

export type ChatGPTSelectorOption = { value: string; label: string; description?: string; searchTerms?: string };
export type ChatGPTSelectorStatus = 'loading' | 'ready' | 'empty' | 'error';
export type ChatGPTSelectorLabels = {
  model: string;
  effort: string;
  dialog: string;
  speed: string;
  speedUnavailable: string;
  advanced: string;
  faster: string;
  smarter: string;
  usageWarning: string;
  modelIntelligence: string;
  sliderDescription: string;
  backToSettings: string;
  search: string;
  loading: string;
  loadError: string;
  empty: string;
  noMatch: string;
  retry: string;
};
export function getChatGPTModelSelectorLabels(t: (key: string) => string): ChatGPTSelectorLabels {
  return {
    model: t('agentStudio.model'),
    effort: t('agentStudio.effort'),
    dialog: `${t('agentStudio.model')} · ${t('agentStudio.effort')}`,
    speed: t('agentStudio.speed'),
    speedUnavailable: t('agentStudio.speedUnavailable'),
    advanced: t('agentStudio.advanced'),
    faster: t('agentStudio.faster'),
    smarter: t('agentStudio.smarter'),
    usageWarning: t('agentStudio.usageWarning'),
    modelIntelligence: t('agentStudio.modelIntelligence'),
    sliderDescription: t('agentStudio.sliderDescription'),
    backToSettings: t('agentStudio.backToSettings'),
    search: t('chat.modelPicker.search'),
    loading: t('chat.modelPicker.loading'),
    loadError: t('chat.modelPicker.loadError'),
    empty: t('chat.modelPicker.empty'),
    noMatch: t('chat.modelPicker.noMatch'),
    retry: t('chat.modelPicker.retry'),
  };
}

export type ChatGPTModelSelectorHandle = {
  openModelPicker: () => void;
  openEffortPicker: () => void;
};

type SelectorElement = HTMLElement & {
  modelOptions: ChatGPTSelectorOption[];
  effortOptions: ChatGPTSelectorOption[];
  selectedModel: string;
  selectedEffort: string;
  labels: ChatGPTSelectorLabels;
  disabled: boolean;
  modelOnly: boolean;
  modelStatus: ChatGPTSelectorStatus;
  openSelection: (type: 'model' | 'effort', returnView?: 'menu' | 'advanced' | 'close') => void;
};

type ChatGPTModelSelectorProps = {
  modelName: string;
  modelOptions: ChatGPTSelectorOption[];
  effortOptions: ChatGPTSelectorOption[];
  selectedModel: string;
  selectedEffort: string;
  labels: ChatGPTSelectorLabels;
  disabled: boolean;
  dir: string;
  modelOnly?: boolean;
  modelStatus?: ChatGPTSelectorStatus;
  onRetryModels?: () => void;
  className?: string;
  testId?: string;
  onModelChange: (value: string) => void;
  onEffortChange: (value: string) => void;
};

export const ChatGPTModelSelector = forwardRef<ChatGPTModelSelectorHandle, ChatGPTModelSelectorProps>(function ChatGPTModelSelector({
  modelName, modelOptions, effortOptions, selectedModel, selectedEffort, labels, disabled, dir,
  modelOnly = false, modelStatus = 'ready', onRetryModels, className = 'min-w-0 max-w-full flex-1 align-middle', testId,
  onModelChange, onEffortChange,
}, ref) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const selectorRef = useRef<SelectorElement | null>(null);
  const callbacksRef = useRef({ onModelChange, onEffortChange, onRetryModels });
  const configRef = useRef({ modelName, modelOptions, effortOptions, selectedModel, selectedEffort, labels, disabled, dir,
    modelOnly, modelStatus });

  callbacksRef.current = { onModelChange, onEffortChange, onRetryModels };
  configRef.current = { modelName, modelOptions, effortOptions, selectedModel, selectedEffort, labels, disabled, dir,
    modelOnly, modelStatus };

  useImperativeHandle(ref, () => ({
    openModelPicker: () => selectorRef.current?.openSelection('model'),
    openEffortPicker: () => selectorRef.current?.openSelection('effort'),
  }), []);

  useEffect(() => {
    const node = document.createElement('chatgpt-model-selector') as SelectorElement;
    const config = configRef.current;
    const modelChange = (event: Event) => {
      const { value } = (event as CustomEvent<{ value: string }>).detail;

      callbacksRef.current.onModelChange(value);
    };

    const effortChange = (event: Event) => {
      const { value } = (event as CustomEvent<{ value: string }>).detail;

      callbacksRef.current.onEffortChange(value);
    };

    const retryModels = () => callbacksRef.current.onRetryModels?.();

    node.addEventListener('model-change', modelChange);
    node.addEventListener('effort-change', effortChange);
    node.addEventListener('model-retry', retryModels);
    node.setAttribute('model-name', config.modelName);
    node.setAttribute('dir', config.dir);
    node.modelOptions = config.modelOptions;
    node.effortOptions = config.effortOptions;
    node.selectedModel = config.selectedModel;
    node.selectedEffort = config.selectedEffort;
    node.labels = config.labels;
    node.modelOnly = config.modelOnly;
    node.modelStatus = config.modelStatus;
    node.disabled = config.disabled;
    selectorRef.current = node;
    hostRef.current?.replaceChildren(node);

    return () => {
      node.removeEventListener('model-change', modelChange);
      node.removeEventListener('effort-change', effortChange);
      node.removeEventListener('model-retry', retryModels);
      node.remove();
      selectorRef.current = null;
    };
  }, []);

  useEffect(() => {
    const node = selectorRef.current;

    if (!node) return;
    node.setAttribute('model-name', modelName);
    node.setAttribute('dir', dir);
    node.modelOptions = modelOptions;
    node.effortOptions = effortOptions;
    node.selectedModel = selectedModel;
    node.selectedEffort = selectedEffort;
    node.labels = labels;
    node.modelOnly = modelOnly;
    node.modelStatus = modelStatus;
    node.disabled = disabled;
  }, [modelName, modelOptions, effortOptions, selectedModel, selectedEffort, labels, disabled, dir, modelOnly, modelStatus]);

  callbacksRef.current = { onModelChange, onEffortChange, onRetryModels };

  return <span ref={hostRef} className={className} data-testid={testId} />;
});
