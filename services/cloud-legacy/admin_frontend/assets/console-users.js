(() => {
  const format = new Intl.NumberFormat('fa-IR');
  const textOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const filters = [
    {
      input: '[data-console-user-query]', panel: '[data-console-user-filter]', list: '#admin-users',
      status: '[data-console-user-filter-status]', cell: 'td[data-console-user-email]', value: 'bdi',
      none: 'ایمیلی در این فهرست پیدا نشد.', noun: 'کاربر',
    },
    {
      input: '[data-console-sso-query]', panel: '[data-console-sso-filter]', list: '#sso-list',
      status: '[data-console-sso-filter-status]', cell: 'td[data-console-sso-entity]', value: 'bdi',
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
    let total = 0;
    for (const cell of list.querySelectorAll(filter.cell)) {
      const row = cell.closest('tr');
      if (!row) continue;
      total++;
      const value = filter.value ? cell.querySelector(filter.value)?.textContent ?? '' : cell.textContent;
      const matches = !query || value.trim().toLowerCase().includes(query);
      row.hidden = !matches;
      if (matches) shown++;
    }
    const message = query
      ? shown === 0 ? filter.none
        : `${format.format(shown)} از ${format.format(total)} ${filter.noun} در این فهرست نمایش داده می‌شود.`
      : `${format.format(total)} ${filter.noun} در این فهرست نمایش داده می‌شود.`;
    if (status.textContent !== message) status.textContent = message;
  }

  const sorters = [
    { button: '[data-console-user-sort]', fallback: '[data-console-user-sort-fallback]', icon: '[data-console-user-sort-icon]',
      table: '#admin-users-table', cell: '[data-console-user-email] bdi' },
    { button: '[data-console-sso-sort]', fallback: '[data-console-sso-sort-fallback]', icon: '[data-console-sso-sort-icon]',
      table: '#admin-sso-table', cell: '[data-console-sso-entity] bdi' },
    { button: '[data-console-user-date-sort]', fallback: '[data-console-user-date-fallback]', icon: '[data-console-user-date-icon]',
      table: '#admin-users-table', cell: 'time[data-console-sort-time]', numeric: true },
    { button: '[data-console-sso-date-sort]', fallback: '[data-console-sso-date-fallback]', icon: '[data-console-sso-date-icon]',
      table: '#admin-sso-table', cell: 'time[data-console-sort-time]', numeric: true },
  ];

  function sortRows(button, sorter) {
    const header = button.closest('th');
    const table = button.closest(sorter.table);
    const body = table?.tBodies[0];
    if (!header || !body) return;
    const ascending = header.getAttribute('aria-sort') !== 'ascending';
    const rows = [...body.rows].map((row, index) => ({
      row, index, label: (sorter.numeric
        ? row.querySelector(sorter.cell)?.dataset.consoleSortTime
        : row.querySelector(sorter.cell)?.textContent.trim()) ?? '',
    }));
    rows.sort((a, b) => {
      if (!a.label || !b.label) return Number(!a.label) - Number(!b.label) || a.index - b.index;
      const order = sorter.numeric ? Number(a.label) - Number(b.label) : textOrder.compare(a.label, b.label);
      return (ascending ? order : -order) || a.index - b.index;
    });
    for (const { row } of rows) body.appendChild(row);
    for (const other of sorters.filter((item) => item.table === sorter.table && item !== sorter)) {
      const otherButton = table.querySelector(other.button);
      otherButton?.closest('th')?.removeAttribute('aria-sort');
      const otherIcon = otherButton?.querySelector(other.icon);
      if (otherIcon) otherIcon.textContent = '↕';
    }
    header.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    const icon = button.querySelector(sorter.icon);
    if (icon) icon.textContent = ascending ? '↑' : '↓';
  }

  const scrollRegions = '#admin-users[role="region"], #sso-list[role="region"], #admin-templates-table-scroll[role="region"]';

  const codeRegions = 'pre[data-console-code-hint][role="region"]';

  function syncScrollHints() {
    document.querySelectorAll(codeRegions).forEach((region) => {
      const hint = document.getElementById(region.dataset.consoleCodeHint);
      if (!hint || hint.parentElement !== region.parentElement) return;
      const overflow = region.scrollHeight > region.clientHeight + 1;
      hint.hidden = !overflow;
      if (overflow) region.setAttribute('aria-describedby', hint.id);
      else region.removeAttribute('aria-describedby');
    });
    document.querySelectorAll(scrollRegions).forEach((region) => {
      const table = region.querySelector('table');
      const hint = region.querySelector('[data-console-scroll-hint]');
      if (!table || !hint) return;
      const overflow = table.scrollWidth > region.clientWidth + 1;
      hint.hidden = !overflow;
      if (overflow) region.setAttribute('aria-describedby', hint.id);
      else region.removeAttribute('aria-describedby');
    });
  }

  const scrollObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(syncScrollHints) : null;

  function enhance() {
    scrollObserver?.disconnect();
    document.querySelectorAll(scrollRegions).forEach((region) => {
      const table = region.querySelector('table');
      if (table) scrollObserver?.observe(table);
      scrollObserver?.observe(region);
    });
    document.querySelectorAll(codeRegions).forEach((region) => scrollObserver?.observe(region));
    for (const sorter of sorters) {
      const table = document.querySelector(sorter.table);
      const button = table?.querySelector(sorter.button);
      const fallback = button?.parentElement?.querySelector(sorter.fallback);
      if (button && fallback) {
        const canSort = (table.tBodies[0]?.rows.length ?? 0) > 1;
        fallback.hidden = canSort;
        button.hidden = !canSort;
      }
    }
    for (const filter of filters) {
      document.querySelectorAll(filter.input).forEach((input) => {
        const panel = input.closest(filter.panel);
        if (panel) panel.hidden = false;
        filterRows(input, filter);
      });
    }
    syncScrollHints();
  }

  document.body.addEventListener('input', (event) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const filter = filters.find(({ input }) => event.target.matches(input));
    if (filter) filterRows(event.target, filter);
  });
  document.body.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || event.key !== 'Escape') return;
    if (!(event.target instanceof HTMLInputElement) || !event.target.value) return;
    const filter = filters.find(({ input }) => event.target.matches(input));
    if (!filter) return;
    event.preventDefault();
    event.target.value = '';
    filterRows(event.target, filter);
  });
  document.body.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    for (const sorter of sorters) {
      const sortButton = event.target.closest(sorter.button);
      if (sortButton) {
        sortRows(sortButton, sorter);
        return;
      }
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
  window.addEventListener('resize', syncScrollHints);
  enhance();
})();
