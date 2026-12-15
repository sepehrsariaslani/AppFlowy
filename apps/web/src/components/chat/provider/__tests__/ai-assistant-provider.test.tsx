import { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { TextDecoder, TextEncoder } from 'node:util';

import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';
import { toast } from 'sonner';

import { WriterOriginalReview } from '@/components/chat/components/ai-writer/writer-original-review';
import { useModelSelectorContext } from '@/components/chat/contexts/model-selector-context';
import { WriterRequest } from '@/components/chat/request/writer-request';
import { ApplyingState, useWriterContext } from '@/components/chat/writer/context';

import { AIAssistantProvider } from '../ai-assistant-provider';

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('@/components/chat/lib/requets', () => ({
  createInitialInstance: () => ({ defaults: { baseURL: 'https://cloud.example' }, interceptors: { request: { use: jest.fn() } } }),
  getAccessToken: () => 'test-token',
  requestInterceptor: jest.fn(),
}));
jest.mock('../prompt-modal-provider', () => ({
  usePromptModal: () => ({ currentPromptId: null, updateCurrentPromptId: jest.fn(), prompts: [] }),
}));
jest.mock('../view-loader-provider', () => ({
  ViewLoaderProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('@/components/chat/components/ai-writer/confirm-discard', () => ({ ConfirmDiscard: () => null }));
jest.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children: ReactNode }) => children,
}));

it('opens the writer with the existing default when preference storage cannot be read', async () => {
  const priorGet = Storage.prototype.getItem;
  const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key) {
    if (key === 'writer_selected_model') {
      throw new DOMException('Storage access restricted', 'SecurityError');
    }

    return priorGet.call(this, key);
  });
  const fetchAIAssistant = jest.fn();
  const request = { fetchAIAssistant } as unknown as WriterRequest;

  try {
    const { result } = renderHook(() => useModelSelectorContext(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <AIAssistantProvider viewId='document' request={request}>{children}</AIAssistantProvider>
      ),
    });

    expect(result.current?.selectedModelName).toBe('Auto');
    expect(await result.current?.requestInstance.getCurrentModel?.()).toBe('Auto');
    expect(fetchAIAssistant).not.toHaveBeenCalled();
  } finally {
    getItem.mockRestore();
  }
});

describe('AI Writer stream lifecycle', () => {
  const originalFetch = global.fetch;
  const originalDecoder = global.TextDecoder;
  const encoder = new TextEncoder();

  beforeAll(() => { global.TextDecoder = TextDecoder as typeof global.TextDecoder; });
  afterAll(() => { global.TextDecoder = originalDecoder; });
  afterEach(() => { global.fetch = originalFetch; });

  function fixture() {
    let send!: (text: string) => void;
    let fail!: (error: Error) => void;
    const cancelled = jest.fn();
    const body = new NodeReadableStream<Uint8Array>({
      start(controller) {
        send = (text) => controller.enqueue(encoder.encode(JSON.stringify({ '1': text })));
        fail = (error) => controller.error(error);
      },
      cancel: cancelled,
    });

    global.fetch = jest.fn().mockResolvedValue({
      ok: true, headers: { get: () => 'application/x-ndjson' }, body,
    });
    const request = new WriterRequest('workspace', 'document');
    const hook = renderHook(() => useWriterContext(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <AIAssistantProvider viewId='document' request={request}>{children}</AIAssistantProvider>
      ),
    });

    return { ...hook, body, cancelled, send, fail };
  }

  it.each(['', 'Partial answer'])('stops normally with content "%s" without showing a connection error', async (content) => {
    const { result, body, cancelled, send } = fixture();
    let pending!: Promise<() => void>;

    await act(async () => { pending = result.current.improveWriting('Draft'); });
    if (content) {
      await act(async () => { send(content); });
      await waitFor(() => expect(result.current.applyingState).toBe(ApplyingState.applying));
    }

    await act(async () => {
      result.current.stop();
      await pending;
    });
    expect(result.current).toMatchObject({
      placeholderContent: content, error: null, applyingState: ApplyingState.idle,
      isFetching: false, isApplying: false,
    });
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });

  it('still reports a connection failure after partial content', async () => {
    const { result, body, send, fail } = fixture();
    const error = new Error('Connection lost');
    let pending!: Promise<() => void>;

    await act(async () => { pending = result.current.improveWriting('Draft'); });
    await act(async () => { send('Partial answer'); });
    await waitFor(() => expect(result.current.applyingState).toBe(ApplyingState.applying));
    await act(async () => {
      fail(error);
      await pending;
    });
    expect(result.current).toMatchObject({
      placeholderContent: 'Partial answer', error, applyingState: ApplyingState.failed,
      isFetching: false, isApplying: false,
    });
    expect(body.locked).toBe(false);
  });
});

