import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { UIVariant, View, ViewLayout } from '@/application/types';

import Breadcrumb from '../Breadcrumb';
import BreadcrumbItem from '../BreadcrumbItem';
import { notify } from '@/components/_shared/notify';

jest.mock('@mui/material', () => ({ ...jest.requireActual('@mui/material'), useMediaQuery: () => false }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('../useBreadcrumbTitle', () => ({ useBreadcrumbTitle: (view: View) => view.name }));
jest.mock('@/components/_shared/view-icon/PageIcon', () => () => null);
jest.mock('@/components/_shared/view-icon/PublishIcon', () => () => null);
jest.mock('@/components/_shared/view-icon/SpaceIcon', () => () => null);
jest.mock('@/components/_shared/notify', () => ({ notify: { error: jest.fn() } }));
jest.mock('@/utils/platform', () => ({ getPlatform: () => ({ isMobile: false }) }));

function page(id: string, extra: View['extra'] = null): View {
  return {
    view_id: id,
    parent_view_id: '',
    name: id,
    layout: ViewLayout.Document,
    extra,
    icon: null,
    children: [],
    is_published: false,
    is_private: false,
  };
}

describe('breadcrumb navigation', () => {
  it('navigates to the selected ancestor, not the current database tab query', async () => {
    const toView = jest.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/app/current?v=other-tab']}>
        <BreadcrumbItem crumb={page('parent')} toView={toView} variant={UIVariant.App} />
      </MemoryRouter>
    );

    const button = screen.getByRole('button', { name: 'parent' });

    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    await waitFor(() => expect(toView).toHaveBeenCalledWith('parent'));
  });

  it('keeps spaces, the current page and unpublished public ancestors non-interactive', () => {
    const toView = jest.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <BreadcrumbItem crumb={page('space', { is_space: true })} toView={toView} variant={UIVariant.App} />
        <BreadcrumbItem crumb={{ ...page('modern-space'), is_space: true }} toView={toView} variant={UIVariant.App} />
        <BreadcrumbItem crumb={{ ...page('root'), workspace_id: 'root' }} toView={toView} variant={UIVariant.App} />
        <BreadcrumbItem crumb={page('current')} current disableClick toView={toView} variant={UIVariant.App} />
        <BreadcrumbItem crumb={page('unpublished')} toView={toView} variant={UIVariant.Publish} />
      </MemoryRouter>
    );

    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByText('root')).toBeNull();
    expect(screen.getByTestId('breadcrumb-item-current').getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByText('unpublished'));
    expect(toView).not.toHaveBeenCalled();
  });

  it('reports a failed navigation without closing the menu', async () => {
    const toView = jest.fn().mockRejectedValue(new Error('denied'));
    const onNavigate = jest.fn();

    render(<BreadcrumbItem crumb={page('parent')} toView={toView} onNavigate={onNavigate} variant={UIVariant.App} />);
    fireEvent.click(screen.getByRole('button', { name: 'parent' }));
    await waitFor(() => expect(notify.error).toHaveBeenCalledWith('breadcrumbs.navigationFailed'));
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('filters hidden containers before computing the compact path and overflow menu', async () => {
    const toView = jest.fn().mockResolvedValue(undefined);
    const crumbs = [
      page('hidden', { is_hidden_space: true }),
      page('first'),
      page('second'),
      page('third'),
      page('current'),
    ];

    render(
      <MemoryRouter>
        <Breadcrumb crumbs={crumbs} toView={toView} variant={UIVariant.App} />
      </MemoryRouter>
    );

    expect(screen.queryByText('hidden')).toBeNull();
    expect(screen.getByRole('button', { name: 'first' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'breadcrumbs.label' }));
    const hiddenParent = await screen.findByRole('button', { name: 'second' });

    expect(screen.queryByText('hidden')).toBeNull();
    fireEvent.click(hiddenParent);
    await waitFor(() => expect(toView).toHaveBeenCalledWith('second'));
  });
});
