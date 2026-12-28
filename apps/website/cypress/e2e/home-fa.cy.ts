describe('Persian Hambaft home introduction', () => {
  const configuredUrl = Cypress.env('HAMBAFT_WEB_URL') || 'https://app.hambaft.ir';
  const workspaceHref = new URL(configuredUrl).href;
  const workspaceLabel = 'باز کردن نسخهٔ وب هم‌بافت';
  for (const width of [390, 1280]) {
    it(`renders Persian copy and keeps the entry links at ${width}px`, () => {
      cy.viewport(width, 900);
      cy.visit('/');
      cy.document().its('documentElement').should('have.attr', 'lang', 'fa').and('have.attr', 'dir', 'rtl');
      cy.get('[data-testid="hambaft-home-intro"]')
        .should(($intro) => {
          expect($intro).to.have.attr('dir', 'rtl');
          expect($intro).to.have.attr('lang', 'fa');
        });
      cy.get('[data-testid="hambaft-home-intro"]').within(() => {
        cy.get('h1').should('contain.text', 'یک مغز مشترک');
        cy.get('[data-testid="hambaft-hero-workspace"]')
          .should('have.attr', 'href', workspaceHref);
        cy.contains(workspaceLabel).should('be.visible');
        cy.contains('قالب‌های آماده').should('have.attr', 'href', '/starter-kits');
        cy.contains('نسخه‌های هم‌بافت').should('have.attr', 'href', '/download#across');
      });
      cy.title().should('contain', 'Hambaft');
      cy.get('[data-testid="hambaft-persian-workspace"]')
        .should('have.attr', 'lang', 'fa')
        .and('have.attr', 'dir', 'rtl')
        .within(() => {
          cy.contains('برای تیمی که هر روز به فارسی کار می‌کند').should('be.visible');
          cy.contains('a', 'بررسی نمای تقویم').should('have.attr', 'href', '/product/calendar');
          cy.contains('a', 'بررسی جست‌وجوی فضای کار').should('have.attr', 'href', '/product/search');
        });
    });
  }

  it('loads the branded mark from the site and opts in to the same-origin Persian font', () => {
    const enabled = String(Cypress.env('HAMBAFT_PEYDA_EXPECTED')) === '1';
    cy.intercept('GET', '/fonts/hambaft/peyda-variable.woff2', { statusCode: 404 }).as('optionalPeyda');
    cy.viewport(1280, 900);
    cy.visit('/');
    cy.document().its('documentElement').should('have.attr', 'data-hambaft-peyda', enabled ? 'enabled' : 'disabled');
    cy.get('.appflowy-navbar .logo img').should(($mark) => {
      expect($mark).to.have.attr('src', '/hambaft-mark.svg');
      expect(($mark[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0);
    });
    cy.get('[data-testid="hambaft-home-intro"] h1').should(($heading) => {
      const font = $heading.css('font-family');
      expect(font.includes('Peyda Website')).to.equal(enabled);
      const families = font.split(',').map((family) => family.trim().replace(/^["']|["']$/g, ''));
      expect(families).to.include('Peyda');
      expect(families.indexOf('Peyda')).to.be.lessThan(families.indexOf('Tahoma'));
      if (enabled) expect(families.indexOf('Peyda Website')).to.be.lessThan(families.indexOf('Peyda'));
      expect(font).to.contain('Tahoma');
      expect(font).to.contain('Noto Sans Arabic');
      if (enabled) expect(font.indexOf('Peyda Website')).to.be.lessThan(font.indexOf('Tahoma'));
    });
    cy.get('.appflowy-navbar .logo [lang="en"]').filter(':visible').should(($label) => {
      expect($label.css('font-family')).to.contain('Inter').and.not.contain('Peyda').and.not.contain('Tahoma');
    });
    if (enabled) cy.wait('@optionalPeyda');
    else cy.get('@optionalPeyda.all').should('have.length', 0);
  });

  it('localizes the release banner without attributing upstream releases to Hambaft', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('[data-testid="hambaft-upstream-release-banner"]').should('have.attr', 'dir', 'rtl')
      .and('have.attr', 'lang', 'fa').within(() => {
        cy.get('bdi').first().should('have.text', 'AppFlowy').and('have.attr', 'dir', 'ltr');
        cy.get('button.learn-more-link').should('contain.text', 'جزئیات نسخهٔ AppFlowy')
          .and('have.attr', 'type', 'button');
      });
    cy.get('[data-testid="hambaft-upstream-release-banner"]').should('not.contain.text', "What's New");
  });

  it('shows the Persian Hambaft navigation and shared footer on desktop and mobile', () => {
    cy.viewport(1280, 900);
    cy.visit('/');
    cy.get('nav[aria-label="منوی اصلی هم‌بافت"]').should('have.attr', 'dir', 'rtl');
    cy.get('.appflowy-navbar .logo').should('contain.text', 'هم‌بافت');
    cy.get('.appflowy-footer').should('have.attr', 'dir', 'rtl');
    cy.get('.appflowy-footer').contains('قالب‌های آماده').should('have.attr', 'href', '/starter-kits');

    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('button[aria-controls="hambaft-mobile-menu"]').should('be.enabled').click();
    cy.get('button[aria-controls="hambaft-mobile-menu"]').should('have.attr', 'aria-expanded', 'true');
    cy.get('#hambaft-mobile-menu').should('be.visible').within(() => {
      cy.contains('a', 'محصول').should('have.attr', 'href', '/product');
      cy.contains('a', 'تعرفه‌ها').should('have.attr', 'href', '/plans');
      cy.contains('button', 'دانلود').click();
      cy.get('.drawer-nav-submenu-list').contains('a', workspaceLabel).should('have.attr', 'href', workspaceHref);
      cy.get('button[aria-label="بستن منو"]').click();
    });
    cy.get('button[aria-controls="hambaft-mobile-menu"]').should('have.attr', 'aria-expanded', 'false');
    cy.get('#hambaft-mobile-menu').should('not.be.visible');
  });

  it('uses the same Hambaft destination in the hero, header and final signup section', () => {
    cy.viewport(1280, 900);
    cy.visit('/');
    for (const id of ['hambaft-hero-workspace', 'hambaft-header-workspace', 'hambaft-bottom-workspace']) {
      cy.get(`[data-testid="${id}"]`).should('have.attr', 'href', workspaceHref);
    }
    cy.get('[data-testid="hambaft-start"]').within(() => {
      cy.contains('دیدن قالب‌ها').should('have.attr', 'href', '/starter-kits');
      cy.get('[data-testid="hambaft-bottom-workspace"]').should('have.attr', 'href', workspaceHref);
      cy.contains('لینک مستقیم ورود به هم‌بافت').should('not.exist');
    });
  });

  it('keeps AppFlowy billing separate and explains Hambaft pricing on mobile', () => {
    cy.viewport(1280, 900);
    cy.visit('/');
    cy.get('nav[aria-label="منوی اصلی هم‌بافت"]').contains('a', 'تعرفه‌ها').should('have.attr', 'href', '/plans').click();
    cy.location('pathname', { timeout: 20000 }).should('eq', '/plans');
    cy.visit('/');
    cy.get('.appflowy-footer').contains('a', 'تعرفه‌ها').should('have.attr', 'href', '/plans');
    cy.get('[data-testid="hambaft-home-pricing"]').contains('a', 'دیدن قیمت‌ها و دورهٔ پرداخت').click();
    cy.location('pathname', { timeout: 20000 }).should('eq', '/plans');
    cy.viewport(390, 844);
    cy.get('[data-testid="hambaft-plans"]').should(($page) => {
      expect($page).to.have.attr('dir', 'rtl');
      expect($page).to.have.attr('lang', 'fa');
    });
    cy.get('[data-testid="hambaft-plans"]').within(() => {
      cy.contains('پلنی را انتخاب کنید که با کار تیم شما جور است').should('be.visible');
      cy.get('[data-testid="hambaft-pricing-rate"]').should('contain.text', '۳۰۰٬۰۰۰ تومان');
      cy.get('[data-testid="hambaft-plans-workspace"]').should('have.attr', 'href', workspaceHref);
      cy.get('a').should(($links) => {
        const featurePaths = [
          'all-features', 'docs', 'projects', 'databases', 'calendar', 'search', 'forms',
          'ai', 'agents', 'enterprise-search', 'meeting-notes', 'wiki', 'automations', 'sites',
        ].map((slug) => '/product/' + slug);
        const guidance = new Set(['/starter-kits', '/product', '/download', '#hambaft-purchase-status', ...featurePaths]);
        for (const link of $links) {
          const href = link.getAttribute('href');
          if (link.getAttribute('data-testid') !== 'hambaft-plans-workspace') {
            expect(guidance.has(href || ''), href || 'missing href').to.equal(true);
          }
        }
      });
      cy.get('[data-testid="hambaft-plans-core-features"] a[href="/product/docs"]').should('be.visible');
      cy.get('[data-testid="hambaft-plan-faq-pricing"]').within(() => {
        cy.get('summary').click();
        cy.contains('یک‌دهم معادل ریالی قیمت‌های دلاری مرجع').should('be.visible');
      });
      cy.get('[data-testid="hambaft-plan-faq-pricing"]').should('have.attr', 'open');
      cy.get('form').should('not.exist');
      cy.get('[data-testid="hambaft-plan-unavailable-plus"]').should('be.disabled');
    });
    cy.title().should('contain', 'تعرفه‌های هم‌بافت');
    cy.get('script[type="application/ld+json"]').should(($scripts) => {
      for (const script of $scripts) expect(script.textContent).not.to.contain('"offers"');
    });
  });

  it('checks for forms and advertised offers independently of the pricing guidance links', () => {
    cy.viewport(390, 844);
    cy.visit('/plans');
    cy.get('[data-testid="hambaft-plans"]').within(() => {
      cy.get('#hambaft-purchase-status').should('be.visible');
      cy.get('form').should('not.exist');
    });
  });

  it('does not advertise upstream SEO identity on branded routes', () => {
    const origin = Cypress.env('HAMBAFT_SITE_EXPECTED') || 'https://hambaft.ir';

    for (const path of ['/', '/plans', '/download', '/starter-kits', '/help', '/help/contact', '/compare/hambaft-vs-notion']) {
      cy.visit(path);
      cy.get('head meta[property="og:site_name"]').should('have.attr', 'content', 'هم‌بافت');
      cy.get('head link[rel="icon"]').should('have.attr', 'href', '/hambaft-mark.svg');
      cy.get('head meta[name="robots"]').should('have.attr', 'content', 'noindex, nofollow');
      cy.get('head meta[property="og:image"]').should('have.attr', 'content', origin + '/hambaft-share');
      cy.get('head meta[property="og:image:alt"]').should('have.attr', 'content', 'هم‌بافت، فضای کار و مدیریت پروژه');
      cy.get('head meta[name="twitter:card"]').should('have.attr', 'content', 'summary_large_image');
      cy.get('#hambaft-page-schema').should(($script) => {
        const graph = (JSON.parse($script.text()) as {
          '@graph': Array<{ '@type': string; inLanguage?: string; url?: string }>;
        })['@graph'];
        const page = graph.find((entry) => entry['@type'] === 'WebPage');

        expect(page?.inLanguage).to.equal('fa');
        expect(page?.url).to.equal(origin + path);
        expect(graph.some((entry) => entry['@type'] === 'Organization')).to.equal(false);
        expect($script.text()).not.to.contain('appflowy.com');
      });
      cy.get('head link[rel="canonical"]').should(($canonical) => {
        expect(new URL($canonical.attr('href') || 'invalid').href).to.equal(origin + path);
      });
      cy.get('head meta[property="og:url"]').should(($preview) => {
        expect(new URL($preview.attr('content') || 'invalid').href).to.equal(origin + path);
      });
    }
  });

  it('separates the real web entry from unpublished installers on mobile', () => {
    cy.viewport(390, 844);
    cy.visit('/download');
    cy.get('[data-testid="hambaft-download"]').should(($page) => {
      expect($page).to.have.attr('lang', 'fa');
      expect($page).to.have.attr('dir', 'rtl');
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
    }).within(() => {
      cy.get('[data-testid="hambaft-download-web"]').should('have.attr', 'href', workspaceHref);
      cy.get('[data-testid="hambaft-download-web-unavailable"]').should('not.exist');
      cy.contains('a', 'رفتن به نسخه‌های موبایل').click();
      cy.location('hash').should('eq', '#ios-and-android');
      for (const id of ['macOS', 'Windows', 'Linux', 'ios', 'android']) {
        cy.get('#' + id).contains('لینک نصب هم‌بافت هنوز در این سایت منتشر نشده است.').should('exist');
      }
      cy.get('[download], [href*="github.com/AppFlowy-IO/AppFlowy/releases"]').should('not.exist');
      cy.get('[data-testid="hambaft-download-upstream"]').contains('a', 'صفحهٔ رسمی دانلود AppFlowy')
        .should('have.attr', 'href', 'https://appflowy.com/download');
    });
  });

  it('explains which version works for project costs without offering an installer', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('.appflowy-footer').contains('a', 'راهنمای انتخاب نسخهٔ هم‌بافت')
      .should('have.attr', 'href', '/download#which-version').scrollIntoView().click();
    cy.location('pathname').should('eq', '/download');
    cy.location('hash').should('eq', '#which-version');
    cy.get('[data-testid="hambaft-download-version-guide"]').should('be.visible');
    cy.visit('/download');
    cy.contains('a', 'فرق وب و نسخهٔ نصبی').click();
    cy.location('hash').should('eq', '#which-version');
    cy.get('[data-testid="hambaft-download-version-guide"]').within(() => {
      cy.contains('وب: ثبت و بررسی هزینه‌ها').should('be.visible');
      cy.contains('نسخهٔ نصبی: پیش‌نمایش عنوان‌ها').should('be.visible');
      cy.contains('فایل نصب عمومی هنوز در دسترس نیستند').should('be.visible');
      cy.get('[download]').should('not.exist');
      cy.contains('a', 'خواندن راهنمای زیرجدول هزینه‌ها').click();
    });
    cy.location('pathname').should('eq', '/use-cases/project-management');
    cy.location('hash').should('eq', '#project-subtables');
  });

  it('copies only the configured Hambaft web address, with a manual fallback', () => {
    let finishCopy!: () => void;

    cy.viewport(390, 844);
    cy.visit('/download', {
      onBeforeLoad(window) {
        const writeText = cy.stub().as('downloadCopy');
        writeText.onFirstCall().callsFake(() => new Promise<void>((resolve) => { finishCopy = resolve; }));
        writeText.onSecondCall().rejects(new Error('clipboard denied'));
        cy.stub(window.navigator, 'clipboard').value({ writeText });
      },
    });
    cy.get('[data-testid="hambaft-download-copy-link"]').within(() => {
      cy.get('input[readonly]').should('have.value', workspaceHref);
      cy.contains('button', 'کپی پیوند نسخهٔ وب').should('be.enabled').click();
      cy.get('[role="status"]').should('contain.text', 'در حال کپی پیوند');
      cy.contains('button', 'کپی پیوند نسخهٔ وب').should('have.attr', 'aria-disabled', 'true')
        .then(($button) => { $button[0].click(); });
      cy.get('@downloadCopy').should('have.been.calledOnce');
      cy.then(() => { finishCopy(); });
      cy.get('[role="status"]').should('contain.text', 'پیوند کپی شد.');
      cy.contains('button', 'کپی پیوند نسخهٔ وب').click();
      cy.get('[role="status"]').should('contain.text', 'نشانی را دستی کپی کنید.');
      cy.get('input[readonly]').should('be.focused');
    });
    cy.get('@downloadCopy').should('have.been.calledTwice').and('have.been.calledWithExactly', workspaceHref);
  });

  it('separates the old installer page without starting a download on entry', () => {
    cy.viewport(390, 844);
    cy.visit('/downloaded');
    cy.get('[data-testid="hambaft-legacy-download-notice"]').should('have.attr', 'dir', 'rtl');
    cy.get('[data-testid="upstream-download-action"]').contains('دریافت خودکار شروع نمی‌شود').should('be.visible');
    cy.get('[data-testid="upstream-download-start"]').should('not.exist');
    cy.title().should('include', 'راهنمای دریافت نسخهٔ اصلی AppFlowy');
    cy.contains('label', 'سیستم‌عامل راهنمای نصب').find('select').should('be.enabled').select('windows');
    cy.get('[data-testid="upstream-download-guide"]').should('have.attr', 'dir', 'rtl')
      .and('have.attr', 'lang', 'fa').contains('منوی Start ویندوز').should('be.visible');
    cy.contains('label', 'سیستم‌عامل راهنمای نصب').find('select').select('linux');
    cy.get('[data-testid="upstream-download-guide"]').contains('فهرست برنامه‌های لینوکس').should('be.visible');
    cy.get('[data-testid="upstream-mobile-app-banner"]').should('have.attr', 'dir', 'rtl').within(() => {
      cy.contains('h2', 'نسخهٔ موبایل AppFlowy').should('be.visible');
      cy.get('button[aria-label="دریافت AppFlowy از App Store"]').should('be.visible');
      cy.get('button[aria-label="دریافت AppFlowy از Google Play"]').should('be.visible');
      cy.get('img[alt="نمونهٔ تابلوی پیگیری پروژه در نسخهٔ موبایل AppFlowy"]').scrollIntoView().should(($image) => {
        expect(($image[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0);
      });
    });
    cy.get('[data-testid="upstream-download-start"]').should('not.exist');
    cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/download');
    cy.get('[data-testid="hambaft-legacy-download-notice"]').contains('a', 'دیدن وضعیت نسخه‌های هم‌بافت').click();
    cy.location('pathname').should('eq', '/download');
  });

  it('keeps the original AppFlowy store actions available when the phone illustration fails', () => {
    cy.viewport(390, 844);
    cy.intercept({ method: 'GET', pathname: /\/project-tracker-mobile-ui(?:\.[^/]+)?\.webp$/ },
      { statusCode: 404 }).as('upstreamMobileTracker404');
    cy.visit('/downloaded');
    cy.get('[data-testid="upstream-mobile-app-banner"]').scrollIntoView().within(() => {
      cy.get('[data-testid="upstream-mobile-tracker-slot"]').scrollIntoView();
      cy.wait('@upstreamMobileTracker404').its('response.statusCode').should('eq', 404);
      cy.get('[data-testid="upstream-mobile-tracker-image-fallback"]').should('be.visible')
        .and('contain.text', 'تصویر نمونه بارگذاری نشد');
      cy.get('button[aria-label="دریافت AppFlowy از App Store"]').should('be.visible').and('be.enabled');
      cy.get('button[aria-label="دریافت AppFlowy از Google Play"]').should('be.visible').and('be.enabled');
    });
    cy.get('[data-testid="upstream-download-start"]').should('not.exist');
  });

  it('keeps Persian install instructions available when one upstream guide image fails', () => {
    cy.viewport(390, 844);
    cy.intercept({ method: 'GET', pathname: /\/mac-download-step-2(?:\.[^/]+)?\.webp$/ },
      { statusCode: 404 }).as('upstreamGuideImage404');
    cy.visit('/downloaded');
    const platform = () => cy.contains('label', 'سیستم‌عامل راهنمای نصب').find('select');
    platform().should('be.enabled').select('macos');
    cy.wait('@upstreamGuideImage404').its('response.statusCode').should('eq', 404);
    cy.get('[data-testid="upstream-download-image-fallback"]').should('be.visible')
      .and('contain.text', 'تصویر این مرحله بارگذاری نشد');
    cy.get('[data-testid="upstream-download-guide"]').contains('فایل AppFlowy.dmg را باز کنید').should('be.visible');
    platform().select('linux');
    cy.get('[data-testid="upstream-download-image-fallback"]').should('not.exist');
    cy.get('[data-testid="upstream-download-guide"]').contains('بستهٔ لینوکس را متناسب').should('be.visible');
    cy.get('[data-testid="upstream-download-start"]').should('not.exist');
  });

  it('requires a separate click even when an upstream installer was selected in this tab', () => {
    cy.viewport(390, 844);
    const key = 'appflowy:pending-desktop-download';
    const url = 'https://github.com/AppFlowy-IO/AppFlowy/releases/download/0.15.1/Appflowy-0.15.1-macos-universal.dmg';
    cy.visit('/downloaded', {
      onBeforeLoad(window) {
        window.sessionStorage.setItem(key, JSON.stringify({ url, at: Date.now() }));
      },
    });
    cy.get('[data-testid="upstream-download-start"]').should('be.visible');
    cy.location('pathname').should('eq', '/downloaded');
    cy.window().then((window) => expect(window.sessionStorage.getItem(key)).to.equal(null));
    cy.reload();
    cy.get('[data-testid="upstream-download-start"]').should('not.exist');
  });

  it('downloads original UTF-8 starter tables without pretending to install a template', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('[data-testid="hambaft-home-intro"]').contains('a', 'قالب‌های آماده').click();
    cy.location('pathname', { timeout: 20000 }).should('eq', '/starter-kits');
    cy.get('[data-testid="hambaft-starters"]').should(($page) => {
      expect($page).to.have.attr('lang', 'fa');
      expect($page).to.have.attr('dir', 'rtl');
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
    });
    for (const [id, file, header] of [
      ['projects', 'hambaft-project-work.csv', 'عنوان کار,وضعیت,مسئول,موعد,یادداشت'],
      ['project-costs', 'hambaft-project-costs.csv', 'شرح هزینه,نام پروژه,مبلغ,دسته,تاریخ ثبت,وضعیت پرداخت'],
      ['content', 'hambaft-content-plan.csv', 'عنوان محتوا,کانال,وضعیت,روز انتشار,یادداشت'],
      ['meeting-follow-up', 'hambaft-meeting-follow-up.csv', 'اقدام,مسئول,موعد,وضعیت,تصمیم جلسه'],
      ['customer-follow-up', 'hambaft-customer-follow-up.csv', 'عنوان درخواست,کانال,وضعیت,موعد پیگیری,یادداشت'],
      ['income-expense', 'hambaft-income-expense.csv', 'شرح,نوع گردش,مبلغ,تاریخ ثبت,دسته,یادداشت'],
    ]) {
      const href = '/starter-files/' + file;
      cy.get(`[data-testid="starter-${id}"] a[download]`).should(($download) => {
        expect($download).to.have.attr('href', href);
        expect($download).to.have.attr('download', file);
      });
      cy.request(href).then((response) => {
        expect(response.status).to.equal(200);
        const [first, ...samples] = response.body.trim().split(/\r?\n/);
        expect(first).to.equal(header);
        expect(samples).to.have.length(3);
        expect(samples.every((sample: string) => sample.split(',').length === header.split(',').length)).to.equal(true);
      });
    }
    cy.get('[data-testid="starter-customer-follow-up"]').contains('تماس خودکار راه نمی‌اندازد').should('be.visible');
    cy.get('[data-testid="hambaft-starter-gallery"]')
      .should('be.visible')
      .and('contain.text', 'دیدن گالری قالب‌ها')
      .and('have.attr', 'href', '/templates');
  });

  it('opens the Persian help from mobile resources and offers only verified Hambaft links', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('.appflowy-footer').contains('a', 'راهنمای هم‌بافت').should('have.attr', 'href', '/help');
    cy.get('#hambaft-guide').contains('a', 'دیدن راهنمای کامل هم‌بافت').should('have.attr', 'href', '/help');
    cy.get('button[aria-controls="hambaft-mobile-menu"]').should('be.enabled').click();
    cy.get('#hambaft-mobile-menu').should('be.visible').within(() => {
      cy.contains('button', 'منابع').click();
      cy.contains('a', 'راهنمای هم‌بافت').should('have.attr', 'href', '/help').click();
    });
    cy.location('pathname', { timeout: 20000 }).should('eq', '/help');
    cy.get('#hambaft-mobile-menu').should('not.be.visible');
    cy.get('[data-testid="hambaft-help"]').should(($page) => {
      expect($page).to.have.attr('dir', 'rtl');
      expect($page).to.have.attr('lang', 'fa');
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
    }).within(() => {
      cy.get('h1').should('contain.text', 'راهنمای هم‌بافت');
      cy.contains('a', 'وارد کردن قالب').click();
      cy.location('hash').should('eq', '#starter-csv');
      cy.get('#starter-csv').contains('UTF-8').should('exist');
      cy.get('#starter-csv a').should('have.attr', 'href', '/starter-kits#hambaft-starter-import');
      cy.get('[data-testid="hambaft-help-workspace"]').should('have.attr', 'href', workspaceHref);
      cy.get('[data-testid="hambaft-help-login-unavailable"]').should('not.exist');
      cy.get('[data-testid="hambaft-help-support"]').contains('راه تماس مستقیم با پشتیبانی').should('exist');
      cy.get('form, [href^="mailto:"], [href*="appflowy.com"]').should('not.exist');
    });
  });

  it('compares Hambaft and Notion on mobile without inheriting AppFlowy claims', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('#hambaft-capabilities').contains('a', 'مقایسهٔ هم‌بافت و Notion').click();
    cy.location('pathname', { timeout: 20000 }).should('eq', '/compare/hambaft-vs-notion');
    cy.get('[data-testid="hambaft-notion-comparison"]').should(($page) => {
      expect($page).to.have.attr('lang', 'fa');
      expect($page).to.have.attr('dir', 'rtl');
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
      expect($page.text()).not.to.match(/#1 Self-Hosted|air-gapped|SOC 2|HIPAA/);
    }).within(() => {
      for (const id of ['board', 'schedule', 'csv']) {
        cy.get(`[data-testid="comparison-${id}"]`).within(() => {
          cy.get('dt').should('have.length', 2);
          cy.get('a').should('have.attr', 'href').and('match', /^https:\/\/www\.notion\.com\/help\//);
        });
      }
      cy.get('[data-testid="comparison-related-costs"]').within(() => {
        cy.get('dt').should('have.length', 2);
        cy.contains('فقط برای ردیف‌های نمایش‌داده‌شده است').should('be.visible');
        cy.contains('a', 'مستند رابطه و Rollup در Notion')
          .should('have.attr', 'href', 'https://www.notion.com/help/relations-and-rollups');
        cy.contains('a', 'راهنمای زیرجدول هزینه‌ها در هم‌بافت')
          .should('have.attr', 'href', '/use-cases/project-management#project-subtables');
      });
      cy.contains('a', 'دریافت جدول نمونه').should('have.attr', 'href', '/starter-kits');
      cy.get('[data-testid="comparison-workspace"]').should('have.attr', 'href', workspaceHref);
    });
    cy.get('.appflowy-footer').contains('a', 'مقایسهٔ هم‌بافت و Notion')
      .should('have.attr', 'href', '/compare/hambaft-vs-notion');
    cy.visit('/compare/notion-vs-appflowy');
    cy.get('[data-testid="upstream-comparison-notice"]').contains('a', 'مقایسهٔ هم‌بافت و Notion')
      .should('have.attr', 'href', '/compare/hambaft-vs-notion');
  });

  it('keeps the legacy comparison from starting an import or implying that one is running', () => {
    cy.viewport(390, 844);
    cy.visit('/compare/notion-vs-appflowy?importing=true');
    cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/compare/notion-vs-appflowy');
    cy.get('head meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
    cy.contains('Importing...').should('not.exist');
    cy.get('a[href*="redirectToImport"], input[type="file"]').should('not.exist');
    cy.get('[data-testid="hambaft-comparison-import-options"]').should(($choices) => {
      expect($choices).to.have.attr('lang', 'fa');
      expect($choices).to.have.attr('dir', 'rtl');
    }).within(() => {
      cy.contains('a', 'راهنمای رسمی انتقال به AppFlowy')
        .should('have.attr', 'href', 'https://docs.appflowy.io/docs/guides/import-from-notion');
      cy.contains('a', 'چک‌لیست آزمون انتقال به هم‌بافت').click();
    });
    cy.location('pathname').should('eq', '/compare/hambaft-vs-notion');
    cy.location('hash').should('eq', '#csv-migration-pilot');
  });

  it('opens the four-step trial migration checklist without accepting uploaded data', () => {
    cy.viewport(390, 844);
    cy.visit('/help#starter-csv');
    cy.get('#starter-csv').contains('a', 'چک‌لیست آزمون انتقال از Notion')
      .should('have.attr', 'href', '/compare/hambaft-vs-notion#csv-migration-pilot').click();
    cy.location('pathname').should('eq', '/compare/hambaft-vs-notion');
    cy.location('hash').should('eq', '#csv-migration-pilot');
    cy.get('[data-testid="hambaft-csv-migration-pilot"]').within(() => {
      cy.get('ol li').should('have.length', 4);
      cy.contains('منطقهٔ زمانی').should('be.visible');
      cy.get('input[type="file"], form').should('not.exist');
      cy.get('input[type="checkbox"]').should('have.length', 4);
      cy.contains('a', 'مستند رسمی خروجی گرفتن از Notion')
        .should('have.attr', 'href', 'https://www.notion.com/help/export-your-content');
      cy.contains('a', 'راهنمای وارد کردن جدول در هم‌بافت')
        .should('have.attr', 'href', '/starter-kits#hambaft-starter-import');
    });
  });

  it('keeps migration checks in the current tab and clears just that checklist', () => {
    cy.viewport(390, 844);
    cy.visit('/compare/hambaft-vs-notion#csv-migration-pilot');
    const pilot = '[data-testid="hambaft-csv-migration-pilot"]';
    cy.get(pilot).within(() => {
      cy.get('input[type="checkbox"]').eq(0).should('be.enabled').check();
      cy.get('input[type="checkbox"]').eq(2).check();
      cy.get('[role="status"]').should('contain.text', '۲ از ۴ مرحله');
    });
    cy.reload();
    cy.get(pilot).within(() => {
      cy.get('input[type="checkbox"]').eq(0).should('be.checked');
      cy.get('input[type="checkbox"]').eq(1).should('not.be.checked');
      cy.get('input[type="checkbox"]').eq(2).should('be.checked');
      cy.contains('button', 'پاک‌کردن تیک‌ها').click();
      cy.get('[role="status"]').should('contain.text', '۰ از ۴ مرحله');
    });
    cy.reload();
    cy.get(pilot).find('input:checked').should('not.exist');
  });

  it('offers free sample files before checkout or account creation', () => {
    cy.viewport(390, 844);
    cy.visit('/plans');
    cy.contains('فایل‌های نمونهٔ CSV رایگان‌اند').should('be.visible');
    const starterLink = '[data-testid="hambaft-purchase-status"] [data-testid="hambaft-plans-starters"]';
    cy.get(starterLink).should('have.length', 1).and('be.visible').and('have.attr', 'href', '/starter-kits');
    cy.get(starterLink).click();
    cy.location('pathname').should('eq', '/starter-kits');
    cy.get('[data-testid="hambaft-starters"] a[download]').should('have.length.at.least', 1);
  });

  it('answers common buying questions and links to actual free starter files', () => {
    cy.viewport(390, 844);
    cy.visit('/plans');
    cy.get('[data-testid="hambaft-plans-faq"]').within(() => {
      cy.get('details').should('have.length', 4);
      cy.get('form, input, a[href*="checkout"]').should('not.exist');
      cy.get('[data-testid="hambaft-plan-faq-billing"]').within(() => {
        cy.get('summary').click();
        cy.contains('هیچ خرید، پرداخت یا تمدیدی انجام نمی‌شود').should('be.visible');
        cy.contains('a', 'دیدن وضعیت پرداخت').should('have.attr', 'href', '#hambaft-purchase-status');
      });
      cy.get('[data-testid="hambaft-plan-faq-versions"]').within(() => {
        cy.get('summary').click();
        cy.contains('a', 'دیدن وضعیت نسخه‌ها').should('have.attr', 'href', '/download');
      });
      cy.get('[data-testid="hambaft-plan-faq-starters"]').within(() => {
        cy.get('summary').click();
        cy.contains('a', 'دریافت فایل‌های نمونهٔ رایگان').click();
      });
    });
    cy.location('pathname').should('eq', '/starter-kits');
    cy.get('[data-testid="hambaft-starters"] a[download]').should('have.length.at.least', 1);
  });

  it('keeps AppFlowy terms and privacy identifiable, even when the DOCX preview fails', () => {
    cy.viewport(390, 844);
    cy.visit('/plans');
    cy.get('[data-testid="hambaft-purchase-status"]').contains('حساب پذیرندهٔ زرین‌پال').should('be.visible');
    cy.intercept('GET', '/privacy.docx', { statusCode: 503, body: 'Preview unavailable' }).as('privacyPreview');
    cy.get('.appflowy-footer').contains('a', 'سیاست حریم خصوصی AppFlowy')
      .should('have.attr', 'href', '/privacy').scrollIntoView().click();
    cy.location('pathname').should('eq', '/privacy');
    cy.wait('@privacyPreview');
    cy.get('[data-testid="upstream-legal-notice"]').should('have.attr', 'dir', 'rtl').within(() => {
      cy.contains('سند حقوقی هم‌بافت نیست').should('be.visible');
      cy.contains('a', 'دانلود اصل سند AppFlowy').should(($link) => {
        expect($link).to.have.attr('href', '/privacy.docx');
        expect($link).to.have.attr('download');
      });
    });
    cy.get('[role="alert"]').contains('پیش‌نمایش باز نشد').should('be.visible');
    cy.get('#preview-container').should('have.attr', 'aria-busy', 'false');

    cy.get('.appflowy-footer').contains('a', 'شرایط استفادهٔ AppFlowy')
      .should('have.attr', 'href', '/terms').scrollIntoView().click();
    cy.location('pathname').should('eq', '/terms');
    cy.get('[data-testid="upstream-legal-notice"]').within(() => {
      cy.get('h1').should('contain.text', 'شرایط استفادهٔ AppFlowy');
      cy.contains('a', 'دانلود اصل سند AppFlowy').should('have.attr', 'href', '/terms.docx');
      cy.contains('a', 'وضعیت خرید و اشتراک هم‌بافت').should('have.attr', 'href', '/plans');
    });
    cy.get('#preview-container .docx-wrapper', { timeout: 20000 }).should('exist');
  });

  it('takes desktop and phone visitors to Hambaft help without a third-party form', () => {
    cy.viewport(1440, 900);
    cy.visit('/');
    cy.get('[data-testid="hambaft-header-contact"]').should('be.visible')
      .and('have.attr', 'href', '/help/contact').click();
    cy.location('pathname').should('eq', '/help/contact');
    cy.get('[data-testid="hambaft-contact"]').should('have.attr', 'dir', 'rtl').within(() => {
      cy.contains('h1', 'راهنما و پشتیبانی هم‌بافت').should('be.visible');
      cy.get('form, input, iframe').should('not.exist');
      cy.contains('a', 'راهنمای ورود و دسترسی').should('have.attr', 'href', '/help#login');
      cy.contains('a', 'وضعیت تعرفه‌های هم‌بافت').should('have.attr', 'href', '/plans');
    });
    cy.get('.appflowy-footer').contains('a', 'راهنما و پشتیبانی هم‌بافت').should('have.attr', 'href', '/help/contact');

    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('button[aria-label="باز کردن منو"]').should('not.be.disabled').click();
    cy.get('[data-testid="hambaft-drawer-contact"]').scrollIntoView().should('be.visible').click();
    cy.location('pathname').should('eq', '/help/contact');
    cy.get('[data-testid="hambaft-contact"]').should(($content) => {
      expect($content[0].scrollWidth).to.be.lte($content[0].clientWidth);
    });

    cy.request({ url: '/contact', followRedirect: false }).then(({ status, headers }) => {
      const expected = new URL('/help/contact', Cypress.config('baseUrl')!);
      expect(status).to.equal(308);
      expect(new URL(String(headers.location), expected).href).to.equal(expected.href);
    });
    cy.visit('/contact');
    cy.location('pathname').should('eq', '/help/contact');
    cy.get('[data-testid="hambaft-contact"]').find('form, input, iframe').should('not.exist');
  });

  it('opens the content-planning guide and downloads the matching starter', () => {
    cy.viewport(390, 844);
    cy.visit('/starter-kits#starter-content');
    cy.get('[data-testid="starter-content"]').contains('a', 'نمونهٔ برنامه‌ریزی محتوا را ببینید')
      .should('have.attr', 'href', '/use-cases/content-planning').click();
    cy.location('pathname').should('eq', '/use-cases/content-planning');
    cy.get('[data-testid="hambaft-content-planning"]').should(($page) => {
      expect($page).to.have.attr('dir', 'rtl');
      expect($page).to.have.attr('lang', 'fa');
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
    }).within(() => {
      cy.contains('h1', 'برنامه‌ریزی انتشار محتوا').should('be.visible');
      cy.get('tbody tr').should('have.length', 3);
      cy.get('th[scope="col"]').should('have.length', 3);
      cy.contains('دادهٔ نمایشی').should('be.visible');
      cy.contains('چیزی را خودکار منتشر نمی‌کند').should('be.visible');
      cy.get('[data-testid="hambaft-content-csv"]')
        .should('have.attr', 'download', 'hambaft-content-plan.csv');
    });
    cy.request('/starter-files/hambaft-content-plan.csv').then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(String(body)).to.contain('عنوان محتوا');
    });
  });

  it('shows a Persian follow-up example from the applications and templates', () => {
    cy.viewport(390, 844);
    cy.visit('/use-cases');
    cy.get('a[href="/use-cases/customer-follow-up"]').click();
    cy.get('[data-testid="hambaft-customer-follow-up"]').should(($page) => {
      expect($page).to.have.attr('dir', 'rtl');
      expect($page).to.have.attr('lang', 'fa');
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
    }).within(() => {
      cy.contains('h1', 'پیگیری درخواست‌های مشتری').should('be.visible');
      cy.contains('دادهٔ نمایشی').should('be.visible');
      cy.contains('پیام یا یادآوری خودکار نمی‌فرستد').should('be.visible');
      cy.get('tbody th[scope="row"]').should('have.length', 3);
      cy.get('[data-testid="hambaft-follow-up-csv"]')
        .should('have.attr', 'download', 'hambaft-customer-follow-up.csv')
        .and('have.attr', 'href', '/starter-files/hambaft-customer-follow-up.csv');
      cy.contains('a', 'راهنمای وارد کردن جدول').click();
    });
    cy.location('pathname').should('eq', '/starter-kits');
    cy.location('hash').should('eq', '#hambaft-starter-import');
    cy.get('[data-testid="starter-customer-follow-up"]').contains('a', 'نمونهٔ پیگیری مشتری را ببینید').click();
    cy.location('pathname').should('eq', '/use-cases/customer-follow-up');
    cy.request('/starter-files/hambaft-customer-follow-up.csv').then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(String(body)).to.contain('ارسال راهنمای انتخاب مدل');
    });
  });

  it('finds help topics with Persian or Arabic spelling without a search request', () => {
    cy.viewport(390, 844);
    cy.visit('/help');
    cy.window().then((window) => {
      cy.spy(window, 'fetch').as('helpFetch');
    });
    cy.get('[data-testid="hambaft-help-search"]').should(($region) => {
      expect($region[0].scrollWidth).to.be.lte($region[0].clientWidth);
    }).within(() => {
      cy.get('input[type="search"]').as('search').should('be.enabled').type('فايل CSV');
      cy.get('[role="status"]').should('contain.text', '۱ موضوع');
      cy.get('ul a').should('have.length', 1).and('have.attr', 'href', '#starter-csv').click();
      cy.get('@search').clear().type('موضوع ناموجود');
      cy.get('[role="status"]').should('contain.text', 'موضوعی پیدا نشد');
      cy.get('ul a').should('not.exist');
      cy.get('@search').trigger('keydown', { key: 'Escape', isComposing: true });
      cy.get('@search').should('have.value', 'موضوع ناموجود');
      cy.get('@search').type('{esc}');
      cy.get('@search').should('have.value', '').and('be.focused');
      cy.get('[role="status"]').should('be.empty');
      cy.get('@search').type('فايل CSV');
      cy.contains('button', 'پاک کردن جست‌وجو').click();
      cy.get('@search').should('have.value', '').and('be.focused');
    });
    cy.location('hash').should('eq', '#starter-csv');
    cy.get('section#starter-csv').should('be.visible');
    cy.get('@helpFetch').should((observed) => {
      const { args } = observed as unknown as { args: unknown[][] };
      const requests = args.map((call) => call.map((part) => String(part)).join(' ')).join(' ');
      expect(requests).not.to.contain('فايل');
      expect(requests).not.to.contain(encodeURIComponent('فايل'));
      expect(requests).not.to.contain(encodeURIComponent('موضوع ناموجود'));
    });
  });

  it('finds the undated database calendar guide by Persian search on mobile', () => {
    cy.viewport(390, 844);
    cy.visit('/help');
    cy.get('[data-testid="hambaft-help-search"]').within(() => {
      cy.get('input[type="search"]').should('be.enabled').type('تقويم بدون تاريخ');
      cy.get('ul a').should('have.length', 1).and('have.attr', 'href', '#calendar-no-date').click();
    });
    cy.location('hash').should('eq', '#calendar-no-date');
    cy.focused().should('have.attr', 'id', 'calendar-no-date');
    cy.get('section#calendar-no-date').should('be.visible').within(() => {
      cy.contains('باز کردن رکورد، هیچ تاریخی به آن اضافه نمی‌کند.').should('be.visible');
      cy.contains('a', 'آشنایی با تقویم دیتابیس').should('have.attr', 'href', '/product/calendar');
    });
  });

  it('routes an old AppFlowy release link back to Hambaft updates on mobile', () => {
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
      .should(($notice) => {
        expect($notice).to.have.attr('dir', 'rtl');
        expect($notice).to.have.attr('lang', 'fa');
      })
      .within(() => {
        cy.contains('این تغییرها مربوط به AppFlowy است، نه هم‌بافت').should('be.visible');
        cy.contains('a', 'صفحهٔ رسمی تازه‌های AppFlowy')
          .should('have.attr', 'href', 'https://appflowy.com/what-is-new');
        cy.contains('a', 'رفتن به تازه‌های هم‌بافت').click();
      });
    cy.location('pathname').should('eq', '/updates');
    cy.get('[data-testid="hambaft-updates"]').contains('h1', 'تازه‌های هم‌بافت').should('be.visible');
  });

  it('redirects old pricing aliases only to Hambaft plans without enabling checkout', () => {
    cy.viewport(390, 844);
    for (const path of ['/pricing', '/pricing/legacy']) {
      cy.request({ url: path, followRedirect: false }).then(({ status, headers }) => {
        const expected = new URL('/plans', Cypress.config('baseUrl')!);
        expect(status).to.equal(308);
        expect(new URL(String(headers.location), expected).href).to.equal(expected.href);
      });
    }
    cy.visit('/pricing');
    cy.location('pathname').should('eq', '/plans');
    cy.get('[data-testid="hambaft-plans"]').should('have.attr', 'dir', 'rtl')
      .find('form, iframe, a[href*="checkout"], a[href="https://appflowy.com/pricing"]').should('not.exist');
    cy.get('[data-testid="hambaft-purchase-status"]').should('contain.text', 'ثبت سفارش یا تغییر سطح دسترسی انجام نمی‌شود');
  });

  it('skips repeated navigation to the main landmark on home and plans', () => {
    for (const page of ['/', '/plans']) {
      cy.viewport(390, 844);
      cy.visit(page);
      cy.get('.appflowy-app').find('a[href], button:not([disabled])').first()
        .should('have.attr', 'href', '#hambaft-main-content')
        .and('contain.text', 'رفتن به محتوای اصلی');
      cy.get('.hambaft-skip-link').focus().should(($link) => {
        expect($link[0].getBoundingClientRect().width).to.be.greaterThan(50);
      }).click();
      cy.location('hash').should('eq', '#hambaft-main-content');
      cy.focused().should('have.attr', 'id', 'hambaft-main-content');
      cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
      cy.get('footer.appflowy-footer').should('have.length', 1);
    }
  });

  it('opens desktop resources from the keyboard and restores focus on Escape', () => {
    cy.viewport(1440, 900);
    cy.visit('/');
    cy.get('button.navigation-item-resources').as('resources').should('not.be.disabled').focus()
      .trigger('keydown', { eventConstructor: 'KeyboardEvent', key: 'ArrowDown', code: 'ArrowDown', bubbles: true });
    cy.get('@resources').should('have.attr', 'aria-expanded', 'true');
    cy.get('#hambaft-nav-panel-resources').should('be.visible').find('a[href]').first()
      .then(($first) => { cy.focused().should('have.attr', 'href', $first.attr('href')); });
    cy.focused().trigger('keydown', { eventConstructor: 'KeyboardEvent', key: 'Escape', code: 'Escape', bubbles: true });
    cy.get('@resources').should('have.attr', 'aria-expanded', 'false').and('be.focused');
    cy.get('@resources').trigger('keydown', { eventConstructor: 'KeyboardEvent', key: 'ArrowDown', code: 'ArrowDown', bubbles: true });
    cy.get('#hambaft-nav-panel-resources a[href="/use-cases"]').should('contain.text', 'کاربردهای هم‌بافت').click();
    cy.location('pathname').should('eq', '/use-cases');
  });

  it('switches desktop resource images manually and keeps the selected link when an image fails', () => {
    cy.viewport(1440, 900);
    cy.intercept('GET', '/images/hambaft-resource-help.svg', { statusCode: 404 }).as('desktopResource404');
    cy.visit('/');
    cy.get('button.navigation-item-resources').should('not.be.disabled').focus()
      .trigger('keydown', { eventConstructor: 'KeyboardEvent', key: 'ArrowDown', code: 'ArrowDown', bubbles: true });
    cy.get('[data-testid="hambaft-featured-resources"]').within(() => {
      cy.get('a').should('have.attr', 'href', '/use-cases/project-management');
      cy.get('img').should(($image) => {
        expect(($image[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0);
      });
      cy.get('button[aria-label*="راهنمای شروع"]').focus().click().should('have.attr', 'aria-pressed', 'true');
      cy.get('a').should('have.attr', 'href', '/help');
      cy.get('[data-testid="resource-nav-image-fallback"]').should('be.visible');
      cy.get('button[aria-label*="قالب‌های فارسی"]').click().should('have.attr', 'aria-pressed', 'true');
      cy.get('a').should('have.attr', 'href', '/starter-kits');
      cy.get('img').should(($image) => {
        expect(($image[0] as HTMLImageElement).naturalWidth).to.be.greaterThan(0);
      });
      cy.get('a button').should('not.exist');
    });
    cy.wait('@desktopResource404');
  });

  it('opens the Persian meeting workflow and its free starter file on mobile', () => {
    cy.viewport(390, 844);
    cy.visit('/use-cases');
    cy.get('[data-testid="hambaft-use-cases"]').contains('a', 'نمونهٔ پیگیری جلسه').click();
    cy.location('pathname').should('eq', '/use-cases/meeting-follow-up');
    cy.get('[data-testid="hambaft-meeting-follow-up"]').should(($page) => {
      expect($page).to.have.attr('dir', 'rtl');
      expect($page).to.have.attr('lang', 'fa');
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
    }).within(() => {
      cy.get('tbody th[scope="row"]').should('have.length', 3);
      cy.contains('این جدول برای ثبت دستی است').should('be.visible');
      cy.get('#meeting-action-checklist').within(() => {
        cy.contains('h2', 'از پیش‌نمایش جلسه چک‌لیست بگیرید').should('be.visible');
        cy.contains('p', 'اگر در نسخهٔ وب').should('contain.text', 'انتخاب همهٔ اقدام‌های نمایش‌داده‌شده');
        cy.contains('p', 'این گزینه در جدول تسک نمی‌سازد').should('be.visible');
      });
      cy.get('[data-testid="hambaft-meeting-follow-up-csv"]').should('have.attr', 'download', 'hambaft-meeting-follow-up.csv');
      cy.contains('a', 'دیدن قالب و راهنمای ورود فایل').click();
    });
    cy.location('hash').should('eq', '#starter-meeting-follow-up');
    cy.get('[data-testid="starter-meeting-follow-up"]').contains('a', 'نمونهٔ پیگیری جلسه را ببینید')
      .should('have.attr', 'href', '/use-cases/meeting-follow-up');
  });

  it('finds both use cases and navigates their Persian breadcrumb hierarchy on mobile', () => {
    cy.viewport(390, 844);
    cy.visit('/use-cases');
    cy.get('[data-testid="hambaft-use-cases"]').should('have.attr', 'dir', 'rtl').within(() => {
      cy.get('nav[aria-label="مسیر صفحه"] [aria-current="page"]').should('have.text', 'کاربردها');
      cy.contains('a', 'نمونهٔ مدیریت پروژه').should('have.attr', 'href', '/use-cases/project-management');
      cy.contains('a', 'نمونهٔ برنامه‌ریزی محتوا').click();
    });
    cy.location('pathname').should('eq', '/use-cases/content-planning');
    cy.get('nav[aria-label="مسیر صفحه"]').within(() => {
      cy.get('[aria-current="page"]').should('have.text', 'برنامه‌ریزی محتوا');
      cy.contains('a', /^کاربردها$/).should('have.attr', 'href', '/use-cases').click();
    });
    cy.location('pathname').should('eq', '/use-cases');
    cy.get('main').contains('h1', 'کاربردهای هم‌بافت').should('be.visible');
  });

  it('serves independent robots and sitemap without upstream URLs', () => {
    const origin = Cypress.env('HAMBAFT_SITE_EXPECTED') || 'https://hambaft.ir';
    const paths = [
      '/', '/product', '/product/all-features', '/product/docs', '/product/projects',
      '/product/databases', '/product/calendar', '/product/search', '/product/forms',
      '/product/ai', '/product/agents', '/product/enterprise-search', '/product/meeting-notes',
      '/product/wiki', '/product/automations', '/product/sites',
      '/for', '/for/enterprise', '/for/small-business', '/for/startups', '/for/developers',
      '/plans', '/download', '/templates', '/starter-kits', '/help', '/help/contact',
      '/compare/hambaft-vs-notion', '/use-cases', '/use-cases/project-management',
      '/use-cases/content-planning', '/use-cases/customer-follow-up', '/use-cases/meeting-follow-up',
      '/use-cases/income-expense', '/use-cases/client-approval', '/use-cases/sales-invoice',
      '/updates', '/about', '/templates/project-management-fixture', '/templates/agency-planning-fixture',
      '/templates/unavailable-preview-fixture',
    ];
    cy.request('/sitemap.xml').then(({ status, body }) => {
      expect(status).to.equal(200);
      const urls = Array.from(String(body).matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1]);
      expect(new Set(urls).size, 'unique canonical URLs').to.equal(urls.length);
      expect([...urls].sort()).to.deep.equal(paths.map((path) => origin + path).sort());
    });
    cy.request('/robots.txt').then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(String(body)).to.contain('Disallow: /');
      expect(String(body)).not.to.contain('Sitemap:');
      expect(String(body)).not.to.contain('appflowy.com');
    });
  });

  it('uses a Persian sample and guide instead of upstream endorsements and claims', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('[data-testid="hambaft-home"]').should(($home) => {
      expect($home).to.have.attr('dir', 'rtl');
      expect($home).to.have.attr('lang', 'fa');
      expect($home[0].scrollWidth).to.be.lte($home[0].clientWidth);
      expect($home.text()).not.to.match(/SOC 2|HIPAA|ISO\/IEC 27001|Docker Pulls|Community Members/);
    }).within(() => {
      cy.get('.main-product, .reviews-section, .testimonial-section, .compliance-container').should('not.exist');
      cy.get('[data-testid="hambaft-project-preview"]').within(() => {
        cy.contains('تصویر واقعی از فضای کاری هم‌بافت با اطلاعات نمونه').should('be.visible');
        cy.get('img[alt="نمای واقعی فضای کاری هم‌بافت با اطلاعات نمونه"]').should('be.visible');
      });
      cy.get('#hambaft-guide').within(() => {
        cy.contains('summary', 'برای اولین پروژه چه چیزهایی ثبت کنم؟').click();
        cy.contains('a', 'دیدن نمونهٔ مدیریت پروژه').should('be.visible').and('have.attr', 'href', '/use-cases/project-management');
        cy.contains('summary', 'از کجا وارد نسخهٔ وب شوم؟').click();
        cy.get('[data-testid="hambaft-guide-workspace"]').should('be.visible').and('have.attr', 'href', workspaceHref);
        cy.get('[data-testid="hambaft-guide-workspace-unavailable"]').should('not.exist');
      });
    });
    cy.get('.appflowy-footer .bottom').contains('© ۲۰۲۶ هم‌بافت · Hambaft').should('exist');
    cy.get('#hambaft-guide').contains('a', 'دیدن نمونهٔ مدیریت پروژه').scrollIntoView().click();
    cy.location('pathname').should('eq', '/use-cases/project-management');
    cy.get('[data-testid="hambaft-project-use-case"]').contains('h1', 'مدیریت پروژه از درخواست تا تحویل').should('be.visible');
  });

  it('explains verified product workflows in Persian and keeps the mobile examples usable', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('#hambaft-capabilities').should('have.attr', 'dir', 'rtl').within(() => {
      const features = ['docs', 'projects', 'databases', 'calendar', 'search', 'forms', 'ai'];
      cy.get('article').should('have.length', features.length);
      for (const feature of features) {
        cy.get(`article[data-testid="hambaft-capability-${feature}"]`)
          .contains('a', 'جزئیات این بخش').should('have.attr', 'href', `/product/${feature}`);
      }
      cy.contains('دیدن قالب‌های آماده').should('have.attr', 'href', '/starter-kits');
      cy.get('[data-testid="hambaft-capability-projects"]').within(() => {
        cy.contains('نمونهٔ نمایشی').should('exist');
        cy.get('summary').click();
        cy.get('details').should('have.attr', 'open');
        cy.contains('نمونه‌های فارسی مدیریت پروژه و برنامه‌ریزی محتوا').should('be.visible');
      });
    });
    cy.get('#hambaft-capabilities').then(($section) => {
      const element = $section[0];

      expect(element.scrollWidth).to.be.lte(element.clientWidth);
    });
  });
});

