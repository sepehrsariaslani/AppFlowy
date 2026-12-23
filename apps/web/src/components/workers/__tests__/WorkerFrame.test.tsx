import { render, screen } from '@testing-library/react';

import { AgentError, agentApi } from '@/components/app/agents/api';
import { WorkerFrame } from '../WorkerFrame';

jest.mock('@/components/app/agents/api', () => ({
  AgentError:class extends Error { constructor(public code: string) { super(code); } },
  agentApi:jest.fn(),
}));
jest.mock('@/components/app/contexts/AppOperationsContext', () => ({
  AppOperationsContext:require('react').createContext(undefined),
}));
jest.mock('react-i18next', () => ({ useTranslation:() => ({
  t:(key: string) => key,i18n:{ language:'fa' },
}) }));
jest.mock('../worker-frame', () => ({ validWorkerCall:() => false,workerFrameDocument:() => '' }));

it('explains when the workspace owner disabled workers', async () => {
  jest.mocked(agentApi).mockRejectedValue(new AgentError('worker_workspace_disabled'));
  render(<WorkerFrame workspaceId='workspace' instanceId='instance' kind='customPage' targetId='page' placement='page' />);
  expect((await screen.findByRole('alert')).textContent).toBe('workerAdmin.policyDisabled');
});

it('keeps other failures distinct from a disabled workspace', async () => {
  jest.mocked(agentApi).mockRejectedValue(new Error('offline'));
  render(<WorkerFrame workspaceId='workspace' instanceId='instance' kind='customPage' targetId='page' placement='page' />);
  expect((await screen.findByRole('alert')).querySelector('span')?.textContent).toBe('workerPlatform.unavailable');
  expect(screen.getByRole('button',{name:'workerPlatform.retry'})).toBeTruthy();
});
