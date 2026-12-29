import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';

const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const MAX_REQUEST_BYTES = 32 * 1024;
const FOLDER_LAYOUTS = [1, 2, 3, 5, 6, 7, 8, 9, 10];

export class AtomicDatabaseViewError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AtomicDatabaseViewError';
    this.status = status;
    this.code = code;
  }
}

function invalid(message) {
  throw new AtomicDatabaseViewError(400, 'INVALID_REQUEST', message);
}

function conflict(message, code = 'DATABASE_VIEW_CREATION_CONFLICT') {
  throw new AtomicDatabaseViewError(409, code, message);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function assertUuid(value, name) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    invalid(`${name} must be a UUID.`);
  }
}

function assertRestoreUuid(value) {
  if (typeof value !== 'string' || (value.toLowerCase() !== NIL_UUID &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))) {
    invalid('database_restore_id must be a UUID.');
  }
}

function normalizePosition(position) {
  if (position === undefined) return { kind: 'end' };
  if (!isRecord(position) || !['start', 'end', 'index', 'after'].includes(position.kind)) invalid('position is invalid.');
  if (position.kind === 'index' && (!Number.isInteger(position.index) || position.index < 0)) invalid('position.index is invalid.');
  if (position.kind === 'after') assertUuid(position.view_id, 'position.view_id');
  return position.kind === 'after' ? { ...position, view_id: position.view_id.toLowerCase() } : position;
}

export function validateDefaultDatabaseViewRequest(input) {
  if (!isRecord(input) || input.schema_version !== 'v1') invalid('The database view request is invalid.');
  assertUuid(input.request_id, 'request_id');
  assertRestoreUuid(input.database_restore_id);
  const view = input.view;
  if (!isRecord(view)) invalid('view is invalid.');
  assertUuid(view.database_id, 'view.database_id');
  assertUuid(view.view_id, 'view.view_id');
  assertUuid(view.parent_view_id, 'view.parent_view_id');
  if (view.source_view_id !== null) assertUuid(view.source_view_id, 'view.source_view_id');
  if (!Number.isInteger(view.layout) || view.layout < 0 || view.layout > 8) {
    throw new AtomicDatabaseViewError(501, 'DATABASE_LAYOUT_NOT_IMPLEMENTED', 'Dashboard and unknown layouts cannot be created as database views.');
  }
  if (typeof view.name !== 'string' || view.name.length > 120 || typeof view.embedded !== 'boolean') invalid('view name or embedded flag is invalid.');
  const isForm = view.layout === 7;
  if (isForm !== Boolean(view.responses_view_id)) invalid('Only Form views require a responses view.');
  if (view.responses_view_id !== null) assertUuid(view.responses_view_id, 'view.responses_view_id');
  const needsTimezone = view.layout === 2 || view.layout === 8;
  if (needsTimezone) {
    if (typeof view.timezone_id !== 'string' || view.timezone_id.length < 1 || view.timezone_id.length > 128) invalid('Calendar and Timeline views require a timezone.');
    try { new Intl.DateTimeFormat('en-US', { timeZone: view.timezone_id }); }
    catch { invalid('view.timezone_id is invalid.'); }
  } else if (view.timezone_id !== null) invalid('This database view layout does not use a timezone.');
  if (input.icon !== undefined && input.icon !== null && (!isRecord(input.icon) || !Number.isInteger(input.icon.ty) ||
      ![0, 1, 2].includes(input.icon.ty) || typeof input.icon.value !== 'string' || input.icon.value.length > 2048)) invalid('icon is invalid.');
  if (input.extra !== undefined && input.extra !== null && !isRecord(input.extra)) invalid('extra is invalid.');
  const identities = [view.database_id, view.view_id, view.parent_view_id,
    ...(view.source_view_id ? [view.source_view_id] : []), ...(view.responses_view_id ? [view.responses_view_id] : [])].map((id) => id.toLowerCase());
  if (new Set(identities).size !== identities.length) invalid('Database view identities must be distinct.');
  const request = {
    ...input,
    request_id: input.request_id.toLowerCase(),
    database_restore_id: input.database_restore_id.toLowerCase(),
    position: normalizePosition(input.position),
    view: {
      ...view,
      database_id: view.database_id.toLowerCase(),
      view_id: view.view_id.toLowerCase(),
      parent_view_id: view.parent_view_id.toLowerCase(),
      source_view_id: view.source_view_id?.toLowerCase() ?? null,
      responses_view_id: view.responses_view_id?.toLowerCase() ?? null,
    },
  };
  if (Buffer.byteLength(JSON.stringify(request), 'utf8') > MAX_REQUEST_BYTES) {
    throw new AtomicDatabaseViewError(413, 'REQUEST_TOO_LARGE', 'The database view request is too large.');
  }
  return request;
}

