import { PRINT_ASSET_LIMIT, readPrintAssets, writePrintAssets } from '../print-assets';

describe('print asset storage', () => {
  it('scopes assets by key and accepts only bounded embedded PNG/JPEG images', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
    const asset = { id: 'one', name: 'لوگو', data: 'data:image/png;base64,YQ==' };

    expect(writePrintAssets(storage, 'account-a:database', [asset])).toBe(true);
    expect(readPrintAssets(storage, 'account-a:database')).toEqual([asset]);
    expect(readPrintAssets(storage, 'account-b:database')).toEqual([]);
    data.set('invalid', JSON.stringify([{ ...asset, data: 'https://example.com/image.png' }, { ...asset, data: 'data:image/svg+xml;base64,YQ==' }]));
    expect(readPrintAssets(storage, 'invalid')).toEqual([]);
    expect(writePrintAssets(storage, 'overflow', Array.from({ length: PRINT_ASSET_LIMIT + 1 }, () => asset))).toBe(false);
  });

  it('handles unavailable browser storage', () => {
    expect(readPrintAssets({ getItem: () => { throw new Error('denied'); } }, 'key')).toEqual([]);
    expect(writePrintAssets({ setItem: () => { throw new Error('quota'); } }, 'key', [])).toBe(false);
  });
});
