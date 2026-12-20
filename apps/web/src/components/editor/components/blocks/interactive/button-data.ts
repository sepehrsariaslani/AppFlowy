import { BlockData } from '@/application/types';

export const ACTION_TYPES = [
  'insert_content', 'create_child_page', 'add_page', 'edit_page', 'edit_pages',
  'edit_current_row', 'send_notification', 'send_webhook', 'send_slack', 'show_confirmation', 'open_page', 'open_form', 'open_url', 'send_agent', 'send_email', 'run_integration', 'define_variables',
] as const;
export type ButtonActionType = typeof ACTION_TYPES[number];
export type ButtonAction = { type: ButtonActionType | 'unsupported'; [key: string]: string };
export interface TemplateButtonData extends BlockData {
  label?: string;
  icon?: string;
  action?: string;
  markdown?: string;
  page_title?: string;
  actions?: ButtonAction[];
}

export const ACTION_FIELDS: Record<ButtonActionType, string[]> = {
  insert_content: ['markdown', 'position'],
  create_child_page: ['page_title', 'markdown'],
  add_page: ['database_id', 'cells_json'],
  edit_page: ['page_id', 'name'],
  edit_pages: ['database_id', 'mode', 'row_ids', 'filter_json', 'cells_json'],
  edit_current_row: ['cells_json'],
  send_notification: ['recipient_mode', 'user_id', 'person_field_id', 'message'],
  send_webhook: ['url', 'headers_json'],
  send_slack: ['connection_id', 'channel', 'message'],
  show_confirmation: ['message'],
  open_page: ['page_id'],
  open_form: ['page_id'],
  open_url: ['url'],
  send_agent: ['agent_id', 'message'],
  send_email: ['connection_id', 'to', 'subject', 'message'],
  run_integration: ['integration_id', 'tool_name', 'arguments_json'],
  define_variables: ['variable', 'mode', 'value'],
};

export function readButtonActions(data: TemplateButtonData): ButtonAction[] {
  if (Array.isArray(data.actions)) return data.actions.slice(0, 9).map((raw) => {
    if (!raw || typeof raw !== 'object' || !ACTION_TYPES.includes(raw.type as ButtonActionType)) return { type: 'unsupported' };
    const type = raw.type as ButtonActionType;
    const result: ButtonAction = { type };

    for (const field of ACTION_FIELDS[type]) result[field] = typeof raw[field] === 'string' ? raw[field] : '';
    return result;
  });
  if (data.action === 'insert_content' || data.action === 'create_child_page') {
    const legacy = data as TemplateButtonData & { action: ButtonActionType; markdown?: string; page_title?: string };

    return [{ type: legacy.action, markdown: legacy.markdown || '', page_title: legacy.page_title || '' }];
  }

  return [];
}

export function parseCells(value: string): Record<string, unknown> {
  const cells: unknown = JSON.parse(value || '{}');

  if (!cells || typeof cells !== 'object' || Array.isArray(cells) || Object.keys(cells).length > 100)
    throw new Error('invalidCells');
  return cells as Record<string, unknown>;
}

export function validAction(action: ButtonAction): boolean {
  if (action.type === 'unsupported') return false;
  const optional = new Set(['markdown', 'position', 'mode', 'row_ids', 'filter_json', 'headers_json',
    'recipient_mode', 'user_id', 'person_field_id']);
  if (ACTION_FIELDS[action.type].some(field =>
    (!optional.has(field) || field === 'markdown' && action.type === 'insert_content') && !action[field]?.trim())) return false;
  if (action.type === 'insert_content' && action.position && !['above', 'below', 'top', 'bottom'].includes(action.position)) return false;
  if (action.type === 'define_variables' && (!/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(action.variable) ||
      ['created_page_id', 'created_page_url'].includes(action.variable) ||
      action.mode && !['text', 'formula'].includes(action.mode))) return false;
  if (action.type === 'edit_pages') {
    if (action.mode && !['ids', 'filter'].includes(action.mode)) return false;
    if (action.mode === 'filter') {
      try {
        const f = parseCells(action.filter_json);
        if (!['and', 'or'].includes(String(f.operator)) || !Array.isArray(f.conditions) ||
            !f.conditions.length || f.conditions.length > 20 || f.conditions.some(c =>
              !c || typeof c.field_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(c.field_id) ||
              !['equals','not_equals','contains','not_contains','is_empty','is_not_empty','gt','gte','lt','lte'].includes(c.operator) ||
              !['is_empty','is_not_empty'].includes(c.operator) &&
                (!['string','number','boolean'].includes(typeof c.value) || String(c.value).length > 500))) return false;
      } catch { return false; }
    } else if (!action.row_ids || action.row_ids.split(',').length > 100 || action.row_ids.split(',').some(id => !id.trim())) return false;
  }
  if (action.type === 'send_notification') {
    if (action.recipient_mode && !['ids', 'property'].includes(action.recipient_mode)) return false;
    if (action.recipient_mode === 'property') {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(action.person_field_id || '')) return false;
    } else if (!action.user_id || action.user_id.split(',').length > 20 || action.user_id.split(',').some(id => !id.trim())) return false;
  }
  if (action.type === 'send_webhook') {
    try {
      if (!/\{\{[a-zA-Z_][a-zA-Z0-9_]*\}\}/.test(action.url) && new URL(action.url).protocol !== 'https:') return false;
      parseCells(action.headers_json);
    }
    catch { return false; }
  }
  if (action.type === 'send_slack' && !/^[CGD][A-Z0-9]{7,31}$/.test(action.channel) && !action.channel.includes('{{')) return false;
  if (action.type === 'send_email' && (/[\r\n]/.test(action.subject) || action.subject.length > 500 ||
      action.to.split(',').length > 50 || action.to.split(',').some(to =>
        !/^[^\s@<>(),;:]+@[^\s@<>(),;:]+$/.test(to.trim()) && !/^\{\{[a-zA-Z_][a-zA-Z0-9_]*\}\}$/.test(to.trim())))) return false;
  if (action.type === 'add_page' || action.type === 'edit_pages' || action.type === 'edit_current_row') {
    try {
      const cells = parseCells(action.cells_json);
      if (action.type !== 'add_page' && !Object.keys(cells).length) return false;
    } catch { return false; }
  }

  if (action.type === 'run_integration') {
    try { parseCells(action.arguments_json); } catch { return false; }
  }

  return true;
}