function cloneSharedValue(value) {
  if (value instanceof Y.Map) {
    const clone = new Y.Map();
    value.forEach((child, key) => clone.set(key, cloneSharedValue(child)));
    return clone;
  }
  if (value instanceof Y.Array) {
    const clone = new Y.Array();
    clone.push(value.toArray().map(cloneSharedValue));
    return clone;
  }
  if (value instanceof Y.Text) {
    const clone = new Y.Text();
    clone.applyDelta(value.toDelta());
    return clone;
  }
  if (Array.isArray(value)) return value.map(cloneSharedValue);
  if (value && typeof value === 'object') return structuredClone(value);
  return value;
}

function cloneView(source) {
  return cloneSharedValue(source);
}

function valuesArray(view, key) {
  const value = view.get(key);
  if (value instanceof Y.Array) return value;
  const created = new Y.Array();
  view.set(key, created);
  return created;
}

function fieldType(field) {
  const value = field instanceof Y.Map ? Number(field.get('ty')) : Number(field?.ty);
  return Number.isInteger(value) ? value : -1;
}

function createDateField(database, view, timezoneId) {
  const fields = database.get('fields');
  if (!(fields instanceof Y.Map)) conflict('Database fields are unavailable.', 'DATABASE_STATE_INVALID');
  const fieldId = randomUUID();
  const options = new Y.Map();
  options.set('2', new Y.Map([
    ['time_format', 1], ['date_format', 3], ['include_time', true], ['timezone_id', timezoneId],
  ]));
  fields.set(fieldId, new Y.Map([
    ['id', fieldId], ['name', 'Date'], ['ty', 2], ['icon', ''], ['is_primary', false], ['type_option', options],
  ]));
  valuesArray(view, 'field_orders').push([{ id: fieldId }]);
  let settings = view.get('field_settings');
  if (!(settings instanceof Y.Map)) {
    settings = new Y.Map();
    view.set('field_settings', settings);
  }
  settings.set(fieldId, new Y.Map([['visibility', 0], ['width', 180], ['wrap', false]]));
  return fieldId;
}

function findDateField(database, view) {
  const fields = database.get('fields');
  const orders = view.get('field_orders');
  if (!(fields instanceof Y.Map) || !(orders instanceof Y.Array)) return null;
  for (const order of orders.toArray()) {
    const field = fields.get(order?.id);
    if ([2, 8, 9].includes(fieldType(field))) return order.id;
  }
  return null;
}

function createBoardGroup(fieldId) {
  const columns = new Y.Array();
  const nested = new Y.Array();
  columns.push([new Y.Map([['id', fieldId], ['visible', true]])]);
  nested.push([columns]);
  return new Y.Map([
    ['field_id', fieldId], ['id', `g:${randomUUID().slice(0, 6)}`], ['type', 3],
    ['collapsed_group_ids', new Y.Array()], ['content', ''], ['groups', nested],
  ]);
}

