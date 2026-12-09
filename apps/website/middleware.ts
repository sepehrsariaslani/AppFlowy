import { NextRequest, NextResponse } from 'next/server';

import { guideArticles } from '@/lib/hambaft-guide';
import { getDocsHostDecision } from '@/lib/hambaft-docs-host';

const docsHost = new URL(process.env.NEXT_PUBLIC_HAMBAFT_DOCS_URL ?? 'https://docs.hambaft.ir').hostname;
const articleSlugs = new Set(guideArticles.map(({ slug }) => slug));

export function middleware(request: NextRequest) {
  const hostname = request.headers.get('host')?.split(':')[0]?.toLowerCase();
  const decision = getDocsHostDecision(
    hostname,
    request.nextUrl.pathname,
    request.nextUrl.search,
    docsHost,
    articleSlugs
  );

  if (decision.kind === 'rewrite') return NextResponse.rewrite(new URL(decision.pathname, request.url));
  if (decision.kind === 'redirect') return NextResponse.redirect(new URL(decision.location), 308);
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|hambaft-mark.svg).*)'],
};
