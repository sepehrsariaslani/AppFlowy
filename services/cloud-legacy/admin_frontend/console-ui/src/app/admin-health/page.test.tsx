import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import { AdminHealth, readAdminHealth } from './page';

describe('admin health cards', () => {
  it('uses only the live health checks and response details from the server fragment', () => {
    const section = document.createElement('section');
    section.innerHTML = `
      <section data-console-section="health">
        <h2>Service health</h2><p>Live checks.</p>
        <ul class="admin-health-list">
          <li data-health-state="healthy"><div class="admin-health-heading"><h3>Cloud</h3><strong class="admin-health-status">Available</strong></div>
            <p>Health check succeeded.</p><p class="admin-health-latency">Response time: <strong>12 ms</strong></p></li>
          <li data-health-state="unavailable"><div class="admin-health-heading"><h3>Search</h3><strong class="admin-health-status">Not responding</strong></div>
            <p>Health check failed.</p><p class="admin-health-latency">Response time: <strong>—</strong></p></li>
        </ul>
      </section>`;
    const fragment = section.firstElementChild;
    if (!(fragment instanceof HTMLElement)) throw new Error('health fixture is missing');
    const model = readAdminHealth(fragment);

    expect(model?.title).toBe('Service health');
    expect(model?.description).toBe('Live checks.');
    expect(model?.checks.map((check) => [check.name, check.status, check.isHealthy])).toEqual([
      ['Cloud', 'Available', true],
      ['Search', 'Not responding', false],
    ]);
    expect(model?.checks[0]?.responseTimeHtml).toContain('12 ms');
  });

  it('summarizes only the live health checks provided by the server', () => {
    render(
      <AdminHealth
        copy={{
          available: 'Available services', needsAttention: 'Need attention', checked: 'Services checked',
          unavailableTitle: 'Unavailable host data', unavailableStatus: 'Server API required',
          hostMetricsTitle: 'Host metrics', hostMetricsDescription: 'CPU, memory, and disk data is not available.',
          auditTitle: 'Admin change history', auditDescription: 'No admin audit API is available.',
          servicesTitle: 'Server services', servicesDescription: 'Service status and actions API is unavailable.',
          backupsTitle: 'Backups and restore', backupsDescription: 'Verified backup API is unavailable.',
        }}
        model={{
          title: 'Service health',
          description: 'Live checks.',
          checks: [
            { id: 'cloud', name: 'Cloud', status: 'Available', detail: 'Health check succeeded.', responseTimeHtml: '', isHealthy: true },
            { id: 'search', name: 'Search', status: 'Not responding', detail: 'Health check failed.', responseTimeHtml: '', isHealthy: false },
            { id: 'auth', name: 'Auth', status: 'Available', detail: 'Health check succeeded.', responseTimeHtml: '', isHealthy: true },
          ],
        }}
      />,
    );

    expect(screen.getByText('Available services')).toBeTruthy();
    expect(screen.getByText('Need attention')).toBeTruthy();
    expect(screen.getByText('Services checked')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Service health' }))
      .getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['2', '1', '3']);
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Cloud' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Search' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Auth' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Host metrics' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Admin change history' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Server services' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Backups and restore' })).toBeTruthy();
    expect(screen.getByText('CPU, memory, and disk data is not available.')).toBeTruthy();
  });
});
