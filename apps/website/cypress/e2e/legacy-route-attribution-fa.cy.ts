describe('Persian legacy route attribution', () => {
  const routes = [
    ['/appflowy-blocks', 'data-testid="appflowy-legacy-blocks"'],
    ['/contributors', 'data-testid="appflowy-legacy-contributors"'],
    ['/join', 'data-testid="appflowy-legacy-careers"'],
    ['/subscribe-newsletter', 'data-testid="hambaft-legacy-newsletter"'],
    ['/blog', 'data-testid="appflowy-blog-index"'],
    ['/compare/notion-vs-appflowy', 'data-testid="upstream-comparison-notice"'],
    ['/guide', 'data-testid="hambaft-guide-index"'],
    ['/guide/getting-started-hambaft', 'data-testid="hambaft-guide-article"'],
    ['/downloaded', 'data-testid="hambaft-legacy-download-notice"'],
  ] as const;

  it('keeps the existing Persian and attributed pages at their original paths', () => {
    for (const [path, marker] of routes) {
      cy.request({ url: path, followRedirect: false }).then(({ status, body }) => {
        expect(status, `${path} status`).to.equal(200);
        expect(body, `${path} content`).to.contain(marker);
      });
    }
  });

  it('uses the single site main landmark for the attributed careers page', () => {
    cy.viewport(390, 844);
    cy.visit('/join');
    cy.get('main').should('have.length', 1).and('have.attr', 'id', 'hambaft-main-content');
    cy.get('#hambaft-main-content [data-testid="appflowy-legacy-careers"]')
      .should('have.attr', 'dir', 'rtl');
    cy.get('a.hambaft-skip-link').should('have.attr', 'href', '#hambaft-main-content');
    cy.get('[data-testid="appflowy-legacy-careers"] a[href="https://appflowy.com/join"]')
      .should('be.visible');
  });

  it('keeps AppFlowy download and Hambaft availability clearly separate', () => {
    cy.request('/download').then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.contain('data-testid="hambaft-download-upstream"');
      expect(body).to.contain('https://appflowy.com/download');
      expect(body).not.to.contain('href="https://github.com/AppFlowy-IO/AppFlowy/releases');
      for (const platform of ['macOS', 'Windows', 'Linux', 'ios', 'android']) {
        expect(body).to.contain(`id="${platform}"`);
      }
    });
  });

  it('keeps expired invitation details untrusted and provides official help links', () => {
    cy.visit(
      '/invitation/expired?user_name=unverified-user&workspace_name=unverified-workspace&user_icon=https%3A%2F%2Finvite-img.example.invalid%2Fuser.png'
    );

    cy.get('meta[name="referrer"]').should('have.attr', 'content', 'no-referrer');
    cy.get('[data-testid="hambaft-expired-invitation"]')
      .should('be.visible')
      .within(() => {
        cy.contains('h1', 'پیوند دعوت منقضی شده است').should('be.visible');
        cy.root().should(($panel) => {
          expect($panel.text()).not.to.contain('unverified-user');
          expect($panel.text()).not.to.contain('unverified-workspace');
        });
        cy.contains('a', 'دانلود رسمی AppFlowy').should('have.attr', 'href', 'https://appflowy.com/download');
        cy.contains('a', 'دیسکورد AppFlowy').should('have.attr', 'href', 'https://discord.gg/9Q2xaN37tV');
      });

    cy.get('img').should('not.exist');
    cy.get('form').should('not.exist');
    cy.document().then((document) => {
      expect(document.body.innerText).not.to.contain('invite-img.example.invalid');
      expect(
        document.querySelector('[src*="invite-img.example.invalid"], [srcset*="invite-img.example.invalid"]')
      ).to.equal(null);
    });
  });
});
