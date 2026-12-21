import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { mockResizeObserver } from '@/__mocks__/resizeObserver';
import {
  LOCAL_MEETING_ASR_MODEL_KEY,
  LOCAL_MEETING_ASR_ORIGIN_KEY,
  LOCAL_MEETING_ASR_TOKEN_KEY,
} from '@/application/integrations/local-meeting-asr';

import { MeetingSettingsDialog } from '../MeetingSettingsDialog';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en', dir: () => 'ltr' } }),
}));

mockResizeObserver();

describe('MeetingSettingsDialog model selection', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(LOCAL_MEETING_ASR_ORIGIN_KEY, 'http://127.0.0.1:8766');
    localStorage.setItem(LOCAL_MEETING_ASR_MODEL_KEY, 'whisper.gguf');
    sessionStorage.setItem(LOCAL_MEETING_ASR_TOKEN_KEY, 'a-valid-local-token-with-more-than-24');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    cleanup();
  });

  it('uses the shared model picker and saves the selected local ASR model', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        processing: { asr: true },
        models: [{ id: 'whisper.gguf', name: 'Whisper' }, { id: 'parakeet.gguf', name: 'Parakeet' }],
      }),
    } as Response);
    const onOpenChange = jest.fn();

    render(<MeetingSettingsDialog open onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'meetings.settings.testConnection' }));

    await waitFor(() => expect(document.querySelector('chatgpt-model-selector')?.shadowRoot?.querySelector('.model-v')?.textContent)
      .toBe('Whisper'));

    const selector = document.querySelector('chatgpt-model-selector');

    fireEvent.click(selector?.shadowRoot?.querySelector('.pill') as HTMLButtonElement);
    const parakeetOption = Array.from(selector!.shadowRoot!.querySelectorAll<HTMLButtonElement>('.selection-option'))
      .find((button) => button.dataset.value === 'parakeet.gguf');

    expect(parakeetOption).toBeTruthy();
    fireEvent.click(parakeetOption!);
    await waitFor(() => expect(selector?.shadowRoot?.querySelector('.model-v')?.textContent).toBe('Parakeet'));

    fireEvent.click(screen.getByRole('button', { name: 'meetings.settings.save' }));

    await waitFor(() => expect(localStorage.getItem(LOCAL_MEETING_ASR_MODEL_KEY)).toBe('parakeet.gguf'));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
