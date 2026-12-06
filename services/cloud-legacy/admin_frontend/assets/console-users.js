(() => {
  const format = new Intl.NumberFormat('fa-IR');
  const inputSelector = '[data-console-user-query]';

  function filterUsers(input) {
    const panel = input.closest('[data-console-user-filter]');
    const list = input.closest('#admin-users');
    const status = panel?.querySelector('[data-console-user-filter-status]');
    if (!list || !status) return;
    const query = input.value.trim().toLowerCase();
    let shown = 0;
    for (const cell of list.querySelectorAll('td[data-console-user-email]')) {
      const row = cell.closest('tr');
      if (!row) continue;
      const matches = !query || cell.textContent.trim().toLowerCase().includes(query);
      row.hidden = !matches;
      if (matches) shown++;
    }
    const message = shown === 0 && query ? 'ایمیلی در این فهرست پیدا نشد.'
      : format.format(shown) + ' کاربر در این فهرست نمایش داده می‌شود.';
    if (status.textContent !== message) status.textContent = message;
  }

  function enhance() {
    document.querySelectorAll(inputSelector).forEach((input) => {
      const panel = input.closest('[data-console-user-filter]');
      if (panel) panel.hidden = false;
      filterUsers(input);
    });
  }

  document.body.addEventListener('input', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.matches(inputSelector)) filterUsers(event.target);
  });
  document.body.addEventListener('htmx:afterSettle', enhance);
  enhance();
})();
