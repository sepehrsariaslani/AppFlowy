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
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@mui/icons-material/HomeOutlined', () => () => <span />);
jest.mock('@mui/icons-material/ChatBubbleOutline', () => () => <span />);
jest.mock('@mui/icons-material/SmartToyOutlined', () => () => <span />);
jest.mock('@mui/icons-material/Add', () => () => <span />);
jest.mock('@mui/icons-material/Tune', () => () => <span />);
jest.mock('../api', () => ({
  agentApi: (...args: unknown[]) => mockApi(...args),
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
it('creates a chat before navigating to it', async () => {
  mockParams = new URLSearchParams('agents=chats');
  render(<AgentSidebar />);
  fireEvent.click(screen.getByText('agentStudio.newChat'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/app/workspace?agents=chats&item=chat-id'));
  expect(mockSave).toHaveBeenCalledWith('workspace','chat',{name:'agentStudio.newChat'});
});
