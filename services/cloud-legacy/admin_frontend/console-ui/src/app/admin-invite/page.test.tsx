import { describe, expect, it } from 'vitest';

import { readAdminInvite } from './page';

describe('admin invite adapter', () => {
  it('keeps global, workspace, shared-workspace, and incoming invitation routes', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <section data-console-section="invite"><h2>Invitations</h2>
        <form hx-post="../web-api/invite" hx-target="#none"><input name="email" required /><button type="submit">Invite</button></form>
        <h3>Shared workspaces</h3><div hx-get="../web/components/user/shared-workspaces" hx-trigger="workspaceInvitationAccepted from:body" hx-swap="innerHTML">
          <table><thead><tr><th>Workspace</th><th>Owner</th><th>Action</th></tr></thead><tbody>
            <tr><td>Alpha</td><td>owner@example.invalid</td><td><button hx-post="../web-api/workspace/1/leave" hx-target="closest tr" hx-swap="delete">Leave</button></td></tr>
          </tbody></table>
        </div>
        <h3>Invite to a workspace</h3><table><thead><tr><th>Workspace</th><th>Members</th><th>Invite</th></tr></thead><tbody>
          <tr><td>Alpha</td><td>1 member</td><td><form hx-post="../web-api/workspace/1/invite" hx-target="#none"><input name="email" required /><button type="submit">Invite</button></form></td></tr>
        </tbody></table>
        <h3>Incoming invitations</h3><table><thead><tr><th>Workspace</th><th>Inviter</th><th>Action</th></tr></thead><tbody>
          <tr><td>Beta</td><td>owner@example.invalid</td><td><form hx-post="../web-api/invite/2/accept" hx-target="closest tr" hx-swap="delete"><button type="submit">Accept</button></form></td></tr>
        </tbody></table>
      </section>`;
    const section = container.firstElementChild;
    if (!(section instanceof HTMLElement)) throw new Error('invite fixture is missing');
    const model = readAdminInvite(section);

    expect(model?.title).toBe('Invitations');
    expect(model?.formHtml).toContain('../web-api/invite');
    expect(model?.sharedTitle).toBe('Shared workspaces');
    expect(model?.sharedHtml).toContain('workspaceInvitationAccepted from:body');
    expect(model?.sharedHtml).toContain('../web-api/workspace/1/leave');
    expect(model?.tables.map((table) => [table.title, table.rows.length])).toEqual([
      ['Invite to a workspace', 1],
      ['Incoming invitations', 1],
    ]);
    expect(model?.tables[0]?.rows[0]?.cells[2]?.html).toContain('../web-api/workspace/1/invite');
    expect(model?.tables[1]?.rows[0]?.cells[2]?.html).toContain('../web-api/invite/2/accept');
  });

  it('does not adapt unrelated console sections', () => {
    const section = document.createElement('section');
    section.dataset.consoleSection = 'health';
    section.innerHTML = '<h2>Health</h2>';
    expect(readAdminInvite(section)).toBeNull();
  });
});
