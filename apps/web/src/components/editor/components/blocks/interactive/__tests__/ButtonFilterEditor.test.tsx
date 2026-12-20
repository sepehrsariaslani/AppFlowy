import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { agentApi } from '@/components/app/agents/api';
import { ButtonFilterEditor } from '../ButtonFilterEditor';
import { ButtonTextField } from '../ButtonTextField';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/agents/api', () => ({ agentApi: jest.fn() }));

it('builds a bounded filter from the selected database fields', async () => {
  jest.mocked(agentApi).mockResolvedValue({ fields: [
    { id: 'price', name: 'قیمت', field_type: 'Number' },
    { id: 'done', name: 'انجام شد', field_type: 'Checkbox' },
    { id: 'formula', name: 'فرمول', field_type: 'Formula' },
  ] });
  function Editor() {
    const [value, setValue] = useState('{"operator":"and","conditions":[]}');
    return <><ButtonFilterEditor workspace='ws' databaseId='db' value={value} onChange={setValue} />
      <output data-testid='value'>{value}</output></>;
  }
  render(<Editor />);
  const add = await screen.findByText('interactiveButtonExtras.addCondition');
  await screen.findByRole('button', { name: 'interactiveButtonExtras.addCondition' });
  await screen.findByText('interactiveButtonExtras.and');
  // Wait for the field request to finish and the add control to be enabled.
  await waitFor(() => expect((add as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(add);
  fireEvent.change(screen.getByLabelText('interactiveButtonExtras.filterField'), { target: { value: 'price' } });
  fireEvent.change(screen.getByLabelText('interactiveButtonExtras.filterOperator'), { target: { value: 'gte' } });
  fireEvent.change(screen.getByLabelText('interactiveButtonExtras.filterValue'), { target: { value: '12.5' } });
  expect(JSON.parse(screen.getByTestId('value').textContent!)).toEqual({
    operator: 'and', conditions: [{ field_id: 'price', operator: 'gte', value: '12.5' }],
  });
  expect(screen.queryByText('فرمول')).toBeNull();
});

it('inserts a value at the cursor without replacing surrounding text', () => {
  function Editor() {
    const [value, setValue] = useState('سلام دنیا');
    return <ButtonTextField label='پیام' value={value} maxLength={100}
      mentions={[{ token: 'row_id', label: 'ردیف' }]} onChange={setValue} />;
  }
  render(<Editor />);
  const input = screen.getByLabelText('پیام') as HTMLInputElement;
  input.setSelectionRange(5, 5);
  fireEvent.change(screen.getByLabelText('interactiveButtonExtras.insertMention'), { target: { value: 'row_id' } });
  expect(input.value).toBe('سلام {{row_id}}دنیا');
});
