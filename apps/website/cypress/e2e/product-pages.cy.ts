const productPages = [
  { slug: 'docs', name: 'مستندات و یادداشت‌ها', heading: 'مستندات تیم را کنار کار روزانه نگه دارید' },
  { slug: 'projects', name: 'پروژه‌ها و کارها', heading: 'از برنامه‌ریزی تا تحویل، مسیر پروژه روشن بماند' },
  { slug: 'databases', name: 'دیتابیس‌ها و نماها', heading: 'یک مجموعه داده، چند نمای کاربردی' },
  { slug: 'calendar', name: 'نمای تقویم', heading: 'مهلت‌ها و برنامه‌ها را در نمای تقویم دیتابیس ببینید' },
  { slug: 'search', name: 'جست‌وجو در فضای کار', heading: 'صفحه‌های موردنیاز را در فضاهای کاری مجاز پیدا کنید' },
  { slug: 'forms', name: 'فرم‌های داخلی', heading: 'پاسخ‌ها را از ابتدا در دیتابیس درست ثبت کنید' },
  { slug: 'ai', name: 'ابزارهای هوش مصنوعی', heading: 'کمک هوش مصنوعی، با انتخاب و کنترل شما' },
  { slug: 'agents', name: 'عامل‌های هوشمند', heading: 'کارهای چندمرحله‌ای را با عامل‌های قابل‌کنترل پیش ببرید' },
  {
    slug: 'enterprise-search',
    name: 'جست‌وجوی هوشمند',
    heading: 'پاسخ جست‌وجو را همراه با منبع مرور کنید',
  },
  {
    slug: 'meeting-notes',
    name: 'یادداشت جلسهٔ هوشمند',
    heading: 'یادداشت و جمع‌بندی جلسه را کنار کار تیم نگه دارید',
  },
  { slug: 'wiki', name: 'ویکی و دانش تیمی', heading: 'صفحه‌های مهم را برای بازبینی دانش تیم پیدا کنید' },
  {
    slug: 'automations',
    name: 'خودکارسازی‌های دیتابیس',
    heading: 'با تغییر یک ردیف، اقدام بعدی را در همان فضا انجام دهید',
  },
  {
    slug: 'sites',
    name: 'انتشار سایت و دامنهٔ اختصاصی',
    heading: 'وضعیت ساخت و انتشار سایت‌های عمومی در هم‌بافت',
  },
] as const;

