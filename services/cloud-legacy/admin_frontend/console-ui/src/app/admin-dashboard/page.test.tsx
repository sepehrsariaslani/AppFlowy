import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdminDashboard, type AdminDashboardAnalyticsCopy } from './page';

const analyticsCopy: AdminDashboardAnalyticsCopy = {
  title: 'Product activity',
  description: 'First-party activity totals for the last 7 days.',
  pageViews: 'Page views',
  impressions: 'Impressions',
  clicks: 'Clicks',
  loading: 'Loading product activity…',
  unavailable: 'Product activity could not be loaded.',
  retry: 'Try again',
  details: 'View full analytics',
};

function response(ok: boolean, totals?: { page_views: number; impressions: number; clicks: number }) {
  return {
    ok,
    status: ok ? 200 : 503,
    json: async () => ({ data: { totals } }),
  };
}

function renderDashboard(onOpenAnalytics = vi.fn()) {
  return {
    onOpenAnalytics,
    ...render(
      <AdminDashboard
        analyticsCopy={analyticsCopy}
        analyticsUrl="/console/web/admin/analytics"
        description=""
        metrics={[]}
        onOpenAnalytics={onOpenAnalytics}
        section="dashboard"
        serviceDescription=""
        serviceHeading="Services"
        services={[]}
        title="Overview"
      />,
    ),
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('admin dashboard analytics summary', () => {
  it('loads real seven-day totals and opens the detailed analytics module', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(true, { page_views: 1234, impressions: 456, clicks: 78 }));
    vi.stubGlobal('fetch', fetchMock);
    const { onOpenAnalytics } = renderDashboard();

    await waitFor(() => expect(screen.getByRole('heading', { name: /1[,.٬]?234|۱٬۲۳۴/ })).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith('/console/web/admin/analytics?days=7&group=event', expect.objectContaining({
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    }));
    expect(screen.getByText('Page views')).toBeTruthy();
    expect(screen.getByText('Impressions')).toBeTruthy();
    expect(screen.getByText('Clicks')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'View full analytics' }));
    expect(onOpenAnalytics).toHaveBeenCalledOnce();
  });

  it('shows an unavailable state and retries after an API failure', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(false))
      .mockResolvedValueOnce(response(true, { page_views: 10, impressions: 20, clicks: 3 }));
    vi.stubGlobal('fetch', fetchMock);
    renderDashboard();

    expect(await screen.findByText('Product activity could not be loaded.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull());
  });
});
