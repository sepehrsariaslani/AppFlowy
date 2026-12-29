import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoginCard, type LoginCopy } from './page';

const copy: LoginCopy = {
  brand: 'پنل مدیریت هم‌بافت',
  title: 'به هم‌بافت خوش آمدید',
  description: 'برای مدیریت سامانه وارد حساب خود شوید.',
  email: 'نشانی ایمیل',
  password: 'گذرواژه',
  required: 'الزامی',
  passwordOptional: 'اختیاری',
  passwordHint: 'اگر خالی بماند، پیوند ورود به ایمیل شما ارسال می‌شود.',
  loading: 'در حال انجام…',
  signIn: 'ورود به کنسول',
  signUp: 'ساخت حساب',
  switchToSignUp: 'حساب ندارید؟ ثبت‌نام کنید.',
  switchToSignIn: 'حساب دارید؟ وارد شوید.',
  oauthHeading: 'یا با حساب دیگری وارد شوید',
  support: 'برای دسترسی یا بازیابی حساب، با مدیر سامانه تماس بگیرید.',
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('admin console login card', () => {
  it('submits the real sign-in contract and preserves a requested redirect', () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(
      <LoginCard
        assetBase="/console/assets"
        copy={copy}
        providers={[]}
        redirectTo="/console/web/admin/home"
        signInUrl="/console/web-api/signin"
        signUpUrl="/console/web-api/signup"
      />,
    );

    const form = screen.getByRole('button', { name: copy.signIn }).closest('form');
    fireEvent.change(screen.getByRole('textbox', { name: /نشانی ایمیل/u }), {
      target: { value: 'admin@example.invalid' },
    });
    fireEvent.change(screen.getByLabelText(/گذرواژه/u), {
      target: { value: 'sample-password' },
    });
    expect(form?.getAttribute('hx-post')).toBe('/console/web-api/signin');
    expect(form?.getAttribute('hx-target')).toBe('#none');
    expect(new FormData(form!).get('redirect_to')).toBe('/console/web/admin/home');
    expect(new FormData(form!).get('email')).toBe('admin@example.invalid');
    expect(new FormData(form!).get('password')).toBe('sample-password');
    expect(screen.getByText('الزامی')).toBeTruthy();
    expect(process).toHaveBeenCalledWith(form);
  }, 15000);

  it('switches the same form to the existing signup endpoint and back', async () => {
    const process = vi.fn();
    vi.stubGlobal('htmx', { process });
    render(
      <LoginCard
        assetBase="/console/assets"
        copy={copy}
        providers={[]}
        signInUrl="/console/web-api/signin"
        signUpUrl="/console/web-api/signup"
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: copy.switchToSignUp }));
    const signupButton = await screen.findByRole('button', { name: copy.signUp });
    const form = signupButton.closest('form');
    await waitFor(() => expect(form?.getAttribute('hx-post')).toBe('/console/web-api/signup'));
    expect(process).toHaveBeenCalledWith(form);

    fireEvent.click(screen.getByRole('button', { name: copy.switchToSignIn }));
    await waitFor(() => expect(form?.getAttribute('hx-post')).toBe('/console/web-api/signin'));
  });

  it('renders only the OAuth providers supplied by the server', () => {
    render(
      <LoginCard
        assetBase="/console/assets"
        copy={copy}
        providers={[{ href: '/gotrue/google', name: 'Google' }]}
        signInUrl="/console/web-api/signin"
        signUpUrl="/console/web-api/signup"
      />,
    );

    expect(screen.getByRole('link', { name: 'Google' }).getAttribute('href')).toBe('/gotrue/google');
    expect(screen.queryByRole('link', { name: 'Apple' })).toBeNull();
  });
});
