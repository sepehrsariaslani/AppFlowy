import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';

import { mockResizeObserver } from '@/__mocks__/resizeObserver';
import { ModelSelector } from '@/components/chat/components/chat-input/model-selector';
import { ModelSelectorContext, ModelSelectorContextType } from '@/components/chat/contexts/model-selector-context';
import { AvailableModel } from '@/components/chat/types/ai-model';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'ltr' } }),
}));
jest.mock('sonner', () => ({ toast: { error: jest.fn() } }));

mockResizeObserver();

function shadow() {
  const selector = document.querySelector('chatgpt-model-selector');

  if (!selector?.shadowRoot) throw new Error('Model picker shadow root is missing');
  return selector.shadowRoot;
}

function option(value: string) {
  const found = Array.from(shadow().querySelectorAll<HTMLButtonElement>('.selection-option'))
    .find((button) => button.dataset.value === value);

  if (!found) throw new Error(`Missing model option: ${value}`);
  return found;
}

function openModelPicker() {
  fireEvent.click(shadow().querySelector('.pill') as HTMLButtonElement);
}

function pickerStatusIncludes(text: string) {
  return shadow().querySelector('.selection-status')?.textContent?.includes(text) ?? false;
}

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

  await screen.findByTestId('model-selector-button');
  openModelPicker();
  await waitFor(() => expect(pickerStatusIncludes('chat.modelPicker.loadError')).toBe(true));
  expect(shadow().querySelector('.model-v')?.textContent).toBe('Saved model');
  expect(setCurrentModel).not.toHaveBeenCalled();

  fireEvent.click(shadow().querySelector('.retry-models') as HTMLButtonElement);
  await waitFor(() => expect(shadow().querySelector('.selection-option')?.textContent).toContain('Service model'));
  fireEvent.click(option('Service model'));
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
  await screen.findByTestId('model-selector-button');
  openModelPicker();
  await waitFor(() => expect(option('Auto')).toBeTruthy());
  await act(async () => { resolveOld({ models: [{ name: 'Prior workspace model' }] }); });
  expect(Array.from(shadow().querySelectorAll('.selection-option')).some((button) => button.textContent?.includes('Prior workspace model'))).toBe(false);
  expect(option('Auto')).toBeTruthy();
});

it('distinguishes empty server results from no search match', async () => {
  const empty = { requestInstance: { getModelList: jest.fn().mockResolvedValue({ models: [] }) } };
  const ready = { requestInstance: { getModelList: jest.fn().mockResolvedValue({ models: [{ name: 'Known model' }] }) } };

  const { rerender } = render(picker(empty));

  await screen.findByTestId('model-selector-button');
  openModelPicker();
  await waitFor(() => expect(pickerStatusIncludes('chat.modelPicker.empty')).toBe(true));
  rerender(picker(ready));
  await waitFor(() => expect(option('Known model')).toBeTruthy());
  fireEvent.input(shadow().querySelector('input[type="search"]') as HTMLInputElement, { target: { value: 'other' } });
  expect(pickerStatusIncludes('chat.modelPicker.noMatch')).toBe(true);
  expect(pickerStatusIncludes('chat.modelPicker.empty')).toBe(false);
});

it('keeps recognizable server model names searchable even when optional display metadata is malformed', async () => {
  const requestInstance = { getModelList: jest.fn().mockResolvedValue({
    models: [null, { name: 18 }, { name: '   ' }, { name: 'Valid model', provider: 101, metadata: { desc: { title: 'bad' } } }],
  }) };

  render(picker({ requestInstance }));

  await screen.findByTestId('model-selector-button');
  openModelPicker();
  await waitFor(() => expect(option('Valid model')).toBeTruthy());
  expect(shadow().querySelectorAll('.selection-option')).toHaveLength(1);
  fireEvent.input(shadow().querySelector('input[type="search"]') as HTMLInputElement, { target: { value: 'absent' } });
  expect(pickerStatusIncludes('chat.modelPicker.noMatch')).toBe(true);
  fireEvent.input(shadow().querySelector('input[type="search"]') as HTMLInputElement, { target: { value: 'valid' } });
  expect(option('Valid model')).toBeTruthy();
});

it('treats a nonempty invalid catalog as a retryable load error instead of offering a guessed model', async () => {
  const getModelList = jest.fn().mockResolvedValueOnce({ models: [null, { name: 0 }, { name: '' }] })
    .mockResolvedValueOnce({ models: [{ name: 'Service model' }] });
  const setCurrentModel = jest.fn();

  render(picker({ requestInstance: { getModelList, setCurrentModel } }));

  await screen.findByTestId('model-selector-button');
  openModelPicker();
  await waitFor(() => expect(pickerStatusIncludes('chat.modelPicker.loadError')).toBe(true));
  expect(pickerStatusIncludes('chat.modelPicker.empty')).toBe(false);
  expect(shadow().querySelectorAll('.selection-option')).toHaveLength(0);
  fireEvent.click(shadow().querySelector('.retry-models') as HTMLButtonElement);
  await waitFor(() => expect(option('Service model')).toBeTruthy());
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
  await screen.findByTestId('model-selector-button');
  openModelPicker();
  await waitFor(() => expect(option('Session choice')).toBeTruthy());
  fireEvent.click(option('Session choice'));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('chat.modelPicker.saveError'));
  expect(setCurrentModel).toHaveBeenCalledWith('Session choice');
  expect(setSelectedModelName.mock.calls.filter(([, explicit]) => explicit)).toEqual([['Session choice', true]]);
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

  await screen.findByTestId('model-selector-button');
  openModelPicker();
  await waitFor(() => expect(option('First')).toBeTruthy());
  fireEvent.click(option('First'));

  if (change === 'new requester') {
    rerender(picker({ ...first, requestInstance: { getModelList, setCurrentModel } }));
  } else {
    openModelPicker();
    fireEvent.click(option('Second'));
  }

  await act(async () => fail(new Error('stale failure')));
  expect(toast.error).not.toHaveBeenCalled();
});
