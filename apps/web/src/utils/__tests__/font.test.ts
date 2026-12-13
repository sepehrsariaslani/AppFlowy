import { isLocalOnlyMode } from '@/utils/runtime-config';

import { getFontFamily } from '../font';

jest.mock('@/utils/runtime-config', () => ({ isLocalOnlyMode: jest.fn(() => false) }));

describe('getFontFamily', () => {
  afterEach(() => {
    document.querySelectorAll('script[src*="webfont.js"]').forEach((script) => script.remove());
    jest.mocked(isLocalOnlyMode).mockReturnValue(false);
  });

  it('uses the inherited local app font without requesting Google Web Fonts in local-only mode', () => {
    jest.mocked(isLocalOnlyMode).mockReturnValue(true);

    expect(getFontFamily('Inter_700')).toBe('inherit');
    expect(document.querySelector('script[src*="webfont.js"]')).toBeNull();
  });
});
