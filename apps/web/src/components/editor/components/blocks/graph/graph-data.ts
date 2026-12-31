import * as Y from 'yjs';

import { FieldType, TimelineDependencyDirection } from '@/application/database-yjs/database.type';
import { parseRelationTypeOption } from '@/application/database-yjs/fields/relation/parse';
import { TIMELINE_LAYOUT_KEY } from '@/application/database-yjs/timeline-layout';
import {
  RowId,
  YDatabase,
  YDatabaseField,
  YDatabaseView,
  YDoc,
  YjsDatabaseKey,
  YjsEditorKey,
} from '@/application/types';
import { WorkspaceDatabaseWithViews, WorkspaceDatabaseViewItem } from '@/application/services/services.type';
import { APIResponse, executeAPIRequest, getAxios } from '@/application/services/js-services/http/core';

export const GRAPH_MAX_RECORDS = 350;
export const GRAPH_MAX_EDGES = 1200;
export const GRAPH_MAX_DATABASES = 8;
const ROW_DETAIL_BATCH_SIZE = 200;

export type GraphEdgeType = 'contains' | 'relation' | 'backlink' | 'dependency';
export type GraphNodeType = 'database' | 'record';

export interface GraphField {
  id: string;
  name: string;
  type: FieldType;
  primary: boolean;
  relationDatabaseId?: string;
  isTwoWay?: boolean;
  reciprocalFieldId?: string;
}

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  title: string;
  databaseId: string;
  viewId: string;
  rowId?: RowId;
  depth: number;
  values: Record<string, string | number | boolean>;
  fieldNames: Record<string, string>;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  type: GraphEdgeType;
  fieldId?: string;
  label?: string;
}

export interface GraphModel {
  nodes: GraphNode[];
  edges: GraphEdge[];
  fields: GraphField[];
  truncated: boolean;
}

interface RowDetail {
  id: string;
  cells?: Record<string, unknown>;
}

interface DatabaseSnapshot {
  databaseId: string;
  view: WorkspaceDatabaseViewItem;
  title: string;
  fields: GraphField[];
  rowsByView: Map<string, string[]>;
  viewByRow: Map<string, string>;
  allRowIds: Set<string>;
  dependencySettings: Map<string, TimelineDependencyDirection>;
}

interface FrontierItem {
  databaseId: string;
  rowId: string;
  depth: number;
}

export interface BuildGraphModelOptions {
  workspaceId: string;
  source: WorkspaceDatabaseWithViews;
  sourceViewId: string;
  depth: number;
  databases: WorkspaceDatabaseWithViews[];
  loadDatabase: (databaseId: string, viewId: string) => Promise<YDoc>;
  untitled: string;
}

function mapValue(value: unknown, key: string): unknown {
  if (value instanceof Y.Map) return value.get(key);
  if (value && typeof value === 'object' && !Array.isArray(value)) return (value as Record<string, unknown>)[key];
  return undefined;
}

function viewItem(
  database: WorkspaceDatabaseWithViews,
  preferredViewId?: string
): WorkspaceDatabaseViewItem | undefined {
  return (
    database.views.find((view) => view.view_id === preferredViewId) ??
    database.views.find((view) => !view.is_container && !view.embedded) ??
    database.views.find((view) => !view.is_container) ??
    database.views[0]
  );
}

