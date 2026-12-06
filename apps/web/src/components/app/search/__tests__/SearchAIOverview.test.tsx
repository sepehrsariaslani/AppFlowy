import { fireEvent, render, screen } from '@testing-library/react';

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
    expect(screen.getByRole('button', { name: /See more/ })).toBeTruthy();
    expect(screen.queryByText('Ask follow-up')).toBeNull();
    const trigger = screen.getByRole('button', { name: 'Open sources (۱)' });

    jest.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      x: 10, y: 10, left: 10, top: 10, right: 110, bottom: 40, width: 100, height: 30, toJSON: () => ({}),
    });
    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('list').id).toBe(trigger.getAttribute('aria-controls'));
    fireEvent.click(screen.getByRole('button', { name: 'گزارش فروش' }));

    expect(mockNavigateToView).toHaveBeenCalledWith('database-view-id', 'row-id');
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
