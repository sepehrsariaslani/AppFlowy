import { createInitialInstance } from '../requets';

jest.mock('@/utils/runtime-config', () => ({
  getConfigValue: (_key: string, defaultValue: string) => defaultValue,
}));

describe('chat API endpoint', () => {
  it('uses the current installation when no runtime API URL is injected', () => {
    const expectedOrigin = typeof window === 'undefined' ? '' : window.location.origin;

    expect(createInitialInstance().defaults.baseURL).toBe(expectedOrigin);
    expect(createInitialInstance().defaults.baseURL).not.toContain('appflowy.cloud');
  });
});
