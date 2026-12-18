import { getStoredCellFieldType } from '@/application/database-yjs/cell.field-type';
import { parseYDatabaseCellToCell } from '@/application/database-yjs/cell.parse';
import { FieldType } from '@/application/database-yjs/database.type';
import { type InvoiceLineItemSchemaIds } from '@/application/database-yjs/invoice-line-item-schema';
import { getLiveDatabaseRowIds } from '@/application/database-yjs/relation/row-orders';
import { waitForDatabaseRowHydration } from '@/application/database-yjs/row.hydration';
import { getRowKey } from '@/application/database-yjs/row_meta';
import { AccessLevel, type LoadView, type LoadViewMeta, type YDatabase, type YDatabaseField, type YDatabaseRow, type YDoc, YjsDatabaseKey as K, YjsEditorKey as E } from '@/application/types';

const MAPPING_KEY = 'hambaftInvoiceCatalogMappingV1';
const SNAPSHOT_KEY = 'hambaftInvoiceCatalogSnapshotV1';

export type InvoiceCatalogKey = 'description' | 'unit' | 'unitPrice';
export type InvoiceCatalogSelection = Partial<Record<InvoiceCatalogKey, string>>;
const keys: InvoiceCatalogKey[] = ['description', 'unit', 'unitPrice'];
const fieldType = (key: InvoiceCatalogKey) => key === 'unitPrice' ? FieldType.Number : FieldType.RichText;

interface CatalogMapping {
  version: 1;
  databaseId: string;
  fields: Partial<Record<InvoiceCatalogKey, { source: string; target: string }>>;
}

interface CatalogSnapshot {
  version: 1;
  productId: string;
  values: Record<string, string>;
  manual?: string[];
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

export function hasInvoiceCatalogMapping(field?: YDatabaseField): boolean {
  return (field as import('yjs').Map<unknown> | undefined)?.get(MAPPING_KEY) !== undefined;
}

export function readInvoiceCatalogMapping(field?: YDatabaseField): CatalogMapping | undefined {
  const raw = (field as import('yjs').Map<unknown> | undefined)?.get(MAPPING_KEY);

  if (typeof raw !== 'string') return;
  try {
    const mapping = JSON.parse(raw) as CatalogMapping;

    if (mapping.version !== 1 || !validId(mapping.databaseId) || !mapping.fields ||
        typeof mapping.fields !== 'object' || Array.isArray(mapping.fields) ||
        Object.keys(mapping.fields).some((key) => !keys.includes(key as InvoiceCatalogKey))) return;
    const entries = keys.flatMap((key) => mapping.fields[key] ? [mapping.fields[key]!] : []);

    if (!entries.length || entries.some((entry) => !validId(entry.source) || !validId(entry.target)) ||
        new Set(entries.map(({ target }) => target)).size !== entries.length) return;
    return mapping;
  } catch { return; }
}

export function writeInvoiceCatalogMapping(
  productField: YDatabaseField,
  catalog: YDatabase,
  ids: InvoiceLineItemSchemaIds,
  selection: InvoiceCatalogSelection
): void {
  const databaseId = catalog.get(K.id);

  if (!validId(databaseId)) throw new Error('Catalog identity is unavailable');
  const fields: CatalogMapping['fields'] = {};

  for (const key of keys) {
    const source = selection[key];

    if (!source) continue;
    const field = catalog.get(K.fields)?.get(source);

    if (!field || Number(field.get(K.type)) !== fieldType(key)) throw new Error('Catalog field changed');
    fields[key] = { source, target: ids[key] };
  }

  if (!Object.keys(fields).length) return;
  productField.set(MAPPING_KEY, JSON.stringify({ version: 1, databaseId, fields } satisfies CatalogMapping));
}

/** Read raw values only. Formatted currency strings must never become invoice prices. */
export function readInvoiceCatalogValues(mapping: CatalogMapping, catalog: YDatabase, row: YDatabaseRow): Record<string, string> {
  if (catalog.get(K.id) !== mapping.databaseId || row.get(K.database_id) !== mapping.databaseId) {
    throw new Error('Catalog row identity changed');
  }

  const values: Record<string, string> = {};

  for (const key of keys) {
    const entry = mapping.fields[key];

    if (!entry) continue;
    const field = catalog.get(K.fields)?.get(entry.source);
    const cell = row.get(K.cells)?.get(entry.source);

    if (!field || Number(field.get(K.type)) !== fieldType(key)) throw new Error('Catalog field changed');
    if (cell && getStoredCellFieldType(cell, fieldType(key)) !== fieldType(key)) throw new Error('Catalog cell type changed');
    const data = cell ? parseYDatabaseCellToCell(cell, field).data : '';

    if (data === undefined || data === null || data === '') { values[entry.target] = ''; continue; }

    if (typeof data !== 'string' && typeof data !== 'number') throw new Error('Invalid catalog value');
    const value = String(data);

    if (key === 'unitPrice' && (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ||
        !Number.isFinite(Number(value)) || Number(value) < 0)) throw new Error('Invalid catalog price');
    values[entry.target] = value;
  }

  return values;
}

/** Preserve manual edits. On product replacement, refresh only values still owned by the previous copy. */
export function planInvoiceCatalogCopy(
  row: YDatabaseRow, values: Record<string, string>, targetFields: YDatabase, productId: string,
  options?: { resetPriceFieldId: string }
): { writes: Array<{ fieldId: string; type: FieldType; value: string }>; snapshot: CatalogSnapshot } {
  const raw = (row as import('yjs').Map<unknown>).get(SNAPSHOT_KEY);
  let previous: CatalogSnapshot | undefined;

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as CatalogSnapshot;

      if (parsed.version === 1 && validId(parsed.productId) && parsed.values && typeof parsed.values === 'object' &&
          !Array.isArray(parsed.values) && Object.entries(parsed.values).every(([id, value]) => validId(id) && typeof value === 'string') &&
          (parsed.manual === undefined || (Array.isArray(parsed.manual) && parsed.manual.every(validId)))) previous = parsed;
    } catch { /* An unknown snapshot never authorizes overwriting a value. */ }
  }

  const writes: Array<{ fieldId: string; type: FieldType; value: string }> = [];
  const owned: Record<string, string> = options && previous?.productId === productId ? { ...previous.values } : {};
  const manual = new Set((previous?.manual ?? []).filter(validId));

  for (const [fieldId, value] of Object.entries(values)) {
    const field = targetFields.get(K.fields)?.get(fieldId);
    const type = Number(field?.get(K.type)) as FieldType;
    const role = (field as import('yjs').Map<unknown> | undefined)?.get('hambaftInvoiceFieldRoleV1') as InvoiceCatalogKey | undefined;

    if (!field || !role || !keys.includes(role) || type !== fieldType(role)) throw new Error('Invoice field changed');
    const resetPrice = options?.resetPriceFieldId === fieldId;

    if (options && (!resetPrice || role !== 'unitPrice' || !value)) throw new Error('Invoice price is unavailable');
    const cell = row.get(K.cells)?.get(fieldId);
    const current = cell?.get(K.data);
    const currentText = current === undefined || current === null ? '' : String(current);
    // Formatting may be an intentional manual edit even when the text matches.
    const formatted = Boolean(cell?.get(K.rich_text));
    const previousValue = previous?.values[fieldId];
    const changed = formatted || (previousValue !== undefined ? previousValue !== currentText : currentText !== '') || manual.has(fieldId);

    if (!resetPrice && changed) {
      manual.add(fieldId);
      continue;
    }

    manual.delete(fieldId);
    if (currentText !== value) writes.push({ fieldId, type, value });
    owned[fieldId] = value;
  }

  return { writes, snapshot: { version: 1, productId, values: owned, ...(manual.size ? { manual: [...manual] } : {}) } };
}