function safeRowIds(view: YDatabaseView | undefined): string[] {
  const orders = view?.get(YjsDatabaseKey.row_orders);

  if (!(orders instanceof Y.Array)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];

  for (const order of orders.toArray()) {
    const id = mapValue(order, 'id');

    if (typeof id !== 'string' || mapValue(order, 'is_deleted') === true || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }

  return ids;
}

function databaseSnapshot(doc: YDoc, databaseId: string, view: WorkspaceDatabaseViewItem): DatabaseSnapshot {
  const database = doc.getMap(YjsEditorKey.data_section).get(YjsEditorKey.database) as YDatabase | undefined;

  if (!(database instanceof Y.Map)) throw new Error('Database metadata is unavailable');
  const fieldsMap = database.get(YjsDatabaseKey.fields);
  const fields: GraphField[] =
    fieldsMap instanceof Y.Map
      ? [...fieldsMap.entries()].flatMap(([fieldId, raw]) => {
          if (!(raw instanceof Y.Map)) return [];
          const type = Number(raw.get(YjsDatabaseKey.type));

          if (!Number.isInteger(type) || type < FieldType.RichText || type > FieldType.Formula) return [];
          const relation = type === FieldType.Relation ? parseRelationTypeOption(raw as YDatabaseField) : undefined;

          return [
            {
              id: String(raw.get(YjsDatabaseKey.id) ?? fieldId),
              name: String(raw.get(YjsDatabaseKey.name) ?? ''),
              type: type as FieldType,
              primary: raw.get(YjsDatabaseKey.is_primary) === true,
              ...(relation?.database_id ? { relationDatabaseId: relation.database_id } : {}),
              ...(relation?.is_two_way ? { isTwoWay: true } : {}),
              ...(relation?.reciprocal_field_id ? { reciprocalFieldId: relation.reciprocal_field_id } : {}),
            },
          ];
        })
      : [];

  const views = database.get(YjsDatabaseKey.views);
  const rowsByView = new Map<string, string[]>();
  const viewByRow = new Map<string, string>();
  const allRowIds = new Set<string>();
  const dependencySettings = new Map<string, TimelineDependencyDirection>();

  if (views instanceof Y.Map) {
    for (const [viewId, rawView] of views.entries()) {
      if (!(rawView instanceof Y.Map)) continue;
      const ids = safeRowIds(rawView as YDatabaseView);

      rowsByView.set(viewId, ids);
      ids.forEach((id) => {
        allRowIds.add(id);
        if (!viewByRow.has(id)) viewByRow.set(id, viewId);
      });
      const setting = (rawView.get(YjsDatabaseKey.layout_settings) as Y.Map<unknown> | undefined)?.get(
        TIMELINE_LAYOUT_KEY
      );
      const dependencyFieldId = setting instanceof Y.Map ? setting.get('dependency_field_id') : undefined;
      const dependencyDirection = setting instanceof Y.Map ? setting.get('dependency_direction') : undefined;

      if (typeof dependencyFieldId === 'string' && dependencyFieldId) {
        dependencySettings.set(
          dependencyFieldId,
          Number(dependencyDirection) === TimelineDependencyDirection.Blocking
            ? TimelineDependencyDirection.Blocking
            : TimelineDependencyDirection.BlockedBy
        );
      }
    }
  }

  return {
    databaseId,
    view,
    title: view.name || databaseId,
    fields,
    rowsByView,
    viewByRow,
    allRowIds,
    dependencySettings,
  };
}

function cellData(cells: Record<string, unknown> | undefined, fieldId: string): unknown {
  return mapValue(cells?.[fieldId], 'data');
}

function scalarValue(value: unknown): string | number | boolean | undefined {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    const items = value.filter(
      (item): item is string | number | boolean =>
        typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean'
    );

    return items.join(', ');
  }

  return undefined;
}

function relationIds(value: unknown): string[] {
  if (Array.isArray(value))
    return [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);

    return Array.isArray(parsed) ? relationIds(parsed) : [];
  } catch {
    return value.trimStart().startsWith('[')
      ? []
      : [
          ...new Set(
            value
              .split(',')
              .map((id) => id.trim())
              .filter(Boolean)
          ),
        ];
  }
}

async function fetchRowDetails(workspaceId: string, databaseId: string, rowIds: string[]): Promise<RowDetail[]> {
  const results: RowDetail[] = [];

  for (let offset = 0; offset < rowIds.length; offset += ROW_DETAIL_BATCH_SIZE) {
    const ids = rowIds.slice(offset, offset + ROW_DETAIL_BATCH_SIZE);
    const url = `/api/workspace/${workspaceId}/database/${databaseId}/row/detail`;
    const rows = await executeAPIRequest<RowDetail[]>(
      () => getAxios()?.get<APIResponse<RowDetail[]>>(url, { params: { ids: ids.join(','), with_doc: false } }),
      { suppressResponseDataLogging: true }
    );

    results.push(...rows.filter((row) => ids.includes(row.id) && row.cells && typeof row.cells === 'object'));
  }

  return results;
}

