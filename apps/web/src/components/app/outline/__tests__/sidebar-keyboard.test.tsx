import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import { handleSidebarTitleKey } from '../sidebar-keyboard';

function Fixture({ rtl = false }: { rtl?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div data-sidebar-keyboard-tree dir={rtl ? 'rtl' : 'ltr'}>
      <button style={{ direction: rtl ? 'rtl' : 'ltr' }} data-sidebar-keyboard-row='space' onKeyDown={event => handleSidebarTitleKey(event, { expanded, canExpand: true, toggle: setExpanded })}>Space</button>
      <div aria-hidden={!expanded}>
        <button style={{ direction: rtl ? 'rtl' : 'ltr' }} data-sidebar-keyboard-row='child' data-sidebar-parent='space' onKeyDown={event => handleSidebarTitleKey(event, { expanded: false, canExpand: false, toggle: () => undefined })}>Child</button>
      </div>
      <button data-sidebar-keyboard-row='next' onKeyDown={event => handleSidebarTitleKey(event, { expanded: false, canExpand: false, toggle: () => undefined })}>Next</button>
      <button>Action</button>
    </div>
  );
}

describe('sidebar keyboard navigation', () => {
  it('skips collapsed children and unrelated actions, opens and closes logical branches', () => {
    render(<Fixture />);
    const space = screen.getByText('Space');
    const child = screen.getByText('Child');
    const next = screen.getByText('Next');
    space.focus();
    fireEvent.keyDown(space, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(next);
    fireEvent.keyDown(next, { key: 'Home' });
    expect(document.activeElement).toBe(space);
    fireEvent.keyDown(space, { key: 'ArrowRight' });
    fireEvent.keyDown(space, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(child);
    fireEvent.keyDown(child, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(space);
    fireEvent.keyDown(space, { key: 'ArrowLeft' });
    fireEvent.keyDown(space, { key: 'End' });
    expect(document.activeElement).toBe(next);
  });
  it('mirrors expand and collapse keys in RTL and respects modifier shortcuts', () => {
    render(<Fixture rtl />);
    const space = screen.getByText('Space');
    const child = screen.getByText('Child');
    space.focus();
    fireEvent.keyDown(space, { key: 'ArrowLeft', altKey: true });
    expect(child.closest('[aria-hidden]')?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.keyDown(space, { key: 'ArrowLeft' });
    fireEvent.keyDown(space, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(child);
    fireEvent.keyDown(child, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(space);
  });
});
