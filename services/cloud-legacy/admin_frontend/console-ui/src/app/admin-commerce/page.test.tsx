import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';

import { AdminCommerce, readAdminCommerce } from './page';

describe('admin commerce data adapter', () => {
  it('keeps only server metrics, enabled state, creation forms, and real finance records', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <section data-console-section="commerce" hx-get="../../web/components/admin/commerce">
        <h2>Commerce</h2><p>Live commerce data.</p><p class="admin-commerce-notice">Checkout is unavailable.</p>
        <dl class="admin-commerce-metrics"><div class="admin-dashboard-metric"><dt>Revenue</dt><dd><bdi dir="ltr">10,000</bdi></dd></div></dl>
        <div class="admin-commerce-forms">
          <form hx-post="../../web-api/admin/commerce/orders" hx-target="#commerce-payment-link"><button type="submit" disabled>Create payment link</button></form>
          <form hx-post="../../web-api/admin/commerce/expenses" hx-target="#none"><button type="submit">Record expense</button></form>
        </div>
        <h3>Orders</h3><div role="region" aria-label="Orders"><table><thead><tr><th>Order</th><th>Status</th></tr></thead><tbody>
          <tr><td><bdi dir="ltr">order-1</bdi></td><td>Paid</td></tr>
        </tbody></table></div>
        <h3>Subscriptions</h3><p>No subscriptions.</p>
        <h3>Expenses</h3><div role="region" aria-label="Expenses"><table><thead><tr><th>Category</th><th>Actions</th></tr></thead><tbody>
          <tr><td>Hosting</td><td><form hx-post="../../web-api/admin/commerce/expenses/7/void" hx-target="#none"><input name="reason" /><button type="submit">Void</button></form></td></tr>
        </tbody></table></div>
      </section>`;
    const section = container.firstElementChild;
    if (!(section instanceof HTMLElement)) throw new Error('commerce fixture is missing');
    const model = readAdminCommerce(section);

    expect(model?.title).toBe('Commerce');
    expect(model?.checkoutNotice).toBe('Checkout is unavailable.');
    expect(model?.metrics).toEqual([{ id: 'commerce-metric-0', label: 'Revenue', value: '10,000' }]);
    expect(model?.refreshUrl).toBe('../../web/components/admin/commerce');
    expect(model?.formsHtml).toContain('../../web-api/admin/commerce/orders');
    expect(model?.formsHtml).toContain('disabled=""');
    expect(model?.tables.map((table) => [table.title, table.rows.length, table.emptyMessage])).toEqual([
      ['Orders', 1, ''],
      ['Subscriptions', 0, 'No subscriptions.'],
      ['Expenses', 1, ''],
    ]);
    expect(model?.tables[2]?.rows[0]?.cells[1]?.html).toContain('../../web-api/admin/commerce/expenses/7/void');
  });

  it('states that pricing, invoices, and Zibal need server support', () => {
    render(
      <AdminCommerce
        copy={{
          search: 'Search', searchHint: 'Search loaded records.', clearSearch: 'Clear search', noResults: 'No results.',
          capabilitiesTitle: 'Other finance tools', capabilitiesStatus: 'Server API required',
          capabilities: [
            { title: 'Plan pricing', description: 'Fixed prices; no admin API.' },
            { title: 'Invoices', description: 'No separate invoice API.' },
            { title: 'Zibal', description: 'Current checkout uses Zarinpal.' },
          ],
        }}
        model={{
          title: 'Payments', description: '', checkoutNotice: '', refreshUrl: '', metrics: [], formsHtml: '', tables: [],
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Other finance tools' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Plan pricing' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Invoices' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Zibal' })).toBeTruthy();
    expect(screen.getByText('Current checkout uses Zarinpal.')).toBeTruthy();
  });
});
