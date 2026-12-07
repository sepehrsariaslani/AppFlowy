(() => {
  const format = new Intl.NumberFormat('fa-IR');
  const emailOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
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
    const clear = panel.querySelector('[data-console-filter-clear]');
    if (clear) clear.hidden = input.value.length === 0;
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

  function sortUsers(button) {
    const header = button.closest('th');
    const body = button.closest('#admin-users-table')?.tBodies[0];
    if (!header || !body) return;
    const ascending = header.getAttribute('aria-sort') !== 'ascending';
    const rows = [...body.rows].map((row, index) => ({
      row, index, email: row.querySelector('[data-console-user-email]')?.textContent.trim() ?? '',
    }));
    rows.sort((a, b) => {
      if (!a.email || !b.email) return Number(!a.email) - Number(!b.email) || a.index - b.index;
      const order = emailOrder.compare(a.email, b.email);
      return (ascending ? order : -order) || a.index - b.index;
    });
    for (const { row } of rows) body.appendChild(row);
    header.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    const icon = button.querySelector('[data-console-user-sort-icon]');
    if (icon) icon.textContent = ascending ? '↑' : '↓';
  }

  function enhance() {
    const sortButton = document.querySelector('#admin-users [data-console-user-sort]');
    const fallback = sortButton?.parentElement?.querySelector('[data-console-user-sort-fallback]');
    if (sortButton && fallback) {
      const canSort = (sortButton.closest('#admin-users-table')?.tBodies[0]?.rows.length ?? 0) > 1;
      fallback.hidden = canSort;
      sortButton.hidden = !canSort;
    }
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
  document.body.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const sortButton = event.target.closest('[data-console-user-sort]');
    if (sortButton) {
      sortUsers(sortButton);
      return;
    }
    const button = event.target.closest('[data-console-filter-clear]');
    if (!button) return;
    for (const filter of filters) {
      const field = button.closest(filter.panel)?.querySelector(filter.input);
      if (!field) continue;
      field.value = '';
      field.focus();
      filterRows(field, filter);
      break;
    }
  });
  document.body.addEventListener('htmx:afterSettle', enhance);
  enhance();
})();
