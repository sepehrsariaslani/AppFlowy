import { extractHtmlResponse, htmlPreviewDocument, MAX_HTML_SIZE } from '../html-utils';

it('extracts HTML from a fenced response and rejects non-HTML or oversized output', () => {
  expect(extractHtmlResponse('```html\n<div>سلام</div>\n```')).toBe('<div>سلام</div>');
  expect(extractHtmlResponse('No HTML here')).toBe('');
  expect(extractHtmlResponse('<div>' + 'x'.repeat(MAX_HTML_SIZE) + '</div>')).toBe('');
});

it('applies a restrictive policy before user HTML', () => {
  const doc = htmlPreviewDocument('<script>document.body.textContent = "hi"</script>');

  expect(doc.indexOf('Content-Security-Policy')).toBeLessThan(doc.indexOf('<script>'));
  expect(doc).toContain("connect-src 'none'");
  expect(doc).toContain("default-src 'none'");
});
