import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ChatHistorySearch, ChatPins } from '../ChatLibrary';
import { ChatFolderList } from '../ChatFolders';

const mockApi=jest.fn();
jest.mock('../api', () => ({
  agentApi: (...args:unknown[]) => mockApi(...args),
  notifyAgentsChanged:jest.fn(),
  AgentError:class AgentError extends Error {},
}));
jest.mock('react-i18next', () => ({useTranslation:()=>({t:(key:string)=>key,i18n:{dir:()=>'rtl'}})}));
jest.mock('../MessageMarkdown', () => ({MessageMarkdown:({text}:{text:string})=><p>{text}</p>}));

beforeEach(()=>{ mockApi.mockReset(); });

it('searches message text and opens the returned conversation',async()=>{
  mockApi.mockResolvedValue({chats:[{id:'chat',name:'پژوهش',excerpt:'پاسخ مهم'}],nextOffset:null});
  const select=jest.fn();
  render(<ChatHistorySearch workspace='workspace' onSelect={select}><p>Recent</p></ChatHistorySearch>);
  expect(screen.getByText('Recent')).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'مهم'}});
  await screen.findByText('پاسخ مهم');
  expect(mockApi).toHaveBeenCalledWith('workspace','chat-library/search','POST',{query:'مهم'},expect.any(AbortSignal));
  fireEvent.click(screen.getByText('پژوهش'));
  expect(select).toHaveBeenCalledWith('chat');
});

it('shows pinned answers and removes them through the provided action',async()=>{
  mockApi.mockResolvedValue([{id:'run',prompt:'پرسش',response:'پاسخ'}]);
  const unpin=jest.fn();
  render(<ChatPins workspace='workspace' chatId='chat' revision={0} onUnpin={unpin}/>);
  await screen.findByText('پاسخ');
  fireEvent.click(screen.getByText('agentHistory.unpin'));
  expect(unpin).toHaveBeenCalledWith('run');
});

it('shows filed chats even when they are outside the recent list',async()=>{
  mockApi.mockResolvedValue([{id:'folder',name:'پژوهش',version:1,chats:[{id:'old',name:'گفت‌وگوی قدیمی'}]}]);
  const select=jest.fn();
  render(<ChatFolderList workspace='workspace' chats={[{id:'recent',version:1,updated_at:'2026-01-01',data:{name:'جدید'}}]} onSelect={select}/>);
  await screen.findByText('گفت‌وگوی قدیمی');
  fireEvent.click(screen.getByText('گفت‌وگوی قدیمی'));
  expect(select).toHaveBeenCalledWith('old');
  await waitFor(()=>expect(screen.getByText('جدید')).toBeTruthy());
});
