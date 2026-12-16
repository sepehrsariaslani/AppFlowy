import {
  Check,
  CheckCheck,
  ChevronLeft,
  CornerDownRight,
  Download,
  FileText,
  LoaderCircle,
  MessageSquareText,
  MessagesSquare,
  Pencil,
  Paperclip,
  Plus,
  Search,
  Send,
  SmilePlus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  WorkspaceChatService,
} from '@/application/services/domains';
import type {
  WorkspaceChatMember,
  WorkspaceChatAttachment,
  WorkspaceConversation,
  WorkspaceDirectMessage,
} from '@/application/services/domains/workspace-chat';
import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import type { KeyboardEvent } from 'react';

const MESSAGE_POLL_MS = 2500;
const CONVERSATION_POLL_MS = 12000;
const QUICK_REACTIONS = ['👍', '❤️', '😂', '🙏', '🎉', '🤔', '🚀', '✅'];
const MAX_CHAT_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const MAX_CHAT_ATTACHMENTS = 5;
const CHAT_ATTACHMENT_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,application/zip,.zip';

function compareMessages(first: WorkspaceDirectMessage, second: WorkspaceDirectMessage) {
  const timestampOrder = Date.parse(first.created_at) - Date.parse(second.created_at);

  return timestampOrder || first.message_id.localeCompare(second.message_id);
}

function mergeLatestMessages(previous: WorkspaceDirectMessage[], latest: WorkspaceDirectMessage[]) {
  if (latest.length === 0) return previous;

  const firstLatest = latest[0];
  const olderMessages = previous.filter((message) => compareMessages(message, firstLatest) < 0);

  return [...olderMessages, ...latest];
}

function getMemberInitial(name: string) {
  return [...name.trim()][0] || '؟';
}

function formatClock(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function formatDay(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(value));
}

