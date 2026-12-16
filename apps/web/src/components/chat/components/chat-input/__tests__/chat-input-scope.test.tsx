import { AssistantRuntimeProvider, useExternalStoreRuntime } from '@assistant-ui/react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useMemo, type ReactNode } from 'react';

import { createAssistantSpeechAdapters } from '@/components/chat/assistant-ui-adapters';
import { getAssistantMessageText } from '@/components/chat/assistant-ui-bridge';

import { ChatInput } from '../index';

const mockSubmitQuestion = jest.fn().mockResolvedValue(undefined);
const mockUpdateChatSettings = jest.fn().mockResolvedValue(undefined);
let mockWebEnabled = false;

function ChatInputHarness() {
  const adapters = useMemo(() => createAssistantSpeechAdapters('fa-IR'), []);
  const runtime = useExternalStoreRuntime({
    messages: [],
    adapters,
    onNew: async (message) => {
      const text = getAssistantMessageText(message);

      try {
        await mockSubmitQuestion(text);
      } catch {
        if (!runtime.thread.composer.getState().text) runtime.thread.composer.setText(text);
      }
    },
  });

  return <AssistantRuntimeProvider runtime={runtime}><ChatInput runtime={runtime} /></AssistantRuntimeProvider>;
}

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'fa', dir: () => 'rtl' } }),
}));
jest.mock('framer-motion', () => ({
  motion: { div: ({ children }: { children: ReactNode }) => <div>{children}</div> },
}));
jest.mock('@/components/chat/chat/context', () => ({ useChatContext: () => ({ chatId: 'chat' }) }));
jest.mock('@/components/chat/provider/messages-handler-provider', () => ({
  useMessagesHandlerContext: () => ({
    submitQuestion: mockSubmitQuestion,
    updateChatSettings: mockUpdateChatSettings,
    ragScopeState: { status: 'ready' },
    chatSettings: { web_search_enabled: mockWebEnabled },
  }),
}));
jest.mock('@/components/chat/provider/prompt-modal-provider', () => ({
  usePromptModal: () => ({ updateCurrentPromptId: jest.fn() }),
}));
jest.mock('@/components/chat/provider/response-format-provider', () => ({
  useResponseFormatContext: () => ({ responseMode: 'auto' }),
}));
jest.mock('@/components/chat/components/ui/format-group', () => ({ FormatGroup: () => null }));
jest.mock('../model-selector', () => ({ ModelSelector: () => null }));
jest.mock('../related-views', () => ({ RelatedViews: () => null }));
jest.mock('../prompt-modal', () => ({ PromptModal: () => null }));
jest.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockWebEnabled = false;
});

it('announces the existing web setting without sending a question', () => {
  const { rerender } = render(<ChatInputHarness />);
  expect(screen.getAllByRole('status').some((status) => status.textContent === '')).toBe(true);
  const button = screen.getByRole('button', { name: 'chat.webSearch.label' });
  expect(button.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(button);
  expect(mockUpdateChatSettings).toHaveBeenCalledWith({ web_search_enabled: true });
  expect(mockSubmitQuestion).not.toHaveBeenCalled();

  mockWebEnabled = true;
  rerender(<ChatInputHarness />);
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getAllByRole('status').some((status) => status.textContent === 'chat.webSearch.composerNotice')).toBe(true);
});

it('blinks the active dictation control and respects reduced motion', () => {
  class MockSpeechRecognition extends EventTarget {
    lang = '';
    continuous = false;
    interimResults = false;

    start() { this.dispatchEvent(new Event('start')); }
    stop() { this.dispatchEvent(new Event('end')); }
    abort() { this.dispatchEvent(new Event('end')); }
  }
  const descriptor = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');

  Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: MockSpeechRecognition });

  try {
    render(<ChatInputHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'chat.input.dictate' }));

    const stopButton = screen.getByRole('button', { name: 'chat.input.stopDictation' });
    const icon = stopButton.querySelector('svg');

    expect(icon?.classList.contains('animate-pulse')).toBe(true);

    expect(icon?.classList.contains('motion-reduce:animate-none')).toBe(true);
  } finally {
    if (descriptor) {
      Object.defineProperty(window, 'SpeechRecognition', descriptor);
    } else {
      Reflect.deleteProperty(window, 'SpeechRecognition');
    }
  }
});

it('does not send when Enter confirms an input-method choice', async () => {
  render(<ChatInputHarness />);
  const input = screen.getByPlaceholderText('chat.input.placeholder') as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: 'کارهای امروز' } });
  fireEvent.compositionStart(input);
  fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.compositionEnd(input);
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
  expect(mockSubmitQuestion).not.toHaveBeenCalled();
  expect(input.value).toBe('کارهای امروز');

  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() => expect(mockSubmitQuestion).toHaveBeenCalledWith('کارهای امروز'));
  expect(mockSubmitQuestion).toHaveBeenCalledTimes(1);
});

it('keeps a failed draft and clears it only after an explicit successful retry', async () => {
  mockSubmitQuestion.mockRejectedValueOnce(new Error('Could not send'));
  render(<ChatInputHarness />);
  const input = screen.getByPlaceholderText('chat.input.placeholder') as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: 'پیش‌نویس امروز' } });

  await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
  expect(input.value).toBe('پیش‌نویس امروز');
  expect(mockSubmitQuestion).toHaveBeenCalledTimes(1);

  await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
  expect(mockSubmitQuestion).toHaveBeenCalledTimes(2);
  expect(input.value).toBe('');
});

it('does not erase a newer edit when a previous question is accepted', async () => {
  let accept!: () => void;
  mockSubmitQuestion.mockReturnValueOnce(new Promise<void>((resolve) => { accept = resolve; }));
  render(<ChatInputHarness />);
  const input = screen.getByPlaceholderText('chat.input.placeholder') as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: 'Previous draft' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.change(input, { target: { value: 'New text' } });

  await act(async () => accept());
  expect(input.value).toBe('New text');
});
