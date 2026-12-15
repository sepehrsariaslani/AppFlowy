import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MailWorkspace } from '../MailWorkspace';

const mockApi=jest.fn();
jest.mock('@/components/app/app.hooks',()=>({useCurrentWorkspaceId:()=> 'workspace'}));
jest.mock('@/components/main/app.hooks',()=>({useCurrentUserOptional:()=>({id:'user'})}));
jest.mock('react-i18next',()=>({useTranslation:()=>({t:(k:string)=>k})}));
jest.mock('../../agents/api',()=>({agentApi:(...args:unknown[])=>mockApi(...args)}));
jest.mock('../../agents/i18n',()=>({useAgentTranslation:()=>({t:(k:string)=>k,i18n:{language:'fa'}})}));

const account=(id:string)=>({id,data:{name:id+'@example.com',provider:'google-mail'}});
const message=(id:string,date:number)=>({id,threadId:'t'+id,date,labels:[],from:'a@example.com',to:'b@example.com',subject:'Subject '+id,snippet:'Preview'});
beforeEach(()=>{
  mockApi.mockReset();
  mockApi.mockImplementation((_ws:string,path:string,_method?:string)=>{
    if(path==='mail/accounts') return Promise.resolve({available:true,accounts:[account('one'),account('two')]});
    if(path.endsWith('/list')) return Promise.resolve({messages:[message(path.includes('one') ? 'm1' : 'm2',path.includes('one') ? 1 : 2)],nextPage:''});
    if(path.endsWith('/thread')) return Promise.resolve({messages:[{...message('m2',2),body:'Hello',html:'',replyTo:'',attachments:[]}]});
    if(path.endsWith('/labels')) return Promise.resolve({labels:[]});
    return Promise.resolve({id:'sent'});
  });
});
it('combines accounts and replies using the selected message account only after sending',async()=>{
  render(<MailWorkspace/>);
  await screen.findByText('Subject m2',{}, {timeout:15000});
  expect(screen.getByText('Subject m1')).toBeTruthy();
  fireEvent.click(screen.getByText('Subject m2'));
  await screen.findByText('Hello',{}, {timeout:15000});
  fireEvent.click(screen.getByText('mail.reply'));
  fireEvent.change(screen.getByRole('textbox',{name:'mail.body'}),{target:{value:'پاسخ'}});
  expect(mockApi.mock.calls.some((c:unknown[])=>String(c[1]).endsWith('/reply'))).toBe(false);
  fireEvent.click(screen.getByText('mail.send'));
  await waitFor(()=>expect(mockApi).toHaveBeenCalledWith('workspace','mail/two/reply','POST',expect.objectContaining({id:'m2',to:'a@example.com',body:'پاسخ'})),{timeout:15000});
},60000);
