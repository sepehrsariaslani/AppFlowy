import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdminShell, type AdminShellCopy } from './page';

const copy: AdminShellCopy = {
  brand: 'Hambaft admin',
  management: 'System management',
  dashboard: 'Overview',
  groupCore: 'Management',
  groupPeople: 'Users and workspaces',
  groupOperations: 'Operations',
  groupAccess: 'Access',
  nav: { users: 'Users', health: 'Service health' },
  profile: 'My account',
  userPanel: 'User panel',
  logout: 'Sign out',
  navigationLabel: 'Admin console navigation',
  skipToContent: 'Skip to main content',
  loading: 'Opening section…',
  failed: 'Section could not be opened.',
  directory: {
    actions: 'Actions',
    search: 'Search this page',
    searchHint: 'Search the loaded records.',
    clearSearch: 'Clear search',
    noResults: 'No matching records.',
  },
  templates: {
    title: 'Published templates',
    description: 'Manage published templates.',
    addHint: 'Publish from Hambaft.',
    openApp: 'Open Hambaft',
    name: 'Template name',
    descriptionColumn: 'Description',
    actions: 'Actions',
    search: 'Search templates',
    preview: 'Preview',
    edit: 'Edit details',
    none: 'No templates yet.',
    noResults: 'No matching templates.',
    clearSearch: 'Clear search',
  },
};

