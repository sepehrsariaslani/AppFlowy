const DEFAULT_BASE_URL = 'https://hambaft.ir';
const CONCURRENCY = 8;
const REQUEST_TIMEOUT_MS = 20000;

function decodeXml(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function normalizeUrl(value, baseUrl) {
  const url = new URL(value, baseUrl);

  if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/+$/, '');

  return url;
}

function parseSitemapLocations(xml) {
  return [...xml.matchAll(/<loc\b[^>]*>([\s\S]*?)<\/loc\s*>/gi)].map((match) => decodeXml(match[1].trim()));
}

function getAttribute(tag, name) {
  return tag.match(new RegExp(`\\s${name}=["']([^"']*)["']`, 'i'))?.[1];
}

function inspectPage(html, expectedUrl, finalUrl) {
  const errors = [];
  const expected = normalizeUrl(expectedUrl, expectedUrl);
  const final = normalizeUrl(finalUrl, expectedUrl);

  if (final.href !== expected.href) errors.push(`redirects to ${final.href}`);

  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0];
  const language = htmlTag ? getAttribute(htmlTag, 'lang') : undefined;
  const direction = htmlTag ? getAttribute(htmlTag, 'dir') : undefined;

  if (language !== 'fa') errors.push(`html lang is ${language || 'missing'}, expected fa`);
  if (direction !== 'rtl') errors.push(`html dir is ${direction || 'missing'}, expected rtl`);

  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1]?.trim();

  if (!title) errors.push('title is missing');

  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1];
  const h1Text = h1
    ?.replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|#160);/gi, ' ')
    .replace(/&(?:#\d+|#x[\da-f]+|[a-z]+);/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!h1Text) errors.push('a non-empty h1 is missing');

  const canonicalTag = html.match(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/i)?.[0];
  const canonical = canonicalTag ? getAttribute(canonicalTag, 'href') : undefined;

  if (!canonical) {
    errors.push('canonical link is missing');
  } else {
    const actualCanonical = normalizeUrl(canonical, expectedUrl);

    if (actualCanonical.href !== expected.href) errors.push(`canonical is ${actualCanonical.href}`);
  }

  const robotsTag = html.match(/<meta\b(?=[^>]*\bname=["']robots["'])[^>]*>/i)?.[0];
  const robotsContent = robotsTag ? getAttribute(robotsTag, 'content') : '';

  if (/\bnoindex\b/i.test(robotsContent || '')) errors.push('production HTML contains noindex');

  return errors;
}

async function checkDeployedSite(baseUrl = DEFAULT_BASE_URL) {
  const normalizedBase = new URL(baseUrl);

  if (!['https:', 'http:'].includes(normalizedBase.protocol) || normalizedBase.username || normalizedBase.password) {
    throw new Error('Base URL must be an HTTP(S) origin without credentials.');
  }

  normalizedBase.pathname = '/';
  normalizedBase.search = '';
  normalizedBase.hash = '';

  const sitemapResponse = await fetch(new URL('/sitemap.xml', normalizedBase), {
    headers: { 'User-Agent': 'HambaftSiteHealthCheck/1.0' },
    redirect: 'follow',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!sitemapResponse.ok) throw new Error(`/sitemap.xml returned ${sitemapResponse.status}`);

  const locations = parseSitemapLocations(await sitemapResponse.text());

  if (locations.length === 0) throw new Error('/sitemap.xml contains no locations');

  const errors = [];
  const seen = new Set();
  const routes = [];

  for (const location of locations) {
    let url;

    try {
      url = normalizeUrl(location, normalizedBase);
    } catch {
      errors.push(`invalid sitemap URL: ${location}`);
      continue;
    }

    if (url.origin !== normalizedBase.origin || url.search || url.hash) {
      errors.push(`sitemap URL must stay on ${normalizedBase.origin} without query or fragment: ${location}`);
      continue;
    }

    if (seen.has(url.href)) {
      errors.push(`duplicate sitemap URL: ${url.href}`);
      continue;
    }

    seen.add(url.href);
    routes.push(url);
  }

  const queue = [...routes];

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length) {
        const url = queue.shift();

        try {
          const response = await fetch(url, {
            headers: { 'User-Agent': 'HambaftSiteHealthCheck/1.0' },
            redirect: 'follow',
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });

          if (!response.ok) {
            errors.push(`${url.pathname}: returned ${response.status}`);
            continue;
          }

          const pageErrors = inspectPage(await response.text(), url.href, response.url);

          pageErrors.forEach((error) => errors.push(`${url.pathname}: ${error}`));
        } catch (error) {
          errors.push(`${url.pathname}: request failed (${error.message})`);
        }
      }
    })
  );

  return { baseUrl: normalizedBase.origin, count: routes.length, errors };
}

if (require.main === module) {
  const baseUrl = process.env.HAMBAFT_AUDIT_BASE_URL || process.argv[2] || DEFAULT_BASE_URL;

  checkDeployedSite(baseUrl)
    .then(({ baseUrl: origin, count, errors }) => {
      if (errors.length) {
        console.error(
          `Hambaft sitemap audit failed for ${origin} (${errors.length} issue${errors.length === 1 ? '' : 's'}):`
        );
        errors.sort().forEach((error) => console.error(`- ${error}`));
        process.exitCode = 1;
        return;
      }

      console.log(`Hambaft sitemap audit passed for ${count} Persian routes on ${origin}.`);
    })
    .catch((error) => {
      console.error(`Hambaft sitemap audit could not run: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { checkDeployedSite, decodeXml, inspectPage, parseSitemapLocations };
