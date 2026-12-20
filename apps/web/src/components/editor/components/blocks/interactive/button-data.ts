import { BlockData } from '@/application/types';

export const ACTION_TYPES = [
  'insert_content', 'create_child_page', 'add_page', 'edit_page', 'edit_pages',
  'edit_current_row', 'send_notification', 'show_confirmation', 'open_page', 'open_form', 'open_url', 'send_agent', 'send_email', 'run_integration', 'define_variables',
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
  insert_content: ['markdown'],
  create_child_page: ['page_title', 'markdown'],
  add_page: ['database_id', 'cells_json'],
  edit_page: ['page_id', 'name'],
  edit_pages: ['database_id', 'row_ids', 'cells_json'],
  edit_current_row: ['cells_json'],
  send_notification: ['user_id', 'message'],
  show_confirmation: ['message'],
  open_page: ['page_id'],
  open_form: ['page_id'],
  open_url: ['url'],
  send_agent: ['agent_id', 'message'],
  send_email: ['connection_id', 'to', 'subject', 'message'],
  run_integration: ['integration_id', 'tool_name', 'arguments_json'],
  define_variables: ['variable', 'value'],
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
  if (ACTION_FIELDS[action.type].some((field) => field !== 'markdown' || action.type === 'insert_content'
    ? !action[field]?.trim() : false)) return false;
  if (action.type === 'define_variables' && !/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(action.variable)) return false;
  if (action.type === 'edit_pages' && (action.row_ids.split(',').length > 100 || action.row_ids.split(',').some(id => !id.trim()))) return false;
  if (action.type === 'send_email' && (/[\r\n]/.test(action.subject) || action.subject.length > 500 ||
      action.to.split(',').length > 50 || action.to.split(',').some(to => !/^[^\s@<>(),;:]+@[^\s@<>(),;:]+$/.test(to.trim())))) return false;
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

/** Variables are literal strings. They are never evaluated as code. */
export function expandActions(actions: ButtonAction[], initial: Record<string, string> = {}): ButtonAction[] {
  const variables = new Map<string, string>(Object.entries(initial));
  const expand = (value: string) => value.replace(/\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g, (_, key: string) => {
    if (!variables.has(key)) throw new Error('undefinedVariable');
    return variables.get(key)!;
  });
  const result: ButtonAction[] = [];

  for (const action of actions) {
    if (!validAction(action)) throw new Error('invalidAction');
    if (action.type === 'define_variables') {
      variables.set(action.variable, expand(action.value));
      continue;
    }

    const expanded: ButtonAction = { type: action.type };

    for (const field of ACTION_FIELDS[action.type as ButtonActionType]) {
      // JSON is expanded after parsing so values cannot inject JSON properties.
      expanded[field] = field === 'cells_json' || field === 'arguments_json' ? action[field] : expand(action[field] || '');
    }

    if (expanded.cells_json) {
      const visit = (value: unknown): unknown => typeof value === 'string' ? expand(value) :
        Array.isArray(value) ? value.map(visit) :
          value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)])) : value;

      expanded.cells_json = JSON.stringify(visit(parseCells(expanded.cells_json)));
    }

    if (expanded.arguments_json) {
      const visit = (value: unknown): unknown => typeof value === 'string' ? expand(value) :
        Array.isArray(value) ? value.map(visit) :
          value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(v)])) : value;

      expanded.arguments_json = JSON.stringify(visit(parseCells(expanded.arguments_json)));
    }

    if (!validAction(expanded)) throw new Error('invalidAction');
    result.push(expanded);
  }

  return result;
}

export function safeButtonUrl(value: string): string | undefined {
  try {
    const url = new URL(value);

    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}
