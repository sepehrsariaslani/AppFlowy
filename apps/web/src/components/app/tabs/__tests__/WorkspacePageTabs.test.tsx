import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';

import { ERROR_CODE } from '@/application/constants';
import { ViewService } from '@/application/services/domains';
import { CollabObjectPermission, View, ViewLayout } from '@/application/types';
import { AppNavigationContext } from '@/components/app/contexts/AppNavigationContext';
import { AppOutlineContext } from '@/components/app/contexts/AppOutlineContext';
import { AuthInternalContext, AuthInternalContextType } from '@/components/app/contexts/AuthInternalContext';

import { addPageTab, emptyTabSession, observePageRoute, readTabSession, writeTabSession } from '../pageTabSession';
import { WorkspacePageTabs } from '../WorkspacePageTabs';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'rtl' } }) }));
jest.mock('@/application/services/domains', () => ({ ViewService: { refresh: jest.fn() } }));
jest.mock('@/components/_shared/notify', () => ({ notify: { error: jest.fn() } }));

const workspace = '00000000-0000-4000-8000-000000000001';
const account = 'account-a';
const first = '00000000-0000-4000-8000-000000000002';
const second = '00000000-0000-4000-8000-000000000003';
const third = '00000000-0000-4000-8000-000000000004';
const href = (id: string) => `/app/${workspace}/${id}`;
const view = (view_id: string, name: string): View => ({
  view_id, name, workspace_id: workspace, layout: ViewLayout.Document,
  icon: null, extra: null, children: [], is_published: false, is_private: false,
});
const outline = [view(first, 'First'), view(second, 'Second'), view(third, 'Third')];
const permission = { can_read: true } as CollabObjectPermission;
const auth = { isAuthenticated: true, currentWorkspaceId: workspace,
  userWorkspaceInfo: { userId: account, selectedWorkspace: { id: workspace }, workspaces: [] },
  onChangeWorkspace: jest.fn(),
} as unknown as AuthInternalContextType;

function Fixture() {
  const location = useLocation();
  const navigate = useNavigate();
  const id = location.pathname.split('/')[3];

  return (
    <AuthInternalContext.Provider value={auth}>
      <AppOutlineContext.Provider value={{ outline }}>
        <AppNavigationContext.Provider value={{ viewId: id, objectPermissions: { [id]: permission } }}>
          <WorkspacePageTabs />
          <button type='button' onClick={() => navigate(href(third))}>Choose third</button>
          <div data-testid='route'>{location.pathname}</div>
        </AppNavigationContext.Provider>
      </AppOutlineContext.Provider>
    </AuthInternalContext.Provider>
  );
}

function setup() {
  writeTabSession(account, workspace, addPageTab(addPageTab(emptyTabSession(),
    'second', { viewId: second }), 'first', { viewId: first }));
  return render(<MemoryRouter initialEntries={[href(first)]}><Fixture /></MemoryRouter>);
}

