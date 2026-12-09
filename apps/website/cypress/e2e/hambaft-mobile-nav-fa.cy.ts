it('opens and closes the Persian mobile navigation', () => {
  cy.viewport(390, 844);
  cy.visit('/');
  cy.get('button[aria-controls="hambaft-mobile-menu"]', { timeout: 15000 }).should('be.enabled').click();
  cy.get('button[aria-controls="hambaft-mobile-menu"]').should('have.attr', 'aria-expanded', 'true');
  cy.get('#hambaft-mobile-menu').should(($menu) => {
    const rect = $menu[0].getBoundingClientRect();
    const style = window.getComputedStyle($menu[0]);

    expect(rect.width).to.be.greaterThan(0);
    expect(rect.height).to.be.greaterThan(0);
    expect(rect.top).to.be.lessThan(Cypress.config('viewportHeight'));
    expect(rect.bottom).to.be.greaterThan(0);
    expect(style.visibility).to.equal('visible');
  });
  cy.get('#hambaft-mobile-menu a[href="/product"]').should('have.length', 1);
  cy.get('#hambaft-mobile-menu a[href="/for"]').should('have.length', 1).and('contain.text', 'برای تیم‌ها');
  cy.get('#hambaft-mobile-menu button[aria-label="بستن منو"]').click({ force: true });
  cy.get('button[aria-controls="hambaft-mobile-menu"]').should('have.attr', 'aria-expanded', 'false');
  cy.get('#hambaft-mobile-menu')
    .closest('.MuiModal-root')
    .should(($modal) => {
      expect(window.getComputedStyle($modal[0]).visibility).to.equal('hidden');
    });
});
