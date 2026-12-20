import { useCallback, useRef } from 'react';
import * as Y from 'yjs';

import { readButtonActions, type TemplateButtonData } from '@/components/editor/components/blocks/interactive/button-data';
import { type YDatabaseField, type YDatabaseFieldTypeOption, type YMapFieldTypeOption, YjsDatabaseKey as K } from '@/application/types';

import { useDatabase, useDatabaseContext, useSharedRoot } from './context';
import { FieldType } from './database.type';
import { getTypeOptions } from './fields/type_option';
import { executeDatabaseOperations } from './history';

// Rich text is the wire-compatible field type. Its type options carry the
// versioned configuration so older clients can still read the database.
export const BUTTON_PROPERTY_KEY = 'hambaftButtonV1';

export function readButtonProperty(field?: YDatabaseField): TemplateButtonData | undefined {
  if (!field || Number(field.get(K.type)) !== FieldType.RichText || field.get(K.is_primary)) return;
  const raw = getTypeOptions(field, FieldType.RichText)?.get(BUTTON_PROPERTY_KEY);

  if (typeof raw !== 'string' || raw.length > 200000) return;
  try {
    const data: unknown = JSON.parse(raw);

    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    const value = data as TemplateButtonData;
    if (typeof value.label !== 'string' || value.label.length > 120 || !Array.isArray(value.actions)) return;
    return { label: value.label, icon: typeof value.icon === 'string' ? value.icon : undefined, actions: readButtonActions(value) };
  } catch { return; }
}

export function writeButtonProperty(field: YDatabaseField, data?: TemplateButtonData): void {
  if (data && (Number(field.get(K.type)) !== FieldType.RichText || field.get(K.is_primary))) {
    throw new Error('invalidAction');
  }
  let options = field.get(K.type_option);
  let option = getTypeOptions(field, FieldType.RichText);

  if (!data) { option?.delete(BUTTON_PROPERTY_KEY); return; }
  const raw = JSON.stringify({ label: data.label?.slice(0, 120) || '', icon: data.icon || 'pointer', actions: readButtonActions(data) });

  if (raw.length > 200000) throw new Error('invalidAction');
  if (!options) { options = new Y.Map() as YDatabaseFieldTypeOption; field.set(K.type_option, options); }
  if (!option) { option = new Y.Map() as YMapFieldTypeOption; options.set(String(FieldType.RichText), option); }
  option.set(BUTTON_PROPERTY_KEY, raw);
}

export function useSetButtonProperty() {
  const database = useDatabase();
  const root = useSharedRoot();
  const context = useDatabaseContext();
  const current = useRef({ database, root, context });

  current.current = { database, root, context };
  return useCallback((fieldId: string, data?: TemplateButtonData) => {
    const { database: live, root: liveRoot, context: ctx } = current.current;
    if (ctx.readOnly || ctx.canWrite === false || ctx.dataSource) throw new Error('changed');
    const field = live?.get(K.fields)?.get(fieldId);

    if (!field || field.get(K.is_primary)) throw new Error('changed');
    executeDatabaseOperations(liveRoot, [() => writeButtonProperty(field, data)], 'buttonProperty');
  }, []);
}
