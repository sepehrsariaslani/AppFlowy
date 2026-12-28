describe('Persian Hambaft marketing homepage', () => {
  const configuredUrl = Cypress.env('HAMBAFT_WEB_URL') || 'https://app.hambaft.ir';
  const workspaceHref = new URL(configuredUrl).href;

  for (const width of [390, 1280]) {
    it(`shows the product story and workspace preview at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/');

      cy.document().its('documentElement').should('have.attr', 'lang', 'fa').and('have.attr', 'dir', 'rtl');
      cy.get('[data-testid="hambaft-home-intro"]').within(() => {
        cy.get('h1').should('contain.text', 'یک مغز مشترک').and('contain.text', 'دستیارهای هوشمند');
        cy.contains('کنار هم می‌بافیم، محکم‌تر پیش می‌رویم.').should('be.visible');
        cy.get('[data-testid="hambaft-home-feature-announcement"]')
          .should('be.visible')
          .and('have.attr', 'href', '/product/all-features');
        cy.get('[data-testid="hambaft-hero-workspace"]').should('be.visible').and('have.attr', 'href', workspaceHref);
        cy.contains('a', 'دیدن امکانات هم‌بافت').should('be.visible').and('have.attr', 'href', '/product');
      });
      cy.get('#hambaft-weave-title').should('contain.text', 'ایده‌ها را به هم ببافیم');
      cy.get('img[alt="نشان هم‌بافت با دو رشتهٔ بافته‌شدهٔ آبی و سرمه‌ای"]')
        .should('be.visible')
        .and(($image) => expect(($image[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0));
      cy.get('.appflowy-header').then(($header) => {
        const headerBottom = $header[0].getBoundingClientRect().bottom;

        cy.get('[data-testid="hambaft-home-feature-announcement"]').should(($announcement) => {
          expect($announcement[0].getBoundingClientRect().top).to.be.greaterThan(headerBottom);
        });
      });
      cy.get('[data-testid="hambaft-hero-workspace"]').should('have.css', 'background-color', 'rgb(65, 105, 161)');
      cy.get('[data-testid="hambaft-home-use-cases"]')
        .should('be.visible')
        .within(() => {
          cy.get('article').should('have.length', 3);
          cy.contains('این مثال‌ها مسیرهای شروع‌اند، نه داستان مشتری').should('be.visible');
          cy.contains('a', 'دیدن همهٔ کاربردها').should('have.attr', 'href', '/use-cases');
          cy.get('[data-testid="hambaft-home-use-case-project-management"] a').should(
            'have.attr',
            'href',
            '/use-cases/project-management'
          );
          cy.get('[data-testid="hambaft-home-use-case-content-planning"] a').should(
            'have.attr',
            'href',
            '/use-cases/content-planning'
          );
          cy.get('[data-testid="hambaft-home-use-case-sales-invoice"] a').should(
            'have.attr',
            'href',
            '/use-cases/sales-invoice'
          );
        });

      cy.get('[data-testid="hambaft-project-preview"]')
        .should('be.visible')
        .within(() => {
          cy.contains('تصویر واقعی از فضای کاری هم‌بافت با اطلاعات نمونه').should('be.visible');
          cy.get('img[alt="نمای واقعی فضای کاری هم‌بافت با اطلاعات نمونه"]')
            .should('be.visible')
            .and(($image) => expect(($image[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0));
          cy.get('[data-testid="hambaft-preview-project-starter"]').should(
            'have.attr',
            'href',
            '/starter-kits#starter-projects'
          );
        });
      cy.document().then((document) => {
        expect(document.documentElement.scrollWidth).to.be.lte(document.documentElement.clientWidth);
      });
    });
  }

  it('keeps desktop navigation visible and opens the compact menu at intermediate widths', () => {
    cy.viewport(1280, 900);
    cy.visit('/');
    cy.get('.appflowy-navbar .navigation').should(($nav) => {
      expect($nav[0].scrollWidth).to.be.lte($nav[0].clientWidth);
    });
    cy.viewport(1100, 900);
    cy.get('.appflowy-navbar .trigger-btn').should('be.visible').click();
    cy.get('#hambaft-mobile-menu').should('be.visible').contains('راهنما و پشتیبانی');
  });
});