describe('Persian Hambaft missing pages', () => {
  const missing = '/hambaft-page-not-found-test';

  it('serves a real 404 with useful Persian recovery on mobile', () => {
    cy.viewport(390, 844);
    cy.request({ url: missing, failOnStatusCode: false, followRedirect: false }).then((response) => {
      expect(response.status).to.equal(404);
      expect(response.headers['content-type']).to.include('text/html');
    });
    cy.visit(missing, { failOnStatusCode: false });
    cy.get('meta[name="robots"][content*="noindex"]').should('exist');
    cy.get('[data-testid="hambaft-not-found"]')
      .should(($message) => {
        expect($message).to.have.attr('lang', 'fa');
        expect($message).to.have.attr('dir', 'rtl');
      })
      .within(() => {
        cy.get('h1').should('have.text', 'این صفحه پیدا نشد');
        cy.contains('a', 'خانهٔ هم‌بافت').should('have.attr', 'href', '/');
        cy.contains('a', 'جست‌وجو در راهنمای هم‌بافت').should('have.attr', 'href', '/help#search-help');
      });
    cy.get('[data-testid="hambaft-not-found"]').contains('a', 'جست‌وجو در راهنمای هم‌بافت').click();
    cy.location('pathname').should('eq', '/help');
    cy.location('hash').should('eq', '#search-help');
    cy.location('search').should('eq', '');
    cy.get('#search-help').find('input[type="search"]').should('be.enabled').and('have.value', '').type('ورود');
    cy.get('#search-help').contains('a', 'ورود و دسترسی').should('have.attr', 'href', '#login').click();
    cy.location('hash').should('eq', '#login');
  });

  it('leaves the direct home recovery link usable on desktop', () => {
    cy.viewport(1280, 900);
    cy.visit(missing, { failOnStatusCode: false });
    cy.get('[data-testid="hambaft-not-found"]').contains('a', 'خانهٔ هم‌بافت').click();
    cy.location('pathname').should('eq', '/');
    cy.get('[data-testid="hambaft-home-intro"]').should('be.visible');
  });
});