export function writeInvoiceCatalogSnapshot(row: YDatabaseRow, snapshot: CatalogSnapshot): void {
  (row as import('yjs').Map<unknown>).set(SNAPSHOT_KEY, JSON.stringify(snapshot));
}

/** Authorize both documents before reading a catalog row and recheck after hydration. */
export async function loadInvoiceCatalogValues(args: {
  mapping: CatalogMapping; productId: string; workspaceId: string; sourceViewId: string;
  getViewId: (id: string) => Promise<string | null>; loadView: LoadView; loadViewMeta: LoadViewMeta;
  createRow: (key: string) => Promise<YDoc>; assertCurrent: () => void;
}): Promise<Record<string, string>> {
  const { mapping, workspaceId, assertCurrent } = args;
  const viewId = await args.getViewId(mapping.databaseId);

  assertCurrent();
  if (!viewId) throw new Error('Catalog is unavailable');
  const authorize = async () => {
    const [source, catalog] = await Promise.all([
      args.loadViewMeta(args.sourceViewId, undefined, { authoritative: true }),
      args.loadViewMeta(viewId, undefined, { authoritative: true }),
    ]);

    assertCurrent();
    if (!source || source.view_id !== args.sourceViewId || source.is_locked ||
        (source.workspace_id && source.workspace_id !== workspaceId) ||
        (source.access_level ?? AccessLevel.ReadOnly) < AccessLevel.ReadAndWrite ||
        !catalog || catalog.view_id !== viewId || (catalog.workspace_id && catalog.workspace_id !== workspaceId) ||
        (catalog.access_level ?? 0) < AccessLevel.ReadOnly) throw new Error('Catalog access changed');
  };

  await authorize();
  const doc = await args.loadView(viewId, false, false, { databaseId: mapping.databaseId, databaseMetadataOnly: true, forceFetch: true });

  assertCurrent();
  const database = doc.getMap(E.data_section).get(E.database) as YDatabase | undefined;

  if (database?.get(K.id) !== mapping.databaseId || !getLiveDatabaseRowIds(database)?.includes(args.productId)) {
    throw new Error('Catalog product is unavailable');
  }

  const rowDoc = await args.createRow(getRowKey(doc.guid, args.productId));
  const hydrated = await waitForDatabaseRowHydration(rowDoc);

  assertCurrent();
  await authorize();
  const row = hydrated?.getMap(E.data_section).get(E.database_row) as YDatabaseRow | undefined;

  if (!row || row.get(K.id) !== args.productId || !getLiveDatabaseRowIds(database)?.includes(args.productId)) {
    throw new Error('Catalog product is unavailable');
  }

  return readInvoiceCatalogValues(mapping, database, row);
}
