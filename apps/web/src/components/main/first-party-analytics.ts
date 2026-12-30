export type AnalyticsEventType = 'page_view' | 'impression' | 'click';
export type AnalyticsRouteKey =
  | 'app-home'
  | 'workspace-home'
  | 'workspace-view'
  | 'workspace-chat'
  | 'meetings'
  | 'calendar'
  | 'database-library'
  | 'file-explorer'
  | 'agent-home'
  | 'agent-chats'
  | 'agent-directory'
  | 'agent-skills'
  | 'agent-connections'
  | 'agent-triggers'
  | 'agent-mail'
  | 'trash'
  | 'invite'
  | 'auth'
  | 'import'
  | 'published-page'
  | 'oauth'
  | 'other';
export type AnalyticsPlacementKey = 'page' | 'content' | 'navigation' | 'sidebar' | 'header' | 'toolbar' | 'other';
export type AnalyticsControlType = 'none' | 'button' | 'link' | 'other';
export type AnalyticsTargetKey =
  | 'workspace-switcher'
  | 'workspace-chat'
  | 'meetings'
  | 'calendar'
  | 'database-library'
  | 'file-explorer'
  | 'create-page-sidebar'
  | 'create-page-mobile'
  | 'search-sidebar'
  | 'search-mobile'
  | 'mobile-menu'
  | 'mobile-ai-chat'
  | 'mobile-notifications'
  | 'desktop-notifications'
  | 'trash'
  | 'agent-home'
  | 'agent-chats'
  | 'agent-directory'
  | 'agent-mail'
  | 'agent-create-chat'
  | 'agent-create-agent'
  | 'agent-settings'
  | 'theme-toggle'
  | 'template-gallery'
  | 'workspace-settings';

const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const placements = new Set<AnalyticsPlacementKey>(['content', 'navigation', 'sidebar', 'header', 'toolbar', 'other']);
const targets = new Set<AnalyticsTargetKey>([
  'workspace-switcher', 'workspace-chat', 'meetings', 'calendar', 'database-library', 'file-explorer',
  'create-page-sidebar', 'create-page-mobile', 'search-sidebar', 'search-mobile', 'mobile-menu',
  'mobile-ai-chat', 'mobile-notifications', 'desktop-notifications', 'trash', 'agent-home', 'agent-chats',
  'agent-directory', 'agent-mail', 'agent-create-chat', 'agent-create-agent', 'agent-settings',
  'theme-toggle', 'template-gallery', 'workspace-settings',
]);

export function analyticsRouteKey(pathname: string, search = ''): AnalyticsRouteKey {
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
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const agentArea = params.get('agents');

    if (agentArea) {
      if (agentArea === 'home') return 'agent-home';
      if (agentArea === 'usage' || agentArea === 'connections') return 'agent-connections';
      if (agentArea === 'chats') return 'agent-chats';
      if (agentArea === 'agents') return 'agent-directory';
      if (agentArea === 'skills') return 'agent-skills';
      if (agentArea === 'triggers') return 'agent-triggers';
      if (agentArea === 'mail') return 'agent-mail';
      return 'other';
    }

    if (params.has('workspaceChat')) return 'workspace-chat';
    if (params.has('meetings') || params.has('newMeeting')) return 'meetings';
    if (params.has('calendar')) return 'calendar';
    if (params.has('library')) return 'database-library';
    if (params.has('files')) return 'file-explorer';
    return segments.length > 2 ? 'workspace-view' : 'workspace-home';
  }

  if (segments.length === 2) return 'published-page';
  return 'other';
}

export function analyticsClickDimensions(target: Element): {
  placement_key: Exclude<AnalyticsPlacementKey, 'page'>;
  control_type: Exclude<AnalyticsControlType, 'none'>;
  target_key?: AnalyticsTargetKey;
} | null {
  const control = target.closest('a, button, [role="button"]');
  const taggedTarget = target.closest<HTMLElement>('[data-haf-analytics-target]');
  const interactive = control ?? taggedTarget;

  if (!interactive) return null;

  const explicitPlacement = interactive.closest<HTMLElement>('[data-haf-analytics-placement]')?.dataset.hafAnalyticsPlacement;
  const placement: Exclude<AnalyticsPlacementKey, 'page'> = explicitPlacement && placements.has(explicitPlacement as AnalyticsPlacementKey)
    ? explicitPlacement as Exclude<AnalyticsPlacementKey, 'page'>
    : interactive.closest('nav, [role="navigation"]')
      ? 'navigation'
      : interactive.closest('aside, [role="complementary"]')
        ? 'sidebar'
        : interactive.closest('[role="toolbar"]')
          ? 'toolbar'
          : interactive.closest('header')
            ? 'header'
            : interactive.closest('main, [role="main"]')
              ? 'content'
              : 'other';
  const controlType = control?.matches('a') ? 'link' : control?.matches('button') ? 'button' : 'other';
  const targetValue = taggedTarget?.dataset.hafAnalyticsTarget;
  const targetKey = targetValue && targets.has(targetValue as AnalyticsTargetKey)
    ? targetValue as AnalyticsTargetKey
    : undefined;

  return {
    placement_key: placement,
    control_type: controlType,
    ...(targetKey ? { target_key: targetKey } : {}),
  };
}

export async function sendFirstPartyAnalyticsEvent(
  baseUrl: string,
  event: {
    event_type: AnalyticsEventType;
    route_key: AnalyticsRouteKey;
    placement_key: AnalyticsPlacementKey;
    control_type: AnalyticsControlType;
    target_key?: AnalyticsTargetKey;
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
