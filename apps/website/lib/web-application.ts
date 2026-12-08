const defaultHambaftApplicationUrl = 'https://app.hambaft.ir';
const configuredApplicationUrl = process.env.NEXT_PUBLIC_WEB_APPLICATION_URL?.trim();

export const webApplicationUrl = configuredApplicationUrl || defaultHambaftApplicationUrl;

/** Use the verified Hambaft app host by default; reject inherited AppFlowy hosts. */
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

export const hambaftWorkspaceUrl = resolveHambaftWorkspaceUrl(configuredApplicationUrl || defaultHambaftApplicationUrl);
export const hambaftWorkspaceAction = hambaftWorkspaceUrl
  ? { href: hambaftWorkspaceUrl, label: 'باز کردن نسخهٔ وب هم‌بافت' }
  : { href: '/#hambaft-capabilities', label: 'آشنایی با هم‌بافت' };
