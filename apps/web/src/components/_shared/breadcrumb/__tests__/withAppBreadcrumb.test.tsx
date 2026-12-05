import { act, render, screen, waitFor } from '@testing-library/react';

import { withAppBreadcrumb } from '../withAppBreadcrumb';

let mockCrumbs: Array<{ view_id: string; is_private: boolean }> | undefined;
const mockGetShareDetail = jest.fn();
const mockCurrentUser = { email: 'owner@example.test' };

jest.mock('@/application/services/domains', () => ({
  AccessService: { getShareDetail: (...args: unknown[]) => mockGetShareDetail(...args) },
}));
jest.mock('@/components/app/app.hooks', () => ({
  useBreadcrumb: () => mockCrumbs,
  useCurrentWorkspaceId: () => 'workspace',
  useToView: () => jest.fn(),
}));
jest.mock('@/components/main/app.hooks', () => ({ useCurrentUser: () => mockCurrentUser }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/components/ui/progress', () => ({ Progress: () => <span>loading</span> }));

const Breadcrumb = withAppBreadcrumb(() => <div data-testid='breadcrumb' />);

beforeEach(() => {
  mockGetShareDetail.mockReset();
  mockCrumbs = [];
  window.history.replaceState({}, '', '/app/test');
});

it('does not request share details or show a space badge for an empty breadcrumb', () => {
  render(<Breadcrumb />);
  expect(screen.getByTestId('breadcrumb')).toBeTruthy();
  expect(mockGetShareDetail).not.toHaveBeenCalled();
  expect(screen.queryByText('teamSpace')).toBeNull();
});

it('ignores a previous page response when navigation has changed', async () => {
  let resolveFirst!: (result: { shared_with: Array<{ email: string }> }) => void;

  mockGetShareDetail.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
    .mockResolvedValueOnce({ shared_with: [{ email: 'owner@example.test' }] });
  mockCrumbs = [{ view_id: 'first', is_private: true }];
  const { rerender } = render(<Breadcrumb />);

  mockCrumbs = [{ view_id: 'second', is_private: true }];
  rerender(<Breadcrumb />);
  await waitFor(() => expect(screen.getByText('private')).toBeTruthy());
  await act(async () => { resolveFirst({ shared_with: [{ email: 'other@example.test' }] }); });
  expect(screen.queryByText('share')).toBeNull();
  expect(mockGetShareDetail).toHaveBeenLastCalledWith('workspace', 'second', ['second']);
});

it('discards a pending response when the breadcrumb becomes empty', async () => {
  let resolveFirst!: (result: { shared_with: Array<{ email: string }> }) => void;

  mockGetShareDetail.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
  mockCrumbs = [{ view_id: 'first', is_private: true }];
  const { rerender } = render(<Breadcrumb />);

  mockCrumbs = [];
  rerender(<Breadcrumb />);
  await act(async () => { resolveFirst({ shared_with: [{ email: 'other@example.test' }] }); });
  expect(screen.queryByText('share')).toBeNull();
  expect(screen.queryByText('teamSpace')).toBeNull();
  expect(screen.queryByText('loading')).toBeNull();
  expect(mockGetShareDetail).toHaveBeenCalledTimes(1);
});
