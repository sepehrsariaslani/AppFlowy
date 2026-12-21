import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Orb } from 'orb-ui';

import { mockResizeObserver } from '@/__mocks__/resizeObserver';
import {
  LOCAL_MEETING_ASR_MODEL_KEY,
  LOCAL_MEETING_ASR_ORIGIN_KEY,
  LOCAL_MEETING_ASR_TOKEN_KEY,
} from '@/application/integrations/local-meeting-asr';

import { LocalModelDictation } from '../LocalModelDictation';

let mockFrame: FrameRequestCallback | undefined;

jest.mock('orb-ui', () => ({ Orb: jest.fn(() => null) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en', dir: () => 'ltr' } }),
}));

mockResizeObserver();

describe('LocalModelDictation voice activity', () => {
  const getUserMedia = jest.fn();
  const track = { stop: jest.fn() };
  let analyser: { fftSize: number; connect: jest.Mock; getFloatTimeDomainData: (samples: Float32Array) => void };

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(LOCAL_MEETING_ASR_ORIGIN_KEY, 'http://127.0.0.1:8766');
    localStorage.setItem(LOCAL_MEETING_ASR_MODEL_KEY, 'whisper.gguf');
    sessionStorage.setItem(LOCAL_MEETING_ASR_TOKEN_KEY, 'a-valid-local-token-with-more-than-24');
    getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [track] });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    mockFrame = undefined;
    const requestFrame = jest.fn((callback: FrameRequestCallback) => {
      mockFrame = callback;
      return 1;
    });

    Object.defineProperty(window, 'requestAnimationFrame', { configurable: true, value: requestFrame });
    Object.defineProperty(window, 'cancelAnimationFrame', { configurable: true, value: jest.fn() });
    analyser = {
      fftSize: 2048,
      connect: jest.fn(),
      getFloatTimeDomainData: (samples) => samples.fill(0.1),
    };

    const MockAudioContext = class {
      state = 'running';
      destination = {};
      createAnalyser = () => analyser;
      createMediaStreamSource = () => ({ connect: jest.fn() });
      createGain = () => ({ gain: { value: 1 }, connect: jest.fn() });
      resume = async () => undefined;
      close = async () => undefined;
    };

    Object.defineProperty(window, 'AudioContext', { configurable: true, value: MockAudioContext });
    Object.assign(globalThis, {
      MediaRecorder: class {
        static isTypeSupported = jest.fn(() => false);
        state = 'inactive';
        mimeType = 'audio/webm';
        ondataavailable: ((event: { data: Blob }) => void) | null = null;
        onerror: (() => void) | null = null;
        onstop: (() => void) | null = null;
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; this.onstop?.(); }
      },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    cleanup();
  });

  it('shows ORB bars that respond to live microphone input while recording', async () => {
    render(<LocalModelDictation onTranscript={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'localDictation.start' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'localDictation.stop' })).toBeTruthy());
    await waitFor(() => expect(mockFrame).toBeDefined());

    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    act(() => mockFrame?.(100));
    const orbProps = jest.mocked(Orb).mock.lastCall?.[0];

    expect(orbProps).toMatchObject({
      signal: { state: 'listening' },
      theme: 'bars',
      interactive: false,
    });
    expect(orbProps?.signal?.inputVolume).toBeCloseTo(0.5);
  });

  it('keeps the connected ASR model list available for selection in its settings', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        processing: { asr: true },
        models: [{ id: 'whisper.gguf', name: 'Whisper' }, { id: 'parakeet.gguf', name: 'Parakeet' }],
      }),
    } as Response);

    render(<LocalModelDictation onTranscript={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'localDictation.settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'localDictation.connect' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'localDictation.settings' }));
    const selector = document.querySelector('chatgpt-model-selector');

    await waitFor(() => expect(selector?.shadowRoot?.querySelector('.model-v')?.textContent).toBe('Whisper'));
    fireEvent.click(selector?.shadowRoot?.querySelector('.pill') as HTMLButtonElement);
    fireEvent.click(Array.from(selector!.shadowRoot!.querySelectorAll<HTMLButtonElement>('.selection-option'))
      .find((button) => button.dataset.value === 'parakeet.gguf')!);
    fireEvent.click(screen.getByRole('button', { name: 'localDictation.connect' }));

    await waitFor(() => expect(localStorage.getItem(LOCAL_MEETING_ASR_MODEL_KEY)).toBe('parakeet.gguf'));
  });
});
