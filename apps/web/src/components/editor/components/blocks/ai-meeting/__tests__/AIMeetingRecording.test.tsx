import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Orb } from 'orb-ui';

import {
  LOCAL_MEETING_ASR_MODEL_KEY,
  LOCAL_MEETING_ASR_ORIGIN_KEY,
  LOCAL_MEETING_ASR_TOKEN_KEY,
  MEETING_TRANSCRIPTION_PROVIDER_KEY,
} from '@/application/integrations/local-meeting-asr';
import { MeetingTranscription } from '@/application/integrations/meeting-transcription';
import { getMeetingStreamingToken, reportMeetingDuration } from '@/application/services/js-services/http/meeting-api';
import { SubscriptionInterval, SubscriptionPlan } from '@/application/types';

import { AIMeetingRecording } from '../AIMeetingRecording';

const mockEditor = { sharedRoot: {} };
const mockTranslate = (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key;
const mockGetSubscriptions = jest.fn();
const mockLocalModelConstructed = jest.fn();
const mockLocalModelStart = jest.fn().mockResolvedValue(undefined);
const mockLocalModelStop = jest.fn().mockResolvedValue(undefined);
let mockLocale = 'en';
let mockHosted = true;
let workspaceSequence = 0;
let mockMeetingData: Record<string, unknown>;

jest.mock('@/components/app/hooks/useServerInfo', () => ({
  useIsOfficialHosted: () => mockHosted,
  useServerHostingMode: () => mockHosted ? 'cloud' : 'self-hosted',
  useServerInfoState: () => ({ status: 'available' }),
}));

jest.mock('slate-react', () => ({ useSlateStatic: () => mockEditor }));
jest.mock('orb-ui', () => ({ Orb: jest.fn(() => null) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockTranslate,
    i18n: { language: mockLocale, resolvedLanguage: mockLocale },
  }),
}));
jest.mock('@/application/integrations/local-model-meeting-transcription', () => ({
  LocalModelMeetingTranscription: class {
    constructor(...args: unknown[]) {
      mockLocalModelConstructed(...args);
    }
    start(...args: unknown[]) {
      return mockLocalModelStart(...args);
    }
    stop(...args: unknown[]) {
      return mockLocalModelStop(...args);
    }
  },
}));
jest.mock('@/components/editor/EditorContext', () => ({
  useEditorContext: () => ({ getSubscriptions: mockGetSubscriptions }),
}));
jest.mock('@/application/slate-yjs/utils/yjs', () => ({
  getBlock: () => ({
    get: () => JSON.stringify(mockMeetingData),
    set: (_key: string, value: string) => {
      mockMeetingData = JSON.parse(value);
    },
  }),
  dataStringTOJson: (value: string) => JSON.parse(value),
}));
jest.mock('@/application/slate-yjs/utils/convert', () => ({ slateContentInsertToYData: jest.fn() }));
jest.mock('@/application/services/js-services/http/meeting-api', () => ({
  getMeetingStreamingToken: jest.fn(),
  reportMeetingDuration: jest.fn(),
}));

function stream() {
  const audio = { stop: jest.fn(), addEventListener: jest.fn() };

  return { audio, getAudioTracks: () => [audio], getTracks: () => [audio] };
}

class FakeSocket {
  static OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;
  constructor() {
    void Promise.resolve().then(() => this.message('Begin'));
  }
  message(type: string) {
    this.onmessage?.({ data: JSON.stringify({ type }) });
  }
  send(data: unknown) {
    if (data === JSON.stringify({ type: 'Terminate' })) void Promise.resolve().then(() => this.message('Termination'));
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
}

const flush = async () => {
  for (let index = 0; index < 40; index++) await Promise.resolve();
};

describe('AI meeting recording attempts', () => {
  const getUserMedia = jest.fn();
  let microphone: ReturnType<typeof stream>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockLocale = 'en';
    mockLocalModelStart.mockResolvedValue(undefined);
    mockLocalModelStop.mockResolvedValue(undefined);
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(MEETING_TRANSCRIPTION_PROVIDER_KEY, 'workspace');
    mockHosted = true;
    workspaceSequence += 1;
    mockGetSubscriptions.mockReset().mockResolvedValue([]);
    mockMeetingData = {};
    microphone = stream();
    getUserMedia.mockReset().mockResolvedValue(microphone);
    jest.mocked(getMeetingStreamingToken).mockReset().mockResolvedValue({ token: 'temporary', expires_in_seconds: 60 });
    jest.mocked(reportMeetingDuration).mockReset().mockResolvedValue({ remaining_duration: 3600 });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    Object.assign(globalThis, {
      AudioContext: class {
        audioWorklet = { addModule: jest.fn().mockResolvedValue(undefined) };
        destination = {};
        createMediaStreamSource = () => ({ connect: jest.fn() });
        resume = async () => undefined;
        close = async () => undefined;
      },
      AudioWorkletNode: class {
        port = { onmessage: null };
        connect = jest.fn();
        disconnect = jest.fn();
      },
      MediaStream: class {},
      WebSocket: FakeSocket,
    });
  });

