import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { BuilderQuestions } from './BuilderQuestions';

jest.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string)=>key})}));

test('uses selected labels and accepts a free answer in a question sequence',async()=>{
  const answer=jest.fn().mockResolvedValue(true);
  render(<BuilderQuestions disabled={false} onAnswer={answer} questions={[
    {question:'نمایش؟',options:['جدول','کارت']},{question:'رنگ؟',options:['آبی','سبز']},
  ]} />);
  fireEvent.click(screen.getByLabelText('جدول'));
  fireEvent.click(screen.getByRole('button',{name:'workerRecovery.next'}));
  fireEvent.change(screen.getByLabelText('workerRecovery.writeAnswer'),{target:{value:'بنفش'}});
  fireEvent.click(screen.getByRole('button',{name:'workerRecovery.submit'}));
  await waitFor(()=>expect(answer).toHaveBeenCalledWith('نمایش؟ جدول\nرنگ؟ بنفش'));
});
