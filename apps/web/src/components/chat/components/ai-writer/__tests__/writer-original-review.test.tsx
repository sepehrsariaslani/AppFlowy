import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';

import { copyTextToClipboard } from '@/utils/copy';

import { WriterOriginalReview } from '../writer-original-review';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { selected?: string; total?: string }) => key === 'chat.writer.selectedChangesCount'
      ? key + ':' + values?.selected + '/' + values?.total
      : key,
    i18n: { resolvedLanguage: 'fa' },
  }),
}));

jest.mock('@/utils/copy', () => ({ copyTextToClipboard: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe('WriterOriginalReview', () => {
  it('shows exact original and proposal, marking the changed region without interpreting markup', () => {
    const { container } = render(<WriterOriginalReview
      original={{ text: 'این یک نسخهٔ اولیه است.', truncated: false }}
      proposal='این یک <strong>پیشنهاد</strong> است.'
    />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const changes = Array.from(container.querySelectorAll('mark')).map((item) => item.textContent);
    expect(changes).toEqual(['نسخهٔ اولیه', '<strong>پیشنهاد</strong>']);
    expect(container.querySelector('strong')).toBeNull();
    expect(screen.getByText('chat.writer.originalPreviewLabel')).toBeTruthy();
    expect(screen.getByText('chat.writer.proposalPreviewLabel')).toBeTruthy();
  });

  it('distinguishes separated changes without marking unchanged words between them', () => {
    const before = 'پروژه قدیمی با تیم طراحی و موعد دوشنبه';
    const after = 'پروژه جدید با تیم طراحی و موعد جمعه';
    const { container } = render(<WriterOriginalReview original={{ text: before, truncated: false }} proposal={after} />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const marks = Array.from(container.querySelectorAll('mark')).map((item) => item.textContent);
    expect(marks).toEqual(['قدیمی', 'دوشنبه', 'جدید', 'جمعه']);
    const panes = Array.from(container.querySelectorAll('p')).map((item) => item.textContent);
    expect(panes).toEqual([before, after]);
  });

  it('hides only unchanged context on request and restores complete text for a new proposal', () => {
    const before = 'پروژه قدیمی با تیم طراحی و موعد دوشنبه';
    const after = 'پروژه جدید با تیم طراحی و موعد جمعه';
    const original = { text: before, truncated: false };
    const { container, rerender } = render(<WriterOriginalReview original={original} proposal={after} />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const control = screen.getByRole('checkbox', { name: 'chat.writer.showChangesOnly' });
    expect(container.querySelector('p')?.textContent).toBe(before);
    fireEvent.click(control);
    const originalPane = screen.getByRole('region', { name: 'chat.writer.originalPreviewLabel' });
    const suggestionPane = screen.getByRole('region', { name: 'chat.writer.proposalPreviewLabel' });
    expect(originalPane.textContent).not.toContain('با تیم طراحی');
    expect(suggestionPane.textContent).not.toContain('با تیم طراحی');
    const selectedPreview = screen.getByText('chat.writer.selectChangesPreview', { selector: 'summary' }).parentElement;
    expect(selectedPreview?.hasAttribute('open')).toBe(false);
    expect(screen.getAllByText('chat.writer.unchangedExcerptHidden').length).toBeGreaterThan(0);
    expect(Array.from(container.querySelectorAll('mark')).map((item) => item.textContent))
      .toEqual(['قدیمی', 'دوشنبه', 'جدید', 'جمعه']);
    rerender(<WriterOriginalReview original={original} proposal='پروژه فعال با تیم طراحی و موعد یکشنبه' />);
    expect((control as HTMLInputElement).checked).toBe(false);
    expect(container.querySelector('p')?.textContent).toBe(before);

    rerender(<WriterOriginalReview original={original} proposal={after} />);
    expect((control as HTMLInputElement).checked).toBe(false);
    expect(container.querySelector('p')?.textContent).toBe(before);
  });

  it('focuses the first changed text in the chosen pane without applying the proposal', () => {
    const { rerender } = render(<WriterOriginalReview
      original={{ text: 'پروژه قدیمی با تیم طراحی و موعد دوشنبه', truncated: false }}
      proposal='پروژه جدید با تیم طراحی و موعد جمعه'
    />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const original = screen.getByRole('region', { name: 'chat.writer.originalPreviewLabel' });
    const suggestion = screen.getByRole('region', { name: 'chat.writer.proposalPreviewLabel' });
    fireEvent.click(within(original).getByRole('button', { name: 'chat.writer.firstTextChange' }));
    expect(document.activeElement).toBe(within(original).getByText('قدیمی'));
    fireEvent.click(within(suggestion).getByRole('button', { name: 'chat.writer.firstTextChange' }));
    const firstSuggestion = within(suggestion).getByText('جدید');
    expect(document.activeElement).toBe(firstSuggestion);
    fireEvent.keyDown(firstSuggestion, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(within(suggestion).getByText('جمعه'));
    const next = within(suggestion).getByRole('button', { name: 'chat.writer.nextTextChange' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.click(within(suggestion).getByRole('button', { name: 'chat.writer.previousTextChange' }));
    expect(document.activeElement).toBe(firstSuggestion);
    fireEvent.click(next);
    expect(document.activeElement).toBe(within(suggestion).getByText('جمعه'));
    expect((within(original).getByRole('button', { name: 'chat.writer.nextTextChange' }) as HTMLButtonElement).disabled).toBe(false);

    rerender(<WriterOriginalReview original={{ text: 'پروژه', truncated: false }} proposal='پروژه جدید' />);
    expect(within(original).queryByRole('button', { name: 'chat.writer.firstTextChange' })).toBeNull();
    fireEvent.click(within(suggestion).getByRole('button', { name: 'chat.writer.firstTextChange' }));
    expect(document.activeElement?.textContent?.trim()).toBe('جدید');
  });

  it('previews only selected edits and resets choices on a new suggestion', () => {
    const original = { text: 'پروژه قدیمی با تیم طراحی و موعد دوشنبه', truncated: false };
    const { rerender } = render(<WriterOriginalReview original={original} proposal='پروژه جدید با تیم طراحی و موعد جمعه' />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const heading = screen.getByText('chat.writer.selectChangesPreview', { selector: 'summary' });
    fireEvent.click(heading);
    const panel = within(heading.parentElement!);
    const result = () => panel.getByLabelText('chat.writer.selectedChangesResult').textContent;
    const [first, second] = panel.getAllByRole('checkbox');
    expect(result()).toBe(original.text);
    fireEvent.click(second);
    expect(result()).toBe('پروژه قدیمی با تیم طراحی و موعد جمعه');
    fireEvent.click(first);
    expect(result()).toBe('پروژه جدید با تیم طراحی و موعد جمعه');
    fireEvent.click(second);
    expect(result()).toBe('پروژه جدید با تیم طراحی و موعد دوشنبه');
    rerender(<WriterOriginalReview original={original} proposal='پروژه جدید با تیم طراحی و موعد شنبه' />);
    expect(result()).toBe(original.text);
    expect(panel.getAllByRole('checkbox').every((input) => !(input as HTMLInputElement).checked)).toBe(true);
  });

  it('clears local change choices, keeps focus and announces the Persian count', () => {
    const original = { text: 'پروژه قدیمی با تیم طراحی و موعد دوشنبه', truncated: false };
    const copy = jest.mocked(copyTextToClipboard);

    copy.mockClear();
    render(<WriterOriginalReview original={original} proposal='پروژه جدید با تیم طراحی و موعد جمعه' />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const heading = screen.getByText('chat.writer.selectChangesPreview', { selector: 'summary' });

    fireEvent.click(heading);
    const panel = within(heading.parentElement!);
    const clear = panel.getByRole('button', { name: 'chat.writer.clearSelectedChanges' });

    expect(clear.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(panel.getAllByRole('checkbox')[1]);
    expect(panel.getByText('chat.writer.selectedChangesCount:۱/۲')).toBeTruthy();
    expect(clear.getAttribute('aria-disabled')).toBe('false');
    clear.focus();
    fireEvent.click(clear);
    expect(document.activeElement).toBe(clear);
    expect(clear.getAttribute('aria-disabled')).toBe('true');
    expect(panel.getByText('chat.writer.selectedChangesCount:۰/۲')).toBeTruthy();
    expect(panel.getByLabelText('chat.writer.selectedChangesResult').textContent).toBe(original.text);
    expect(panel.getAllByRole('checkbox').every((input) => !(input as HTMLInputElement).checked)).toBe(true);
    expect((panel.getByRole('button', { name: 'chat.writer.copySelectedChangesResult' }) as HTMLButtonElement).disabled).toBe(true);
    expect(copy).not.toHaveBeenCalled();
  });

  it('copies selected preview text only on demand and retains it on clipboard failure', async () => {
    const original = { text: 'پروژه قدیمی با تیم طراحی و موعد دوشنبه', truncated: false };
    const copy = jest.mocked(copyTextToClipboard);
    copy.mockReset().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('clipboard unavailable'));
    render(<WriterOriginalReview original={original} proposal='پروژه جدید با تیم طراحی و موعد جمعه' />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const heading = screen.getByText('chat.writer.selectChangesPreview', { selector: 'summary' });
    fireEvent.click(heading);
    const panel = within(heading.parentElement!);
    const button = panel.getByRole('button', { name: 'chat.writer.copySelectedChangesResult' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(panel.getAllByRole('checkbox')[1]);
    expect(copy).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('chat.writer.selectedChangesCopied'));
    expect(copy).toHaveBeenNthCalledWith(1, 'پروژه قدیمی با تیم طراحی و موعد جمعه');
    fireEvent.click(button);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('chat.writer.selectedChangesCopyFailed'));
    expect(panel.getByLabelText('chat.writer.selectedChangesResult').textContent).toBe('پروژه قدیمی با تیم طراحی و موعد جمعه');
  });

  it.each([true, false])('does not report a finished copy against a newer selection: %s', async (success) => {
    const original = { text: 'پروژه قدیمی با تیم طراحی و موعد دوشنبه', truncated: false };
    const copy = jest.mocked(copyTextToClipboard);
    let finishCopy!: () => void;

    jest.mocked(toast.success).mockClear();
    jest.mocked(toast.error).mockClear();
    copy.mockReset().mockImplementationOnce(() => new Promise<void>((resolve, reject) => {
      finishCopy = () => success ? resolve() : reject(new Error('clipboard unavailable'));
    })).mockResolvedValueOnce(undefined);
    render(<WriterOriginalReview original={original} proposal='پروژه جدید با تیم طراحی و موعد جمعه' />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const heading = screen.getByText('chat.writer.selectChangesPreview', { selector: 'summary' });

    fireEvent.click(heading);
    const panel = within(heading.parentElement!);
    const button = panel.getByRole('button', { name: 'chat.writer.copySelectedChangesResult' }) as HTMLButtonElement;
    const changes = panel.getAllByRole('checkbox');

    fireEvent.click(changes[1]);
    fireEvent.click(button);
    fireEvent.click(changes[0]);
    expect(button.disabled).toBe(true);
    expect(copy).toHaveBeenNthCalledWith(1, 'پروژه قدیمی با تیم طراحی و موعد جمعه');
    await act(async () => finishCopy());
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(button.disabled).toBe(false);

    fireEvent.click(button);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('chat.writer.selectedChangesCopied'));
    expect(copy).toHaveBeenNthCalledWith(2, 'پروژه جدید با تیم طراحی و موعد جمعه');
  });

  it('selects all local preview edits and lets the user deselect one without copying', () => {
    const original = { text: 'پروژه قدیمی با تیم طراحی و موعد دوشنبه', truncated: false };
    const proposal = 'پروژه جدید با تیم طراحی و موعد جمعه';
    const copy = jest.mocked(copyTextToClipboard);

    copy.mockClear();
    render(<WriterOriginalReview original={original} proposal={proposal} />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const heading = screen.getByText('chat.writer.selectChangesPreview', { selector: 'summary' });

    fireEvent.click(heading);
    const panel = within(heading.parentElement!);
    const selectAll = panel.getByRole('button', { name: 'chat.writer.selectAllChanges' });

    selectAll.focus();
    fireEvent.click(selectAll);
    expect(document.activeElement).toBe(selectAll);
    expect(selectAll.getAttribute('aria-disabled')).toBe('true');
    expect(panel.getByText('chat.writer.selectedChangesCount:۲/۲')).toBeTruthy();
    expect(panel.getByLabelText('chat.writer.selectedChangesResult').textContent).toBe(proposal);

    fireEvent.click(panel.getAllByRole('checkbox')[1]);
    expect(selectAll.getAttribute('aria-disabled')).toBe('false');
    expect(panel.getByText('chat.writer.selectedChangesCount:۱/۲')).toBeTruthy();
    expect(panel.getByLabelText('chat.writer.selectedChangesResult').textContent).toBe('پروژه جدید با تیم طراحی و موعد دوشنبه');
    expect(copy).not.toHaveBeenCalled();
  });

  it('makes whitespace-only edits readable while preserving the exact preview', () => {
    const original = { text: 'مرحله اول', truncated: false };
    render(<WriterOriginalReview original={original} proposal={'مرحله\nاول'} />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const heading = screen.getByText('chat.writer.selectChangesPreview', { selector: 'summary' });
    fireEvent.click(heading);
    const panel = within(heading.parentElement!);
    expect(panel.getByText('␠').getAttribute('aria-hidden')).toBe('true');
    expect(panel.getByText('↵').getAttribute('aria-hidden')).toBe('true');
    expect(panel.getAllByText('chat.writer.whitespaceOnlyChange')).toHaveLength(2);
    fireEvent.click(panel.getByRole('checkbox'));
    expect(panel.getByLabelText('chat.writer.selectedChangesResult').textContent).toBe('مرحله\nاول');
  });

  it('indicates identical complete text without offering a changes-only filter', () => {
    render(<WriterOriginalReview original={{ text: 'متن ثابت', truncated: false }} proposal='متن ثابت' />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    expect(screen.getByRole('status').textContent).toBe('chat.writer.noTextChanges');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('shows both complete texts without highlighting when the alignment would be too costly', () => {
    const before = Array.from({ length: 100 }, (_, index) => 'اصل' + index).join(' ');
    const after = Array.from({ length: 100 }, (_, index) => 'جدید' + index).join(' ');
    const { container } = render(<WriterOriginalReview original={{ text: before, truncated: false }} proposal={after} />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    expect(screen.getByText('chat.writer.comparisonTooComplex')).toBeTruthy();
    expect(screen.getByText(before)).toBeTruthy();
    expect(screen.getByText(after)).toBeTruthy();
    expect(container.querySelector('mark')).toBeNull();
  });

  it('does not imply a complete comparison when either preview is truncated', () => {
    const long = 'ب'.repeat(1830);
    const { container } = render(<WriterOriginalReview original={{ text: 'آغاز متن', truncated: true }} proposal={long} />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    expect(screen.getByText('chat.writer.reviewOriginalTruncated')).toBeTruthy();
    expect(screen.getByText('chat.writer.proposalPreviewTruncated')).toBeTruthy();
    expect(screen.getByText('ب'.repeat(1800))).toBeTruthy();
    expect(container.querySelector('mark')).toBeNull();
  });

  it('does not split supplementary characters at either truncated preview boundary', () => {
    const prefix = 'ب'.repeat(1799);
    const { container, rerender } = render(<WriterOriginalReview
      original={{ text: prefix + '📝 پسوند', truncated: false }}
      proposal={prefix + '🙂 پیشنهاد'}
    />);

    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    const panes = () => Array.from(container.querySelectorAll('section > p')).map((pane) => pane.textContent);

    expect(panes()).toEqual([prefix, prefix]);
    expect(screen.getByText('chat.writer.reviewOriginalTruncated')).toBeTruthy();
    expect(screen.getByText('chat.writer.proposalPreviewTruncated')).toBeTruthy();
    expect(container.querySelector('mark')).toBeNull();

    rerender(<WriterOriginalReview original={{ text: (prefix + '📝').slice(0, 1800), truncated: true }} />);
    expect(panes()).toEqual([prefix]);

    rerender(<WriterOriginalReview
      original={{ text: 'ب'.repeat(1798) + '📝', truncated: false }}
      proposal={'ب'.repeat(1798) + '🙂'}
    />);
    expect(panes()).toEqual(['ب'.repeat(1798) + '📝', 'ب'.repeat(1798) + '🙂']);
  });

  it('keeps the original-only view when no proposal is ready or visible', () => {
    const { rerender, container } = render(<WriterOriginalReview original={{ text: 'متن', truncated: false }} proposal=' ' />);
    expect(screen.getByText('chat.writer.reviewOriginal')).toBeTruthy();
    expect(screen.queryByText('chat.writer.proposalPreviewLabel')).toBeNull();
    rerender(<WriterOriginalReview proposal='متن بدون انتخاب' />);
    expect(container.firstChild).toBeNull();
  });
});
