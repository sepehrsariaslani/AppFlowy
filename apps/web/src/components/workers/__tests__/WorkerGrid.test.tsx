import { act, fireEvent, render, screen } from '@testing-library/react';

import { WorkerGrid } from '../WorkerGrid';

const mockLoadViewMeta = jest.fn();
const mockOpen = jest.fn();
let mockWritable=false;
const mockDatabase = { get: jest.fn(() => 'database-id') };
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/application/database-yjs', () => ({
  useDatabase: () => mockDatabase,
  useDatabaseContext: () => ({workspaceId:'workspace',databasePageId:'database-page',readOnly:!mockWritable,canWrite:mockWritable,loadViewMeta:mockLoadViewMeta}),
}));
jest.mock('../CustomBlockBuilderContext', () => ({useCustomBlockBuilder:() => ({open:mockOpen})}));
jest.mock('@/components/database/grid', () => ({ Grid: () => <div>native grid</div> }));
jest.mock('../WorkerFrame', () => ({ WorkerFrame: ({instanceId,readOnly}: {instanceId:string;readOnly:boolean}) =>
  <div data-testid='custom-view' data-instance={instanceId} data-readonly={String(readOnly)} /> }));

beforeEach(() => { mockWritable=false; mockOpen.mockReset(); mockLoadViewMeta.mockReset(); mockDatabase.get.mockReturnValue('database-id'); });

it('shows an error on metadata failure and retries the custom view', async () => {
  mockLoadViewMeta.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
    view_id:'view-id',extra:{hambaft_worker_view_v1:{instanceId:'instance-id'}},
  });
  render(<WorkerGrid viewId='view-id' />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('native grid')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.retry'}));
  const view = await screen.findByTestId('custom-view');

  expect(view.getAttribute('data-instance')).toBe('instance-id');
  expect(view.getAttribute('data-readonly')).toBe('true');
});

it('renders an ordinary grid when metadata confirms a normal view', async () => {
  mockLoadViewMeta.mockResolvedValueOnce({view_id:'view-id',extra:{}});
  render(<WorkerGrid viewId='view-id' />);
  expect(await screen.findByText('native grid')).toBeTruthy();
});

it('edits the real database inside the custom view without replacing its frame', async () => {
  mockWritable=true;
  mockLoadViewMeta.mockResolvedValue({view_id:'view-id',extra:{hambaft_worker_view_v1:{instanceId:'instance-id'}}});
  const { rerender }=render(<WorkerGrid viewId='view-id' />);
  const frame=await screen.findByTestId('custom-view');
  const edit=screen.getByRole('button',{name:'workerPlatform.editViewData'});
  fireEvent.click(edit);
  expect(edit.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('native grid')).toBeTruthy();
  expect(screen.getByTestId('custom-view')).toBe(frame);
  fireEvent.click(screen.getByRole('button',{name:'workerPlatform.closeViewData'}));
  expect(screen.queryByText('native grid')).toBeNull();
  fireEvent.click(edit);
  mockWritable=false;
  rerender(<WorkerGrid viewId='view-id' />);
  expect(screen.queryByText('native grid')).toBeNull();
  expect(screen.queryByRole('button',{name:'workerPlatform.editViewData'})).toBeNull();
  expect(screen.getByTestId('custom-view').getAttribute('data-readonly')).toBe('true');
});

it('does not expose editing for a locked view', async () => {
  mockWritable=true;
  mockLoadViewMeta.mockResolvedValue({view_id:'view-id',is_locked:true,extra:{hambaft_worker_view_v1:{instanceId:'instance-id'}}});
  render(<WorkerGrid viewId='view-id' />);
  expect((await screen.findByTestId('custom-view')).getAttribute('data-readonly')).toBe('true');
  expect(screen.queryByRole('button',{name:'workerPlatform.editViewData'})).toBeNull();
  mockWritable=false;
});

it('does not silently display a grid for another view’s metadata', async () => {
  mockLoadViewMeta.mockResolvedValueOnce({view_id:'other-view',extra:{}});
  render(<WorkerGrid viewId='view-id' />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('native grid')).toBeNull();
});

it('keeps loading rather than showing a native grid when the database is not ready', async () => {
  mockDatabase.get.mockReturnValue(undefined as never);
  mockLoadViewMeta.mockResolvedValueOnce({view_id:'view-id',extra:{hambaft_worker_view_v1:{instanceId:'instance-id'}}});
  render(<WorkerGrid viewId='view-id' />);
  await act(async () => {});
  expect(await screen.findByRole('status')).toBeTruthy();
  expect(screen.queryByText('native grid')).toBeNull();
});

it('opens an existing editable view in the shared builder with its database and instance',async () => {
  mockLoadViewMeta.mockResolvedValueOnce({view_id:'view-id',extra:{hambaft_worker_view_v1:{instanceId:'instance-id'}}});
  mockWritable=true;
  render(<WorkerGrid viewId='view-id' />);
  fireEvent.click(await screen.findByRole('button',{name:'customPageChat.edit'}));
  expect(mockOpen).toHaveBeenCalledWith(expect.objectContaining({
    pageId:'database-page',blockId:'view:view-id',kind:'customView',targetId:'database-id',
    placement:'view',instanceId:'instance-id',
  }));
  mockWritable=false;
});

it('refreshes the existing frame after publishing the same instance',async()=>{
  mockLoadViewMeta.mockResolvedValue({view_id:'view-id',extra:{hambaft_worker_view_v1:{instanceId:'instance-id'}}});
  mockWritable=true;
  render(<WorkerGrid viewId='view-id' />);
  const original=await screen.findByTestId('custom-view');
  fireEvent.click(await screen.findByRole('button',{name:'customPageChat.edit'}));
  const options=mockOpen.mock.calls[0][0] as {onCreated:(id:string)=>Promise<void>};
  await act(async()=>{await options.onCreated('instance-id');});
  expect(screen.getByTestId('custom-view')).not.toBe(original);
  expect(mockLoadViewMeta).toHaveBeenLastCalledWith('view-id',undefined,{authoritative:true});
  mockWritable=false;
});
