import { Role, type WorkspaceMember } from '@/application/types';

import { APIResponse, executeAPIRequest, executeAPIVoidRequest, getAxios } from './core';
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
}

export interface WorkspaceConversation {
  conversation_id: string;
  peer: WorkspaceChatMember;
  last_message: string | null;
  last_message_at: string | null;
  unread_count: number;
  peer_read_through_id: string;
}

export interface WorkspaceMessagesPage {
  messages: WorkspaceDirectMessage[];
  has_more: boolean;
  peer_typing: boolean;
}

const messagesUrl = (workspaceId: string) => `/api/workspace/${workspaceId}/messages`;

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
  return executeAPIRequest<WorkspaceConversation[]>(() =>
    getAxios()?.get<APIResponse<WorkspaceConversation[]>>(`${messagesUrl(workspaceId)}/conversations`)
  );
}

export async function createWorkspaceConversation(workspaceId: string, recipientUid: string) {
  return executeAPIRequest<{ conversation_id: string }>(() =>
    getAxios()?.post<APIResponse<{ conversation_id: string }>>(`${messagesUrl(workspaceId)}/conversations`, {
      recipient_uid: recipientUid,
    })
  );
}

export async function getWorkspaceMessages(
  workspaceId: string,
  conversationId: string,
  params?: { before_id?: string; after_id?: string }
) {
  return executeAPIRequest<WorkspaceMessagesPage>(() =>
    getAxios()?.get<APIResponse<WorkspaceMessagesPage>>(
      `${messagesUrl(workspaceId)}/conversations/${conversationId}/messages`,
      { params, skipResponseCache: true }
    )
  );
}

export async function sendWorkspaceMessage(workspaceId: string, conversationId: string, content: string) {
  return executeAPIRequest<WorkspaceDirectMessage>(() =>
    getAxios()?.post<APIResponse<WorkspaceDirectMessage>>(
      `${messagesUrl(workspaceId)}/conversations/${conversationId}/messages`,
      { content }
    )
  );
}

export async function editWorkspaceMessage(
  workspaceId: string,
  conversationId: string,
  messageId: string,
  content: string
) {
  return executeAPIRequest<WorkspaceDirectMessage>(() =>
    getAxios()?.patch<APIResponse<WorkspaceDirectMessage>>(
      `${messagesUrl(workspaceId)}/conversations/${conversationId}/messages/${messageId}`,
      { content }
    )
  );
}

export async function deleteWorkspaceMessage(workspaceId: string, conversationId: string, messageId: string) {
  return executeAPIVoidRequest(() =>
    getAxios()?.delete<APIResponse>(`${messagesUrl(workspaceId)}/conversations/${conversationId}/messages/${messageId}`)
  );
}

export async function markWorkspaceConversationRead(workspaceId: string, conversationId: string) {
  return executeAPIVoidRequest(() =>
    getAxios()?.post<APIResponse>(`${messagesUrl(workspaceId)}/conversations/${conversationId}/read`)
  );
}

export async function setWorkspaceConversationTyping(workspaceId: string, conversationId: string, typing: boolean) {
  return executeAPIVoidRequest(() =>
    getAxios()?.post<APIResponse>(`${messagesUrl(workspaceId)}/conversations/${conversationId}/typing`, { typing })
  );
}
