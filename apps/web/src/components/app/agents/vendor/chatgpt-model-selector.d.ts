export {};

declare global {
  interface HTMLElementTagNameMap {
    'chatgpt-model-selector': HTMLElement & {
      modelOptions: Array<{ value: string; label: string }>;
      effortOptions: Array<{ value: string; label: string }>;
      selectedModel: string;
      selectedEffort: string;
      labels: { model: string; effort: string; dialog: string };
      disabled: boolean;
      openSelection: (type: 'model' | 'effort') => void;
    };
  }
}
