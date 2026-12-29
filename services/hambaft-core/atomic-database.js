import { randomUUID } from 'node:crypto';
import { v5 as uuidv5 } from 'uuid';
import * as Y from 'yjs';

import { createDefaultRowCollaboration } from './database-row-creation.js';

const GRID_LAYOUT = 0;
const FOLDER_GRID_LAYOUT = 1;
const FOLDER_LAYOUTS = [1, 2, 3, 5, 6, 7, 8, 9, 10];
const DEFAULT_ROW_HEIGHT = 60;
const MAX_REQUEST_BYTES = 32 * 1024;
const ROWLESS_LAYOUTS = new Set([2, 7, 8]);

export class AtomicDatabaseError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AtomicDatabaseError';
    this.status = status;
    this.code = code;
  }
}

function invalid(message) {
  throw new AtomicDatabaseError(400, 'INVALID_REQUEST', message);
}

function conflict(message) {
  throw new AtomicDatabaseError(409, 'RECORD_ALREADY_EXISTS', message);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function assertUuid(value, name) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    invalid(`${name} must be a UUID.`);
  }
}

function assertIcon(icon) {
  if (icon !== undefined && icon !== null && (!isRecord(icon) || !Number.isInteger(icon.ty) || ![0, 1, 2].includes(icon.ty) ||
      typeof icon.value !== 'string' || icon.value.length > 2048)) invalid('icon is invalid.');
}

function normalizePosition(position) {
  if (position === undefined) return { kind: 'end' };
  if (!isRecord(position) || !['start', 'end', 'index', 'after'].includes(position.kind)) invalid('position is invalid.');
  if (position.kind === 'index' && (!Number.isInteger(position.index) || position.index < 0)) invalid('position.index is invalid.');
  if (position.kind === 'after') assertUuid(position.view_id, 'position.view_id');
  return position;
}

export function validateDefaultDatabaseRequest(input) {
  if (!isRecord(input) || input.schema_version !== 'v1') invalid('The database creation request is invalid.');
  assertUuid(input.request_id, 'request_id');
  assertUuid(input.parent_view_id, 'parent_view_id');
  assertUuid(input.container_id, 'container_id');
  if (input.container_id.toLowerCase() === input.parent_view_id.toLowerCase()) invalid('container_id must differ from parent_view_id.');
  if (typeof input.name !== 'string' || input.name.length > 120) invalid('name is invalid.');
  assertIcon(input.icon);
  if (input.extra !== undefined && input.extra !== null && !isRecord(input.extra)) invalid('extra is invalid.');
  if (input.is_favorite !== undefined && typeof input.is_favorite !== 'boolean') invalid('is_favorite is invalid.');

  const database = input.database;
  if (!isRecord(database)) invalid('database is invalid.');
  assertUuid(database.database_id, 'database.database_id');
  assertUuid(database.view_id, 'database.view_id');
  if (database.container_id || database.database_id.toLowerCase() === input.container_id.toLowerCase() ||
      database.database_id.toLowerCase() === input.parent_view_id.toLowerCase() ||
      database.view_id.toLowerCase() === input.container_id.toLowerCase() ||
      database.view_id.toLowerCase() === input.parent_view_id.toLowerCase() ||
      database.view_id.toLowerCase() === database.database_id.toLowerCase()) invalid('Database identities must be distinct.');
  if (typeof database.name !== 'string' || database.name.length < 1 || database.name.length > 120) invalid('database.name is invalid.');
  if (!Number.isInteger(database.layout) || database.layout < 0 || database.layout > 8) {
    throw new AtomicDatabaseError(501, 'DATABASE_LAYOUT_NOT_IMPLEMENTED', 'This default database layout is not available in this backend slice.');
  }
  if (typeof database.embedded !== 'boolean') invalid('database.embedded is invalid.');
  const isForm = database.layout === 7;
  if (isForm !== Boolean(database.responses_view_id)) invalid('Only Form databases require a responses view.');
  if (database.responses_view_id !== null) assertUuid(database.responses_view_id, 'database.responses_view_id');
  const expectedRows = ROWLESS_LAYOUTS.has(database.layout) ? 0 : 3;
  if (!Array.isArray(database.initial_row_ids) || database.initial_row_ids.length !== expectedRows) {
    invalid(`This database layout requires ${expectedRows} initial rows.`);
  }
  database.initial_row_ids.forEach((id, index) => assertUuid(id, `database.initial_row_ids[${index}]`));
  if (new Set(database.initial_row_ids.map((id) => id.toLowerCase())).size !== database.initial_row_ids.length) invalid('Initial row ids must be unique.');
  const identities = [input.parent_view_id, input.container_id, database.database_id, database.view_id,
    ...(database.responses_view_id ? [database.responses_view_id] : []), ...database.initial_row_ids].map((id) => id.toLowerCase());
  if (new Set(identities).size !== identities.length) invalid('Database, page, response, and row identities must be distinct.');
  const needsTimezone = database.layout === 2 || database.layout === 8;
  if (needsTimezone) {
    if (typeof database.timezone_id !== 'string' || database.timezone_id.length < 1 || database.timezone_id.length > 128) {
      invalid('Calendar and Timeline databases require a timezone.');
    }
    try { new Intl.DateTimeFormat('en-US', { timeZone: database.timezone_id }); }
    catch { invalid('database.timezone_id is invalid.'); }
  } else if (database.timezone_id !== null) invalid('This database layout does not use a timezone.');

  const request = {
    ...input,
    request_id: input.request_id.toLowerCase(),
    parent_view_id: input.parent_view_id.toLowerCase(),
    container_id: input.container_id.toLowerCase(),
    position: normalizePosition(input.position),
    database: {
      ...database,
      database_id: database.database_id.toLowerCase(),
      view_id: database.view_id.toLowerCase(),
      responses_view_id: database.responses_view_id?.toLowerCase() ?? null,
      initial_row_ids: database.initial_row_ids.map((id) => id.toLowerCase()),
    },
  };

  if (Buffer.byteLength(JSON.stringify(request), 'utf8') > MAX_REQUEST_BYTES) {
    throw new AtomicDatabaseError(413, 'REQUEST_TOO_LARGE', 'The database creation request is too large.');
  }
  return request;
}