function formatFileSize(value: number, locale: string) {
  const units = ['B', 'KB', 'MB'];
  let size = value;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: unitIndex === 0 ? 0 : 1 }).format(size)} ${units[unitIndex]}`;
}

function WorkspaceMemberAvatar({ member, size = 'md' }: { member: WorkspaceChatMember; size?: 'sm' | 'md' | 'xl' }) {
  return (
    <Avatar size={size} aria-label={member.name}>
      <AvatarImage src={member.avatar_url ?? undefined} alt='' />
      <AvatarFallback name={member.name}>{getMemberInitial(member.name)}</AvatarFallback>
    </Avatar>
  );
}

function ConversationAvatar({ conversation }: { conversation: WorkspaceConversation }) {
  if (conversation.kind === 'direct' && conversation.peer) return <WorkspaceMemberAvatar member={conversation.peer} />;

  return (
    <Avatar aria-label={conversation.title}>
      <AvatarFallback><Users className='h-4 w-4' aria-hidden='true' /></AvatarFallback>
    </Avatar>
  );
}

export default function WorkspaceChatPage() {
  const workspaceId = useCurrentWorkspaceId();
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('fa') ? 'fa-IR-u-ca-persian' : 'en-US';
  const direction = i18n.dir();
  const [conversations, setConversations] = useState<WorkspaceConversation[]>([]);
  const [members, setMembers] = useState<WorkspaceChatMember[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<WorkspaceDirectMessage[]>([]);
  const [conversationSearch, setConversationSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [showMemberPicker, setShowMemberPicker] = useState(false);
  const [groupMode, setGroupMode] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [groupCreating, setGroupCreating] = useState(false);
  const [conversationLoading, setConversationLoading] = useState(true);
  const [memberLoading, setMemberLoading] = useState(false);
  const [messageLoading, setMessageLoading] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [conversationError, setConversationError] = useState(false);
  const [messageError, setMessageError] = useState(false);
  const [messageRetryKey, setMessageRetryKey] = useState(0);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<WorkspaceChatAttachment[]>([]);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceDirectMessage | null>(null);
  const [activeThreadMessageId, setActiveThreadMessageId] = useState<string | null>(null);
  const [threadMessages, setThreadMessages] = useState<WorkspaceDirectMessage[]>([]);
  const [threadDraft, setThreadDraft] = useState('');
  const [threadSending, setThreadSending] = useState(false);
  const [threadPendingAttachments, setThreadPendingAttachments] = useState<WorkspaceChatAttachment[]>([]);
  const [threadUploadingAttachments, setThreadUploadingAttachments] = useState(false);
  const [reactionMenuMessageId, setReactionMenuMessageId] = useState<string | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const scrollToLatestRef = useRef(true);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | undefined>(undefined);
  const lastTypingSentAtRef = useRef(0);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const threadAttachmentInputRef = useRef<HTMLInputElement>(null);
  const activeConversationIdRef = useRef(activeConversationId);
  const activeThreadMessageIdRef = useRef(activeThreadMessageId);

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.conversation_id === activeConversationId),
    [activeConversationId, conversations]
  );
  const activeThreadParent = useMemo(
    () => messages.find((message) => message.message_id === activeThreadMessageId) ?? null,
    [activeThreadMessageId, messages]
  );

  const reloadConversations = useCallback(async () => {
    if (!workspaceId) return [];

    const next = await WorkspaceChatService.getWorkspaceConversations(workspaceId);

    setConversations(next);
    setConversationError(false);
    return next;
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId) return;
    let active = true;

    const load = async () => {
      try {
        setConversationLoading(true);
        setConversationError(false);
        const next = await WorkspaceChatService.getWorkspaceConversations(workspaceId);

        if (!active) return;
        setConversations(next);
        setActiveConversationId((current) => current && next.some((item) => item.conversation_id === current)
          ? current
          : next[0]?.conversation_id ?? null);
      } catch {
        if (active) setConversationError(true);
      } finally {
        if (active) setConversationLoading(false);
      }
    };

    void load();
    const interval = window.setInterval(() => {
      void WorkspaceChatService.getWorkspaceConversations(workspaceId)
        .then((next) => {
          if (active) setConversations(next);
        })
        .catch(() => undefined);
    }, CONVERSATION_POLL_MS);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId || !activeConversationId) {
      setMessages([]);
      setHasOlderMessages(false);
      setPeerTyping(false);
      setMessageLoading(false);
      return;
    }

    let active = true;
    let initialized = false;
    let inFlight = false;

    setMessages([]);
    setMessageLoading(true);
    setMessageError(false);
    scrollToLatestRef.current = true;

    const loadLatest = async (initial: boolean) => {
      if (inFlight) return;
      inFlight = true;
      try {
        const page = await WorkspaceChatService.getWorkspaceMessages(workspaceId, activeConversationId);

        if (!active) return;
        setMessages((previous) => initial ? page.messages : mergeLatestMessages(previous, page.messages));
        setHasOlderMessages(page.has_more);
        setPeerTyping(page.peer_typing);
        setMessageError(false);
        if (page.messages.length > 0) {
          await WorkspaceChatService.markWorkspaceConversationRead(workspaceId, activeConversationId).catch(() => undefined);
        }
      } catch {
        if (active && initial) setMessageError(true);
      } finally {
        inFlight = false;
        if (active && initial) setMessageLoading(false);
      }
    };

    void loadLatest(true).then(() => {
      initialized = true;
      void reloadConversations().catch(() => undefined);
    });
    const interval = window.setInterval(() => {
      if (initialized) void loadLatest(false);
    }, MESSAGE_POLL_MS);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [activeConversationId, messageRetryKey, reloadConversations, workspaceId]);

  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
    setPendingAttachments([]);
    setThreadPendingAttachments([]);
  }, [activeConversationId]);

  useEffect(() => {
    activeThreadMessageIdRef.current = activeThreadMessageId;
    setThreadPendingAttachments([]);
  }, [activeThreadMessageId]);

  useEffect(() => {
    if (!workspaceId || !activeConversationId || !activeThreadMessageId) {
      setThreadMessages((current) => current.length === 0 ? current : []);
      return;
    }

    let active = true;
    const loadThread = async () => {
      try {
        const page = await WorkspaceChatService.getWorkspaceMessages(workspaceId, activeConversationId, {
          parent_message_id: activeThreadMessageId,
        });

        if (active) setThreadMessages(page.messages);
      } catch {
        if (active) toast.error(t('workspaceChat.loadFailed'));
      }
    };

    void loadThread();
    const interval = window.setInterval(() => void loadThread(), MESSAGE_POLL_MS);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [activeConversationId, activeThreadMessageId, t, workspaceId]);

  useEffect(() => {
    if (!scrollToLatestRef.current) return;
    const target = endOfMessagesRef.current;

    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }
  }, [messages, peerTyping]);

  useEffect(() => () => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
  }, []);

  const visibleConversations = useMemo(() => {
    const query = conversationSearch.trim().toLocaleLowerCase();

    if (!query) return conversations;
    return conversations.filter((conversation) =>
      `${conversation.title} ${conversation.last_message ?? ''}`.toLocaleLowerCase().includes(query)
    );
  }, [conversationSearch, conversations]);

  const visibleMembers = useMemo(() => {
    const query = memberSearch.trim().toLocaleLowerCase();

    return members.filter((member) => !query || member.name.toLocaleLowerCase().includes(query));
  }, [memberSearch, members]);

  const stopTyping = useCallback(() => {
    if (!workspaceId || !activeConversationId) return;
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = undefined;
    lastTypingSentAtRef.current = 0;
    void WorkspaceChatService.setWorkspaceConversationTyping(workspaceId, activeConversationId, false).catch(() => undefined);
  }, [activeConversationId, workspaceId]);

  const updateDraft = useCallback((value: string) => {
    setDraft(value);
    if (!workspaceId || !activeConversationId) return;

    const now = Date.now();

    if (value.trim() && now - lastTypingSentAtRef.current >= 3500) {
      lastTypingSentAtRef.current = now;
      void WorkspaceChatService.setWorkspaceConversationTyping(workspaceId, activeConversationId, true).catch(() => undefined);
    }

    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(stopTyping, 6500);
  }, [activeConversationId, stopTyping, workspaceId]);

  const openMemberPicker = useCallback(async () => {
    setShowMemberPicker(true);
    setGroupMode(false);
    setGroupName('');
    setSelectedMemberIds([]);
    setMemberSearch('');
    if (!workspaceId) return;
    try {
      setMemberLoading(true);
      const next = await WorkspaceChatService.getWorkspaceChatMembers(workspaceId);

      setMembers(next);
    } catch {
      toast.error(t('workspaceChat.conversationFailed'));
    } finally {
      setMemberLoading(false);
    }
  }, [t, workspaceId]);

  const startConversation = useCallback(async (member: WorkspaceChatMember) => {
    if (!workspaceId) return;
    const existing = conversations.find((conversation) => conversation.kind === 'direct' && conversation.peer?.user_id === member.user_id);

    if (existing) {
      setActiveConversationId(existing.conversation_id);
      setShowMemberPicker(false);
      return;
    }

    try {
      const created = await WorkspaceChatService.createWorkspaceConversation(workspaceId, member.user_id);

      setActiveConversationId(created.conversation_id);
      setShowMemberPicker(false);
      setConversations((current) => [
        {
          conversation_id: created.conversation_id,
          kind: 'direct',
          title: member.name,
          peer: member,
          member_count: 2,
          last_message: null,
          last_message_at: null,
          unread_count: 0,
          peer_read_through_id: '0',
        },
        ...current.filter((conversation) => conversation.conversation_id !== created.conversation_id),
      ]);
      void reloadConversations().catch(() => undefined);
    } catch {
      toast.error(t('workspaceChat.conversationFailed'));
    }
  }, [conversations, reloadConversations, t, workspaceId]);

  const toggleGroupMember = useCallback((userId: string) => {
    setSelectedMemberIds((current) => current.includes(userId)
      ? current.filter((id) => id !== userId)
      : [...current, userId]);
  }, []);

  const createGroup = useCallback(async () => {
    if (!workspaceId || !groupName.trim() || selectedMemberIds.length < 2 || groupCreating) return;
    try {
      setGroupCreating(true);
      const created = await WorkspaceChatService.createWorkspaceChatGroup(workspaceId, groupName.trim(), selectedMemberIds);

      setShowMemberPicker(false);
      setGroupMode(false);
      setSelectedMemberIds([]);
      setGroupName('');
      const next = await reloadConversations();

      setActiveConversationId(created.conversation_id);
      if (!next.some((conversation) => conversation.conversation_id === created.conversation_id)) {
        void reloadConversations().catch(() => undefined);
      }
    } catch {
      toast.error(t('workspaceChat.groupCreateFailed'));
    } finally {
      setGroupCreating(false);
    }
  }, [groupCreating, groupName, reloadConversations, selectedMemberIds, t, workspaceId]);

  const loadOlderMessages = useCallback(async () => {
    if (!workspaceId || !activeConversationId || !messages[0] || olderLoading) return;
    try {
      setOlderLoading(true);
      const page = await WorkspaceChatService.getWorkspaceMessages(workspaceId, activeConversationId, {
        before_id: messages[0].message_id,
      });

      scrollToLatestRef.current = false;
      setMessages((current) => {
        const existingIds = new Set(current.map((message) => message.message_id));

        return [...page.messages.filter((message) => !existingIds.has(message.message_id)), ...current];
      });
      setHasOlderMessages(page.has_more);
    } catch {
      toast.error(t('workspaceChat.loadFailed'));
    } finally {
      setOlderLoading(false);
    }
  }, [activeConversationId, messages, olderLoading, t, workspaceId]);

  const sendMessage = useCallback(async () => {
    const content = draft.trim();

    if (!workspaceId || !activeConversationId || (!content && !pendingAttachments.length) || sending || uploadingAttachments) return;
    try {
      setSending(true);
      stopTyping();
      const sent = await WorkspaceChatService.sendWorkspaceMessage(
        workspaceId,
        activeConversationId,
        content,
        undefined,
        pendingAttachments.map((attachment) => attachment.attachment_id)
      );

      setMessages((current) => current.some((message) => message.message_id === sent.message_id)
        ? current
        : [...current, sent]);
      setDraft('');
      setPendingAttachments([]);
      scrollToLatestRef.current = true;
      void reloadConversations().catch(() => undefined);
    } catch {
      toast.error(t('workspaceChat.sendFailed'));
    } finally {
      setSending(false);
    }
  }, [activeConversationId, draft, pendingAttachments, reloadConversations, sending, stopTyping, t, uploadingAttachments, workspaceId]);

  const sendThreadReply = useCallback(async () => {
    const content = threadDraft.trim();

    if (!workspaceId || !activeConversationId || !activeThreadMessageId || (!content && !threadPendingAttachments.length) || threadSending || threadUploadingAttachments) return;
    try {
      setThreadSending(true);
      const sent = await WorkspaceChatService.sendWorkspaceMessage(
        workspaceId,
        activeConversationId,
        content,
        activeThreadMessageId,
        threadPendingAttachments.map((attachment) => attachment.attachment_id)
      );

      setThreadMessages((current) => current.some((message) => message.message_id === sent.message_id)
        ? current
        : [...current, sent]);
      setThreadDraft('');
      setThreadPendingAttachments([]);
      void reloadConversations().catch(() => undefined);
    } catch {
      toast.error(t('workspaceChat.sendFailed'));
    } finally {
      setThreadSending(false);
    }
  }, [activeConversationId, activeThreadMessageId, reloadConversations, t, threadDraft, threadPendingAttachments, threadSending, threadUploadingAttachments, workspaceId]);

  const toggleReaction = useCallback(async (message: WorkspaceDirectMessage, emoji: string) => {
    if (!workspaceId || !activeConversationId) return;
    const currentReaction = message.reactions.find((reaction) => reaction.emoji === emoji);

    try {
      const updated = await WorkspaceChatService.reactToWorkspaceMessage(
        workspaceId,
        activeConversationId,
        message.message_id,
        emoji,
        Boolean(currentReaction?.reacted_by_me)
      );
      const update = (items: WorkspaceDirectMessage[]) => items.map((item) => item.message_id === updated.message_id ? updated : item);

      setMessages(update);
      setThreadMessages(update);
      setReactionMenuMessageId(null);
    } catch {
      toast.error(t('workspaceChat.reactionFailed'));
    }
  }, [activeConversationId, t, workspaceId]);

  const saveEditedMessage = useCallback(async () => {
    if (!workspaceId || !activeConversationId || !editingMessageId) return;
    const content = editingContent.trim();

    if (!content) return;
    try {
      const updated = await WorkspaceChatService.editWorkspaceMessage(
        workspaceId,
        activeConversationId,
        editingMessageId,
        content
      );

      setMessages((current) => current.map((message) => message.message_id === updated.message_id ? updated : message));
      setEditingMessageId(null);
      setEditingContent('');
    } catch {
      toast.error(t('workspaceChat.messageEditFailed'));
    }
  }, [activeConversationId, editingContent, editingMessageId, t, workspaceId]);

  const deleteMessage = useCallback(async () => {
    if (!workspaceId || !activeConversationId || !deleteTarget) return;
    try {
      await WorkspaceChatService.deleteWorkspaceMessage(workspaceId, activeConversationId, deleteTarget.message_id);
      setMessages((current) => current.map((message) => message.message_id === deleteTarget.message_id
        ? { ...message, content: '', edited_at: null, is_deleted: true }
        : message));
      setDeleteTarget(null);
      void reloadConversations().catch(() => undefined);
    } catch {
      toast.error(t('workspaceChat.messageDeleteFailed'));
    }
  }, [activeConversationId, deleteTarget, reloadConversations, t, workspaceId]);

  const handleComposerKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendMessage();
    }
  }, [sendMessage]);

  const handleThreadKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendThreadReply();
    }
  }, [sendThreadReply]);

  const uploadAttachments = useCallback(async (files: FileList | null, inThread = false) => {
    if (!files?.length || !workspaceId || !activeConversationId) return;
    const targetConversationId = activeConversationId;
    const targetThreadMessageId = inThread ? activeThreadMessageId : null;
    const pending = inThread ? threadPendingAttachments : pendingAttachments;
    const remaining = MAX_CHAT_ATTACHMENTS - pending.length;

    if (files.length > remaining) {
      toast.error(t('workspaceChat.attachmentLimit', { count: MAX_CHAT_ATTACHMENTS }));
      return;
    }

    const setUploading = inThread ? setThreadUploadingAttachments : setUploadingAttachments;
    const setPending = inThread ? setThreadPendingAttachments : setPendingAttachments;

    try {
      setUploading(true);
      for (const file of Array.from(files)) {
        if (!file.size) {
          throw new Error('attachment_empty');
        }

        if (file.size > MAX_CHAT_ATTACHMENT_BYTES) {
          throw new Error('attachment_too_large');
        }

        const attachment = await WorkspaceChatService.uploadWorkspaceChatAttachment(
          workspaceId,
          targetConversationId,
          file
        );

        if (activeConversationIdRef.current === targetConversationId
          && (!inThread || activeThreadMessageIdRef.current === targetThreadMessageId)) {
          setPending((current) => [...current, attachment]);
        }
      }
    } catch (error) {
      const errorKey = error instanceof Error && error.message === 'attachment_too_large'
        ? 'workspaceChat.attachmentTooLarge'
        : error instanceof Error && error.message === 'attachment_empty'
          ? 'workspaceChat.attachmentEmpty'
          : 'workspaceChat.attachmentUploadFailed';

      toast.error(t(errorKey));
    } finally {
      setUploading(false);
    }
  }, [activeConversationId, activeThreadMessageId, pendingAttachments, t, threadPendingAttachments, workspaceId]);

  const downloadAttachment = useCallback(async (attachment: WorkspaceChatAttachment) => {
    if (!workspaceId || !activeConversationId) return;
    try {
      const blob = await WorkspaceChatService.getWorkspaceChatAttachment(
        workspaceId,
        activeConversationId,
        attachment.attachment_id
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;
      link.download = attachment.name;
      link.rel = 'noopener';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error(t('workspaceChat.attachmentDownloadFailed'));
    }
  }, [activeConversationId, t, workspaceId]);

  const renderAttachments = (attachments: WorkspaceChatAttachment[] | undefined) => (
    attachments?.length ? (
      <ul className='mt-2 flex flex-col gap-1.5'>
        {attachments.map((attachment) => (
          <li key={attachment.attachment_id}>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='h-auto max-w-full justify-start gap-2 px-1.5 py-1 text-start'
              aria-label={t('workspaceChat.downloadAttachment', { name: attachment.name })}
              onClick={() => void downloadAttachment(attachment)}
            >
              {attachment.mime_type.startsWith('image/') ? <Paperclip className='h-4 w-4 shrink-0' aria-hidden='true' /> : <FileText className='h-4 w-4 shrink-0' aria-hidden='true' />}
              <span className='min-w-0 truncate'>{attachment.name}</span>
              <span className='shrink-0 text-[10px] opacity-70'>{formatFileSize(attachment.size, locale)}</span>
              <Download className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
            </Button>
          </li>
        ))}
      </ul>
    ) : null
  );

  const renderPendingAttachments = (
    attachments: WorkspaceChatAttachment[],
    removeAttachment: (id: string) => void
  ) => attachments.length ? (
    <ul className='flex flex-wrap gap-1.5 px-1 pt-1'>
      {attachments.map((attachment) => (
        <li key={attachment.attachment_id} className='flex max-w-full items-center gap-1 rounded-md border border-border-primary bg-background-primary px-2 py-1 text-xs'>
          <Paperclip className='h-3.5 w-3.5 shrink-0 text-icon-secondary' aria-hidden='true' />
          <span className='max-w-48 truncate'>{attachment.name}</span>
          <span className='shrink-0 text-text-tertiary'>{formatFileSize(attachment.size, locale)}</span>
          <button type='button' className='rounded p-1 hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick' aria-label={t('workspaceChat.removeAttachment', { name: attachment.name })} onClick={() => removeAttachment(attachment.attachment_id)}>
            <X className='h-3.5 w-3.5' aria-hidden='true' />
          </button>
        </li>
      ))}
    </ul>
  ) : null;

  return (
    <section
      dir={direction}
      className='flex h-[calc(100dvh-7rem)] min-h-[420px] overflow-hidden border border-border-primary bg-background-primary text-text-primary max-sm:h-[calc(100dvh-6rem)]'
      aria-label={t('workspaceChat.title')}
    >
      <aside className={cn(
        'flex w-[340px] max-w-[38%] shrink-0 flex-col border-e border-border-primary bg-background-secondary',
        activeConversationId && 'max-sm:hidden'
      )}>
        <div className='flex items-center justify-between gap-3 border-b border-border-primary px-4 py-4'>
          <div className='min-w-0'>
            <h1 className='truncate text-base font-semibold'>{t('workspaceChat.title')}</h1>
            <p className='mt-1 truncate text-xs text-text-secondary'>{t('workspaceChat.subtitle')}</p>
          </div>
          <Button
            type='button'
            variant='outline'
            size='icon'
            aria-label={t('workspaceChat.newConversation')}
            title={t('workspaceChat.newConversation')}
            onClick={() => void openMemberPicker()}
          >
            <Plus className='h-4 w-4' aria-hidden='true' />
          </Button>
        </div>

        <label className='relative mx-3 my-3 block'>
          <Search className='pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-icon-secondary' aria-hidden='true' />
          <input
            type='search'
            value={showMemberPicker ? memberSearch : conversationSearch}
            onChange={(event) => showMemberPicker ? setMemberSearch(event.target.value) : setConversationSearch(event.target.value)}
            placeholder={t(showMemberPicker ? 'workspaceChat.searchMembers' : 'workspaceChat.searchConversations')}
            aria-label={t(showMemberPicker ? 'workspaceChat.searchMembers' : 'workspaceChat.searchConversations')}
            className='h-10 w-full rounded-md border border-border-primary bg-background-primary ps-9 pe-3 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
          />
        </label>

        <div className='flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-3' aria-live='polite'>
          {showMemberPicker ? (
            <>
              <div className='flex items-center justify-between px-2 pb-2 pt-1'>
                <h2 className='text-xs font-semibold uppercase tracking-wide text-text-secondary'>{t(groupMode ? 'workspaceChat.newGroup' : 'workspaceChat.members')}</h2>
                <div className='flex items-center gap-1'>
                  <Button variant='ghost' size='sm' onClick={() => {
                    setGroupMode((current) => !current);
                    setSelectedMemberIds([]);
                    setGroupName('');
                  }}>
                    <Users className='h-3.5 w-3.5' aria-hidden='true' />
                    {t(groupMode ? 'workspaceChat.directConversation' : 'workspaceChat.newGroup')}
                  </Button>
                  <Button variant='ghost' size='icon-sm' aria-label={t('workspaceChat.cancel')} onClick={() => setShowMemberPicker(false)}>
                    <X className='h-4 w-4' aria-hidden='true' />
                  </Button>
                </div>
              </div>
              {groupMode && (
                <input
                  value={groupName}
                  onChange={(event) => setGroupName(event.target.value)}
                  maxLength={80}
                  placeholder={t('workspaceChat.groupName')}
                  aria-label={t('workspaceChat.groupName')}
                  className='mx-2 mb-2 h-10 rounded-md border border-border-primary bg-background-primary px-3 text-sm text-text-primary placeholder:text-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
                />
              )}
              {memberLoading ? (
                <div role='status' className='flex items-center justify-center gap-2 py-8 text-sm text-text-secondary'>
                <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' />{t('workspaceChat.loading')}
                </div>
              ) : visibleMembers.length === 0 ? (
                <p className='px-3 py-8 text-center text-sm text-text-secondary'>{t('workspaceChat.noMembers')}</p>
              ) : visibleMembers.map((member) => (
                <button
                  type='button'
                  key={member.user_id}
                  aria-pressed={groupMode ? selectedMemberIds.includes(member.user_id) : undefined}
                  onClick={() => groupMode ? toggleGroupMember(member.user_id) : void startConversation(member)}
                  className='flex min-h-14 w-full items-center gap-3 rounded-md px-2 text-start transition-colors hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
                >
                  <WorkspaceMemberAvatar member={member} />
                  <span className='min-w-0 flex-1 truncate text-sm font-medium'>{member.name}</span>
                  {groupMode ? (
                    <span className={cn('flex h-5 w-5 items-center justify-center rounded border border-border-primary', selectedMemberIds.includes(member.user_id) && 'border-fill-theme-thick bg-fill-theme-thick text-text-on-fill')}>
                      {selectedMemberIds.includes(member.user_id) && <Check className='h-3.5 w-3.5' aria-hidden='true' />}
                    </span>
                  ) : <span className='text-xs text-text-tertiary'>{t('workspaceChat.memberLabel')}</span>}
                </button>
              ))}
              {groupMode && (
                <div className='sticky bottom-0 mt-auto border-t border-border-primary bg-background-secondary p-2'>
                  <Button className='w-full' disabled={!groupName.trim() || selectedMemberIds.length < 2 || groupCreating} onClick={() => void createGroup()}>
                    {groupCreating ? <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' /> : <Users className='h-4 w-4' aria-hidden='true' />}
                    {t('workspaceChat.createGroup')}
                  </Button>
                </div>
              )}
            </>
          ) : conversationLoading ? (
            <div role='status' className='flex items-center justify-center gap-2 py-10 text-sm text-text-secondary'>
              <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' />{t('workspaceChat.loading')}
            </div>
          ) : conversationError ? (
            <div role='alert' className='flex flex-col items-center gap-3 px-3 py-8 text-center'>
              <p className='text-sm text-text-secondary'>{t('workspaceChat.loadFailed')}</p>
              <Button variant='outline' size='sm' onClick={() => void reloadConversations().catch(() => setConversationError(true))}>
                {t('workspaceChat.retry')}
              </Button>
            </div>
          ) : visibleConversations.length === 0 ? (
            <div className='mx-auto flex max-w-[230px] flex-1 flex-col items-center justify-center gap-3 px-4 text-center'>
              <div className='flex h-12 w-12 items-center justify-center rounded-full bg-fill-content text-icon-secondary'>
                <MessagesSquare className='h-5 w-5' aria-hidden='true' />
              </div>
              <p className='text-sm text-text-secondary'>{t('workspaceChat.noConversations')}</p>
              <Button variant='outline' size='sm' onClick={() => void openMemberPicker()}>
                <Plus className='h-4 w-4' aria-hidden='true' />{t('workspaceChat.newConversation')}
              </Button>
            </div>
          ) : visibleConversations.map((conversation) => (
            <button
              type='button'
              key={conversation.conversation_id}
              onClick={() => {
                setShowMemberPicker(false);
                setActiveConversationId(conversation.conversation_id);
              }}
              aria-current={activeConversationId === conversation.conversation_id ? 'true' : undefined}
              className={cn(
                'flex min-h-[68px] w-full items-center gap-3 rounded-md px-2 text-start transition-colors hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick',
                activeConversationId === conversation.conversation_id && 'bg-fill-content-hover'
              )}
            >
              <ConversationAvatar conversation={conversation} />
              <span className='min-w-0 flex-1'>
                <span className='flex items-center justify-between gap-2'>
                  <span className='truncate text-sm font-medium'>{conversation.title}</span>
                  {conversation.last_message_at && (
                    <span className='shrink-0 text-[11px] text-text-tertiary'>{formatClock(conversation.last_message_at, locale)}</span>
                  )}
                </span>
                <span className='mt-1 flex items-center justify-between gap-2'>
                  <span className='truncate text-xs text-text-secondary'>{conversation.last_message ?? t('workspaceChat.startConversation')}</span>
                  {conversation.unread_count > 0 && (
                    <span className='flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-fill-theme-thick px-1 text-[10px] font-semibold text-text-on-fill'>
                      {conversation.unread_count > 99 ? '99+' : conversation.unread_count}
                    </span>
                  )}
                </span>
              </span>
            </button>
          ))}
        </div>
      </aside>

      <div className={cn('relative flex min-w-0 flex-1 flex-col', !activeConversationId && 'max-sm:hidden')}>
        {activeConversationId && activeConversation ? (
          <>
            <header className='flex min-h-[68px] items-center gap-3 border-b border-border-primary px-4 py-3'>
              <Button
                type='button'
                variant='ghost'
                size='icon'
                className='hidden max-sm:inline-flex'
                aria-label={t('workspaceChat.closeConversation')}
                onClick={() => setActiveConversationId(null)}
              >
                <ChevronLeft className={cn('h-5 w-5', direction === 'rtl' && 'rotate-180')} aria-hidden='true' />
              </Button>
              <ConversationAvatar conversation={activeConversation} />
              <div className='min-w-0'>
                <h2 className='truncate text-sm font-semibold'>{activeConversation.title}</h2>
                <p className='mt-0.5 text-xs text-text-secondary'>{peerTyping ? t('workspaceChat.typing') : activeConversation.kind === 'group' ? t('workspaceChat.memberCount', { count: activeConversation.member_count }) : t('workspaceChat.memberLabel')}</p>
              </div>
            </header>

            <div
              ref={messagesContainerRef}
              role='log'
              aria-label={t('workspaceChat.conversations')}
              aria-live='polite'
              className='flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-7'
              onScroll={(event) => {
                const element = event.currentTarget;

                scrollToLatestRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 160;
              }}
            >
              {hasOlderMessages && (
                <div className='mb-4 flex justify-center'>
                  <Button variant='ghost' size='sm' disabled={olderLoading} onClick={() => void loadOlderMessages()}>
                    {olderLoading ? <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' /> : null}
                    {t(olderLoading ? 'workspaceChat.loadingOlder' : 'workspaceChat.loadOlder')}
                  </Button>
                </div>
              )}
              {messageLoading ? (
                <div role='status' className='flex flex-1 items-center justify-center gap-2 text-sm text-text-secondary'>
                  <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' />{t('workspaceChat.loadingMessages')}
                </div>
              ) : messageError ? (
                <div role='alert' className='flex flex-1 flex-col items-center justify-center gap-3 text-center'>
                  <p className='text-sm text-text-secondary'>{t('workspaceChat.loadFailed')}</p>
                  <Button variant='outline' size='sm' onClick={() => setMessageRetryKey((value) => value + 1)}>{t('workspaceChat.retry')}</Button>
                </div>
              ) : messages.length === 0 ? (
                <div className='flex flex-1 flex-col items-center justify-center gap-2 text-center'>
                  <MessageSquareText className='h-8 w-8 text-icon-tertiary' aria-hidden='true' />
                  <p className='text-sm text-text-secondary'>{t('workspaceChat.startConversation')}</p>
                </div>
              ) : (
                <div className='mx-auto flex w-full max-w-3xl flex-col gap-3'>
                  {messages.map((message, index) => {
                    const previous = messages[index - 1];
                    const startsNewDay = !previous || new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString();

                    return (
                      <div key={message.message_id}>
                        {startsNewDay && (
                          <div className='my-4 flex items-center gap-3 text-[11px] text-text-tertiary'>
                            <span className='h-px flex-1 bg-border-primary' />
                            <span>{formatDay(message.created_at, locale)}</span>
                            <span className='h-px flex-1 bg-border-primary' />
                          </div>
                        )}
                        <div className={cn('group flex items-end gap-2', message.is_mine && 'flex-row-reverse')}>
                          {message.is_mine ? <span className='w-8 shrink-0' /> : <WorkspaceMemberAvatar member={message.sender} size='sm' />}
                          <div className={cn(
                            'relative max-w-[min(78%,42rem)] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm',
                            message.is_mine ? 'rounded-ee-sm bg-fill-theme-thick text-text-on-fill' : 'rounded-es-sm border border-border-primary bg-background-secondary text-text-primary'
                          )}>
                            {editingMessageId === message.message_id ? (
                              <div className='min-w-[220px] space-y-2'>
                                <textarea
                                  autoFocus
                                  value={editingContent}
                                  onChange={(event) => setEditingContent(event.target.value)}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                      event.preventDefault();
                                      void saveEditedMessage();
                                    }
                                  }}
                                  aria-label={t('workspaceChat.edit')}
                                  className='max-h-40 min-h-16 w-full resize-y rounded-md border border-border-primary bg-background-primary px-2 py-1.5 text-sm text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'
                                />
                                <div className='flex justify-end gap-2'>
                                  <Button variant='ghost' size='sm' onClick={() => setEditingMessageId(null)}>{t('workspaceChat.cancel')}</Button>
                                  <Button size='sm' onClick={() => void saveEditedMessage()}>{t('workspaceChat.save')}</Button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p dir='auto' className={cn('whitespace-pre-wrap break-words leading-6', message.is_deleted && 'italic opacity-80')}>
                                  {message.is_deleted ? t('workspaceChat.deletedMessage') : message.content}
                                </p>
                                {!message.is_deleted && renderAttachments(message.attachments)}
                                <div className={cn('mt-1 flex items-center gap-1.5 text-[10px]', message.is_mine ? 'justify-end text-text-on-fill/75' : 'text-text-tertiary')}>
                                  {message.edited_at && !message.is_deleted && <span>{t('workspaceChat.edited')}</span>}
                                  <time dateTime={message.created_at}>{formatClock(message.created_at, locale)}</time>
                                  {message.is_mine && !message.is_deleted && (
                                    message.read_by_peer
                                      ? <CheckCheck className='h-3.5 w-3.5' aria-label={t('workspaceChat.peerRead')} />
                                      : <Check className='h-3.5 w-3.5' aria-label={t('workspaceChat.sent')} />
                                  )}
                                </div>
                                {message.reactions.length > 0 && (
                                  <div className={cn('mt-2 flex flex-wrap gap-1', message.is_mine && 'justify-end')}>
                                    {message.reactions.map((reaction) => (
                                      <button
                                        type='button'
                                        key={reaction.emoji}
                                        aria-label={t('workspaceChat.toggleReaction', { emoji: reaction.emoji, count: reaction.count })}
                                        aria-pressed={reaction.reacted_by_me}
                                        onClick={() => void toggleReaction(message, reaction.emoji)}
                                        className={cn('rounded-full border border-border-primary px-2 py-0.5 text-[11px] transition-colors hover:bg-fill-content-hover', reaction.reacted_by_me && 'border-border-theme-thick bg-fill-content-hover')}
                                      >
                                        {reaction.emoji} {reaction.count}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                          {!message.is_deleted && editingMessageId !== message.message_id && (
                            <div className='relative flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100'>
                              <Button
                                variant='ghost'
                                size='icon-sm'
                                aria-label={t('workspaceChat.reply')}
                                title={t('workspaceChat.reply')}
                                onClick={() => {
                                  setActiveThreadMessageId(message.message_id);
                                  setThreadDraft('');
                                }}
                              >
                                <CornerDownRight className='h-3.5 w-3.5' aria-hidden='true' />
                                {message.reply_count > 0 && <span className='text-[10px]'>{message.reply_count}</span>}
                              </Button>
                              <Button
                                variant='ghost'
                                size='icon-sm'
                                aria-label={t('workspaceChat.react')}
                                title={t('workspaceChat.react')}
                                onClick={() => setReactionMenuMessageId((current) => current === message.message_id ? null : message.message_id)}
                              >
                                <SmilePlus className='h-3.5 w-3.5' aria-hidden='true' />
                              </Button>
                              {message.is_mine && (
                                <>
                              <Button
                                variant='ghost'
                                size='icon-sm'
                                aria-label={t('workspaceChat.edit')}
                                title={t('workspaceChat.edit')}
                                onClick={() => {
                                  setEditingMessageId(message.message_id);
                                  setEditingContent(message.content);
                                }}
                              >
                                <Pencil className='h-3.5 w-3.5' aria-hidden='true' />
                              </Button>
                              <Button
                                variant='ghost'
                                size='icon-sm'
                                aria-label={t('workspaceChat.delete')}
                                title={t('workspaceChat.delete')}
                                onClick={() => setDeleteTarget(message)}
                              >
                                <Trash2 className='h-3.5 w-3.5' aria-hidden='true' />
                              </Button>
                                </>
                              )}
                              {reactionMenuMessageId === message.message_id && (
                                <div className='absolute bottom-full end-0 z-10 mb-1 flex gap-1 rounded-lg border border-border-primary bg-background-primary p-1 shadow-lg'>
                                  {QUICK_REACTIONS.map((emoji) => (
                                    <button key={emoji} type='button' aria-label={t('workspaceChat.reactWith', { emoji })} onClick={() => void toggleReaction(message, emoji)} className='rounded-md p-1.5 text-base hover:bg-fill-content-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-border-theme-thick'>
                                      {emoji}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {peerTyping && (
                    <div className='flex items-center gap-2 ps-10 text-xs text-text-secondary' role='status'>
                      <span className='flex gap-1' aria-hidden='true'><i className='h-1 w-1 motion-safe:animate-bounce rounded-full bg-icon-secondary' /><i className='h-1 w-1 motion-safe:animate-bounce rounded-full bg-icon-secondary [animation-delay:120ms]' /><i className='h-1 w-1 motion-safe:animate-bounce rounded-full bg-icon-secondary [animation-delay:240ms]' /></span>
                      {t('workspaceChat.typing')}
                    </div>
                  )}
                  <div ref={endOfMessagesRef} />
                </div>
              )}
            </div>

            <form
              className='border-t border-border-primary bg-background-primary px-3 py-3 sm:px-5'
              onSubmit={(event) => {
                event.preventDefault();
                void sendMessage();
              }}
            >
              <input
                ref={attachmentInputRef}
                type='file'
                multiple
                accept={CHAT_ATTACHMENT_ACCEPT}
                className='hidden'
                aria-label={t('workspaceChat.attachFiles')}
                onChange={(event) => {
                  void uploadAttachments(event.currentTarget.files);
                  event.currentTarget.value = '';
                }}
              />
              <div className='mx-auto max-w-3xl rounded-xl border border-border-primary bg-background-secondary p-2 focus-within:border-border-theme-thick focus-within:ring-1 focus-within:ring-border-theme-thick'>
                <div className='flex items-end gap-2'>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-lg'
                    aria-label={t('workspaceChat.attachFiles')}
                    title={t('workspaceChat.attachFiles')}
                    disabled={uploadingAttachments || pendingAttachments.length >= MAX_CHAT_ATTACHMENTS}
                    onClick={() => attachmentInputRef.current?.click()}
                  >
                    {uploadingAttachments ? <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' /> : <Paperclip className='h-4 w-4' aria-hidden='true' />}
                  </Button>
                  <textarea
                    value={draft}
                    rows={1}
                    maxLength={4000}
                    onChange={(event) => updateDraft(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder={t('workspaceChat.composePlaceholder')}
                    aria-label={t('workspaceChat.composePlaceholder')}
                    className='max-h-36 min-h-10 flex-1 resize-y bg-transparent px-2 py-2 text-sm text-text-primary outline-none placeholder:text-text-tertiary focus-visible:ring-0'
                  />
                  <Button
                    type='submit'
                    size='icon-lg'
                    aria-label={t('workspaceChat.send')}
                    title={t('workspaceChat.send')}
                    disabled={(!draft.trim() && !pendingAttachments.length) || sending || uploadingAttachments}
                  >
                    {sending ? <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' /> : <Send className='h-4 w-4' aria-hidden='true' />}
                  </Button>
                </div>
                {renderPendingAttachments(pendingAttachments, (id) => setPendingAttachments((current) => current.filter((item) => item.attachment_id !== id)))}
              </div>
              <p className='mx-auto mt-1.5 max-w-3xl px-2 text-[10px] text-text-tertiary'>{t('workspaceChat.composerHint')}</p>
            </form>
            {activeThreadParent && (
              <aside className='absolute inset-y-0 end-0 z-10 flex w-full max-w-[420px] flex-col border-s border-border-primary bg-background-primary shadow-xl' aria-label={t('workspaceChat.thread')}>
                <header className='flex min-h-[68px] items-center justify-between gap-3 border-b border-border-primary px-4 py-3'>
                  <div className='min-w-0'>
                    <h3 className='truncate text-sm font-semibold'>{t('workspaceChat.thread')}</h3>
                    <p className='mt-1 truncate text-xs text-text-secondary'>{t('workspaceChat.threadReplies', { count: threadMessages.length })}</p>
                  </div>
                  <Button variant='ghost' size='icon' aria-label={t('workspaceChat.closeThread')} onClick={() => setActiveThreadMessageId(null)}>
                    <X className='h-4 w-4' aria-hidden='true' />
                  </Button>
                </header>
                <div className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4' role='log' aria-live='polite'>
                  <article className='rounded-xl border border-border-primary bg-background-secondary p-3'>
                    <div className='mb-2 flex items-center gap-2 text-xs text-text-secondary'>
                      <WorkspaceMemberAvatar member={activeThreadParent.sender} size='sm' />
                      <span className='font-medium'>{activeThreadParent.sender.name}</span>
                      <time dateTime={activeThreadParent.created_at}>{formatClock(activeThreadParent.created_at, locale)}</time>
                    </div>
                    <p dir='auto' className='whitespace-pre-wrap break-words text-sm'>{activeThreadParent.is_deleted ? t('workspaceChat.deletedMessage') : activeThreadParent.content}</p>
                    {!activeThreadParent.is_deleted && renderAttachments(activeThreadParent.attachments)}
                  </article>
                  {threadMessages.map((message) => (
                    <article key={message.message_id} className={cn('rounded-xl px-3 py-2', message.is_mine ? 'self-end bg-fill-theme-thick text-text-on-fill' : 'self-start border border-border-primary bg-background-secondary')}>
                      <div className='mb-1 flex items-center gap-2 text-[11px] opacity-75'>
                        <span className='font-medium'>{message.sender.name}</span>
                        <time dateTime={message.created_at}>{formatClock(message.created_at, locale)}</time>
                      </div>
                      <p dir='auto' className='whitespace-pre-wrap break-words text-sm'>{message.is_deleted ? t('workspaceChat.deletedMessage') : message.content}</p>
                      {!message.is_deleted && renderAttachments(message.attachments)}
                    </article>
                  ))}
                </div>
                <form className='border-t border-border-primary p-3' onSubmit={(event) => { event.preventDefault(); void sendThreadReply(); }}>
                  <input
                    ref={threadAttachmentInputRef}
                    type='file'
                    multiple
                    accept={CHAT_ATTACHMENT_ACCEPT}
                    className='hidden'
                    aria-label={t('workspaceChat.attachFiles')}
                    onChange={(event) => {
                      void uploadAttachments(event.currentTarget.files, true);
                      event.currentTarget.value = '';
                    }}
                  />
                  <div className='flex items-end gap-2 rounded-xl border border-border-primary bg-background-secondary p-2 focus-within:border-border-theme-thick'>
                    <Button type='button' variant='ghost' size='icon-lg' aria-label={t('workspaceChat.attachFiles')} title={t('workspaceChat.attachFiles')} disabled={threadUploadingAttachments || threadPendingAttachments.length >= MAX_CHAT_ATTACHMENTS} onClick={() => threadAttachmentInputRef.current?.click()}>
                      {threadUploadingAttachments ? <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' /> : <Paperclip className='h-4 w-4' aria-hidden='true' />}
                    </Button>
                    <textarea
                      value={threadDraft}
                      rows={1}
                      maxLength={4000}
                      onChange={(event) => setThreadDraft(event.target.value)}
                      onKeyDown={handleThreadKeyDown}
                      placeholder={t('workspaceChat.replyPlaceholder')}
                      aria-label={t('workspaceChat.replyPlaceholder')}
                      className='max-h-28 min-h-10 flex-1 resize-y bg-transparent px-2 py-2 text-sm text-text-primary outline-none placeholder:text-text-tertiary focus-visible:ring-0'
                    />
                    <Button type='submit' size='icon-lg' aria-label={t('workspaceChat.send')} disabled={(!threadDraft.trim() && !threadPendingAttachments.length) || threadSending || threadUploadingAttachments}>
                      {threadSending ? <LoaderCircle className='h-4 w-4 motion-safe:animate-spin' aria-hidden='true' /> : <Send className='h-4 w-4' aria-hidden='true' />}
                    </Button>
                  </div>
                  {renderPendingAttachments(threadPendingAttachments, (id) => setThreadPendingAttachments((current) => current.filter((item) => item.attachment_id !== id)))}
                </form>
              </aside>
            )}
          </>
        ) : (
          <div className='flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center max-sm:hidden'>
            <div className='flex h-14 w-14 items-center justify-center rounded-full bg-fill-content'>
              <MessagesSquare className='h-6 w-6 text-icon-secondary' aria-hidden='true' />
            </div>
            <p className='text-sm text-text-secondary'>{t('workspaceChat.selectConversation')}</p>
            <Button variant='outline' onClick={() => void openMemberPicker()}>
              <Plus className='h-4 w-4' aria-hidden='true' />{t('workspaceChat.newConversation')}
            </Button>
          </div>
        )}
      </div>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent dir={direction}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('workspaceChat.confirmDeleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('workspaceChat.confirmDeleteBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('workspaceChat.cancel')}</AlertDialogCancel>
            <AlertDialogAction className='bg-fill-error-thick text-text-on-fill hover:bg-fill-error-thick-hover' onClick={(event) => {
              event.preventDefault();
              void deleteMessage();
            }}>
              <Trash2 className='h-4 w-4' aria-hidden='true' />{t('workspaceChat.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
