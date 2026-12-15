import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

import { AIMeetingMoreMenu } from '../AIMeetingMoreMenu';
import { COPY_META } from '../ai-meeting.utils';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/_shared/popover', () => ({
  Popover: ({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) =>
    open ? <div><button type='button' onClick={onClose}>Close fixture</button>{children}</div> : null,
}));

it('does not close a reopened meeting menu when the previous copy finishes', async () => {
  let finishCopy!: () => void;
  const onCopy = jest.fn()
    .mockReturnValueOnce(new Promise<void>((resolve) => { finishCopy = resolve; }))
    .mockResolvedValueOnce(undefined);
  const item = { ...COPY_META.transcript, tabKey: 'transcript' as const, hasContent: true };

  render(<AIMeetingMoreMenu activeCopyItem={item} onCopy={onCopy} />);
  const trigger = screen.getByRole('button', { name: 'document.aiMeeting.regenerate.moreActions' });
  const getCopy = () => screen.getByRole('button', { name: item.labelKey });

  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(getCopy());
  expect(onCopy).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Close fixture' }));
  fireEvent.click(trigger);
  await act(async () => { finishCopy(); });
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(getCopy()).toBeTruthy();

  await act(async () => { fireEvent.click(getCopy()); });
  expect(onCopy).toHaveBeenCalledTimes(2);
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
});
