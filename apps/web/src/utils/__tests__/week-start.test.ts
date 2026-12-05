import { resolveWeekStart } from '../week-start';

describe('week start', () => {
  it('uses Saturday for Persian when no valid preference is stored', () => {
    for (const value of [undefined, null, '', -1, 7, 1.5, 'invalid']) {
      expect(resolveWeekStart(value, 'fa-IR')).toBe(6);
    }
    expect(resolveWeekStart(undefined, 'en-US')).toBe(0);
  });

  it('honors explicit choices including Sunday, independently of locale', () => {
    expect(resolveWeekStart(0, 'fa-IR')).toBe(0);
    expect(resolveWeekStart('0', 'fa-IR')).toBe(0);
    expect(resolveWeekStart(1, 'fa-IR')).toBe(1);
    expect(resolveWeekStart(6, 'en-US')).toBe(6);
  });
});
