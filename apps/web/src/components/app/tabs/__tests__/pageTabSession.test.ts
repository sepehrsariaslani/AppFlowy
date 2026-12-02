import { activePageTab, addPageTab, closePageTab, currentTabRoute, decodeTabSession, discardPageFromSession,
  emptyTabSession, observePageRoute, pageTabHref, pageTabSessionKey, pinPageTab,
  reopenPageTab, routeFromLocation, selectPageTab, setPageTabCursor } from '../pageTabSession';

const workspace = '00000000-0000-4000-8000-000000000001';
const a = { viewId: '00000000-0000-4000-8000-000000000002' };
const b = { viewId: '00000000-0000-4000-8000-000000000003', databaseViewId: '00000000-0000-4000-8000-000000000004' };
const c = { viewId: '00000000-0000-4000-8000-000000000005' };

describe('page tab session', () => {
  it('scopes storage by account and workspace and rejects malformed/external routes', () => {
    expect(pageTabSessionKey('a', workspace)).not.toBe(pageTabSessionKey('b', workspace));
    expect(pageTabSessionKey('a', workspace)).not.toBe(pageTabSessionKey('a', 'other'));
    expect(routeFromLocation(workspace, '/app/other/' + a.viewId, '')).toBeUndefined();
    expect(routeFromLocation(workspace, '/app/' + workspace + '/not-a-uuid', '')).toBeUndefined();
    expect(routeFromLocation(workspace, pageTabHref(workspace, b).split('?')[0], '?v=' + b.databaseViewId + '&action=import')).toEqual(b);
    expect(decodeTabSession('{').tabs).toEqual([]);
  });

  it('keeps histories separate and truncates forward history on new navigation', () => {
    let state = addPageTab(emptyTabSession(), 'a', a);
    state = observePageRoute(state, b, 'unused');
    state = addPageTab(state, 'b', c);
    state = observePageRoute(state, a, 'unused');
    state = setPageTabCursor(state, 'a', 0);
    expect(currentTabRoute(activePageTab(state))).toEqual(a);
    state = observePageRoute(state, c, 'unused');
    expect(activePageTab(state)?.history).toEqual([a, c]);
    expect(state.tabs.find((tab) => tab.id === 'b')?.history).toEqual([c, a]);
  });

  it('persists pins, closed tabs and active identity without page metadata', () => {
    let state = addPageTab(addPageTab(emptyTabSession(), 'a', a), 'b', b);
    state = pinPageTab(state, 'b');
    expect(state.tabs.map((tab) => tab.id)).toEqual(['b', 'a']);
    state = closePageTab(state, 'b');
    state = decodeTabSession(JSON.stringify(state));
    expect(state.activeId).toBe('a');
    state = reopenPageTab(state);
    expect(state.activeId).toBe('b');
    expect(activePageTab(state)?.pinned).toBe(true);
    expect(currentTabRoute(activePageTab(state))).toEqual(b);
  });

  it('uses browser POP marker and existing history without duplicating entries', () => {
    let state = addPageTab(emptyTabSession(), 'a', a);
    state = observePageRoute(state, b, 'unused');
    state = addPageTab(state, 'b', c);
    state = observePageRoute(state, a, 'unused', 'a', true);
    expect(state.activeId).toBe('a');
    expect(activePageTab(state)?.history).toEqual([a, b]);
    expect(activePageTab(state)?.cursor).toBe(0);
    state = observePageRoute(state, c, 'unused', undefined, true);
    expect(state.activeId).toBe('b');
  });

  it('does not close the final usable tab and repairs duplicate IDs', () => {
    const state = addPageTab(emptyTabSession(), 'a', a);
    expect(closePageTab(state, 'a')).toBe(state);
    const duplicate = { ...state, tabs: [...state.tabs, ...state.tabs], activeId: 'unknown' };
    expect(decodeTabSession(JSON.stringify(duplicate)).tabs).toHaveLength(1);
    expect(decodeTabSession(JSON.stringify(duplicate)).activeId).toBe('a');
  });

  it('removes confirmed inaccessible pages from open and closed history', () => {
    let state = addPageTab(emptyTabSession(), 'a', a);
    state = observePageRoute(state, b, 'unused');
    state = addPageTab(state, 'b', a);
    state = closePageTab(state, 'b');
    state = discardPageFromSession(state, a.viewId);
    expect(state.closed).toEqual([]);
    expect(activePageTab(state)?.history).toEqual([b]);
    state = discardPageFromSession(state, b.databaseViewId!);
    expect(currentTabRoute(activePageTab(state))).toEqual({ viewId: b.viewId });
    expect(selectPageTab(state, 'unknown')).toBe(state);
  });
});
