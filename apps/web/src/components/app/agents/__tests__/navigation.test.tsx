import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { AgentSidebar } from '../navigation';

const mockNavigate = jest.fn();
const mockApi = jest.fn();
const mockSave = jest.fn();
let mockParams = new URLSearchParams('agents=agents');
let mockLocation = { pathname: '/app/workspace', search: '' };

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
  useSearchParams: () => [mockParams],
}));
jest.mock('@/components/app/app.hooks', () => ({ useCurrentWorkspaceId: () => 'workspace' }));
jest.mock('@/components/main/app.hooks', () => ({ useCurrentUserOptional: () => ({ id: 'user' }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n:{dir:()=>'ltr'} }) }));
jest.mock('@mui/icons-material/HomeOutlined', () => () => <span />);
jest.mock('@mui/icons-material/ChatBubbleOutline', () => () => <span />);
jest.mock('@mui/icons-material/SmartToyOutlined', () => () => <span />);
jest.mock('@mui/icons-material/Add', () => () => <span />);
jest.mock('@mui/icons-material/Tune', () => () => <span />);
jest.mock('../api', () => ({
  agentApi: (...args: unknown[]) => mockApi(...args),
  notifyAgentsChanged:jest.fn(),
  saveItem: (...args: unknown[]) => mockSave(...args),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = new URLSearchParams('agents=agents');
  mockLocation = { pathname: '/app/workspace', search: '' };
  mockApi.mockResolvedValue([]);
  mockSave.mockResolvedValue({ id: 'chat-id' });
});
it('preserves the current page and database tab when opening agents', () => {
  mockLocation = { pathname: '/app/workspace/page', search: '?v=database-tab&library=1' };
  render(<AgentSidebar />);
  fireEvent.click(screen.getByText('agentStudio.newAgent'));
  expect(mockNavigate).toHaveBeenCalledWith('/app/workspace/page?v=database-tab&agents=agents&item=new');
});
it('opens a new agent editor and preserves the workspace', async () => {
  render(<AgentSidebar />);
  fireEvent.click(screen.getByText('agentStudio.newAgent'));
  expect(mockNavigate).toHaveBeenCalledWith('/app/workspace?agents=agents&item=new');
  await waitFor(() => expect(mockApi).toHaveBeenCalled());
});
it('opens the new chat composer without creating an empty chat', async () => {
  mockParams = new URLSearchParams('agents=chats');
  render(<AgentSidebar />);
  fireEvent.click(screen.getByText('agentStudio.newChat'));
  expect(mockNavigate).toHaveBeenCalledWith('/app/workspace?agents=chats&item=new');
  expect(mockSave).not.toHaveBeenCalled();
});
it('removes the usage tab and maps old usage links to settings', () => {
  mockParams = new URLSearchParams('agents=usage');
  mockApi.mockImplementation(() => new Promise(() => {}));
  render(<AgentSidebar />);

  expect(screen.queryByRole('button', { name:'agentStudio.usage' })).toBeNull();
  expect(screen.getByRole('button', { name:'agentStudio.settings' })).toBeTruthy();
});
it('shows chats and agents in separate groups and opens the agent editor from chats', async () => {
  mockParams = new URLSearchParams('agents=chats');
  mockApi.mockImplementation((_workspace: string, path: string) => Promise.resolve(
    path === 'objects/chat' ? [{ id:'chat-1',data:{name:'First chat'} }] :
      path === 'objects/agent' ? [{ id:'agent-1',data:{name:'Writer'} }] : []
  ));
  render(<AgentSidebar />);
  await waitFor(() => expect(screen.getByText('Writer')).toBeTruthy());
  expect(screen.getByText('First chat')).toBeTruthy();
  fireEvent.click(screen.getByText('Writer'));
  expect(mockNavigate).toHaveBeenCalledWith('/app/workspace?agents=agents&item=agent-1');
});
