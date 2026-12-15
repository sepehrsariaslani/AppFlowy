import { act, fireEvent, render, screen } from '@testing-library/react';

import { SearchAIOverview } from '@/components/app/search/SearchAIOverview';

const mockNavigateToView = jest.fn();
const mockUseAppLocale = jest.fn(() => 'en-US');

const mockAnswerMd = jest.fn(({ mdContent }: { mdContent: string }) => (
  <div data-testid='ai-overview-markdown'>{mdContent}</div>
));

jest.mock('@appflowyinc/editor', () => ({
  EditorProvider: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock('@/components/chat/components/chat-messages/answer-md', () => ({
  AnswerMd: (props: { mdContent: string }) => mockAnswerMd(props),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { defaultValue?: string; total?: string }) =>
      (options?.defaultValue || key).replace('{{total}}', options?.total || ''),
  }),
}));

jest.mock('@/components/app/app.hooks', () => ({
  useToView: () => mockNavigateToView,
}));

jest.mock('@/components/_shared/view-icon/PageIcon', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/i18n/useAppLocale', () => ({
  useAppLocale: () => mockUseAppLocale(),
}));

describe('SearchAIOverview', () => {
  beforeEach(() => {
    mockAnswerMd.mockClear();
    mockNavigateToView.mockClear();
    mockUseAppLocale.mockReturnValue('en-US');
  });

  it('exposes a separate stop action while the overview is pending', () => {
    const onStop = jest.fn();
    const onAskAI = jest.fn();
    const onClose = jest.fn();
    render(<SearchAIOverview askingAI={false} canAskFollowUp={false} loading query='invoice' sources={[]}
      onStopSummary={onStop} onAskAI={onAskAI} onClose={onClose} />);
    expect(screen.getByRole('status').textContent).toBe('Preparing AI overview…');
    fireEvent.click(screen.getByRole('button', { name: 'Stop waiting for overview' }));
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onAskAI).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('isolates a mixed-direction query without changing the existing action', () => {
    const onAskAI = jest.fn();
    const query = 'گزارش Q4 / ۲۰۲۶';
    render(<SearchAIOverview askingAI={false} canAskFollowUp={false} loading={false}
      query={query} sources={[]} onAskAI={onAskAI} onClose={jest.fn()} />);
    const button = screen.getByRole('button', { name: /گزارش Q4/ });
    const isolated = button.querySelector('bdi[dir=auto]');
    expect(isolated?.textContent).toBe(`"${query}"`);
    expect(button.classList.contains('text-start')).toBe(true);
    fireEvent.click(button);
    expect(onAskAI).toHaveBeenCalledTimes(1);
  });

  it('renders the complete overview with the shared Markdown editor', () => {
    render(
      <SearchAIOverview
        askingAI={false}
        canAskFollowUp={false}
        loading={false}
        query='revenue'
        summary={{ content: '# Revenue\n\n**Increased.**' }}
        sources={[]}
        onAskAI={jest.fn()}
        onClose={jest.fn()}
      />
    );

    expect(mockAnswerMd).toHaveBeenCalledWith({
      mdContent: '# Revenue\n\n**Increased.**',
    });
    expect(screen.getByTestId('ai-overview-markdown')).toBeTruthy();
  });

  it('gives simultaneous answer controls distinct keys on initial render and answer change', () => {
    const errors = jest.spyOn(console, 'error');
    const props = { askingAI: false, canAskFollowUp: false, loading: false, query: 'report',
      sources: [{ id: 'one', name: 'Report', targetViewId: 'v1', ragId: 'r1' }],
      onAskAI: jest.fn(), onClose: jest.fn() };

    try {
      const { rerender } = render(<SearchAIOverview {...props} summary={{ content: 'First answer' }} />);

      expect(screen.getByTestId('ai-overview-markdown').textContent).toBe('First answer');
      expect(screen.getByRole('button', { name: 'Open sources (1)' })).toBeTruthy();
      rerender(<SearchAIOverview {...props} summary={{ content: 'Second answer' }} />);
      expect(screen.getByTestId('ai-overview-markdown').textContent).toBe('Second answer');
      expect(screen.getByRole('button', { name: 'Copy overview text' })).toBeTruthy();
      expect(errors.mock.calls.some(([message]) => String(message).includes('Encountered two children with the same key'))).toBe(false);
    } finally {
      errors.mockRestore();
    }
  });

  it('copies just the rendered overview text on click and reports clipboard denial', async () => {
    const before = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = jest.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const onAskAI = jest.fn();
      render(<SearchAIOverview askingAI={false} canAskFollowUp={false} loading={false}
        query='not copied' summary={{ content: '# Result\n\n' + 'Long overview '.repeat(60) }}
        sources={[]} onAskAI={onAskAI} onClose={jest.fn()} />);
      const expand = screen.getByRole('button', { name: 'See more' });
      const rendered = document.getElementById(expand.getAttribute('aria-controls') ?? '');
      if (!rendered) throw new Error('Missing answer region');
      Object.defineProperty(rendered, 'innerText', { value: 'Result\n\nRendered overview' });
      const copy = screen.getByRole('button', { name: 'Copy overview text' });
      expect(writeText).not.toHaveBeenCalled();
      fireEvent.click(copy);
      expect(await screen.findByText('Overview copied.')).toBeTruthy();
      expect(writeText).toHaveBeenCalledWith('Result\n\nRendered overview');
      fireEvent.click(copy);
      expect(await screen.findByText('Could not copy the overview.')).toBeTruthy();
      expect(expand.getAttribute('aria-expanded')).toBe('false');
      expect(onAskAI).not.toHaveBeenCalled();
    } finally {
      if (before) Object.defineProperty(navigator, 'clipboard', before);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('does not show a late clipboard result on a revised answer to the same query', async () => {
    const before = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    const writeText = jest.fn(() => pending);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const props = { askingAI: false, canAskFollowUp: false, loading: false, query: 'same question',
        sources: [], onAskAI: jest.fn(), onClose: jest.fn() };
      const { rerender } = render(<SearchAIOverview {...props} summary={{ content: 'First answer' }} />);
      const first = screen.getByTestId('ai-overview-markdown').parentElement;
      if (!first) throw new Error('Missing answer region');
      Object.defineProperty(first, 'innerText', { value: 'First answer' });
      const copy = screen.getByRole('button', { name: 'Copy overview text' });
      fireEvent.click(copy);
      expect((copy as HTMLButtonElement).disabled).toBe(true);
      rerender(<SearchAIOverview {...props} summary={{ content: 'Revised answer' }} />);
      await act(async () => { finish(); });
      expect(writeText).toHaveBeenCalledWith('First answer');
      expect(screen.queryByText('Overview copied.')).toBeNull();
      expect((screen.getByRole('button', { name: 'Copy overview text' }) as HTMLButtonElement).disabled).toBe(false);
      expect(props.onAskAI).not.toHaveBeenCalled();
    } finally {
      if (before) Object.defineProperty(navigator, 'clipboard', before);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('passes the raw row RAG ID together with its database owner', () => {
    const onAskAI = jest.fn();

    render(
      <SearchAIOverview
        askingAI={false}
        canAskFollowUp={true}
        loading={false}
        query='revenue'
        summary={{ content: 'Revenue increased.' }}
        sources={[
          {
            id: 'row-id',
            name: 'Revenue database',
            targetViewId: 'database-view-id',
            ragId: 'row-id',
            ownerViewId: 'database-view-id',
            ownerDatabaseId: 'database-id',
          },
        ]}
        onAskAI={onAskAI}
        onClose={jest.fn()}
      />
    );

    fireEvent.click(screen.getByText('Ask follow-up'));

    expect(onAskAI).toHaveBeenCalledWith([
      {
        ragId: 'row-id',
        ownerViewId: 'database-view-id',
        ownerDatabaseId: 'database-id',
      },
    ]);
  });

  it('does not offer a follow-up when cited sources cannot be routed safely', () => {
    render(
      <SearchAIOverview
        askingAI={false}
        canAskFollowUp={false}
        loading={false}
        query='revenue'
        summary={{ content: 'Revenue increased.' }}
        sources={[]}
        onAskAI={jest.fn()}
        onClose={jest.fn()}
      />
    );

    expect(screen.queryByText('Ask follow-up')).toBeNull();
  });

  it('opens an existing row citation while the answer is collapsed, without rerunning AI', () => {
    const onAskAI = jest.fn();
    const onClose = jest.fn();
    mockUseAppLocale.mockReturnValue('fa-IR');

    render(
      <SearchAIOverview
        askingAI={false}
        canAskFollowUp={false}
        loading={false}
        query='درآمد'
        summary={{ content: 'گزارش درآمد '.repeat(100) }}
        reportedSourceCount={2}
        sources={[
          {
            id: 'row-id',
            name: 'گزارش فروش',
            targetViewId: 'database-view-id',
            targetRowId: 'row-id',
            ragId: 'row-id',
          },
        ]}
        onAskAI={onAskAI}
        onClose={onClose}
      />
    );

    expect(screen.getByRole('status').textContent).toContain('(۱)');
    const show = screen.getByRole('button', { name: 'See more' });
    const answer = document.getElementById(show.getAttribute('aria-controls') ?? '');
    expect(show.getAttribute('aria-expanded')).toBe('false');
    expect(answer?.classList.contains('overflow-hidden')).toBe(true);
    show.focus();
    fireEvent.click(show);
    expect(screen.getByRole('button', { name: 'Collapse overview' })).toBe(show);
    expect(show.getAttribute('aria-expanded')).toBe('true');
    expect(answer?.classList.contains('overflow-hidden')).toBe(false);
    fireEvent.click(show);
    expect(document.activeElement).toBe(show);
    expect(show.getAttribute('aria-expanded')).toBe('false');
    expect(answer?.classList.contains('overflow-hidden')).toBe(true);
    expect(screen.queryByText('Ask follow-up')).toBeNull();
    const trigger = screen.getByRole('button', { name: 'Open sources (۱)' });

    jest.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30, toJSON: () => ({}),
    });
    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('list').id).toBe(trigger.getAttribute('aria-controls'));
    const source = screen.getByRole('button', { name: 'گزارش فروش' });
    expect(source.querySelector('bdi[dir=auto]')?.textContent).toBe('گزارش فروش');
    fireEvent.click(source);

    expect(mockNavigateToView).toHaveBeenCalledWith('database-view-id', 'row-id');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAskAI).not.toHaveBeenCalled();
  });

  it('closes the old sources and resets the source filter when the same query gets a new answer', () => {
    const onAskAI = jest.fn();
    const onClose = jest.fn();
    const props = { askingAI: false, canAskFollowUp: false, loading: false, query: 'invoice', onAskAI, onClose };
    const makeSources = (names: string[]) => names.map((name, index) => ({
      id: name, name, targetViewId: `view-${index}`, ragId: name,
    }));
    const first = makeSources(['Old invoice', 'Old note', 'Old plan', 'Old list']);
    const second = makeSources(['New invoice', 'New note', 'New plan', 'New list']);
    const { rerender } = render(<SearchAIOverview {...props} sources={first} summary={{ content: 'Old answer.' }} />);
    const trigger = () => screen.getByRole('button', { name: 'Open sources (4)' });

    fireEvent.click(trigger());
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search cited source names' }), { target: { value: 'Old invoice' } });
    expect(screen.getByRole('button', { name: 'Old invoice' })).toBeTruthy();

    rerender(<SearchAIOverview {...props} sources={second} summary={{ content: 'New answer.' }} />);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger());
    expect((screen.getByRole('searchbox', { name: 'Search cited source names' }) as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('button', { name: 'New invoice' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Old invoice' })).toBeNull();
    expect(onAskAI).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(mockNavigateToView).not.toHaveBeenCalled();
  });

  it('filters only already openable sources by their displayed names without asking AI', () => {
    const onAskAI = jest.fn();
    const onClose = jest.fn();
    const sources = ['پکیج ۱۲', 'شرح پروژه', 'بودجه', 'یادداشت جلسه'].map((name, index) => ({
      id: `source-${index}`, name, targetViewId: `view-${index}`, targetRowId: `row-${index}`, ragId: `source-${index}`,
    }));

    render(<SearchAIOverview askingAI={false} canAskFollowUp={false} loading={false} query='project'
      summary={{ content: 'Existing answer.' }} sources={sources} onAskAI={onAskAI} onClose={onClose}
    />);
    const trigger = screen.getByRole('button', { name: 'Open sources (4)' });

    jest.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30, toJSON: () => ({}),
    });
    fireEvent.click(trigger);
    const input = screen.getByRole('searchbox', { name: 'Search cited source names' });

    fireEvent.change(input, { target: { value: 'view-0' } });
    expect(screen.getByRole('status').textContent).toBe('No openable source matches this name.');
    fireEvent.click(screen.getByRole('button', { name: 'Clear source search' }));
    expect((input as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(screen.getByRole('button', { name: 'بودجه' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear source search' })).toBeNull();
    expect(mockNavigateToView).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'پكيج ١٢' } });
    expect(screen.getByRole('button', { name: 'پکیج ۱۲' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'بودجه' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'پکیج ۱۲' }));

    expect(mockNavigateToView).toHaveBeenCalledWith('view-0', 'row-0');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onAskAI).not.toHaveBeenCalled();
  });

  it('distinguishes no reported citations from citations without routes', () => {
    const common = {
      askingAI: false,
      canAskFollowUp: false,
      loading: false,
      query: 'revenue',
      summary: { content: 'Revenue increased.' },
      sources: [],
      onAskAI: jest.fn(),
      onClose: jest.fn(),
    };
    const { rerender } = render(<SearchAIOverview {...common} reportedSourceCount={0} />);

    expect(screen.getByText('No sources were reported for this answer.')).toBeTruthy();
    rerender(<SearchAIOverview {...common} reportedSourceCount={3} />);

    expect(screen.getByRole('status').textContent).toContain('(3)');
    expect(screen.queryByRole('button', { name: /Open sources/ })).toBeNull();
    expect(screen.queryByText('No sources were reported for this answer.')).toBeNull();
  });
});
