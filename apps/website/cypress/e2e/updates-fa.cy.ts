describe('Persian Hambaft updates', () => {
  it('separates Hambaft code updates from upstream releases and installers', () => {
    cy.viewport(390, 844);
    cy.visit('/download');
    cy.get('main a[href="/updates"]').contains('تازه‌های هم‌بافت').click();
    cy.location('pathname').should('eq', '/updates');
    cy.get('[data-testid="hambaft-updates"]')
      .should(($page) => {
        expect($page).to.have.attr('dir', 'rtl');
        expect($page).to.have.attr('lang', 'fa');
        expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
      })
      .within(() => {
        cy.contains('h1', 'تازه‌های هم‌بافت').should('be.visible');
        cy.get('time[datetime="2026-12-06"]').should('contain.text', '۱۵ آذر');
        cy.get('time[datetime="2026-12-08"]').should('contain.text', '۱۷ آذر ۱۴۰۵');
        cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 11);
        cy.contains('a', 'دیدن مرکز امکانات هم‌بافت').should('have.attr', 'href', '/product');
        cy.contains('a', 'آشنایی با جست‌وجوی هم‌بافت').should('have.attr', 'href', '/product/search');
        cy.contains('فیلتر موعد با').should('be.visible');
        cy.contains('آماده‌بودن فایل نصب نیست').should('be.visible');
        cy.get('[download], a[href*="github.com"]').should('not.exist');
        cy.contains('a', 'تازه‌های AppFlowy').should('have.attr', 'href', '/what-is-new');
        cy.contains('a', 'وضعیت نسخه‌های هم‌بافت').should('have.attr', 'href', '/download');
      });
    cy.get('.appflowy-footer').contains('a', 'تازه‌های هم‌بافت').should('have.attr', 'href', '/updates');
  });

  it('keeps the upstream AppFlowy release archive separate from Hambaft updates', () => {
    cy.viewport(390, 844);
    cy.visit('/what-is-new');
    cy.contains('h1', 'آرشیو نسخه‌های AppFlowy').closest('header').should('have.attr', 'dir', 'rtl');
    cy.get('[data-testid="upstream-release-list"], [data-testid="upstream-release-unavailable"]').should(($content) => {
      expect($content).to.have.length(1);
      expect($content.attr('lang')).to.equal($content.is('[data-testid="upstream-release-list"]') ? 'en' : 'fa');
    });
    cy.get('.get-started-section').should('not.exist');
    cy.get('head meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
    cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/what-is-new');
    cy.get('[data-testid="upstream-releases-notice"]')
      .should('have.attr', 'dir', 'rtl')
      .within(() => {
        cy.contains('این تغییرها مربوط به AppFlowy است، نه هم‌بافت').should('be.visible');
        cy.contains('a', 'صفحهٔ رسمی تازه‌های AppFlowy').should('have.attr', 'href', 'https://appflowy.com/what-is-new');
        cy.contains('a', 'رفتن به تازه‌های هم‌بافت').click();
      });
    cy.location('pathname').should('eq', '/updates');
    cy.get('[data-testid="hambaft-updates"]').contains('h1', 'تازه‌های هم‌بافت').should('be.visible');
  });
});