describe('Persian Hambaft asset recovery', () => {
  it('shows RTL recovery after a repeated chunk error without refreshing in a loop', () => {
    cy.on('uncaught:exception', (error) => {
      if (error.message.includes('Hambaft smoke fixture chunk failure')) return false;
    });
    cy.viewport(390, 844);
    cy.visit('/hambaft-ci-chunk-recovery', {
      onBeforeLoad(win) {
        win.sessionStorage.setItem('hambaft-chunk-retry-v1', String(Date.now()));
      },
    });
    cy.get('[data-testid="hambaft-test-chunk-trigger"]').should('be.enabled').click();
    cy.get('[data-testid="hambaft-chunk-recovery"]', { timeout: 12000 })
      .should(($recovery) => {
        expect($recovery).to.have.attr('lang', 'fa');
        expect($recovery).to.have.attr('dir', 'rtl');
      })
      .within(() => {
        cy.contains('h1', 'صفحه کامل بارگذاری نشد').should('be.visible');
        cy.contains('button', 'بارگذاری دوباره').should('be.enabled');
        cy.contains('a', 'خانهٔ هم‌بافت').should('have.attr', 'href', '/');
      });
    cy.window().then((win) => {
      expect(win.sessionStorage.getItem('hambaft-chunk-retry-v1')).not.to.equal(null);
    });
  });
});

