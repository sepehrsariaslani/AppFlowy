import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { MessageActions } from '../message-actions';

const mockGetMessage = jest.fn();
const mockGetEditor = jest.fn();
const mockSelectionMode = jest.fn(() => false);
jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/components/chat/chat/context', () => ({
  useChatContext: () => ({ selectionMode: mockSelectionMode() }),
}));
jest.mock('@/components/chat/provider/messages-provider', () => ({
  useChatMessagesContext: () => ({ getMessage: mockGetMessage, messageIds: [1, 2] }),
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

beforeEach(() => {
  jest.clearAllMocks();
  mockSelectionMode.mockReturnValue(false);
  mockGetMessage.mockReturnValue({ content: 'پاسخ شما\nمتن دوم' });
});

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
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
