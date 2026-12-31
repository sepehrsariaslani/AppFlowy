import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { AdminCommerce, readAdminCommerce } from './page';

afterEach(cleanup);

describe('admin commerce data adapter', () => {
  it('keeps only server metrics, enabled state, creation forms, and real finance records', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <section data-console-section="commerce" hx-get="../../web/components/admin/commerce">
        <h2>Commerce</h2><p>Live commerce data.</p><p class="admin-commerce-notice">Checkout is unavailable.</p><p class="admin-commerce-overview-unavailable">Summary unavailable.</p>
        <dl class="admin-commerce-metrics">
          <div class="admin-dashboard-metric"><dt>Revenue</dt><dd><bdi dir="ltr">10,000</bdi></dd></div>
          <div class="admin-dashboard-metric"><dt>Paid orders with unrecorded fees</dt><dd><bdi dir="ltr">2</bdi></dd></div>
        </dl>
        <div class="admin-commerce-forms">
          <form hx-post="../../web-api/admin/commerce/orders" hx-target="#commerce-payment-link"><button type="submit" disabled>Create payment link</button></form>
          <form hx-post="../../web-api/admin/commerce/expenses" hx-target="#none"><button type="submit">Record expense</button></form>
        </div>
        <h3>Orders</h3><div role="region" aria-label="Orders"><table><thead><tr><th>Order</th><th>Status</th></tr></thead><tbody>
          <tr><td><bdi dir="ltr">order-1</bdi></td><td>Paid</td></tr>
        </tbody></table></div>
        <nav class="admin-workspace-pagination" aria-label="Orders"><button type="button" hx-target="closest section" hx-swap="outerHTML" hx-get="../../web/components/admin/commerce?orders_page=2&amp;expenses_page=1">Next</button><span>Page 1</span></nav>
        <h3>Subscriptions</h3><p>No subscriptions.</p>
        <h3>Expenses</h3><div role="region" aria-label="Expenses"><table><thead><tr><th>Category</th><th>Actions</th></tr></thead><tbody>
          <tr><td>Hosting</td><td><form hx-post="../../web-api/admin/commerce/expenses/7/void" hx-target="#none"><input name="reason" /><button type="submit">Void</button></form></td></tr>
        </tbody></table></div>
        <nav class="admin-workspace-pagination" aria-label="Expenses"><button type="button" hx-target="closest section" hx-swap="outerHTML" hx-get="../../web/components/admin/commerce?orders_page=1&amp;expenses_page=2">Next</button><span>Page 1</span></nav>
      </section>`;
    const section = container.firstElementChild;
    if (!(section instanceof HTMLElement)) throw new Error('commerce fixture is missing');
    const model = readAdminCommerce(section);

    expect(model?.title).toBe('Commerce');
    expect(model?.checkoutNotice).toBe('Checkout is unavailable.');
    expect(model?.overviewUnavailable).toBe('Summary unavailable.');
    expect(model?.metrics).toEqual([
      { id: 'commerce-metric-0', label: 'Revenue', value: '10,000' },
      { id: 'commerce-metric-1', label: 'Paid orders with unrecorded fees', value: '2' },
    ]);
    expect(model?.refreshUrl).toBe('../../web/components/admin/commerce');
    expect(model?.formsHtml).toContain('../../web-api/admin/commerce/orders');
    expect(model?.formsHtml).toContain('disabled=""');
    expect(model?.tables.map((table) => [table.title, table.rows.length, table.emptyMessage])).toEqual([
      ['Orders', 1, ''],
      ['Subscriptions', 0, 'No subscriptions.'],
      ['Expenses', 1, ''],
    ]);
    expect(model?.tables.map((table) => table.paginationHtml.includes('hx-get="../../web/components/admin/commerce?'))).toEqual([true, false, true]);
    expect(model?.tables[0]?.paginationHtml).toContain('orders_page=2&amp;expenses_page=1');
    expect(model?.tables[2]?.rows[0]?.cells[1]?.html).toContain('../../web-api/admin/commerce/expenses/7/void');
  });

  it('renders the real server pagination controls for orders and expenses', () => {
    const copy = {
      search: 'Search', searchHint: 'Search loaded records.', clearSearch: 'Clear search', noResults: 'No results.',
      missingFeesMetricLabel: 'Paid orders with unrecorded fees',
      missingFeesWarning: 'Gateway fees are missing for {count} paid orders; estimated profit may be overstated.',
      capabilitiesTitle: 'Other finance tools', capabilitiesStatus: 'Server API required', retry: 'Retry', capabilities: [],
    };
    render(
      <AdminCommerce
        copy={copy}
        model={{
          title: 'Payments', description: '', checkoutNotice: '', overviewUnavailable: '', refreshUrl: '', metrics: [], formsHtml: '',
          tables: [
            { id: 'orders', title: 'Orders', emptyMessage: 'No orders.', headers: ['Order'], rows: [], paginationHtml: '<nav class="admin-workspace-pagination" aria-label="Orders"><button type="button" hx-get="/orders?page=2">Next</button></nav>' },
            { id: 'expenses', title: 'Expenses', emptyMessage: 'No expenses.', headers: ['Expense'], rows: [], paginationHtml: '<nav class="admin-workspace-pagination" aria-label="Expenses"><button type="button" hx-get="/expenses?page=2">Next</button></nav>' },
          ],
        }}
      />,
    );

    expect(screen.getByRole('navigation', { name: 'Orders' }).querySelector('button')?.getAttribute('hx-get')).toBe('/orders?page=2');
    expect(screen.getByRole('navigation', { name: 'Expenses' }).querySelector('button')?.getAttribute('hx-get')).toBe('/expenses?page=2');
  });

  it.each([
    ['2', true],
    ['0', false],
  ])('warns only when paid orders are missing gateway fees (count %s)', (count, shouldWarn) => {
    const warning = 'Gateway fees are missing for {count} paid orders; estimated profit may be overstated.';
    render(
      <AdminCommerce
        copy={{
          search: 'Search', searchHint: 'Search loaded records.', clearSearch: 'Clear search', noResults: 'No results.',
          missingFeesMetricLabel: 'Paid orders with unrecorded fees', missingFeesWarning: warning,
          capabilitiesTitle: 'Other finance tools', capabilitiesStatus: 'Server API required', retry: 'Retry', capabilities: [],
        }}
        model={{
          title: 'Payments', description: '', checkoutNotice: '', overviewUnavailable: '', refreshUrl: '', formsHtml: '', tables: [],
          metrics: [{ id: 'missing-fees', label: 'Paid orders with unrecorded fees', value: count }],
        }}
      />,
    );

    if (shouldWarn) {
      expect(screen.getByText(warning.replace('{count}', new Intl.NumberFormat('fa-IR').format(Number(count))))).toBeTruthy();
    } else {
      expect(screen.queryByText(/Gateway fees are missing/)).toBeNull();
    }
  });

  it('states that pricing, invoices, and Zibal need server support', () => {
    render(
      <AdminCommerce
        copy={{
          search: 'Search', searchHint: 'Search loaded records.', clearSearch: 'Clear search', noResults: 'No results.',
          missingFeesMetricLabel: 'Paid orders with unrecorded fees',
          missingFeesWarning: 'Gateway fees are missing for {count} paid orders; estimated profit may be overstated.',
          capabilitiesTitle: 'Other finance tools', capabilitiesStatus: 'Server API required', retry: 'Retry',
          capabilities: [
            { title: 'Plan pricing', description: 'Fixed prices; no admin API.' },
            { title: 'Invoices', description: 'No separate invoice API.' },
            { title: 'Zibal', description: 'Current checkout uses Zarinpal.' },
          ],
        }}
        model={{
          title: 'Payments', description: '', checkoutNotice: '', overviewUnavailable: '', refreshUrl: '', metrics: [], formsHtml: '', tables: [],
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Other finance tools' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Plan pricing' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Invoices' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Zibal' })).toBeTruthy();
    expect(screen.getByText('Current checkout uses Zarinpal.')).toBeTruthy();
  });

  it('shows the unavailable sales summary and offers a server-backed retry', () => {
    const trigger = document.createElement('button');
    trigger.id = 'console-legacy-nav-commerce';
    const retry = vi.fn();
    trigger.addEventListener('click', retry);
    document.body.append(trigger);
    render(
      <AdminCommerce
        copy={{
          search: 'Search', searchHint: 'Search loaded records.', clearSearch: 'Clear search', noResults: 'No results.',
          missingFeesMetricLabel: 'Paid orders with unrecorded fees', missingFeesWarning: 'Fees missing.',
          capabilitiesTitle: 'Other finance tools', capabilitiesStatus: 'Server API required', retry: 'Retry', capabilities: [],
        }}
        model={{
          title: 'Payments', description: '', checkoutNotice: '', overviewUnavailable: 'Summary unavailable.',
          refreshUrl: '', metrics: [], formsHtml: '', tables: [],
        }}
      />,
    );

    expect(screen.getByText('Summary unavailable.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalledOnce();
    trigger.remove();
  });
});
