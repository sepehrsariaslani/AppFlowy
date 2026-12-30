import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdminShell, type AdminShellCopy } from './page';

const copy: AdminShellCopy = {
  brand: 'Hambaft admin',
  management: 'System management',
  dashboard: 'Overview',
  fieldRequired: 'Required',
  groupCore: 'Management',
  groupPeople: 'Users and workspaces',
  groupOperations: 'Operations',
  groupAccess: 'Access',
  modules: {
    support: {
      title: 'Support and incidents',
      description: 'Review reports and incidents.',
      status: 'Server API required',
      emptyTitle: 'Data is not available yet',
      support: {
        unavailableDescription: 'The support queue could not be reached.',
        emptyDescription: 'New reports will appear here.',
        filterLabel: 'Filter ticket status',
        allStatuses: 'All',
        openStatus: 'Open',
        inProgressStatus: 'In progress',
        resolvedStatus: 'Resolved',
        closedStatus: 'Closed',
        detailsHeading: 'Support areas',
        loading: 'Loading tickets',
        failed: 'Failed to load support data',
        noTickets: 'No tickets',
        selectTicket: 'Select a ticket',
        requesterLabel: 'Requester',
        categoryLabel: 'Category',
        categoryBug: 'Bug',
        categoryQuestion: 'Question',
        categoryBilling: 'Billing',
        categoryOther: 'Other',
        adminSender: 'Support team',
        updatedLabel: 'Updated',
        replyLabel: 'Reply',
        replyPlaceholder: 'Write a reply',
        sendReply: 'Send reply',
        statusLabel: 'Status',
        replyRequired: 'Reply required',
      },
      cards: [
        { title: 'Bug reports', description: 'User requests', detail: 'Ticket API is unavailable.' },
        { title: 'Service incidents', description: 'Incident details', detail: 'Incident API is unavailable.' },
      ],
    },
    analytics: {
      title: 'Product analytics',
      description: 'First-party metrics.',
      status: 'Event API required',
      emptyTitle: 'Analytics are not collected yet',
      analytics: {
        rangeLabel: 'Reporting period',
        last7Days: '7 days',
        last30Days: '30 days',
        last90Days: '90 days',
        groupLabel: 'Group by',
        groupRoute: 'Route',
        groupPlacement: 'Placement',
        groupControl: 'Control',
        groupEvent: 'Event',
        pendingValue: 'Unavailable',
        loading: 'Loading analytics…',
        failed: 'Analytics could not be loaded. Try again.',
        noRows: 'No events were recorded in this period.',
        breakdownTitle: 'Breakdown',
        pageViewsLabel: 'Page views',
        impressionsLabel: 'Impressions',
        clicksLabel: 'Clicks',
        privacyTitle: 'Privacy and measurement',
        privacyDescription: 'Daily aggregate counters only.',
        eventsTitle: 'Recorded events',
        events: [
          { name: 'page_view', description: 'An allowlisted route was opened.' },
          { name: 'impression', description: 'The main content was shown.' },
          { name: 'click', description: 'An allowlisted control was clicked.' },
        ],
      },
      cards: [
        { title: 'Page views', description: 'Visits and impressions', detail: 'No event API.' },
        { title: 'Clicks', description: 'Interaction funnels', detail: 'No aggregation API.' },
      ],
    },
    communications: {
      title: 'SMS and email',
      description: 'Delivery tools.',
      status: 'Management API required',
      emptyTitle: 'Console management is not ready',
      communications: {
        unavailableDescription: 'Provider API is not connected.',
        channelLabel: 'Communication channel',
        smsChannel: 'SMS',
        emailChannel: 'Email',
        outboxChannel: 'Deliveries',
        addProvider: 'Add provider',
        detailsHeading: 'Channel status',
      },
      cards: [
        { title: 'SMS', description: 'Provider and delivery', detail: 'No SMS API.' },
        { title: 'Email', description: 'Provider and delivery', detail: 'No admin API.' },
      ],
    },
  },
  nav: { users: 'Users', health: 'Service health' },
  profile: 'My account',
  userPanel: 'User panel',
  logout: 'Sign out',
  navigationLabel: 'Admin console navigation',
  skipToContent: 'Skip to main content',
  loading: 'Opening section…',
  failed: 'Section could not be opened.',
  failedStatus: 'Server status:',
  retry: 'Retry',
  directory: {
    actions: 'Actions',
    search: 'Search this page',
    searchHint: 'Search the loaded records.',
    clearSearch: 'Clear search',
    noResults: 'No matching records.',
  },
  health: {
    available: 'Available services', needsAttention: 'Need attention', checked: 'Services checked',
    unavailableTitle: 'Unavailable host data', unavailableStatus: 'Server API required',
    hostMetricsTitle: 'Host metrics', hostMetricsDescription: 'CPU, memory, and disk data is not available.',
    auditTitle: 'Admin change history', auditDescription: 'No admin audit API is available.',
    servicesTitle: 'Server services', servicesDescription: 'Service status and actions API is unavailable.',
    backupsTitle: 'Backups and restore', backupsDescription: 'Verified backup API is unavailable.',
  },
  userDetail: {
    copyEmpty: 'No invitation link is available to copy yet.',
    copied: 'Invitation link copied.',
    copyFallback: 'Copy failed. Copy the selected link manually.',
  },
  invite: {
    noRecords: 'No records are available.',
    global: {
      title: 'Send a sign-in link',
      description: 'Send a link by email.',
      emailLabel: 'Email address',
      requiredText: 'Required',
      sendLink: 'Send email',
      workspaceUnavailableTitle: 'Workspace invitations unavailable',
      workspaceUnavailableDescription: 'Workspace management API is unavailable.',
    },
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
    totalLabel: 'Published templates',
    describedLabel: 'With descriptions',
    needsDescriptionLabel: 'Need descriptions',
    describedGroup: 'Descriptions complete',
    needsDescriptionGroup: 'Needs review',
    readOnlyHint: 'Read-only templates.',
    categoriesTitle: 'Template categories',
    categoriesDescription: 'Manage published template categories.',
    addCategory: 'Add category',
    categoryName: 'Category name',
    categoryIcon: 'Icon',
    categoryColor: 'Background color',
    categoryDescription: 'Category description',
    categoryType: 'Category type',
    categoryUseCase: 'Use case',
    categoryFeature: 'Feature',
    categoryPriority: 'Display priority',
    editCategory: 'Edit category',
    deleteCategory: 'Delete category',
    saveCategory: 'Save category',
    cancel: 'Cancel',
    confirmDeleteTitle: 'Delete category?',
    confirmDeleteDescription: 'The category will be removed.',
    confirmDelete: 'Confirm delete',
    categoriesLoading: 'Loading categories',
    categoriesFailed: 'Categories could not be loaded.',
    categoriesEmpty: 'No categories yet.',
    retryCategories: 'Retry',
    categoryNameRequired: 'Enter a category name.',
    categoryDetailsRequired: 'Complete the category details.',
    iconProject: 'Project',
    iconEngineering: 'Engineering',
    iconStartups: 'Startups',
    iconSchools: 'Schools',
    iconMarketing: 'Marketing',
    iconManagement: 'Management',
    iconHumanResources: 'Human resources',
    iconSales: 'Sales',
    iconTeamMeetings: 'Team meetings',
    iconAi: 'AI',
    iconDocs: 'Docs',
    iconWiki: 'Wiki',
    iconDatabase: 'Database',
    iconKanban: 'Kanban',
    categorySaveFailed: 'Category could not be saved.',
    categoryDeleteFailed: 'Category could not be deleted.',
    categorySaved: 'Category saved.',
    categoryDeleted: 'Category deleted.',
    categoryActions: 'Category actions',
    editMetadata: 'Edit template details',
    templateAbout: 'About this template',
    templateViewUrl: 'Template display URL',
    templateCategories: 'Categories',
    templateCreator: 'Creator',
    templateNew: 'New template',
    templateFeatured: 'Featured template',
    templateRelated: 'Related template IDs',
    templateRelatedHelp: 'One ID per line.',
    templateLoading: 'Loading template details',
    templateLoadFailed: 'Could not load template details.',
    saveTemplate: 'Save template',
    templateSaved: 'Template saved.',
    templateSaveFailed: 'Could not save template.',
    deleteTemplate: 'Remove from catalog',
    templateDeleteTitle: 'Remove template?',
    templateDeleteDescription: 'Only the catalog record is removed.',
    templateDeleted: 'Template removed.',
    templateDeleteFailed: 'Could not remove template.',
    creatorsTitle: 'Template creators',
    creatorsDescription: 'Manage creators.',
    addCreator: 'Add creator',
    creatorName: 'Creator name',
    creatorAvatar: 'Avatar URL',
    creatorLinks: 'Creator links',
    creatorLinksHelp: 'One type|URL pair per line.',
    editCreator: 'Edit creator',
    saveCreator: 'Save creator',
    creatorsLoading: 'Loading creators',
    creatorsFailed: 'Could not load creators.',
    creatorsEmpty: 'No creators.',
    creatorNameRequired: 'Enter the creator name.',
    creatorLinksInvalid: 'Use type|URL.',
    creatorSaved: 'Creator saved.',
    creatorSaveFailed: 'Could not save creator.',
    creatorCount: 'Template count',
    creatorIdRequired: 'Select a creator.',
  },
  commerce: {
    search: 'Search', searchHint: 'Search loaded records.', clearSearch: 'Clear search', noResults: 'No results.',
    capabilitiesTitle: 'Other finance tools', capabilitiesStatus: 'Server API required',
    capabilities: [
      { title: 'Plan pricing', description: 'Fixed prices; no admin API.' },
      { title: 'Invoices', description: 'No separate invoice API.' },
      { title: 'Zibal', description: 'Current checkout uses Zarinpal.' },
    ],
  },
};

