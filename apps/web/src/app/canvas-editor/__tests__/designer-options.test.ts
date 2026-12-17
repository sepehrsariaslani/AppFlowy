import { createPrintDesignerOptions } from '../designer-options';

describe('print designer options', () => {
  it('starts with the full canvas while preserving the Persian font and AppFlowy theme', () => {
    const fontData = new Uint8Array([1, 2, 3]);
    const theme = { colorPrimary: '#2563eb', colorBgBase: '#ffffff', colorText: '#1f2937' };

    expect(createPrintDesignerOptions(fontData, theme)).toEqual({
      font: {
        Peyda: { data: fontData, fallback: true },
        Roboto: { data: fontData },
      },
      lang: 'ar',
      sidebarOpen: false,
      theme: { token: theme },
    });
  });
});
