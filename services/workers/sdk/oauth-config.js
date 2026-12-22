const name = value => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value) &&
  !['constructor','prototype','__proto__'].includes(value);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const reserved = new Set(['response_type','client_id','client_secret','redirect_uri','scope','state',
  'code_challenge','code_challenge_method','code_verifier','grant_type','code','refresh_token']);
const invalid = () => { throw new TypeError('invalid_worker'); };

export function oauthEndpoint(value, originOnly = false) {
  let url;
  try { url = new URL(value); } catch { return invalid(); }
  const host = url.hostname;
  if (typeof value !== 'string' || value.length > 2048 || url.protocol !== 'https:' || url.username || url.password ||
      url.port || url.search || url.hash || !host.includes('.') || host.startsWith('[') ||
      /^[\d.]+$/.test(host) || host.endsWith('.') ||
      /(^|\.)(localhost|local|internal|home|lan)$/.test(host) ||
      !host.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)) ||
      originOnly && value !== url.origin) invalid();
  return url;
}

// Credential references resolve in the owner’s scope without exposing values to worker code.
export function validateOAuthProviders(value, providers, origins) {
  if (!record(value) || Object.keys(value).length > 10) invalid();
  const result = {};
  for (const [key, config] of Object.entries(value)) {
    if (!name(key) || !providers.includes(key) || !record(config) ||
        Object.keys(config).some(k=>!['authorizationUrl','tokenUrl','clientIdSecret','clientSecret',
          'scopes','resourceOrigins','authorizationParams','accessTokenExpireMs'].includes(k)) ||
        !name(config.clientIdSecret) ||
        config.clientSecret !== undefined && config.clientSecret !== null &&
          (!name(config.clientSecret) || config.clientSecret===config.clientIdSecret) ||
        !Array.isArray(config.scopes) || config.scopes.length > 64 ||
        config.scopes.some(s=>typeof s !== 'string' || !/^[a-zA-Z0-9._:/-]{1,200}$/.test(s)) ||
        !Array.isArray(config.resourceOrigins) || !config.resourceOrigins.length || config.resourceOrigins.length > 20 ||
        config.resourceOrigins.some(origin=>!origins.includes(origin)) ||
        config.accessTokenExpireMs !== undefined && (!Number.isSafeInteger(config.accessTokenExpireMs) ||
          config.accessTokenExpireMs < 1000 || config.accessTokenExpireMs > 31536000000)) invalid();
    oauthEndpoint(config.authorizationUrl);
    oauthEndpoint(config.tokenUrl);
    for (const origin of config.resourceOrigins) oauthEndpoint(origin,true);
    const params = config.authorizationParams ?? {};
    if (!record(params) || Object.keys(params).length > 20 || Object.entries(params).some(([k,v])=>
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(k) || reserved.has(k.toLowerCase()) ||
      typeof v !== 'string' || v.length > 1000 || /[\r\n\0]/.test(v))) invalid();
    result[key] = {
      authorizationUrl:config.authorizationUrl,tokenUrl:config.tokenUrl,clientIdSecret:config.clientIdSecret,
      ...(config.clientSecret ? {clientSecret:config.clientSecret} : {}),
      scopes:[...new Set(config.scopes)],resourceOrigins:[...new Set(config.resourceOrigins)],
      ...(Object.keys(params).length ? {authorizationParams:Object.fromEntries(Object.entries(params).sort(([a],[b])=>a.localeCompare(b,'en')))} : {}),
      ...(config.accessTokenExpireMs === undefined ? {} : {accessTokenExpireMs:config.accessTokenExpireMs}),
    };
  }
  return result;
}
