import { fireEvent, render, screen } from '@testing-library/react';

import { MeetingsNavButton } from '../MeetingsNavButton';

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate, useSearchParams: () => [new URLSearchParams()] }));
jest.mock('@/components/app/app.hooks', () => ({ useCurrentWorkspaceId: () => 'workspace' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('opens meetings without a separate new-note shortcut', () => {
  render(<MeetingsNavButton />);
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'meetings.nav' }));
  expect(mockNavigate).toHaveBeenCalledWith('/app/workspace?meetings=1');
});
