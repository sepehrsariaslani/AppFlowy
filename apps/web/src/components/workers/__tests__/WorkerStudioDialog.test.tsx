import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { WorkerStudioDialog } from '../WorkerStudioDialog';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'fa' } }) }));
jest.mock('../WorkerFrame', () => ({ WorkerFrame: () => null }));

it('opens the studio when launched from the custom component picker', async () => {
  render(<MemoryRouter initialEntries={['/app/workspace?agents=agents&workerStudio=1']}>
    <WorkerStudioDialog workspaceId='workspace' onManageAI={jest.fn()} />
  </MemoryRouter>);

  expect(await screen.findByTitle('workerPlatform.studio')).toBeTruthy();
  expect(screen.getByText('workerPlatform.studioNotice')).toBeTruthy();
});

it('keeps the studio closed when the launch query is absent', () => {
  render(<MemoryRouter initialEntries={['/app/workspace?agents=agents']}>
    <WorkerStudioDialog workspaceId='workspace' onManageAI={jest.fn()} />
  </MemoryRouter>);

  expect(screen.queryByTitle('workerPlatform.studio')).toBeNull();
});
