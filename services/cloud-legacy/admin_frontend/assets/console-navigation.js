(() => {
  const panel = document.getElementById('sidebar-content');
  const buttons = document.querySelectorAll('#sidebar [data-console-nav]');
  const status = document.getElementById('admin-navigation-status');
  const menuButtons = new Set(buttons);
  let currentRequest;
  if (!panel || buttons.length === 0) return;

  function syncCurrentSection() {
    // Read the fragment that actually arrived, not the last button pressed.
    const section = panel.querySelector(':scope > [data-console-section]')?.getAttribute('data-console-section');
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
      if (detail?.target !== panel || !menuButtons.has(detail.elt) || !detail.xhr) return;
      currentRequest = detail.xhr;
      panel.setAttribute('aria-busy', 'true');
      status.textContent = status.dataset.loading ?? '';
    });

    document.body.addEventListener('htmx:afterRequest', ({ detail }) => {
      if (!currentRequest || detail?.xhr !== currentRequest) return;
      currentRequest = undefined;
      panel.removeAttribute('aria-busy');
      status.textContent = detail.failed ? status.dataset.failed ?? '' : '';
    });
  }

  panel.addEventListener('htmx:afterSettle', syncCurrentSection);
  syncCurrentSection();
})();
