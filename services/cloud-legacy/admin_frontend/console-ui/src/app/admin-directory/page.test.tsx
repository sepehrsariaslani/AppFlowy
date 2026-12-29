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
});
