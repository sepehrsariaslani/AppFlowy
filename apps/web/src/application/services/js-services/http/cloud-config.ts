import type { AFCloudConfig } from '@/application/services/services.type';
import { getConfigValue } from '@/utils/runtime-config';
import { getSameOriginBaseURL, getSameOriginGoTrueURL } from '@/utils/runtime-config-value';

/**
 * Runtime cloud endpoints shared by the authenticated app and lightweight
 * anonymous routes. Keeping this in a dependency-free module prevents public
 * pages from pulling the authenticated provider graph into their entry chunk.
 */
export const defaultConfig: AFCloudConfig = {
  baseURL: getConfigValue('APPFLOWY_BASE_URL', getSameOriginBaseURL()),
  gotrueURL: getConfigValue('APPFLOWY_GOTRUE_BASE_URL', getSameOriginGoTrueURL()),
  hambaftCoreBaseURL: getConfigValue('HAMBAFT_CORE_BASE_URL', ''),
  wsURL: '', // Legacy field - not used, keeping for backward compatibility.
};
