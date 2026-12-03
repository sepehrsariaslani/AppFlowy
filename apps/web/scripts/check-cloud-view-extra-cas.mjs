#!/usr/bin/env node

// Opt-in destructive check for an explicitly marked, disposable local fixture.
// Never pass real account tokens or a real workspace to this script.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const [baseArg, fixtureDir] = process.argv.slice(2);
if (process.env.APPFLOWY_ALLOW_LOCAL_CAS_TEST !== 'yes' || !baseArg || !fixtureDir) {
  console.error(
    'Usage: APPFLOWY_ALLOW_LOCAL_CAS_TEST=yes node check-cloud-view-extra-cas.mjs <local-server-url> <private-fixture-dir>'
  );
  process.exit(2);
}

const base = new URL(baseArg);
if (
  base.protocol !== 'http:' ||
  !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) ||
  base.username ||
  base.password ||
  base.pathname !== '/' ||
  base.search ||
  base.hash
) {
  throw new Error('The CAS check requires a loopback-only HTTP server URL.');
}
const readJson = async (name) => JSON.parse(await readFile(join(fixtureDir, name), 'utf8'));
const [fixture, owner, guest] = await Promise.all([
  readJson('fixture.json'),
  readJson('owner.json'),
  readJson('guest.json'),
]);
const { workspace, grid_view: view, grid_database: database, cas_name: name, cas_marker: marker } = fixture;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
assert(uuid.test(workspace) && uuid.test(view) && uuid.test(database), 'Invalid fixture IDs.');
assert(
  /^P05-CAS-TEST-[0-9a-f]{16}$/.test(name) && /^[0-9a-f]{32}$/.test(marker),
  'Fixture is not explicitly marked as disposable.'
);
assert(
  owner.access_token && guest.access_token && owner.access_token !== guest.access_token,
  'Two distinct test sessions are required.'
);

async function request(actor, method, path, body, extraHeaders = {}) {
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      Authorization: `Bearer ${actor.access_token}`,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json();
  return { status: response.status, code: result.code, data: result.data, message: result.message };
}

function success(label, result) {
  assert(result.status < 400 && result.code === 0, `${label} failed (HTTP ${result.status}, code ${result.code}).`);
  return result.data;
}

const viewPath = `/api/workspace/${workspace}/view/${view}?depth=1`;
const updatePath = `/api/workspace/${workspace}/page-view/${view}`;
const permissionPath = `/api/workspace/${workspace}/collab/${database}/permission?collab_type=1`;
const initial = success('Read fixture', await request(owner, 'GET', viewPath));
assert(initial.name === name && initial.extra?.p05_test_marker === marker, 'Refusing to modify an unmarked view.');
const guestPermission = success('Read guest permission', await request(guest, 'GET', permissionPath));
assert(
  guestPermission.can_read === true && guestPermission.can_write === true,
  'Guest must have confirmed edit access.'
);

// Both clients start with the same known snapshot. Owner adds query metadata;
// guest then submits its stale snapshot with a deliberately false precondition.
const baseline = { ...initial.extra };
delete baseline.databaseComputedQueries;
delete baseline.databaseComputedGrouping;
success('Reset test metadata', await request(owner, 'PATCH', updatePath, { name, extra: baseline }));
const first = { ...baseline, databaseComputedQueries: { version: 2, filters: [], sorts: [] } };
const stale = { ...baseline, databaseComputedGrouping: { version: 1, fieldId: 'test-field', collapsedGroupIds: [] } };
success('Write owner query', await request(owner, 'PATCH', updatePath, { name, extra: first }));
const afterFirst = success('Read owner query', await request(owner, 'GET', viewPath));
assert.deepEqual(
  afterFirst.extra?.databaseComputedQueries,
  first.databaseComputedQueries,
  'Owner update did not persist.'
);

const second = await request(
  guest,
  'PATCH',
  updatePath,
  {
    name,
    extra: stale,
    expected_extra: JSON.stringify(baseline),
  },
  { 'If-Match': '"deliberately-stale"' }
);
let after;
for (let attempt = 0; attempt < 30; attempt++) {
  after = success('Read final fixture', await request(owner, 'GET', viewPath));
  const groupingArrived = isDeepStrictEqual(after.extra?.databaseComputedGrouping, stale.databaseComputedGrouping);
  const firstRetained = isDeepStrictEqual(after.extra?.databaseComputedQueries, first.databaseComputedQueries);
  if (
    (second.status < 400 && second.code === 0 && groupingArrived) ||
    ((second.status >= 400 || second.code !== 0) && firstRetained)
  )
    break;
  await new Promise((resolve) => setTimeout(resolve, 200));
}
assert(after.name === name && after.extra?.p05_test_marker === marker, 'Fixture marker changed unexpectedly.');
const firstPreserved = isDeepStrictEqual(after.extra?.databaseComputedQueries, first.databaseComputedQueries);
const secondApplied = isDeepStrictEqual(after.extra?.databaseComputedGrouping, stale.databaseComputedGrouping);
console.log(
  `Stale write: HTTP ${second.status}, code ${second.code}; owner query preserved: ${firstPreserved}; guest grouping applied: ${secondApplied}.`
);

if (second.status < 400 && second.code === 0) {
  assert(firstPreserved && secondApplied, 'Server accepted a stale write and lost the owner query.');
  console.log('PASS: independent updates were merged.');
} else {
  const conflict =
    [409, 412].includes(second.status) ||
    second.code === 73 ||
    /conflict|precondition|stale/i.test(second.message ?? '');
  assert(
    conflict && firstPreserved,
    'Stale write failed for a reason other than a confirmed conflict, or the owner query was lost.'
  );
  console.log('PASS: stale write was rejected without losing the owner query.');
}
