import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import { ChatInput } from '../index';

const mockSubmitQuestion = jest.fn().mockResolvedValue(undefined);
const mockUpdateChatSettings = jest.fn().mockResolvedValue(undefined);
let mockWebEnabled = false;

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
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
  const { rerender } = render(<ChatInput />);
  expect(screen.getByRole('status').textContent).toBe('');
  const button = screen.getByRole('button', { name: 'chat.webSearch.label' });
  expect(button.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(button);
  expect(mockUpdateChatSettings).toHaveBeenCalledWith({ web_search_enabled: true });
  expect(mockSubmitQuestion).not.toHaveBeenCalled();

  mockWebEnabled = true;
  rerender(<ChatInput />);
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('status').textContent).toBe('chat.webSearch.composerNotice');
});

it('does not send when Enter confirms an input-method choice', async () => {
  render(<ChatInput />);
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