function initializeViewLayout(database, view, layout, timezoneId) {
  const settings = new Y.Map();
  const fields = database.get('fields');
  const fieldOrders = valuesArray(view, 'field_orders');
  const orders = fieldOrders.toArray().map((entry) => entry?.id).filter((id) => typeof id === 'string');
  if (!(fields instanceof Y.Map)) conflict('Database fields are unavailable.', 'DATABASE_STATE_INVALID');
  if (layout === 1) {
    const groupFieldId = orders.find((id) => [3, 4, 5].includes(fieldType(fields.get(id))));
    const groups = new Y.Array();
    if (groupFieldId) groups.push([createBoardGroup(groupFieldId)]);
    view.set('groups', groups);
    settings.set('1', new Y.Map([
      ['hide_ungrouped_column', false], ['hide_empty_groups', false], ['collapse_hidden_groups', true],
    ]));
  } else if (layout === 2 || layout === 8) {
    const dateFieldId = findDateField(database, view) ?? createDateField(database, view, timezoneId);
    settings.set(String(layout), layout === 2
      ? new Y.Map([['field_id', dateFieldId], ['layout_ty', 0], ['show_week_numbers', true], ['show_weekends', true]])
      : new Y.Map([['field_id', dateFieldId], ['layout_ty', 4], ['show_table', true]]));
  } else if (layout === 4) {
    settings.set('4', new Y.Map([
      ['display_mode', 1], ['visible_field_ids', []], ['show_cover', true], ['show_icon', true],
      ['card_width', 0], ['show_field_names', true],
    ]));
  } else if (layout === 5) {
    settings.set('5', new Y.Map([
      ['show_cover', true], ['fit_image', false], ['card_size', 1], ['card_width', 0], ['card_preview', 0],
    ]));
  }
  if ([4, 5, 6].includes(layout)) {
    let fieldSettings = view.get('field_settings');
    if (!(fieldSettings instanceof Y.Map)) {
      fieldSettings = new Y.Map();
      view.set('field_settings', fieldSettings);
    }
    orders.forEach((id, index) => {
      const field = fields.get(id);
      const visible = layout === 4 ? index < 3 || field?.get('is_primary') === true : field?.get('is_primary') === true;
      fieldSettings.set(id, new Y.Map([['visibility', visible ? 0 : 2], ['width', 180], ['wrap', false]]));
    });
  }
  view.set('layout_settings', settings);
}

function chooseSourceView(database, sourceViewId) {
  const views = database.get('views');
  if (!(views instanceof Y.Map)) conflict('Database views are unavailable.', 'DATABASE_STATE_INVALID');
  if (sourceViewId) {
    const source = views.get(sourceViewId);
    if (source instanceof Y.Map && source.get('database_id') === database.get('id') && source.get('field_orders') instanceof Y.Array) return source;
    conflict('The selected source database view is unavailable.', 'DATABASE_VIEW_NOT_FOUND');
  }
  const inlineId = database.get('metas')?.get('iid');
  const inline = typeof inlineId === 'string' ? views.get(inlineId) : undefined;
  if (inline instanceof Y.Map && inline.get('field_orders') instanceof Y.Array) return inline;
  const candidate = [...views.values()].find((view) => view instanceof Y.Map && view.get('field_orders') instanceof Y.Array);
  if (candidate) return candidate;
  conflict('The database has no view to clone.', 'DATABASE_VIEW_NOT_FOUND');
}

function resolveInsertionIndex(siblings, position) {
  if (position.kind === 'start') return 0;
  if (position.kind === 'index') return Math.min(position.index, siblings.length);
  if (position.kind === 'after') {
    const index = siblings.findIndex((sibling) => sibling.view_id === position.view_id);
    if (index < 0) conflict('The requested sibling is no longer available.', 'DATABASE_VIEW_CREATION_CONFLICT');
    return index + 1;
  }
  return siblings.length;
}

