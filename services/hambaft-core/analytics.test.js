import assert from 'node:assert/strict';
import test from 'node:test';

import {
  authorizeConsoleAdmin,
  pruneAnalytics,
  readAnalyticsSummary,
  recordAnalyticsEvent,
  validateAnalyticsEvent,
  validateAnalyticsQuery,
} from './analytics.js';

test('analytics events accept only bounded route, placement, event, and control keys', () => {
  assert.deepEqual(validateAnalyticsEvent({
    event_type: 'click',
    route_key: 'workspace-view',
    placement_key: 'toolbar',
    control_type: 'button',
    text: 'document contents are ignored',
  }), {
    eventType: 'click',
    route: 'workspace-view',
    placement: 'toolbar',
    control: 'button',
  });
  assert.equal(validateAnalyticsEvent({
    event_type: 'page_view',
    route_key: '/app/alice-private-workspace',
    placement_key: 'page',
    control_type: 'none',
  }), null);
  assert.equal(validateAnalyticsEvent({
    event_type: 'click',
    route_key: 'workspace-view',
    placement_key: 'page',
    control_type: 'button',
  }), null);
});

test('analytics query only accepts supported ranges and fixed grouping columns', () => {
  assert.deepEqual(validateAnalyticsQuery(new URLSearchParams('days=7&group=placement')), {
    days: 7,
    group: 'placement',
    column: 'placement_key',
  });
  assert.equal(validateAnalyticsQuery(new URLSearchParams('days=365&group=route')), null);
  assert.equal(validateAnalyticsQuery(new URLSearchParams('days=30&group=route;DROP TABLE users')), null);
});

test('recording stores only aggregate dimensions and increments the daily counter', async () => {
  let call;
  const pool = { query: async (...args) => { call = args; } };
  await recordAnalyticsEvent(pool, {
    eventType: 'click',
    route: 'workspace-view',
    placement: 'navigation',
    control: 'link',
  });
  assert.match(call[0], /ON CONFLICT/);
  assert.deepEqual(call[1], ['workspace-view', 'navigation', 'click', 'link']);
});

test('summary aggregates metrics and uses a fixed SQL grouping field', async () => {
  const calls = [];
  const pool = { query: async (...args) => {
    calls.push(args);
    return calls.length === 1
      ? { rows: [{ page_views: '8', impressions: '6', clicks: '3' }] }
      : { rows: [{ key: 'workspace-view', page_views: '7', impressions: '5', clicks: '2' }] };
  } };
  const summary = await readAnalyticsSummary(pool, { days: 30, group: 'route', column: 'route_key' });
  assert.deepEqual(summary.totals, { page_views: '8', impressions: '6', clicks: '3' });
  assert.equal(summary.rows[0].key, 'workspace-view');
  assert.match(calls[1][0], /GROUP BY route_key/);
  assert.deepEqual(calls.map((call) => call[1]), [[30], [30]]);
});

test('console APIs require a valid GoTrue admin session', async () => {
  let request;
  const authorize = async (role) => authorizeConsoleAdmin('access-token', {
    gotrueUrl: 'http://gotrue:9999/',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ id: 'admin-id', email: 'admin@example.test', role }) };
    },
  });
  assert.deepEqual(await authorize('supabase_admin'), {
    authorized: true,
    status: 200,
    user: { id: 'admin-id', email: 'admin@example.test' },
  });
  assert.equal(request.url, 'http://gotrue:9999/user');
  assert.equal(request.options.headers.Authorization, 'Bearer access-token');
  assert.deepEqual(await authorize('authenticated'), { authorized: false, status: 403 });
  assert.deepEqual(await authorizeConsoleAdmin('', { gotrueUrl: 'http://gotrue:9999' }), { authorized: false, status: 401 });
});

test('analytics retention removes aggregates older than 180 days', async () => {
  let call;
  const pool = { query: async (...args) => { call = args; } };
  await pruneAnalytics(pool);
  assert.match(call[0], /DELETE FROM hambaft_core\.analytics_daily/);
  assert.deepEqual(call[1], [180]);
});
