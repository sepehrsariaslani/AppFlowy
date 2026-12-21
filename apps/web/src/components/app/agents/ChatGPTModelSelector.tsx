import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

import './vendor/chatgpt-model-selector.js';

export type ChatGPTSelectorOption = { value: string; label: string };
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
};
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
  openSelection: (type: 'model' | 'effort', returnView?: 'menu' | 'advanced') => void;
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
  onModelChange: (value: string) => void;
  onEffortChange: (value: string) => void;
};

export const ChatGPTModelSelector = forwardRef<ChatGPTModelSelectorHandle, ChatGPTModelSelectorProps>(function ChatGPTModelSelector({
  modelName, modelOptions, effortOptions, selectedModel, selectedEffort, labels, disabled, dir,
  onModelChange, onEffortChange,
}, ref) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const selectorRef = useRef<SelectorElement | null>(null);
  const callbacksRef = useRef({ onModelChange, onEffortChange });
  const configRef = useRef({ modelName, modelOptions, effortOptions, selectedModel, selectedEffort, labels, disabled, dir });

  callbacksRef.current = { onModelChange, onEffortChange };
  configRef.current = { modelName, modelOptions, effortOptions, selectedModel, selectedEffort, labels, disabled, dir };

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

    node.addEventListener('model-change', modelChange);
    node.addEventListener('effort-change', effortChange);
    node.setAttribute('model-name', config.modelName);
    node.setAttribute('dir', config.dir);
    node.modelOptions = config.modelOptions;
    node.effortOptions = config.effortOptions;
    node.selectedModel = config.selectedModel;
    node.selectedEffort = config.selectedEffort;
    node.labels = config.labels;
    node.disabled = config.disabled;
    selectorRef.current = node;
    hostRef.current?.replaceChildren(node);

    return () => {
      node.removeEventListener('model-change', modelChange);
      node.removeEventListener('effort-change', effortChange);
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
    node.disabled = disabled;
  }, [modelName, modelOptions, effortOptions, selectedModel, selectedEffort, labels, disabled, dir]);

  return <span ref={hostRef} className='min-w-0 max-w-full flex-1 align-middle' />;
});