function createView({ databaseId, viewId, name, layout, fieldIds, rowIds, inline, embedded, timestamp, visibility = {} }) {
  const view = new Y.Map();
  const fieldOrders = new Y.Array();
  const rowOrders = new Y.Array();
  const fieldSettings = new Y.Map();

  view.set('id', viewId);
  view.set('database_id', databaseId);
  view.set('name', name);
  view.set('layout', layout);
  view.set('layout_settings', new Y.Map());
  view.set('filters', new Y.Array());
  view.set('groups', new Y.Array());
  view.set('sorts', new Y.Array());
  view.set('field_settings', fieldSettings);
  view.set('field_orders', fieldOrders);
  view.set('row_orders', rowOrders);
  view.set('created_at', timestamp);
  view.set('modified_at', timestamp);
  view.set('is_inline', inline);
  view.set('embedded', embedded);
  view.set('calculations', new Y.Array());

  fieldOrders.push(fieldIds.map((id) => ({ id })));
  rowOrders.push(rowIds.map((id) => ({ id, height: DEFAULT_ROW_HEIGHT })));
  for (const id of fieldIds) {
    fieldSettings.set(id, new Y.Map([['visibility', visibility[id] ?? 0], ['width', 180], ['wrap', false]]));
  }
  return view;
}

function createLayoutSettings(layout, dateFieldId) {
  const settings = new Y.Map();
  if (layout === 1) settings.set('1', new Y.Map([
    ['hide_ungrouped_column', false], ['hide_empty_groups', false], ['collapse_hidden_groups', true],
  ]));
  if (layout === 2) settings.set('2', new Y.Map([
    ['field_id', dateFieldId], ['layout_ty', 0], ['show_week_numbers', true], ['show_weekends', true],
  ]));
  if (layout === 4) settings.set('4', new Y.Map([
    ['display_mode', 1], ['visible_field_ids', []], ['show_cover', true], ['show_icon', true],
    ['card_width', 0], ['show_field_names', true],
  ]));
  if (layout === 5) settings.set('5', new Y.Map([
    ['show_cover', true], ['fit_image', false], ['card_size', 1], ['card_width', 0], ['card_preview', 0],
  ]));
  if (layout === 8) settings.set('8', new Y.Map([
    ['field_id', dateFieldId], ['layout_ty', 4], ['show_table', true],
  ]));
  return settings;
}

