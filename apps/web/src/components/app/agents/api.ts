import { refreshToken } from '@/application/services/js-services/http/gotrue';
import { getTokenParsed } from '@/application/session/token';

export type Kind = 'agent' | 'skill' | 'chat' | 'connection' | 'trigger' | 'settings';
export type AgentData = {
  name: string; description: string; instructions: string; model: string;
  skills: string[]; connections: string[]; tools: string[]; sources: string[];
  workspaceAccess: boolean; autoSkills: boolean; memory: string; memoryEnabled: boolean; maxSteps: number; maxStepsVersion?: 2;
};
export const DEFAULT_AGENT_STEPS = 32;
export const MAX_AGENT_STEPS = 50;
export function getAgentMaxSteps(data: Pick<AgentData,'maxSteps'|'maxStepsVersion'>): number {
  const legacyDefault=data.maxStepsVersion !== 2 && data.maxSteps === 8;
  return Math.min(MAX_AGENT_STEPS,Math.max(1,legacyDefault ? DEFAULT_AGENT_STEPS : data.maxSteps ?? DEFAULT_AGENT_STEPS));
}
export type Item<T = Record<string, unknown>> = { id: string; version: number; data: T; updated_at: string };
export type Agent = Item<AgentData>;
export type Named = Item<{ name: string; description?: string; instructions?: string; agentId?: string }>;
export type Connection = Item<{ name: string; provider: string; tools?: string[] }>;
export type Trigger = Item<{ name: string; agentId: string; type: 'interval' | 'change'; minutes?: number; objectId?: string; objectType?: string; prompt: string }>;
export type Status = { chatgptAvailable: boolean; chatgptCodexAvailable: boolean; chatgptImportAvailable: boolean; chatgptEnrollmentAvailable: boolean; activeChatgptId: string | null; googleAvailable: boolean; githubAvailable: boolean; connections: Connection[]; mcpServers: string[]; tools: { name: string; write: boolean }[] };
export type AttachmentInfo = { name: string; mediaType: string };
export type ChatAttachment = AttachmentInfo & { text?: string; data?: string };
export type Run = { id: string; chat_id: string; agent_id?: string | null; status: string; prompt?: string; created_at?: string; updated_at?: string; attachments?: AttachmentInfo[]; feedback?: 'positive' | 'negative' | null; retryable?: boolean };
export type RunEvent = { type: string; text?: string; name?: string; args?: Record<string, unknown>; result?: string; tokens?: number; truncated?: boolean; digest?: string; description?: string; code?: string; approved?: boolean };
export class AgentError extends Error {
  constructor(public code: string) { super(code); }
}
async function request(workspace: string, path: string, init: RequestInit = {}) {
  const initial = getTokenParsed();

  if (!initial) throw new AgentError('session_expired');
  if (initial.expires_at * 1000 < Date.now() + 30000) await refreshToken(initial.refresh_token);
  const current = getTokenParsed();

  if (!current || current.user.id !== initial.user.id) throw new AgentError('session_expired');
  const response = await fetch('/agent-api/w/' + encodeURIComponent(workspace) + '/' + path, {
    ...init, headers: { ...init.headers, Authorization: 'Bearer ' + current.access_token, 'Content-Type': 'application/json' },
    cache: 'no-store', credentials: 'same-origin',
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as { error?: string };

    throw new AgentError(error.error || 'unavailable');
  }

  return response;
}

export async function agentApi<T>(workspace: string, path: string, method = 'GET', data?: unknown): Promise<T> {
  const response = await request(workspace, path, { method, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });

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
