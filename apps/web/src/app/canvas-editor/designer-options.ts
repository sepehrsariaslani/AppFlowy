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
  weights?: { medium: ArrayBuffer; semibold: ArrayBuffer; bold: ArrayBuffer },
): UIOptions {
  return {
    font: {
      Peyda: { data: fontData, fallback: true },
      Roboto: { data: fontData },
      ...(weights ? { 'Peyda Medium': { data: weights.medium }, 'Peyda SemiBold': { data: weights.semibold }, 'Peyda Bold': { data: weights.bold } } : {}),
    },
    // pdfme has no Persian locale yet. Arabic keeps the editor's RTL layout;
    // the complete dictionary is supplied through labels in the selected language.
    lang: language === 'fa' ? 'ar' : 'en',
    labels,
    sidebarOpen: false,
    leftSidebarWidth: 1,
    rightSidebarWidth: 1,
    theme: { token: theme },
  };
}
