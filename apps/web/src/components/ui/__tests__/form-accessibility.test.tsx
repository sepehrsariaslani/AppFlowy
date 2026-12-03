import { render, screen } from '@testing-library/react';

import { Input } from '../input';
import { SearchInput } from '../search-input';
import { PasswordInput } from '../password-input';
import { TextareaAutosize } from '../textarea-autosize';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }),
}));

describe('shared form accessibility', () => {
  it('exposes destructive fields as invalid to assistive technology', () => {
    render(<>
      <Input variant='destructive' aria-label='Input' />
      <SearchInput variant='destructive' aria-label='Search' />
      <PasswordInput variant='destructive' aria-label='Password' />
      <TextareaAutosize variant='destructive' aria-label='Textarea' />
    </>);
    for (const name of ['Input', 'Search', 'Password', 'Textarea']) {
      expect(screen.getByLabelText(name).getAttribute('aria-invalid')).toBe('true');
    }
  });

  it('keeps ghost input keyboard focus visible and preserves invalid subtype', () => {
    render(<Input variant='ghost' aria-label='Input' aria-invalid='spelling' />);
    const field = screen.getByLabelText('Input');
    expect(field.className).toContain('focus-visible:ring-1');
    expect(field.getAttribute('aria-invalid')).toBe('spelling');
  });
});