describe('workspace page tabs', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    (ViewService.refresh as jest.Mock).mockImplementation(async (_workspaceId: string, id: string) =>
      outline.find((item) => item.view_id === id));
  });

  afterEach(() => localStorage.clear());

  it('switches real routes, records history in the selected tab, and goes back independently', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Second' }));
    await waitFor(() => expect(screen.getByTestId('route').textContent).toBe(href(second)));
    fireEvent.click(screen.getByRole('button', { name: 'Choose third' }));
    await waitFor(() => expect(readTabSession(account, workspace)?.tabs.find((tab) => tab.id === 'second')?.history)
      .toEqual([{ viewId: second }, { viewId: third }]));
    fireEvent.click(screen.getByRole('button', { name: 'pageTabs.back' }));
    await waitFor(() => expect(screen.getByTestId('route').textContent).toBe(href(second)));
    expect(readTabSession(account, workspace)?.tabs.find((tab) => tab.id === 'first')?.history).toEqual([{ viewId: first }]);
  });

  it('reorders focused tabs with logical RTL shortcuts and persists without navigation', async () => {
    setup();
    const firstTab = screen.getByRole('button', { name: 'First' });
    firstTab.focus();
    fireEvent.keyDown(firstTab, { key: 'ArrowRight', altKey: true, shiftKey: true });
    await waitFor(() => expect(readTabSession(account, workspace)?.tabs.map((tab) => tab.id)).toEqual(['first', 'second']));
    expect(screen.getByTestId('route').textContent).toBe(href(first));
    expect(readTabSession(account, workspace)?.activeId).toBe('first');
    expect(ViewService.refresh).not.toHaveBeenCalled();
    fireEvent.keyDown(firstTab, { key: 'ArrowLeft', altKey: true, shiftKey: true });
    await waitFor(() => expect(readTabSession(account, workspace)?.tabs.map((tab) => tab.id)).toEqual(['second', 'first']));
  });

  it('does not navigate on a delayed tab lookup after a different page is chosen', async () => {
    let resolve!: (value: View) => void;
    const pending = new Promise<View>((done) => { resolve = done; });
    (ViewService.refresh as jest.Mock).mockReturnValueOnce(pending);
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Second' }));
    await waitFor(() => expect(ViewService.refresh).toHaveBeenCalledWith(workspace, second));
    fireEvent.click(screen.getByRole('button', { name: 'Choose third' }));
    await waitFor(() => expect(screen.getByTestId('route').textContent).toBe(href(third)));
    await act(async () => { resolve(outline[1]); await pending; });
    expect(screen.getByTestId('route').textContent).toBe(href(third));
    expect(readTabSession(account, workspace)?.activeId).toBe('first');
  });

  it('skips a forbidden previous page and navigates to the next valid history entry', async () => {
    let state = addPageTab(emptyTabSession(), 'first', { viewId: first });
    state = observePageRoute(state, { viewId: second }, 'unused');
    state = observePageRoute(state, { viewId: third }, 'unused');
    writeTabSession(account, workspace, state);
    (ViewService.refresh as jest.Mock).mockRejectedValueOnce({
      code: ERROR_CODE.NOT_HAS_PERMISSION, sourceDomain: 'appflowy.server',
    });
    render(<MemoryRouter initialEntries={[href(third)]}><Fixture /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'pageTabs.back' }));
    await waitFor(() => expect(screen.getByTestId('route').textContent).toBe(href(first)));
    expect(ViewService.refresh).toHaveBeenNthCalledWith(1, workspace, second);
    expect(ViewService.refresh).toHaveBeenNthCalledWith(2, workspace, first);
    expect(readTabSession(account, workspace)?.tabs[0]?.history).toEqual([{ viewId: first }, { viewId: third }]);
    expect(readTabSession(account, workspace)?.tabs[0]?.cursor).toBe(0);
  });

  it('preserves the current route and history when a retry fails transiently', async () => {
    let state = addPageTab(emptyTabSession(), 'first', { viewId: first });
    state = observePageRoute(state, { viewId: second }, 'unused');
    state = observePageRoute(state, { viewId: third }, 'unused');
    writeTabSession(account, workspace, state);
    (ViewService.refresh as jest.Mock)
      .mockRejectedValueOnce({ code: ERROR_CODE.NOT_HAS_PERMISSION, sourceDomain: 'appflowy.server' })
      .mockRejectedValueOnce(new Error('offline'));
    render(<MemoryRouter initialEntries={[href(third)]}><Fixture /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'pageTabs.back' }));
    await waitFor(() => expect(readTabSession(account, workspace)?.tabs[0]?.history)
      .toEqual([{ viewId: first }, { viewId: third }]));
    expect(screen.getByTestId('route').textContent).toBe(href(third));
    expect(readTabSession(account, workspace)?.tabs[0]?.cursor).toBe(1);
  });

  it('removes a forbidden saved destination without replacing the current route', async () => {
    (ViewService.refresh as jest.Mock).mockRejectedValueOnce({
      code: ERROR_CODE.NOT_HAS_PERMISSION, sourceDomain: 'appflowy.server',
    });
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Second' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Second' })).toBeNull());
    expect(screen.getByTestId('route').textContent).toBe(href(first));
    expect(readTabSession(account, workspace)?.tabs.map((tab) => tab.id)).toEqual(['first']);
  });
});
