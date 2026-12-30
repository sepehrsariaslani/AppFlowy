export type AnalyticsEventType = 'page_view' | 'impression' | 'click';
export type AnalyticsRouteKey =
  | 'app-home'
  | 'workspace-home'
  | 'workspace-view'
  | 'trash'
  | 'invite'
  | 'auth'
  | 'import'
  | 'published-page'
  | 'oauth'
  | 'other';
export type AnalyticsPlacementKey = 'page' | 'content' | 'navigation' | 'sidebar' | 'header' | 'toolbar' | 'other';
export type AnalyticsControlType = 'none' | 'button' | 'link' | 'other';

const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const placements = new Set<AnalyticsPlacementKey>(['content', 'navigation', 'sidebar', 'header', 'toolbar', 'other']);

export function analyticsRouteKey(pathname: string): AnalyticsRouteKey {
  const segments = pathname.split('/').filter(Boolean);

  if (segments.length === 0) return 'other';
  if (segments[0] === 'login' || segments[0] === 'login-callback') return 'auth';
  if (segments[0] === 'import') return 'import';
  if (segments[0] === 'oauth') return 'oauth';
  if (segments[0] === 'app') {
    if (segments.length === 1) return 'app-home';
    if (segments[1] === 'trash') return 'trash';
    if (['invited', 'accept-guest-invitation', 'approve-guest-conversion', 'approve-request'].includes(segments[1])) return 'invite';
    if (!UUID_SEGMENT.test(segments[1])) return 'other';
    return segments.length > 2 ? 'workspace-view' : 'workspace-home';
  }

  if (segments.length === 2) return 'published-page';
  return 'other';
}

export function analyticsClickDimensions(target: Element): {
  placement_key: Exclude<AnalyticsPlacementKey, 'page'>;
  control_type: Exclude<AnalyticsControlType, 'none'>;
} | null {
  const control = target.closest('a, button, [role="button"]');

  if (!control) return null;

  const explicitPlacement = control.closest<HTMLElement>('[data-haf-analytics-placement]')?.dataset.hafAnalyticsPlacement;
  const placement: Exclude<AnalyticsPlacementKey, 'page'> = explicitPlacement && placements.has(explicitPlacement as AnalyticsPlacementKey)
    ? explicitPlacement as Exclude<AnalyticsPlacementKey, 'page'>
    : control.closest('nav, [role="navigation"]')
      ? 'navigation'
      : control.closest('aside, [role="complementary"]')
        ? 'sidebar'
        : control.closest('[role="toolbar"]')
          ? 'toolbar'
          : control.closest('header')
            ? 'header'
            : control.closest('main, [role="main"]')
              ? 'content'
              : 'other';
  const controlType = control.matches('a') ? 'link' : control.matches('button') ? 'button' : 'other';

  return { placement_key: placement, control_type: controlType };
}

export async function sendFirstPartyAnalyticsEvent(
  baseUrl: string,
  event: {
    event_type: AnalyticsEventType;
    route_key: AnalyticsRouteKey;
    placement_key: AnalyticsPlacementKey;
    control_type: AnalyticsControlType;
  },
): Promise<void> {
  if (!baseUrl) return;
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/api/analytics/events`;

  try {
    await fetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });
  } catch {
    // Product analytics must never interrupt the workspace experience.
  }
}
