import { fireEvent, render, screen } from '@testing-library/react';

import { PasswordInput } from '@/components/ui/password-input';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }),
}));

describe('PasswordInput', () => {
  it('can toggle via the keyboard-accessible native button without submitting', () => {
    const onSubmit = jest.fn((event) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <PasswordInput aria-label='Password' defaultValue='example' />
      </form>
    );
    const field = screen.getByLabelText<HTMLInputElement>('Password');
    const toggle = screen.getByRole<HTMLButtonElement>('button', { name: 'show password' });
    expect(toggle.tabIndex).toBe(0);
    expect(toggle.type).toBe('button');
    toggle.focus();
    fireEvent.click(toggle);
    expect(field.type).toBe('text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(field.type).toBe('password');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    { disabled: true, inputPropsDisabled: false },
    { disabled: false, inputPropsDisabled: true },
  ])(
    'disables the input and visibility control when either disabled source is true',
    ({ disabled, inputPropsDisabled }) => {
      render(
        <PasswordInput
          disabled={disabled}
          inputProps={{
            'aria-label': 'Password',
            disabled: inputPropsDisabled,
          }}
        />
      );

      expect(screen.getByLabelText<HTMLInputElement>('Password').disabled).toBe(true);
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'show password' }).disabled).toBe(true);
    }
  );
});
