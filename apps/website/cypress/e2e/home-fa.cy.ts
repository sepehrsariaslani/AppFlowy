describe('Persian Hambaft home introduction', () => {
  for (const width of [390, 1280]) {
    it(`renders Persian copy and keeps the entry links at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/');
      cy.get('[data-testid="hambaft-home-intro"]')
        .should(($intro) => {
          expect($intro).to.have.attr('dir', 'rtl');
          expect($intro).to.have.attr('lang', 'fa');
        });
      cy.get('[data-testid="hambaft-home-intro"]').within(() => {
        cy.get('h1').should('contain.text', 'هم‌بافت');
        cy.contains('باز کردن نسخهٔ وب').should('be.visible');
        cy.contains('قالب‌های آماده').should('have.attr', 'href', '/templates');
        cy.contains('نسخه‌های دیگر').should('have.attr', 'href', '/download#across');
      });
      cy.title().should('contain', 'Hambaft');
    });
  }
});
