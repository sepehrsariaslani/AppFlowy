import type { TimelineItem } from './hooks/useTimelineItems';

export const TIMELINE_DISPLAY_CHOICES = [10, 25, 50, 100] as const;
export type TimelineDisplayLimit = (typeof TIMELINE_DISPLAY_CHOICES)[number] | 'all';

export function parseTimelineDisplayLimit(value: string): TimelineDisplayLimit {
  return TIMELINE_DISPLAY_CHOICES.find((limit) => String(limit) === value) ?? 'all';
}

/** The first N distinct tasks in existing render order; group duplicates do not spend a slot. */
export function limitTimelineItems(items: TimelineItem[], limit: TimelineDisplayLimit) {
  if (limit === 'all') return { items, limited: false, shown: 0, total: 0 };
  const eligible = new Set<string>();

  for (const item of items) {
    if (item.kind === 'row') eligible.add(item.row.rowId);
  }
  if (eligible.size <= limit) return { items, limited: false, shown: eligible.size, total: eligible.size };

  const allowed = new Set(Array.from(eligible).slice(0, limit));
  const result = items.flatMap((item): TimelineItem[] => {
    if (item.kind === 'footer') return [];
    if (item.kind === 'row') return allowed.has(item.row.rowId) ? [item] : [];
    // A collapsed group stays available to reopen; it never consumes a visible task slot.
    if (item.group.collapsed) return [item];
    const rows = item.group.rows.filter((row) => allowed.has(row.id));
    return rows.length ? [{ ...item, group: { ...item.group, rows } }] : [];
  });

  return { items: result, limited: true, shown: allowed.size, total: eligible.size };
}