describe('Persian Hambaft project management guide', () => {
  it('takes the home project example to the matching downloadable starter', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('[data-testid="hambaft-preview-project-starter"]')
      .should('be.visible').and('have.attr', 'href', '/starter-kits#starter-projects');
    cy.get('[data-testid="hambaft-preview-project-starter"]').click();
    cy.location('pathname').should('eq', '/starter-kits');
    cy.location('hash').should('eq', '#starter-projects');
    cy.get('#starter-projects').contains('h3', 'مدیریت کارهای پروژه').should('be.visible');
    cy.get('#starter-projects a[download]').should('have.attr', 'href', '/starter-files/hambaft-project-work.csv');
  });

  it('explains which timeline dependencies are included without claiming automatic rescheduling', () => {
    cy.viewport(390, 844);
    cy.visit('/help#first-project');
    cy.get('#first-project').contains('a', 'راهنمای بررسی وابستگی کارها').click();
    cy.location('pathname').should('eq', '/use-cases/project-management');
    cy.location('hash').should('eq', '#project-dependencies');
    cy.get('[data-testid="project-dependencies-guide"]').within(() => {
      cy.contains('فقط پیش‌نیاز').should('be.visible');
      cy.contains('فقط کار وابسته').should('be.visible');
      cy.get('[data-testid="project-dependency-order"]').within(() => {
        cy.contains('اگر گزینهٔ «ترتیب فهرست» در نسخهٔ وب شما هست').should('be.visible');
        cy.contains('«اول تداخل‌ها» را بزنید و «فقط تداخل‌ها» را خاموش بگذارید').should('be.visible');
        cy.contains('بقیهٔ نتیجه‌ها هم می‌مانند').should('be.visible');
        cy.contains('فاصله از کم به زیاد').should('be.visible');
      });
      cy.contains('کارهای زمان‌دارِ قابل‌مشاهدهٔ همین نما').should('be.visible');
      cy.contains('تاریخ یا پیوند کارها را تغییر نمی‌دهند').should('be.visible');
    });
  });

  it('opens the guide from home and reaches the real starter kits on mobile', () => {
    const appUrl = new URL(Cypress.env('HAMBAFT_WEB_URL') || 'https://app.hambaft.ir').href;
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('[data-testid="hambaft-project-guide-link"]').click();
    cy.location('pathname').should('eq', '/use-cases/project-management');
    cy.get('[data-testid="hambaft-project-use-case"]').should(($page) => {
      expect($page).to.have.attr('dir', 'rtl');
      expect($page).to.have.attr('lang', 'fa');
    }).within(() => {
      cy.contains('h1', 'مدیریت پروژه از درخواست تا تحویل').should('be.visible');
      cy.get('[data-testid^="project-step-"]').should('have.length', 3);
      cy.contains('دادهٔ نمایشی').should('exist');
      if (appUrl) {
        cy.contains('a', 'باز کردن نسخهٔ وب هم‌بافت').should('have.attr', 'href', appUrl);
      } else {
        cy.contains('a', 'باز کردن نسخهٔ وب هم‌بافت').should('not.exist');
      }
      cy.contains('a', 'دریافت قالب شروع پروژه').should('have.attr', 'href', '/starter-kits#starter-projects').click();
    });
    cy.location('pathname').should('eq', '/starter-kits');
    cy.location('hash').should('eq', '#starter-projects');
    cy.get('[data-testid="starter-projects"]').should('be.visible').within(() => {
      cy.get('a[download]').should('have.attr', 'href', '/starter-files/hambaft-project-work.csv');
    });
  });
});

describe('Hambaft resources menu images', () => {
  const nativeImage = '/images/hambaft-resource-help.svg';
  const openResources = () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('button[aria-controls="hambaft-mobile-menu"]').should('be.enabled').click();
    cy.get('#hambaft-mobile-menu').contains('button', 'منابع').click();
  };

  it('serves all three branded guide images locally and renders the mobile illustration', () => {
    for (const path of ['/images/hambaft-resource-project.svg', nativeImage, '/images/hambaft-resource-templates.svg']) {
      cy.request(path).then((response) => {
        expect(response.status).to.equal(200);
        expect(response.headers['content-type']).to.include('image/svg+xml');
      });
    }
    openResources();
    cy.get('#hambaft-mobile-menu .drawer-nav-resource-banner').scrollIntoView().within(() => {
      cy.get('[data-testid="resource-nav-image"]').should(($image) => {
        const image = $image[0] as HTMLImageElement;
        const documentUrl = new URL(image.ownerDocument.URL);

        expect(new URL(image.currentSrc || image.src).href).to.equal(new URL(nativeImage, documentUrl).href);
        expect(image.naturalWidth).to.be.greaterThan(0);
      });
    });
  });

  it('preserves a legible and actionable resource link when the image returns 404', () => {
    cy.intercept('GET', nativeImage, { statusCode: 404 }).as('missingResourceImage');
    openResources();
    cy.get('#hambaft-mobile-menu .drawer-nav-resource-banner').scrollIntoView();
    cy.wait('@missingResourceImage');
    cy.get('#hambaft-mobile-menu .drawer-nav-resource-banner').should('have.attr', 'href')
      .and('eq', '/help');
    cy.get('#hambaft-mobile-menu .drawer-nav-resource-banner').within(() => {
      cy.get('[data-testid="resource-nav-image-fallback"]').should('exist');
      cy.contains('راهنمای شروع به کار با هم‌بافت').scrollIntoView().should('be.visible').click();
    });
    cy.location('pathname').should('eq', '/help');
  });
});

it('keeps a single main landmark on the Persian audience and feature directories', () => {
  cy.viewport(390, 844);
  for (const [path, title] of [
    ['/for', 'یک فضای کاری، برای شیوه‌های مختلف کار تیم'],
    ['/product/all-features', 'فهرست ۳۲۶ قابلیت بررسی‌شده و وضعیت هم‌بافت'],
  ]) {
    cy.visit(path);
    cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
    cy.get('a.hambaft-skip-link').should('have.attr', 'href', '#hambaft-main-content');
    cy.get('#hambaft-main-content [lang="fa"][dir="rtl"]').contains('h1', title).should('be.visible');
  }
});

describe('Persian Hambaft product attribution', () => {
  it('opens a branded About page and distinguishes inherited AppFlowy material', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('.appflowy-footer').contains('a', 'تازه‌های هم‌بافت').should('have.attr', 'href', '/updates');
    cy.get('.appflowy-footer').contains('a', 'دربارهٔ هم‌بافت').scrollIntoView().click();
    cy.location('pathname').should('eq', '/about');
    cy.title().should('contain', 'هم‌بافت');
    cy.get('[data-testid="hambaft-about"]').should(($page) => {
      expect($page).to.have.attr('dir', 'rtl');
      expect($page).to.have.attr('lang', 'fa');
      expect($page.find('img')).to.have.length(0);
    }).within(() => {
      cy.contains('h1', 'دربارهٔ هم‌بافت').should('be.visible');
      cy.get('section[aria-labelledby="hambaft-upstream-title"]').within(() => {
        cy.contains('h2', 'نسبت هم‌بافت با AppFlowy').should('be.visible');
        cy.contains('مربوط به همان پروژه است، نه هم‌بافت').should('be.visible');
        cy.contains('a', 'دیدن پروژهٔ AppFlowy در گیت‌هاب')
          .should('have.attr', 'href', 'https://github.com/AppFlowy-IO/AppFlowy');
      });
      cy.contains('a', 'خواندن مستندات هم‌بافت').should('have.attr', 'href', 'https://docs.hambaft.ir/');
      cy.contains('a', 'دیدن نمونهٔ مدیریت پروژه').should('have.attr', 'href', '/use-cases/project-management');
    });
  });
});

