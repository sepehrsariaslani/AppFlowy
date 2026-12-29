import { describe, expect, it } from 'vitest';

import { readAdminUserDetail } from './page';

describe('admin user detail adapter', () => {
  it('keeps real user facts, access controls, password endpoint, and invitation actions', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <section class="admin-user-details" data-console-section="users">
        <header class="admin-detail-header"><h2 data-console-detail-heading>User details</h2>
          <button data-console-return="users" hx-get="../../web/components/admin/users" hx-target="#sidebar-content">Back to users</button>
        </header>
        <dl class="admin-user-facts"><dt>Email</dt><dd><bdi>user@example.invalid</bdi></dd></dl>
        <section id="admin-user-access" hx-get="../../web/components/admin/users/1">
          <form hx-post="../../web-api/admin/user/1/ban"><select name="duration"><option value="1h">One hour</option></select></form>
        </section>
        <form class="admin-user-form" data-console-required-form="password" hx-put="../../web-api/admin/user/1"><input type="password" name="password" required /></form>
        <div class="admin-user-form"><textarea id="inviteLink" readonly></textarea>
          <button hx-post="../../web-api/admin/user/user@example.invalid/generate-link" hx-target="#inviteLink">Generate</button>
          <button type="button" id="copyInviteLinkBtn">Copy</button><p id="admin-invite-copy-status" role="status"></p>
        </div>
        <script>window.__oldCopyHandler = true;</script>
      </section>`;
    const section = container.firstElementChild;
    if (!(section instanceof HTMLElement)) throw new Error('user details fixture is missing');
    const model = readAdminUserDetail(section);

    expect(model?.title).toBe('User details');
    expect(model?.backButtonHtml).toContain('../../web/components/admin/users');
    expect(model?.factsHtml).toContain('user@example.invalid');
    expect(model?.accessHtml).toContain('../../web-api/admin/user/1/ban');
    expect(model?.passwordFormHtml).toContain('hx-put="../../web-api/admin/user/1"');
    expect(model?.invitePanelHtml).toContain('generate-link');
    expect(model?.invitePanelHtml).toContain('copyInviteLinkBtn');
  });

  it('rejects user lists and incomplete detail responses', () => {
    const section = document.createElement('section');
    section.className = 'admin-user-details';
    section.dataset.consoleSection = 'users';
    expect(readAdminUserDetail(section)).toBeNull();
    section.dataset.consoleSection = 'sso';
    expect(readAdminUserDetail(section)).toBeNull();
  });
});
