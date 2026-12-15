import { fireEvent, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { toast } from 'sonner';

import { FieldType } from '@/application/database-yjs/database.type';
import type { FormLayoutSnapshot } from '@/application/database-yjs/form-questions';
import * as formApi from '@/application/services/js-services/http/form-api';
import { YjsDatabaseKey, type YDatabaseFields } from '@/application/types';

import { FormPreviewButton } from '../FormPreviewButton';

it('labels the Persian preview action as a test and never submits it to the service', async () => {
  const instance = createInstance();
  await instance.init({
    lng: 'fa',
    resources: { fa: { translation: jest.requireActual('@/@types/translations/fa.json') } },
  });
  const snapshot: FormLayoutSnapshot = {
    decided: true,
    fieldOrderIds: ['feedback'],
    explicitlyExcludedFieldIds: [],
    respondentTitle: 'فرم تست',
    description: '',
    questions: [{
      fieldId: 'feedback', included: true, required: false, descriptionVisible: false,
      description: '', longAnswer: false, order: 0,
    }],
  };
  const fieldsMap = new Map([
    ['feedback', new Map<string, unknown>([
      [YjsDatabaseKey.name, 'نظر شما'],
      [YjsDatabaseKey.type, FieldType.RichText],
    ])],
  ]) as unknown as YDatabaseFields;
  const submit = jest.spyOn(formApi, 'submitPublicForm');
  const notify = jest.spyOn(toast, 'success').mockImplementation(() => 0);

  try {
    render(
      <I18nextProvider i18n={instance}>
        <FormPreviewButton snapshot={snapshot} fieldsMap={fieldsMap} fieldsVersion={0} />
      </I18nextProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'پیش‌نمایش' }));
    fireEvent.click(await screen.findByRole('button', { name: 'بررسی پاسخ آزمایشی' }));
    expect(notify).toHaveBeenCalledWith('پاسخ آزمایشی معتبر است و ذخیره نشد.');
    expect(submit).not.toHaveBeenCalled();
    expect(screen.queryByTestId('public-form-confirmation')).toBeNull();
  } finally {
    submit.mockRestore();
    notify.mockRestore();
  }
});
