import { fireEvent, render, screen } from '@testing-library/react';

import { ChatMessagesProvider, useChatMessagesContext } from '@/components/chat/provider/messages-provider';
import { AuthorType } from '@/components/chat/types';

import { AssistantMessage } from '../assistant-message';

const mockFetchAnswerStream = jest.fn().mockResolvedValue(undefined);
const mockGetMessageSuggestions = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/app.hooks', () => ({ useIsOfficialHosted: () => false }));
jest.mock('@/components/chat/chat/context', () => ({ useChatContext: () => ({ chatId: 'fixture-chat' }) }));
jest.mock('@appflowyinc/editor', () => ({ EditorProvider: () => null }));
jest.mock('@/components/chat/provider/messages-handler-provider', () => ({
  useMessagesHandlerContext: () => ({ fetchAnswerStream: mockFetchAnswerStream }),
}));
jest.mock('@/components/chat/provider/response-format-provider', () => ({ useResponseFormatContext: () => ({}) }));
jest.mock('@/components/chat/provider/suggestions-provider', () => ({
  useSuggestionsContext: () => ({ getMessageSuggestions: mockGetMessageSuggestions }),
}));
jest.mock('../answer-md', () => ({ AnswerMd: () => null }));
jest.mock('../message-actions', () => ({ MessageActions: () => null }));
jest.mock('../message-suggestions', () => ({ MessageSuggestions: () => null }));
jest.mock('../message-checkbox', () => ({ __esModule: true, default: () => null }));
jest.mock('../message-sources', () => ({ useResolvedMessageSources: () => [], ResolvedMessageSources: () => null }));

function StreamFixture({ questionId }: { questionId?: number }) {
  const { insertMessage, messageIds } = useChatMessagesContext();

  return (
    <>
      <button type='button' onClick={() => insertMessage({
        message_id: 40,
        content: '',
        author: { author_uuid: 'assistant', author_type: AuthorType.Assistant },
      }, 0, questionId)}>Insert fixture</button>
      {messageIds.includes(40) && <AssistantMessage id={40} isHovered={false} />}
    </>
  );
}

beforeEach(() => jest.clearAllMocks());

it.each([
  { questionId: 10, expected: 10 },
  { questionId: undefined, expected: 39 },
])('streams against question $expected from the actual temporary message', ({ questionId, expected }) => {
  render(<ChatMessagesProvider><StreamFixture questionId={questionId} /></ChatMessagesProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Insert fixture' }));

  expect(mockFetchAnswerStream).toHaveBeenCalledTimes(1);
  expect(mockFetchAnswerStream.mock.calls[0][0]).toBe(expected);
  expect(mockGetMessageSuggestions).toHaveBeenLastCalledWith(expected);
});
