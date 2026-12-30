import { getTokenParsed } from '@/application/session/token';
import { getConfigValue } from '@/utils/runtime-config';
import { getSameOriginBaseURL } from '@/utils/runtime-config-value';

/** Base URL for the backend that issued the current browser session. */
export function getActiveApiBaseURL(): string {
  const cloudBaseURL = getConfigValue('APPFLOWY_BASE_URL', getSameOriginBaseURL());

  if (getTokenParsed()?.backend !== 'hambaft') return cloudBaseURL;

  const hambaftBaseURL = getConfigValue('HAMBAFT_CORE_BASE_URL', '').trim();

  return hambaftBaseURL ? hambaftBaseURL.replace(/\/+$/, '') : cloudBaseURL;
}

/** Origin header value for APIs that validate the caller's public host. */
export function getActiveApiOrigin(): string {
  const baseURL = getActiveApiBaseURL();

  try {
    return new URL(baseURL, typeof window === 'undefined' ? undefined : window.location.origin).origin;
  } catch {
    return '';
  }
}
