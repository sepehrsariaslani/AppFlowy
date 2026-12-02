import { fireEvent, render, screen } from '@testing-library/react';

import { TagsInput } from '../TagsInput';
import { SelectOptionColor } from '@/application/database-yjs/fields/select-option/select_option.type';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: () => 'حذف برچسب' }),
}));

const tags = [{ id: 'real-id', text: 'طراحی', color: SelectOptionColor.OptionColor1 }];

describe('TagsInput', () => {
  it('exposes a named native removal button and returns focus to the input', () => {
    const onTagsChange = jest.fn();
    render(<TagsInput tags={tags} onTagsChange={onTagsChange} aria-label='Search' />);
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'حذف برچسب: طراحی' });
    expect(button.tabIndex).toBe(0);
    expect(button.type).toBe('button');
    expect(button.className).toContain('[@media(pointer:coarse)]:h-11');
    button.focus();
    fireEvent.click(button);
    expect(onTagsChange).toHaveBeenCalledWith([]);
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });

  it.each([{ disabled: true }, { readOnly: true }, { inputProps: { disabled: true } }])(
    'blocks removal in disabled or read-only states',
    (props) => {
      const onTagsChange = jest.fn();
      render(<TagsInput tags={tags} onTagsChange={onTagsChange} {...props} />);
      const button = screen.getByRole<HTMLButtonElement>('button');
      expect(button.disabled).toBe(true);
      fireEvent.click(button);
      fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Backspace' });
      expect(onTagsChange).not.toHaveBeenCalled();
    }
  );

  it('lets the consumer own Enter and ignores IME composition', () => {
    const onTagsChange = jest.fn();
    const onKeyDown = jest.fn((e: React.KeyboardEvent<HTMLInputElement>) => e.preventDefault());
    render(<TagsInput tags={tags} onTagsChange={onTagsChange} inputValue='new' onKeyDown={onKeyDown} />);
    const input = screen.getByRole('textbox');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(onKeyDown).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onTagsChange).not.toHaveBeenCalled();
  });

  it('removes the last existing ID with Backspace when the search is empty', () => {
    const onTagsChange = jest.fn();
    render(<TagsInput tags={tags} onTagsChange={onTagsChange} />);
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Backspace' });
    expect(onTagsChange).toHaveBeenCalledWith([]);
  });
});
