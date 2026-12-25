import {
  clearCustomViewDraftKey,
  customViewOperationKey,
  getOrCreateCustomViewDraftKey,
} from '../worker-view-drafts';

function memoryStorage() {
  const values = new Map<string, string>();

  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

describe('custom view draft identity', () => {
  it('resumes one pending draft per database and separates another database', () => {
    const storage = memoryStorage();
    const first = getOrCreateCustomViewDraftKey('workspace', 'page', 'database-a', storage);

    expect(first).toMatch(/^view:new:[0-9a-f-]{36}$/i);
    expect(getOrCreateCustomViewDraftKey('workspace', 'page', 'database-a', storage)).toBe(first);
    expect(getOrCreateCustomViewDraftKey('workspace', 'page', 'database-b', storage)).not.toBe(first);
  });

  it('clears only the pending draft that completed installation', () => {
    const storage = memoryStorage();
    const scope = ['workspace', 'page', 'database'] as const;
    const first = getOrCreateCustomViewDraftKey(...scope, storage);
    const storageKey = [...storage.values.keys()][0];
    const newer = 'view:new:00000000-0000-4000-8000-000000000001';

    storage.setItem(storageKey, newer);
    clearCustomViewDraftKey(...scope, first, storage);
    expect(getOrCreateCustomViewDraftKey(...scope, storage)).toBe(newer);

    clearCustomViewDraftKey(...scope, newer, storage);
    expect(getOrCreateCustomViewDraftKey(...scope, storage)).not.toBe(newer);
  });

  it('uses stable, scoped publish and install retry keys', () => {
    const input = ['workspace', 'user', 'page', 'view:new:identity'] as const;
    const publish = customViewOperationKey(...input, 'publish', '{"name":"Customers"}');

    expect(customViewOperationKey(...input, 'publish', '{"name":"Customers"}')).toBe(publish);
    expect(customViewOperationKey(...input, 'instance', '{"name":"Customers"}')).not.toBe(publish);
    expect(customViewOperationKey('workspace', 'another-user', 'page', input[3], 'publish', '{"name":"Customers"}'))
      .not.toBe(publish);
    expect(customViewOperationKey(...input, 'publish', '{"name":"Tasks"}')).not.toBe(publish);
  });
});
