import { Role, type WorkspaceMember } from '@/application/types';

import { getCurrentUser } from '../user-api';
import { getMembers } from '../workspace-api';
import { getWorkspaceChatMembers } from '../workspace-chat-api';

jest.mock('../user-api', () => ({ getCurrentUser: jest.fn() }));
jest.mock('../workspace-api', () => ({ getMembers: jest.fn() }));

const mockedGetCurrentUser = jest.mocked(getCurrentUser);
const mockedGetMembers = jest.mocked(getMembers);

describe('workspace-chat-api', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('uses the real workspace roster and excludes self, guests, pending invitations and rows without ids', async () => {
    mockedGetCurrentUser.mockResolvedValue({
      uid: '17',
      uuid: 'current-user',
      name: 'Current user',
      email: null,
      avatar: null,
      latestWorkspaceId: 'workspace-1',
    });
    mockedGetMembers.mockResolvedValue([
      { uid: '17', name: 'Current user', email: '', avatar_url: '', role: Role.Member },
      { uid: '21', name: 'Member', email: '', avatar_url: 'member.png', role: Role.Member },
      { uid: '22', name: 'Guest', email: '', avatar_url: '', role: Role.Guest },
      { uid: '23', name: 'Invited', email: '', avatar_url: '', role: Role.Member, is_pending_invitation: true },
      { name: 'Missing ID', email: '', avatar_url: '', role: Role.Member },
    ] as WorkspaceMember[]);

    await expect(getWorkspaceChatMembers('workspace-1')).resolves.toEqual([
      { user_id: '21', name: 'Member', avatar_url: 'member.png' },
    ]);
    expect(mockedGetMembers).toHaveBeenCalledWith('workspace-1');
    expect(mockedGetCurrentUser).toHaveBeenCalledWith('workspace-1');
  });
});
