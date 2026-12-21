export {};

declare global {
  interface HTMLElementTagNameMap {
    'chatgpt-model-selector': HTMLElement & {
      modelOptions: Array<{ value: string; label: string; description?: string; searchTerms?: string }>;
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
        search: string;
        loading: string;
        loadError: string;
        empty: string;
        noMatch: string;
        retry: string;
      };
      disabled: boolean;
      modelOnly: boolean;
      modelStatus: 'loading' | 'ready' | 'empty' | 'error';
      openSelection: (type: 'model' | 'effort', returnView?: 'menu' | 'advanced' | 'close') => void;
    };
  }
}
