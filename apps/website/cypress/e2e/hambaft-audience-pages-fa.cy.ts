describe('Persian Hambaft audience pages', () => {
  const pages = [
    { path: '/for/enterprise', slug: 'enterprise', title: 'تیم‌های سازمانی' },
    { path: '/for/small-business', slug: 'small-business', title: 'کسب‌وکارهای کوچک' },
    { path: '/for/startups', slug: 'startups', title: 'استارتاپ‌ها' },
    { path: '/for/developers', slug: 'developers', title: 'تیم‌های توسعه' },
  ];

  for (const width of [390, 1280]) {
    for (const page of pages) {
      it(`shows the ${page.title} workflow and its limits at ${width}px`, () => {
        cy.viewport(width, 900);
        cy.visit(page.path);

        cy.document().its('documentElement').should('have.attr', 'lang', 'fa').and('have.attr', 'dir', 'rtl');
        cy.get(`[data-testid="hambaft-audience-page-${page.slug}"]`).within(() => {
          cy.title().should('contain', page.title);
          cy.get('h1').should('be.visible').and('not.be.empty');
          cy.get(`[data-testid="hambaft-audience-preview-${page.slug}"]`)
            .should('be.visible')
            .and('contain.text', 'نمونهٔ نمایشی');
          cy.get('[data-testid="hambaft-audience-scope"]').should('be.visible').and('not.be.empty');
          cy.contains('a', 'دیدن امکانات هم‌بافت').should('have.attr', 'href', '/product');
          cy.contains('a', 'وضعیت کامل قابلیت‌ها').should('have.attr', 'href', '/product/all-features');
        });
        cy.document().then((document) => {
          expect(document.documentElement.scrollWidth).to.be.lte(document.documentElement.clientWidth);
        });
      });
    }
  }

  it('links the team hub to all four Persian audience paths', () => {
    cy.visit('/for');
    cy.get('[data-testid="hambaft-for-teams"] h1').should('be.visible');
    for (const { path, title } of pages) {
      cy.get(`[data-testid="hambaft-for-teams"] a[href="${path}"]`).should('be.visible').and('contain.text', title);
    }

    cy.contains('پیش‌نمایش‌ها برای توضیح مسیرها ساخته شده‌اند و داده یا داستان مشتری واقعی نیستند.').should(
      'be.visible'
    );
  });
});
