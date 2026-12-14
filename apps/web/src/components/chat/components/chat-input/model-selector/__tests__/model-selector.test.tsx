import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { ModelSelector } from '@/components/chat/components/chat-input/model-selector';
import { ModelSelectorContext, ModelSelectorContextType } from '@/components/chat/contexts/model-selector-context';
import { AvailableModel } from '@/components/chat/types/ai-model';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));
jest.mock('framer-motion', () => ({
  motion: { div: ({ children }: { children: ReactNode }) => <div>{children}</div> },
}));
jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
jest.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));

function picker(value: ModelSelectorContextType) {
  return (
    <ModelSelectorContext.Provider value={value}>
      <ModelSelector />
    </ModelSelectorContext.Provider>
  );
}

it('retries a failed model list without inventing Auto or changing the preference', async () => {
  const getModelList = jest.fn()
    .mockRejectedValueOnce(new Error('server unavailable'))
    .mockResolvedValueOnce({ models: [{ name: 'Service model' }] });
  const setCurrentModel = jest.fn().mockResolvedValue(undefined);
  const setSelectedModelName = jest.fn();
  render(picker({ selectedModelName: 'Saved model', setSelectedModelName, requestInstance: { getModelList, setCurrentModel } }));

  expect(await screen.findByText('chat.modelPicker.loadError')).toBeTruthy();
  expect(screen.getByTestId('model-selector-button').textContent).toContain('Saved model');
  expect(screen.queryByTestId('model-option-Auto')).toBeNull();
  expect(setCurrentModel).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'chat.modelPicker.retry' }));
  fireEvent.click(await screen.findByTestId('model-option-Service model'));
  expect(getModelList).toHaveBeenCalledTimes(2);
  expect(setSelectedModelName).toHaveBeenCalledWith('Service model', true);
  expect(setCurrentModel).toHaveBeenCalledWith('Service model');
});

it('does not accept a late catalog from the previous requester', async () => {
  let resolveOld!: (value: { models: AvailableModel[] }) => void;
  const oldList = new Promise<{ models: AvailableModel[] }>((resolve) => { resolveOld = resolve; });
  const prev = { selectedModelName: 'Saved', requestInstance: { getModelList: jest.fn(() => oldList) } };
  const next = {
    selectedModelName: 'Saved',
    requestInstance: { getModelList: jest.fn().mockResolvedValue({ models: [{ name: 'Auto' }] }) },
  };
  const { rerender } = render(picker(prev));
  rerender(picker(next));
  expect(await screen.findByTestId('model-option-Auto')).toBeTruthy();
  await act(async () => { resolveOld({ models: [{ name: 'Prior workspace model' }] }); });
  expect(screen.queryByTestId('model-option-Prior workspace model')).toBeNull();
  expect(screen.getByTestId('model-option-Auto')).toBeTruthy();
});

it('distinguishes empty server results from no search match', async () => {
  const empty = { requestInstance: { getModelList: jest.fn().mockResolvedValue({ models: [] }) } };
  const ready = { requestInstance: { getModelList: jest.fn().mockResolvedValue({ models: [{ name: 'Known model' }] }) } };
  const { rerender } = render(picker(empty));
  expect(await screen.findByText('chat.modelPicker.empty')).toBeTruthy();
  rerender(picker(ready));
  expect(await screen.findByTestId('model-option-Known model')).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: 'chat.modelPicker.search' }), { target: { value: 'other' } });
  expect(screen.getByText('chat.modelPicker.noMatch')).toBeTruthy();
  expect(screen.queryByText('chat.modelPicker.empty')).toBeNull();
});

it('keeps recognizable server model names searchable even when optional display metadata is malformed', async () => {
  const requestInstance = { getModelList: jest.fn().mockResolvedValue({
    models: [null, { name: 18 }, { name: '   ' }, { name: 'Valid model', provider: 101, metadata: { desc: { title: 'bad' } } }],
  }) };
  render(picker({ requestInstance }));

  expect(await screen.findByTestId('model-option-Valid model')).toBeTruthy();
  expect(screen.queryAllByTestId(/^model-option-/)).toHaveLength(1);
  fireEvent.change(screen.getByRole('textbox', { name: 'chat.modelPicker.search' }), { target: { value: 'absent' } });
  expect(screen.getByText('chat.modelPicker.noMatch')).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox', { name: 'chat.modelPicker.search' }), { target: { value: 'valid' } });
  expect(screen.getByTestId('model-option-Valid model')).toBeTruthy();
});

it('treats a nonempty invalid catalog as a retryable load error instead of offering a guessed model', async () => {
  const getModelList = jest.fn().mockResolvedValueOnce({ models: [null, { name: 0 }, { name: '' }] })
    .mockResolvedValueOnce({ models: [{ name: 'Service model' }] });
  const setCurrentModel = jest.fn();
  render(picker({ requestInstance: { getModelList, setCurrentModel } }));

  expect(await screen.findByText('chat.modelPicker.loadError')).toBeTruthy();
  expect(screen.queryByText('chat.modelPicker.empty')).toBeNull();
  expect(screen.queryAllByTestId(/^model-option-/)).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'chat.modelPicker.retry' }));
  expect(await screen.findByTestId('model-option-Service model')).toBeTruthy();
  expect(setCurrentModel).not.toHaveBeenCalled();
});

it('reports a rejected preference save without changing the selected session model', async () => {
  jest.mocked(toast.error).mockClear();
  const setCurrentModel = jest.fn().mockRejectedValue(new Error('storage unavailable'));
  const setSelectedModelName = jest.fn();
  render(picker({
    selectedModelName: 'Saved',
    setSelectedModelName,
    requestInstance: {
      getModelList: jest.fn().mockResolvedValue({ models: [{ name: 'Session choice' }] }),
      setCurrentModel,
    },
  }));
  fireEvent.click(await screen.findByTestId('model-option-Session choice'));
  await act(async () => {});
  expect(setCurrentModel).toHaveBeenCalledWith('Session choice');
  expect(setSelectedModelName.mock.calls.filter(([, explicit]) => explicit)).toEqual([['Session choice', true]]);
  expect(toast.error).toHaveBeenCalledWith('chat.modelPicker.saveError');
});

it.each(['new choice', 'new requester'])('ignores a rejected save after a %s', async (change) => {
  jest.mocked(toast.error).mockClear();
  let fail!: (reason: Error) => void;
  const setCurrentModel = jest.fn()
    .mockImplementationOnce(() => new Promise<void>((_, reject) => { fail = reject; }))
    .mockResolvedValue(undefined);
  const getModelList = jest.fn().mockResolvedValue({ models: [{ name: 'First' }, { name: 'Second' }] });
  const first = { selectedModelName: 'Saved', requestInstance: { getModelList, setCurrentModel } };
  const { rerender } = render(picker(first));
  fireEvent.click(await screen.findByTestId('model-option-First'));

  if (change === 'new requester') {
    rerender(picker({ ...first, requestInstance: { getModelList, setCurrentModel } }));
  } else {
    fireEvent.click(screen.getByTestId('model-option-Second'));
  }

  await act(async () => fail(new Error('stale failure')));
  expect(toast.error).not.toHaveBeenCalled();
});