function createBoardGroup(fieldId) {
  const columns = new Y.Array();
  const groupedColumns = new Y.Array();
  columns.push([new Y.Map([['id', fieldId], ['visible', true]])]);
  groupedColumns.push([columns]);
  return new Y.Map([
    ['field_id', fieldId], ['id', `g:${randomUUID().slice(0, 6)}`], ['type', 3],
    ['collapsed_group_ids', new Y.Array()], ['content', ''], ['groups', groupedColumns],
  ]);
}

export function createInitialDatabase({ databaseId, viewId, layout, name, embedded, rowIds, responsesViewId = null, timezoneId = null }) {
  const doc = new Y.Doc({ guid: databaseId });
  const database = new Y.Map();
  const fields = new Y.Map();
  const views = new Y.Map();
  const timestamp = Date.now();
  const fieldIds = [randomUUID(), randomUUID(), randomUUID()];
  const dateFieldId = layout === 2 || layout === 8 ? randomUUID() : null;
  if (dateFieldId) fieldIds.push(dateFieldId);
  const inlineId = uuidv5('inline_view_id', databaseId);
  const definitions = [
    { id: fieldIds[0], name: 'Name', ty: 0, is_primary: true },
    { id: fieldIds[1], name: 'Type', ty: 3, is_primary: false },
    { id: fieldIds[2], name: 'Done', ty: 5, is_primary: false },
    ...(dateFieldId ? [{ id: dateFieldId, name: 'Date', ty: 2, is_primary: false }] : []),
  ];

  doc.getMap('data').set('database', database);
  database.set('id', databaseId);
  database.set('fields', fields);
  database.set('views', views);
  database.set('metas', new Y.Map([['iid', inlineId]]));
  for (const definition of definitions) {
    const typeOptions = new Y.Map();
    if (definition.ty === 2) typeOptions.set('2', new Y.Map([
      ['time_format', 1], ['date_format', 3], ['include_time', true], ['timezone_id', timezoneId ?? ''],
    ]));
    fields.set(definition.id, new Y.Map([
      ['id', definition.id],
      ['name', definition.name],
      ['ty', definition.ty],
      ['icon', ''],
      ['is_primary', definition.is_primary],
      ['type_option', typeOptions],
    ]));
  }
  const visibility = {};
  if (layout === 5 || layout === 6) fieldIds.slice(1).forEach((fieldId) => { visibility[fieldId] = 2; });
  if (layout === 4) fieldIds.slice(3).forEach((fieldId) => { visibility[fieldId] = 2; });
  const primary = createView({
    databaseId, viewId, name, layout, fieldIds, rowIds, inline: false, embedded, timestamp, visibility,
  });
  primary.set('layout_settings', createLayoutSettings(layout, dateFieldId));
  if (layout === 1) {
    const groups = new Y.Array();
    groups.push([createBoardGroup(fieldIds[1])]);
    primary.set('groups', groups);
  }
  views.set(viewId, primary);
  if (responsesViewId) {
    views.set(responsesViewId, createView({
      databaseId, viewId: responsesViewId, name: 'Responses', layout: GRID_LAYOUT, fieldIds, rowIds: [],
      inline: false, embedded: false, timestamp,
    }));
  }
  views.set(inlineId, createView({
    databaseId, viewId: inlineId, name, layout: GRID_LAYOUT, fieldIds, rowIds, inline: true, embedded: false, timestamp,
  }));

  const rows = rowIds.map((rowId) => createDefaultRowCollaboration({
    row_id: rowId,
    cells: {},
    height: DEFAULT_ROW_HEIGHT,
    visibility: true,
    presentation: { icon_url: null, cover: null },
  }, databaseId));
  return { databaseDoc: doc, rows };
}

