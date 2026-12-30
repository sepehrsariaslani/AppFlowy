import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assignAdminIncidentToSelf,
  createAdminIncident,
  listAdminIncidents,
  readAdminIncident,
  updateAdminIncident,
  validateIncidentFilters,
  validateIncidentInput,
  validateIncidentSeverity,
  validateIncidentStatus,
  validateIncidentUpdate,
} from './incidents.js';

test('incident input accepts bounded known fields and rejects invalid service lists', () => {
  assert.deepEqual(validateIncidentInput({
    title: 'Search is unavailable',
    description: 'Users cannot open search results from the web app.',
    severity: 'major',
    affected_services: ['appflowy_web', 'appflowy_cloud'],
    ignored: 'untrusted field',
  }), {
    title: 'Search is unavailable',
    description: 'Users cannot open search results from the web app.',
    severity: 'major',
    affectedServices: ['appflowy_web', 'appflowy_cloud'],
  });
  assert.equal(validateIncidentInput({ title: 'ab', description: 'Long enough description.', severity: 'major', affected_services: ['console'] }), null);
  assert.equal(validateIncidentInput({ title: 'Valid title', description: 'Long enough description.', severity: 'critical', affected_services: ['console', 'console'] }), null);
  assert.equal(validateIncidentInput({ title: 'Valid title', description: 'Long enough description.', severity: 'critical', affected_services: ['unknown'] }), null);
  assert.equal(validateIncidentStatus('monitoring'), 'monitoring');
  assert.equal(validateIncidentStatus('delete'), null);
  assert.equal(validateIncidentSeverity('critical'), 'critical');
  assert.equal(validateIncidentSeverity('urgent'), null);
});

test('incident filters and updates reject unknown values and empty changes', () => {
  assert.deepEqual(validateIncidentFilters(new URLSearchParams('status=monitoring&severity=critical')), { status: 'monitoring', severity: 'critical' });
  assert.equal(validateIncidentFilters(new URLSearchParams('status=all&severity=all'))?.status, 'all');
  assert.equal(validateIncidentFilters(new URLSearchParams('status=unknown')), null);
  assert.equal(validateIncidentUpdate({}), null);
  assert.deepEqual(validateIncidentUpdate({ status: 'identified', message: 'We found the cause.' }), {
    status: 'identified',
    severity: undefined,
    message: 'We found the cause.',
  });
  assert.equal(validateIncidentUpdate({ status: 'identified', severity: null, message: null })?.status, 'identified');
  assert.equal(validateIncidentUpdate({ severity: 'low' }), null);
  assert.equal(validateIncidentUpdate({ message: 'x' }), null);
});

test('incident creation stores the authenticated admin as creator and assignee in one transaction', async () => {
  const calls = [];
  const client = {
    query: async (...args) => {
      calls.push(args);
      if (/INSERT INTO hambaft_core\.incidents/.test(args[0])) return { rows: [{ incident_id: 'incident-id', assigned_to: 'admin-id' }] };
      return { rows: [] };
    },
    release: () => calls.push(['release']),
  };
  const incident = await createAdminIncident({ connect: async () => client }, {
    incidentId: 'incident-id',
    actorId: 'admin-id',
    actorEmail: 'Admin@Example.test',
    title: 'Search unavailable',
    description: 'Search results cannot be opened.',
    severity: 'major',
    affectedServices: ['appflowy_web'],
  });
  assert.deepEqual(incident, { incident_id: 'incident-id', assigned_to: 'admin-id' });
  assert.match(calls[1][0], /lower\(\$7\)/);
  assert.match(calls[2][0], /'created'/);
  assert.deepEqual(calls.at(-2), ['COMMIT']);
  assert.deepEqual(calls.at(-1), ['release']);
});

test('admin incident list binds filters and orders active critical incidents first', async () => {
  let call;
  const pool = { query: async (...args) => { call = args; return { rows: [] }; } };
  await listAdminIncidents(pool, { status: 'investigating', severity: 'critical' });
  assert.match(call[0], /\$1::text = 'all' OR i\.status = \$1/);
  assert.match(call[0], /CASE i\.severity WHEN 'critical' THEN 0/);
  assert.deepEqual(call[1], ['investigating', 'critical']);
});