const props = {
  assetBase: '/console/assets',
  copy,
  dashboardUrl: '/console/web/admin/home',
  analyticsUrl: '/console/web/admin/analytics',
  supportUrl: '/console/web/admin/support/tickets',
  logoutUrl: '../../web-api/logout',
  navItems: [
    { id: 'users', label: 'Users', href: '../../web/components/admin/users' },
    { id: 'health', label: 'Health', href: '../../web/components/admin/health' },
    { id: 'sso', label: 'SSO', href: '../../web/components/admin/sso' },
    { id: 'create-user', label: 'Create user', href: '../../web/components/admin/user/create' },
    { id: 'invite', label: 'Invitations', href: '../web/components/user/invite' },
    { id: 'support', label: 'Support', href: '#support' },
    { id: 'analytics', label: 'Analytics', href: '#analytics' },
    { id: 'communications', label: 'SMS and email', href: '#communications' },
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
    expect(screen.getByRole('link', { name: 'Open pgAdmin' }).querySelector('svg')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Users' }).querySelector('svg')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'My account' }).querySelector('svg')).toBeTruthy();
    const trigger = document.getElementById('console-legacy-nav-users');
    const requested = vi.fn();
    trigger?.addEventListener('click', requested);
    fireEvent.click(screen.getByRole('button', { name: 'Users' }));

    expect(requested).toHaveBeenCalledOnce();
    expect(trigger?.getAttribute('hx-get')).toBe('../../web/components/admin/users');
    expect(trigger?.getAttribute('hx-target')).toBe('#sidebar-content');
    await waitFor(() => expect(process).toHaveBeenCalledWith(document.getElementById('console-legacy-nav')));
  });

  it.each([500, 502])('shows the HTTP %i navigation failure while retaining the previous panel', async (responseStatus) => {
    render(<AdminShell {...props} />);
    await screen.findByText('Overview from server');
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');

    fireEvent.click(screen.getByRole('button', { name: 'Users' }));
    const trigger = document.getElementById('console-legacy-nav-users');
    const retryRequest = vi.fn();
    trigger?.addEventListener('click', retryRequest);
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel, elt: trigger } }));
    fireEvent(document.body, new CustomEvent('htmx:afterRequest', {
      bubbles: true,
      detail: { target: panel, elt: trigger, failed: true, xhr: { status: responseStatus } },
    }));

    expect(await screen.findByText('Overview from server')).toBeTruthy();
    expect(document.getElementById('admin-navigation-status')?.textContent).toBe(`${copy.failed} ${copy.failedStatus} ${responseStatus}`);
    const retryButton = screen.getByRole('button', { name: copy.retry });
    expect(retryButton.querySelector('svg')).toBeTruthy();
    fireEvent.click(retryButton);
    expect(retryRequest).toHaveBeenCalledOnce();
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

  it('loads the support queue without inventing reports or incidents', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) }));
    render(<AdminShell {...props} />);
    await screen.findByText('Overview from server');

    fireEvent.click(screen.getByRole('button', { name: 'Support' }));

    expect(await screen.findByRole('heading', { name: 'Support and incidents' })).toBeTruthy();
    expect(await screen.findByText('No tickets')).toBeTruthy();
    expect(screen.getByText('New reports will appear here.')).toBeTruthy();
    expect(screen.queryByText('INC-2417')).toBeNull();
    expect(screen.getByRole('button', { name: 'Support' }).getAttribute('aria-current')).toBe('page');
  });

  it('uses a cancel icon for invitation cancellation and keeps its server route', async () => {
    render(<AdminShell {...props} />);
    await screen.findByText('Overview from server');
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = `
      <section data-console-section="invitations"><h2>Invitations</h2>
        <table><caption>Invitation list</caption><thead><tr><th>Invitee</th><th>Actions</th></tr></thead><tbody>
          <tr><td>guest@example.invalid</td><td><button hx-delete="../../web-api/admin/invitations/9/cancel" hx-target="#none" hx-confirm="Cancel this invitation?">Cancel</button></td></tr>
        </tbody></table>
      </section>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    const cancel = await screen.findByRole('button', { name: 'Cancel' });
    expect(cancel.querySelector('svg')?.classList.contains('lucide-x')).toBe(true);
    expect(document.getElementById('console-directory-action-invitations-0-0')?.getAttribute('hx-delete')).toBe('../../web-api/admin/invitations/9/cancel');
  });

  it('moves support details below the queue on narrow screens', async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media === '(max-width: 1024px)',
      media,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const ticket = {
      ticket_id: '00000000-0000-4000-8000-000000000001',
      requester_email: 'member@example.test',
      requester_name: 'Member',
      category: 'bug',
      subject: 'Page will not open',
      status: 'open',
      created_at: '2026-12-30T08:00:00.000Z',
      updated_at: '2026-12-30T08:00:00.000Z',
      latest_message: 'The page shows an error.',
    };
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => ({
      ok: true,
      json: async () => ({ data: url.endsWith(ticket.ticket_id) ? { ...ticket, messages: [
        { message_id: 'message-1', sender_type: 'user', sender_email: ticket.requester_email, body: ticket.latest_message, created_at: ticket.created_at },
      ] } : [ticket] }),
    })));
    render(<AdminShell {...props} />);
    await screen.findByText('Overview from server');

    fireEvent.click(screen.getByRole('button', { name: 'Support' }));

    expect(await screen.findByText('Page will not open')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText('The page shows an error.').length).toBeGreaterThanOrEqual(2));
    expect(document.querySelector('#sidebar-content .astryx-layout-panel')).toBeNull();
    expect(document.querySelector('.console-support-detail-narrow')?.textContent).toContain('The page shows an error.');
  });

  it('lets an admin change a ticket status and reply through the authorized API', async () => {
    const ticket = {
      ticket_id: '00000000-0000-4000-8000-000000000002',
      requester_email: 'member@example.test',
      requester_name: 'Member',
      category: 'question',
      subject: 'Need help with sharing',
      status: 'open',
      created_at: '2026-12-30T08:00:00.000Z',
      updated_at: '2026-12-30T08:00:00.000Z',
      latest_message: 'How do I share a page?',
    };
    let status = 'open';
    const messages = [
      { message_id: 'message-1', sender_type: 'user', sender_email: ticket.requester_email, body: ticket.latest_message, created_at: ticket.created_at },
    ];
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/status')) {
        status = JSON.parse(String(init?.body)).status;
        return { ok: true, json: async () => ({ data: { ticket_id: ticket.ticket_id, status, updated_at: ticket.updated_at } }) };
      }
      if (url.endsWith('/messages')) {
        const body = JSON.parse(String(init?.body)).message;
        messages.push({ message_id: 'message-2', sender_type: 'admin', sender_email: 'admin@example.test', body, created_at: ticket.updated_at });
        return { ok: true, json: async () => ({ data: { status } }) };
      }
      if (url.endsWith(ticket.ticket_id)) {
        return { ok: true, json: async () => ({ data: { ...ticket, status, messages: [...messages] } }) };
      }
      return { ok: true, json: async () => ({ data: [{ ...ticket, status }] }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<AdminShell {...props} />);
    await screen.findByText('Overview from server');
    fireEvent.click(screen.getByRole('button', { name: 'Support' }));
    expect(await screen.findByRole('heading', { name: 'Need help with sharing' })).toBeTruthy();

    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Resolved' })).toHaveLength(2));
    const resolvedButtons = screen.getAllByRole('button', { name: 'Resolved' });
    fireEvent.click(resolvedButtons[resolvedButtons.length - 1]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/console/web/admin/support/tickets/00000000-0000-4000-8000-000000000002/status',
      expect.objectContaining({ method: 'PATCH' }),
    ));
    fireEvent.change(screen.getByRole('textbox', { name: 'Reply' }), { target: { value: 'Open the share menu and choose Copy link.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));

    expect(await screen.findByText('Open the share menu and choose Copy link.')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/console/web/admin/support/tickets/00000000-0000-4000-8000-000000000002/status', expect.objectContaining({ method: 'PATCH' }));
    expect(fetchMock).toHaveBeenCalledWith('/console/web/admin/support/tickets/00000000-0000-4000-8000-000000000002/messages', expect.objectContaining({ method: 'POST' }));
  });

  it('loads real first-party analytics and refetches when the grouping changes', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          totals: { page_views: '12', impressions: '8', clicks: '3' },
          rows: [{ key: 'workspace-view', page_views: '12', impressions: '8', clicks: '3' }],
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<AdminShell {...props} />);
    await screen.findByText('Overview from server');

    fireEvent.click(screen.getByRole('button', { name: 'Analytics' }));

    expect(await screen.findByRole('heading', { name: 'Product analytics' })).toBeTruthy();
    expect(await screen.findByText('۱۲')).toBeTruthy();
    expect(screen.getByRole('radio', { name: '30 days' }).getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.getByRole('radio', { name: 'Control' }).getAttribute('aria-disabled')).not.toBe('true');
    expect(screen.getByText('page_view')).toBeTruthy();
    expect(screen.getByText('impression')).toBeTruthy();
    expect(screen.getByText('click')).toBeTruthy();
    expect(screen.getByText('Daily aggregate counters only.')).toBeTruthy();
    expect(screen.queryByText('Google Search Console')).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Control' }));
    expect(await screen.findByText('workspace-view')).toBeTruthy();
    expect(fetchMock).toHaveBeenLastCalledWith('/console/web/admin/analytics?days=30&group=control', expect.objectContaining({ credentials: 'same-origin' }));
  });

  it('shows SMS, email, and delivery channels without enabling provider or send actions', async () => {
    render(<AdminShell {...props} />);
    await screen.findByText('Overview from server');

    fireEvent.click(screen.getByRole('button', { name: 'SMS and email' }));

    expect(await screen.findByRole('heading', { name: 'SMS and email' })).toBeTruthy();
    expect(screen.getByText('No SMS API.')).toBeTruthy();
    expect(screen.getByText('No admin API.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Email' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Add provider' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Add provider' }).querySelector('svg')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /send|ارسال/i })).toBeNull();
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
    expect(screen.getByRole('button', { name: 'Details' }).querySelector('svg')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete' }).querySelector('svg')).toBeTruthy();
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
      <section data-console-section="templates" data-template-can-manage="true" data-template-api-url="/web-api/admin/templates">
        <p><a href="https://app.example.invalid/templates/new">Open Hambaft</a></p>
        <table><tbody><tr data-template-id="00000000-0000-0000-0000-000000000101">
          <th scope="row">Starter workspace</th>
          <td data-template-description-missing="false">A workspace template</td>
          <td><a href="https://app.example.invalid/template/1">Preview</a><a href="https://app.example.invalid/template/1/edit">Edit</a></td>
        </tr></tbody></table>
        <table><tbody><tr>
          <th scope="row">Blank description</th>
          <td data-template-description-missing="true">Description is missing.</td>
          <td><a href="https://app.example.invalid/template/2">Preview</a><a href="https://app.example.invalid/template/2/edit">Edit</a></td>
        </tr></tbody></table>
      </section>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    expect(await screen.findByText('Starter workspace', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Preview' })[0]?.getAttribute('href')).toBe('https://app.example.invalid/template/1');
    expect(screen.getAllByRole('link', { name: 'Edit details' })[0]?.getAttribute('href')).toBe('https://app.example.invalid/template/1/edit');
    expect(screen.getAllByRole('button', { name: copy.templates.editMetadata })).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Needs review' })).toBeTruthy();
    expect(screen.getByText('Blank description')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Preview' })[0]?.querySelector('svg')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Edit details' })[0]?.querySelector('svg')).toBeTruthy();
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

  it('renders provider facts and metadata in Astryx cards while preserving the SSO return route', async () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(<AdminShell {...props} />);
    expect(await screen.findByText('Overview from server')).toBeTruthy();
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = `
      <section class="admin-user-details" data-console-section="sso" aria-describedby="sso-help">
        <header class="admin-detail-header"><h2 data-console-detail-heading>SSO details</h2>
          <button data-console-return="sso" hx-get="../../web/components/admin/sso" hx-target="#sidebar-content">Back to list</button>
        </header>
        <p id="sso-help">Read-only provider configuration.</p>
        <dl class="admin-user-facts"><dt>Provider ID</dt><dd><bdi>provider-1</bdi></dd></dl>
        <section id="metadata"><h3>Metadata XML</h3><p id="xml-help" hidden>Scroll the metadata.</p><pre data-console-code-hint="xml-help"><code>&lt;EntityDescriptor /&gt;</code></pre></section>
      </section>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    expect(await screen.findByRole('heading', { name: 'SSO details' })).toBeTruthy();
    expect(screen.getByText('Read-only provider configuration.')).toBeTruthy();
    expect(screen.getByText('provider-1')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Metadata XML' })).toBeTruthy();
    await waitFor(() => expect(process).toHaveBeenCalledWith(document.getElementById('admin-sso-detail')));
    expect(document.querySelector('#admin-sso-detail button')?.getAttribute('hx-get')).toBe('../../web/components/admin/sso');
    expect(document.querySelector('#admin-sso-detail button')?.getAttribute('hx-target')).toBe('#sidebar-content');
  });

  it('renders user access in Astryx cards and keeps invite generation and translated copy feedback', async () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(<AdminShell {...props} />);
    expect(await screen.findByText('Overview from server')).toBeTruthy();
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = `
      <section class="admin-user-details" data-console-section="users">
        <header class="admin-detail-header"><h2 data-console-detail-heading>User details</h2>
          <button data-console-return="users" hx-get="../../web/components/admin/users" hx-target="#sidebar-content">Back to users</button>
        </header>
        <dl class="admin-user-facts"><dt>Email</dt><dd><bdi>user@example.invalid</bdi></dd></dl>
        <section id="admin-user-access" hx-get="../../web/components/admin/users/1">
          <h3>Access</h3><p role="status">Active</p>
          <form hx-post="../../web-api/admin/user/1/ban"><select name="duration"><option value="1h">One hour</option></select></form>
        </section>
        <form class="admin-user-form" data-console-required-form="password" hx-put="../../web-api/admin/user/1"><input type="password" name="password" required /></form>
        <div class="admin-user-form"><label for="inviteLink">Invite link</label><textarea id="inviteLink" readonly></textarea>
          <button type="button" hx-post="../../web-api/admin/user/user@example.invalid/generate-link" hx-target="#inviteLink">Generate link</button>
          <button type="button" id="copyInviteLinkBtn">Copy link</button><p id="admin-invite-copy-status" role="status"></p>
        </div>
        <script>window.__oldCopyHandler = true;</script>
      </section>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    expect(await screen.findByRole('heading', { name: 'User details' })).toBeTruthy();
    await waitFor(() => expect(process).toHaveBeenCalledWith(document.getElementById('admin-user-detail')));
    expect(document.querySelector('#admin-user-detail form[data-console-required-form="password"]')?.getAttribute('hx-put')).toBe('../../web-api/admin/user/1');
    expect(document.querySelector('#admin-user-detail button[hx-post]')?.getAttribute('hx-target')).toBe('#inviteLink');
    expect(document.querySelector('#admin-user-detail script')).toBeNull();

    const copyButton = screen.getByRole('button', { name: 'Copy link' });
    fireEvent.click(copyButton);
    expect(document.getElementById('admin-invite-copy-status')?.textContent).toBe(copy.userDetail.copyEmpty);

    const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const textarea = document.getElementById('inviteLink');
      if (!(textarea instanceof HTMLTextAreaElement)) throw new Error('invite link field is missing');
      textarea.value = 'https://app.example.invalid/invite';
      fireEvent.click(copyButton);
      await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://app.example.invalid/invite'));
      await waitFor(() => expect(document.getElementById('admin-invite-copy-status')?.textContent).toBe(copy.userDetail.copied));
    } finally {
      if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('renders the invitation flows with Astryx cards and tables without changing their routes', async () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(<AdminShell {...props} />);
    expect(await screen.findByText('Overview from server')).toBeTruthy();
    const panel = document.getElementById('sidebar-content');
    if (!panel) throw new Error('admin panel was not rendered');
    panel.dispatchEvent(new CustomEvent('htmx:beforeSend', { bubbles: true, detail: { target: panel } }));
    panel.innerHTML = `
      <section data-console-section="invite"><h2>Invitations</h2>
        <form hx-post="../web-api/invite" hx-target="#none"><input name="email" required /><button type="submit">Invite globally</button></form>
        <h3>Shared workspaces</h3><div hx-get="../web/components/user/shared-workspaces" hx-trigger="workspaceInvitationAccepted from:body" hx-swap="innerHTML">
          <table><thead><tr><th>Workspace</th><th>Owner</th><th>Action</th></tr></thead><tbody>
            <tr><td>Alpha</td><td>owner@example.invalid</td><td><button hx-post="../web-api/workspace/1/leave" hx-target="closest tr" hx-swap="delete">Leave</button></td></tr>
          </tbody></table>
        </div>
        <h3>Invite to a workspace</h3><table><thead><tr><th>Workspace</th><th>Members</th><th>Invite</th></tr></thead><tbody>
          <tr><td>Alpha</td><td>1 member</td><td><form hx-post="../web-api/workspace/1/invite" hx-target="#none"><input name="email" required /><button type="submit">Invite member</button></form></td></tr>
        </tbody></table>
        <h3>Incoming invitations</h3><table><thead><tr><th>Workspace</th><th>Inviter</th><th>Action</th></tr></thead><tbody>
          <tr><td>Beta</td><td>owner@example.invalid</td><td><form hx-post="../web-api/invite/2/accept" hx-target="closest tr" hx-swap="delete"><button type="submit">Accept invitation</button></form></td></tr>
        </tbody></table>
      </section>`;
    fireEvent(panel, new Event('htmx:afterSettle', { bubbles: true }));

    expect(await screen.findByRole('heading', { name: 'Invitations' })).toBeTruthy();
    expect(screen.getAllByRole('table')).toHaveLength(3);
    await waitFor(() => expect(process).toHaveBeenCalledWith(document.getElementById('admin-invite-page')));
    expect(document.querySelector('#admin-invite-page form[hx-post="../web-api/invite"]')).toBeTruthy();
    expect(document.querySelector('#admin-invite-page [hx-get="../web/components/user/shared-workspaces"]')?.getAttribute('hx-trigger')).toBe('workspaceInvitationAccepted from:body');
    expect(document.querySelector('#admin-invite-page form[hx-post="../web-api/workspace/1/invite"]')).toBeTruthy();
    expect(document.querySelector('#admin-invite-page form[hx-post="../web-api/invite/2/accept"]')?.getAttribute('hx-swap')).toBe('delete');
  });

  it('opens the working email sign-in flow without requesting the failing workspace fragment', async () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(<AdminShell {...props} />);
    const legacyInvite = document.getElementById('console-legacy-nav-invite');
    const requestedLegacyFragment = vi.fn();
    legacyInvite?.addEventListener('click', requestedLegacyFragment);

    fireEvent.click(screen.getByRole('button', { name: 'Invitations' }));

    expect(await screen.findByRole('heading', { name: 'Send a sign-in link' })).toBeTruthy();
    const email = document.querySelector<HTMLInputElement>('#admin-global-invite-page input[name="email"]');
    expect(email?.type).toBe('email');
    expect(email?.required).toBe(true);
    expect(document.querySelector('#admin-global-invite-page form[hx-post="../web-api/invite"]')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Workspace invitations unavailable' })).toBeTruthy();
    expect(requestedLegacyFragment).not.toHaveBeenCalled();
    await waitFor(() => expect(process).toHaveBeenCalledWith(document.getElementById('admin-global-invite-page')));
  });
});