async function insertDatabaseViewPages(client, workspaceId, userId, request) {
  const { rows: siblings } = await client.query(
    `SELECT view_id FROM hambaft_core.pages
      WHERE workspace_id = $1 AND parent_view_id = $2 AND deleted_at IS NULL
      ORDER BY position, created_at, view_id FOR UPDATE`,
    [workspaceId, request.view.parent_view_id]
  );
  const insertionIndex = resolveInsertionIndex(siblings, request.position);
  const newIds = [request.view.view_id, ...(request.view.responses_view_id ? [request.view.responses_view_id] : [])];
  const orderedIds = siblings.map((row) => row.view_id);
  orderedIds.splice(insertionIndex, 0, ...newIds);
  for (let index = 0; index < orderedIds.length; index += 1) {
    const viewId = orderedIds[index];
    if (newIds.includes(viewId)) continue;
    await client.query('UPDATE hambaft_core.pages SET position = $3 WHERE workspace_id = $1 AND view_id = $2',
      [workspaceId, viewId, index * 100]);
  }
  const extra = { ...(request.extra ?? {}), database_id: request.view.database_id, embedded: request.view.embedded };
  await client.query(
    `INSERT INTO hambaft_core.pages
       (view_id, workspace_id, parent_view_id, layout, name, icon, extra, position, created_by, last_edited_by)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $9)`,
    [request.view.view_id, workspaceId, request.view.parent_view_id, FOLDER_LAYOUTS[request.view.layout], request.view.name,
      request.icon == null ? null : JSON.stringify(request.icon), JSON.stringify(extra), insertionIndex * 100, userId]
  );
  if (request.view.responses_view_id) {
    await client.query(
      `INSERT INTO hambaft_core.pages
         (view_id, workspace_id, parent_view_id, layout, name, extra, position, created_by, last_edited_by)
       VALUES ($1, $2, $3, 1, 'Responses', $4::jsonb, $5, $6, $6)`,
      [request.view.responses_view_id, workspaceId, request.view.parent_view_id,
        JSON.stringify({ database_id: request.view.database_id, embedded: request.view.embedded }), insertionIndex * 100 + 1, userId]
    );
  }
}