it('serves the original Hambaft sharing image as a PNG independently of the live host', () => {
  cy.request({ url: '/hambaft-share', encoding: 'binary' }).then((response) => {
    expect(response.status).to.equal(200);
    expect(response.headers['content-type']).to.include('image/png');
    expect(response.body.byteLength ?? response.body.length).to.be.greaterThan(1000);
  });
});

describe('Hambaft legacy newsletter attribution', () => {
  it('keeps the legacy URL read-only and reaches real Hambaft updates on mobile', () => {
    cy.viewport(390, 844);
    cy.visit('/subscribe-newsletter');
    cy.get('head meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
    cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/subscribe-newsletter');
    cy.get('[data-testid="hambaft-legacy-newsletter"]').should(($page) => {
      expect($page).to.have.attr('lang', 'fa');
      expect($page).to.have.attr('dir', 'rtl');
      expect($page.find('input, form')).to.have.length(0);
      expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
    }).within(() => {
      cy.contains('a', 'رفتن به خبرنامه در سایت AppFlowy')
        .should('have.attr', 'href', 'https://appflowy.com/subscribe-newsletter');
      cy.contains('a', 'خواندن تازه‌های هم‌بافت').click();
    });
    cy.location('pathname').should('eq', '/updates');
    cy.get('[data-testid="hambaft-updates"]').should('be.visible');
  });
});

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

describe('Hambaft public site display troubleshooting', () => {
  it('finds the Persian guide and opens the font and loading checks on mobile', () => {
    cy.viewport(390, 844);
    cy.visit('/help');
    cy.get('[data-testid="hambaft-help-search"]').within(() => {
      cy.get('input[type="search"]').should('be.enabled').type('فونت پیدا');
      cy.get('[role="status"]').should('contain.text', '۱ موضوع');
      cy.contains('a', 'مشکل نمایش عکس یا فونت').should('have.attr', 'href', '#site-display').click();
    });
    cy.location('hash').should('eq', '#site-display');
    cy.get('[data-testid="hambaft-display-checks"]').within(() => {
      cy.get('details').should('have.length', 3);
      cy.contains('summary', 'فقط بعضی عکس‌ها نمی‌آیند').click();
      cy.contains('a', 'بازکردن تصویر نمونه در زبانهٔ جدید')
        .should('be.visible').and('have.attr', 'href', '/images/hambaft-resource-project.svg');
      cy.contains('سالم‌بودن عکس اصلی را ثابت نمی‌کند').should('be.visible');
      cy.contains('summary', 'نوشته خواناست ولی ظاهر فونت فرق دارد').click();
      cy.contains('قلم جایگزین').should('be.visible');
      cy.contains('summary', 'صفحه کامل بارگذاری نمی‌شود').click();
      cy.contains('تنظیمات امنیتی را خاموش نکنید').should('be.visible');
    });
    cy.request('/images/hambaft-resource-project.svg').then(({ status, headers, body }) => {
      expect(status).to.eq(200);
      expect(headers['content-type']).to.include('image/svg+xml');
      expect(String(body)).to.contain('<svg');
    });
    cy.get('#site-display').contains('a', 'چه اطلاعاتی برای گزارش خطا لازم است؟').click();
    cy.location('pathname').should('eq', '/help/contact');
    cy.get('[data-testid="hambaft-contact"]').contains('a', 'راهنمای رفع مشکل عکس یا فونت')
      .should('have.attr', 'href', '/help#site-display');
  });
});

it('copies a static display report template and falls back to local selection', () => {
  cy.viewport(390, 844);
  cy.visit('/help/contact', {
    onBeforeLoad(window) {
      const writeText = cy.stub().as('reportCopy');
      writeText.onFirstCall().resolves(undefined);
      writeText.onSecondCall().rejects(new Error('Fixture clipboard denied'));
      Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText } });
    },
  });
  cy.get('[data-testid="hambaft-display-report-template"]').within(() => {
    cy.contains('summary', 'الگوی گزارش مشکل نمایش').click();
    cy.contains('بخش بعد از علامت سؤال یا پیوند دعوت را نفرستید').should('be.visible');
    cy.get('textarea[readonly]').should(($text) => {
      expect($text.val()).to.contain('نام صفحه و بخش:');
      expect($text.val()).to.contain('دستگاه و مرورگر:');
    });
    cy.contains('button', 'کپی متن الگو').should('be.enabled').click();
    cy.get('[role="status"]').should('contain.text', 'متن الگو کپی شد');
    cy.contains('button', 'کپی متن الگو').click();
    cy.get('[role="status"]').should('contain.text', 'متن انتخاب‌شده را دستی کپی کنید');
    cy.get('textarea[readonly]').should('be.focused');
    cy.get('form, input, iframe').should('not.exist');
  });
  cy.get('@reportCopy').should('have.been.calledTwice');
  cy.location('pathname').should('eq', '/help/contact');
});

it('describes the income and expense CSV as an offline starter, not a financial service', () => {
  cy.viewport(390, 844);
  cy.visit('/starter-kits#starter-income-expense');
  cy.get('[data-testid="starter-income-expense"]').within(() => {
    cy.contains('h3', 'ثبت دخل‌وخرج ساده').should('be.visible');
    cy.get('[data-testid="starter-income-expense-notes"]').contains('به بانک وصل نمی‌شود').should('be.visible');
    cy.get('a[download]').should('have.attr', 'download', 'hambaft-income-expense.csv');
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

it('opens a real project example from the starter found by a task-board search on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/starter-kits');
  cy.get('[data-testid="hambaft-starter-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('کانبان');
    cy.contains('a', 'مدیریت کارهای پروژه').should('have.attr', 'href', '#starter-projects').click();
  });
  cy.location('hash').should('eq', '#starter-projects');
  cy.get('#starter-projects').within(() => {
    cy.get('a[download]').should('have.attr', 'download', 'hambaft-project-work.csv');
    cy.contains('p', 'دسترسی یا اعلان ایجاد نمی‌کند').should('be.visible');
    cy.contains('a', 'نمونهٔ اجرای پروژه را ببینید').click();
  });
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.get('[data-testid="hambaft-project-use-case"]').should('be.visible');
});

describe('Public project CSV preview', () => {
  const sample = '/starter-files/hambaft-project-work.csv';

  it('renders the actual project CSV rows on demand in Persian mobile layout', () => {
    cy.viewport(390, 844);
    cy.intercept('GET', sample).as('projectSample');
    cy.visit('/starter-kits#starter-projects');
    cy.get('[data-testid="hambaft-project-csv-preview"]').should('have.attr', 'data-ready', 'true')
      .contains('summary', 'پیش‌نمایش فایل پروژه').click();
    cy.wait('@projectSample').its('response.statusCode').should('eq', 200);
    cy.get('[data-testid="hambaft-project-csv-preview"]').within(() => {
      cy.get('thead th').should('have.length', 5);
      cy.get('tbody tr').should('have.length', 3);
      cy.contains('td', 'بازبینی صفحهٔ محصول').should('be.visible');
      cy.contains('bdi', '2027-01-05').should('have.attr', 'dir', 'ltr');
    });
    cy.get('#starter-projects a[download]').should('have.attr', 'href', sample);
  });

  it('keeps the download link and retries safely when the preview read fails', () => {
    cy.intercept({ method: 'GET', url: sample, times: 1 }, { statusCode: 404 }).as('failedProjectSample');
    cy.visit('/starter-kits');
    cy.get('[data-testid="hambaft-project-csv-preview"]').should('have.attr', 'data-ready', 'true')
      .contains('summary', 'پیش‌نمایش فایل پروژه').click();
    cy.wait('@failedProjectSample');
    cy.get('[data-testid="hambaft-project-csv-preview"]').find('[role="status"]')
      .should('contain.text', 'پیش‌نمایش بارگذاری نشد');
    cy.get('#starter-projects a[download]').should('have.attr', 'href', sample);
    cy.get('[data-testid="hambaft-project-csv-preview"]').contains('button', 'تلاش دوباره').focus().click();
    cy.get('[data-testid="hambaft-project-csv-preview"]').find('tbody tr').should('have.length', 3);
    cy.focused().should('match', '[data-testid="hambaft-project-csv-preview"] summary');
    cy.get('[data-testid="hambaft-project-csv-preview"]').should('have.attr', 'open');
  });
});

it('reaches the Persian income and expense example and downloads the real offline starter', () => {
  cy.viewport(390, 844);
  cy.visit('/use-cases');
  cy.contains('a', 'نمونهٔ ثبت دخل‌وخرج').click();
  cy.location('pathname').should('eq', '/use-cases/income-expense');
  cy.get('[data-testid="hambaft-income-expense"]').should(($page) => {
    expect($page).to.have.attr('lang', 'fa');
    expect($page).to.have.attr('dir', 'rtl');
    expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
  }).within(() => {
    cy.get('tbody tr').should('have.length', 3);
    cy.contains('به بانک وصل نمی‌شود').should('be.visible');
    cy.contains('a', 'دانلود قالب دخل‌وخرج').should('have.attr', 'href', '/starter-files/hambaft-income-expense.csv')
      .and('have.attr', 'download', 'hambaft-income-expense.csv');
    cy.contains('a', 'راهنمای ورود فایل به فضای کار').click();
  });
  cy.location('pathname').should('eq', '/starter-kits');
  cy.location('hash').should('eq', '#hambaft-starter-import');
  cy.request('/starter-files/hambaft-income-expense.csv').its('body').should('contain', 'چاپ پوستر,هزینه,250000');
});

it('separates upstream Flutter packages from Hambaft templates in Persian', () => {
  cy.viewport(390, 844);
  cy.visit('/appflowy-blocks');
  cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
  cy.get('section[aria-labelledby="upstream-blocks-title"]').should('be.visible');
  cy.get('head meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
  cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/appflowy-blocks');
  cy.get('[data-testid="appflowy-legacy-blocks"]').should(($page) => {
    expect($page).to.have.attr('lang', 'fa');
    expect($page).to.have.attr('dir', 'rtl');
    expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
  }).within(() => {
    cy.contains('قالب یا محصول هم‌بافت نیستند').should('be.visible');
    cy.contains('a', 'AppFlowy Editor').should('have.attr', 'href', 'https://pub.dev/packages/appflowy_editor');
    cy.contains('a', 'AppFlowy Board').should('have.attr', 'href', 'https://pub.dev/packages/appflowy_board');
    cy.contains('a', 'دیدن قالب‌های فارسی هم‌بافت').click();
  });
  cy.location('pathname').should('eq', '/starter-kits');
});

it('credits upstream contributors without treating their names as Hambaft endorsements', () => {
  cy.viewport(390, 844);
  cy.visit('/contributors');
  cy.get('head meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
  cy.get('head link[rel="canonical"]').should('have.attr', 'href', 'https://appflowy.com/contributors');
  cy.get('[data-testid="appflowy-legacy-contributors"]').should(($page) => {
    expect($page).to.have.attr('lang', 'fa');
    expect($page).to.have.attr('dir', 'rtl');
    expect($page[0].scrollWidth).to.be.lte($page[0].clientWidth);
  }).within(() => {
    cy.contains('نه تیم هم‌بافت').should('be.visible');
    cy.contains('a', 'دیدن فهرست رسمی AppFlowy').should('have.attr', 'href', 'https://appflowy.com/contributors');
    cy.contains('a', 'دربارهٔ هم‌بافت').click();
  });
  cy.location('pathname').should('eq', '/about');
});

it('explains the project subtable setup only for web workspaces that have the control', () => {
  cy.viewport(390, 844);
  cy.visit('/use-cases/project-management#project-subtables');
  cy.get('[data-testid="project-subtables-guide"]').should(($section) => {
    expect($section[0].scrollWidth).to.be.lte($section[0].clientWidth);
  }).within(() => {
    cy.contains('اگر در نسخهٔ وب فضای کارتان').should('be.visible');
    cy.root().children('ol').children('li').should('have.length', 3);
    cy.contains('دریافت فایل نمونهٔ پروژه این ارتباط را خودکار تنظیم نمی‌کند').should('be.visible');
    cy.get('[data-testid="project-subtable-browse"]').within(() => {
      cy.contains('h3', 'بین هزینه‌های همین پروژه بگردید').should('be.visible');
      cy.contains('bdi', 'کارت ۱۲').should('be.visible');
      cy.contains('کلیک اول صعودی، دوم نزولی و سوم بازگشت').should('be.visible');
      cy.contains('ممکن است نسخهٔ فعلی فضای کارتان').should('be.visible');
    });
    cy.contains('a', 'دیدن نمونهٔ ثبت دخل‌وخرج').click();
  });
  cy.location('pathname').should('eq', '/use-cases/income-expense');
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
  cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 7);
  cy.contains('a', 'راهنمای زیرجدول پروژه').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-subtables');
});

it('links the sprint planning update to its Persian project guide on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/updates');
  cy.contains('a', 'راهنمای برنامه‌ریزی اسپرینت').should('be.visible').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-sprint-planning');
  cy.get('[data-testid="project-sprint-planning-guide"]').within(() => {
    cy.contains('h2', 'کارهای دورهٔ بعد را کنار بک‌لاگ بررسی کنید').should('be.visible');
    cy.contains('کارها را به دورهٔ دیگری منتقل نمی‌کند').should('be.visible');
    cy.contains('ممکن است نسخهٔ فعلی فضای کارتان هنوز آن را نداشته باشد').should('be.visible');
    cy.get('[data-testid="project-sprint-list-review"]').within(() => {
      cy.contains('h3', 'مرور اسپرینت در نمای فهرست').should('be.visible');
      cy.contains('با گروه‌بندی اصلی').should('be.visible');
      cy.contains('اگر در نسخهٔ وب شما مرورِ گروه‌بندی ثانویه فعال است').should('be.visible');
      cy.contains('زیرتسک‌های شاخه‌های بسته شمرده نمی‌شوند').should('be.visible');
      cy.contains('گروه‌های بسته یا پنهان').should('be.visible');
      cy.contains('همین نما از قبل برنامهٔ اسپرینت دارد').should('be.visible');
      cy.contains('فقط ردیف‌هایی را در نظر می‌گیرد که فعلاً نشان داده می‌شوند').should('be.visible');
      cy.contains('از نمای دیگر کپی نمی‌کند').should('be.visible');
    });
    cy.get('[data-testid="project-sprint-board-review"]').within(() => {
      cy.contains('h3', 'مرور اسپرینت در برد و زیرگروه‌های آن').should('be.visible');
      cy.contains('کارِ مشترک بین دو ستون یک‌بار شمرده می‌شود').should('be.visible');
      cy.contains('فقط کارت‌های بخش‌های باز و بارگذاری‌شده').should('be.visible');
      cy.contains('هنگام انتخاب گروهی، مرور غیرفعال است').should('be.visible');
    });
    cy.get('[data-testid="project-sprint-planning-default"]').within(() => {
      cy.contains('ترتیب برنامه‌ریزی: فعال، بعدی، آخرین بسته').should('be.visible');
      cy.contains('بک‌لاگ آخر می‌ماند').should('be.visible');
      cy.contains('اسپرینت دیگری جای آن نمی‌آید').should('be.visible');
      cy.contains('همان بخش‌های روی صفحه را به همان ترتیب').should('be.visible');
    });
    cy.get('[data-testid="project-sprint-name-order"]').within(() => {
      cy.contains('h3', 'دوره‌ها را بر اساس نام مرتب کنید').should('be.visible');
      cy.contains('پکیج ۲» قبل از «پکیج ۱۲').should('be.visible');
      cy.contains('بک‌لاگ آخر می‌ماند').should('be.visible');
    });
    cy.get('[data-testid="project-closed-sprint-counts"]').within(() => {
      cy.contains('ناتمام با ثبت‌نشده فرق دارد').should('be.visible');
      cy.contains('فقط یک کار قطعاً ناتمام بوده').should('be.visible');
      cy.contains('جمع به کارهای همین نما محدود است').should('be.visible');
    });
  });
});

