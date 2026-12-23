import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { AgentError, agentApi } from '@/components/app/agents/api';
import { WorkerPreviewPage } from '../WorkerPreviewPage';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({
  AgentError: class AgentError extends Error { code: string; constructor(code: string) { super(code); this.code = code; } },
  agentApi: jest.fn(),
}));
jest.mock('../WorkerFrame', () => ({ WorkerFrame: (props: { preview: boolean; readOnly: boolean; targetId: string }) =>
  <div>{String(props.preview)} {String(props.readOnly)} {props.targetId}</div> }));

const workspace = '12345678-1234-4234-8234-123456789abc';
const preview = '12345678-1234-4234-8234-123456789aaa';
const database = '12345678-1234-4234-8234-123456789bbb';
const renderPreview = (id = preview) => render(<MemoryRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}} initialEntries={['/app/' + workspace + '?workerPreview=' + id]}>
  <Routes><Route path='/app/:workspaceId' element={<WorkerPreviewPage />} /></Routes>
</MemoryRouter>);

beforeEach(() => jest.clearAllMocks());

it('opens an authenticated read-only preview and changes its size', async () => {
  jest.mocked(agentApi).mockResolvedValue({ name:'ماتریس', kind:'customView',
    context:{ placement:'view', target:{type:'database',id:database} } });
  renderPreview();
  expect(await screen.findByText('true true ' + database)).toBeTruthy();
  expect(agentApi).toHaveBeenCalledWith(workspace, 'workers/previews/' + preview, 'GET', undefined, expect.any(AbortSignal));
  fireEvent.click(screen.getByRole('button', {name:'workerPlatform.mobile'}));
  expect(screen.getByRole('button', {name:'workerPlatform.mobile'}).getAttribute('aria-pressed')).toBe('true');
});

it('rejects invalid links without sending a request', async () => {
  renderPreview('invalid');
  expect((await screen.findByRole('alert')).textContent).toBe('workerPlatform.unavailable');
  expect(agentApi).not.toHaveBeenCalled();
});

it('explains expired previews', async () => {
  jest.mocked(agentApi).mockRejectedValue(new AgentError('worker_missing'));
  renderPreview();
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('workerPlatform.previewExpired'));
});
