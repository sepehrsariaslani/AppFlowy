import { act, fireEvent, render, screen } from '@testing-library/react';

import { RelatedViews } from '@/components/chat/components/chat-input/related-views';
import { ViewLayout, type View } from '@/components/chat/types';

import type { ReactNode } from 'react';

const updateChatSettings = jest.fn().mockResolvedValue(undefined);
const refreshRagScope = jest.fn();
const registerChatSettingsFlush = jest.fn((_flush: () => Promise<void>) => jest.fn());
const mockMessagesContext = {
  chatSettings: {
    name: 'Chat',
    rag_ids: ['row-id'],
    metadata: {},
    full_workspace: false,
    web_search_enabled: false,
  },
  updateChatSettings,
  registerChatSettingsFlush,
  questionSending: false,
  ragScopeState: {
    status: 'ready',
    parentView: {
      view_id: 'parent-id',
      name: 'Parent',
      icon: null,
      layout: ViewLayout.Document,
      extra: { is_space: false },
      children: [] as View[],
      is_private: false,
    },
    scopedSettings: null,
  },
  refreshRagScope,
};

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({
    i18n: { resolvedLanguage: 'fa' },
    t: (key: string, options?: { value?: string }) => options?.value !== undefined ? `${key}: ${options.value}` : key,
  }),
}));

jest.mock('lodash-es/debounce', () => ({
  __esModule: true,
  default: (callback: (...args: unknown[]) => unknown) => {
    let pendingArgs: unknown[] | undefined;
    const debounced = (...args: unknown[]) => {
      pendingArgs = args;
    };

    debounced.cancel = () => {
      pendingArgs = undefined;
    };

    debounced.flush = () => {
      if (!pendingArgs) return;

      const args = pendingArgs;

      pendingArgs = undefined;
      return callback(...args);
    };

    return debounced;
  },
}));

jest.mock('framer-motion', () => ({
  motion: {
    div: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  },
}));

jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children, onOpenChange }: { children: ReactNode; onOpenChange: (open: boolean) => void }) => (
    <div>
      <button data-testid='open-popover' onClick={() => onOpenChange(true)} />
      <button data-testid='close-popover' onClick={() => onOpenChange(false)} />
      {children}
    </div>
  ),
  PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

jest.mock('@/components/chat/components/ui/search-input', () => ({
  SearchInput: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
    <input aria-label='Search sources' value={value} onChange={(event) => onChange(event.target.value)} />,
}));

jest.mock('@/components/chat/components/chat-input/related-views/spaces', () => ({
  Spaces: ({ spaces, onToggle }: { spaces: Array<{ name: string }>; onToggle: (view: unknown) => void }) => (
    <button onClick={() => onToggle(spaces[0])}>Toggle source</button>
  ),
}));

jest.mock('@/components/chat/provider/messages-handler-provider', () => ({
  useMessagesHandlerContext: () => mockMessagesContext,
}));

describe('RelatedViews persistence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockMessagesContext.questionSending = false;
    mockMessagesContext.chatSettings.rag_ids = ['row-id'];
    mockMessagesContext.ragScopeState.parentView.children = [];
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('flushes a pending selection on unmount and retains opaque RAG sources', () => {
    const { unmount } = render(<RelatedViews />);

    expect(screen.getByTestId('chat-input-related-views').textContent).toContain('۰');
    fireEvent.click(screen.getByText('Toggle source'));
    expect(screen.getByTestId('chat-input-related-views').textContent).toContain('۱');
    expect(updateChatSettings).not.toHaveBeenCalled();

    unmount();

    expect(updateChatSettings).toHaveBeenCalledWith({
      rag_ids: ['parent-id', 'row-id'],
      full_workspace: false,
    });
  });

  it('discloses selectable sources separately without echoing stored IDs or writing settings', async () => {
    render(<RelatedViews />);
    await act(async () => { fireEvent.click(screen.getByTestId('open-popover')); });
    expect(screen.getByTestId('chat-input-related-views').getAttribute('aria-label')).toBe('chat.sources.selectedVisible: ۰');
    expect(screen.getByText('chat.sources.storedNotVisible: ۱')).toBeTruthy();
    expect(document.body.textContent).not.toContain('row-id');

    fireEvent.change(screen.getByRole('textbox', { name: 'Search sources' }), { target: { value: 'Parent' } });
    fireEvent.click(screen.getByTestId('close-popover'));
    expect((screen.getByRole('textbox', { name: 'Search sources' }) as HTMLInputElement).value).toBe('');
    expect(updateChatSettings).not.toHaveBeenCalled();
  });

  it('reviews selected names without displaying opaque IDs or changing saved sources', async () => {
    const parent = mockMessagesContext.ragScopeState.parentView;
    parent.children = [
      { ...parent, view_id: 'chosen', name: 'پکیج ۱۲', children: [] },
      { ...parent, view_id: 'not-chosen', name: 'یادداشت دیگر', children: [] },
    ];
    mockMessagesContext.chatSettings.rag_ids = ['chosen', 'row-id'];

    const { unmount } = render(<RelatedViews />);
    await act(async () => { fireEvent.click(screen.getByTestId('open-popover')); });
    const review = screen.getByRole('button', { name: 'chat.sources.reviewSelected' });
    fireEvent.click(review);

    expect(review.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('list', { name: 'chat.sources.selectedNames' }).textContent).toBe('پکیج ۱۲');
    expect(screen.queryByText('یادداشت دیگر')).toBeNull();
    expect(document.body.textContent).not.toContain('row-id');
    expect(screen.queryByText('Toggle source')).toBeNull();
    const search = screen.getByRole('textbox', { name: 'Search sources' });
    fireEvent.change(search, { target: { value: 'پكيج ١٢' } });
    expect(screen.getByText('پکیج ۱۲')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'یادداشت' } });
    expect(screen.getByRole('status').textContent).toBe('chat.sources.noSelectedMatches');

    fireEvent.click(screen.getByTestId('close-popover'));
    expect(review.getAttribute('aria-pressed')).toBe('false');
    unmount();
    expect(updateChatSettings).not.toHaveBeenCalled();
  });

  it('registers a flush that persists the latest selection before submit', async () => {
    render(<RelatedViews />);
    fireEvent.click(screen.getByText('Toggle source'));

    const flush = registerChatSettingsFlush.mock.calls[0][0];

    await act(async () => {
      await flush();
    });

    expect(updateChatSettings).toHaveBeenCalledWith({
      rag_ids: ['parent-id', 'row-id'],
      full_workspace: false,
    });
  });

  it('does not schedule a source update after question submission begins', () => {
    mockMessagesContext.questionSending = true;
    const { unmount } = render(<RelatedViews />);

    fireEvent.click(screen.getByText('Toggle source'));
    unmount();

    expect(updateChatSettings).not.toHaveBeenCalled();
  });

  it('does not refresh from an obsolete open after the popover closes', async () => {
    let resolveWrite: () => void = () => undefined;
    const write = new Promise<void>((resolve) => {
      resolveWrite = resolve;
    });

    updateChatSettings.mockImplementationOnce(() => write);
    render(<RelatedViews />);
    fireEvent.click(screen.getByText('Toggle source'));
    fireEvent.click(screen.getByTestId('open-popover'));
    fireEvent.click(screen.getByTestId('close-popover'));

    await act(async () => {
      resolveWrite();
      await write;
    });

    expect(refreshRagScope).not.toHaveBeenCalled();
  });
});
