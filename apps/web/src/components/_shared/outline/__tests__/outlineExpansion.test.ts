import { getOutlineExpands, outlineExpansionKey, setOutlineExpands } from '../utils';

describe('outline expansion preferences', () => {
  beforeEach(() => localStorage.clear());

  it('isolates workspaces, accounts and the shared outline', () => {
    const first = outlineExpansionKey('a', 'workspace');
    const second = outlineExpansionKey('b', 'workspace');
    const third = outlineExpansionKey('a', 'other');
    setOutlineExpands('shared-page', true);
    setOutlineExpands('page-a', true, first);
    setOutlineExpands('page-b', true, second);
    setOutlineExpands('page-c', true, third);
    expect(getOutlineExpands(first)).toEqual({ 'page-a': true });
    expect(getOutlineExpands(second)).toEqual({ 'page-b': true });
    expect(getOutlineExpands(third)).toEqual({ 'page-c': true });
    expect(getOutlineExpands()).toEqual({ 'shared-page': true });
    setOutlineExpands('page-a', false, first);
    expect(getOutlineExpands(first)).toEqual({});
    expect(getOutlineExpands(second)).toEqual({ 'page-b': true });
  });

  it('recovers malformed values without importing another scope', () => {
    const key = outlineExpansionKey('a', 'workspace');
    localStorage.setItem(key, 'null');
    expect(getOutlineExpands(key)).toEqual({});
    localStorage.setItem(key, '{"ok":true,"false":false,"bad":"true","__proto__":true}');
    expect(getOutlineExpands(key)).toEqual({ ok: true });
    setOutlineExpands('next', true, key);
    expect(getOutlineExpands(key)).toEqual({ ok: true, next: true });
  });
});