it('opens the current sprint status guide from Persian project help on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/help#first-project');
  cy.get('#first-project').contains('a', 'پیدا کردن کارهای ناتمام اسپرینت').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-current-sprint-status');
  cy.get('[data-testid="project-current-sprint-status-guide"]').within(() => {
    cy.contains('h3', 'فقط کارهای ناتمامِ همین دوره را پیدا کنید').should('be.visible');
    cy.contains('به چک‌باکس تکمیلِ همان جدول نیاز دارد').should('be.visible');
    cy.contains('این کارها را ناتمام حساب نکنید').should('be.visible');
    cy.contains('نتیجهٔ ثبت‌شدهٔ زمان بستن').should('be.visible');
  });
});

it('opens the conditional web backlog status guide from Persian project help', () => {
  cy.viewport(390, 844);
  cy.visit('/help#first-project');
  cy.get('#first-project').contains('a', 'پیدا کردن کارهای ناتمام بک‌لاگ').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-backlog-status');
  cy.get('[data-testid="project-backlog-status-guide"]').within(() => {
    cy.contains('h3', 'کارهای ناتمامِ بدون اسپرینت را پیدا کنید').should('be.visible');
    cy.contains('فقط بک‌لاگ').should('be.visible');
    cy.contains('ستون تیکِ تکمیل').should('be.visible');
    cy.contains('در «نامشخص» می‌مانند، نه «ناتمام»').should('be.visible');
    cy.contains('ممکن است نسخهٔ فعلی فضای کارتان هنوز این فیلتر را نداشته باشد').should('be.visible');
  });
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
  cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 7);
  cy.location('pathname').should('eq', '/updates');
  cy.contains('a', 'راهنمای پیش‌نمایش نخستین خلاصه').click();
  cy.location('pathname').should('eq', '/use-cases/meeting-follow-up');
  cy.location('hash').should('eq', '#meeting-first-summary');
  cy.get('[data-testid="hambaft-meeting-first-summary-guide"]').within(() => {
    cy.contains('«ذخیره به‌عنوان اولین خلاصه»').should('be.visible');
    cy.contains('پیش‌نویس قبلی ذخیره نمی‌شود').should('be.visible');
    cy.contains('این مسیر جلسه را ضبط نمی‌کند').should('be.visible');
  });
});

it('describes direct expense editing as conditional and keeps the installed preview read-only', () => {
  cy.viewport(390, 844);
  cy.visit('/download#which-version');
  cy.get('[data-testid="hambaft-download-version-guide"]').within(() => {
    cy.contains('هر دو جدول اجازهٔ ویرایش می‌دهند').should('be.visible');
    cy.contains('فایل نصب عمومی هنوز در دسترس نیستند').should('be.visible');
    cy.contains('a', 'خواندن راهنمای زیرجدول هزینه‌ها').click();
  });
  cy.location('hash').should('eq', '#project-subtables');
  cy.get('[data-testid="project-subtables-guide"]').within(() => {
    cy.contains('همان‌جا روی مبلغ بزنید').should('be.visible');
    cy.contains('اول دسترسی و قفل جدول را بررسی کنید').should('be.visible');
  });
});

it('links the AI comparison to the Persian row review guide without claiming automatic writes', () => {
  cy.viewport(390, 844);
  cy.visit('/compare/hambaft-vs-notion');
  cy.get('[data-testid="comparison-ai-row-review"]').within(() => {
    cy.contains('مسیر دستی است').should('be.visible');
    cy.contains('a', 'مستند رسمی پرکردن فیلد با هوش مصنوعی Notion')
      .should('have.attr', 'href', 'https://www.notion.com/help/autofill');
    cy.contains('a', 'راهنمای مرور خلاصه و ترجمه در هم‌بافت').click();
  });
  cy.location('pathname').should('eq', '/help');
  cy.location('hash').should('eq', '#ai-row-review');
  cy.get('[data-testid="hambaft-ai-row-guide"]').within(() => {
    cy.contains('فقط باز کردن این پنجره داده‌ای ارسال نمی‌کند').should('be.visible');
    cy.contains('کپی پیشنهاد سلول را تغییر نمی‌دهد').should('be.visible');
    cy.contains('درخواستِ از قبل فرستاده‌شده را لغو نمی‌کند').should('be.visible');
  });
});

it('browses Persian starter groups with stable template anchors on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/starter-kits');
  cy.get('[data-testid="hambaft-starter-group-nav"]').within(() => {
    cy.contains('a', 'پروژه و کار تیمی').should('contain.text', '۲ قالب');
    cy.contains('a', 'هزینه و دخل‌وخرج').should('contain.text', '۳ قالب').click();
  });
  cy.location('hash').should('eq', '#starter-group-money');
  cy.get('#starter-group-money').within(() => {
    cy.contains('h2', 'هزینه و دخل‌وخرج').should('be.visible');
    cy.contains('h3', 'ثبت هزینه‌های پروژه').should('be.visible');
    cy.contains('h3', 'ثبت دخل‌وخرج ساده').should('be.visible');
    cy.contains('h3', 'فاکتور فروش با جدول اقلام').should('be.visible');
    cy.get('article').should('have.length', 3);
    cy.get('a[download]').should('have.length', 4).then(($downloads) => {
      expect($downloads.toArray().map((link) => link.getAttribute('download')).sort()).to.deep.equal([
        'hambaft-income-expense.csv',
        'hambaft-invoice-items.csv',
        'hambaft-invoices.csv',
        'hambaft-project-costs.csv',
      ]);
    });
  });
  cy.get('#starter-projects').should('exist');
});

it('finds and serves the fictional client-approval starter for agencies', () => {
  cy.viewport(390, 844);
  cy.visit('/starter-kits');
  cy.get('[data-testid="hambaft-starter-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('تاييد تحويل');
    cy.contains('a', 'تأیید تحویل مشتری').should('have.attr', 'href', '#starter-client-approval').click();
  });
  cy.location('hash').should('eq', '#starter-client-approval');
  cy.get('#starter-client-approval').within(() => {
    cy.contains('برای مشتری پیام نمی‌فرستد').should('be.visible');
    cy.get('a[download]').should('have.attr', 'download', 'hambaft-client-approval.csv');
  });
  cy.request('/starter-files/hambaft-client-approval.csv').then(({ status, body }) => {
    expect(status).to.equal(200);
    expect(body).to.include('طرح صفحهٔ محصول,فروشگاه نمونه,منتظر تأیید');
    expect(body.trim().split('\n')).to.have.length(4);
  });
});

it('opens the Persian delivery guide on mobile and connects it to the issued starter', () => {
  cy.viewport(375, 812);
  cy.visit('/use-cases');
  cy.contains('a', 'نمونهٔ تأیید تحویل مشتری').click();
  cy.location('pathname').should('eq', '/use-cases/client-approval');
  cy.get('[data-testid="hambaft-client-approval"]').should('have.attr', 'dir', 'rtl').within(() => {
    cy.contains('h1', 'پیگیری تأیید تحویل مشتری').should('be.visible');
    cy.contains('dd', 'انتخاب چیدمان نهایی').should('be.visible');
    cy.contains('جای تأیید رسمی نیست').should('be.visible');
    cy.contains('a', 'دانلود قالب تأیید تحویل')
      .should('have.attr', 'href', '/starter-files/hambaft-client-approval.csv');
    cy.contains('a', 'راهنمای ورود فایل').should('have.attr', 'href', '/starter-kits#hambaft-starter-import');
  });
  cy.visit('/starter-kits#starter-client-approval');
  cy.get('#starter-client-approval').contains('a', 'نمونهٔ پیگیری تحویل را ببینید')
    .should('have.attr', 'href', '/use-cases/client-approval');
});

it('previews the exact local delivery, cash, and invoice-item files only when expanded', () => {
  cy.viewport(390, 844);
  cy.intercept('GET', '/starter-files/hambaft-client-approval.csv').as('deliveryPreview');
  cy.intercept('GET', '/starter-files/hambaft-income-expense.csv').as('cashPreview');
  cy.intercept('GET', '/starter-files/hambaft-invoice-items.csv').as('invoiceItemsPreview');
  cy.visit('/starter-kits');
  cy.get('details[data-testid$="csv-preview"]').should('have.length', 9);
  cy.get('[data-testid="hambaft-invoice-csv-preview"]').should('exist');
  cy.get('[data-testid="hambaft-invoice-items-csv-preview"]').should('have.attr', 'data-ready', 'true');
  cy.get('@invoiceItemsPreview.all').should('have.length', 0);
  cy.get('[data-testid="hambaft-client-approval-csv-preview"]').should('have.attr', 'data-ready', 'true');
  cy.get('@deliveryPreview.all').should('have.length', 0);
  cy.get('@cashPreview.all').should('have.length', 0);
  cy.get('[data-testid="hambaft-client-approval-csv-preview"] summary').click();
  cy.wait('@deliveryPreview').its('response.statusCode').should('eq', 200);
  cy.get('[data-testid="hambaft-client-approval-csv-preview"]').within(() => {
    cy.get('thead th').should('have.length', 6).eq(4).should('have.text', 'موعد پاسخ');
    cy.get('tbody tr').should('have.length', 3);
    cy.contains('bdi', '2027-01-07').should('have.attr', 'dir', 'ltr');
    cy.contains('برای دیدن بقیهٔ ستون‌ها').should('be.visible');
    cy.get('[role="region"]').should('have.attr', 'tabindex', '0');
    cy.contains('td', 'انتخاب چیدمان نهایی').scrollIntoView().should('be.visible');
  });
  cy.get('@cashPreview.all').should('have.length', 0);
  cy.get('[data-testid="hambaft-income-expense-csv-preview"] summary').click();
  cy.wait('@cashPreview').its('response.statusCode').should('eq', 200);
  cy.get('[data-testid="hambaft-income-expense-csv-preview"]').within(() => {
    cy.get('tbody tr').should('have.length', 3);
    cy.contains('bdi', '250000').should('have.attr', 'dir', 'ltr');
  });
  cy.get('#starter-income-expense a[download]').should('have.attr', 'href', '/starter-files/hambaft-income-expense.csv');
  cy.get('@invoiceItemsPreview.all').should('have.length', 0);
  cy.get('#starter-invoice a[download="hambaft-invoice-items.csv"]')
    .should('have.attr', 'href', '/starter-files/hambaft-invoice-items.csv');
  cy.get('[data-testid="hambaft-invoice-items-csv-preview"] summary').scrollIntoView().click();
  cy.wait('@invoiceItemsPreview').its('response.statusCode').should('eq', 200);
  cy.get('[data-testid="hambaft-invoice-items-csv-preview"]').within(() => {
    cy.get('thead th').should('have.length', 6).eq(1).should('have.text', 'شرح کالا');
    cy.get('tbody tr').should('have.length', 3);
    cy.contains('td', 'صفحه‌کلید').scrollIntoView().should('be.visible');
  });
});

it('uses the single shared main landmark for a direct legacy article', () => {
  cy.viewport(390, 844);
  cy.visit('/blog/tech-design-flutter-rust');
  cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
  cy.get('a.hambaft-skip-link').should('have.attr', 'href', '#hambaft-main-content');
  cy.get('#hambaft-main-content').contains('h1', 'How we built Appflowy with Flutter and Rust')
    .should('be.visible');
});

it('keeps an upstream article link readable when its blog cover cannot load', () => {
  cy.viewport(390, 844);
  cy.intercept('GET', '**/images/blog/appflowy-vs-confluence/project-tracking.webp', { statusCode: 404 }).as('blogCover404');
  cy.visit('/blog');
  cy.wait('@blogCover404').its('response.statusCode').should('eq', 404);
  cy.get('[data-testid="appflowy-blog-index"] article').first().within(() => {
    cy.get('[data-testid="blog-cover-fallback"]').should('be.visible')
      .and('have.attr', 'dir', 'rtl').and('contain.text', 'تصویر در دسترس نیست');
    cy.get('a[href^="/blog/"]').first().should('be.visible');
    cy.get('h2').first().should('be.visible');
  });
});

it('distinguishes the English upstream blog from original Persian Hambaft help', () => {
  cy.viewport(390, 844);
  cy.visit('/blog');
  cy.get('[data-testid="appflowy-blog-index"]').should('have.attr', 'lang', 'en').within(() => {
    cy.contains('h1', 'In the Flow').should('be.visible');
    cy.get('a[href^="/blog/"]').should('have.length.at.least', 1);
    cy.get('[data-testid="hambaft-blog-guide"]').should('have.attr', 'dir', 'rtl').within(() => {
      cy.contains('متعلق به پروژهٔ اصلی').should('be.visible');
      cy.contains('a', 'تازه‌های هم‌بافت').should('have.attr', 'href', '/updates');
      cy.contains('a', 'راهنمای فارسی هم‌بافت').should('have.attr', 'href', '/help').click();
    });
  });
  cy.location('pathname').should('eq', '/help');
  cy.get('[data-testid="hambaft-help"]').should('be.visible');
});

it('keeps legacy careers attributed to upstream and preserves its external job link', () => {
  cy.viewport(390, 844);
  cy.visit('/join#opening');
  cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
  cy.get('a.hambaft-skip-link').should('have.attr', 'href', '#hambaft-main-content');
  cy.get('#hambaft-main-content [data-testid="appflowy-legacy-careers"]').should('have.attr', 'dir', 'rtl').within(() => {
    cy.contains('آگهی استخدام هم‌بافت نیست').should('be.visible');
    cy.contains('a', 'Senior Frontend Developer').should('have.attr', 'href', 'https://apply.workable.com/appflowy/j/D00DA4DE03/');
    cy.contains('a', 'صفحهٔ رسمی فرصت‌های شغلی AppFlowy').should('have.attr', 'href', 'https://appflowy.com/join');
    cy.contains('a', 'دربارهٔ هم‌بافت').click();
  });
  cy.location('pathname').should('eq', '/about');
});

it('previews the project-cost sample and explains that its project name is not a relation', () => {
  cy.viewport(390, 844);
  cy.visit('/use-cases/project-management#project-subtables');
  cy.get('[data-testid="project-subtables-guide"]').contains('a', 'دریافت قالب ثبت هزینه‌های پروژه')
    .should('have.attr', 'href', '/starter-kits#starter-project-costs').scrollIntoView().click();
  cy.location('hash').should('eq', '#starter-project-costs');
  cy.get('#starter-project-costs').within(() => {
    cy.contains('نام پروژه').should('exist');
    cy.contains('ارتباط نمی‌سازد').should('be.visible');
    cy.contains('a', 'راهنمای اتصال هزینه‌ها به پروژه')
      .should('have.attr', 'href', '/use-cases/project-management#project-subtables');
    cy.get('details summary').scrollIntoView().click();
    cy.get('thead th').should('have.length', 6);
    cy.get('tbody tr').should('have.length', 3).last().find('td').eq(2).find('bdi').should('have.text', '');
  });
});

it('distinguishes visible cost totals from full project totals in the Persian guide', () => {
  cy.viewport(390, 844);
  cy.visit('/use-cases/project-management#project-cost-review');
  cy.get('[data-testid="project-cost-review"]').should(($details) => {
    expect($details).not.to.have.attr('open');
  }).within(() => {
    cy.get('summary').scrollIntoView().click();
    cy.contains('فقط خانه‌های خالی').should('be.visible');
    cy.contains('مبلغ صفر، خالی نیست').should('be.visible');
    cy.contains('نمایش جمع ستون‌های عددی').should('be.visible');
    cy.contains('ردیف‌های نمایان و بارگیری‌شده').should('be.visible');
    cy.contains('۴۳۰٬۰۰۰').should('be.visible');
  });
});

it('links the Persian help page to troubleshooting missing project-cost rows', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('#first-project').contains('a', 'اگر ردیفی در زیرجدول هزینه‌ها دیده نمی‌شود').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-missing-costs');
  cy.get('[data-testid="project-missing-costs"]').should(($details) => {
    expect($details).not.to.have.attr('open');
  }).within(() => {
    cy.get('summary').scrollIntoView().click();
    cy.contains('پاک‌کردن همهٔ فیلترهای زیرجدول').should('be.visible');
    cy.contains('ردیف تازه‌ای هم بارگیری نمی‌کند').should('be.visible');
    cy.contains('تلاش دوباره برای خواندن ردیف‌ها').should('be.visible');
    cy.contains('باز کردن جدول اصلی').should('be.visible');
  });
});

