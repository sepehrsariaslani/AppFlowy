(() => {
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      calendar: 'persian', dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
    });
    if (formatter.resolvedOptions().calendar !== 'persian') return;
  } catch {
    return; // Older runtimes keep the original timestamp.
  }

  function presentTime(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    root.querySelectorAll('time[data-console-time]').forEach((element) => {
      const original = element.getAttribute('datetime');
      const label = element.querySelector('[data-console-local-time]');
      if (!original || !label) return;
      const day = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(original);
      if (!day) return;
      const calendarDay = new Date(day[1] + 'T00:00:00Z');
      if (!Number.isFinite(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== day[1]) return;
      const timestamp = Date.parse(original);
      if (!Number.isFinite(timestamp)) return;
      label.textContent = formatter.format(timestamp) + ' به‌وقت UTC';
      label.hidden = false;
    });
  }

  presentTime(document);
  document.body.addEventListener('htmx:afterSwap', (event) => presentTime(event.detail?.target));
})();
