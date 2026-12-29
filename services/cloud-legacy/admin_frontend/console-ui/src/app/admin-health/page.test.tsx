import { describe, expect, it } from 'vitest';

import { readAdminHealth } from './page';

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
});
