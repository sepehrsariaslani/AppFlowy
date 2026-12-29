import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Orb } from 'orb-ui';

import { mockResizeObserver } from '@/__mocks__/resizeObserver';
import { agentApi } from '@/components/app/agents/api';

import { LocalModelDictation } from '../LocalModelDictation';

let mockFrame: FrameRequestCallback | undefined;

jest.mock('orb-ui', () => ({ Orb: jest.fn(() => null) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en', dir: () => 'ltr' } }),
}));
jest.mock('@/components/app/agents/api', () => ({
  AgentError: class AgentError extends Error { constructor(public code: string) { super(code); } },
  agentApi: jest.fn(),
  agentUpload: jest.fn(),
}));

mockResizeObserver();

describe('LocalModelDictation voice activity', () => {
  const getUserMedia = jest.fn();
  const track = { stop: jest.fn() };
  let analyser: { fftSize: number; connect: jest.Mock; getFloatTimeDomainData: (samples: Float32Array) => void };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(agentApi).mockResolvedValue({ configured: true, available: true });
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
    render(<LocalModelDictation workspaceId='workspace' onTranscript={jest.fn()} />);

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

  it('uses the workspace server configuration and has no per-user setup control', async () => {
    render(<LocalModelDictation workspaceId='workspace' onTranscript={jest.fn()} />);

    expect(screen.queryByRole('button', { name: 'localDictation.settings' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'localDictation.start' }));
    await waitFor(() => expect(agentApi).toHaveBeenCalledWith('workspace', 'local-dictation/capabilities', 'GET', undefined, expect.any(AbortSignal)));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledWith({ audio: true }));
  });

  it('does not request microphone access until the shared server model is ready', async () => {
    jest.mocked(agentApi).mockResolvedValue({ configured: false, available: false });
    render(<LocalModelDictation workspaceId='workspace' onTranscript={jest.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'localDictation.start' }));
    await waitFor(() => expect(agentApi).toHaveBeenCalled());
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'localDictation.start' })).toBeTruthy();
  });
});
