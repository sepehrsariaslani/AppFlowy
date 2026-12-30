import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdminServerForm, readAdminServerForm } from './page';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function parseSection(html: string, selector: string) {
  const container = document.createElement('div');
  container.innerHTML = html;
  const section = container.querySelector<HTMLElement>(selector);
  if (!section) throw new Error('form fixture is missing');
  const model = readAdminServerForm(section);
  if (!model) throw new Error('form fixture is unsupported');
  return model;
}

describe('admin server forms', () => {
  it('renders the real create-user endpoint with Astryx fields and native validation', () => {
    const model = parseSection(`
      <section data-console-section="create-user">
        <h2>ساخت کاربر</h2><p>برای ساخت کاربر، ایمیل الزامی است.</p>
        <form class="admin-user-form" hx-post="../../web-api/admin/user" hx-target="#none">
          <div class="admin-user-form-field">
            <label for="email">ایمیل</label><input id="email" name="email" inputmode="email" dir="ltr"
              aria-describedby="email-help" data-console-required-error="email-required" required />
            <small id="email-help">نشانی ایمیل را کامل وارد کنید.</small>
            <small id="email-required" class="admin-field-error" role="alert" hidden>ایمیل را وارد کنید.</small>
          </div>
          <div class="admin-user-form-field">
            <label for="password">رمز عبور</label><input id="password" name="password" type="password"
              autocomplete="new-password" dir="ltr" aria-describedby="password-help"
              data-console-required-error="password-required" required />
            <small id="password-help">یک رمز عبور انتخاب کنید.</small>
            <small id="password-required" class="admin-field-error" role="alert" hidden>رمز را وارد کنید.</small>
          </div>
          <div class="admin-user-form-field"><label for="verify">تأیید ایمیل</label>
            <select id="verify" name="require_email_verification" aria-describedby="verify-help">
              <option value="false">خیر</option><option value="true">بله</option>
            </select><small id="verify-help">وضعیت تأیید ایمیل.</small>
          </div>
          <button type="submit">ساخت کاربر</button>
        </form>
      </section>`, '[data-console-section="create-user"]');

    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(<AdminServerForm model={model} requiredText="الزامی" />);

    const form = screen.getByRole('button', { name: 'ساخت کاربر' }).closest('form');
    const email = document.querySelector<HTMLInputElement>('input[name="email"]');
    const password = document.querySelector<HTMLInputElement>('input[name="password"]');
    const verification = document.querySelector<HTMLSelectElement>('select[name="require_email_verification"]');
    expect(form?.getAttribute('hx-post')).toBe('../../web-api/admin/user');
    expect(form?.getAttribute('hx-target')).toBe('#none');
    expect(email?.required).toBe(true);
    expect(email?.getAttribute('data-console-required-error')).toBe('email-required');
    expect(email?.getAttribute('aria-describedby')).toBe('email-help');
    expect(password?.autocomplete).toBe('new-password');
    expect(password?.type).toBe('password');
    expect(verification?.name).toBe('require_email_verification');
    expect(new FormData(form as HTMLFormElement).get('require_email_verification')).toBe('false');
    expect(document.getElementById('email-required')?.textContent).toBe('ایمیل را وارد کنید.');
    expect(email?.closest('.astryx-field')?.textContent).toContain('الزامی');
    expect(screen.getByRole('button', { name: 'ساخت کاربر' }).querySelector('svg')).toBeTruthy();
    expect(process).toHaveBeenCalledWith(document.getElementById('admin-server-form-create-user'));
  });

  it('keeps SSO and password endpoints, field names, and button labels', () => {
    const sso = parseSection(`
      <section data-console-section="create-sso"><h2>افزودن SSO</h2>
        <form hx-post="../../web-api/admin/sso" hx-target="#none">
          <div><label for="sso-type">نوع ورود</label><select id="sso-type" name="type"><option value="saml">SAML</option></select></div>
          <div><label for="metadata">نشانی فراداده</label><input id="metadata" name="metadata_url" inputmode="url" dir="ltr" /></div>
          <button type="submit">افزودن ارائه‌دهنده</button>
        </form>
      </section>`, '[data-console-section="create-sso"]');
    const password = parseSection(`
      <section data-console-section="change-password"><h2>تغییر رمز</h2>
        <form hx-post="../web-api/change-password" hx-target="#none">
          <label for="new-password">رمز جدید</label><input id="new-password" type="password" name="new_password" required />
          <label for="confirm-password">تکرار رمز</label><input id="confirm-password" type="password" name="confirm_password" required />
          <button type="submit">ثبت تغییر</button>
        </form>
      </section>`, '[data-console-section="change-password"]');

    const ssoContainer = document.createElement('div');
    const passwordContainer = document.createElement('div');
    render(<AdminServerForm model={sso} requiredText="الزامی" />, { container: ssoContainer });
    render(<AdminServerForm model={password} requiredText="الزامی" />, { container: passwordContainer });

    expect(ssoContainer.querySelector('form')?.getAttribute('hx-post')).toBe('../../web-api/admin/sso');
    expect((ssoContainer.querySelector('input[name="metadata_url"]') as HTMLInputElement).inputMode).toBe('url');
    expect(passwordContainer.querySelector('form')?.getAttribute('hx-post')).toBe('../web-api/change-password');
    expect(passwordContainer.querySelector('input[name="new_password"]')?.getAttribute('required')).not.toBeNull();
    expect(passwordContainer.querySelector('input[name="confirm_password"]')?.getAttribute('required')).not.toBeNull();
    expect(passwordContainer.querySelector('button[type="submit"]')?.textContent).toContain('ثبت تغییر');
  });

  it('rejects unsupported, incomplete, and unlabeled forms so the legacy server form remains intact', () => {
    const unrelated = document.createElement('section');
    unrelated.dataset.consoleSection = 'commerce';
    unrelated.innerHTML = '<h2>Commerce</h2>';
    expect(readAdminServerForm(unrelated)).toBeNull();

    const incomplete = document.createElement('section');
    incomplete.dataset.consoleSection = 'create-user';
    incomplete.innerHTML = '<h2>New user</h2><form><input name="email"><button type="submit">Create</button></form>';
    expect(readAdminServerForm(incomplete)).toBeNull();
  });
});
