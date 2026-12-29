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

  it('adapts the real Askama template fragment into the Astryx table without changing its URLs', async () => {
    render(<AdminShell {...props} />);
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
});