describe('Persian Hambaft product pages', () => {
  const configuredUrl = Cypress.env('HAMBAFT_WEB_URL') || 'https://app.hambaft.ir';
  const workspaceHref = new URL(configuredUrl).href;

  it('sends the homepage calls to action to the verified Hambaft app by default', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('[data-testid="hambaft-hero-workspace"]').should('have.attr', 'href', workspaceHref);
    cy.get('[data-testid="hambaft-header-workspace"]').should('have.attr', 'href', workspaceHref);
    cy.get('[data-testid="hambaft-bottom-workspace"]').should('have.attr', 'href', workspaceHref);
    cy.get('[data-testid="hambaft-capability-calendar"] a').should('have.attr', 'href', '/product/calendar');
    cy.get('[data-testid="hambaft-capability-search"] a').should('have.attr', 'href', '/product/search');
  });

  it('shows the product hub and links to every current feature page', () => {
    cy.viewport(390, 844);
    cy.visit('/product');
    cy.document().its('documentElement').should('have.attr', 'lang', 'fa').and('have.attr', 'dir', 'rtl');
    cy.get('[data-testid="hambaft-product-overview"]')
      .should(($page) => {
        expect($page).to.have.attr('lang', 'fa');
        expect($page).to.have.attr('dir', 'rtl');
        expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
      })
      .within(() => {
        cy.get('h1').should('contain.text', 'ابزارهای تیم');
        cy.get('[data-testid="hambaft-product-workspace"]').should('have.attr', 'href', workspaceHref);
        for (const { slug, name } of productPages) {
          cy.get(`[data-testid="hambaft-product-card-${slug}"]`)
            .should('contain.text', name)
            .and('have.attr', 'href', `/product/${slug}`);
        }

        cy.get('[data-testid="hambaft-product-card-templates"]').should('have.attr', 'href', '/templates');
        cy.contains('a', 'وضعیت تعرفه‌ها').should('have.attr', 'href', '/plans');
        cy.contains('a', 'خواندن راهنمای پشتیبانی').should('have.attr', 'href', '/help/contact');
      });
  });

  it('offers the free starter files when the published template gallery is empty', () => {
    cy.viewport(390, 844);
    cy.visit('/templates');
    cy.get('[data-testid="hambaft-template-gallery-empty"]')
      .contains('a', 'دیدن فایل‌های شروع')
      .should('have.attr', 'href', '/starter-kits');
  });

  for (const { slug, heading } of productPages) {
    it(`renders ${slug} in Persian with a working next step`, () => {
      cy.viewport(390, 844);
      cy.visit(`/product/${slug}`);
      cy.get(`[data-testid="hambaft-product-detail-${slug}"]`)
        .should(($page) => {
          expect($page).to.have.attr('lang', 'fa');
          expect($page).to.have.attr('dir', 'rtl');
          expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
        })
        .within(() => {
          cy.get('h1').should('contain.text', heading);
          if (slug === 'sites') {
            cy.get(`[data-testid="hambaft-product-${slug}-primary-action"]`)
              .should('have.attr', 'href', '/product/all-features')
              .and('contain.text', 'دیدن وضعیت قابلیت‌های هم‌بافت');
          } else {
            cy.get(`[data-testid="hambaft-product-${slug}-primary-action"]`).should('have.attr', 'href', workspaceHref);
          }
          cy.contains('h2', 'وضعیت نسخهٔ فعلی').should('be.visible');
          if (slug === 'calendar') cy.contains('تقویم مستقلِ فضای کار').should('be.visible');
          if (slug === 'search') cy.contains('جست‌وجوی متن کامل').should('be.visible');
          if (slug === 'agents') cy.contains('نسخهٔ وب هم‌بافت آن‌ها را فعال نکرده است').should('be.visible');
          if (slug === 'enterprise-search')
            cy.contains('این مسیر در فهرست ارزیابی کد هم‌بافت جزئی ثبت شده').should('be.visible');
          if (slug === 'meeting-notes') cy.contains('قابلیت جلسه در سرویس وب فعلی خاموش است').should('be.visible');
          if (slug === 'wiki') cy.contains('فهرست ویکی در نسخهٔ نصبی هم‌بافت محلی است').should('be.visible');
          if (slug === 'automations') cy.contains('فقط در فضای کار محلی و مسیر نصبی اجرا می‌شوند').should('be.visible');
          if (slug === 'sites')
            cy.contains('سایت hambaft.ir سایت معرفی هم‌بافت است و به‌معنای وجود سایت‌ساز').should('be.visible');
          cy.contains('a', 'دیدن همهٔ امکانات').should('have.attr', 'href', '/product');
        });
      cy.get('head meta[property="og:site_name"]').should('have.attr', 'content', 'هم‌بافت');
      cy.get('head meta[property="og:locale"]').should('have.attr', 'content', 'fa_IR');
    });
  }

  it('exposes product pages in the sitemap with the branded canonical', () => {
    const origin = Cypress.env('HAMBAFT_SITE_EXPECTED') || 'https://hambaft.ir';

    cy.request('/sitemap.xml')
      .its('body')
      .then((body: string) => {
        for (const { slug } of productPages) expect(body).to.contain(`${origin}/product/${slug}`);
      });
    cy.visit('/product/forms');
    cy.get('head link[rel="canonical"]').should('have.attr', 'href', `${origin}/product/forms`);
  });
});
