import type { AgentData } from './types';

const format = 'hambaft-agent-template';
const fields = ['name', 'description', 'instructions', 'model'] as const;
type Portable = Pick<AgentData, typeof fields[number]>;

// Portable templates deliberately omit credentials, memory and workspace access.
export function exportAgentTemplate(data: AgentData): string {
  const agent = Object.fromEntries(fields.map(key => [key, data[key]])) as Portable;
  return JSON.stringify({ format, version: 1, agent }, null, 2);
}

export function importAgentTemplate(text: string): Portable {
  if (text.length > 100000) throw new Error('invalid_template');
  const value = JSON.parse(text);
  if (!value || value.format !== format || value.version !== 1 || !value.agent ||
      typeof value.agent !== 'object' || Array.isArray(value.agent)) throw new Error('invalid_template');
  const limits = { name: 160, description: 2000, instructions: 20000, model: 100 };
  for (const key of fields) {
    if (typeof value.agent[key] !== 'string' || value.agent[key].length > limits[key]) throw new Error('invalid_template');
  }
  if (!value.agent.name.trim() || !value.agent.instructions.trim()) throw new Error('invalid_template');
  return Object.fromEntries(fields.map(key => [key, value.agent[key]])) as Portable;
}

export function downloadAgentTemplate(data: AgentData) {
  const url = URL.createObjectURL(new Blob([exportAgentTemplate(data)], { type:'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = (data.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 80) || 'agent') + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
