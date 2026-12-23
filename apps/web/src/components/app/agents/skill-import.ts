import { isMap, parseDocument } from 'yaml';

export const skillFileLimit = 65536;
export type SkillDraft = { name: string; description: string; instructions: string };
export class SkillImportError extends Error {
  constructor(public code: 'url' | 'size' | 'format' | 'fetch') { super(code); }
}

// Accept a GitHub file or folder link. Fetch only the corresponding public raw file.
export function skillRawUrl(input: string): string {
  let url: URL;

  try { url = new URL(input.trim()); } catch { throw new SkillImportError('url'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash)
    throw new SkillImportError('url');

  let parts: string[];

  try { parts = url.pathname.replace(/\/$/, '').split('/').slice(1).map(decodeURIComponent); }
  catch { throw new SkillImportError('url'); }
  if (parts.some(part => !/^[a-zA-Z0-9._-]+$/.test(part) || part === '.' || part === '..'))
    throw new SkillImportError('url');

  const [owner, repo] = parts;
  let path: string[];

  if (!owner || !repo || !/^[a-zA-Z0-9-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo))
    throw new SkillImportError('url');
  if (url.hostname === 'github.com' && (parts[2] === 'blob' || parts[2] === 'tree')) {
    path = parts.slice(3);
    if (parts[2] === 'tree') path.push('SKILL.md');
  } else if (url.hostname === 'raw.githubusercontent.com') path = parts.slice(2);
  else throw new SkillImportError('url');

  if (path.length < 2 || path[path.length - 1]?.toLowerCase() !== 'skill.md') throw new SkillImportError('url');
  return 'https://raw.githubusercontent.com/' + [owner, repo, ...path].map(encodeURIComponent).join('/');
}

export function parseSkill(text: string, fallbackName = ''): SkillDraft {
  if (new TextEncoder().encode(text).length > skillFileLimit) throw new SkillImportError('size');
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  let instructions = normalized;
  let name = '';
  let description = '';

  if (normalized.startsWith('---\n')) {
    const end = /^---[ \t]*$/m.exec(normalized.slice(4));

    if (!end) throw new SkillImportError('format');
    const header = normalized.slice(4, 4 + end.index);
    const doc = parseDocument(header, { schema: 'failsafe', uniqueKeys: true });

    if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) throw new SkillImportError('format');
    let metadata: unknown;

    try { metadata = doc.toJS({ maxAliasCount: 0 }); } catch { throw new SkillImportError('format'); }
    if (!metadata || typeof metadata !== 'object') throw new SkillImportError('format');
    const fields = metadata as Record<string, unknown>;

    if (fields.name !== undefined && typeof fields.name !== 'string' ||
      fields.description !== undefined && typeof fields.description !== 'string') throw new SkillImportError('format');
    name = typeof fields.name === 'string' ? fields.name.trim() : '';
    description = typeof fields.description === 'string' ? fields.description.trim() : '';
    instructions = normalized.slice(4 + end.index + end[0].length).trim();
  }

  name ||= fallbackName.trim();
  if (!name || name.length > 160 || description.length > 2000 || !instructions || instructions.length > 20000)
    throw new SkillImportError('format');
  return { name, description, instructions };
}

export async function fetchSkill(input: string, signal: AbortSignal): Promise<SkillDraft> {
  const url = skillRawUrl(input);
  let response: Response;

  try { response = await fetch(url, { signal, credentials: 'omit', redirect: 'error', cache: 'no-store' }); }
  catch { throw new SkillImportError('fetch'); }
  if (!response.ok || !response.body) throw new SkillImportError('fetch');
  if (Number(response.headers.get('content-length')) > skillFileLimit) {
    await response.body.cancel(); throw new SkillImportError('size');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();

      if (done) break;
      size += value.byteLength;
      if (size > skillFileLimit) { await reader.cancel(); throw new SkillImportError('size'); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch (error) {
    if (error instanceof SkillImportError) throw error;
    throw new SkillImportError('fetch');
  } finally { reader.releaseLock(); }
  const parts = new URL(url).pathname.split('/');
  const folder = parts.length > 5 ? parts[parts.length - 2] : parts[2];

  return parseSkill(text, folder ?? '');
}

export function serializeSkill(skill: SkillDraft): string {
  return '---\nname: ' + JSON.stringify(skill.name.trim()) + '\ndescription: ' +
    JSON.stringify(skill.description.trim()) + '\n---\n\n' + skill.instructions.trim() + '\n';
}
