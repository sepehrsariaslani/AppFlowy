// Group operations for clients with a limited tool inventory. The original
// operation schemas remain authoritative and are validated again at execution.
const extraDeleteScope = new Set(['remove_workspace_member', 'delete_template', 'update_member_role']);
const labels = {
  search: 'جست‌وجو', project: 'پروژه و هدف', automation: 'قالب و گردش‌کار',
  file: 'فایل و پیوست', database: 'پایگاه داده و نما', document: 'صفحه و سند', workspace: 'فضای کاری و همکاری',
  worker: 'ورکر و مؤلفهٔ سفارشی',
};
const scopes = { read: 'خواندن', write: 'نوشتن', delete: 'حذف', admin: 'مدیریت', admin_delete: 'مدیریت و حذف' };

function domain(name) {
  if (/^(generate_worker_|preview_worker_|get_worker_preview|get_worker_draft|call_worker_|publish_worker_|get_worker_component_|install_worker_|remove_worker_|get_worker_instance|read_worker_instance)/.test(name)) return 'worker';
  if (/^(search_|semantic_search|get_backlinks)/.test(name)) return 'search';
  if (/project|task|goal|key_result|milestone/.test(name)) return 'project';
  if (/automation|template|button/.test(name)) return 'automation';
  if (/attachment|file_to_/.test(name)) return 'file';
  if (/database|field|relation|formula|rollup|view_|dashboard|chart|select_option|row_|_row|import|export_database/.test(name)) return 'database';
  if (/page|document|block|comment|folder|markdown|rich_text/.test(name)) return 'document';
  return 'workspace';
}

export function compactToolDefinitions(definitions) {
  const groups = new Map(), operations = new Map();
  for (const spec of definitions) {
    const groupScope = spec.requiredScope === 'admin' && extraDeleteScope.has(spec.name) ? 'admin_delete' : spec.requiredScope;
    const name = domain(spec.name) + '_' + groupScope;
    if (!groups.has(name)) groups.set(name, { name, scope: groupScope, items: [] });
    groups.get(name).items.push(spec);
    operations.set(spec.name, name);
  }
  const tools = [...groups.values()].map(({ name, scope, items }) => {
    const area = name.slice(0, -(scope.length + 1));
    const requiredScopes = scope === 'admin_delete' ? ['read', 'admin', 'delete']
      : scope === 'read' ? ['read'] : ['read', scope];
    return {
      name, requiredScope: scope === 'admin_delete' ? 'admin' : scope, requiredScopes,
      destructive: scope === 'delete' || scope === 'admin_delete' || items.some((item) => item.destructive),
      description: scopes[scope] + ' در بخش ' + labels[area] + ' با انتخاب نام عملیات و ارسال ورودی همان عملیات.',
      inputSchema: { type: 'object', additionalProperties: false, required: ['operation', 'arguments'],
        properties: {
          operation: { type: 'string', enum: items.map((item) => item.name) },
          arguments: { anyOf: items.map((item) => item.inputSchema) },
        } },
    };
  });
  return { tools, operations };
}

export function resolveCompactOperation(compact, group, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !['operation', 'arguments'].includes(key)) ||
      typeof input.operation !== 'string' || compact.operations.get(input.operation) !== group ||
      !input.arguments || typeof input.arguments !== 'object' || Array.isArray(input.arguments)) return null;
  return { name: input.operation, args: input.arguments };
}