function recordNode(snapshot: DatabaseSnapshot, row: RowDetail, depth: number, untitled: string): GraphNode {
  const primary =
    snapshot.fields.find((field) => field.primary) ?? snapshot.fields.find((field) => field.type === FieldType.RichText);
  const titleValue = primary ? scalarValue(cellData(row.cells, primary.id)) : undefined;
  const values: Record<string, string | number | boolean> = {};

  for (const field of snapshot.fields) {
    if (field.type === FieldType.Relation) continue;
    let value = scalarValue(cellData(row.cells, field.id));

    if (field.type === FieldType.Number && typeof value === 'string' && value.trim()) {
      const numericValue = Number(value);

      if (Number.isFinite(numericValue)) value = numericValue;
    }

    if (value !== undefined) values[field.id] = value;
  }

  const rowId = row.id;

  return {
    id: `record:${snapshot.databaseId}:${rowId}`,
    type: 'record',
    title: typeof titleValue === 'string' && titleValue.trim() ? titleValue.trim() : untitled,
    databaseId: snapshot.databaseId,
    viewId: snapshot.rowsByView.get(snapshot.view.view_id)?.includes(rowId)
      ? snapshot.view.view_id
      : snapshot.viewByRow.get(rowId) ?? snapshot.view.view_id,
    rowId,
    depth,
    values,
    fieldNames: Object.fromEntries(snapshot.fields.map((field) => [field.id, field.name])),
  };
}

function makeEdge(from: string, to: string, type: GraphEdgeType, field?: GraphField): GraphEdge {
  return { id: `${from}|${to}|${type}|${field?.id ?? ''}`, from, to, type, fieldId: field?.id, label: field?.name };
}

