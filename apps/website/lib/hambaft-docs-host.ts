export type DocsHostDecision =
  | { kind: 'continue' }
  | { kind: 'rewrite'; pathname: string }
  | { kind: 'redirect'; location: string };

const marketingHosts = new Set(['hambaft.ir', 'www.hambaft.ir']);

export function getDocsHostDecision(
  hostname: string | undefined,
  pathname: string,
  search: string,
  docsHost: string,
  articleSlugs: ReadonlySet<string>
): DocsHostDecision {
  if (hostname && marketingHosts.has(hostname) && (pathname === '/guide' || pathname.startsWith('/guide/'))) {
    const docsPath = pathname === '/guide' ? '/' : pathname.replace(/^\/guide/, '');
    return { kind: 'redirect', location: `https://${docsHost}${docsPath}${search}` };
  }

  if (hostname !== docsHost) return { kind: 'continue' };
  if (pathname === '/sitemap.xml') return { kind: 'rewrite', pathname: '/docs-sitemap.xml' };
  if (pathname === '/robots.txt') return { kind: 'rewrite', pathname: '/docs-robots.txt' };
  if (pathname === '/guide') return { kind: 'redirect', location: `https://${docsHost}/${search}` };
  if (pathname.startsWith('/guide/')) {
    return { kind: 'redirect', location: `https://${docsHost}${pathname.replace(/^\/guide/, '')}${search}` };
  }
  if (pathname === '/getting-started-with-appflowy') {
    return { kind: 'redirect', location: `https://${docsHost}/${search}` };
  }
  if (pathname === '/appflowy-ai') {
    return { kind: 'redirect', location: `https://${docsHost}/hambaft-ai${search}` };
  }
  if (pathname === '/appflowy-databases') {
    return { kind: 'redirect', location: `https://${docsHost}/hambaft-databases${search}` };
  }
  if (pathname === '/') return { kind: 'rewrite', pathname: '/guide/getting-started-hambaft' };

  const slug = pathname.slice(1);
  if (articleSlugs.has(slug) || slug === 'getting-started-hambaft') {
    return { kind: 'rewrite', pathname: `/guide/${slug}` };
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
    return { kind: 'continue' };
  }

  return { kind: 'redirect', location: `https://hambaft.ir${pathname}${search}` };
}
