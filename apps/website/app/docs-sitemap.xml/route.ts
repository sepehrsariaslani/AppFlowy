import { guideArticles } from '@/lib/hambaft-guide';
import { hambaftDocsOrigin } from '@/lib/hambaft-site-metadata';

export const dynamic = 'force-static';

export function GET() {
  const paths = ['/', ...guideArticles.map(({ slug }) => `/${slug}`)];
  const urls = paths.map((path) => `  <url><loc>${new URL(path, hambaftDocsOrigin).href}</loc></url>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
