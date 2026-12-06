(() => {
  const format = new Intl.NumberFormat('fa-IR');
  const filters = [
    {
      input: '[data-console-user-query]', panel: '[data-console-user-filter]', list: '#admin-users',
      status: '[data-console-user-filter-status]', cell: 'td[data-console-user-email]',
      none: 'ایمیلی در این فهرست پیدا نشد.', noun: 'کاربر',
    },
    {
      input: '[data-console-sso-query]', panel: '[data-console-sso-filter]', list: '#sso-list',
      status: '[data-console-sso-filter-status]', cell: 'td[data-console-sso-entity]',
      none: 'شناسه‌ای در این فهرست پیدا نشد.', noun: 'ارائه‌دهنده',
    },
  ];

  function filterRows(input, filter) {
    const panel = input.closest(filter.panel);
    const list = input.closest(filter.list);
    const status = panel?.querySelector(filter.status);
    if (!list || !status) return;
    const query = input.value.trim().toLowerCase();
    let shown = 0;
    for (const cell of list.querySelectorAll(filter.cell)) {
      const row = cell.closest('tr');
      if (!row) continue;
      const matches = !query || cell.textContent.trim().toLowerCase().includes(query);
      row.hidden = !matches;
      if (matches) shown++;
    }
    const message = shown === 0 && query ? filter.none
      : format.format(shown) + ' ' + filter.noun + ' در این فهرست نمایش داده می‌شود.';
    if (status.textContent !== message) status.textContent = message;
  }

  function enhance() {
    for (const filter of filters) {
      document.querySelectorAll(filter.input).forEach((input) => {
        const panel = input.closest(filter.panel);
        if (panel) panel.hidden = false;
        filterRows(input, filter);
      });
    }
  }

  document.body.addEventListener('input', (event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const filter = filters.find(({ input }) => event.target.matches(input));
    if (filter) filterRows(event.target, filter);
  });
  document.body.addEventListener('htmx:afterSettle', enhance);
  enhance();
})();
