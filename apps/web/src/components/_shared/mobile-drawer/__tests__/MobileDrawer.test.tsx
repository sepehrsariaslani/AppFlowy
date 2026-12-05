import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import { MobileDrawer } from '../MobileDrawer';

function Fixture({ anchor }: { anchor: 'left' | 'bottom' }) {
  const [open, setOpen] = useState(false);

  return (
    <MobileDrawer
      anchor={anchor}
      onClose={() => setOpen(false)}
      onOpen={() => setOpen(true)}
      open={open}
      showPuller={false}
      triggerNode={<button type='button'>Open drawer</button>}
    >
      <button type='button' onClick={() => setOpen(false)}>Close drawer</button>
    </MobileDrawer>
  );
}

test.each(['left', 'bottom'] as const)('opens, closes and reopens the %s mobile drawer', async (anchor) => {
  render(<Fixture anchor={anchor} />);

  fireEvent.click(screen.getByRole('button', { name: 'Open drawer' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Close drawer' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Close drawer' })).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Open drawer' }));
  expect(await screen.findByRole('button', { name: 'Close drawer' })).toBeTruthy();
});
