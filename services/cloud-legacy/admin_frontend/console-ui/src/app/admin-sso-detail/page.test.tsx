import { describe, expect, it } from 'vitest';

import { readAdminSsoDetail } from './page';

describe('admin SSO detail adapter', () => {
  it('keeps real provider facts, metadata, mapping, and return route', () => {
    const container = document.createElement('div');
    container.innerHTML = `
      <section class="admin-user-details" data-console-section="sso" aria-describedby="sso-help">
        <header class="admin-detail-header"><h2 data-console-detail-heading>SSO details</h2>
          <button data-console-return="sso" hx-get="../../web/components/admin/sso" hx-target="#sidebar-content">Back to list</button>
        </header>
        <p id="sso-help">Read-only provider configuration.</p>
        <dl class="admin-user-facts"><dt>Provider ID</dt><dd><bdi>provider-1</bdi></dd><dt>Domains</dt><dd>example.invalid</dd></dl>
        <section id="metadata"><h3>Metadata XML</h3><pre data-console-code-hint="xml-help"><code>&lt;EntityDescriptor /&gt;</code></pre></section>
        <section id="mapping"><h3>Attribute mapping</h3><p>No custom mapping.</p></section>
      </section>`;
    const section = container.firstElementChild;
    if (!(section instanceof HTMLElement)) throw new Error('SSO details fixture is missing');
    const model = readAdminSsoDetail(section);

    expect(model?.title).toBe('SSO details');
    expect(model?.description).toBe('Read-only provider configuration.');
    expect(model?.backButtonHtml).toContain('hx-get="../../web/components/admin/sso"');
    expect(model?.backButtonHtml).toContain('data-console-return="sso"');
    expect(model?.factsHtml).toContain('provider-1');
    expect(model?.blocks.map(({ id, title }) => [id, title])).toEqual([
      ['metadata', 'Metadata XML'],
      ['mapping', 'Attribute mapping'],
    ]);
    expect(model?.blocks[0]?.html).toContain('&lt;EntityDescriptor /&gt;');
  });

  it('rejects the SSO list and unrelated detail sections', () => {
    const section = document.createElement('section');
    section.dataset.consoleSection = 'sso';
    expect(readAdminSsoDetail(section)).toBeNull();
    section.classList.add('admin-user-details');
    section.dataset.consoleSection = 'users';
    expect(readAdminSsoDetail(section)).toBeNull();
  });
});
