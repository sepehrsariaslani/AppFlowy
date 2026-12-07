describe('Hambaft links next to the upstream template catalog', () => {
  for (const width of [390, 1280]) {
    it(`separates the catalog from Persian starter files at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/templates');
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
      cy.get('.template-hero__actions').within(() => {
        cy.contains('a', 'Use this template')
          .should('have.attr', 'href', 'http://127.0.0.1:3911/fixture/agency-planning?action=duplicate');
        cy.contains('a', 'Preview').should('have.attr', 'href', 'http://127.0.0.1:3911/fixture/agency-planning');
      });
    });
  }
});
