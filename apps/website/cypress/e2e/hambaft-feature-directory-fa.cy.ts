describe('Hambaft Persian feature directory', () => {
  beforeEach(() => {
    cy.visit('/product/all-features');
  });

  it('searches by the English source title and filters by the audited status', () => {
    cy.get('h1').should('contain.text', 'فهرست ۳۲۶ قابلیت بررسی‌شده');
    cy.get('[data-testid="hambaft-feature-count"]').should('contain.text', '۳۲۶ قابلیت از ۳۲۶ مورد');
    cy.contains('a', 'راهنمای Notion').should('have.attr', 'href', 'https://www.notion.com/help');
    cy.contains('a', 'تازه‌های Notion').should('have.attr', 'href', 'https://www.notion.com/releases');

    cy.get('[data-testid="hambaft-feature-search"]').type('Freeze columns');
    cy.get('[data-testid="hambaft-feature-card"]').should('have.length', 1).and('contain.text', 'ثابت‌کردن ستون‌ها');
    cy.get('[data-testid="hambaft-feature-count"]').should('contain.text', '۱ قابلیت از ۳۲۶ مورد');

    cy.get('[data-testid="hambaft-feature-search"]').clear();
    cy.contains('button', 'در شاخهٔ بررسی‌شده نیست').click();
    cy.get('[data-testid="hambaft-feature-count"]').should('contain.text', '۱۰۱ قابلیت از ۳۲۶ مورد');
    cy.get('[data-testid="hambaft-feature-card"]').should('have.length', 101);
  });

  it('shows a useful empty state and keeps the directory within a mobile viewport', () => {
    cy.viewport(390, 844);
    cy.get('[data-testid="hambaft-feature-search"]').type('قابلیت ناموجود برای آزمون');
    cy.get('[data-testid="hambaft-feature-empty"]').should('be.visible');
    cy.document().then((document) => {
      expect(document.documentElement.scrollWidth).to.be.at.most(document.documentElement.clientWidth);
    });
  });
});
