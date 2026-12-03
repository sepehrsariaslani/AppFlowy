import { normalizeAppRouteId } from '@/utils/url';

export type TabRoute = { viewId: string; databaseViewId?: string };
export type PageTab = { id: string; pinned: boolean; history: TabRoute[]; cursor: number };
export type PageTabSession = { version: 1; tabs: PageTab[]; activeId: string | null; closed: PageTab[] };

export const MAX_PAGE_TABS = 50;
export const PAGE_TAB_STATE_KEY = 'workspacePageTabId';
const MAX_HISTORY = 100;
const MAX_CLOSED = 30;
const MAX_RAW_LENGTH = 2_000_000;

export const emptyTabSession = (): PageTabSession => ({ version: 1, tabs: [], activeId: null, closed: [] });
export const currentTabRoute = (tab?: PageTab) => tab?.history[tab.cursor];
export const activePageTab = (session: PageTabSession) => session.tabs.find((tab) => tab.id === session.activeId);
export const sameTabRoute = (a?: TabRoute, b?: TabRoute) =>
  Boolean(a && b && a.viewId === b.viewId && a.databaseViewId === b.databaseViewId);

function decodeRoute(value: unknown): TabRoute | undefined {
  if (!value || typeof value !== 'object') return;
  const raw = value as Partial<TabRoute>;
  const viewId = typeof raw.viewId === 'string' ? normalizeAppRouteId(raw.viewId) : undefined;
  if (!viewId) return;
  const databaseViewId = typeof raw.databaseViewId === 'string' ? normalizeAppRouteId(raw.databaseViewId) : undefined;
  return { viewId, ...(databaseViewId && databaseViewId !== viewId ? { databaseViewId } : {}) };
}

export function routeFromLocation(workspaceId: string, pathname: string, search: string): TabRoute | undefined {
  const match = /^\/app\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  if (!match || match[1] !== workspaceId) return;
  return decodeRoute({ viewId: match[2], databaseViewId: new URLSearchParams(search).get('v') });
}

export function pageTabHref(workspaceId: string, route: TabRoute): string {
  return `/app/${workspaceId}/${route.viewId}${route.databaseViewId ? '?v=' + encodeURIComponent(route.databaseViewId) : ''}`;
}

function pinnedFirst(tabs: PageTab[]) {
  return [...tabs.filter((tab) => tab.pinned), ...tabs.filter((tab) => !tab.pinned)];
}

function decodeTabs(value: unknown, limit: number, used: Set<string>): PageTab[] {
  if (!Array.isArray(value)) return [];
  const result: PageTab[] = [];
  for (const raw of value.slice(0, limit)) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(raw.id) || used.has(raw.id) ||
      !Array.isArray(raw.history) || !Number.isInteger(raw.cursor)) continue;
    const history: TabRoute[] = [];
    let cursor = -1;
    if (raw.cursor < 0 || raw.cursor >= raw.history.length) continue;
    const offset = Math.max(0, Math.min(raw.cursor, raw.history.length - MAX_HISTORY));
    const entries = raw.history.slice(offset, offset + MAX_HISTORY);
    entries.forEach((value: unknown, index: number) => {
      const route = decodeRoute(value);
      if (!route) return;
      if (!sameTabRoute(route, history[history.length - 1])) history.push(route);
      if (index + offset <= raw.cursor) cursor = history.length - 1;
    });
    if (!history.length || cursor < 0) continue;
    used.add(raw.id);
    result.push({ id: raw.id, pinned: raw.pinned === true, history, cursor });
  }
  return result;
}

export function decodeTabSession(raw: string | null): PageTabSession {
  if (!raw || raw.length > MAX_RAW_LENGTH) return emptyTabSession();
  try {
    const value = JSON.parse(raw);
    if (!value || value.version !== 1) return emptyTabSession();
    const used = new Set<string>();
    const tabs = pinnedFirst(decodeTabs(value.tabs, MAX_PAGE_TABS, used));
    const closed = decodeTabs(value.closed, MAX_CLOSED, used);
    const activeId = tabs.some((tab) => tab.id === value.activeId) ? value.activeId : tabs[0]?.id ?? null;
    return { version: 1, tabs, activeId, closed };
  } catch {
    return emptyTabSession();
  }
}

export function pageTabSessionKey(account: string, workspace: string) {
  return `notion.webTabSession.v1.${encodeURIComponent(account)}.${encodeURIComponent(workspace)}`;
}

export function readTabSession(account: string, workspace: string): PageTabSession | undefined {
  try {
    const raw = localStorage.getItem(pageTabSessionKey(account, workspace));
    return raw === null ? undefined : decodeTabSession(raw);
  } catch {
    return undefined;
  }
}

export function writeTabSession(account: string, workspace: string, session: PageTabSession) {
  try {
    localStorage.setItem(pageTabSessionKey(account, workspace), JSON.stringify(session));
  } catch {
    // Storage is optional; the in-memory session still works.
  }
}

function updateTab(session: PageTabSession, id: string, update: (tab: PageTab) => PageTab): PageTabSession {
  return { ...session, tabs: pinnedFirst(session.tabs.map((tab) => tab.id === id ? update(tab) : tab)) };
}

