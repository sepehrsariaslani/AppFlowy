import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { SteeringInput } from '../SteeringInput';

jest.mock('../i18n', () => ({ useAgentTranslation: () => ({ t: (key: string) => key }) }));

it('retains failed guidance and retries with the same message identity', async () => {
  const send = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  render(<SteeringInput onSteer={send} />);
  const input = screen.getByLabelText('agentStudio.steering');
  const button = screen.getByRole('button', { name: 'agentStudio.sendSteering' });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(input, { target: { value: 'مسیر را اصلاح کن' } });
  fireEvent.click(button);
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect((input as HTMLTextAreaElement).value).toBe('مسیر را اصلاح کن');
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('agentStudio.steeringQueued'));
  expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
  expect((input as HTMLTextAreaElement).value).toBe('');
});