describe('AI Writer original selection review', () => {
  function makeRequest() {
    let change!: (text: string, comment: string, done: boolean) => void;
    let finish!: () => void;
    const streamPromise = new Promise<void>((resolve) => { finish = resolve; });
    const fetchAIAssistant = jest.fn(async (_params, onChange) => {
      change = onChange;
      return { cancel: jest.fn(), streamPromise };
    });
    const request = { fetchAIAssistant, fetchViews: jest.fn() } as unknown as WriterRequest;

    return { request, fetchAIAssistant, complete: () => { change('پیشنهاد تازه', '', true); finish(); } };
  }

  it('shows the original only after completion, without requesting or applying anything on review', async () => {
    const fixture = makeRequest();
    const next = makeRequest();
    const onReplace = jest.fn();
    const onInsertBelow = jest.fn();
    let writer!: ReturnType<typeof useWriterContext>;

    function Probe() {
      writer = useWriterContext();
      return <WriterOriginalReview original={writer.originalSelection} />;
    }

    const { rerender } = render(
      <AIAssistantProvider isGlobalDocument={false} viewId='original' request={fixture.request}
        onReplace={onReplace} onInsertBelow={onInsertBelow}
      ><Probe /></AIAssistantProvider>
    );
    const source = 'نسخهٔ اول: <i>این متن ساده است</i>';
    let pending!: Promise<() => void>;

    await act(async () => { pending = writer.improveWriting(source); });
    expect(screen.queryByText('chat.writer.reviewOriginal')).toBeNull();

    await act(async () => { fixture.complete(); await pending; });
    const label = screen.getByText('chat.writer.reviewOriginal');
    const disclosure = label.closest('details')!;
    expect(disclosure.open).toBe(false);
    fireEvent.click(label);
    const original = screen.getByText(source);

    expect(original.getAttribute('dir')).toBe('auto');
    expect(original.querySelector('i')).toBeNull();
    expect(fixture.fetchAIAssistant).toHaveBeenCalledTimes(1);
    expect(onReplace).not.toHaveBeenCalled();
    expect(onInsertBelow).not.toHaveBeenCalled();

    rerender(<AIAssistantProvider isGlobalDocument={false} viewId='different' request={next.request}><Probe /></AIAssistantProvider>);
    expect(screen.queryByText(source)).toBeNull();
    expect(next.fetchAIAssistant).not.toHaveBeenCalled();
    rerender(<AIAssistantProvider isGlobalDocument={false} viewId='original' request={fixture.request}><Probe /></AIAssistantProvider>);
    expect(screen.queryByText(source)).toBeNull();
  });

  it('keeps the generated draft without writing after the selection changes', async () => {
    const fixture = makeRequest();
    const onReplace = jest.fn();
    const onInsertBelow = jest.fn();
    const warn = jest.spyOn(toast, 'error').mockImplementation(() => 0);
    let valid = true;
    const { result } = renderHook(() => useWriterContext(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <AIAssistantProvider isGlobalDocument={false} viewId='doc' request={fixture.request}
          captureSelectionGuard={() => () => valid}
          onReplace={onReplace} onInsertBelow={onInsertBelow}
        >{children}</AIAssistantProvider>
      ),
    });
    let pending!: Promise<() => void>;
    await act(async () => { pending = result.current.improveWriting('متن اولیه'); });
    await act(async () => { fixture.complete(); await pending; });
    act(() => { result.current.setEditorData([]); });
    valid = false;
    act(() => { result.current.accept(); result.current.keep(); });

    expect(onReplace).not.toHaveBeenCalled();
    expect(onInsertBelow).not.toHaveBeenCalled();
    expect(result.current.placeholderContent).toBe('پیشنهاد تازه');
    expect(warn).toHaveBeenCalledWith('chat.writer.selectionChanged');

    valid = true;
    act(() => { result.current.accept(); });
    expect(onReplace).toHaveBeenCalledTimes(1);
    expect(fixture.fetchAIAssistant).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it.each([true, false])('bounds the preview and excludes whole-document mode (%s)', async (isGlobalDocument) => {
    const fixture = makeRequest();
    const original = 'الف'.repeat(1333) + '😀' + 'بیشتر'.repeat(400);
    const { result } = renderHook(() => useWriterContext(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <AIAssistantProvider isGlobalDocument={isGlobalDocument} viewId='doc' request={fixture.request}>
          {children}
        </AIAssistantProvider>
      ),
    });
    let pending!: Promise<() => void>;

    await act(async () => { pending = result.current.fixSpelling(original); });
    await act(async () => { fixture.complete(); await pending; });
    if (isGlobalDocument) {
      expect(result.current.originalSelection).toBeUndefined();
    } else {
      expect(result.current.originalSelection).toEqual({ text: 'الف'.repeat(1333), truncated: true });
      act(() => { result.current.exit(); });
      expect(result.current.originalSelection).toBeUndefined();
    }
  });
});
