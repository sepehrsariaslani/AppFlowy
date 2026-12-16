import { refreshToken } from '@/application/services/js-services/http/gotrue';
import { getTokenParsed } from '@/application/session/token';
import { Role, type WorkspaceMember } from '@/application/types';

import { getCurrentUser } from './user-api';
import { getMembers } from './workspace-api';

export interface WorkspaceChatMember {
  user_id: string;
  name: string;
  avatar_url: string | null;
}

export interface WorkspaceDirectMessage {
  message_id: string;
  sender: WorkspaceChatMember;
  content: string;
  created_at: string;
  edited_at: string | null;
  is_mine: boolean;
  read_by_peer: boolean;
  is_deleted: boolean;
  parent_message_id: string | null;
  reply_count: number;
  reactions: Array<{ emoji: string; count: number; reacted_by_me: boolean }>;
  attachments: WorkspaceChatAttachment[];
}

export interface WorkspaceChatAttachment {
  attachment_id: string;
  name: string;
  mime_type: string;
  size: number;
}

export interface WorkspaceConversation {
  conversation_id: string;
  kind: 'direct' | 'group';
  title: string;
  peer: WorkspaceChatMember | null;
  member_count: number;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
  peer_read_through_id: string;
}

export interface WorkspaceMessageSearchResult extends WorkspaceDirectMessage {
  conversation_id: string;
  conversation_title: string | null;
}

export interface WorkspaceMessagesPage {
  messages: WorkspaceDirectMessage[];
  has_more: boolean;
  peer_typing: boolean;
}

const messagesUrl = (workspaceId: string) => `/agent-api/w/${encodeURIComponent(workspaceId)}/messaging`;

async function fetchMessaging(workspaceId: string, path: string, method = 'GET', data?: unknown) {
  const initial = getTokenParsed();

  if (!initial) throw new Error('session_expired');
  if (initial.expires_at * 1000 < Date.now() + 30000) await refreshToken(initial.refresh_token);
  const current = getTokenParsed();

  if (!current || current.user.id !== initial.user.id) throw new Error('session_expired');
  const response = await fetch(`${messagesUrl(workspaceId)}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${current.access_token}`,
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    cache: 'no-store',
    credentials: 'same-origin',
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { error?: string };

    throw new Error(error.error || 'messaging_unavailable');
  }

  return response;
}

async function requestMessaging<T>(workspaceId: string, path: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await fetchMessaging(workspaceId, path, method, data);

  return response.json() as Promise<T>;
}

export async function getWorkspaceChatMembers(workspaceId: string) {
  const [members, currentUser] = await Promise.all([getMembers(workspaceId), getCurrentUser(workspaceId)]);

  return members
    .filter((member): member is WorkspaceMember & { uid: string } => (
      Boolean(member.uid)
      && member.uid !== currentUser.uid
      && member.role !== Role.Guest
      && !member.is_pending_invitation
    ))
    .map((member) => ({
      user_id: member.uid,
      name: member.name,
      avatar_url: member.avatar_url || null,
    }));
}

export async function getWorkspaceConversations(workspaceId: string) {
  return requestMessaging<WorkspaceConversation[]>(workspaceId, 'conversations');
}

export async function createWorkspaceConversation(workspaceId: string, recipientUid: string) {
  return requestMessaging<{ conversation_id: string }>(workspaceId, 'conversations', 'POST', { recipient_uid: recipientUid });
}

export async function createWorkspaceChatGroup(workspaceId: string, name: string, memberIds: string[]) {
  return requestMessaging<{ conversation_id: string }>(workspaceId, 'groups', 'POST', { name, member_ids: memberIds });
}

export async function getWorkspaceMessages(
  workspaceId: string,
  conversationId: string,
  params?: { before_id?: string; parent_message_id?: string }
) {
  const query = new URLSearchParams();

  if (params?.before_id) query.set('before_id', params.before_id);
  if (params?.parent_message_id) query.set('parent_message_id', params.parent_message_id);
  const search = query.size ? `?${query.toString()}` : '';

  return requestMessaging<WorkspaceMessagesPage>(workspaceId, `conversations/${encodeURIComponent(conversationId)}/messages${search}`);
}

export async function sendWorkspaceMessage(
  workspaceId: string,
  conversationId: string,
  content: string,
  parentMessageId?: string,
  attachmentIds?: string[]
) {
  return requestMessaging<WorkspaceDirectMessage>(workspaceId, `conversations/${encodeURIComponent(conversationId)}/messages`, 'POST', {
    content,
    ...(parentMessageId ? { parent_message_id: parentMessageId } : {}),
    ...(attachmentIds?.length ? { attachment_ids: attachmentIds } : {}),
  });
}

export async function uploadWorkspaceChatAttachment(workspaceId: string, conversationId: string, file: File) {
  const maxBytes = 5 * 1024 * 1024;

  if (!file.size) throw new Error('attachment_empty');
  if (file.size > maxBytes) throw new Error('attachment_too_large');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';

  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }

  return requestMessaging<WorkspaceChatAttachment>(workspaceId, `conversations/${encodeURIComponent(conversationId)}/attachments`, 'POST', {
    name: file.name,
    mime_type: file.type || 'application/octet-stream',
    data_base64: btoa(binary),
  });
}

export async function getWorkspaceChatAttachment(workspaceId: string, conversationId: string, attachmentId: string) {
  const response = await fetchMessaging(
    workspaceId,
    `conversations/${encodeURIComponent(conversationId)}/attachments/${encodeURIComponent(attachmentId)}`
  );

  return response.blob();
}

export async function editWorkspaceMessage(
  workspaceId: string,
  conversationId: string,
  messageId: string,
  content: string
) {
  return requestMessaging<WorkspaceDirectMessage>(workspaceId, `conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`, 'PATCH', { content });
}

export async function deleteWorkspaceMessage(workspaceId: string, conversationId: string, messageId: string) {
  return requestMessaging<{ ok: boolean }>(workspaceId, `conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`, 'DELETE');
}

export async function markWorkspaceConversationRead(workspaceId: string, conversationId: string) {
  return requestMessaging<{ ok: boolean }>(workspaceId, `conversations/${encodeURIComponent(conversationId)}/read`, 'POST', {});
}

export async function setWorkspaceConversationTyping(workspaceId: string, conversationId: string, typing: boolean) {
  return requestMessaging<{ ok: boolean }>(workspaceId, `conversations/${encodeURIComponent(conversationId)}/typing`, 'POST', { typing });
}

export async function reactToWorkspaceMessage(workspaceId: string, conversationId: string, messageId: string, emoji: string, remove = false) {
  const method = remove ? 'DELETE' : 'POST';

  return requestMessaging<WorkspaceDirectMessage>(
    workspaceId,
    `conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reactions`,
    method,
    { emoji }
  );
}

export async function searchWorkspaceMessages(workspaceId: string, query: string) {
  return requestMessaging<WorkspaceMessageSearchResult[]>(workspaceId, `messages/search?q=${encodeURIComponent(query)}`);
}
