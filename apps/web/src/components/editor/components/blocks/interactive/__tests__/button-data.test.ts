import { expandActions, parseCells, readButtonActions, safeButtonUrl, validAction } from '../button-data';

it('reads legacy buttons and rejects unknown actions without executing them', () => {
  expect(readButtonActions({ action: 'insert_content', markdown: '# سلام' })).toEqual([
    { type: 'insert_content', markdown: '# سلام', page_title: '' },
  ]);
  const unknown = readButtonActions({ actions: [{ type: 'unsupported' }] });

  expect(unknown).toEqual([{ type: 'unsupported' }]);
  expect(() => expandActions(unknown)).toThrow('invalidAction');
});

it('expands literal variables in sequence and protects JSON structure', () => {
  const result = expandActions([
    { type: 'define_variables', variable: 'name', value: '"quoted"' },
    { type: 'add_page', database_id: 'db', cells_json: '{"title":"{{name}}"}' },
    { type: 'show_confirmation', message: 'Hello {{name}}' },
  ]);

  expect(parseCells(result[0].cells_json)).toEqual({ title: '"quoted"' });
  expect(result[1].message).toBe('Hello "quoted"');
  expect(expandActions([
    { type: 'define_variables', variable: 'text', value: 'سلام "دنیا"' },
    { type: 'run_integration', integration_id: 'connection', tool_name: 'send_webhook', arguments_json: '{"text":"{{text}}"}' },
  ])[0].arguments_json).toBe(JSON.stringify({ text: 'سلام "دنیا"' }));
  expect(() => expandActions([{ type: 'insert_content', markdown: '{{missing}}' }])).toThrow('undefinedVariable');
});

it('rejects invalid cells, missing fields and unsafe URLs', () => {
  expect(validAction({ type: 'add_page', database_id: 'db', cells_json: '[]' })).toBe(false);
  expect(validAction({ type: 'show_confirmation', message: '' })).toBe(false);
  expect(safeButtonUrl('javascript:alert(1)')).toBeUndefined();
  expect(safeButtonUrl('https://user:pass@example.com')).toBeUndefined();
  expect(safeButtonUrl('https://example.com')).toBe('https://example.com/');
  expect(validAction({ type: 'send_email', connection_id: 'mail', to: 'a@example.com', subject: 'سلام', message: 'متن' })).toBe(true);
  expect(validAction({ type: 'send_email', connection_id: 'mail', to: 'a@example.com', subject: 'x\nBcc: other', message: 'متن' })).toBe(false);
});

it('expands formulas, row properties and created-page references without injecting JSON', () => {
  const formula = jest.fn((expression: string) => expression === '"7" * 2' ? '14' : '');
  const property = jest.fn((id: string) => id === 'price' ? '7' : '');
  const actions = expandActions([
    { type: 'define_variables', variable: 'total', mode: 'formula', value: '{{property:price}} * 2' },
    { type: 'add_page', database_id: 'db', cells_json: '{"title":"{{total}}"}' },
    { type: 'open_page', page_id: '{{created_page_id}}' },
    { type: 'open_url', url: '{{created_page_url}}' },
  ], {}, { formula, property });
  expect(formula).toHaveBeenCalledWith('"7" * 2');
  expect(JSON.parse(actions[0].cells_json)).toEqual({ title: '14' });
  expect(actions[1].page_id).toBe('00000000-0000-4000-8000-000000000001');
  expect(actions[2].url).toBe('https://example.invalid/created');
  expect(() => expandActions([{ type: 'define_variables', variable: 'v', mode: 'formula', value: '1' }])).toThrow('invalidFormula');
});

it('validates new positions, filters and dynamic destinations', () => {
  expect(validAction({ type: 'insert_content', markdown: 'text', position: 'top' })).toBe(true);
  expect(validAction({ type: 'insert_content', markdown: 'text', position: 'anywhere' })).toBe(false);
  const action = { type: 'edit_pages' as const, database_id: 'db', mode: 'filter', cells_json: '{"status":"done"}' };
  expect(validAction({ ...action, filter_json: '{"operator":"and","conditions":[]}' })).toBe(false);
  expect(validAction({ ...action, filter_json: '{"operator":"and","conditions":[{"field_id":"status","operator":"equals","value":"ready"}]}' })).toBe(true);
  expect(validAction({ type: 'send_webhook', url: '{{endpoint}}', headers_json: '{}' })).toBe(true);
  expect(() => expandActions([{ type: 'define_variables', variable: 'endpoint', value: 'http://example.com' },
    { type: 'send_webhook', url: '{{endpoint}}', headers_json: '{}' }])).toThrow('invalidAction');
  expect(expandActions([{ type: 'define_variables', variable: 'recipient', value: 'a@example.com' },
    { type: 'send_email', connection_id: 'mail', to: '{{recipient}}', subject: 'hi', message: 'hello' }])[0].to).toBe('a@example.com');
});

it('preserves numeric and boolean formula results in cell values and later formulas', () => {
  const formula = jest.fn((expression: string) => expression === '7 * 2' ? 14 : expression === '14 > 3');
  const result = expandActions([
    { type: 'define_variables', variable: 'total', mode: 'formula', value: '{{property:price}} * 2' },
    { type: 'define_variables', variable: 'ready', mode: 'formula', value: '{{total}} > 3' },
    { type: 'add_page', database_id: 'db', cells_json: '{"amount":"{{total}}","ready":"{{ready}}"}' },
  ], {}, { formula, property: () => '7', propertyValue: () => 7 });
  expect(formula.mock.calls).toEqual([['7 * 2'], ['14 > 3']]);
  expect(JSON.parse(result[0].cells_json)).toEqual({ amount: 14, ready: true });
});
