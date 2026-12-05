import { getDrawerContentTransform } from '@/components/app/layout-direction';

describe('getDrawerContentTransform', () => {
  it('moves content away from the drawer in LTR layouts', () => {
    expect(getDrawerContentTransform(true, 268, 'ltr')).toBe('translateX(268px)');
  });

  it('moves content away from the drawer in RTL layouts', () => {
    expect(getDrawerContentTransform(true, 268, 'rtl')).toBe('translateX(-268px)');
  });

  it('does not shift content while the drawer is closed', () => {
    expect(getDrawerContentTransform(false, 268, 'rtl')).toBe('none');
  });
});
