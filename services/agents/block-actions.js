import { randomUUID } from 'node:crypto';

import { executeTool, toolCatalog, validateArgs } from './tools.js';
import { executeExtended } from '../local-mcp/workspace-tools.js';
import { Problem, requireId, textValue } from './security.js';

// Only actions explicitly supported by the editor can be invoked here.
const allowed = new Set([
  'search_pages', 'list_databases', 'database_fields', 'query_database',
  'create_database_row', 'update_database_row', 'rename_page', 'create_page',
]);

export async function executeBlockAction(input, principal, { auth, store, messaging, integrations }) {
  if (!input || typeof input.type !== 'string') throw new Problem(400, 'invalid_action');
  if (input.type === 'list_integrations') {
    return (await store.list(principal, 'connection')).filter(row => row.data?.provider === 'mcp')
      .map(row => ({ id: row.id, label: row.data.name || row.id }));
  }
  if (input.type === 'integration_tools' || input.type === 'run_integration') {
    const id = requireId(input.args?.integration_id);
    const connection = await store.get(principal, 'connection', id);
    if (connection.data?.provider !== 'mcp') throw new Problem(403, 'tool_denied');
    const tools = await integrations.catalog(principal, [id]);
    if (input.type === 'integration_tools') return tools.map(tool => ({
      name: tool.remoteName, description: tool.description, parameters: tool.parameters,
    }));
    const name = input.args?.tool_name;
    const tool = tools.find(item => item.connection === id && !item.provider && item.remoteName === name);
    if (!tool) throw new Problem(403, 'tool_denied');
    const raw = input.args?.arguments_json;
    if (typeof raw !== 'string' || raw.length > 20000) throw new Problem(400, 'invalid_arguments');
    let args;
    try { args = JSON.parse(raw); } catch { throw new Problem(400, 'invalid_arguments'); }
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Problem(400, 'invalid_arguments');
    return await integrations.execute(principal, tool, args);
  }
  if (input.type === 'append_row_content') {
    const database_id = requireId(input.args?.database_id);
    const row_id = requireId(input.args?.row_id);
    const markdown = input.args?.markdown;
    if (typeof markdown !== 'string' || markdown.length > 50000 || !markdown.trim()) throw new Problem(400, 'invalid_text');
    const token = await auth.workspace(principal);
    const context = { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user, scope: 'write' };
    const current = await executeExtended('get_row_document', { database_id, row_id, include_revision: true }, context);
    try {
      return await executeExtended('append_row_markdown', {
        database_id, row_id, markdown, expected_revision: current.revision, idempotency_key: randomUUID(),
      }, context);
    } catch (error) {
      if (error?.code === 'PARTIAL_FAILURE') throw new Problem(409, 'action_uncertain');
      throw error;
    }
  }
  if (input.type === 'list_rows') {
    const database_id = requireId(input.args?.database_id);
    const search = textValue(input.args?.query ?? '', 500);
    const token = await auth.workspace(principal);
    return await executeExtended('query_database', { database_id, limit: 100, ...(search ? { search } : {}) },
      { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user });
  }
  if (input.type === 'search_forms') {
    const query = textValue(input.args?.query ?? '', 500).toLocaleLowerCase();
    const token = await auth.workspace(principal);
    const folder = await auth.cloud('/api/workspace/' + principal.workspace + '/folder?depth=10', token);
    const found = [];
    const visit = views => { for (const view of views ?? []) {
      if (Number(view.layout) === 9 && typeof view.name === 'string' && view.name.toLocaleLowerCase().includes(query))
        found.push({ id: view.view_id ?? view.id, name: view.name });
      visit(view.children);
    } };
    visit(Array.isArray(folder) ? folder : folder?.children ?? folder?.outline);
    return found.slice(0, 100);
  }
  if (input.type === 'list_members') {
    return (await messaging.listMembers(principal)).filter(member => member.user_id !== principal.user);
  }
  if (input.type === 'send_notification') {
    const recipient = requireId(input.args?.user_id);
    const content = textValue(input.args?.message, 4000);
    if (!content) throw new Problem(400, 'invalid_text');
    const conversation = await messaging.createDirect(principal, recipient);
    await messaging.sendMessage(principal, conversation.conversation_id, { content });
    return { ok: true };
  }
  if (input.type === 'rename_page') {
    validateArgs(toolCatalog.find(item => item.name === input.type), input.args);
    const token = await auth.workspace(principal);
    return await executeExtended('update_page', { page_id: input.args.page_id, name: textValue(input.args.name, 160), idempotency_key: randomUUID() },
      { cloud: auth.cloud, token, workspaceId: principal.workspace, userId: principal.user });
  }
  if (!allowed.has(input.type)) throw new Problem(403, 'action_denied');
  const tool = toolCatalog.find(item => item.name === input.type);
  validateArgs(tool, input.args);
  return await executeTool(input.type, input.args, principal, auth, store);
}
