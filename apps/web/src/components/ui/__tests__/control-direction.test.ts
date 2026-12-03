import { renderHook } from '@testing-library/react';
import { useControlDirection } from '../control-direction';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'fa', dir: () => 'rtl' } }),
}));

describe('shared control direction', () => {
  it('uses the app language for Radix keyboard direction', () => {
    expect(renderHook(() => useControlDirection()).result.current).toBe('rtl');
  });
  it('honors explicit direction in embedded controls', () => {
    expect(renderHook(() => useControlDirection('ltr')).result.current).toBe('ltr');
  });
});