it('localizes the expired invitation without showing unverified names or fetching invite pictures', () => {
  cy.viewport(390, 844);
  cy.intercept('https://invite-img.example.invalid/**').as('externalInviteAsset');
  cy.visit('/invitation/expired?user_name=unverified-user&workspace_name=unverified-workspace&user_icon=https%3A%2F%2Finvite-img.example.invalid%2Fuser.png&workspace_icon=https%3A%2F%2Finvite-img.example.invalid%2Fteam.png');
  cy.get('head meta[name="referrer"]').should('have.attr', 'content', 'no-referrer');
  cy.get('head meta[name="robots"]').should('have.attr', 'content').and('contain', 'noindex');
  cy.get('[data-testid="hambaft-expired-invitation"]').should(($page) => {
    expect($page).to.have.attr('lang', 'fa');
    expect($page).to.have.attr('dir', 'rtl');
    expect($page.text()).not.to.contain('unverified-user');
    expect($page.text()).not.to.contain('unverified-workspace');
  }).within(() => {
    cy.contains('h1', 'پیوند دعوت منقضی شده است').should('be.visible');
    cy.contains('دعوت را تمدید نمی‌کند').should('be.visible');
    cy.contains('a', 'دانلود رسمی AppFlowy').should('have.attr', 'href', 'https://appflowy.com/download');
    cy.contains('a', 'دیسکورد AppFlowy').should('have.attr', 'href', 'https://discord.gg/9Q2xaN37tV');
    cy.get('img, form').should('not.exist');
  });
  cy.get('@externalInviteAsset.all').should('have.length', 0);
  cy.contains('a', 'راهنمای ورود و دسترسی هم‌بافت').click();
  cy.location('pathname').should('eq', '/help');
  cy.location('hash').should('eq', '#login');
});

it('opens the project example directly from first-project help on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/help#first-project');
  cy.get('#first-project').contains('a', 'دیدن نمونهٔ مدیریت پروژه').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.get('[data-testid="hambaft-project-guide-nav"]').should('be.visible');
});

it('links the Persian first-project help to the conditional List color guide', () => {
  cy.viewport(390, 844);
  cy.visit('/help#first-project');
  cy.get('#first-project').contains('a', 'راهنمای مشخص‌کردن کارهای باز').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-list-colors');
  cy.get('[data-testid="project-list-colors-guide"]').within(() => {
    cy.contains('شرط رنگ چک‌باکس').should('be.visible');
    cy.contains('کاری را پنهان، جابه‌جا یا تمام نمی‌کند').should('be.visible');
  });
});

it('links first-project help to the Web List hierarchy guide', () => {
  cy.viewport(390, 844);
  cy.visit('/help#first-project');
  cy.get('#first-project').contains('a', 'دیدن زیرتسک‌ها در نمای فهرست').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-list-subtasks');
  cy.get('[data-testid="project-list-subtasks-guide"]').within(() => {
    cy.contains('نوع ردیف‌ها').should('be.visible');
    cy.contains('شاخه‌های جمع‌شده همچنان بسته می‌مانند').should('be.visible');
    cy.contains('فیلترهای نما را کنار نمی‌زند').should('be.visible');
  });
});

it('links the meeting update to the Persian guide for one-sided transcript time filters', () => {
  cy.viewport(390, 844);
  cy.visit('/updates');
  cy.contains('a', 'راهنمای پیدا کردن حرف‌های جلسه').click();
  cy.location('pathname').should('eq', '/use-cases/meeting-follow-up');
  cy.location('hash').should('eq', '#meeting-transcript-time');
  cy.get('[data-testid="hambaft-meeting-time-guide"]').within(() => {
    cy.contains('فقط «از زمان»').should('be.visible');
    cy.contains('فقط «تا زمان»').should('be.visible');
    cy.contains('p', 'آخرین بازهٔ اعمال‌شده باقی می‌ماند').should('contain.text', 'دوباره «اعمال فیلتر زمان» را بزنید');
    cy.contains('فیلتر مدل را دوباره اجرا نمی‌کند').should('be.visible');
  });
});

it('marks the active Persian top-level link on desktop and in the mobile menu', () => {
  cy.viewport(1280, 900);
  cy.visit('/plans');
  cy.get('nav[aria-label="منوی اصلی هم‌بافت"]').within(() => {
    cy.get('.navigation a[href="/plans"]').should('have.attr', 'aria-current', 'page');
    cy.get('a[aria-label="خانهٔ هم‌بافت"]')
      .should('have.attr', 'href', '/').and('not.have.attr', 'aria-current');
  });

  cy.viewport(390, 844);
  cy.get('button[aria-label="باز کردن منو"]').should('not.be.disabled').click();
  cy.get('#hambaft-mobile-menu').within(() => {
    cy.get('a.drawer-nav-row[href="/plans"]').should('have.attr', 'aria-current', 'page');
    cy.get('a[aria-label="خانهٔ هم‌بافت"]').should(($home) => {
      expect($home).to.have.attr('href', '/');
      expect($home).not.to.have.attr('aria-current');
    }).click();
  });
  cy.location('pathname').should('eq', '/');
  cy.get('#hambaft-mobile-menu').should('not.be.visible');
});

it('keeps invoice CSV downloads available while explaining the real-use limits in Persian', () => {
  cy.viewport(390, 844);
  cy.visit('/use-cases');
  cy.get('[data-testid="hambaft-use-cases"]').contains('a', 'نمونهٔ فاکتور فروش').click();
  cy.location('pathname').should('eq', '/use-cases/sales-invoice');
  cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
  cy.get('a.hambaft-skip-link').should('have.attr', 'href', '#hambaft-main-content');
  cy.get('#hambaft-main-content [data-testid="hambaft-sales-invoice-guide"]').should('have.attr', 'dir', 'rtl').within(() => {
    cy.contains('a', 'دریافت فایل فاکتورها').should('have.attr', 'download', 'hambaft-invoices.csv');
    cy.contains('a', 'دریافت فایل اقلام فاکتور').should('have.attr', 'download', 'hambaft-invoice-items.csv');
    cy.get('aside[aria-labelledby="sales-invoice-readiness"]').within(() => {
      cy.contains('h2', 'پیش از ثبت فاکتور واقعی').should('be.visible');
      cy.contains('p', 'برای هر فاکتور یک ردیف جدا').should('contain.text', 'همان کالای کاتالوگ');
      cy.contains('p', 'دو فاکتور آزمایشی').should('contain.text', 'بعد از بارگذاری دوباره');
      cy.contains('p', 'فرمول یا رول‌آپ').should('contain.text', 'جدا از جمع زیرجدول');
    });
  });
  cy.get('[data-testid="hambaft-sales-invoice-guide"] nav[aria-label="مسیر صفحه"]').within(() => {
    cy.get('[aria-current="page"]').should('have.text', 'فاکتور فروش');
    cy.contains('a', 'کاربردها').click();
  });
  cy.location('pathname').should('eq', '/use-cases');
  cy.get('[data-testid="hambaft-use-cases"]').contains('h1', 'کاربردهای هم‌بافت').should('be.visible');
});

it('finds the invoice-item sample from Persian help on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('اقلام فاکتور');
    cy.contains('a', 'نمونهٔ فاکتور فروش و اقلام').should('have.attr', 'href', '#invoice-sample').click();
  });
  cy.location('hash').should('eq', '#invoice-sample');
  cy.get('#invoice-sample').should('contain.text', 'نه فاکتور رسمی')
    .contains('a', 'دیدن فایل‌ها و راهنمای فاکتور').click();
  cy.location('pathname').should('eq', '/use-cases/sales-invoice');
  cy.get('section[aria-labelledby="sales-invoice-files"] a[download]').should('have.length', 2);
});

it('opens CSV import instructions from the invoice sample on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/use-cases/sales-invoice');
  cy.get('section[aria-labelledby="sales-invoice-files"]')
    .contains('a', 'راهنمای ورود فایل‌های نمونه')
    .click();
  cy.location('pathname').should('eq', '/starter-kits');
  cy.location('hash').should('eq', '#hambaft-starter-import');
  cy.get('#hambaft-starter-import').should('be.visible').and('contain.text', 'چطور فایل را وارد کنم؟');
  cy.get('section[aria-labelledby="hambaft-starter-import"]').should('contain.text', 'با دسترسی ویرایش');
});

it('finds meeting follow-up in Persian help and opens the checklist guide on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    const search = 'input[type="search"]';
    cy.get(search).type('چكليست جلسه');
    cy.contains('a', 'پیگیری جلسه').should('have.attr', 'href', '#meeting-follow-up');
    cy.get(search).clear().type('Markdown جلسه');
    cy.contains('a', 'پیگیری جلسه').should('have.attr', 'href', '#meeting-follow-up').click();
  });
  cy.location('hash').should('eq', '#meeting-follow-up');
  cy.get('#meeting-follow-up').within(() => {
    cy.contains('کپی چک‌لیست، تسک یا یادآوری ایجاد نمی‌کند').should('be.visible');
    cy.contains('a', 'پیدا کردن حرف‌های جلسه بر اساس زمان')
      .should('have.attr', 'href', '/use-cases/meeting-follow-up#meeting-transcript-time');
    cy.contains('a', 'کپی چک‌لیست اقدام‌های جلسه').click();
  });
  cy.location('pathname').should('eq', '/use-cases/meeting-follow-up');
  cy.location('hash').should('eq', '#meeting-action-checklist');
  cy.get('#meeting-action-checklist').contains('از پیش‌نمایش جلسه چک‌لیست بگیرید').should('be.visible');
  cy.get('#meeting-action-checklist').contains('p', 'تیک‌های دیگر عوض نمی‌شوند').should('be.visible');
});

it('finds the first meeting summary guide from Persian help search on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('اولین خلاصه');
    cy.contains('a', 'پیگیری جلسه').should('have.attr', 'href', '#meeting-follow-up').click();
  });
  cy.get('#meeting-follow-up').contains('a', 'پیش‌نمایش نخستین خلاصهٔ جلسه').click();
  cy.location('pathname').should('eq', '/use-cases/meeting-follow-up');
  cy.location('hash').should('eq', '#meeting-first-summary');
  cy.get('[data-testid="hambaft-meeting-first-summary-guide"]').should('be.visible');
});

it('finds the meeting action source guide without changing the app or the download', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('منبع اقدام');
    cy.contains('a', 'پیگیری جلسه').should('have.attr', 'href', '#meeting-follow-up');
    cy.get('input[type="search"]').clear().type('بازگشت اقدام');
    cy.contains('a', 'پیگیری جلسه').should('have.attr', 'href', '#meeting-follow-up').click();
  });
  cy.get('#meeting-follow-up').contains('a', 'باز کردن منبع اقدام جلسه').click();
  cy.location('pathname').should('eq', '/use-cases/meeting-follow-up');
  cy.location('hash').should('eq', '#meeting-action-source');
  cy.get('#meeting-action-source').within(() => {
    cy.contains('h2', 'منبع یک اقدام را پیش از ثبت بررسی کنید').should('be.visible');
    cy.contains('p', '«چند ارجاع»').should('contain.text', 'تب باز می‌شود بی‌آنکه به یک بند خاص بپرد');
    cy.contains('p', 'بازگشت به اقدام‌های جلسه').should('contain.text', 'تیک‌های قبلی سر جایشان می‌مانند');
    cy.contains('p', 'خلاصهٔ تازه را دوباره بررسی کنید').should('be.visible');
    cy.contains('p', 'چیزی در جدول تسک ثبت نمی‌کند').should('exist');
  });
  cy.get('[data-testid="hambaft-meeting-follow-up-csv"]').should('have.attr', 'download', 'hambaft-meeting-follow-up.csv');
});

it('jumps to the selected project topic from the mobile guide navigation', () => {
  cy.viewport(390, 844);
  cy.visit('/use-cases/project-management');
  cy.get('[data-testid="hambaft-project-guide-nav"]').within(() => {
    cy.get('a').should(($links) => {
      expect($links.toArray().map((link) => link.getAttribute('href'))).to.deep.equal([
        '#project-list-subtasks',
        '#project-board-subgroups',
        '#project-dependencies',
        '#project-sprint-planning',
        '#project-subtables',
      ]);
    });
    cy.contains('a', 'هزینه‌های پروژه').should('have.attr', 'href', '#project-subtables').click();
  });
  cy.location('hash').should('eq', '#project-subtables');
  cy.get('#project-subtables').contains('h2', 'هزینه‌های هر پروژه را همان‌جا ببینید').should('be.visible');
  cy.get('[data-testid="hambaft-project-guide-nav"]').contains('a', 'مرور اسپرینت').click();
  cy.location('hash').should('eq', '#project-sprint-planning');
  cy.get('#project-sprint-planning').contains('h2', 'کارهای دورهٔ بعد را کنار بک‌لاگ بررسی کنید').should('be.visible');
  cy.get('[data-testid="hambaft-project-guide-nav"]').contains('a', 'شمار کارت‌های برد').click();
  cy.location('hash').should('eq', '#project-board-subgroups');
  cy.get('#project-board-subgroups').contains('h2', 'شمار کارت‌های نمایان را با تعداد کارهای یکتا اشتباه نگیرید').should('be.visible');
});

it('finds the sprint review reset guide without implying changes to tasks', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('بازنشانی اسپرینت');
    cy.contains('a', 'اولین پروژه').should('have.attr', 'href', '#first-project').click();
  });
  cy.get('#first-project').contains('a', 'بازنشانی مرور تسک‌های اسپرینت').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-sprint-review-reset');
  cy.get('#project-sprint-review-reset').within(() => {
    cy.contains('p', 'فیلتر وضعیت سر جایش می‌ماند').should('be.visible');
    cy.contains('p', 'وضعیت هیچ تسکی تغییر نمی‌کند').should('be.visible');
  });
});

it('finds the sprint-name guide and explains counts within the current view', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('نام اسپرینت');
    cy.contains('a', 'اولین پروژه').should('have.attr', 'href', '#first-project').click();
  });
  cy.get('#first-project').contains('a', 'جست‌وجو و شمارش اسپرینت‌ها').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-sprint-name-search');
  cy.get('#project-sprint-name-search').within(() => {
    cy.contains('p', 'بک‌لاگ در شمارش جست‌وجو نیست').should('be.visible');
    cy.contains('p', 'فیلترهای جدول به‌هم نمی‌خورند').should('be.visible');
  });
});

it('finds the mobile project guide that explains visible and unique board counts', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('کارت زیرگروه');
    cy.contains('a', 'اولین پروژه').should('have.attr', 'href', '#first-project').click();
  });
  cy.get('#first-project').contains('a', 'خواندن شمار کارت‌های برد').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-board-subgroups');
  cy.get('#project-board-subgroups').within(() => {
    cy.contains('p', 'زیرگروه‌های بسته در این شمارش نیستند').should('be.visible');
    cy.contains('p', 'کارهای یکتای همان ستون را می‌شمارد').should('be.visible');
    cy.contains('p', 'آن عدد تعداد کارهای یکتای همان زیرگروه است، حتی اگر بسته باشد').should('be.visible');
    cy.contains('p', 'در عدد کنار نام گروه فقط یک بار شمرده می‌شود').should('be.visible');
    cy.contains('p', 'اگر گروه بسته است، بسته می‌ماند').should('be.visible');
    cy.contains('p', '«بازکردن ردیف» را انتخاب کنید').should('be.visible');
    cy.contains('p', 'دکمهٔ چشم فقط برای تغییر نمایش گروه است').should('be.visible');
    cy.contains('p', 'برگشت به کارت‌های صفحهٔ اول').should('be.visible');
  });
});

