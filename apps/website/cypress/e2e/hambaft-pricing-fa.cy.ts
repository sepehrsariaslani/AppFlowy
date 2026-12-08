describe('Persian Hambaft pricing page', () => {
  const workspaceHref = new URL(Cypress.env('HAMBAFT_WEB_URL') || 'https://app.hambaft.ir').href;

  it('shows the approved per-member Rial prices for both billing cycles', () => {
    cy.viewport(1280, 900);
    cy.visit('/plans');
    cy.document().its('documentElement').should('have.attr', 'lang', 'fa').and('have.attr', 'dir', 'rtl');
    cy.get('[data-testid="hambaft-pricing-cards"]')
      .should('have.attr', 'data-hydrated', 'true')
      .within(() => {
        cy.get('[data-testid="hambaft-plan-card-free"]').should('be.visible');
        cy.get('[data-testid="hambaft-plan-card-plus"]').should('be.visible');
        cy.get('[data-testid="hambaft-plan-card-business"]').should('be.visible');
        cy.get('[data-testid="hambaft-plan-card-enterprise"]').should('be.visible');
        cy.get('[data-testid="hambaft-billing-yearly"]').should('have.attr', 'aria-pressed', 'true');
        cy.get('[data-testid="hambaft-plan-price-plus"]').should('contain.text', '۳٬۰۰۰٬۰۰۰');
        cy.get('[data-testid="hambaft-plan-total-plus"]').should('contain.text', '۳۶٬۰۰۰٬۰۰۰');
        cy.get('[data-testid="hambaft-plan-price-business"]').should('contain.text', '۶٬۰۰۰٬۰۰۰');
        cy.get('[data-testid="hambaft-plan-total-business"]').should('contain.text', '۷۲٬۰۰۰٬۰۰۰');
        cy.get('[data-testid="hambaft-plan-unavailable-plus"]').should('be.disabled');
        cy.get('[data-testid="hambaft-plan-unavailable-business"]').should('be.disabled');
        cy.get('[data-testid="hambaft-plan-unavailable-enterprise"]').should('be.disabled');
        cy.get('[data-testid="hambaft-plans-workspace"]').should('have.attr', 'href', workspaceHref);
      });

    cy.get('[data-testid="hambaft-billing-monthly"]').click();
    cy.get('[data-testid="hambaft-billing-monthly"]').should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="hambaft-plan-price-plus"]').should('contain.text', '۳٬۶۰۰٬۰۰۰');
    cy.get('[data-testid="hambaft-plan-price-business"]').should('contain.text', '۷٬۲۰۰٬۰۰۰');
    cy.get('[data-testid="hambaft-plan-total-plus"]').should('not.exist');
    cy.get('[data-testid="hambaft-plan-total-business"]').should('not.exist');
  });

  it('keeps the payment status clear and the layout within a phone screen', () => {
    cy.viewport(390, 844);
    cy.visit('/plans');
    cy.get('[data-testid="hambaft-plans"]').should(($page) => {
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
    });
    cy.get('[data-testid="hambaft-purchase-status"]')
      .should('contain.text', 'حساب پذیرندهٔ زرین‌پال')
      .and('contain.text', 'فعلاً هیچ مبلغی دریافت نمی‌شود');
    cy.get('[data-testid="hambaft-plans-faq"]').should('be.visible');
  });

  it('lists limited features separately from the features shown with plans', () => {
    cy.viewport(1280, 900);
    cy.visit('/plans');
    const limitedSlugs = ['agents', 'enterprise-search', 'meeting-notes', 'wiki', 'automations', 'sites'];

    cy.get('[data-testid="hambaft-plans-limited-features"]')
      .should('contain.text', 'تضمین‌شدهٔ پلن‌های قابل‌خرید')
      .within(() => {
        for (const slug of limitedSlugs) {
          cy.get(`[data-testid="hambaft-plans-limited-${slug}"]`).should('have.attr', 'href', `/product/${slug}`);
        }
      });

    cy.get('[data-testid="hambaft-plans-core-features"]')
      .find('a')
      .then(($links) => {
        for (const slug of limitedSlugs) {
          expect([...$links].some((link) => link.getAttribute('href') === `/product/${slug}`)).to.equal(false);
        }
      });
  });
});
