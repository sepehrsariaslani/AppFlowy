(() => {
  const focusedAtStart = new WeakMap();
  let currentRequest;
  let focusCandidate;
  let memberActionFocusId;

  function getPanel() {
    return document.getElementById('sidebar-content');
  }

  function renderedSection() {
    return getPanel()?.querySelector(':scope > [data-console-section]')?.getAttribute('data-console-section');
  }

  function syncCurrentSection() {
    const section = renderedSection();
    document.querySelectorAll('#console-legacy-nav [data-console-nav], #console-legacy-profile[data-console-nav], #top-menu-bar [data-console-nav]').forEach((button) => {
      if (section && button.getAttribute('data-console-nav') === section) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-console-nav-control]').forEach((control) => {
      if (section && control.getAttribute('data-console-nav-control') === section) control.setAttribute('aria-current', 'page');
      else control.removeAttribute('aria-current');
    });
  }

  function setStatus(message) {
    const status = document.getElementById('admin-navigation-status');
    if (status) status.textContent = message;
  }

  document.body.addEventListener('htmx:beforeRequest', ({ detail }) => {
    if (detail?.elt instanceof HTMLButtonElement && detail.elt.dataset.consoleMemberAction) {
      memberActionFocusId = detail.elt.dataset.consoleMemberAction;
    }
    if (detail?.xhr && document.activeElement instanceof HTMLElement) {
      focusedAtStart.set(detail.xhr, document.activeElement);
    }
  }, true);

  document.body.addEventListener('htmx:beforeSend', ({ detail }) => {
    if (!detail?.xhr || !(detail.elt instanceof HTMLButtonElement)) return;
    const panel = getPanel();
    if (!panel) return;
    const { elt: button, target } = detail;
    const isMenu = target === panel && Boolean(button.dataset.consoleNav);
    const inPanel = panel.contains(button);
    const returning = target === panel && inPanel ? button.dataset.consoleReturn : undefined;
    const opening = target !== panel && inPanel && target === button.parentElement?.closest('#admin-users, #sso-list')
      ? button.dataset.consoleOpen : undefined;
    const section = isMenu ? button.dataset.consoleNav : returning || opening;
    if (!section) return;

    currentRequest = detail.xhr;
    const focused = focusedAtStart.get(detail.xhr);
    const hadFocus = focused instanceof HTMLElement && focused !== document.body && focused.isConnected;
    const visibleControl = document.querySelector(`[data-console-nav-control="${CSS.escape(section)}"]`);
    const focusTarget = hadFocus && focused instanceof HTMLElement
      ? focused
      : visibleControl?.querySelector('button, a, [tabindex]') ?? button;
    focusedAtStart.delete(detail.xhr);
    focusCandidate = { xhr: detail.xhr, button: focusTarget, section, target, opening, hadFocus };
    panel.setAttribute('aria-busy', 'true');
    const status = document.getElementById('admin-navigation-status');
    setStatus(status?.dataset.loading ?? '');
  });

  document.body.addEventListener('htmx:afterRequest', ({ detail }) => {
    if (!currentRequest || detail?.xhr !== currentRequest) return;
    currentRequest = undefined;
    if (detail.failed && focusCandidate?.xhr === detail.xhr) {
      const { button, hadFocus } = focusCandidate;
      focusCandidate = undefined;
      if (hadFocus && button.isConnected && !button.hasAttribute('disabled') && document.activeElement === document.body) button.focus();
    }
    getPanel()?.removeAttribute('aria-busy');
    const status = document.getElementById('admin-navigation-status');
    setStatus(detail.failed ? status?.dataset.failed ?? '' : '');
  });

  document.body.addEventListener('htmx:afterSettle', ({ detail }) => {
    const panel = getPanel();
    if (!panel) return;
    syncCurrentSection();
    if (memberActionFocusId && detail?.target === panel) {
      const members = panel.querySelector(':scope > [data-console-section="workspace-members"]');
      if (members) {
        const action = [...members.querySelectorAll('[data-console-member-action]')]
          .find((control) => control.dataset.consoleMemberAction === memberActionFocusId
            && (!(control instanceof HTMLButtonElement) || !control.hidden));
        const focusTarget = action instanceof HTMLElement && action.matches('button, a, [tabindex]')
          ? action
          : action?.querySelector('button, a, [tabindex]');
        (focusTarget instanceof HTMLElement ? focusTarget : members).focus();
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
