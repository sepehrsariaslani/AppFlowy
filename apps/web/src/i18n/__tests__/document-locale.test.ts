import { getTextDirection, syncDocumentLocale } from '../document-locale';

describe('document locale direction', () => {
  it.each(['fa', 'fa-IR', 'ar-SA', 'he', 'ur'])('uses right-to-left for %s', (language) => {
    expect(getTextDirection(language)).toBe('rtl');

    syncDocumentLocale(language);
    expect(document.documentElement.lang).toBe(language);
    expect(document.documentElement.dir).toBe('rtl');
  });

  it.each(['en', 'en-US', 'de-DE'])('uses left-to-right for %s', (language) => {
    expect(getTextDirection(language)).toBe('ltr');

    syncDocumentLocale(language);
    expect(document.documentElement.lang).toBe(language);
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('defaults the document locale to Persian', () => {
    syncDocumentLocale();

    expect(document.documentElement.lang).toBe('fa');
    expect(document.documentElement.dir).toBe('rtl');
  });

  it('normalizes locale separators before setting the document language', () => {
    syncDocumentLocale('fa_IR');

    expect(document.documentElement.lang).toBe('fa-IR');
    expect(document.documentElement.dir).toBe('rtl');
  });
});
