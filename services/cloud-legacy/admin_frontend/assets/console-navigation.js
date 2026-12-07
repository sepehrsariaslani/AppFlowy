(() => {
  const panel = document.getElementById('sidebar-content');
  const buttons = document.querySelectorAll('#sidebar [data-console-nav], #top-menu-bar [data-console-nav]');
  const status = document.getElementById('admin-navigation-status');
  const menuButtons = new Set(buttons);
  let currentRequest;
  let focusCandidate;
  if (!panel || buttons.length === 0) return;

  function renderedSection() {
    return panel.querySelector(':scope > [data-console-section]')?.getAttribute('data-console-section');
  }

  function syncCurrentSection() {
    // Read the fragment that actually arrived, not the last button pressed.
    const section = renderedSection();
    for (const button of buttons) {
      if (section && button.getAttribute('data-console-nav') === section) {
        button.setAttribute('aria-current', 'true');
      } else {
        button.removeAttribute('aria-current');
      }
    }
  }

  if (status) {
    document.body.addEventListener('htmx:beforeSend', ({ detail }) => {
      if (detail?.target !== panel || !detail.xhr) return;
      const button = detail.elt;
      if (!(button instanceof HTMLButtonElement)) return;
      const isMenu = menuButtons.has(button);
      const returning = !isMenu && panel.contains(button) ? button.dataset.consoleReturn : undefined;
      const section = isMenu ? button.dataset.consoleNav : returning;
      if (!section) return;
      currentRequest = detail.xhr;
      focusCandidate = { xhr: detail.xhr, button, section,
        recoverDetachedFocus: Boolean(returning) && document.activeElement === button };
      panel.setAttribute('aria-busy', 'true');
      status.textContent = status.dataset.loading ?? '';
    });

    document.body.addEventListener('htmx:afterRequest', ({ detail }) => {
      if (!currentRequest || detail?.xhr !== currentRequest) return;
      currentRequest = undefined;
      if (detail.failed && focusCandidate?.xhr === detail.xhr) focusCandidate = undefined;
      panel.removeAttribute('aria-busy');
      status.textContent = detail.failed ? status.dataset.failed ?? '' : '';
    });
  }

  panel.addEventListener('htmx:afterSettle', ({ detail }) => {
    syncCurrentSection();
    if (!focusCandidate || detail?.target !== panel || detail.xhr !== focusCandidate.xhr) return;
    const { button, section, recoverDetachedFocus } = focusCandidate;
    focusCandidate = undefined;
    const mayFocus = document.activeElement === button ||
      (recoverDetachedFocus && !button.isConnected && document.activeElement === document.body);
    if (renderedSection() === section && mayFocus) panel.focus();
  });
  syncCurrentSection();
})();
