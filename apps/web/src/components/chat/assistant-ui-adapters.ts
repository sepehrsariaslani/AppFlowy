import { WebSpeechDictationAdapter, type SpeechSynthesisAdapter } from '@assistant-ui/react';

export function canUseSpeechSynthesis(): boolean {
  return typeof window !== 'undefined'
    && typeof window.speechSynthesis?.speak === 'function'
    && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function canUseWebSpeechDictation(): boolean {
  return typeof window !== 'undefined' && WebSpeechDictationAdapter.isSupported();
}

export function createSpeechSynthesisAdapter(language: string): SpeechSynthesisAdapter {
  return {
    speak(text) {
      const utterance = new SpeechSynthesisUtterance(text);
      const listeners = new Set<() => void>();
      let status: ReturnType<SpeechSynthesisAdapter['speak']>['status'] = { type: 'starting' };
      const notify = () => listeners.forEach((listener) => listener());
      const finish = (reason: 'finished' | 'cancelled' | 'error', error?: unknown) => {
        if (status.type === 'ended') return;
        status = { type: 'ended', reason, ...(error === undefined ? {} : { error }) };
        notify();
      };

      utterance.lang = language;
      utterance.addEventListener('start', () => {
        if (status.type !== 'ended') {
          status = { type: 'running' };
          notify();
        }
      });
      utterance.addEventListener('end', () => finish('finished'));
      utterance.addEventListener('error', (event) => finish('error', (event as SpeechSynthesisErrorEvent).error));
      window.speechSynthesis.speak(utterance);

      return {
        get status() { return status; },
        cancel() {
          if (status.type !== 'ended') {
            window.speechSynthesis.cancel();
            finish('cancelled');
          }
        },
        subscribe(callback) {
          if (status.type === 'ended') {
            let cancelled = false;

            queueMicrotask(() => { if (!cancelled) callback(); });
            return () => { cancelled = true; };
          }
          listeners.add(callback);
          return () => { listeners.delete(callback); };
        },
      };
    },
  };
}

export function createAssistantSpeechAdapters(language: string) {
  return {
    ...(canUseSpeechSynthesis() ? { speech: createSpeechSynthesisAdapter(language) } : {}),
    ...(canUseWebSpeechDictation()
      ? { dictation: new WebSpeechDictationAdapter({ language, continuous: true, interimResults: true }) }
      : {}),
  };
}
