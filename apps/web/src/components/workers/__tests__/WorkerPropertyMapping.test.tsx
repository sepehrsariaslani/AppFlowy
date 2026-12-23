import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { agentApi } from '@/components/app/agents/api';

import { WorkerPropertyMapping } from '../WorkerPropertyMapping';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));

const api = jest.mocked(agentApi);
const properties = {
  title:{name:'نام',type:'text'},
  weaknesses:{name:'نقاط ضعف',type:'text'},
};

jest.setTimeout(30000);
configure({asyncUtilTimeout:15000});
beforeEach(() => api.mockReset());

it('maps compatible Cloud fields and confirms creation of missing fields',async () => {
  api.mockImplementation(async (_workspace,path) => {
    if (path === 'workers/catalog/database/db') return [{id:'title',name:'نام',field_type:'RichText'}] as never;
    if (path === 'component-fields/db') return {id:'weak',name:'نقاط ضعف',field_type:'RichText'} as never;
    throw new Error(path);
  });
  const change = jest.fn();
  const {rerender} = render(<WorkerPropertyMapping workspaceId='workspace' databaseId='db' pageId='page'
    properties={properties} value={{}} onChange={change} />);
  await waitFor(() => expect(change).toHaveBeenCalledWith({title:'title'}));
  rerender(<WorkerPropertyMapping workspaceId='workspace' databaseId='db' pageId='page'
    properties={properties} value={{title:'title'}} onChange={change} />);
  fireEvent.click(await screen.findByRole('button',{name:'componentBuilder.createField'}));
  expect(api.mock.calls.some(call => call[1] === 'component-fields/db')).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'button.confirm'}));
  await waitFor(() => expect(change).toHaveBeenLastCalledWith({title:'title',weaknesses:'weak'}));
  expect(api).toHaveBeenCalledWith('workspace','component-fields/db','POST',
    {pageId:'page',name:'نقاط ضعف',type:'text',confirm:true});
});

it('does not create fields without a page scope and reports a failed catalog',async () => {
  api.mockRejectedValue(new Error('unavailable'));
  render(<WorkerPropertyMapping workspaceId='workspace' databaseId='db' properties={properties} value={{}} onChange={jest.fn()} />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'componentBuilder.createField'})).toBeNull();
});

it('creates multiple missing fields after one confirmation',async()=>{
  const confirm=jest.spyOn(window,'confirm').mockReturnValue(true);
  api.mockImplementation(async (_workspace,path,_method,data) => {
    if (path==='workers/catalog/database/db') return [] as never;
    if (path==='component-fields/db') {
      const {name}=data as {name:string};
      return {id:name,name,field_type:'RichText'} as never;
    }
    throw new Error(path);
  });
  const change=jest.fn();
  render(<WorkerPropertyMapping workspaceId='workspace' databaseId='db' pageId='page'
    properties={properties} value={{}} onChange={change} />);
  fireEvent.click(await screen.findByRole('button',{name:'workerRecovery.createFields'}));
  await waitFor(()=>expect(change).toHaveBeenLastCalledWith({title:'نام',weaknesses:'نقاط ضعف'}));
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(api.mock.calls.filter(call=>call[1]==='component-fields/db')).toHaveLength(2);
  confirm.mockRestore();
});
