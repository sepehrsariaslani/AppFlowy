import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { SkillLibrary } from '../SkillLibrary';

const mockApi=jest.fn();
const mockToView=jest.fn();

jest.mock('../api',()=>({
  agentApi:(...args:unknown[])=>mockApi(...args),
  AgentError:class AgentError extends Error { code:string; constructor(code:string) { super(code); this.code=code; } },
}));
jest.mock('@/components/app/app.hooks',()=>({useToView:()=>mockToView}));
jest.mock('../i18n',()=>({useAgentTranslation:()=>({t:(key:string)=>key,i18n:{dir:()=> 'rtl',language:'fa'}})}));
jest.mock('../SkillImportDialog',()=>({SkillImportDialog:()=>null}));

beforeEach(()=>{mockApi.mockReset(); mockToView.mockReset();});

it('opens the actual native database using the app navigation',async()=>{
  mockApi.mockResolvedValue({viewId:'native-view'});
  const changed=jest.fn();

  render(<SkillLibrary workspace='workspace' onChanged={changed} />);
  fireEvent.click(screen.getByText('skillLibrary.nativeOpen'));
  await waitFor(()=>expect(mockToView).toHaveBeenCalledWith('native-view'));
  expect(mockApi).toHaveBeenCalledWith('workspace','skill-library/native','POST',{locale:'fa'});
  expect(changed).toHaveBeenCalled();
});

it('keeps the user on the page and reports failures',async()=>{
  mockApi.mockRejectedValue(new Error('offline'));
  render(<SkillLibrary workspace='workspace' onChanged={jest.fn()} />);
  fireEvent.click(screen.getByText('skillLibrary.nativeOpen'));
  await screen.findByRole('alert');
  expect(mockToView).not.toHaveBeenCalled();
});
