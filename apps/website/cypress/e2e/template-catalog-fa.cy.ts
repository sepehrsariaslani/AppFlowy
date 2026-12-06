describe('Hambaft links next to the upstream template catalog', () => {
  for (const width of [390, 1280]) {
    it(`separates the catalog from Persian starter files at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/templates');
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
  }
});
