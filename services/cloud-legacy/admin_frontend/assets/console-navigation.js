(() => {
  const panel = document.getElementById('sidebar-content');
  const buttons = document.querySelectorAll('#sidebar [data-console-nav], #top-menu-bar [data-console-nav]');
  const status = document.getElementById('admin-navigation-status');
  const menuButtons = new Set(buttons);
  const focusedAtStart = new WeakMap();
  let currentRequest;
  let focusCandidate;
  let memberActionFocusId;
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
    // Capture focus before the base template disables a pressed button.
    document.body.addEventListener('htmx:beforeRequest', ({ detail }) => {
      if (detail?.elt instanceof HTMLButtonElement && detail.elt.dataset.consoleMemberAction) {
        memberActionFocusId = detail.elt.dataset.consoleMemberAction;
      }
      if (detail?.xhr && detail.elt instanceof HTMLButtonElement && document.activeElement === detail.elt) {
        focusedAtStart.set(detail.xhr, detail.elt);
      }
    }, true);

    document.body.addEventListener('htmx:beforeSend', ({ detail }) => {
      if (!detail?.xhr) return;
      const { elt: button, target } = detail;
      if (!(button instanceof HTMLButtonElement)) return;
      const isMenu = target === panel && menuButtons.has(button);
      const inPanel = panel.contains(button);
      const returning = target === panel && inPanel ? button.dataset.consoleReturn : undefined;
      const opening = target !== panel && inPanel && target === button.parentElement?.closest('#admin-users, #sso-list')
        ? button.dataset.consoleOpen : undefined;
      const section = isMenu ? button.dataset.consoleNav : returning || opening;
      if (!section) return;
      currentRequest = detail.xhr;
      const hadFocus = focusedAtStart.get(detail.xhr) === button || document.activeElement === button;
      focusedAtStart.delete(detail.xhr);
      focusCandidate = { xhr: detail.xhr, button, section, target, opening, hadFocus };
      panel.setAttribute('aria-busy', 'true');
      status.textContent = status.dataset.loading ?? '';
    });

    document.body.addEventListener('htmx:afterRequest', ({ detail }) => {
      if (!currentRequest || detail?.xhr !== currentRequest) return;
      currentRequest = undefined;
      if (detail.failed && focusCandidate?.xhr === detail.xhr) {
        const { button, hadFocus } = focusCandidate;
        focusCandidate = undefined;
        if (hadFocus && button.isConnected && !button.disabled && document.activeElement === document.body) button.focus();
      }
      panel.removeAttribute('aria-busy');
      status.textContent = detail.failed ? status.dataset.failed ?? '' : '';
    });
  }

  panel.addEventListener('htmx:afterSettle', ({ detail }) => {
    syncCurrentSection();
    if (memberActionFocusId && detail?.elt instanceof HTMLElement
      && detail.elt.matches('[data-console-section="workspace-members"]')) {
      const members = panel.querySelector(':scope > [data-console-section="workspace-members"]');
      if (members) {
        const action = [...members.querySelectorAll('[data-console-member-action]')]
          .find((button) => button.dataset.consoleMemberAction === memberActionFocusId);
        (action || members).focus();
        memberActionFocusId = undefined;
      }
    }
    if (!focusCandidate || detail?.target !== focusCandidate.target || detail.xhr !== focusCandidate.xhr) return;
    const { button, section, target, opening, hadFocus } = focusCandidate;
    focusCandidate = undefined;
    const mayFocus = document.activeElement === button || (hadFocus && document.activeElement === document.body);
    if (!mayFocus || renderedSection() !== section) return;
    if (opening) {
      const fragment = target.querySelector(':scope > [data-console-section]');
      if (fragment?.getAttribute('data-console-section') === section) {
        fragment.querySelector('[data-console-detail-heading]')?.focus();
      }
    } else {
      panel.focus();
    }
  });
  syncCurrentSection();
})();
