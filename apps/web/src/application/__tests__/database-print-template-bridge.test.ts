import { isTrustedPrintEditorMessage, readDatabasePrintTemplate } from '../database-print-template-bridge';

describe('print editor bridge', () => {
  it('accepts messages only from the same-origin editor frame', () => {
    const frame = window;
    const otherSource = {} as MessageEventSource;

    expect(isTrustedPrintEditorMessage({ origin: 'https://appflowy.test', source: frame }, frame, 'https://appflowy.test')).toBe(true);
    expect(isTrustedPrintEditorMessage({ origin: 'https://attacker.test', source: frame }, frame, 'https://appflowy.test')).toBe(false);
    expect(isTrustedPrintEditorMessage({ origin: 'https://appflowy.test', source: otherSource }, frame, 'https://appflowy.test')).toBe(false);
  });

  it('accepts only template payloads with a schema list', () => {
    const template = { basePdf: 'data:application/pdf;base64,', schemas: [] };

    expect(readDatabasePrintTemplate(template)).toEqual(template);
    expect(readDatabasePrintTemplate({ ...template, schemas: 'invalid' })).toBeNull();
    expect(readDatabasePrintTemplate(null)).toBeNull();
  });
});
