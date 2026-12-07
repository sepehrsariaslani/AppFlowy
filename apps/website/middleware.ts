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
  if (pathname === '/') {
    return NextResponse.rewrite(new URL('/guide/getting-started-with-appflowy', request.url));
  }

  const slug = pathname.slice(1);
  if (articleSlugs.has(slug)) {
    return NextResponse.rewrite(new URL(`/guide/${slug}`, request.url));
  }
  if (slug === 'getting-started-with-appflowy') {
    return NextResponse.rewrite(new URL('/guide/getting-started-with-appflowy', request.url));
  }

  if (
    pathname.startsWith('/images/') ||
    pathname.startsWith('/fonts/') ||
    pathname === '/hambaft-share' ||
    pathname.endsWith('.svg') ||
    pathname.endsWith('.ico') ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.jpg') ||
    pathname.endsWith('.webp')
  ) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL(pathname + request.nextUrl.search, 'https://hambaft.ir'), 308);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|hambaft-mark.svg).*)'],
};
