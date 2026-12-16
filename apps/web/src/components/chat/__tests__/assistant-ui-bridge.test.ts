import { AuthorType, type ChatMessage } from '@/components/chat/types';

import { getAssistantMessageText, toAssistantThreadMessages } from '../assistant-ui-bridge';

const message = (messageId: number, authorType: AuthorType, content: string): ChatMessage => ({
  message_id: messageId,
  author: { author_type: authorType, author_uuid: 'test' },
  content,
});

describe('assistant-ui bridge', () => {
  it('projects persisted and streaming AppFlowy messages while omitting system entries', () => {
    const messages = new Map<number, ChatMessage>([
      [10, message(10, AuthorType.Human, 'سؤال فارسی')],
      [11, message(11, AuthorType.Assistant, 'پاسخ در حال تولید')],
      [12, message(12, AuthorType.System, 'internal prompt')],
      [13, message(13, AuthorType.AI, 'پاسخ قدیمی')],
    ]);

    expect(toAssistantThreadMessages([10, 11, 12, 13, 14], (id) => messages.get(id))).toEqual([
      { id: '10', role: 'user', content: 'سؤال فارسی' },
      { id: '11', role: 'assistant', content: 'پاسخ در حال تولید' },
      { id: '13', role: 'assistant', content: 'پاسخ قدیمی' },
    ]);
  });

  it('extracts text parts before sending through the legacy chat API', () => {
    expect(getAssistantMessageText({
      id: 'draft',
      role: 'user',
      content: [{ type: 'text', text: 'پرسش' }, { type: 'image', image: 'data:image/png;base64,abc' }, { type: 'text', text: 'دوم' }],
    })).toBe('پرسش\nدوم');
  });
});
