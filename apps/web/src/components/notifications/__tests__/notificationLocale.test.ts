import { formatTimestamp } from '../helpers';

it('formats earlier inbox dates with the Persian calendar', () => {
  expect(formatTimestamp('2026-03-21T12:00:00', 'fa-IR')).toContain('فروردین');
  expect(formatTimestamp('invalid', 'fa-IR')).toBe('');
});
