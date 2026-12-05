import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import * as Y from 'yjs';

import { DatabaseViewLayout, ViewLayout, YDatabaseView, YjsDatabaseKey } from '@/application/types';
import { DatabaseTabItem } from '@/components/database/components/tabs/DatabaseTabItem';
import { desktopViewAppearanceKey, mobileViewAppearanceKey } from '../mobile-view-appearance';
import { Tabs, TabsList } from '@/components/ui/tabs';

let mockSuppressClick = false;

jest.mock('@/components/_shared/reorder/useReorderableItem', () => ({
  useReorderableItem: () => ({
    dragState: { type: 'idle' },
    shouldSuppressClick: () => mockSuppressClick,
  }),
}));

jest.mock('@/components/_shared/view-icon/PageIcon', () => ({ view }: { view: { layout: number } }) => (
  <span data-testid='database-tab-icon-layout'>{view.layout}</span>
));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('../useCopyDatabaseViewLink', () => ({
  useCopyDatabaseViewLink: () => ({ canCopyViewLink: false }),
}));

const viewId = 'database-view-id';

describe('DatabaseTabItem', () => {
  it('uses the List name and icon for a List view', () => {
    const doc = new Y.Doc();
    const view = doc.getMap('view') as YDatabaseView;

    view.set(YjsDatabaseKey.name, '');
    view.set(YjsDatabaseKey.layout, DatabaseViewLayout.List);

    render(
      <Tabs value={viewId}>
        <TabsList>
          <DatabaseTabItem
            databasePageId={viewId}
            menuViewId={null}
            onOpenDeleteModal={jest.fn()}
            onOpenRenameModal={jest.fn()}
            onSetMenuViewId={jest.fn()}
            readOnly={false}
            setTabRef={jest.fn()}
            view={view}
            viewId={viewId}
            visibleViewIds={[viewId]}
          />
        </TabsList>
      </Tabs>
    );

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('List');
    expect(screen.getByTestId('database-tab-icon-layout').textContent).toBe(String(ViewLayout.List));
  });
  it('uses the Gallery name and icon for a Gallery view', () => {
    const doc = new Y.Doc();
    const view = doc.getMap('view') as YDatabaseView;

    view.set(YjsDatabaseKey.name, '');
    view.set(YjsDatabaseKey.layout, DatabaseViewLayout.Gallery);

    render(
      <Tabs value={viewId}>
        <TabsList>
          <DatabaseTabItem
            databasePageId={viewId}
            menuViewId={null}
            onOpenDeleteModal={jest.fn()}
            onOpenRenameModal={jest.fn()}
            onSetMenuViewId={jest.fn()}
            readOnly={false}
            setTabRef={jest.fn()}
            view={view}
            viewId={viewId}
            visibleViewIds={[viewId]}
          />
        </TabsList>
      </Tabs>
    );

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('Gallery');
    expect(screen.getByTestId('database-tab-icon-layout').textContent).toBe(String(ViewLayout.Gallery));
  });

  it('uses the Feed name and icon for a Feed view', () => {
    const doc = new Y.Doc();
    const view = doc.getMap('view') as YDatabaseView;

    view.set(YjsDatabaseKey.name, '');
    view.set(YjsDatabaseKey.layout, DatabaseViewLayout.Feed);

    render(
      <Tabs value={viewId}>
        <TabsList>
          <DatabaseTabItem
            databasePageId={viewId}
            menuViewId={null}
            onOpenDeleteModal={jest.fn()}
            onOpenRenameModal={jest.fn()}
            onSetMenuViewId={jest.fn()}
            readOnly={false}
            setTabRef={jest.fn()}
            view={view}
            viewId={viewId}
            visibleViewIds={[viewId]}
          />
        </TabsList>
      </Tabs>
    );

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('Feed');
    expect(screen.getByTestId('database-tab-icon-layout').textContent).toBe(String(ViewLayout.Feed));
  });

  it('uses the Dashboard name and icon for a Dashboard view', () => {
    const doc = new Y.Doc();
    const view = doc.getMap('view') as YDatabaseView;

    view.set(YjsDatabaseKey.name, '');
    view.set(YjsDatabaseKey.layout, DatabaseViewLayout.Dashboard);

    render(
      <Tabs value={viewId}>
        <TabsList>
          <DatabaseTabItem
            databasePageId={viewId}
            menuViewId={null}
            onOpenDeleteModal={jest.fn()}
            onOpenRenameModal={jest.fn()}
            onSetMenuViewId={jest.fn()}
            readOnly={false}
            setTabRef={jest.fn()}
            view={view}
            viewId={viewId}
            visibleViewIds={[viewId]}
          />
        </TabsList>
      </Tabs>
    );

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('Dashboard');
    expect(screen.getByTestId('database-tab-icon-layout').textContent).toBe(String(ViewLayout.Dashboard));
  });

  it('uses the desktop Form builder name and Form icon for an unnamed Form view', () => {
    const doc = new Y.Doc();
    const view = doc.getMap('view') as YDatabaseView;

    view.set(YjsDatabaseKey.name, '');
    view.set(YjsDatabaseKey.layout, DatabaseViewLayout.Form);

    render(
      <Tabs value={viewId}>
        <TabsList>
          <DatabaseTabItem
            databasePageId={viewId}
            menuViewId={null}
            onOpenDeleteModal={jest.fn()}
            onOpenRenameModal={jest.fn()}
            onSetMenuViewId={jest.fn()}
            readOnly={false}
            setTabRef={jest.fn()}
            view={view}
            viewId={viewId}
            visibleViewIds={[viewId]}
          />
        </TabsList>
      </Tabs>
    );

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('Form builder');
    expect(screen.getByTestId('database-tab-icon-layout').textContent).toBe(String(ViewLayout.Form));
  });

  it('renders a new database tab whose Yjs layout is BigInt', () => {
    const view = {
      get: jest.fn((key: YjsDatabaseKey) => (key === YjsDatabaseKey.name ? 'Grid' : BigInt(DatabaseViewLayout.Grid))),
      observe: jest.fn(),
      unobserve: jest.fn(),
    } as unknown as YDatabaseView;

    expect(() =>
      render(
        <Tabs value={viewId}>
          <TabsList>
            <DatabaseTabItem
              viewId={viewId}
              view={view}
              databasePageId={viewId}
              menuViewId={null}
              readOnly={false}
              visibleViewIds={[viewId]}
              onSetMenuViewId={jest.fn()}
              onOpenDeleteModal={jest.fn()}
              onOpenRenameModal={jest.fn()}
              setTabRef={jest.fn()}
            />
          </TabsList>
        </Tabs>
      )
    ).not.toThrow();

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('Grid');
  });

  it('prefers the folder/outline name over the collab layout-default name (desktop parity)', () => {
    // Desktop creates database views with the layout name ("Grid") in the
    // database collab and never updates it on rename — the folder view holds
    // the user-visible name ("kkk").
    const doc = new Y.Doc();
    const view = doc.getMap('view') as YDatabaseView;

    view.set(YjsDatabaseKey.name, 'Grid');
    view.set(YjsDatabaseKey.layout, DatabaseViewLayout.Grid);

    render(
      <Tabs value={viewId}>
        <TabsList>
          <DatabaseTabItem
            viewId={viewId}
            view={view}
            databasePageId={viewId}
            nameOverride='kkk'
            menuViewId={null}
            readOnly={false}
            visibleViewIds={[viewId]}
            onSetMenuViewId={jest.fn()}
            onOpenDeleteModal={jest.fn()}
            onOpenRenameModal={jest.fn()}
            setTabRef={jest.fn()}
          />
        </TabsList>
      </Tabs>
    );

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('kkk');
  });

  it('rerenders when the mutable Yjs view name changes', () => {
    const doc = new Y.Doc();
    const view = doc.getMap('view') as YDatabaseView;

    view.set(YjsDatabaseKey.name, 'Grid');
    view.set(YjsDatabaseKey.layout, DatabaseViewLayout.Grid);

    render(
      <Tabs value={viewId}>
        <TabsList>
          <DatabaseTabItem
            viewId={viewId}
            view={view}
            databasePageId={viewId}
            menuViewId={null}
            readOnly={false}
            visibleViewIds={[viewId]}
            onSetMenuViewId={jest.fn()}
            onOpenDeleteModal={jest.fn()}
            onOpenRenameModal={jest.fn()}
            setTabRef={jest.fn()}
          />
        </TabsList>
      </Tabs>
    );

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('Grid');

    act(() => {
      view.set(YjsDatabaseKey.name, 'Synced Board');
    });

    expect(screen.getByTestId(`view-tab-${viewId}`).textContent).toContain('Synced Board');
  });
});

