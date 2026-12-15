import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';

import MessageSources, {
  getAppFlowySourceTarget,
  getMessageSourceLabel,
  getSafeWebSourceUrl,
} from '@/components/chat/components/chat-messages/message-sources';

const mockGetView = jest.fn();
const mockOpenView = jest.fn();

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { sourceCount?: number }) =>
      key === 'chat.sources.label' ? `${options?.sourceCount ?? 0} sources` : key,
  }),
}));

jest.mock('@/components/chat/provider/view-loader-provider', () => ({
  useViewLoader: () => ({ getView: mockGetView }),
}));

jest.mock('@/components/chat/chat/context', () => ({
  useChatContext: () => ({ onOpenView: mockOpenView }),
}));

describe('message sources', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prefers the web result title and keeps the URL as its target', () => {
    const source = {
      id: 'https://example.com/article',
      name: 'https://example.com/article',
      source: 'web',
      title: 'Example article',
      citation_id: 'W1',
    };

    expect(getMessageSourceLabel(source)).toBe('Example article');
    expect(getSafeWebSourceUrl(source)).toBe('https://example.com/article');
  });

  it('rejects unsafe web source protocols', () => {
    expect(
      getSafeWebSourceUrl({
        id: 'javascript:alert(1)',
        name: 'unsafe',
        source: 'web',
      })
    ).toBeNull();
  });

  it('keeps legacy source names when no title is available', () => {
    expect(
      getMessageSourceLabel({
        id: 'page-id',
        name: 'Roadmap',
        source: 'appflowy',
      })
    ).toBe('Roadmap');
  });

  it('renders a web source as a safe external link without loading a workspace view', () => {
    render(
      <MessageSources
        sources={[
          {
            id: 'https://example.com/article',
            name: 'https://example.com/article',
            source: 'web',
            title: 'Example article',
          },
        ]}
      />
    );

    const link = screen.getByRole('link', { name: 'Example article' });

    expect(link.getAttribute('href')).toBe('https://example.com/article');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    const host = document.getElementById(link.getAttribute('aria-describedby') ?? '');
    expect(host?.textContent).toBe('example.com');
    expect(host?.getAttribute('dir')).toBe('ltr');
    expect(mockGetView).not.toHaveBeenCalled();
  });

  it('keeps a local file or unsupported web source non-interactive and gives a visible reason', () => {
    const blocked = 'https://fixture-name@example.invalid/citation';
    expect(getSafeWebSourceUrl({ id: blocked, name: blocked, source: 'web' })).toBeNull();
    render(<MessageSources sources={[
      { id: blocked, name: blocked, source: 'web' },
      { id: 'local-id', name: 'Local project notes', source: 'local_file' },
    ]} />);
    expect(screen.getByText('chat.sources.webUnavailable')).toBeTruthy();
    expect(screen.getByText('chat.sources.localUnavailable')).toBeTruthy();
    expect(screen.getByText('Local project notes')).toBeTruthy();
    expect(screen.queryByText(blocked)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(mockGetView).not.toHaveBeenCalled();
    expect(mockOpenView).not.toHaveBeenCalled();
  });

  it('opens AppFlowy sources by object ID', async () => {
    mockGetView.mockResolvedValue({ name: 'Loaded roadmap' });
    render(
      <MessageSources
        sources={[
          {
            id: 'page-id',
            name: 'Roadmap',
            source: 'appflowy',
          },
        ]}
      />
    );

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Loaded roadmap' })).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Loaded roadmap' }));
    expect(mockOpenView).toHaveBeenCalledWith('page-id');
  });

  it('labels ready sources independently and ignores lookups for the previous list', async () => {
    let resolveSlow!: (view: { name: string }) => void;
    const slow = new Promise<{ name: string }>((resolve) => { resolveSlow = resolve; });
    mockGetView.mockImplementation((id) => {
      if (id === 'slow') return slow;
      if (id === 'unavailable') return Promise.reject(new Error('Fixture lookup unavailable'));
      return Promise.resolve({ name: 'عنوان آماده' });
    });
    const ready = { id: 'ready', name: 'عنوان پایه', source: 'appflowy' };
    const pending = { id: 'slow', name: 'منبع در انتظار', source: 'appflowy' };
    const unavailable = { id: 'unavailable', name: 'عنوان جایگزین', source: 'appflowy' };
    const { rerender } = render(<MessageSources sources={[ready, pending, unavailable]} />);
    expect(await screen.findByRole('button', { name: 'عنوان آماده' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'منبع در انتظار' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'عنوان جایگزین' })).toBeTruthy();

    rerender(<MessageSources sources={[{ ...ready }, { ...pending }, { ...unavailable }]} />);
    expect(mockGetView).toHaveBeenCalledTimes(3);

    rerender(<MessageSources sources={[{ id: 'new', name: 'منبع جدید', title: 'منبع جدید', source: 'appflowy' }]} />);
    await act(async () => { resolveSlow({ name: 'نام دیررس' }); });
    expect(screen.getByRole('button', { name: 'منبع جدید' })).toBeTruthy();
    expect(screen.queryByText('نام دیررس')).toBeNull();
    expect(mockOpenView).not.toHaveBeenCalled();
  });

  it('opens cited database rows through their owning database view', async () => {
    const source = {
      id: 'row-document-id',
      name: 'Roadmap row',
      source: 'appflowy',
      title: 'Roadmap row',
      database_id: 'database-id',
      database_view_id: 'database-view-id',
      database_row_id: 'database-row-id',
    };

    expect(getAppFlowySourceTarget(source)).toEqual({
      viewId: 'database-view-id',
      rowId: 'database-row-id',
    });

    render(<MessageSources sources={[source]} />);

    expect(mockGetView).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Roadmap row' }));
    expect(mockOpenView).toHaveBeenCalledWith('database-view-id', 'database-row-id');
  });

  it('filters only names already shown on this answer, without looking up or opening a source', () => {
    const sources = [
      { id: 'release-id', source: 'appflowy', name: 'پکیج ۱۲', title: 'پکیج ۱۲', database_view_id: 'db', database_row_id: 'row' },
      { id: 'roadmap-id', source: 'appflowy', name: 'برنامه', title: 'برنامه' },
      { id: 'budget-id', source: 'appflowy', name: 'بودجه', title: 'بودجه' },
      { id: 'opaque-id', source: 'local_file', name: '' },
    ];
    render(<MessageSources sources={sources} />);
    const search = screen.getByRole('searchbox', { name: 'chat.sources.searchName' });
    fireEvent.change(search, { target: { value: 'پكيج ١٢' } });
    expect(screen.queryByRole('button', { name: 'بودجه' })).toBeNull();
    expect(mockGetView).not.toHaveBeenCalled();
    expect(mockOpenView).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'پکیج ۱۲' }));
    expect(mockOpenView).toHaveBeenLastCalledWith('db', 'row');
    fireEvent.change(search, { target: { value: 'opaque-id' } });
    expect(screen.getByRole('status').textContent).toBe('chat.sources.noNameMatches');
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'بودجه' })).toBeTruthy();
    expect(mockGetView).not.toHaveBeenCalled();
  });

  it('filters only citation types already returned and combines with local name search', () => {
    const sources = [
      { id: 'release-id', source: 'appflowy', name: 'پکیج ۱۲', title: 'پکیج ۱۲' },
      { id: 'https://example.invalid/release', source: 'web', name: 'خبر ۱۲', title: 'خبر ۱۲' },
      { id: 'budget-file', source: 'local_file', name: 'فایل بودجه', title: 'فایل بودجه' },
      { id: 'legacy-id', source: '', name: 'منبع قبلی', title: 'منبع قبلی' },
    ];
    const { rerender } = render(<MessageSources sources={sources} />);
    const type = screen.getByRole('combobox', { name: 'chat.sources.filterKind' });
    fireEvent.change(type, { target: { value: 'web' } });
    expect(screen.getByRole('link', { name: 'خبر ۱۲' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'پکیج ۱۲' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'فایل بودجه' })).toBeNull();
    expect(mockGetView).not.toHaveBeenCalled();
    expect(mockOpenView).not.toHaveBeenCalled();

    const search = screen.getByRole('searchbox', { name: 'chat.sources.searchName' });
    fireEvent.change(search, { target: { value: 'پكيج ١٢' } });
    expect(screen.getByRole('status').textContent).toBe('chat.sources.noFilteredMatches');
    fireEvent.change(type, { target: { value: 'workspace' } });
    expect(screen.getByRole('button', { name: 'پکیج ۱۲' })).toBeTruthy();
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.change(type, { target: { value: 'web' } });
    rerender(<MessageSources sources={sources.filter(({ source }) => source !== 'web')} />);
    expect(screen.getByRole('status').textContent).toBe('chat.sources.noFilteredMatches');
    expect(screen.queryByRole('button', { name: 'پکیج ۱۲' })).toBeNull();
    fireEvent.change(type, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'منبع قبلی' })).toBeTruthy();
    expect(mockGetView).not.toHaveBeenCalled();
    expect(mockOpenView).not.toHaveBeenCalled();
  });

  it('clears only the answer-source query and keeps focus when the source list shrinks', () => {
    const web = { id: 'https://example.invalid/release', source: 'web', name: 'خبر ۱۲', title: 'خبر ۱۲' };
    const local = { id: 'budget-file', source: 'local_file', name: 'بودجه', title: 'بودجه' };
    const extra = ['الف', 'ب'].map((name) => ({ id: name, name, title: name, source: 'appflowy' }));
    const { rerender } = render(<MessageSources sources={[web, local, ...extra]} />);
    const type = screen.getByRole('combobox', { name: 'chat.sources.filterKind' });
    const search = screen.getByRole('searchbox', { name: 'chat.sources.searchName' }) as HTMLInputElement;

    fireEvent.change(type, { target: { value: 'web' } });
    fireEvent.change(search, { target: { value: 'بدون تطابق' } });
    rerender(<MessageSources sources={[web, local]} />);
    fireEvent.click(screen.getByRole('button', { name: 'search.clear' }));

    expect(screen.getByRole('searchbox', { name: 'chat.sources.searchName' })).toBe(search);
    expect(document.activeElement).toBe(search);
    expect(search.value).toBe('');
    expect((type as HTMLSelectElement).value).toBe('web');
    expect(screen.getByRole('link', { name: 'خبر ۱۲' })).toBeTruthy();
    expect(screen.queryByText('بودجه')).toBeNull();

    fireEvent.change(search, { target: { value: 'بدون تطابق' } });
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(search.value).toBe('');
    expect(mockGetView).not.toHaveBeenCalled();
    expect(mockOpenView).not.toHaveBeenCalled();
  });

  it('keeps repeated results distinct and retains the same links after filtering', () => {
    const target = 'https://example.invalid/same-page';
    const sources = [
      { id: target, source: 'web', name: target, title: 'نمونه الف', citation_id: 'W1' },
      { id: target, source: 'web', name: target, title: 'نمونه ب', citation_id: 'W2' },
      { id: target, source: 'web', name: target, title: 'نمونه پ', citation_id: 'W1' },
      { id: 'notes', source: 'local_file', name: 'یادداشت' },
    ];
    render(<MessageSources sources={sources} />);
    const selected = screen.getByRole('link', { name: 'نمونه ب' });
    const descriptor = selected.getAttribute('aria-describedby');
    const search = screen.getByRole('searchbox', { name: 'chat.sources.searchName' });

    expect(screen.getAllByRole('link')).toHaveLength(3);
    fireEvent.change(search, { target: { value: 'نمونه ب' } });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'نمونه ب' })).toBe(selected);
    expect(selected.getAttribute('aria-describedby')).toBe(descriptor);
    expect(document.getElementById(descriptor ?? '')?.textContent).toBe('example.invalid');
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getAllByRole('link')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'نمونه ب' })).toBe(selected);
    expect(mockGetView).not.toHaveBeenCalled();
    expect(mockOpenView).not.toHaveBeenCalled();
  });

  it('keeps one responsive list, with the mobile disclosure initially collapsed', () => {
    render(<MessageSources sources={[{ id: 'task-view', source: 'appflowy', name: 'پیگیری مشتری', title: 'پیگیری مشتری' }]} />);
    const mobile = screen.getByTestId('chat-source-toggle-mobile');
    const desktop = screen.getByTestId('chat-source-toggle-desktop');
    const list = document.getElementById(mobile.getAttribute('aria-controls') ?? '')!;

    expect(desktop.getAttribute('aria-controls')).toBe(list.id);
    expect(mobile.getAttribute('aria-expanded')).toBe('false');
    expect(desktop.getAttribute('aria-expanded')).toBe('true');
    expect(list.classList.contains('hidden')).toBe(true);
    expect(list.classList.contains('sm:flex')).toBe(true);

    fireEvent.click(mobile);
    expect(mobile.getAttribute('aria-expanded')).toBe('true');
    expect(list.classList.contains('hidden')).toBe(false);
    expect(screen.getAllByRole('button', { name: 'پیگیری مشتری' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'پیگیری مشتری' }));
    expect(mockOpenView).toHaveBeenCalledWith('task-view');
    expect(mockGetView).not.toHaveBeenCalled();

    fireEvent.click(mobile);
    expect(list.classList.contains('hidden')).toBe(true);
    expect(desktop.getAttribute('aria-expanded')).toBe('true');
  });
});