export async function buildGraphModel(options: BuildGraphModelOptions): Promise<GraphModel> {
  const { workspaceId, source, sourceViewId, depth, databases, loadDatabase, untitled } = options;
  const catalogById = new Map(databases.map((database) => [database.database_id, database]));
  const snapshots = new Map<string, DatabaseSnapshot>();
  const sourceView = viewItem(source, sourceViewId);

  if (!sourceView) throw new Error('Source view is unavailable');

  const loadSnapshot = async (databaseId: string, preferredViewId?: string): Promise<DatabaseSnapshot> => {
    const existing = snapshots.get(databaseId);

    if (existing && (!preferredViewId || existing.view.view_id === preferredViewId)) return existing;
    const catalogEntry = catalogById.get(databaseId);
    const view = catalogEntry ? viewItem(catalogEntry, preferredViewId) : undefined;

    if (!catalogEntry || !view) throw new Error('Database is unavailable');
    const doc = await loadDatabase(databaseId, view.view_id);
    const snapshot = databaseSnapshot(doc, databaseId, view);

    snapshots.set(databaseId, snapshot);
    return snapshot;
  };

  const first = await loadSnapshot(source.database_id, sourceView.view_id);
  const sourceRowIds = first.rowsByView.get(sourceView.view_id) ?? [];
  const modelNodes = new Map<string, GraphNode>();
  const modelEdges = new Map<string, GraphEdge>();
  const processed = new Set<string>();
  let truncated = sourceRowIds.length > GRAPH_MAX_RECORDS;
  let recordCount = 0;
  const sourceDatabaseNode: GraphNode = {
    id: `database:${first.databaseId}`,
    type: 'database',
    title: first.title,
    databaseId: first.databaseId,
    viewId: first.view.view_id,
    depth: 0,
    values: {},
    fieldNames: {},
  };

  modelNodes.set(sourceDatabaseNode.id, sourceDatabaseNode);
  const addEdge = (edge: GraphEdge) => {
    if (modelEdges.has(edge.id)) return;
    if (modelEdges.size >= GRAPH_MAX_EDGES) {
      truncated = true;
      return;
    }
    modelEdges.set(edge.id, edge);
  };

  let frontier: FrontierItem[] = sourceRowIds.slice(0, GRAPH_MAX_RECORDS).map((rowId) => ({
    databaseId: first.databaseId,
    rowId,
    depth: 0,
  }));
  const maxDepth = Math.max(0, Math.min(3, Math.trunc(depth)));

  while (frontier.length && recordCount < GRAPH_MAX_RECORDS) {
    const current = frontier.filter((item) => {
      const key = `${item.databaseId}:${item.rowId}`;

      if (processed.has(key)) return false;
      processed.add(key);
      return true;
    });

    if (!current.length) break;
    const grouped = new Map<string, FrontierItem[]>();

    current.forEach((item) => grouped.set(item.databaseId, [...(grouped.get(item.databaseId) ?? []), item]));
    const next: FrontierItem[] = [];
    const nextIds = new Set<string>();

    for (const [databaseId, items] of grouped) {
      if (recordCount >= GRAPH_MAX_RECORDS) {
        truncated = true;
        break;
      }
      const databaseNodeId = `database:${databaseId}`;
      const databaseCount = [...modelNodes.values()].filter((node) => node.type === 'database').length;

      if (!modelNodes.has(databaseNodeId) && databaseCount >= GRAPH_MAX_DATABASES) {
        truncated = true;
        continue;
      }

      let snapshot: DatabaseSnapshot;

      try {
        snapshot = await loadSnapshot(databaseId);
      } catch {
        // A related database can be present in a stored relation while the
        // current user no longer has access. Omit it and its edges entirely.
        if (databaseId === source.database_id) throw new Error('Source database access was denied');
        continue;
      }

      let allowed = items.filter((item) => snapshot.allRowIds.has(item.rowId));

      if (!allowed.length) continue;
      const remaining = GRAPH_MAX_RECORDS - recordCount;

      if (allowed.length > remaining) {
        allowed = allowed.slice(0, remaining);
        truncated = true;
      }
      const details = await fetchRowDetails(
        workspaceId,
        databaseId,
        allowed.map((item) => item.rowId)
      );
      const detailById = new Map(details.map((detail) => [detail.id, detail]));
      recordCount += details.length;

      for (const item of allowed) {
        const detail = detailById.get(item.rowId);

        if (!detail) continue;
        const node = recordNode(snapshot, detail, item.depth, untitled);

        if (!modelNodes.has(node.id) && modelNodes.size >= GRAPH_MAX_RECORDS + 8) {
          truncated = true;
          continue;
        }

        if (!modelNodes.has(`database:${databaseId}`)) {
          modelNodes.set(`database:${databaseId}`, {
            id: `database:${databaseId}`,
            type: 'database',
            title: snapshot.title,
            databaseId,
            viewId: snapshot.view.view_id,
            depth: item.depth,
            values: {},
            fieldNames: {},
          });
        }

        modelNodes.set(node.id, modelNodes.get(node.id) ?? node);
        addEdge(makeEdge(databaseNodeId, node.id, 'contains'));

        for (const field of snapshot.fields) {
          if (field.type !== FieldType.Relation || !field.relationDatabaseId) continue;
          const targets = relationIds(cellData(detail.cells, field.id));

          if (!targets.length) continue;
          const targetCatalog = catalogById.get(field.relationDatabaseId);
          const targetView = targetCatalog ? viewItem(targetCatalog) : undefined;

          if (!targetCatalog || !targetView) continue;
          const remainingEdges = GRAPH_MAX_EDGES - modelEdges.size;
          const boundedTargets = targets.slice(0, remainingEdges);

          if (boundedTargets.length < targets.length) truncated = true;
          for (const targetRowId of boundedTargets) {
            const from = `record:${databaseId}:${item.rowId}`;
            const to = `record:${field.relationDatabaseId}:${targetRowId}`;
            const isDependency = snapshot.dependencySettings.has(field.id);
            const relationSnapshot = snapshots.get(field.relationDatabaseId);
            const reciprocalField =
              field.isTwoWay && field.reciprocalFieldId
                ? relationSnapshot?.fields.find((candidate) => candidate.id === field.reciprocalFieldId)
                : undefined;
            const isVerifiedBacklink = Boolean(
              reciprocalField?.isTwoWay &&
                reciprocalField.relationDatabaseId === databaseId &&
                reciprocalField.reciprocalFieldId === field.id
            );
            const relationType: GraphEdgeType = isDependency
              ? 'dependency'
              : isVerifiedBacklink
              ? 'backlink'
              : 'relation';
            const dependencyDirection = snapshot.dependencySettings.get(field.id);

            if (isDependency && dependencyDirection === TimelineDependencyDirection.BlockedBy)
              addEdge(makeEdge(to, from, 'dependency', field));
            else addEdge(makeEdge(from, to, relationType, field));

            if (item.depth < maxDepth) {
              const key = `${field.relationDatabaseId}:${targetRowId}`;
              const remainingFrontier = GRAPH_MAX_RECORDS - recordCount;

              if (!processed.has(key) && !nextIds.has(key) && next.length < remainingFrontier) {
                nextIds.add(key);
                next.push({ databaseId: field.relationDatabaseId, rowId: targetRowId, depth: item.depth + 1 });
              } else if (!processed.has(key) && !nextIds.has(key)) {
                truncated = true;
              }
            }
          }
        }
      }
    }

    frontier = next;
  }

  if (frontier.length) truncated = true;
  const allNodes = [...modelNodes.values()];
  const nodeIds = new Set(allNodes.map((node) => node.id));
  const edges = [...modelEdges.values()].filter((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to));

  return {
    nodes: allNodes,
    edges,
    fields: first.fields,
    truncated,
  };
}