function resolveInsertionIndex(siblings, position) {
  if (position.kind === 'start') return 0;
  if (position.kind === 'index') return Math.min(position.index, siblings.length);
  if (position.kind === 'after') {
    const index = siblings.findIndex((sibling) => sibling.view_id === position.view_id);
    if (index < 0) conflict('The requested sibling is no longer available.');
    return index + 1;
  }
  return siblings.length;
}

async function insertContainerPage(client, workspaceId, userId, request) {
  const { rows: siblings } = await client.query(
    `SELECT view_id FROM hambaft_core.pages
      WHERE workspace_id = $1 AND parent_view_id = $2 AND deleted_at IS NULL
      ORDER BY position, created_at, view_id FOR UPDATE`,
    [workspaceId, request.parent_view_id]
  );
  const insertionIndex = resolveInsertionIndex(siblings, request.position);
  const orderedIds = siblings.map((sibling) => sibling.view_id);
  orderedIds.splice(insertionIndex, 0, request.container_id);
  for (let index = 0; index < orderedIds.length; index += 1) {
    const viewId = orderedIds[index];
    if (viewId === request.container_id) continue;
    await client.query(
      `UPDATE hambaft_core.pages SET position = $3
        WHERE workspace_id = $1 AND view_id = $2`,
      [workspaceId, viewId, index * 100]
    );
  }

  const containerExtra = { ...(request.extra ?? {}), is_database_container: true, database_id: request.database.database_id };
  const container = await client.query(
    `INSERT INTO hambaft_core.pages
       (view_id, workspace_id, parent_view_id, layout, name, icon, extra, position, created_by, last_edited_by)
     VALUES ($1, $2, $3, 0, $4, $5::jsonb, $6::jsonb, $7, $8, $8)
     RETURNING view_id`,
    [request.container_id, workspaceId, request.parent_view_id, request.name,
      request.icon == null ? null : JSON.stringify(request.icon), JSON.stringify(containerExtra), insertionIndex * 100, userId]
  );
  if (!container.rows[0]) conflict('The database container identity already exists.');

  const viewExtra = { database_id: request.database.database_id, embedded: request.database.embedded };
  const view = await client.query(
    `INSERT INTO hambaft_core.pages
       (view_id, workspace_id, parent_view_id, layout, name, extra, position, created_by, last_edited_by)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, 0, $7, $7)
     RETURNING view_id`,
    [request.database.view_id, workspaceId, request.container_id, FOLDER_LAYOUTS[request.database.layout],
      request.database.name, JSON.stringify(viewExtra), userId]
  );
  if (!view.rows[0]) conflict('The database view identity already exists.');

  if (request.database.responses_view_id) {
    const responses = await client.query(
      `INSERT INTO hambaft_core.pages
         (view_id, workspace_id, parent_view_id, layout, name, extra, position, created_by, last_edited_by)
       VALUES ($1, $2, $3, $4, 'Responses', $5::jsonb, 1, $6, $6)
       RETURNING view_id`,
      [request.database.responses_view_id, workspaceId, request.container_id, FOLDER_GRID_LAYOUT,
        JSON.stringify(viewExtra), userId]
    );
    if (!responses.rows[0]) conflict('The Form responses view identity already exists.');
  }

  if (request.is_favorite === true) {
    await client.query(
      `INSERT INTO hambaft_core.page_favorites (user_id, workspace_id, view_id)
       VALUES ($1, $2, $3) ON CONFLICT (user_id, view_id) DO NOTHING`,
      [userId, workspaceId, request.container_id]
    );
  }
}

