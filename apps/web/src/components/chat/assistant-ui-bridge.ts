import type { ThreadMessageLike } from '@assistant-ui/react';

import { AuthorType, type ChatMessage } from '@/components/chat/types';

/** Projects the legacy AppFlowy chat history into the assistant-ui thread model. */
export function toAssistantThreadMessages(
  messageIds: readonly number[],
  getMessage: (id: number) => ChatMessage | undefined
): ThreadMessageLike[] {
  return messageIds.flatMap((id) => {
    const message = getMessage(id);

    if (!message) return [];

    const role = message.author.author_type === AuthorType.Human
      ? 'user'
      : message.author.author_type === AuthorType.AI || message.author.author_type === AuthorType.Assistant
        ? 'assistant'
        : undefined;

    if (!role) return [];

    return [{ id: String(message.message_id), role, content: message.content }];
  });
}

export function getAssistantMessageText(message: { content: string | readonly { type: string; text?: string }[] }): string {
  if (typeof message.content === 'string') return message.content;

  return message.content.flatMap((part) => part.type === 'text' && part.text ? [part.text] : []).join('\n');
}
