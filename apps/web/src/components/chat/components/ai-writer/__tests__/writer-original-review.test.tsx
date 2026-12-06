import { fireEvent, render, screen } from '@testing-library/react';

import { WriterOriginalReview } from '../writer-original-review';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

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

  it('does not imply a complete comparison when either preview is truncated', () => {
    const long = 'ب'.repeat(1830);
    const { container } = render(<WriterOriginalReview original={{ text: 'آغاز متن', truncated: true }} proposal={long} />);
    fireEvent.click(screen.getByText('chat.writer.compareProposal'));
    expect(screen.getByText('chat.writer.reviewOriginalTruncated')).toBeTruthy();
    expect(screen.getByText('chat.writer.proposalPreviewTruncated')).toBeTruthy();
    expect(screen.getByText('ب'.repeat(1800))).toBeTruthy();
    expect(container.querySelector('mark')).toBeNull();
  });

  it('keeps the original-only view when no proposal is ready or visible', () => {
    const { rerender, container } = render(<WriterOriginalReview original={{ text: 'متن', truncated: false }} proposal=' ' />);
    expect(screen.getByText('chat.writer.reviewOriginal')).toBeTruthy();
    expect(screen.queryByText('chat.writer.proposalPreviewLabel')).toBeNull();
    rerender(<WriterOriginalReview proposal='متن بدون انتخاب' />);
    expect(container.firstChild).toBeNull();
  });
});
