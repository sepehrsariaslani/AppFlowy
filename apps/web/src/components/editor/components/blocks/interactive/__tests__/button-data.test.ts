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
