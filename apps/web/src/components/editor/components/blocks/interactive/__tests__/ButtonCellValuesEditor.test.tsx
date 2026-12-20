import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import { agentApi } from '@/components/app/agents/api';

import { ButtonCellValuesEditor } from '../ButtonCellValuesEditor';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));

function Editor() {
  const [value, setValue] = useState('{}');
  return <><ButtonCellValuesEditor workspace='workspace' databaseId='database' value={value} onChange={setValue} />
    <output data-testid='value'>{value}</output></>;
}

it('edits named properties and stores select option IDs in the supported format', async () => {
  jest.mocked(agentApi).mockResolvedValue({
    fields: [
      { id: 'title', name: 'عنوان', field_type: 'RichText' },
      { id: 'done', name: 'انجام شد', field_type: 'Checkbox' },
      { id: 'status', name: 'وضعیت', field_type: 'SingleSelect', type_option: { options: [{ id: 'ready', name: 'آماده' }] } },
    ],
  });
  render(<Editor />);
  const add = await screen.findByLabelText('interactiveTabs.addField');

  fireEvent.change(add, { target: { value: 'title' } });
  fireEvent.change(screen.getByLabelText('عنوان'), { target: { value: 'سلام' } });
  fireEvent.change(add, { target: { value: 'done' } });
  fireEvent.click(screen.getByLabelText('انجام شد'));
  fireEvent.change(add, { target: { value: 'status' } });
  fireEvent.change(screen.getByLabelText('وضعیت'), { target: { value: 'ready' } });
  expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual({ title: 'سلام', done: true, status: { id: 'ready' } });
  fireEvent.click(screen.getByText('interactiveTabs.jsonView'));
  expect((screen.getByLabelText('interactiveTabs.jsonView') as HTMLTextAreaElement).value).toBe('{"title":"سلام","done":true,"status":{"id":"ready"}}');
  await waitFor(() => expect(agentApi).toHaveBeenCalledWith('workspace', 'block-actions', 'POST',
    { type: 'database_fields', args: { database_id: 'database' } }));
});
