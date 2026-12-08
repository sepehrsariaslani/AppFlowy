describe('Persian Hambaft marketing homepage', () => {
  const configuredUrl = Cypress.env('HAMBAFT_WEB_URL') || 'https://app.hambaft.ir';
  const workspaceHref = new URL(configuredUrl).href;

  for (const width of [390, 1280]) {
    it(`shows the product story and workspace preview at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/');

      cy.document().its('documentElement').should('have.attr', 'lang', 'fa').and('have.attr', 'dir', 'rtl');
      cy.get('[data-testid="hambaft-home-intro"]').within(() => {
        cy.get('h1').should('contain.text', 'هم‌بافت').and('contain.text', 'فضای کار مشترک تیم شما');
        cy.get('[data-testid="hambaft-home-feature-announcement"]')
          .should('be.visible')
          .and('have.attr', 'href', '/product/all-features');
        cy.get('[data-testid="hambaft-hero-workspace"]')
          .should('be.visible')
          .and('have.attr', 'href', workspaceHref);
        cy.contains('a', 'دیدن امکانات هم‌بافت').should('be.visible').and('have.attr', 'href', '/product');
      });

      cy.get('[data-testid="hambaft-project-preview"]')
        .should('be.visible')
        .within(() => {
          cy.contains('نمونهٔ نمایشی').should('be.visible');
          cy.get('li').should('have.length', 3);
          cy.get('[data-testid="hambaft-preview-project-starter"]')
            .should('have.attr', 'href', '/starter-kits#starter-projects');
        });
      cy.document().then((document) => {
        expect(document.documentElement.scrollWidth).to.be.lte(document.documentElement.clientWidth);
      });
    });
  }
});
