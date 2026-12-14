describe('Hambaft site navigation and filtering regressions', () => {
  it('finds the project cost subtable help without claiming CSV links rows', () => {
    cy.viewport(390, 844);
    cy.visit('/help');
    cy.get('[data-testid="hambaft-help-search"]').within(() => {
      cy.get('input[type="search"]').should('be.enabled').type('زیرجدول هزینه');
      cy.contains('a', 'زیرجدول هزینه‌های پروژه').should('have.attr', 'href', '#project-costs').click();
    });
    cy.location('hash').should('eq', '#project-costs');
    cy.get('#project-costs').within(() => {
      cy.contains('واردکردن فایل نمونه، رابطه نمی‌سازد').should('be.visible');
      cy.contains('a', 'فایل نمونهٔ هزینه‌های پروژه').should('have.attr', 'href', '/starter-kits#starter-project-costs');
      cy.contains('a', 'راهنمای اتصال جدول هزینه‌ها').click();
    });
    cy.location('pathname').should('eq', '/use-cases/project-management');
    cy.location('hash').should('eq', '#project-subtables');
  });

  it('finds the Persian sprint List guide and explains collapsed subtasks', () => {
    cy.viewport(390, 844);
    cy.visit('/help');
    cy.get('[data-testid="hambaft-help-search"]').within(() => {
      cy.get('input[type="search"]').should('be.enabled').type('اسپرینت فهرست');
      cy.contains('a', 'اولین پروژه').should('have.attr', 'href', '#first-project').click();
    });
    cy.get('#first-project').contains('a', 'مرور اسپرینت در فهرست')
      .should('have.attr', 'href', '/use-cases/project-management#project-sprint-list-review').click();
    cy.location('pathname').should('eq', '/use-cases/project-management');
    cy.location('hash').should('eq', '#project-sprint-list-review');
    cy.get('#project-sprint-list-review').within(() => {
      cy.contains('زیرتسک‌های شاخه‌های بسته شمرده نمی‌شوند').should('be.visible');
      cy.contains('فقط یک بار به شمار می‌آید').should('be.visible');
      cy.contains('عضویت کارها در اسپرینت را تغییر نمی‌دهد').should('be.visible');
    });
  });

  it('finds a starter template by Persian keyboard variants and jumps to the actual download', () => {
    cy.viewport(390, 844);
    cy.visit('/starter-kits');
    cy.get('[data-testid="hambaft-starter-search"]').within(() => {
      cy.get('input[type="search"]').should('be.enabled').type('هزينه');
      cy.get('[role="status"]').should('contain.text', '۲ قالب پیدا شد');
      cy.get('ul a').should('have.length', 2);
      cy.get('ul a[href="#starter-project-costs"]').should('contain.text', 'ثبت هزینه‌های پروژه');
      cy.get('ul a[href="#starter-income-expense"]').click();
    });
    cy.location('hash').should('eq', '#starter-income-expense');
    cy.get('#starter-income-expense a[download]').should('have.attr', 'download', 'hambaft-income-expense.csv');
    cy.get('[data-testid="hambaft-starter-search"]').within(() => {
      cy.get('input[type="search"]').clear().type('عبارت ناموجود');
      cy.get('[role="status"]').should('contain.text', 'قالبی پیدا نشد');
      cy.get('ul a').should('not.exist');
    });
    cy.get('#starter-projects').should('exist');
  });

  it('filters verified update notes by product area without implying a deployment', () => {
    cy.viewport(390, 844);
    cy.visit('/updates');
    cy.get('[role="group"][aria-label="فیلتر تازه‌ها بر اساس بخش"]').within(() => {
      cy.contains('button', 'کنسول مدیریتی').click().should('have.attr', 'aria-pressed', 'true');
    });
    cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 1).and('contain.text', 'جزئیات ورود یکپارچه');
    cy.contains('آماده‌بودن فایل نصب نیست').should('be.visible');
    cy.contains('button', 'نسخهٔ نصبی').click().should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 2);
    cy.contains('پیش‌نمایش فقط‌خواندنی است، نه فایل نصب منتشرشده').should('be.visible');
    cy.contains('button', 'برنامهٔ وب').click().should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 5);
    cy.contains('a', 'راهنمای زیرجدول پروژه')
      .should('have.attr', 'href', '/use-cases/project-management#project-subtables')
      .click();
    cy.location('pathname', { timeout: 15000 }).should('eq', '/use-cases/project-management');
    cy.location('hash').should('eq', '#project-subtables');
  });

  it('searches published update notes in the selected product area with Persian and Arabic spelling', () => {
    cy.viewport(390, 844);
    cy.visit('/updates');
    const search = () => cy.get('[data-testid="hambaft-updates"] input[type="search"]');

    search().should('be.enabled').type('يكپارچه');
    cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 1).and('contain.text', 'جزئیات ورود یکپارچه');
    cy.contains('button', 'برنامهٔ وب').click();
    cy.contains('[role="status"]', 'تغییری با این جست‌وجو در بخش انتخاب‌شده پیدا نشد').should('be.visible');
    cy.get('[data-testid="hambaft-update-list"] li').should('not.exist');
    search().type('{esc}');
    search().should('be.focused').and('have.value', '');
    cy.contains('button', 'برنامهٔ وب').should('have.attr', 'aria-pressed', 'true');
    cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 5);
    cy.location('pathname').should('eq', '/updates');
  });
});
