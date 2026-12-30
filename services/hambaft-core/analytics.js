const RETENTION_DAYS = 180;
const ROUTES = new Set([
  'app-home',
  'workspace-home',
  'workspace-view',
  'workspace-chat',
  'meetings',
  'calendar',
  'database-library',
  'file-explorer',
  'agent-home',
  'agent-chats',
  'agent-directory',
  'agent-skills',
  'agent-connections',
  'agent-triggers',
  'agent-mail',
  'trash',
  'invite',
  'auth',
  'import',
  'published-page',
  'oauth',
  'other',
]);
const PLACEMENTS = new Set(['page', 'content', 'navigation', 'sidebar', 'header', 'toolbar', 'other']);
const CONTROLS = new Set(['none', 'button', 'link', 'other']);
const EVENT_TYPES = new Set(['page_view', 'impression', 'click']);
const TARGETS = new Set([
  'workspace-switcher', 'workspace-chat', 'meetings', 'calendar', 'database-library', 'file-explorer',
  'create-page-sidebar', 'create-page-mobile', 'search-sidebar', 'search-mobile', 'mobile-menu',
  'mobile-ai-chat', 'mobile-notifications', 'desktop-notifications', 'trash', 'agent-home', 'agent-chats',
  'agent-directory', 'agent-mail', 'agent-create-chat', 'agent-create-agent', 'agent-settings',
  'theme-toggle', 'template-gallery', 'workspace-settings',
]);
const GROUP_COLUMNS = Object.freeze({
  route: 'route_key',
  placement: 'placement_key',
  control: 'control_type',
  event: 'event_type',
  target: null,
  'route-target': null,
});

export function validateAnalyticsEvent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { event_type: eventType, route_key: route, placement_key: placement, control_type: control, target_key: target } = value;
  if (!EVENT_TYPES.has(eventType) || !ROUTES.has(route) || !PLACEMENTS.has(placement) || !CONTROLS.has(control)) return null;
  if (eventType === 'page_view' && (placement !== 'page' || control !== 'none')) return null;
  if (eventType === 'impression' && control !== 'none') return null;
  if (eventType === 'click' && (placement === 'page' || control === 'none')) return null;
  if (target !== undefined && (!TARGETS.has(target) || eventType !== 'click')) return null;
  return { eventType, route, placement, control, targetKey: target ?? null };
}

export function validateAnalyticsQuery(searchParams) {
  const rawDays = searchParams.get('days') ?? '30';
  const days = Number(rawDays);
  const group = searchParams.get('group') ?? 'route';
  if (![7, 30, 90].includes(days) || !Object.hasOwn(GROUP_COLUMNS, group)) return null;
  return { days, group, column: GROUP_COLUMNS[group] };
}

export async function recordAnalyticsEvent(pool, event) {
  await pool.query(
    `WITH aggregate_event AS (
       INSERT INTO hambaft_core.analytics_daily
         (event_day, route_key, placement_key, event_type, control_type, event_count)
       VALUES (CURRENT_DATE, $1, $2, $3, $4, 1)
       ON CONFLICT (event_day, route_key, placement_key, event_type, control_type)
       DO UPDATE SET event_count = hambaft_core.analytics_daily.event_count + 1
       RETURNING 1
     )
     INSERT INTO hambaft_core.analytics_click_targets_daily
       (event_day, route_key, placement_key, target_key, event_count)
     SELECT CURRENT_DATE, $1, $2, $5, 1 FROM aggregate_event WHERE $5::TEXT IS NOT NULL
     ON CONFLICT (event_day, route_key, placement_key, target_key)
     DO UPDATE SET event_count = hambaft_core.analytics_click_targets_daily.event_count + 1`,
    [event.route, event.placement, event.eventType, event.control, event.targetKey ?? null]
  );
}

export async function readAnalyticsSummary(pool, { days, group, column }) {
  const totalsResult = await pool.query(
    `SELECT
       COALESCE(SUM(event_count) FILTER (WHERE event_type = 'page_view'), 0)::text AS page_views,
       COALESCE(SUM(event_count) FILTER (WHERE event_type = 'impression'), 0)::text AS impressions,
       COALESCE(SUM(event_count) FILTER (WHERE event_type = 'click'), 0)::text AS clicks
     FROM hambaft_core.analytics_daily
     WHERE event_day >= CURRENT_DATE - ($1::int - 1)`,
    [days]
  );
  const rowsResult = group === 'route-target'
    ? await pool.query(
      `SELECT route_key, target_key,
         '0' AS page_views, '0' AS impressions, SUM(event_count)::text AS clicks
       FROM hambaft_core.analytics_click_targets_daily
       WHERE event_day >= CURRENT_DATE - ($1::int - 1)
       GROUP BY route_key, target_key
       ORDER BY SUM(event_count) DESC, route_key ASC, target_key ASC
       LIMIT 550`,
      [days]
    )
    : group === 'target'
    ? await pool.query(
      `SELECT target_key AS key,
         '0' AS page_views, '0' AS impressions, SUM(event_count)::text AS clicks
       FROM hambaft_core.analytics_click_targets_daily
       WHERE event_day >= CURRENT_DATE - ($1::int - 1)
       GROUP BY target_key
       ORDER BY SUM(event_count) DESC, target_key ASC
       LIMIT 100`,
      [days]
    )
    : await pool.query(
      `SELECT ${column} AS key,
         COALESCE(SUM(event_count) FILTER (WHERE event_type = 'page_view'), 0)::text AS page_views,
         COALESCE(SUM(event_count) FILTER (WHERE event_type = 'impression'), 0)::text AS impressions,
         COALESCE(SUM(event_count) FILTER (WHERE event_type = 'click'), 0)::text AS clicks
       FROM hambaft_core.analytics_daily
       WHERE event_day >= CURRENT_DATE - ($1::int - 1)
       GROUP BY ${column}
       ORDER BY SUM(event_count) DESC, ${column} ASC
       LIMIT 100`,
      [days]
    );
  const totals = totalsResult.rows[0] ?? { page_views: '0', impressions: '0', clicks: '0' };
  return {
    days,
    group,
    totals: {
      page_views: totals.page_views,
      impressions: totals.impressions,
      clicks: totals.clicks,
    },
    rows: rowsResult.rows,
  };
}

export async function authorizeConsoleAdmin(token, { gotrueUrl, fetchImpl = fetch }) {
  if (!token) return { authorized: false, status: 401 };
  if (!gotrueUrl) return { authorized: false, status: 503 };
  try {
    const response = await fetchImpl(`${gotrueUrl.replace(/\/+$/, '')}/user`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { authorized: false, status: 401 };
    const payload = await response.json();
    const user = payload && typeof payload === 'object' && 'user' in payload ? payload.user : payload;
    if (!user || typeof user !== 'object') return { authorized: false, status: 401 };
    if (user.role !== 'supabase_admin') return { authorized: false, status: 403 };
    if (typeof user.id !== 'string' || typeof user.email !== 'string') return { authorized: false, status: 401 };
    return { authorized: true, status: 200, user: { id: user.id, email: user.email } };
  } catch {
    return { authorized: false, status: 503 };
  }
}

export async function pruneAnalytics(pool) {
  await pool.query(
    'DELETE FROM hambaft_core.analytics_daily WHERE event_day < CURRENT_DATE - ($1::int - 1)',
    [RETENTION_DAYS]
  );
  await pool.query(
    'DELETE FROM hambaft_core.analytics_click_targets_daily WHERE event_day < CURRENT_DATE - ($1::int - 1)',
    [RETENTION_DAYS]
  );
}