it('finds the guide for copying decisions rather than action checklists', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('بازگشت تصمیم');
    cy.contains('a', 'پیگیری جلسه').should('have.attr', 'href', '#meeting-follow-up').click();
  });
  cy.get('#meeting-follow-up').contains('a', 'کپی فهرست تصمیم‌های جلسه').click();
  cy.location('pathname').should('eq', '/use-cases/meeting-follow-up');
  cy.location('hash').should('eq', '#meeting-decision-markdown');
  cy.get('#meeting-decision-markdown').within(() => {
    cy.contains('p', 'نه چک‌لیست اقدام').should('be.visible');
    cy.contains('p', 'متن جلسه و ارجاع‌ها کپی نمی‌شوند').should('be.visible');
    cy.contains('p', 'بدون ارجاع معتبر به همین جلسه').should('be.visible');
    cy.contains('p', 'اگر «چند ارجاع» می‌بینید').should('be.visible');
    cy.contains('p', 'بازگشت به تصمیم جلسه').should('be.visible');
    cy.contains('p', 'خلاصهٔ تازه را دوباره بررسی کنید').should('be.visible');
    cy.contains('p', 'فقط متن همان تصمیم کپی شود').should('be.visible');
  });
  cy.get('[data-testid="hambaft-meeting-follow-up-csv"]').should('have.attr', 'download', 'hambaft-meeting-follow-up.csv');
});

it('checks marketing guide redirects without visiting an external host', () => {
  for (const [url, destination] of [
    ['/guide', 'https://docs.hambaft.ir/'],
    ['/guide/getting-started-with-appflowy?from=marketing', 'https://docs.hambaft.ir/getting-started-with-appflowy?from=marketing'],
  ]) {
    for (const host of ['hambaft.ir', 'www.hambaft.ir']) {
      cy.request({ url, headers: { Host: host }, followRedirect: false }).then((response) => {
        expect(response.status).to.equal(308);
        expect(response.headers.location).to.equal(destination);
      });
    }
  }
  cy.request({ url: '/guide', followRedirect: false }).then((response) => {
    expect(response.status).to.equal(200);
    expect(response.body).to.contain('data-testid="hambaft-guide-index"');
  });
});

it('keeps one main landmark and skip target in both Persian guide templates', () => {
  cy.viewport(390, 844);
  for (const [view, marker, heading] of [
    ['index', 'hambaft-guide-index', 'hambaft-guide-index-title'],
    ['article', 'hambaft-guide-article', 'hambaft-guide-article-title'],
  ]) {
    cy.visit(`/hambaft-ci-chunk-recovery?guide=${view}`);
    cy.get(`[data-testid="${marker}"]`).should('be.visible')
      .and('have.attr', 'aria-labelledby', heading);
    cy.get(`section[aria-labelledby="${heading}"]`)
      .should('have.attr', 'dir', 'rtl').and('have.attr', 'lang', 'fa');
    cy.get(`h1#${heading}`).should('be.visible');
    cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
    cy.get('.hambaft-skip-link').focus().click();
    cy.focused().should('have.attr', 'id', 'hambaft-main-content');
  }
});

it('finds Persian guide phrases typed with Arabic letters and clears search without losing focus', () => {
  cy.viewport(390, 844);
  cy.visit('/hambaft-ci-chunk-recovery?guide=index');
  cy.get('[data-testid="hambaft-guide-index"]').within(() => {
    const input = () => cy.get('#guide-search');

    input().type('پيمايش با نوار كناری');
    cy.contains('a', 'پیمایش با نوار کناری').should('be.visible');
    cy.contains('a', 'ساخت اولین صفحه').should('not.exist');
    input().type('{esc}').should('have.value', '');
    cy.focused().should('have.attr', 'id', 'guide-search');
    cy.contains('a', 'ساخت اولین صفحه').should('be.visible');
    input().type('عبارت بی‌نتیجه');
    cy.contains('[role="status"]', 'مقاله‌ای با این عبارت پیدا نشد.').should('be.visible');
    cy.contains('button', 'پاک‌کردن').click();
    cy.focused().should('have.attr', 'id', 'guide-search');
    input().should('have.value', '');
  });
});

it('jumps to real sections in a Persian guide article without adding a menu to a single-section guide', () => {
  cy.viewport(390, 844);
  cy.visit('/hambaft-ci-chunk-recovery?guide=article');
  cy.get('[data-testid="hambaft-guide-article"]').contains('h1', 'شروع کار با هم‌بافت').should('be.visible');
  cy.get('nav[aria-labelledby="hambaft-guide-toc"]').should('not.exist');
  cy.visit('/hambaft-ci-chunk-recovery?guide=sections');
  cy.get('nav[aria-labelledby="hambaft-guide-toc"]').within(() => {
    cy.get('a').should('have.length', 3);
    cy.contains('a', 'محتوا را اضافه کنید').should('have.attr', 'href', '#section-2').focus().click();
  });
  cy.location('hash').should('eq', '#section-2');
  cy.focused().should('have.attr', 'id', 'section-2');
  cy.get('#section-2').should('have.attr', 'aria-labelledby', 'section-heading-2')
    .contains('h2', 'محتوا را اضافه کنید').should('be.visible');
});

it('finds the target language guide and distinguishes review from direct translation', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('زبان مقصد ترجمه');
    cy.contains('a', 'خلاصه و ترجمهٔ ردیف').should('have.attr', 'href', '#ai-row-review').click();
  });
  cy.location('hash').should('eq', '#ai-row-review');
  cy.get('[data-testid="hambaft-ai-row-guide"]').within(() => {
    cy.contains('p', 'قبل از ساخت پیش‌نمایش آن را چک کنید').should('be.visible');
    cy.contains('p', 'بازبینیِ قبلی با زبان تازه چیزی نمی‌فرستد').should('be.visible');
    cy.contains('p', 'دکمهٔ اجرای مستقیم، مرحلهٔ بازبینی و تأیید این مسیر را ندارد').should('be.visible');
  });
});


it('takes desktop and mobile visitors from the main menu to the Hambaft version guide', () => {
  const label = 'راهنمای انتخاب نسخهٔ هم‌بافت';
  cy.viewport(1280, 900);
  cy.visit('/');
  cy.get('nav[aria-label="منوی اصلی هم‌بافت"]').contains('a', label)
    .should('have.attr', 'href', '/download#which-version').click();
  cy.location('hash').should('eq', '#which-version');
  cy.get('[data-testid="hambaft-download-version-guide"]').should('be.visible');

  cy.viewport(390, 844);
  cy.visit('/');
  cy.get('button[aria-label="باز کردن منو"]').should('not.be.disabled').click();
  cy.get('#hambaft-mobile-menu').contains('a', label).scrollIntoView()
    .should('have.attr', 'href', '/download#which-version').click();
  cy.location('pathname').should('eq', '/download');
  cy.location('hash').should('eq', '#which-version');
  cy.get('[data-testid="hambaft-download-version-guide"]').should('be.visible');
});

it('takes guide visitors to the actual Persian getting-started article', () => {
  cy.viewport(390, 844);
  cy.visit('/guide');
  cy.get('[data-testid="hambaft-guide-index"]').contains('a', 'رفتن به راهنمای شروع')
    .should('have.attr', 'href', '/guide/getting-started-hambaft').click();
  cy.location('pathname').should('eq', '/guide/getting-started-hambaft');
  cy.get('[data-testid="hambaft-guide-article"]').contains('h1', 'شروع کار با هم‌بافت')
    .should('be.visible');
});

it('opens a Persian search result on the guide preview host', () => {
  cy.viewport(390, 844);
  cy.visit('/guide');
  cy.get('[data-testid="hambaft-guide-index"]').within(() => {
    cy.get('input[type="search"]').type('ساخت اولین صفحه');
    cy.contains('a', 'ساخت اولین صفحه')
      .should('have.attr', 'href', '/guide/create-your-first-page').click();
  });
  cy.location('pathname').should('eq', '/guide/create-your-first-page');
  cy.get('[data-testid="hambaft-guide-article"]').contains('h1', 'ساخت اولین صفحه').should('be.visible');
});

it('keeps Persian article navigation inside the guide on preview and canonical paths', () => {
  cy.viewport(390, 844);
  cy.visit('/guide/create-your-first-page');
  cy.get('nav[aria-label="پیمایش مقاله‌ها"]').contains('a', 'ساخت زیرصفحه')
    .should(($next) => {
      const href = $next.attr('href');

      expect(href).to.eq('./create-a-subpage');
      expect(new URL(href ?? '', 'https://docs.hambaft.ir/create-your-first-page').pathname)
        .to.eq('/create-a-subpage');
    }).scrollIntoView().click();
  cy.location('pathname').should('eq', '/guide/create-a-subpage');
  cy.get('nav[aria-label="پیمایش مقاله‌ها"]').contains('a', 'ساخت اولین صفحه').scrollIntoView().click();
  cy.location('pathname').should('eq', '/guide/create-your-first-page');
  cy.get('aside[aria-label="فهرست راهنما"]').contains('a', 'ساخت زیرصفحه').scrollIntoView().click();
  cy.location('pathname').should('eq', '/guide/create-a-subpage');
  cy.get('[data-testid="hambaft-guide-article"]').contains('h1', 'ساخت زیرصفحه').should('be.visible');
});

it('takes the guide breadcrumb back to the Persian guide rather than the sales homepage', () => {
  cy.viewport(390, 844);
  cy.visit('/guide/create-your-first-page');
  cy.get('[data-testid="hambaft-guide-article"]').find('nav[aria-label="مسیر صفحه"]').within(() => {
    cy.contains('a', /^خانه$/).should('have.attr', 'href', '/');
    cy.contains('a', /^راهنما$/).should('have.attr', 'href', '/guide').click();
  });
  cy.location('pathname').should('eq', '/guide');
  cy.get('[data-testid="hambaft-guide-index"]').contains('h1', 'راهنمای شروع کار با هم‌بافت').should('be.visible');
});

it('takes the Persian homepage release link to Hambaft updates, not the upstream archive', () => {
  cy.viewport(390, 844);
  cy.visit('/');
  cy.get('[data-testid="hambaft-home-intro"]').contains('a', 'تازه‌های نسخه')
    .should('have.attr', 'href', '/updates').scrollIntoView().click();
  cy.location('pathname').should('eq', '/updates');
  cy.get('[data-testid="hambaft-updates"]').contains('h1', 'تازه‌های هم‌بافت').should('be.visible');
});

it('finds the Persian gallery sprint guide and explains the card count on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('اسپرینت گالری');
    cy.contains('a', 'اولین پروژه').should('have.attr', 'href', '#first-project').click();
  });
  cy.get('#first-project').contains('a', 'مرور اسپرینت در گالری').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-sprint-gallery');
  cy.get('#project-sprint-gallery').within(() => {
    cy.contains('p', 'فقط کارت‌های روی صفحه').should('be.visible');
    cy.contains('p', 'فقط کارت‌های زیرگروه‌های باز شمرده می‌شوند').should('be.visible');
    cy.contains('p', 'فقط یک بار شمرده می‌شود').should('be.visible');
  });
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


it('takes readers from the undated calendar update to its matching Help topic on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/updates');
  cy.contains('button', 'برنامهٔ وب').should('be.enabled').click();
  cy.get('[data-testid="hambaft-updates"] input[type="search"]').type('ركورد بدون تاريخ');
  cy.get('[data-testid="hambaft-update-list"] li').should('have.length', 1).within(() => {
    cy.contains('فعال‌بودن آن در نسخهٔ آنلاین تأیید نشده است.').should('be.visible');
    cy.contains('a', 'راهنمای رکورد بدون تاریخ')
      .should('have.attr', 'href', '/help#calendar-no-date').click();
  });
  cy.location('pathname').should('eq', '/help');
  cy.location('hash').should('eq', '#calendar-no-date');
  cy.get('#calendar-no-date').contains('باز کردن رکورد، هیچ تاریخی به آن اضافه نمی‌کند.').should('be.visible');
});

it('shows the dated feature audit and links its exact source revision on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/product/all-features');
  cy.get('[data-testid="hambaft-feature-audit-source"]').within(() => {
    cy.get('time').should('have.attr', 'datetime', '2026-12-08').and('be.visible');
    cy.contains('a', 'دیدن منبع همین ممیزی در گیت‌هاب')
      .should('have.attr', 'href', 'https://github.com/sepehrsariaslani/AppFlowy/blob/ecf4c97c694ee56fe3535ad3c22125dda1e5cb80/doc/notion-feature-inventory-326.fa.csv');
  });
  cy.contains('فعال‌بودن در نسخهٔ زنده').should('be.visible');
});

it('takes readers from the feature audit to the practical project example on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/product/all-features');
  cy.get('nav[aria-label="نمونه‌های عملی هم‌بافت"]').within(() => {
    cy.contains('a', 'دیدن قالب‌ها و فایل‌های نمونه').should('have.attr', 'href', '/starter-kits');
    cy.contains('a', 'دیدن نمونه‌های کاربردی').should('have.attr', 'href', '/use-cases').click();
  });
  cy.location('pathname').should('eq', '/use-cases');
  cy.contains('a', 'نمونهٔ مدیریت پروژه').click();
  cy.location('pathname').should('eq', '/use-cases/project-management');
});

it('links the project delivery step to the client approval sample on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/use-cases/project-management');
  cy.get('[data-testid="project-step-deliver"]').contains('a', 'دیدن نمونهٔ پیگیری تأیید مشتری')
    .should('have.attr', 'href', '/use-cases/client-approval').click();
  cy.location('pathname').should('eq', '/use-cases/client-approval');
  cy.get('[data-testid="hambaft-client-approval"]').within(() => {
    cy.get('h1').should('contain.text', 'پیگیری تأیید تحویل مشتری');
    cy.get('a[download]').should('have.attr', 'href', '/starter-files/hambaft-client-approval.csv');
    cy.contains('a', 'بازگشت به مرحلهٔ تحویل پروژه')
      .should('have.attr', 'href', '/use-cases/project-management#project-step-deliver').click();
  });
  cy.location('pathname').should('eq', '/use-cases/project-management');
  cy.location('hash').should('eq', '#project-step-deliver');
  cy.get('#project-step-deliver').should('be.visible').contains('a', 'دیدن نمونهٔ پیگیری تأیید مشتری');
});


it('finds Persian relation-title help and opens databases on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('جست‌وجوی ارتباط');
    cy.contains('a', 'جست‌وجوی عنوان در انتخاب‌گر ارتباط')
      .should('have.attr', 'href', '#relation-title-search').click();
  });
  cy.location('hash').should('eq', '#relation-title-search');
  cy.get('#relation-title-search').within(() => {
    cy.contains('p', 'پیگیری کار 12').should('be.visible');
    cy.contains('p', 'عنوان ردیف یا ارتباط آن را تغییر نمی‌دهد').should('be.visible');
    cy.contains('a', 'آشنایی با دیتابیس‌ها').should('have.attr', 'href', '/product/databases').click();
  });
  cy.location('pathname').should('eq', '/product/databases');
  cy.get('[data-testid="hambaft-product-detail-databases"]').should('be.visible');
});

it('finds the Persian test-answer help and opens the forms product page on mobile', () => {
  cy.viewport(390, 844);
  cy.visit('/help');
  cy.get('[data-testid="hambaft-help-search"]').within(() => {
    cy.get('input[type="search"]').should('be.enabled').type('پاسخ آزمایشی');
    cy.contains('a', 'آزمایش فرم بدون ثبت پاسخ').should('have.attr', 'href', '#form-test-answers').click();
  });
  cy.location('hash').should('eq', '#form-test-answers');
  cy.get('#form-test-answers').within(() => {
    cy.contains('p', 'در دیتابیس ثبت نمی‌شود').should('be.visible');
    cy.contains('p', 'بدون اینکه پیش‌نمایش بسته شود').should('be.visible');
    cy.contains('a', 'آشنایی با فرم‌های دیتابیس').should('have.attr', 'href', '/product/forms').click();
  });
  cy.location('pathname').should('eq', '/product/forms');
  cy.get('[data-testid="hambaft-product-detail-forms"]').should('be.visible');
});

it('explains that Web form preview does not save test responses', () => {
  cy.viewport(390, 844);
  cy.visit('/product/forms');
  cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
  cy.get('a.hambaft-skip-link').should('have.attr', 'href', '#hambaft-main-content');
  cy.get('#hambaft-main-content [data-testid="hambaft-product-detail-forms"]').within(() => {
    cy.contains('پاسخ آزمایشی فقط اعتبارسنجی می‌شود و در دیتابیس ثبت نمی‌شود.').should('be.visible');
    cy.contains('فرم عمومی مستقل روی سایت').should('be.visible');
  });
});
