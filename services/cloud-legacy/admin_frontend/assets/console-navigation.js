(() => {
  const panel = document.getElementById('sidebar-content');
  const buttons = document.querySelectorAll('#sidebar [data-console-nav]');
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

  panel.addEventListener('htmx:afterSettle', syncCurrentSection);
  syncCurrentSection();
})();
