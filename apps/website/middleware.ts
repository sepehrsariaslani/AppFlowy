import { NextRequest, NextResponse } from 'next/server';

import { guideArticles } from '@/lib/hambaft-guide';

const docsHost = new URL(process.env.NEXT_PUBLIC_HAMBAFT_DOCS_URL ?? 'https://docs.hambaft.ir').hostname;
const articleSlugs = new Set(guideArticles.map(({ slug }) => slug));

export function middleware(request: NextRequest) {
  const hostname = request.headers.get('host')?.split(':')[0]?.toLowerCase();
  if (hostname !== docsHost) return NextResponse.next();

  const { pathname } = request.nextUrl;
  if (pathname === '/sitemap.xml') {
    return NextResponse.rewrite(new URL('/docs-sitemap.xml', request.url));
  }
  if (pathname === '/robots.txt') {
    return NextResponse.rewrite(new URL('/docs-robots.txt', request.url));
  }
  if (pathname === '/guide') {
    return NextResponse.redirect(new URL('/', request.url), 308);
  }
  if (pathname.startsWith('/guide/')) {
    return NextResponse.redirect(new URL(pathname.replace(/^\/guide/, ''), request.url), 308);
  }
  if (pathname === '/getting-started-with-appflowy') {
    return NextResponse.redirect(new URL('/', request.url), 308);
  }
  if (pathname === '/appflowy-ai') {
    return NextResponse.redirect(new URL('/hambaft-ai', request.url), 308);
  }
  if (pathname === '/appflowy-databases') {
    return NextResponse.redirect(new URL('/hambaft-databases', request.url), 308);
  }
  if (pathname === '/') {
    return NextResponse.rewrite(new URL('/guide/getting-started-hambaft', request.url));
  }

  const slug = pathname.slice(1);
  if (articleSlugs.has(slug)) {
    return NextResponse.rewrite(new URL(`/guide/${slug}`, request.url));
  }
  if (slug === 'getting-started-hambaft') {
    return NextResponse.rewrite(new URL('/guide/getting-started-hambaft', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|hambaft-mark.svg).*)'],
};
