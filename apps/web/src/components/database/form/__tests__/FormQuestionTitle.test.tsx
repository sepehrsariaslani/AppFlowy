import { render, screen } from '@testing-library/react';
import { FieldType } from '@/application/database-yjs/database.type';
import { FormQuestionTitle } from '../FormQuestionTitle';
import { TooltipProvider } from '@/components/ui/tooltip';

let mockLanguage = 'en';

jest.mock('react-i18next', () => {
  const instance = jest.requireActual('i18next').createInstance();

  instance.init({
    lng: 'en',
    initImmediate: false,
    resources: {
      en: { translation: jest.requireActual('@/@types/translations/en.json') },
      fa: { translation: jest.requireActual('@/@types/translations/fa.json') },
    },
  });
  return { useTranslation: () => ({ t: instance.getFixedT(mockLanguage) }) };
});

beforeEach(() => {
  mockLanguage = 'en';
});

it('appends the localized type without modifying the authored name', () => {
  render(<FormQuestionTitle name='Feedback' fieldType={FieldType.RichText} required />);
  expect(screen.getByRole('heading').textContent).toBe('Feedback (Text)*');
  expect(screen.getByLabelText('required').className).toContain('text-text-error');
});

it('keeps selection guidance in an accessible tooltip beside the title', () => {
  render(
    <TooltipProvider>
      <FormQuestionTitle name='Topics' fieldType={FieldType.MultiSelect} required={false} />
    </TooltipProvider>
  );
  expect(screen.getByRole('heading').textContent).toBe('Topics (Multiselect)');
  expect(screen.getByLabelText('Respondents can select as many as they like').tabIndex).toBe(0);
  expect(screen.queryByText('Respondents can select as many as they like')).toBeNull();
});

it('localizes a required Persian single-choice question without changing its title', () => {
  mockLanguage = 'fa';
  render(
    <TooltipProvider>
      <FormQuestionTitle name='نوع پروژه' fieldType={FieldType.SingleSelect} required reserveMenu />
    </TooltipProvider>
  );

  expect(screen.getByRole('heading').textContent).toContain('نوع پروژه');
  expect(screen.getByLabelText('پاسخ الزامی است')).toBeTruthy();
  expect(screen.getByLabelText('پاسخ‌دهنده فقط یک گزینه می‌تواند انتخاب کند').tabIndex).toBe(0);
});
