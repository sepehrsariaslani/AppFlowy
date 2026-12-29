import { refreshToken } from '@/application/services/js-services/http/gotrue';
import { getTokenParsed } from '@/application/session/token';

export type Kind = 'agent' | 'skill' | 'chat' | 'connection' | 'trigger' | 'settings';
export type AgentData = {
  name: string; description: string; instructions: string; model: string;
  skills: string[]; connections: string[]; tools: string[]; sources: string[];
  workerBindings?: Record<string, Record<string, string>>;
  workspaceAccess: boolean; allTools?: boolean; approvalMode: 'ask' | 'run' | 'always'; autoSkills: boolean; memory: string; memoryEnabled: boolean;
};
export type Item<T = Record<string, unknown>> = { id: string; version: number; data: T; updated_at: string };
export type Agent = Item<AgentData>;
export type Named = Item<{ name: string; description?: string; instructions?: string; category?: string; agentId?: string; workspaceAccess?: boolean; approvalMode?: 'ask' | 'run' | 'always' }>;
export type Connection = Item<{ name: string; provider: string; tools?: string[] }>;
export type Trigger = Item<{ name: string; agentId: string; type: 'interval' | 'change'; minutes?: number; objectId?: string; objectType?: string; prompt: string }>;
export type Status = { chatgptAvailable: boolean; chatgptCodexAvailable: boolean; chatgptImportAvailable: boolean; chatgptEnrollmentAvailable: boolean; activeChatgptId: string | null; googleAvailable: boolean; githubAvailable: boolean; slackAvailable?: boolean; connections: Connection[]; mcpServers: string[]; tools: { name: string; write: boolean; title?: string; description?: string; workerId?: string; databases?: Record<string, 'read' | 'write'> }[] };
export type AttachmentInfo = { name: string; mediaType: string };
export type ChatAttachment = AttachmentInfo & { text?: string; data?: string };
export type Run = { id: string; chat_id: string; agent_id?: string | null; status: string; prompt?: string; created_at?: string; updated_at?: string; attachments?: AttachmentInfo[]; feedback?: 'positive' | 'negative' | null; pinned?: boolean; reactions?: {user?:string[];assistant?:string[]}; retryable?: boolean; builder_page_id?: string | null; builder_target_key?: string | null; builder_kind?: string | null };
export type RunEvent = { type: string; text?: string; name?: string; title?: string; args?: Record<string, unknown>; result?: string; tokens?: number; inputTokens?: number; outputTokens?: number; cachedInputTokens?: number; reasoningTokens?: number; truncated?: boolean; digest?: string; description?: string; code?: string; approved?: boolean; approvalMode?: 'ask' | 'run' | 'always' };
export class AgentError extends Error {
  constructor(public code: string, public retryAfterSeconds?: number, public diagnostic?: string) { super(code); }
}
async function request(workspace: string, path: string, init: RequestInit = {}) {
  const initial = getTokenParsed();

  if (!initial) throw new AgentError('session_expired');
  if (initial.expires_at * 1000 < Date.now() + 30000) await refreshToken(initial.refresh_token);
  const current = getTokenParsed();

  if (!current || current.user.id !== initial.user.id) throw new AgentError('session_expired');
  const response = await fetch('/agent-api/w/' + encodeURIComponent(workspace) + '/' + path, {
    ...init, headers: { 'Content-Type': 'application/json', ...init.headers, Authorization: 'Bearer ' + current.access_token },
    cache: 'no-store', credentials: 'same-origin',
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { error?: string; retryAfterSeconds?: number; diagnostic?: string };

    const retry=error.retryAfterSeconds;

    throw new AgentError(error.error || 'unavailable', typeof retry==='number' && Number.isSafeInteger(retry) && retry>0 && retry<=86401 ? retry : undefined,
      error.error==='worker_build_failed' && typeof error.diagnostic==='string' ? error.diagnostic.slice(0,200) : undefined);
  }

  return response;
}

export async function agentApi<T>(workspace: string, path: string, method = 'GET', data?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await request(workspace, path, { method, signal, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });

  return response.json() as Promise<T>;
}

export async function agentUpload<T>(workspace: string, path: string, blob: Blob, language: string, signal?: AbortSignal): Promise<T> {
  const response = await request(workspace, path, {
    method: 'POST', signal, body: blob,
    headers: { 'Content-Type': blob.type || 'application/octet-stream', 'X-Audio-Language': language },
  });

  return response.json() as Promise<T>;
}

export async function streamRun(workspace: string, id: string, signal: AbortSignal, receive: (event: RunEvent) => void) {
  const response = await request(workspace, 'runs/' + id + '/events', { signal });

  if (!response.body) throw new AgentError('unavailable');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();

      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let split;

      while ((split = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, split.index);

        buffer = buffer.slice(split.index + split[0].length);
        const line = frame.split(/\r?\n/).find(x => x.startsWith('data:'));

        if (line) receive(JSON.parse(line.slice(5)) as RunEvent);
      }
    }
  } finally { reader.releaseLock(); }
}

export function notifyAgentsChanged(workspace: string) {
  window.dispatchEvent(new CustomEvent('hambaft-agents-changed', { detail: workspace }));
}

export async function saveItem<T>(workspace: string, kind: Kind, data: unknown, existing?: Item<unknown>) {
  const result = await agentApi<Item<T>>(workspace, 'objects/' + kind + (existing ? '/' + existing.id : ''),
    existing ? 'PUT' : 'POST', existing ? { data, version: existing.version } : data);

  notifyAgentsChanged(workspace);
  return result;
}


export async function loadSkillOptions(workspace: string, signal?: AbortSignal): Promise<Named[]> {
  const items = new Map<string, Named>();
  let offset: number | null = 0;

  while (offset !== null) {
    const page: { items: Named[]; nextOffset: number | null } = await agentApi(workspace,
      'skill-library/options?offset=' + offset, 'GET', undefined, signal);

    for (const item of page.items) items.set(item.id, item);
    if (page.nextOffset !== null && page.nextOffset <= offset) throw new AgentError('invalid_data');
    offset = page.nextOffset;
  }

  return [...items.values()];
}
