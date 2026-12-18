export const MAX_HTML_SIZE = 524288;

/** Keep embedded code in a separate, opaque-origin sandbox without network access. */
export function htmlPreviewDocument(html: string): string {
  const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'";

  return '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '">' + html;
}

export function extractHtmlResponse(value: string): string {
  const fenced = value.trim().match(/^```(?:html)?\s*\n([\s\S]*?)\n```\s*$/i);
  const html = (fenced?.[1] ?? value).trim();

  return html.length <= MAX_HTML_SIZE && /<(?:!doctype\s+html|html|body|div|section|main|svg|style|script)(?:\s|>)/i.test(html) ? html : '';
}