  afterEach(async () => {
    cleanup();
    // Also release a session if a regression has orphaned the component's ref.
    await (MeetingTranscription as unknown as { activeSession?: MeetingTranscription }).activeSession?.stop();
  });

  function mount() {
    return render(
      <AIMeetingRecording
        workspaceId={`workspace-${workspaceSequence}`}
        viewId='page'
        blockId='meeting'
        transcriptBlockId='transcript'
        onFinished={jest.fn()}
      />
    );
  }

  it('shows the local model setup action when the local service is not configured', () => {
    mockLocale = 'fa-IR';
    localStorage.setItem(MEETING_TRANSCRIPTION_PROVIDER_KEY, 'local');
    mount();

    const setup = screen.getByRole('status');

    expect(within(setup).getByText('meetings.configureLocalModel')).toBeTruthy();
    fireEvent.click(within(setup).getByRole('button', { name: 'meetings.settings.open' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByLabelText('meetings.settings.localToken')).toBeTruthy();
    expect(screen.getByLabelText('meetings.settings.language').value).toBe('fa');
  });

  it('forces Persian for local meeting transcription when the AppFlowy language is Persian', async () => {
    mockLocale = 'fa-IR';
    localStorage.setItem(MEETING_TRANSCRIPTION_PROVIDER_KEY, 'local');
    localStorage.setItem(LOCAL_MEETING_ASR_ORIGIN_KEY, 'http://127.0.0.1:8766');
    localStorage.setItem(LOCAL_MEETING_ASR_MODEL_KEY, 'whisper.gguf');
    sessionStorage.setItem(LOCAL_MEETING_ASR_TOKEN_KEY, 'a-valid-local-token-with-more-than-24');

    mount();
    await start();

    expect(mockLocalModelConstructed).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: 'whisper.gguf' }),
      expect.any(Object),
      'fa'
    );
  });

  it('starts microphone transcription directly from the primary button', async () => {
    mount();
    await start();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toBe('document.aiMeeting.recordingState.recording');

    await stop();
  });

  it('lets the source arrow start meeting-tab transcription', async () => {
    localStorage.setItem(MEETING_TRANSCRIPTION_PROVIDER_KEY, 'local');
    localStorage.setItem(LOCAL_MEETING_ASR_ORIGIN_KEY, 'http://127.0.0.1:8766');
    localStorage.setItem(LOCAL_MEETING_ASR_MODEL_KEY, 'whisper.gguf');
    sessionStorage.setItem(LOCAL_MEETING_ASR_TOKEN_KEY, 'a-valid-local-token-with-more-than-24');

    mount();
    fireEvent.keyDown(screen.getByRole('button', { name: 'document.aiMeeting.selectAudioSource' }), { key: 'Enter', code: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'document.aiMeeting.meetingAudio' }));

    await waitFor(() => expect(mockLocalModelStart).toHaveBeenCalledWith('meeting'));
  });

  it('shows the ORB UI with live input level while local transcription is recording', async () => {
    localStorage.setItem(MEETING_TRANSCRIPTION_PROVIDER_KEY, 'local');
    localStorage.setItem(LOCAL_MEETING_ASR_ORIGIN_KEY, 'http://127.0.0.1:8766');
    localStorage.setItem(LOCAL_MEETING_ASR_MODEL_KEY, 'whisper.gguf');
    sessionStorage.setItem(LOCAL_MEETING_ASR_TOKEN_KEY, 'a-valid-local-token-with-more-than-24');

    mount();
    await start();

    const callbacks = mockLocalModelConstructed.mock.calls[0][1] as {
      onState: (state: 'starting' | 'recording' | 'stopping' | 'idle') => void;
      onAudioLevel: (inputVolume: number) => void;
    };

    act(() => {
      callbacks.onState('recording');
      callbacks.onAudioLevel(0.625);
    });

    expect(jest.mocked(Orb).mock.lastCall?.[0]).toMatchObject({
      signal: { state: 'listening', inputVolume: 0.625 },
      theme: 'bars',
      interactive: false,
    });
  });

  async function start() {
    await act(async () => {
      fireEvent.click(screen.getByText('document.aiMeeting.startTranscribing'));
      await flush();
    });
  }

  async function stop() {
    await act(async () => {
      fireEvent.click(screen.getByText('document.aiMeeting.stopTranscribing'));
      await flush();
    });
  }

  it.each([SubscriptionPlan.Free, SubscriptionPlan.Pro, SubscriptionPlan.Team, SubscriptionPlan.AIMax])(
    'shows Pro guidance only for Free workspace transcription exhaustion (%s)', async (plan) => {
    const serverMessage = 'No transcription time remaining: 7200/7200 seconds used';

    mockGetSubscriptions.mockResolvedValue([{
      plan, currency: 'USD', price_cents: 2000, recurring_interval: SubscriptionInterval.Month,
    }]);
    jest.mocked(getMeetingStreamingToken).mockRejectedValueOnce({ code: 1129, message: serverMessage });

    mount();
    expect(mockGetSubscriptions).not.toHaveBeenCalled();
    await start();
    await waitFor(() => expect(mockGetSubscriptions).toHaveBeenCalledTimes(1));

    if (plan === SubscriptionPlan.Free) {
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(
        'Ask the workspace owner to upgrade to Pro for more transcription time.'
      ));
    } else {
      expect(screen.getByRole('alert').textContent).toBe('This workspace has reached its transcription limit.');
    }

    expect(microphone.audio.stop).toHaveBeenCalled();
    }
  );

  it.each(['self-hosted', 'unavailable', 'unknown'])('preserves quota guidance when the plan is %s', async (kind) => {
    const serverMessage = 'Your transcription allowance is exhausted';
    const errorLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    mockHosted = kind !== 'self-hosted';
    if (kind === 'unavailable') mockGetSubscriptions.mockRejectedValue(new Error('Billing unavailable'));
    if (kind === 'unknown') mockGetSubscriptions.mockResolvedValue(undefined);
    jest.mocked(getMeetingStreamingToken).mockRejectedValueOnce({ code: 1129, message: serverMessage });
    mount();
    await start();

    expect(screen.getByRole('alert').textContent).toBe('This workspace has reached its transcription limit.');
    if (kind === 'self-hosted') expect(mockGetSubscriptions).not.toHaveBeenCalled();
    else await waitFor(() => expect(errorLog).toHaveBeenCalled());
    expect(screen.getByRole('alert').textContent).toBe('This workspace has reached its transcription limit.');
    errorLog.mockRestore();
  });

  it('keeps a newer recording controllable when cancelled microphone permission arrives late', async () => {
    let resolveFirst!: (value: unknown) => void;
    const firstMicrophone = stream();

    getUserMedia.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
    );
    const view = mount();

    await start();
    expect(screen.getByRole('status').textContent).toBe('document.aiMeeting.recordingState.starting');
    await stop();
    await start();
    await act(async () => {
      resolveFirst(firstMicrophone);
      await flush();
    });
    expect(screen.getByRole('status').textContent).toBe('document.aiMeeting.recordingState.recording');
    expect(firstMicrophone.audio.stop).toHaveBeenCalled();
    expect(microphone.audio.stop).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();

    view.unmount();
    await flush();
    expect(microphone.audio.stop).toHaveBeenCalled();
  });

  it('ignores late quota callbacks from a cancelled startup', async () => {
    let resolveFirst!: (value: { remaining_duration: number }) => void;

    jest.mocked(reportMeetingDuration).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
    );
    mount();
    await start();
    await stop();
    microphone = stream();
    getUserMedia.mockResolvedValue(microphone);
    await start();
    mockMeetingData.pending_billing_duration = 17;
    await act(async () => {
      resolveFirst({ remaining_duration: 3600 });
      await flush();
    });

    expect(screen.getByRole('status').textContent).toBe('document.aiMeeting.recordingState.recording');
    expect(mockMeetingData.pending_billing_duration).toBe(17);
    await stop();
    expect(microphone.audio.stop).toHaveBeenCalled();
  });

  it('still reports the current startup failure and permits retry', async () => {
    jest.mocked(getMeetingStreamingToken).mockRejectedValueOnce(new Error('Token unavailable'));
    mount();
    await start();
    expect(screen.getByRole('alert').textContent).toContain('document.aiMeeting.recordingFailed');
    expect(microphone.audio.stop).toHaveBeenCalled();
    await start();
    expect(screen.getByRole('status').textContent).toBe('document.aiMeeting.recordingState.recording');
    expect(screen.queryByRole('alert')).toBeNull();
    await stop();
  });
});
