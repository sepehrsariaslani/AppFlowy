export type AgentData = {
  name: string; description: string; instructions: string; model: string;
  skills: string[]; connections: string[]; tools: string[]; sources: string[];
  workerBindings?: Record<string, Record<string, string>>;
  workspaceAccess: boolean; allTools?: boolean; approvalMode: 'ask' | 'run' | 'always';
  autoSkills: boolean; memory: string; memoryEnabled: boolean;
};
export type Item<T> = { id: string; version: number; data: T; updated_at: string };
export type Agent = Item<AgentData>;
export type Named = Item<{ name: string; description?: string }>;
export type Team = { id: string; version: number; name: string; supervisorId: string; memberIds: string[] };
export type Run = { id: string; agent_id?: string; status: string; prompt?: string; created_at?: string; result?: string;
  pending?: { name: string; description?: string; args: Record<string, unknown>; digest: string; approvalMode?: string } };
export type TeamRun = { id: string; status: string; prompt: string; runs?: Run[]; result?: string; error?: string; created_at?: string };
export type BrowserProfile = { id: string; site: string; agentId: string; expires_at: string; granted: boolean };
export type BrowserSession = { id: string; site: string; status: string; frame?: string };
export type Tool = { name: string; title?: string; description?: string; write: boolean; workerId?: string; databases?: Record<string, 'read' | 'write'> };
export type Status = { activeChatgptId?: string | null; tools: Tool[]; connections: (Named & { data: { name: string; description?: string; provider?: string } })[] };
export type Init = { type: 'agent-studio-init'; language: 'fa' | 'en'; mode: 'light' | 'dark'; item?: string; labels?: import('./labels').Labels };
