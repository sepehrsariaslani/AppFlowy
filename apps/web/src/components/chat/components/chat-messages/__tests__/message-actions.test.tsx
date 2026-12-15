import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { copyRichChatAnswer } from '../answer-clipboard';
import { MessageActions } from '../message-actions';

const mockGetMessage = jest.fn();
const mockGetEditor = jest.fn();
const mockRegenerate = jest.fn();
const mockSetResponseFormat = jest.fn();
const mockSelectionMode = jest.fn(() => false);
const mockChatId = jest.fn(() => 'chat-a');
jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/components/chat/chat/context', () => ({
  useChatContext: () => ({ chatId: mockChatId(), selectionMode: mockSelectionMode(), workspaceId: 'workspace-a' }),
}));
jest.mock('@/components/chat/provider/messages-provider', () => ({
  useChatMessagesContext: () => ({ getMessage: mockGetMessage, messageIds: [1, 2] }),
}));
jest.mock('@/components/chat/provider/messages-handler-provider', () => ({
  useMessagesHandlerContext: () => ({ regenerateAnswer: mockRegenerate }),
}));
jest.mock('@/components/chat/provider/response-format-provider', () => ({
  useResponseFormatContext: () => ({
    getMessageResponseFormat: () => undefined,
    setResponseFormat: mockSetResponseFormat,
  }),
}));
jest.mock('@/components/chat/provider/editor-provider', () => ({
  useEditorContext: () => ({ getEditor: mockGetEditor }),
}));
jest.mock('@/components/chat/lib/copy', () => ({ convertToAppFlowyFragment: jest.fn() }));
jest.mock('@/components/chat/lib/utils', () => ({ convertToPageData: jest.fn() }));
jest.mock('../regenerations', () => ({ __esModule: true, default: () => null }));
jest.mock('../add-message-to', () => ({ __esModule: true, default: () => null }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');

beforeEach(() => {
  jest.clearAllMocks();
  mockSelectionMode.mockReturnValue(false);
  mockChatId.mockReturnValue('chat-a');
  mockGetMessage.mockReturnValue({ content: 'پاسخ شما\nمتن دوم' });
});

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
  if (originalExecCommand) Object.defineProperty(document, 'execCommand', originalExecCommand);
  else Reflect.deleteProperty(document, 'execCommand');
  jest.restoreAllMocks();
});

it('copies an older answer without hover or rich editor access', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

  render(<MessageActions id={2} isHovered={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'chat.button.copyAnswerText' }));

  expect(writeText).toHaveBeenCalledWith('پاسخ شما\nمتن دوم');
  expect(mockGetEditor).not.toHaveBeenCalled();
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
});

it('shows an error rather than success if copy is refused', async () => {
  const writeText = jest.fn().mockRejectedValue(new Error('Clipboard denied'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<MessageActions id={2} isHovered={false} />);
  fireEvent.click(screen.getByTestId('chat-copy-answer-mobile'));

  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  expect(toast.success).not.toHaveBeenCalled();
});

it('does not offer copying when selecting messages or for whitespace-only answers', () => {
  mockSelectionMode.mockReturnValue(true);
  const { rerender } = render(<MessageActions id={2} isHovered={false} />);
  expect(screen.queryByTestId('chat-copy-answer-mobile')).toBeNull();

  mockSelectionMode.mockReturnValue(false);
  mockGetMessage.mockReturnValue({ content: '   ' });
  rerender(<MessageActions id={2} isHovered={false} />);
  expect(screen.queryByTestId('chat-copy-answer-mobile')).toBeNull();
});

it('requires a real copy event before reporting the formatted payload as copied', () => {
  const write = jest.fn();
  const event = new Event('copy', { cancelable: true });

  Object.defineProperty(event, 'clipboardData', { value: { setData: write } });
  Object.defineProperty(document, 'execCommand', {
    configurable: true,
    value: jest.fn(() => {
      document.dispatchEvent(event);
      return true;
    }),
  });

  expect(copyRichChatAnswer([
    ['text/plain', 'پاسخ'],
    ['application/json', '{"nodes":[]}'],
  ])).toBe(true);
  expect(write.mock.calls).toEqual([['text/plain', 'پاسخ'], ['application/json', '{"nodes":[]}']]);
  expect(event.defaultPrevented).toBe(true);
});

it('cleans up its listener when the browser provides no clipboard event', () => {
  const added = jest.spyOn(document, 'addEventListener');
  const removed = jest.spyOn(document, 'removeEventListener');

  Object.defineProperty(document, 'execCommand', { configurable: true, value: jest.fn(() => true) });

  expect(copyRichChatAnswer([['text/plain', 'پاسخ']])).toBe(false);
  const listener = added.mock.calls.find(([name]) => name === 'copy')?.[1];

  expect(listener).toBeDefined();
  expect(removed).toHaveBeenCalledWith('copy', listener);
});

it('copies only text if the desktop answer editor is not available', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);

  mockGetEditor.mockReturnValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

  render(<MessageActions id={1} isHovered={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'chat.button.copyClipboard' }));

  expect(writeText).toHaveBeenCalledWith('پاسخ شما\nمتن دوم');
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
});

it.each([true, false])('does not report a copy from a previous chat: %s', async (success) => {
  let finish!: () => void;
  const writeText = jest.fn(() => new Promise<void>((resolve, reject) => {
    finish = () => success ? resolve() : reject(new Error('Clipboard denied'));
  }));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

  const { rerender } = render(<MessageActions id={2} isHovered={false} />);
  fireEvent.click(screen.getByTestId('chat-copy-answer-mobile'));
  expect(writeText).toHaveBeenCalledWith('پاسخ شما\nمتن دوم');
  mockChatId.mockReturnValue('chat-b');
  rerender(<MessageActions id={2} isHovered={false} />);
  await act(async () => finish());

  expect(toast.success).not.toHaveBeenCalled();
  expect(toast.error).not.toHaveBeenCalled();
});

it('names the real retry and format buttons without requiring a tooltip', () => {
  const { Regenerations } = jest.requireActual<typeof import('../regenerations')>('../regenerations');

  render(<Regenerations id={2} sideOffset={4} />);
  expect(screen.getByRole('button', { name: 'chat.button.tryAgain' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'chat.button.changeFormat' }));
  const apply = screen.getByRole<HTMLButtonElement>('button', { name: 'chat.button.regenerateWithNewFormat' });

  expect(apply.disabled).toBe(true);
  const textOption = screen.getByRole('button', { name: 'chat.input.button.text' });
  const imageOption = screen.getByRole('button', { name: 'chat.input.button.imageOnly' });

  expect(textOption.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(textOption);
  expect(textOption.getAttribute('aria-pressed')).toBe('true');
  expect(imageOption.getAttribute('aria-pressed')).toBe('false');

  const paragraph = screen.getByRole('button', { name: 'chat.input.button.paragraph' });
  const bullet = screen.getByRole('button', { name: 'chat.input.button.bulletList' });

  expect(paragraph.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(bullet);
  expect(paragraph.getAttribute('aria-pressed')).toBe('false');
  expect(bullet.getAttribute('aria-pressed')).toBe('true');
  expect(mockRegenerate).not.toHaveBeenCalled();
  expect(mockSetResponseFormat).not.toHaveBeenCalled();
});
