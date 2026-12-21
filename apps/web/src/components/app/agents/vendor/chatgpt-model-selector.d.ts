export {};

declare global {
  interface HTMLElementTagNameMap {
    'chatgpt-model-selector': HTMLElement & {
      modelOptions: Array<{ value: string; label: string }>;
      effortOptions: Array<{ value: string; label: string }>;
      selectedModel: string;
      selectedEffort: string;
      labels: {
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
      disabled: boolean;
      openSelection: (type: 'model' | 'effort', returnView?: 'menu' | 'advanced') => void;
    };
  }
}
