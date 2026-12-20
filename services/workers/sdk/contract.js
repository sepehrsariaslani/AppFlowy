export const KINDS = ['database', 'sync', 'tool', 'webhook', 'oauth', 'pacer', 'customBlock', 'customView', 'customPage'];
export const isName = value => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(value) &&
  !['constructor','prototype','__proto__'].includes(value);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fail = () => { throw new TypeError('invalid_worker'); };

export function validatePackage(input) {
  if (!record(input) || !record(input.manifest) || !record(input.files)) fail();
  const m = input.manifest;
  if (typeof m.name !== 'string' || !m.name.trim() || m.name.length > 100 || !KINDS.includes(m.kind) ||
      typeof m.entry !== 'string' || !/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(ts|tsx|js|jsx|mjs)$/.test(m.entry)) fail();
  const files = Object.entries(input.files);
  if (!files.length || files.length > 64 || !Object.hasOwn(input.files,m.entry)) fail();
  let bytes = 0;
  for (const [path, source] of files) {
    if (!/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(ts|tsx|js|jsx|mjs|css)$/.test(path) ||
        typeof source !== 'string') fail();
    bytes += new TextEncoder().encode(source).length;
  }
  if (bytes > 512 * 1024) fail();
  const databases = m.databases ?? {}, secrets = m.secrets ?? [], origins = m.origins ?? [], oauth = m.oauth ?? [];
  const pacers = m.pacers ?? {};
  if (!record(databases) || Object.keys(databases).length > 20 ||
      Object.entries(databases).some(([key, value]) => !isName(key) || !['read','write'].includes(value)) ||
      !Array.isArray(secrets) || secrets.length > 20 || secrets.some(s => !isName(s)) ||
      !Array.isArray(oauth) || oauth.length > 10 || oauth.some(s => !isName(s)) ||
      !Array.isArray(origins) || origins.length > 20 || origins.some(origin => {
        try {
          const u = new URL(origin);
          return u.protocol !== 'https:' || u.origin !== origin || !!u.username || !!u.password;
        } catch { return true; }
      })) fail();
  if (!record(pacers) || Object.keys(pacers).length > 20 || Object.entries(pacers).some(([name,p]) =>
    !isName(name) || !record(p) || !origins.includes(p.origin) || !Number.isSafeInteger(p.intervalMs) ||
    p.intervalMs < 100 || p.intervalMs > 60000) || new Set(Object.values(pacers).map(p=>p.origin)).size !== Object.keys(pacers).length) fail();
  if (['customBlock','customView','customPage'].includes(m.kind) && (secrets.length || origins.length || oauth.length || Object.keys(pacers).length)) fail();
  return { manifest: { name:m.name.trim(), kind:m.kind, entry:m.entry, databases,
    secrets:[...new Set(secrets)], origins:[...new Set(origins)], oauth:[...new Set(oauth)], pacers,
    allowReplace:m.kind === 'sync' && m.allowReplace === true }, files: { ...input.files } };
}

export function validateBindings(manifest, value = {}) {
  if (!record(value) || Object.keys(value).length !== Object.keys(manifest.databases).length) fail();
  for (const name of Object.keys(manifest.databases)) {
    if (typeof value[name] !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value[name])) fail();
  }
  return { ...value };
}
