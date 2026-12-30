import type { AuthBackend } from '@/application/session/token';

import { defaultConfig } from './cloud-config';
import { APIResponse, executeAPIRequest, getAxios } from './core';

export async function verifyToken(accessToken: string, backend: AuthBackend = 'cloud') {
  const url = `/api/user/verify/${accessToken}`;

  return executeAPIRequest<{ is_new: boolean }>(() =>
    getAxios()?.get<APIResponse<{ is_new: boolean }>>(url, {
      ...(backend === 'hambaft' && defaultConfig.hambaftCoreBaseURL ? { baseURL: defaultConfig.hambaftCoreBaseURL } : {}),
      headers: { Authorization: `Bearer ${accessToken}` },
      skipAuthRefresh: true,
    })
  );
}