/** Resolve only named values and the existing formula interpreter. No code is evaluated. */
export function createButtonExpander(initial: Record<string, string> = {}, options: {
  formula?: (expression: string) => string | number | boolean;
  property?: (id: string) => string;
  propertyValue?: (id: string) => string | number | boolean;
} = {}) {
  const variables = new Map<string, string | number | boolean>(Object.entries(initial));
  const resolve = (key: string) => {
    if (key.startsWith('property:') && options.property) return options.property(key.slice(9));
    if (!variables.has(key)) throw new Error('undefinedVariable');
    return variables.get(key)!;
  };
  const expand = (value: string, quoted = false) => value.replace(/\{\{([a-zA-Z_][a-zA-Z0-9_]*|property:[a-zA-Z0-9_-]+)\}\}/g,
    (_, key: string) => quoted
      ? JSON.stringify(key.startsWith('property:') && options.propertyValue ? options.propertyValue(key.slice(9)) : resolve(key))
      : String(resolve(key)));
  const action = (input: ButtonAction): ButtonAction | undefined => {
    if (!validAction(input)) throw new Error('invalidAction');
    if (input.type === 'define_variables') {
      if (input.mode === 'formula') {
        if (!options.formula) throw new Error('invalidFormula');
        variables.set(input.variable, options.formula(expand(input.value, true)));
      } else variables.set(input.variable, expand(input.value));
      return;
    }
    const expanded: ButtonAction = { type: input.type };
    for (const field of ACTION_FIELDS[input.type as ButtonActionType]) {
      expanded[field] = field === 'cells_json' || field === 'arguments_json' || field === 'filter_json' || field === 'headers_json'
        ? input[field] || '' : expand(input[field] || '');
    }
    // Substitute JSON values after parsing, so text cannot inject properties.
    const visit = (value: unknown): unknown => {
      if (typeof value === 'string') {
        const token = value.match(/^\{\{([a-zA-Z_][a-zA-Z0-9_]*|property:[a-zA-Z0-9_-]+)\}\}$/);
        return token ? token[1].startsWith('property:') && options.propertyValue
          ? options.propertyValue(token[1].slice(9)) : resolve(token[1]) : expand(value);
      }
      return Array.isArray(value) ? value.map(visit) :
        value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)])) : value;
    };
    for (const field of ['cells_json', 'arguments_json', 'filter_json', 'headers_json']) {
      if (expanded[field]) expanded[field] = JSON.stringify(visit(parseCells(expanded[field])));
    }
    if (!validAction(expanded)) throw new Error('invalidAction');
    return expanded;
  };
  return { action, created(id: string, url: string) {
    variables.set('created_page_id', id); variables.set('created_page_url', url);
  } };
}

export function expandActions(actions: ButtonAction[], initial: Record<string, string> = {},
  options: Parameters<typeof createButtonExpander>[1] = {}): ButtonAction[] {
  const expander = createButtonExpander(initial, options), result: ButtonAction[] = [];
  for (const input of actions) {
    const action = expander.action(input);
    if (!action) continue;
    result.push(action);
    // Preflight can validate later references before the page exists.
    if (action.type === 'add_page' || action.type === 'create_child_page')
      expander.created('00000000-0000-4000-8000-000000000001', 'https://example.invalid/created');
  }
  return result;
}

export function safeButtonUrl(value: string): string | undefined {
  try {
    const url = new URL(value);

    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}
