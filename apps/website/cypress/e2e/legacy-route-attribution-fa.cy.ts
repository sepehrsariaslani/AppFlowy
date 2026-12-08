describe('Persian legacy route attribution', () => {
  const routes = [
    ['/appflowy-blocks', '[data-testid="appflowy-legacy-blocks"]'],
    ['/contributors', '[data-testid="appflowy-legacy-contributors"]'],
    ['/join', '[data-testid="appflowy-legacy-careers"]'],
    ['/subscribe-newsletter', '[data-testid="hambaft-legacy-newsletter"]'],
    ['/blog', '[data-testid="appflowy-blog-index"]'],
    ['/compare/notion-vs-appflowy', '[data-testid="upstream-comparison-notice"]'],
    ['/guide', '[data-testid="hambaft-guide-index"]'],
    ['/guide/getting-started-hambaft', '[data-testid="hambaft-guide-article"]'],
    ['/downloaded', '[data-testid="hambaft-legacy-download-notice"]'],
  ] as const;

  it('keeps the existing Persian and attributed pages at their original paths', () => {
    for (const [path, marker] of routes) {
      cy.request({ url: path, followRedirect: false }).then(({ status, body }) => {
        expect(status, `${path} status`).to.equal(200);
        expect(body, `${path} content`).to.contain(marker);
      });
    }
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
    cy.request(
      '/invitation/expired?user_name=unverified-user&workspace_name=unverified-workspace&user_icon=https%3A%2F%2Finvite-img.example.invalid%2Fuser.png'
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body).to.contain('name="referrer" content="no-referrer"');
      expect(body).to.contain('data-testid="hambaft-expired-invitation"');
      expect(body).not.to.contain('unverified-user');
      expect(body).not.to.contain('unverified-workspace');
      expect(body).not.to.contain('invite-img.example.invalid');
      expect(body).to.contain('https://appflowy.com/download');
      expect(body).to.contain('https://discord.gg/9Q2xaN37tV');
      expect(body).not.to.match(/<form\b|<img\b/i);
    });
  });
});
