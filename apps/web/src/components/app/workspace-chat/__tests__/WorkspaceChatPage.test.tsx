import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { WorkspaceChatService } from '@/application/services/domains';

import WorkspaceChatPage from '../WorkspaceChatPage';

const mockMember = {
  user_id: 'peer-uuid',
  name: 'سارا',
  avatar_url: null,
};

const mockConversation = {
  conversation_id: 'conversation-1',
  peer: mockMember,
  last_message: null,
  last_message_at: null,
  unread_count: 0,
  peer_read_through_id: '0',
};

jest.mock('@/application/services/domains', () => ({
  WorkspaceChatService: {
    getWorkspaceChatMembers: jest.fn(),
    getWorkspaceConversations: jest.fn(),
    createWorkspaceConversation: jest.fn(),
    getWorkspaceMessages: jest.fn(),
    sendWorkspaceMessage: jest.fn(),
    editWorkspaceMessage: jest.fn(),
    deleteWorkspaceMessage: jest.fn(),
    markWorkspaceConversationRead: jest.fn(),
    setWorkspaceConversationTyping: jest.fn(),
  },
}));
const mockServices = WorkspaceChatService as unknown as Record<string, jest.Mock>;

jest.mock('@/components/app/app.hooks', () => ({ useCurrentWorkspaceId: () => 'workspace-1' }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => ({
      'workspaceChat.title': 'پیام‌های فضای کاری',
      'workspaceChat.subtitle': 'گفتگوی مستقیم با اعضای همین فضای کاری',
      'workspaceChat.newConversation': 'گفتگوی تازه',
      'workspaceChat.searchConversations': 'جست‌وجوی گفتگوها',
      'workspaceChat.searchMembers': 'جست‌وجوی اعضا',
      'workspaceChat.members': 'اعضا',
      'workspaceChat.loading': 'در حال بارگیری گفتگوها…',
      'workspaceChat.noMembers': 'عضو دیگری برای گفتگو پیدا نشد.',
      'workspaceChat.memberLabel': 'عضو فضای کاری',
      'workspaceChat.cancel': 'انصراف',
      'workspaceChat.loadFailed': 'بارگیری پیام‌ها انجام نشد.',
      'workspaceChat.retry': 'تلاش دوباره',
      'workspaceChat.noConversations': 'هنوز گفتگویی ندارید.',
      'workspaceChat.startConversation': 'گفتگوی تازه‌ای با یکی از اعضای فضای کاری شروع کنید.',
      'workspaceChat.loadingMessages': 'در حال بارگیری پیام‌ها…',
      'workspaceChat.composePlaceholder': 'پیام خود را بنویسید…',
      'workspaceChat.composerHint': 'برای ارسال Enter و برای رفتن به خط بعد Shift+Enter را بزنید.',
      'workspaceChat.send': 'ارسال پیام',
      'workspaceChat.sendFailed': 'ارسال پیام انجام نشد.',
      'workspaceChat.conversationFailed': 'گفتگو ساخته نشد.',
      'workspaceChat.typing': 'در حال نوشتن…',
      'workspaceChat.conversations': 'گفتگوها',
      'workspaceChat.edited': 'ویرایش‌شده',
      'workspaceChat.deletedMessage': 'این پیام حذف شده است.',
      'workspaceChat.sent': 'ارسال شد',
      'workspaceChat.peerRead': 'پیام خوانده شده است',
      'workspaceChat.edit': 'ویرایش پیام',
      'workspaceChat.delete': 'حذف پیام',
    } as Record<string, string>)[key] ?? key,
    i18n: { dir: () => 'rtl', resolvedLanguage: 'fa' },
  }),
}));

describe('WorkspaceChatPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockServices.getWorkspaceConversations.mockResolvedValue([]);
    mockServices.getWorkspaceChatMembers.mockResolvedValue([mockMember]);
    mockServices.createWorkspaceConversation.mockResolvedValue({ conversation_id: mockConversation.conversation_id });
    mockServices.getWorkspaceMessages.mockResolvedValue({ messages: [], has_more: false, peer_typing: false });
    mockServices.sendWorkspaceMessage.mockImplementation(async (_workspaceId: string, _conversationId: string, content: string) => ({
      message_id: '2',
      sender: { user_id: 'self-uuid', name: 'من', avatar_url: null },
      content,
      created_at: '2026-12-16T08:30:00.000Z',
      edited_at: null,
      is_mine: true,
      read_by_peer: false,
      is_deleted: false,
    }));
    mockServices.markWorkspaceConversationRead.mockResolvedValue(undefined);
    mockServices.setWorkspaceConversationTyping.mockResolvedValue(undefined);
  });

  it('starts a workspace conversation and sends a message through the chat service', async () => {
    mockServices.getWorkspaceConversations
      .mockResolvedValueOnce([])
      .mockResolvedValue(mockConversation ? [mockConversation] : []);

    render(<WorkspaceChatPage />);

    await screen.findByText('هنوز گفتگویی ندارید.');
    fireEvent.click(screen.getAllByRole('button', { name: 'گفتگوی تازه' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /سارا/ }));

    await waitFor(() => expect(mockServices.createWorkspaceConversation).toHaveBeenCalledWith('workspace-1', 'peer-uuid'));
    const composer = await screen.findByRole('textbox', { name: 'پیام خود را بنویسید…' });

    fireEvent.change(composer, { target: { value: 'سلام، وقت بخیر' } });
    fireEvent.keyDown(composer, { key: 'Enter', shiftKey: false });

    await waitFor(() => expect(mockServices.sendWorkspaceMessage).toHaveBeenCalledWith(
      'workspace-1',
      'conversation-1',
      'سلام، وقت بخیر'
    ));
    expect(await screen.findByText('سلام، وقت بخیر')).toBeTruthy();
  });
});