/** Create the first database graph, rows, Folder pages, and idempotent receipt atomically. */
export async function createAtomicDatabase(client, { workspaceId, userId, request }) {
  const { rows: inserted } = await client.query(
    `INSERT INTO hambaft_core.atomic_creation_requests (workspace_id, request_id, user_id, request_body)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (workspace_id, request_id) DO NOTHING
     RETURNING request_id`,
    [workspaceId, request.request_id, userId, JSON.stringify(request)]
  );
  const { rows: journalRows } = await client.query(
    `SELECT request_body = $3::jsonb AS same_request, user_id = $4::uuid AS same_user, receipt
       FROM hambaft_core.atomic_creation_requests
      WHERE workspace_id = $1 AND request_id = $2 FOR UPDATE`,
    [workspaceId, request.request_id, JSON.stringify(request), userId]
  );
  const journal = journalRows[0];
  if (!journal?.same_request || !journal.same_user) conflict('This request id was used for a different operation.');
  if (!inserted[0]) {
    if (!journal.receipt) conflict('The original request is incomplete.');
    return { ...journal.receipt, outcome: 'already_applied' };
  }

  const identityRows = await client.query(
    `SELECT 1 FROM hambaft_core.pages WHERE view_id = ANY($1::uuid[])
     UNION ALL
     SELECT 1 FROM hambaft_core.spaces WHERE space_id = ANY($1::uuid[])
     UNION ALL
     SELECT 1 FROM hambaft_core.workspaces WHERE workspace_id = ANY($1::uuid[])
     UNION ALL
     SELECT 1 FROM hambaft_core.database_collaborations WHERE database_id = ANY($1::uuid[])
     UNION ALL
     SELECT 1 FROM hambaft_core.workspaces WHERE database_storage_id = ANY($1::uuid[])
     UNION ALL
     SELECT 1 FROM hambaft_core.database_collaboration_rows WHERE row_id = ANY($1::uuid[])
     UNION ALL
     SELECT 1 FROM hambaft_core.database_row_collaborations WHERE row_id = ANY($1::uuid[])
     UNION ALL
     SELECT 1 FROM hambaft_core.pages WHERE extra->>'database_id' = $2
     LIMIT 1`,
    [[request.container_id, request.database.database_id, request.database.view_id,
      ...(request.database.responses_view_id ? [request.database.responses_view_id] : []), ...request.database.initial_row_ids], request.database.database_id]
  );
  if (identityRows.rows.length) conflict('A requested database, page, or row identity already exists.');

  const { databaseDoc, rows } = createInitialDatabase({
    databaseId: request.database.database_id,
    viewId: request.database.view_id,
    layout: request.database.layout,
    name: request.database.name,
    embedded: request.database.embedded,
    rowIds: request.database.initial_row_ids,
    responsesViewId: request.database.responses_view_id,
    timezoneId: request.database.timezone_id,
  });
  try {
    await insertContainerPage(client, workspaceId, userId, request);
    await client.query(
      `INSERT INTO hambaft_core.database_collaborations (workspace_id, database_id, doc_state)
       VALUES ($1, $2, $3)`,
      [workspaceId, request.database.database_id, Buffer.from(Y.encodeStateAsUpdate(databaseDoc))]
    );
    for (const rowId of request.database.initial_row_ids) {
      await client.query(
        `INSERT INTO hambaft_core.database_collaboration_rows (workspace_id, database_id, row_id)
         VALUES ($1, $2, $3)`,
        [workspaceId, request.database.database_id, rowId]
      );
    }
    for (const row of rows) {
      await client.query(
        `INSERT INTO hambaft_core.database_row_collaborations (workspace_id, database_id, row_id, doc_state)
         VALUES ($1, $2, $3, $4)`,
        [workspaceId, request.database.database_id, row.guid, Buffer.from(Y.encodeStateAsUpdate(row))]
      );
    }

    const receipt = {
      request_id: request.request_id,
      outcome: 'applied',
      result: { view_id: request.container_id, database_id: request.database.database_id },
    };
    await client.query(
      `UPDATE hambaft_core.atomic_creation_requests SET receipt = $3::jsonb
        WHERE workspace_id = $1 AND request_id = $2`,
      [workspaceId, request.request_id, JSON.stringify(receipt)]
    );
    return receipt;
  } finally {
    databaseDoc.destroy();
    rows.forEach((row) => row.destroy());
  }
}
