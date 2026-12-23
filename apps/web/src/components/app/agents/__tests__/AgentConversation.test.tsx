import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { mockResizeObserver } from '@/__mocks__/resizeObserver';

import { AgentStudio } from '../AgentStudio';

const mockApi = jest.fn();
let mockAgentId: string | null = 'agent-1';

jest.mock('@/components/app/app.hooks', () => ({ useAppOutline: () => [] }));
jest.mock('@/components/main/app.hooks', () => ({ useCurrentUserOptional: () => ({ id: 'user' }) }));
jest.mock('@/components/workers/WorkerStudioDialog', () => ({ WorkerStudioDialog: () => null }));
jest.mock('@/components/workers/WorkerPreviewPage', () => ({ WorkerPreviewContent: () => <div>ماتریس آزمایشی</div> }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({
  t: (key: string) => key, i18n: { language: 'fa', dir: () => 'rtl', getResource: () => undefined },
}) }));
jest.mock('../navigation', () => ({ useAgentNav: () => ({ workspace: 'workspace', area: 'chats', item: 'chat-1', go: jest.fn() }) }));
jest.mock('../api', () => ({
  AgentError: class AgentError extends Error {},
  agentApi: (...args: unknown[]) => mockApi(...args),
  loadSkillOptions: (workspace: string) => mockApi(workspace, 'objects/skill'),
  saveItem: jest.fn(), streamRun: jest.fn(), notifyAgentsChanged: jest.fn(),
}));

mockResizeObserver();

beforeEach(() => {
  mockApi.mockReset().mockImplementation((_workspace: string, path: string) => {
    if (path === 'objects/chat/chat-1') return Promise.resolve({ id: 'chat-1', data: { name: 'Chat', agentId: mockAgentId } });
    if (path === 'objects/agent/agent-1') return Promise.resolve({
      id: 'agent-1', data: { name: 'پژوهشگر', description: 'بررسی منابع', skills: ['skill-1'], tools: [],
        sources: [], connections: [], workspaceAccess: true, allTools: true, model: '' },
    });
    if (path === 'status') return Promise.resolve({ activeChatgptId: 'account', tools: [], connections: [] });
    if (path === 'models') return Promise.resolve([{ id: 'model', name: 'Model' }]);
    return Promise.resolve([]);
  });
});

it('shows the agent identity, task suggestions and agent composer', async () => {
  mockAgentId = 'agent-1';
  render(<AgentStudio />);
  await waitFor(() => expect(mockApi.mock.calls.map(call => call[1])).toContain('objects/agent/agent-1'));
  expect(await screen.findByText('agentChatExperience.agentMode', {}, { timeout: 10000 })).toBeTruthy();
  expect(screen.getAllByText('پژوهشگر').length).toBeGreaterThan(0);
  expect(screen.getByText(/agentChatExperience.allTools/)).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'agentChatExperience.suggestion.steps' }, { timeout: 10000 }));
  await waitFor(() => expect((screen.getByRole('textbox', { name: 'agentStudio.message' }) as HTMLTextAreaElement).value)
    .toBe('agentChatExperience.suggestion.steps'));
  expect(screen.getByPlaceholderText('agentChatExperience.agentPlaceholder')).toBeTruthy();
});

it('keeps the regular conversation and its composer separate', async () => {
  mockAgentId = null;
  render(<AgentStudio />);
  expect((await screen.findAllByText('agentChatExperience.normalMode')).length).toBeGreaterThan(0);
  expect(screen.getByPlaceholderText('agentStudio.chatPlaceholder')).toBeTruthy();
  expect(screen.queryByText('agentChatExperience.agentMode')).toBeNull();
});

it('shows a component preview inline without displaying tool arguments or source', async () => {
  const { ToolActivity } = await import('../AgentStudio');
  const workspace='12345678-1234-4234-8234-123456789abc';
  const id='12345678-1234-4234-8234-123456789aaa';
  const { container }=render(<ToolActivity workspace={workspace} completed
    event={{type:'tool',name:'mcp_prepare',args:{name:'preview_worker_component',arguments_json:'private arguments'}}}
    result={{type:'tool_result',result:JSON.stringify({id,preview_url:window.location.origin + '/app/' + workspace + '?workerPreview=' + id})}} />);
  expect(await screen.findByText('ماتریس آزمایشی')).toBeTruthy();
  expect(container.textContent).not.toContain('private arguments');
});
