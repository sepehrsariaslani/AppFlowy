it('opens and closes the Persian mobile navigation', () => {
  cy.viewport(390, 844);
  cy.visit('/');
  cy.get('button[aria-controls="hambaft-mobile-menu"]').should('be.enabled').click();
  cy.get('button[aria-controls="hambaft-mobile-menu"]').should('have.attr', 'aria-expanded', 'true');
  cy.get('#hambaft-mobile-menu')
    .should('be.visible')
    .within(() => {
      cy.contains('a', 'محصول').should('have.attr', 'href', '/product');
      cy.get('button[aria-label="بستن منو"]').click();
    });
  cy.get('button[aria-controls="hambaft-mobile-menu"]').should('have.attr', 'aria-expanded', 'false');
  cy.get('#hambaft-mobile-menu').should('not.be.visible');
});
