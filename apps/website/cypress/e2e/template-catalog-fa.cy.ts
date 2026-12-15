describe('Hambaft links next to the upstream template catalog', () => {
  // The merged marketing configuration defaults to the Hambaft origin,
  // including when an upstream AppFlowy origin is rejected.
  const origin = Cypress.env('HAMBAFT_SITE_EXPECTED') ?? '';
  const hambaftOrigin = origin || 'https://hambaft.ir';

  it('keeps the newest Persian catalog search after an older request fails', () => {
    cy.viewport(390, 844);
    let failOld: (() => void) | undefined;
    cy.intercept({ method: 'GET', pathname: '/api/template-center/template', query: { name_contains: 'old-fixture' } }, (req) => {
      return new Cypress.Promise<void>((resolve) => {
        failOld = () => {
          req.reply({ statusCode: 500, body: { code: 500 } });
          resolve();
        };
      });
    }).as('oldSearch');
    cy.intercept({ method: 'GET', pathname: '/api/template-center/template', query: { name_contains: 'new-fixture' } }, {
      statusCode: 200, body: { code: 0, data: { templates: [] } },
    }).as('newSearch');
    cy.visit('/templates');
    const input = () => cy.get('input[aria-label="جست‌وجوی قالب‌ها"]');
    input().should('be.enabled').type('old-fixture');
    cy.get('.template-home__search--filled').should('be.visible');
    cy.wrap(null, { timeout: 15000 }).should(() => expect(failOld, 'older request reached the stub').to.be.a('function'));
    input().clear().type('new-fixture');
    cy.wait('@newSearch').its('response.statusCode').should('eq', 200);
    cy.contains('قالبی پیدا نشد.').should('be.visible');
    cy.then(() => failOld?.());
    cy.wait('@oldSearch').its('response.statusCode').should('eq', 500);
    cy.get('.template-home__list [aria-live="polite"]')
      .should('have.attr', 'aria-busy', 'false')
      .and('contain.text', 'قالبی پیدا نشد.');
    cy.get('.template-home__list [role="alert"]').should('not.exist');
  });

  it('keeps the catalog card and detail link usable when a preview address is missing', () => {
    cy.viewport(390, 844);
    cy.intercept({ method: 'GET', pathname: '/api/template-center/template', query: { name_contains: 'preview-fixture' } }, {
      statusCode: 200,
      body: { code: 0, data: { templates: [{
        view_id: 'c0ffee00-1000-4000-8000-000000000001',
        name: 'Agency Planning Fixture',
        description: 'Synthetic search hit with no preview address.',
        view_url: '',
        categories: [{ id: 'catalog-test-category', bg_color: '#FFFFFF' }],
        creator: { name: 'Fixture Creator', avatar_url: '' },
      }] } },
    }).as('missingPreviewSearch');
    cy.visit('/templates');
    cy.get('input[aria-label="جست‌وجوی قالب‌ها"]').should('be.enabled').type('preview-fixture');
    cy.wait('@missingPreviewSearch').its('response.statusCode').should('eq', 200);
    cy.contains('a', 'Agency Planning Fixture').closest('.template-item').within(() => {
      cy.contains('پیش‌نمایش در دسترس نیست').should('be.visible');
      cy.get('iframe').should('not.exist');
      cy.get('a.template-preview').should('have.attr', 'href', '/templates/agency-planning-fixture')
        .and('have.attr', 'aria-describedby').then((id) => {
          cy.contains('span', 'پیش‌نمایش در دسترس نیست').should('have.attr', 'id', String(id));
        });
      cy.contains('a', 'Agency Planning Fixture').click();
    });
    cy.location('pathname', { timeout: 15000 }).should('eq', '/templates/agency-planning-fixture');
  });

  it('keeps template details readable when neither preview nor use links are available', () => {
    cy.viewport(390, 844);
    cy.visit('/templates/unavailable-preview-fixture');
    cy.contains('h1', 'Unavailable Preview Fixture').should('be.visible');
    cy.get('.template-hero__preview').contains('پیش‌نمایش در دسترس نیست').should('be.visible');
    cy.get('.template-hero iframe, .template-hero__secondary-action, .template-hero__open-preview').should('not.exist');
    cy.get('.template-hero__primary-action').should('have.attr', 'aria-disabled', 'true');
    cy.get('script#template-ld-json').should(($script) => {
      const graph = JSON.parse($script.text())['@graph'];
      const entry = graph.find((value: { '@type': string }) => value['@type'] === 'CreativeWork');
      expect(entry).not.to.have.property('potentialAction');
    });
    cy.contains('a', 'همهٔ قالب‌ها').should('have.attr', 'href', '/templates');
  });

  it('keeps template cards usable if the creator portrait cannot load', () => {
    cy.viewport(390, 844);
    cy.intercept('GET', '/images/templates/fixture-missing-creator.svg', { statusCode: 404 }).as('missingCreator');
    cy.visit('/templates/project-management-fixture');
    cy.wait('@missingCreator');
    cy.contains('a', 'Agency Planning Fixture').closest('.template-item').within(() => {
      cy.get('[data-testid="template-creator-initial"]').should('be.visible').and('have.text', 'F');
      cy.contains('Fixture Creator').should('be.visible');
      cy.contains('a', 'Agency Planning Fixture').should('have.attr', 'href', '/templates/agency-planning-fixture');
    });
  });

  it('keeps the card preview link accessible without a tab stop inside the frame', () => {
    cy.viewport(1280, 900);
    cy.visit('/templates/project-management-fixture');
    cy.contains('a', 'Agency Planning Fixture').closest('.template-item').within(() => {
      cy.get('a.template-preview')
        .should('have.attr', 'aria-label', hambaftOrigin ? 'مشاهدهٔ قالب Agency Planning Fixture' : 'View Agency Planning Fixture template')
        .and('have.attr', 'href', '/templates/agency-planning-fixture')
        .focus().should('be.focused');
      cy.get('a.template-preview iframe')
        .should('have.attr', 'aria-hidden', 'true')
        .and('have.attr', 'tabindex', '-1')
        .and('have.css', 'pointer-events', 'none');
    });
  });

  it('localizes template share controls and announces copy failure instead of success', () => {
    cy.viewport(390, 844);
    cy.visit('/templates/agency-planning-fixture', {
      onBeforeLoad(window) {
        const writeText = cy.stub().as('writeTemplateLink');
        writeText.onFirstCall().rejects(new Error('Fixture clipboard denied'));
        writeText.onSecondCall().resolves(undefined);
        Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } });
      },
    });
    const copyLabel = hambaftOrigin ? 'کپی پیوند قالب' : 'Copy article link';
    const copyButton = () => cy.get('.template-sidebar button[aria-label="' + copyLabel + '"]');
    const status = () => cy.get('.template-sidebar [data-testid="share-copy-status"]');

    cy.get('.template-sidebar button[aria-label="' + (hambaftOrigin ? 'اشتراک‌گذاری در لینکدین' : 'Share on LinkedIn') + '"]')
      .should('exist');
    copyButton().should('be.enabled').click();
    cy.get('@writeTemplateLink').should('have.been.calledOnce');
    status().should('contain.text', hambaftOrigin ? 'پیوند کپی نشد' : 'The link could not be copied');
    status().should('be.visible');
    copyButton().click();
    cy.get('@writeTemplateLink').should('have.been.calledTwice');
    status().should('contain.text', hambaftOrigin ? 'پیوند کپی شد.' : 'Link copied.');
    cy.location('href').then((currentUrl) => {
      cy.get('@writeTemplateLink').should('have.been.calledWith', currentUrl);
    });
  });

  for (const width of [390, 1280]) {
    it(`separates the catalog from Persian starter files at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/templates');
      if (hambaftOrigin) {
        cy.title().should('include', 'گالری قالب‌های هم‌بافت');
        cy.get('head link[rel="canonical"]').should('have.attr', 'href', hambaftOrigin + '/templates');
        cy.get('head meta[name="robots"]').its('0.content').should('include', 'noindex');
        cy.get('head meta[property="og:site_name"]').should('have.attr', 'content', 'هم‌بافت');
        cy.get('[data-testid="hambaft-template-gallery"]').should('have.attr', 'lang', 'fa')
          .and('have.attr', 'dir', 'rtl').find('h1').should('contain.text', 'قالب‌های آمادهٔ هم‌بافت');
        cy.get('[data-testid="hambaft-template-catalog-notice"]').within(() => {
          cy.contains('a', 'قالب‌های AppFlowy').should('have.attr', 'href', 'https://appflowy.com/templates');
          cy.contains('a', 'فایل‌های شروع هم‌بافت').should('have.attr', 'href', '/starter-kits').click();
        });
        cy.location('pathname').should('eq', '/starter-kits');
        cy.get('[data-testid="hambaft-starters"]').should('be.visible');
        return;
      }
      cy.title().should('include', 'کاتالوگ قالب‌های AppFlowy و فایل‌های شروع هم‌بافت');
      cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/templates');
      cy.get('head meta[name="robots"]').its('0.content').should('include', 'noindex');
      cy.get('head meta[property="og:site_name"]').should('have.attr', 'content', 'AppFlowy');
      cy.get('[data-testid="upstream-template-catalog-notice"]')
        .should('have.attr', 'lang', 'fa').and('have.attr', 'dir', 'rtl');
      cy.get('[data-testid="upstream-template-catalog-content"]')
        .should('have.attr', 'lang', 'en').and('have.attr', 'dir', 'ltr');
      cy.get('[data-testid="upstream-template-catalog-content"]').within(() => {
        cy.get('h1').should('contain.text', 'Ready to use templates');
        cy.get('a[href="/templates/project-management-fixture"]').should('exist');
      });
      cy.get('[data-testid="upstream-template-catalog-notice"]').within(() => {
        cy.contains('کاتالوگ رسمی AppFlowy').should('have.attr', 'href', 'https://appflowy.com/templates');
        cy.contains('قالب‌های شروع هم‌بافت').should('have.attr', 'href', '/starter-kits').click();
      });
      cy.location('pathname').should('eq', '/starter-kits');
      cy.get('[data-testid="hambaft-starters"]').should('be.visible');
    });

    it(`explains upstream ownership on category and individual template landings at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/templates/project-management-fixture');
      if (hambaftOrigin) {
        cy.title().should('include', 'گالری قالب‌های هم‌بافت');
        cy.get('head link[rel="canonical"]').should('have.attr', 'href', hambaftOrigin + '/templates/project-management-fixture');
        cy.get('head meta[name="robots"]').its('0.content').should('include', 'noindex');
        cy.get('[data-testid="hambaft-template-category"]').should('have.attr', 'dir', 'rtl')
          .find('h1').should('contain.text', 'Project Management Fixture');
        cy.contains('a', 'Agency Planning Fixture').click();
        cy.location('pathname').should('eq', '/templates/agency-planning-fixture');
        cy.title().should('include', 'قالب هم‌بافت');
        cy.get('head link[rel="canonical"]').should('have.attr', 'href', hambaftOrigin + '/templates/agency-planning-fixture');
        cy.get('head meta[name="robots"]').its('0.content').should('include', 'noindex');
        cy.get('[data-testid="hambaft-template-detail"]').should('have.attr', 'dir', 'rtl');
        cy.get('[data-testid="hambaft-template-catalog-notice"]').contains('a', 'فایل‌های شروع هم‌بافت')
          .should('have.attr', 'href', '/starter-kits');
        cy.get('.template-sidebar__creator-links a').then(($links) => {
          expect([...$links].map((link) => [link.getAttribute('aria-label'), link.getAttribute('href')])).to.deep.equal([
            ['Fixture Creator در لینکدین', 'https://profiles.example.invalid/fixture'],
            ['پیوند سازنده: Fixture Creator', 'https://portfolio.example.invalid/fixture'],
          ]);
        });
        cy.get('.template-hero__actions').within(() => {
          cy.contains('a', 'استفاده از این قالب')
            .should('have.attr', 'href', 'http://127.0.0.1:3911/fixture/agency-planning?action=duplicate');
          cy.contains('a', 'پیش‌نمایش').should('have.attr', 'href', 'http://127.0.0.1:3911/fixture/agency-planning');
        });
        return;
      }
      cy.title().should('include', 'دستهٔ قالب‌های AppFlowy');
      cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/templates/project-management-fixture');
      cy.get('head meta[name="robots"]').its('0.content').should('include', 'noindex');
      cy.get('[data-testid="upstream-template-catalog-notice"]').should('have.attr', 'dir', 'rtl');
      cy.get('[data-testid="upstream-template-catalog-content"]').should('have.attr', 'lang', 'en')
        .find('h1').should('contain.text', 'Project Management Fixture');
      cy.contains('a', 'Agency Planning Fixture').click();
      cy.location('pathname').should('eq', '/templates/agency-planning-fixture');
      cy.title().should('include', 'قالب AppFlowy:');
      cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/templates/agency-planning-fixture');
      cy.get('head meta[name="robots"]').its('0.content').should('include', 'noindex');
      cy.get('[data-testid="upstream-template-catalog-notice"]').should('have.attr', 'dir', 'rtl')
        .within(() => {
          cy.contains('این قالب در کاتالوگ').should('be.visible');
          cy.contains('قالب‌های شروع هم‌بافت').should('have.attr', 'href', '/starter-kits');
        });
      cy.get('.template-sidebar__creator-links a').first()
        .should('have.attr', 'aria-label', 'Fixture Creator on linkedin')
        .and('have.attr', 'href', 'https://profiles.example.invalid/fixture');
      cy.get('.template-hero__actions').within(() => {
        cy.contains('a', 'Use this template')
          .should('have.attr', 'href', 'http://127.0.0.1:3911/fixture/agency-planning?action=duplicate');
        cy.contains('a', 'Preview').should('have.attr', 'href', 'http://127.0.0.1:3911/fixture/agency-planning');
      });
    });
  }
});
