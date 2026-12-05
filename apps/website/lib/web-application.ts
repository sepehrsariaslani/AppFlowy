const siteBaseUrl = process.env.NEXT_PUBLIC_SITE_BASE_URL || 'https://appflowy.com';

export const webApplicationUrl = process.env.NEXT_PUBLIC_WEB_APPLICATION_URL || `${siteBaseUrl}/app`;

/** Branded CTAs require an explicit hosted app, never an inherited upstream fallback. */
export function resolveHambaftWorkspaceUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    const upstream = ['appflowy.com', 'appflowy.io', 'appflowy.cloud'].some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );

    return url.protocol === 'https:' && !url.username && !url.password && !upstream ? url.href : null;
  } catch {
    return null;
  }
}

export const hambaftWorkspaceUrl = resolveHambaftWorkspaceUrl(process.env.NEXT_PUBLIC_WEB_APPLICATION_URL);
export const hambaftWorkspaceAction = hambaftWorkspaceUrl
  ? { href: hambaftWorkspaceUrl, label: 'باز کردن نسخهٔ وب هم‌بافت' }
  : { href: '/#hambaft-capabilities', label: 'آشنایی با هم‌بافت' };
