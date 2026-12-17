import type { UIOptions } from '@pdfme/common';

export type PrintDesignerThemeTokens = {
  colorPrimary?: string;
  colorBgBase?: string;
  colorText?: string;
};

export function createPrintDesignerOptions(fontData: Uint8Array, theme: PrintDesignerThemeTokens): UIOptions {
  return {
    font: {
      Peyda: { data: fontData, fallback: true },
      Roboto: { data: fontData },
    },
    lang: 'ar',
    sidebarOpen: false,
    theme: { token: theme },
  };
}
