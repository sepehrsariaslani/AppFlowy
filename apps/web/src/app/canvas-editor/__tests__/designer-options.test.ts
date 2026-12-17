import { createPrintDesignerOptions } from '../designer-options';
import en from '../../../@types/translations/en.json';
import fa from '../../../@types/translations/fa.json';

describe('print designer options', () => {
  it('supplies every pdfme control label in Persian and keeps its right-to-left layout', () => {
    const fontData = new Uint8Array([1, 2, 3]).buffer;
    const theme = { colorPrimary: '#2563eb', colorBgBase: '#ffffff', colorText: '#1f2937' };
    const labels = fa.databasePrint.designerLabels as Record<string, string>;
    const englishLabels = en.databasePrint.designerLabels as Record<string, string>;

    expect(Object.keys(labels)).toHaveLength(126);
    expect(Object.keys(labels).sort()).toEqual(Object.keys(englishLabels).sort());
    expect(labels).toMatchObject({ cancel: 'لغو', 'schemas.color': 'رنگ', 'schemas.list.addItem': 'افزودن مورد' });
    expect(createPrintDesignerOptions(fontData, theme, 'fa', labels)).toEqual({
      font: {
        Peyda: { data: fontData, fallback: true },
        Roboto: { data: fontData },
      },
      lang: 'ar',
      labels,
      sidebarOpen: false,
      leftSidebarWidth: 1,
      rightSidebarWidth: 1,
      theme: { token: theme },
    });
  });

  it('uses the English dictionary and left-to-right locale when the app language is English', () => {
    const labels = en.databasePrint.designerLabels as Record<string, string>;

    expect(createPrintDesignerOptions(new ArrayBuffer(0), {}, 'en', labels)).toMatchObject({ lang: 'en', labels });
  });
});
