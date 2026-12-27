import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

import { FileExplorerNavButton } from '../FileExplorerPage';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/app/app.hooks', () => ({ useCurrentWorkspaceId: () => 'workspace-a' }));

function Location() {
  const location = useLocation();
  return <output data-testid='location'>{location.pathname + location.search}</output>;
}

it('opens the current workspace files and closes the mobile navigation', () => {
  const onNavigate = jest.fn();

  render(<MemoryRouter initialEntries={['/app/workspace-a']}>
    <FileExplorerNavButton onNavigate={onNavigate} /><Location />
  </MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'fileExplorer.title' }));
  expect(screen.getByTestId('location').textContent).toBe('/app/workspace-a?files=1');
  expect(onNavigate).toHaveBeenCalledTimes(1);
});
