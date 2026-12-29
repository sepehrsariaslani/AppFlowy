import { describe, expect, it } from 'vitest';

import { readAdminServerForm } from './page';

describe('admin server forms', () => {
  it('keeps the real create-user endpoint, validation fields, and server copy', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <section data-console-section="create-user">
        <h2>Create a user</h2><p>Use a verified address.</p>
        <form hx-post="../../web-api/admin/user" hx-target="#none">
          <label for="email">Email</label><input id="email" name="email" required />
          <select name="require_email_verification"><option value="false">No</option></select>
          <button type="submit">Create</button>
        </form>
      </section>`;
    const section = container.firstElementChild;
    if (!(section instanceof HTMLElement)) throw new Error('form fixture is missing');
    const model = readAdminServerForm(section);

    expect(model).toEqual({
      section: 'create-user',
      title: 'Create a user',
      description: 'Use a verified address.',
      contentHtml: expect.stringContaining('hx-post="../../web-api/admin/user"'),
    });
    expect(model?.contentHtml).toContain('name="require_email_verification"');
    expect(model?.contentHtml).not.toContain('<h2>');
  });

  it('keeps the actual SSO and password forms and rejects unrelated sections', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <section data-console-section="create-sso"><h2>Add SSO provider</h2>
        <form hx-post="../../web-api/admin/sso" hx-target="#none"><input name="metadata_url" /></form>
      </section>
      <section data-console-section="change-password"><h2>Change password</h2>
        <form hx-post="../web-api/change-password"><input name="new_password" /></form>
      </section>`;
    const [sso, password] = [...container.children];

    expect(sso instanceof HTMLElement && readAdminServerForm(sso)?.contentHtml).toContain('../../web-api/admin/sso');
    expect(password instanceof HTMLElement && readAdminServerForm(password)?.contentHtml).toContain('../web-api/change-password');
    const unrelated = document.createElement('section');
    unrelated.dataset.consoleSection = 'commerce';
    unrelated.innerHTML = '<h2>Commerce</h2>';
    expect(readAdminServerForm(unrelated)).toBeNull();
  });
});
