import { describe, expect, it } from 'vitest';

import { readAdminDirectory } from './page';

function parseSection(html: string, actionHeader = 'Actions') {
  const section = document.createElement('div');
  section.innerHTML = html;
  const element = section.firstElementChild;
  if (!(element instanceof HTMLElement)) throw new Error('section fixture is missing');
  const model = readAdminDirectory(element, actionHeader);
  if (!model) throw new Error('directory fixture was not recognized');
  return model;
}

describe('admin directory table', () => {
  it('keeps real user details and delete endpoints, confirmation, and email context', () => {
    const model = parseSection(`
      <div id="admin-users" data-console-section="users">
        <p class="admin-users-count">Active users: <strong>2</strong></p>
        <div data-console-user-filter><small>Search emails in this list.</small></div>
        <table><caption>Users</caption><thead><tr><th>Email</th><th>Created</th><th>Actions</th></tr></thead><tbody>
          <tr><td data-console-user-email><bdi id="user-email-1" dir="ltr">a@example.invalid</bdi></td>
            <td><time datetime="2026-01-02T03:04:05Z" data-console-sort-time="1767323045000"><bdi>date</bdi></time></td>
            <td><button hx-get="../../web/components/admin/users/1" hx-target="#admin-users" data-console-open="users">Details</button>
              <button hx-delete="../../web-api/admin/user/1" hx-confirm="Delete this user?" hx-target="closest tr" hx-swap="delete" aria-label="Delete user" aria-describedby="user-email-1">Delete</button></td>
          </tr>
          <tr><td data-console-user-email><bdi dir="ltr">b@example.invalid</bdi></td><td><time datetime="2026-01-03T03:04:05Z"><bdi>date</bdi></time></td><td></td></tr>
        </tbody></table>
      </div>`);

    expect(model.title).toBe('Users');
    expect(model.actionIndex).toBe(2);
    expect(model.headers).toEqual(['Email', 'Created', 'Actions']);
    expect(model.rows[0]?.cells[0]?.html).toContain('a@example.invalid');
    expect(model.rows[0]?.actions[0]?.url).toBe('../../web/components/admin/users/1');
    expect(model.rows[0]?.actions[0]?.target).toBe('#sidebar-content');
    expect(model.rows[0]?.actions[0]?.returnSection).toBe('users');
    expect(model.rows[0]?.actions[1]?.target).toBe('#none');
    expect(model.rows[0]?.actions[1]?.swap).toBe('none');
    expect(model.rows[0]?.actions[1]?.confirmation).toBe('Delete this user?');
    expect(model.rows[0]?.actions[1]?.refreshSection).toBe('users');
    expect(model.rows[0]?.actions[1]?.accessibleLabel).toBe('Delete user a@example.invalid');

  });

  it('adds an Astryx action column while preserving workspace member and server pagination routes', () => {
    const model = parseSection(`
      <section data-console-section="workspaces">
        <h2>Workspaces</h2><p>Current workspaces</p><p class="admin-users-count">Total: <strong>51</strong></p>
        <table><caption>Workspace list</caption><thead><tr><th>Name</th><th>Owner</th></tr></thead><tbody>
          <tr><td><strong>Alpha</strong><button hx-get="../../web/components/admin/workspaces/1/members">View members</button></td><td>Owner</td></tr>
        </tbody></table>
        <nav class="admin-workspace-pagination" aria-label="Workspace pages"><button hx-get="../../web/components/admin/workspaces?page=2&amp;page_size=50">Next</button><span>Page 1 of 2</span></nav>
      </section>`, 'Actions');

    expect(model.headers).toEqual(['Name', 'Owner', 'Actions']);
    expect(model.rows[0]?.actions[0]?.url).toBe('../../web/components/admin/workspaces/1/members');
    expect(model.rows[0]?.actions[0]?.target).toBe('#sidebar-content');
    expect(model.paginationText).toBe('Page 1 of 2');
    expect(model.pagination[0]?.url).toBe('../../web/components/admin/workspaces?page=2&page_size=50');
    expect(model.pagination[0]?.returnSection).toBe('workspaces');
  });

  it('keeps real invitation and guest mutations, confirmations, and refreshes the matching directory', () => {
    const invitations = parseSection(`
      <section data-console-section="invitations"><h2>Invitations</h2>
        <table><caption>Invitation list</caption><thead><tr><th>Invitee</th><th>Actions</th></tr></thead><tbody>
          <tr><td><bdi dir="ltr">guest@example.invalid</bdi></td><td>
            <button hx-delete="../../web-api/admin/invitations/9/cancel" hx-target="#none" hx-confirm="Cancel this invitation?">Cancel</button>
          </td></tr>
        </tbody></table>
      </section>`);
    const guests = parseSection(`
      <section data-console-section="guests"><h2>Guests</h2>
        <table><caption>Guest list</caption><thead><tr><th>Guest</th><th>Actions</th></tr></thead><tbody>
          <tr><td>guest@example.invalid</td><td>
            <button hx-post="../../web-api/admin/workspaces/1/guests/2/promote" hx-target="#none" hx-confirm="Promote this guest?">Promote</button>
            <button hx-delete="../../web-api/admin/workspaces/1/guests/2/remove" hx-target="#none" hx-confirm="Remove this guest?">Remove</button>
          </td></tr>
        </tbody></table>
      </section>`);

    expect(invitations.rows[0]?.actions[0]?.url).toBe('../../web-api/admin/invitations/9/cancel');
    expect(invitations.rows[0]?.actions[0]?.confirmation).toBe('Cancel this invitation?');
    expect(invitations.rows[0]?.actions[0]?.refreshSection).toBe('invitations');
    expect(guests.rows[0]?.actions.map((action) => [action.kind, action.url, action.refreshSection])).toEqual([
      ['post', '../../web-api/admin/workspaces/1/guests/2/promote', 'guests'],
      ['delete', '../../web-api/admin/workspaces/1/guests/2/remove', 'guests'],
    ]);
  });

  it('adapts SSO providers into the Astryx table and refreshes the list after deletion', () => {
    const model = parseSection(`
      <div id="sso-list" data-console-section="sso">
        <table><caption>SSO providers</caption><thead><tr><th>Provider</th><th>Created</th><th>اقدام‌ها</th></tr></thead><tbody>
          <tr><td><bdi id="provider-1" dir="ltr">example.invalid</bdi></td><td>Today</td><td>
            <button data-console-open="sso" aria-describedby="provider-1" hx-get="../../web/components/admin/sso/1" hx-target="#sso-list">Details</button>
            <button aria-describedby="provider-1" hx-delete="../../web-api/admin/sso/1" hx-target="closest tr" hx-swap="delete" hx-confirm="Delete provider?">Delete</button>
          </td></tr>
        </tbody></table>
      </div>`);

    expect(model.title).toBe('SSO providers');
    expect(model.headers).toEqual(['Provider', 'Created', 'اقدام‌ها']);
    expect(model.actionIndex).toBe(2);
    expect(model.rows[0]?.actions.map((action) => [action.kind, action.target, action.swap, action.refreshSection])).toEqual([
      ['get', '#sidebar-content', '', ''],
      ['delete', '#none', 'none', 'sso'],
    ]);
    expect(model.rows[0]?.actions[1]?.confirmation).toBe('Delete provider?');
    expect(model.rows[0]?.actions[1]?.accessibleLabel).toBe('Delete example.invalid');
  });

  it('uses the real SSO empty message in the Astryx empty state', () => {
    const model = parseSection(`
      <div id="sso-list" data-console-section="sso">
        <table><caption>SSO providers</caption><thead><tr><th>Provider</th><th>Created</th><th>اقدام‌ها</th></tr></thead><tbody>
          <tr><td colspan="3"><p>No providers.</p><p>Use the add-provider page.</p></td></tr>
        </tbody></table>
      </div>`);

    expect(model.rows).toHaveLength(0);
    expect(model.emptyMessage).toBe('No providers.');
  });

  it('keeps the workspace member invite form, role actions, and live refresh route', () => {
    const model = parseSection(`
      <section data-console-section="workspace-members" data-refresh-url="../../web/components/admin/workspaces/1/members?page=2&amp;page_size=50">
        <h2>Workspace members</h2><p>Manage actual members.</p><p class="admin-users-count">Total: 1</p>
        <button hx-get="../../web/components/admin/workspaces">Back to workspaces</button>
        <form hx-post="../../web-api/admin/workspaces/1/invite" hx-target="#none"><label>Email <input name="email" required /></label><button type="submit">Invite</button></form>
        <table><caption>Members</caption><thead><tr><th>Member</th><th>Role</th><th>Joined</th><th>Actions</th></tr></thead><tbody>
          <tr><td>member@example.invalid</td><td>Member</td><td>Today</td><td>
            <button data-console-member-action="user-2" hx-post="../../web-api/admin/workspaces/1/members/2/demote" hx-target="#none" hx-confirm="Demote?">Demote</button>
            <button data-console-member-action="user-2" hx-delete="../../web-api/admin/workspaces/1/members/2" hx-target="#none" hx-confirm="Remove?">Remove</button>
          </td></tr>
        </tbody></table>
        <nav class="admin-workspace-pagination" aria-label="Member pages"><button hx-get="../../web/components/admin/workspaces/1/members?page=3&amp;page_size=50">Next</button><span>Page 2 of 3</span></nav>
      </section>`);

    expect(model.formHtml).toContain('hx-post="../../web-api/admin/workspaces/1/invite"');
    expect(model.headerActions[0]?.url).toBe('../../web/components/admin/workspaces');
    expect(model.headerActions[0]?.returnSection).toBe('workspaces');
    expect(model.rows[0]?.actions.map((action) => [action.kind, action.url, action.memberActionId, action.refreshControlId])).toEqual([
      ['post', '../../web-api/admin/workspaces/1/members/2/demote', 'user-2', 'admin-workspace-members-refresh'],
      ['delete', '../../web-api/admin/workspaces/1/members/2', 'user-2', 'admin-workspace-members-refresh'],
    ]);
    expect(model.pagination[0]?.url).toBe('../../web/components/admin/workspaces/1/members?page=3&page_size=50');
  });

  it('uses the server labels and rows for actual user and workspace quota tables', () => {
    const userUsage = parseSection(`
      <section data-console-section="user-usage" aria-label="User quota">
        <table><thead><tr><th>Type</th><th>Current</th><th>Limit</th></tr></thead><tr><td>Workspaces</td><td>2</td><td>10</td></tr></table>
      </section>`);
    const workspaceUsage = parseSection(`
      <section data-console-section="workspace-usage" aria-label="Workspace usage">
        <table><thead><tr><th>Workspace</th><th>Members</th><th>Documents</th><th>Files</th></tr></thead><tbody>
          <tr><td>Alpha</td><td>3</td><td>1024</td><td>2048</td></tr>
        </tbody></table>
      </section>`);

    expect(userUsage.title).toBe('User quota');
    expect(userUsage.rows[0]?.cells.map((cell) => cell.value)).toEqual(['Workspaces', '2', '10']);
    expect(workspaceUsage.title).toBe('Workspace usage');
    expect(workspaceUsage.rows[0]?.cells.map((cell) => cell.value)).toEqual(['Alpha', '3', '1024', '2048']);
  });
});
