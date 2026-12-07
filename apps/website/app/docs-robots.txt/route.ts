import { hambaftDocsOrigin } from '@/lib/hambaft-site-metadata';

export const dynamic = 'force-static';

export function GET() {
  const text = `User-agent: *\nAllow: /\nSitemap: ${new URL('/sitemap.xml', hambaftDocsOrigin).href}\n`;
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
