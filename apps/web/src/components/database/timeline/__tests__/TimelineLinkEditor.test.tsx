import { fireEvent, render, screen } from '@testing-library/react';

import { TimelineDependencyType } from '@/application/database-yjs/database.type';

import { TimelineLinkEditor, parseTimelineLinkLag } from '../TimelineLinkEditor';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { dir: () => 'rtl', resolvedLanguage: 'fa' } }),
}));

const selection = { predecessorId: 'a', successorId: 'b', x: 100, y: 120 };
const original = { type: TimelineDependencyType.FinishToStart, lag: 2 };

function editor(onChange: jest.Mock, link = original, readOnly = false) {
  return (
    <TimelineLinkEditor selection={selection} link={link} predecessorTitle='طراحی' successorTitle='تحویل'
      readOnly={readOnly} onChange={onChange} onRemove={jest.fn()} onClose={jest.fn()} />
  );
}

describe('editing a Timeline dependency', () => {
  it.each([['۳', 3], ['−۱۲', -12], ['  +٣  ', 3], ['-0', 0], ['36500', 36500]])(
    'reads %s as a signed whole number of days',
    (raw, expected) => expect(parseTimelineLinkLag(String(raw))).toBe(expected)
  );

  it.each(['', ' ', '۱٫۵', '3.2', '1e2', '1,4', '۱٬۲', '36501', '-36501', '9007199254740992'])(
    'rejects %s instead of coercing or rounding the lag',
    (raw) => expect(parseTimelineLinkLag(raw)).toBeUndefined()
  );

  it('changes type and Persian lag together on submit, never on blur', () => {
    const onChange = jest.fn();

    render(editor(onChange));
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'timeline.link.lag' });
    const types = screen.getByRole<HTMLInputElement>('radio', { name: 'timeline.link.startToStart' });

    expect(screen.getByTestId('timeline-link-editor').getAttribute('dir')).toBe('rtl');
    expect(input.value).toBe('۲');
    fireEvent.change(input, { target: { value: '−۳' } });
    fireEvent.blur(input);
    fireEvent.click(types);
    expect(types.checked).toBe(true);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'timeline.link.apply' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ type: TimelineDependencyType.StartToStart, lag: -3 });
  });

  it('shows an error for an empty draft and keeps the original value untouched', () => {
    const onChange = jest.fn();

    render(editor(onChange));
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'timeline.link.lag' });

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'timeline.link.apply' }));
    expect(screen.getByRole('alert').textContent).toBe('timeline.link.invalidLag');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '۰' } });
    fireEvent.submit(input.form!);
    expect(onChange).toHaveBeenCalledWith({ ...original, lag: 0 });
  });

  it('drops a draft when the same link changes remotely and blocks submission after access is lost', () => {
    const onChange = jest.fn();
    const { rerender } = render(editor(onChange));
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'timeline.link.lag' });
    const incoming = { type: TimelineDependencyType.FinishToFinish, lag: 4 };

    fireEvent.change(input, { target: { value: '۸' } });
    rerender(editor(onChange, incoming));
    expect(input.value).toBe('۴');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'timeline.link.finishToFinish' }).checked).toBe(true);
    fireEvent.change(input, { target: { value: '۶' } });
    rerender(editor(onChange, incoming, true));
    expect(input.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'timeline.link.apply' })).toBeNull();
    expect(screen.queryByTestId('timeline-link-remove')).toBeNull();
    fireEvent.submit(input.form!);
    expect(onChange).not.toHaveBeenCalled();
  });
});
