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

  it('shows the Persian Hambaft navigation and shared footer on desktop and mobile', () => {
    cy.viewport(1280, 900);
    cy.visit('/');
    cy.get('nav[aria-label="منوی اصلی هم‌بافت"]').should('have.attr', 'dir', 'rtl');
    cy.get('.appflowy-navbar .logo').should('contain.text', 'هم‌بافت');
    cy.get('.appflowy-footer').should('have.attr', 'dir', 'rtl');
    cy.get('.appflowy-footer').contains('قالب‌های آماده').should('have.attr', 'href', '/templates');

    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('button[aria-controls="hambaft-mobile-menu"]').should('be.enabled').click();
    cy.get('button[aria-controls="hambaft-mobile-menu"]').should('have.attr', 'aria-expanded', 'true');
    cy.get('#hambaft-mobile-menu').should('be.visible').within(() => {
      cy.contains('button', 'دانلود').click();
      cy.contains('a', 'نسخهٔ وب').should('have.attr', 'href', '/app');
      cy.get('button[aria-label="بستن منو"]').click();
    });
    cy.get('button[aria-controls="hambaft-mobile-menu"]').should('have.attr', 'aria-expanded', 'false');
    cy.get('#hambaft-mobile-menu').should('not.be.visible');
  });

  it('explains verified product workflows in Persian and keeps the mobile examples usable', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('#hambaft-capabilities').should('have.attr', 'dir', 'rtl').within(() => {
      cy.get('article').should('have.length', 3);
      cy.contains('دیدن قالب‌های آماده').should('have.attr', 'href', '/templates');
      cy.get('[data-testid="hambaft-capability-projects"]').within(() => {
        cy.contains('نمونهٔ نمایشی').should('exist');
        cy.get('summary').click();
        cy.get('details').should('have.attr', 'open');
        cy.contains('تداخل زمان‌بندی').should('be.visible');
      });
    });
    cy.get('#hambaft-capabilities').then(($section) => {
      const element = $section[0];

      expect(element.scrollWidth).to.be.lte(element.clientWidth);
    });
  });
});