describe('personal desktop tab appearance', () => {
  afterEach(() => localStorage.clear());

  it('uses the keyboard menu, affects only one tab, and remembers the choice after remount', async () => {
    const doc = new Y.Doc();
    const task = doc.getMap('task') as YDatabaseView;
    const sprint = doc.getMap('sprint') as YDatabaseView;
    task.set(YjsDatabaseKey.name, 'کارهای من');
    sprint.set(YjsDatabaseKey.name, 'اسپرینت');
    task.set(YjsDatabaseKey.layout, DatabaseViewLayout.Grid);
    sprint.set(YjsDatabaseKey.layout, DatabaseViewLayout.Board);

    const Harness = ({ account, readOnly = false }: { account: string; readOnly?: boolean }) => {
      const [open, setOpen] = useState<string | null>(null);
      const scope = mobileViewAppearanceKey(account, 'workspace', 'database');
      return (
        <Tabs value='task' dir='rtl'>
          <TabsList>
            {([['task', task], ['sprint', sprint]] as const).map(([id, view]) => (
              <DatabaseTabItem key={id} viewId={id} view={view} databasePageId='database'
                menuViewId={open} onSetMenuViewId={setOpen} readOnly={readOnly}
                onOpenDeleteModal={jest.fn()} onOpenRenameModal={jest.fn()} setTabRef={jest.fn()}
                visibleViewIds={['task', 'sprint']}
                appearanceKey={scope && desktopViewAppearanceKey(scope, id)}
              />
            ))}
          </TabsList>
        </Tabs>
      );
    };

    const { unmount } = render(<Harness account='one' readOnly />);
    const tab = screen.getByRole('tab', { name: 'کارهای من' });
    fireEvent.keyDown(tab, { key: 'F10', shiftKey: true });
    const appearance = await screen.findByRole('menuitem', { name: 'databaseMobileAppearance.action' });
    expect(screen.queryByTestId('database-view-action-delete')).toBeNull();
    fireEvent.keyDown(appearance, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemradio', { name: 'databaseMobileAppearance.icon' }));
    expect(screen.getByRole('tab', { name: 'کارهای من' }).textContent).not.toContain('کارهای من');
    expect(screen.getByRole('tab', { name: 'اسپرینت' }).textContent).toContain('اسپرینت');
    expect(task.get(YjsDatabaseKey.name)).toBe('کارهای من');

    unmount();
    const persisted = render(<Harness account='one' />);
    expect(screen.getByRole('tab', { name: 'کارهای من' }).textContent).not.toContain('کارهای من');
    persisted.rerender(<Harness account='other' />);
    expect(screen.getByRole('tab', { name: 'کارهای من' }).textContent).toContain('کارهای من');
  });
});

describe('primary click on an active desktop view', () => {
  afterEach(() => { mockSuppressClick = false; });

  it('switches before opening and never opens after a drag or modified click', async () => {
    const doc = new Y.Doc();
    const first = doc.getMap('first') as YDatabaseView;
    const second = doc.getMap('second') as YDatabaseView;
    first.set(YjsDatabaseKey.name, 'جدول');
    second.set(YjsDatabaseKey.name, 'برد');

    function Harness() {
      const [active, setActive] = useState('first');
      const [menu, setMenu] = useState<string | null>(null);
      return (
        <Tabs value={active} onValueChange={setActive} dir='rtl'>
          <TabsList>
            {([['first', first], ['second', second]] as const).map(([id, view]) => (
              <DatabaseTabItem key={id} viewId={id} view={view} databasePageId='database'
                menuViewId={menu} onSetMenuViewId={setMenu} readOnly={false}
                onOpenDeleteModal={jest.fn()} onOpenRenameModal={jest.fn()} setTabRef={jest.fn()}
                visibleViewIds={['first', 'second']}
                appearanceKey={desktopViewAppearanceKey('scoped-test', id)}
              />
            ))}
          </TabsList>
        </Tabs>
      );
    }

    render(<Harness />);
    const board = screen.getByRole('tab', { name: 'برد' });
    fireEvent.mouseDown(board, { button: 0 });
    expect(board.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(board, { detail: 1 });
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.mouseDown(board, { button: 0, ctrlKey: true });
    fireEvent.click(board, { detail: 1, ctrlKey: true });
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.mouseDown(board, { button: 0 });
    mockSuppressClick = true;
    fireEvent.click(board, { detail: 1 });
    expect(screen.queryByRole('menu')).toBeNull();

    mockSuppressClick = false;
    fireEvent.mouseDown(board, { button: 0 });
    fireEvent.click(board, { detail: 1 });
    expect(await screen.findByRole('menuitem', { name: 'button.rename' })).toBeTruthy();
    expect(board.getAttribute('aria-expanded')).toBe('true');
  });
});