const props = {
  assetBase: '/console/assets',
  copy,
  dashboardUrl: '/console/web/admin/home',
  logoutUrl: '../../web-api/logout',
  navItems: [
    { id: 'users', label: 'Users', href: '../../web/components/admin/users' },
    { id: 'health', label: 'Health', href: '../../web/components/admin/health' },
    { id: 'sso', label: 'SSO', href: '../../web/components/admin/sso' },
    { id: 'create-user', label: 'Create user', href: '../../web/components/admin/user/create' },
  ],
  panelHtml: '<section data-console-section="dashboard"><h2>Overview from server</h2><dl><div class="admin-dashboard-metric"><dt>Registered users</dt><dd>18</dd></div></dl></section><section data-console-section="tools"><h2>Services</h2><p>Use your access.</p><ul class="admin-service-list"><li><h3>Database</h3><p>PostgreSQL management</p><a href="/pgadmin">Open pgAdmin</a></li></ul></section>',
  profileUrl: '../../web/components/user/user',
  userEmail: 'admin@example.invalid',
  userPanelUrl: '/console/web/home',
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('admin console shell', () => {
  it('keeps the server-rendered panel and loads real HTMX routes through the Astryx navigation', async () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(<AdminShell {...props} />);

    expect(screen.getByText('Overview from server')).toBeTruthy();
    expect(screen.getByText('Registered users')).toBeTruthy();
    expect(screen.getByText('18')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open pgAdmin' }).getAttribute('href')).toBe('/pgadmin');
    const trigger = document.getElementById('console-legacy-nav-users');
    const requested = vi.fn();
    trigger?.addEventListener('click', requested);
    fireEvent.click(screen.getByRole('button', { name: 'Users' }));

    expect(requested).toHaveBeenCalledOnce();
    expect(trigger?.getAttribute('hx-get')).toBe('../../web/components/admin/users');
    expect(trigger?.getAttribute('hx-target')).toBe('#sidebar-content');
    await waitFor(() => expect(process).toHaveBeenCalledWith(document.getElementById('console-legacy-nav')));
  });

  it('selects the section that HTMX actually placed in the panel', async () => {
    render(<AdminShell {...props} />);
    expect(await screen.findByText('Overview from server')).toBeTruthy();
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = '<section data-console-section="users"><h2>Users from server</h2></section>';
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Users' }).getAttribute('aria-current')).toBe('page');
      expect(screen.getByText('Users from server')).toBeTruthy();
    });
  });

  it('enhances real user rows and keeps their server action routes in the Astryx table', async () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(<AdminShell {...props} />);
    expect(await screen.findByText('Overview from server')).toBeTruthy();
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = `
      <div id="admin-users" data-console-section="users">
        <p class="admin-users-count">Active users: <strong>1</strong></p>
        <table><caption>Users</caption><thead><tr><th>Email</th><th>Created</th><th>Actions</th></tr></thead><tbody>
          <tr><td data-console-user-email><bdi dir="ltr">admin@example.invalid</bdi></td><td>Today</td><td>
            <button hx-get="../../web/components/admin/users/1" hx-target="#admin-users">Details</button>
            <button hx-delete="../../web-api/admin/user/1" hx-target="closest tr" hx-swap="delete">Delete</button>
          </td></tr>
        </tbody></table>
      </div>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    expect(await screen.findByRole('table')).toBeTruthy();
    expect(document.querySelector('#admin-users bdi')?.textContent).toBe('admin@example.invalid');
    expect(screen.getByRole('button', { name: 'Details' })).toBeTruthy();
    const detailsControl = document.getElementById('console-directory-action-users-0-0');
    expect(detailsControl?.getAttribute('hx-target')).toBe('#sidebar-content');
    expect(document.getElementById('console-directory-action-users-0-1')?.getAttribute('hx-delete')).toBe('../../web-api/admin/user/1');
    const click = vi.fn();
    detailsControl?.addEventListener('click', click);
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(click).toHaveBeenCalledOnce();
    await waitFor(() => expect(process).toHaveBeenCalledWith(document.getElementById('admin-users')));
    const deleteControl = document.getElementById('console-directory-action-users-0-1');
    const usersNav = document.getElementById('console-legacy-nav-users');
    const refresh = vi.fn();
    usersNav?.addEventListener('click', refresh);
    fireEvent(document.body, new CustomEvent('htmx:afterRequest', { bubbles: true, detail: { elt: deleteControl, failed: false } }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('adapts the real Askama template fragment into the Astryx table without changing its URLs', async () => {
    render(<AdminShell {...props} />);
    expect(await screen.findByText('Overview from server')).toBeTruthy();
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = `
      <section data-console-section="templates">
        <p><a href="https://app.example.invalid/templates/new">Open Hambaft</a></p>
        <table><tbody><tr>
          <th scope="row">Starter workspace</th>
          <td>A workspace template</td>
          <td><a href="https://app.example.invalid/template/1">Preview</a><a href="https://app.example.invalid/template/1/edit">Edit</a></td>
        </tr></tbody></table>
      </section>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    expect(await screen.findByText('Starter workspace')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Preview' }).getAttribute('href')).toBe('https://app.example.invalid/template/1');
    expect(screen.getByRole('link', { name: 'Edit details' }).getAttribute('href')).toBe('https://app.example.invalid/template/1/edit');
  });

  it('adapts real SSO providers and keeps delete confirmation and list refresh behavior', async () => {
    render(<AdminShell {...props} />);
    expect(await screen.findByText('Overview from server')).toBeTruthy();
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = `
      <div id="sso-list" data-console-section="sso">
        <table><caption>SSO providers</caption><thead><tr><th>Provider</th><th>Created</th><th>اقدام‌ها</th></tr></thead><tbody>
          <tr><td><bdi id="provider-1" dir="ltr">example.invalid</bdi></td><td>Today</td><td>
            <button aria-describedby="provider-1" hx-get="../../web/components/admin/sso/1" hx-target="#sso-list">Details</button>
            <button aria-describedby="provider-1" hx-delete="../../web-api/admin/sso/1" hx-target="closest tr" hx-swap="delete" hx-confirm="Delete provider?">Delete</button>
          </td></tr>
        </tbody></table>
      </div>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    expect(await screen.findByRole('table')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete example.invalid' })).toBeTruthy();
    const deleteControl = document.getElementById('console-directory-action-sso-0-1');
    expect(deleteControl?.getAttribute('hx-delete')).toBe('../../web-api/admin/sso/1');
    expect(deleteControl?.getAttribute('hx-target')).toBe('#none');
    expect(deleteControl?.getAttribute('hx-confirm')).toBe('Delete provider?');
    expect(deleteControl?.getAttribute('data-console-refresh-nav')).toBe('sso');
  });

  it('wraps the real create-user form in an Astryx card and processes its existing HTMX route', async () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(<AdminShell {...props} />);
    expect(await screen.findByText('Overview from server')).toBeTruthy();
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = `
      <section data-console-section="create-user"><h2>Create a user</h2><p>Create a real account.</p>
        <form hx-post="../../web-api/admin/user" hx-target="#none"><label>Email <input name="email" required /></label><button type="submit">Create</button></form>
      </section>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    expect(await screen.findByRole('heading', { name: 'Create a user' })).toBeTruthy();
    expect(screen.getByText('Create a real account.')).toBeTruthy();
    await waitFor(() => expect(process).toHaveBeenCalledWith(document.getElementById('admin-server-form-create-user')));
    expect(document.querySelector('#admin-server-form-create-user form')?.getAttribute('hx-post')).toBe('../../web-api/admin/user');
    expect(document.querySelector('#admin-server-form-create-user input[name="email"]')?.hasAttribute('required')).toBe(true);
  });
});
