import type { UIOptions } from '@pdfme/common';

export type PrintDesignerThemeTokens = {
  colorPrimary?: string;
  colorBgBase?: string;
  colorText?: string;
};

export function createPrintDesignerOptions(
  fontData: ArrayBuffer,
  theme: PrintDesignerThemeTokens,
  language: 'fa' | 'en',
  labels: Record<string, string>,
): UIOptions {
  return {
    font: {
      Peyda: { data: fontData, fallback: true },
      Roboto: { data: fontData },
    },
    // pdfme has no Persian locale yet. Arabic keeps the editor's RTL layout;
    // the complete dictionary is supplied through labels in the selected language.
    lang: language === 'fa' ? 'ar' : 'en',
    labels,
    sidebarOpen: false,
    leftSidebarWidth: 0,
    rightSidebarWidth: 0,
    theme: { token: theme },
  };
}