export async function createAtomicDatabaseView(client, { workspaceId, userId, request }) {
  if (request.database_restore_id !== NIL_UUID) {
    conflict('Database restore generations are not supported by this backend yet.', 'DATABASE_RESTORE_UNSUPPORTED');
  }
  const { rows: inserted } = await client.query(
    `INSERT INTO hambaft_core.atomic_creation_requests (workspace_id, request_id, user_id, request_body)
     VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT (workspace_id, request_id) DO NOTHING RETURNING request_id`,
    [workspaceId, request.request_id, userId, JSON.stringify(request)]
  );
  const { rows: journalRows } = await client.query(
    `SELECT request_body = $3::jsonb AS same_request, user_id = $4::uuid AS same_user, receipt
       FROM hambaft_core.atomic_creation_requests WHERE workspace_id = $1 AND request_id = $2 FOR UPDATE`,
    [workspaceId, request.request_id, JSON.stringify(request), userId]
  );
  const journal = journalRows[0];
  if (!journal?.same_request || !journal.same_user) conflict('This request id was used for a different operation.');
  if (!inserted[0]) {
    if (!journal.receipt) conflict('The original request is incomplete.');
    return { ...journal.receipt, outcome: 'already_applied' };
  }
  const ids = [request.view.view_id, ...(request.view.responses_view_id ? [request.view.responses_view_id] : [])];
  const collision = await client.query(
    `SELECT 1 FROM hambaft_core.pages WHERE view_id = ANY($1::uuid[])
     UNION ALL SELECT 1 FROM hambaft_core.spaces WHERE space_id = ANY($1::uuid[])
     UNION ALL SELECT 1 FROM hambaft_core.workspaces WHERE workspace_id = ANY($1::uuid[])
     UNION ALL SELECT 1 FROM hambaft_core.database_collaborations WHERE database_id = ANY($1::uuid[])
     UNION ALL SELECT 1 FROM hambaft_core.database_collaboration_rows WHERE row_id = ANY($1::uuid[])
     UNION ALL SELECT 1 FROM hambaft_core.database_row_collaborations WHERE row_id = ANY($1::uuid[])
     LIMIT 1`, [ids]
  );
  if (collision.rows.length) conflict('A requested database view identity already exists.');
  const { rows } = await client.query(
    `SELECT doc_state, collab_version FROM hambaft_core.database_collaborations
      WHERE workspace_id = $1 AND database_id = $2 FOR UPDATE`,
    [workspaceId, request.view.database_id]
  );
  if (!rows[0]) conflict('The database state is unavailable.', 'DATABASE_NOT_FOUND');
  const databaseDoc = new Y.Doc({ guid: request.view.database_id });
  try {
    Y.applyUpdate(databaseDoc, rows[0].doc_state);
    if (databaseDoc.store.pendingStructs || databaseDoc.store.pendingDs) conflict('The database state is incomplete.', 'DATABASE_STATE_INVALID');
    const database = databaseDoc.getMap('data').get('database');
    if (!(database instanceof Y.Map) || database.get('id') !== request.view.database_id) conflict('The database identity changed.', 'DATABASE_STATE_INVALID');
    const source = chooseSourceView(database, request.view.source_view_id);
    const views = database.get('views');
    if (!(views instanceof Y.Map)) conflict('Database views are unavailable.', 'DATABASE_STATE_INVALID');
    const beforeVector = Y.encodeStateVector(databaseDoc);
    const view = cloneView(source);
    views.set(request.view.view_id, view);
    view.set('id', request.view.view_id);
    view.set('database_id', request.view.database_id);
    view.set('name', request.view.name);
    view.set('layout', request.view.layout);
    view.set('created_at', Date.now());
    view.set('modified_at', Date.now());
    view.set('is_inline', false);
    view.set('embedded', request.view.embedded);
    if (request.view.layout !== 1 && request.view.layout !== 7) view.set('groups', new Y.Array());
    initializeViewLayout(database, view, request.view.layout, request.view.timezone_id);
    const viewIds = [request.view.view_id];
    if (request.view.responses_view_id) {
      const responses = cloneView(source);
      views.set(request.view.responses_view_id, responses);
      responses.set('id', request.view.responses_view_id);
      responses.set('database_id', request.view.database_id);
      responses.set('name', 'Responses');
      responses.set('layout', 0);
      responses.set('created_at', Date.now());
      responses.set('modified_at', Date.now());
      responses.set('is_inline', false);
      responses.set('embedded', false);
      responses.set('filters', new Y.Array());
      responses.set('groups', new Y.Array());
      responses.set('sorts', new Y.Array());
      responses.set('layout_settings', new Y.Map());
      viewIds.push(request.view.responses_view_id);
    }
    await insertDatabaseViewPages(client, workspaceId, userId, request);
    const fullState = Y.encodeStateAsUpdate(databaseDoc);
    const delta = Y.encodeStateAsUpdate(databaseDoc, beforeVector);
    await client.query(
      `UPDATE hambaft_core.database_collaborations
          SET doc_state = $3, revision = revision + 1, updated_at = now()
        WHERE workspace_id = $1 AND database_id = $2`,
      [workspaceId, request.view.database_id, Buffer.from(fullState)]
    );
    const receipt = {
      request_id: request.request_id,
      outcome: 'applied',
      result: {
        view_id: request.view.view_id,
        view_ids: viewIds,
        database_id: request.view.database_id,
        database_restore_id: NIL_UUID,
        database_version: null,
        database_update_v1: Buffer.from(delta).toString('base64'),
        update_batch_id: randomUUID(),
      },
    };
    await client.query(
      `UPDATE hambaft_core.atomic_creation_requests SET receipt = $3::jsonb
        WHERE workspace_id = $1 AND request_id = $2`,
      [workspaceId, request.request_id, JSON.stringify(receipt)]
    );
    return receipt;
  } finally {
    databaseDoc.destroy();
  }
}