test('incident update locks the row, records only changed fields, and keeps a timeline', async () => {
  const calls = [];
  const client = {
    query: async (...args) => {
      calls.push(args);
      if (/SELECT status, severity/.test(args[0])) return { rows: [{ status: 'investigating', severity: 'major' }] };
      if (/SELECT incident_id, title, description/.test(args[0])) return { rows: [{ incident_id: 'incident-id', status: 'identified' }] };
      if (/SELECT update_id/.test(args[0])) return { rows: [{ update_id: 'update-id', status: 'identified' }] };
      if (/UPDATE hambaft_core\.incidents/.test(args[0])) return { rows: [{ incident_id: 'incident-id' }] };
      return { rows: [] };
    },
    release: () => calls.push(['release']),
  };
  const pool = {
    connect: async () => client,
    query: async () => { throw new Error('incident detail reads should reuse the transaction client'); },
  };
  const incident = await updateAdminIncident(pool, 'incident-id', {
    actorId: 'admin-id', actorEmail: 'admin@example.test', status: 'identified', message: 'Cause found.',
  });
  assert.equal(incident.status, 'identified');
  const historyInsert = calls.find(([sql]) => typeof sql === 'string' && /INSERT INTO hambaft_core\.incident_updates/.test(sql));
  assert.ok(historyInsert);
  assert.match(historyInsert[0], /'update'/);
  assert.deepEqual(historyInsert[1].slice(4), ['Cause found.', 'identified', null]);
  assert.deepEqual(calls.at(-4), ['COMMIT']);
});

test('incident assignment records the verified admin and returns the detail', async () => {
  const calls = [];
  const client = {
    query: async (...args) => {
      calls.push(args);
      if (/SELECT assigned_to, assigned_email/.test(args[0])) return { rows: [{ assigned_to: 'other-admin', assigned_email: 'other@example.test' }] };
      if (/SELECT incident_id, title, description/.test(args[0])) return { rows: [{ incident_id: 'incident-id', assigned_to: 'admin-id' }] };
      if (/SELECT update_id/.test(args[0])) return { rows: [{ update_id: 'assignment-id', update_type: 'assignment' }] };
      return { rows: [] };
    },
    release: () => calls.push(['release']),
  };
  const pool = {
    connect: async () => client,
    query: async () => { throw new Error('incident detail reads should reuse the transaction client'); },
  };
  const incident = await assignAdminIncidentToSelf(pool, 'incident-id', { actorId: 'admin-id', actorEmail: 'Admin@Example.test' });
  assert.equal(incident.assigned_to, 'admin-id');
  assert.match(calls.find(([sql]) => typeof sql === 'string' && /UPDATE hambaft_core\.incidents/.test(sql))[0], /assigned_to = \$2/);
  assert.ok(calls.some(([sql]) => typeof sql === 'string' && /'assignment'/.test(sql)));
});

test('unchanged incident updates do not touch the row or create timeline noise', async () => {
  const calls = [];
  const client = {
    query: async (...args) => {
      calls.push(args);
      if (/SELECT status, severity/.test(args[0])) return { rows: [{ status: 'investigating', severity: 'major' }] };
      if (/SELECT incident_id, title, description/.test(args[0])) return { rows: [{ incident_id: 'incident-id', status: 'investigating' }] };
      if (/SELECT update_id/.test(args[0])) return { rows: [] };
      return { rows: [] };
    },
    release: () => calls.push(['release']),
  };
  const pool = {
    connect: async () => client,
    query: async () => { throw new Error('incident detail reads should reuse the transaction client'); },
  };
  const incident = await updateAdminIncident(pool, 'incident-id', {
    actorId: 'admin-id', actorEmail: 'admin@example.test', status: 'investigating',
  });
  assert.equal(incident.status, 'investigating');
  assert.equal(calls.some(([sql]) => typeof sql === 'string' && (/UPDATE hambaft_core\.incidents/.test(sql) || /INSERT INTO hambaft_core\.incident_updates/.test(sql))), false);
  assert.ok(calls.some(([sql]) => sql === 'COMMIT'));
});

test('reading an incident returns a bounded chronological timeline', async () => {
  const calls = [];
  const pool = { query: async (...args) => {
    calls.push(args);
    return calls.length === 1
      ? { rows: [{ incident_id: 'incident-id', title: 'Search unavailable' }] }
      : { rows: [{ update_id: 'update-id', update_type: 'created' }] };
  } };
  const incident = await readAdminIncident(pool, 'incident-id');
  assert.equal(incident.updates[0].update_type, 'created');
  assert.match(calls[1][0], /LIMIT 300/);
  assert.match(calls[1][0], /ORDER BY created_at ASC, update_id ASC/);
});
