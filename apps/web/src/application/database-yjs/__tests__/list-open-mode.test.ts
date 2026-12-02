import { resolveListOpenMode } from '../list-open-mode';

describe('shared List page opening metadata', () => {
  it.each(['center', 'side', 'fullPage'] as const)('uses explicit %s over the legacy flag', (mode) => {
    expect(resolveListOpenMode({ open_mode: mode, side_peek: mode !== 'side' })).toBe(mode);
  });

  it('maps both values of the legacy flag, without rewriting metadata', () => {
    expect(resolveListOpenMode({ side_peek: true })).toBe('side');
    expect(resolveListOpenMode({ side_peek: false })).toBe('center');
  });

  it('matches Flutter fallback for an unknown explicit string', () => {
    expect(resolveListOpenMode({ open_mode: 'future', side_peek: true })).toBe('center');
  });

  it('retains the web default when neither client supplied a recognized setting', () => {
    expect(resolveListOpenMode(undefined)).toBeUndefined();
    expect(resolveListOpenMode({})).toBeUndefined();
    expect(resolveListOpenMode({ side_peek: 'true' })).toBeUndefined();
  });
});