export function addPageTab(session: PageTabSession, id: string, route: TabRoute): PageTabSession {
  if (session.tabs.length >= MAX_PAGE_TABS || [...session.tabs, ...session.closed].some((tab) => tab.id === id)) return session;
  return { ...session, tabs: [...session.tabs, { id, pinned: false, history: [route], cursor: 0 }], activeId: id };
}

export function selectPageTab(session: PageTabSession, id: string): PageTabSession {
  return session.tabs.some((tab) => tab.id === id) ? { ...session, activeId: id } : session;
}

export function pinPageTab(session: PageTabSession, id: string): PageTabSession {
  return updateTab(session, id, (tab) => ({ ...tab, pinned: !tab.pinned }));
}

/** Move within the pinned or unpinned group without changing the active page or history. */
export function movePageTab(session: PageTabSession, id: string, targetId: string): PageTabSession {
  const from = session.tabs.findIndex((tab) => tab.id === id);
  const to = session.tabs.findIndex((tab) => tab.id === targetId);
  if (from < 0 || to < 0 || from === to || session.tabs[from].pinned !== session.tabs[to].pinned) return session;
  const tabs = [...session.tabs];
  const [moved] = tabs.splice(from, 1);
  tabs.splice(to, 0, moved);
  return { ...session, tabs };
}

export function adjacentPageTabId(session: PageTabSession, id: string, step: -1 | 1): string | undefined {
  const index = session.tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return;
  const target = session.tabs[index + step];
  return target && target.pinned === session.tabs[index].pinned ? target.id : undefined;
}

export function closePageTab(session: PageTabSession, id: string): PageTabSession {
  const index = session.tabs.findIndex((tab) => tab.id === id);
  if (index < 0 || session.tabs.length <= 1) return session;
  const tabs = session.tabs.filter((tab) => tab.id !== id);
  return { ...session, tabs, activeId: session.activeId === id ? tabs[Math.min(index, tabs.length - 1)].id : session.activeId,
    closed: [session.tabs[index], ...session.closed].slice(0, MAX_CLOSED) };
}

export function reopenPageTab(session: PageTabSession): PageTabSession {
  const tab = session.closed[0];
  if (!tab || session.tabs.length >= MAX_PAGE_TABS) return session;
  return { ...session, tabs: pinnedFirst([...session.tabs, tab]), activeId: tab.id, closed: session.closed.slice(1) };
}

export function setPageTabCursor(session: PageTabSession, id: string, cursor: number): PageTabSession {
  const tab = session.tabs.find((item) => item.id === id);
  if (!tab || !Number.isInteger(cursor) || cursor < 0 || cursor >= tab.history.length) return session;
  return updateTab(selectPageTab(session, id), id, (item) => ({ ...item, cursor }));
}

/** Record only an authorized route. Normal navigation updates the active tab;
 * POP can select an existing tab or return to an existing position in its history. */
export function observePageRoute(session: PageTabSession, route: TabRoute, newId: string, marker?: string, pop = false): PageTabSession {
  const marked = session.tabs.find((tab) => tab.id === marker && tab.history.some((entry) => sameTabRoute(entry, route)));
  const active = activePageTab(session);
  const target = marked ?? (pop ? (
    sameTabRoute(currentTabRoute(active), route) ? active :
      session.tabs.find((tab) => sameTabRoute(currentTabRoute(tab), route)) ??
      (active?.history.some((entry) => sameTabRoute(entry, route)) ? active :
        session.tabs.find((tab) => tab.history.some((entry) => sameTabRoute(entry, route))))
  ) : undefined) ?? active;
  if (!target) return addPageTab(session, newId, route);
  if (sameTabRoute(currentTabRoute(target), route)) return session.activeId === target.id ? session : selectPageTab(session, target.id);
  if (pop || marked) {
    const index = target.history.reduce((found, entry, i) =>
      sameTabRoute(entry, route) && (found < 0 || Math.abs(i - target.cursor) < Math.abs(found - target.cursor)) ? i : found, -1);
    if (index >= 0) return setPageTabCursor(session, target.id, index);
  }
  const history = [...target.history.slice(0, target.cursor + 1), route].slice(-MAX_HISTORY);
  return updateTab(selectPageTab(session, target.id), target.id, (tab) => ({ ...tab, history, cursor: history.length - 1 }));
}

/** Remove only server-confirmed deleted/denied destinations, never transient failures. */
export function discardPageFromSession(session: PageTabSession, viewId: string): PageTabSession {
  const clean = (tab: PageTab): PageTab[] => {
    const history: TabRoute[] = [];
    let cursor = -1;
    tab.history.forEach((route, index) => {
      if (route.viewId === viewId) return;
      const next = route.databaseViewId === viewId ? { viewId: route.viewId } : route;
      if (!sameTabRoute(history[history.length - 1], next)) history.push(next);
      if (index <= tab.cursor) cursor = history.length - 1;
    });
    return history.length ? [{ ...tab, history, cursor: Math.max(0, cursor) }] : [];
  };
  const tabs = session.tabs.flatMap(clean);
  const closed = session.closed.flatMap(clean);
  return { ...session, tabs, closed, activeId: tabs.some((tab) => tab.id === session.activeId) ? session.activeId : tabs[0]?.id ?? null };
}
