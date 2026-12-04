import { fireEvent, render, screen, within } from '@testing-library/react';

import { GridSubItemLeading } from '../GridSubItemLeading';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe('GridSubItemLeading', () => {
  it('reserves the same 22px title lane for root leaves and expandable parents', () => {
    render(
      <>
        <GridSubItemLeading rowId='leaf' depth={0} childCount={0} expanded={false} onToggle={jest.fn()} />
        <GridSubItemLeading rowId='parent' depth={0} childCount={1} expanded={false} onToggle={jest.fn()} />
      </>
    );

    const leaf = screen.getByTestId('grid-sub-items-leading-leaf');
    const parent = screen.getByTestId('grid-sub-items-leading-parent');

    expect(leaf.style.width).toBe('22px');
    expect(leaf.style.marginInlineStart).toBe(parent.style.marginInlineStart);
    expect(parent.style.width).toBe(leaf.style.width);
    expect(within(leaf).queryByRole('button')).toBeNull();
    expect(within(parent).getByRole('button')).toBeTruthy();
  });

  it('uses logical indentation in RTL and caps it at five levels', () => {
    render(
      <div dir='rtl'>
        <GridSubItemLeading rowId='shallow' depth={2} childCount={0} expanded={false} />
        <GridSubItemLeading rowId='deep' depth={9} childCount={0} expanded={false} />
      </div>
    );

    expect(screen.getByTestId('grid-sub-items-leading-shallow').style.marginInlineStart).toBe('24px');
    expect(screen.getByTestId('grid-sub-items-leading-deep').style.marginInlineStart).toBe('60px');
  });

  it('preserves expanded semantics and does not trigger the surrounding cell on toggle', () => {
    const cellClick = jest.fn();
    const toggle = jest.fn();
    const { rerender } = render(
      <div onClick={cellClick}>
        <GridSubItemLeading rowId='parent' depth={0} childCount={1} expanded={false} onToggle={toggle} />
      </div>
    );
    const button = screen.getByRole('button', { name: 'nativeSubItems.expand' });

    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(toggle).toHaveBeenCalledWith('parent');
    expect(cellClick).not.toHaveBeenCalled();

    rerender(<GridSubItemLeading rowId='parent' depth={0} childCount={1} expanded onToggle={toggle} />);
    expect(screen.getByRole('button', { name: 'nativeSubItems.collapse' }).getAttribute('aria-expanded')).toBe('true');
  });
});
