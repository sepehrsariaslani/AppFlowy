import * as Y from 'yjs';

import { type YDatabaseField, YjsDatabaseKey as K } from '@/application/types';

import { BUTTON_PROPERTY_KEY, readButtonProperty, writeButtonProperty } from '../button-property';
import { FieldType } from '../database.type';
import { getTypeOptions } from '../fields/type_option';

it('persists button settings through Yjs and clears them without changing the wire type', () => {
  const source = new Y.Doc(), replica = new Y.Doc();
  const field = source.getMap('field') as YDatabaseField;

  try {
    field.set(K.type, FieldType.RichText);
    writeButtonProperty(field, { label: 'ثبت', actions: [{ type: 'edit_current_row', cells_json: '{"status":"done"}' }] });
    Y.applyUpdate(replica, Y.encodeStateAsUpdate(source));
    const copy = replica.getMap('field') as YDatabaseField;

    expect(readButtonProperty(copy)).toMatchObject({ label: 'ثبت', actions: [{ type: 'edit_current_row', cells_json: '{"status":"done"}' }] });
    expect(Number(copy.get(K.type))).toBe(FieldType.RichText);
    writeButtonProperty(field);
    expect(readButtonProperty(field)).toBeUndefined();
    expect(getTypeOptions(field, FieldType.RichText)?.has(BUTTON_PROPERTY_KEY)).toBe(false);
    expect(readButtonProperty(copy)).toBeDefined();
  } finally { source.destroy(); replica.destroy(); }
});

it('rejects primary and non-text fields and ignores malformed metadata', () => {
  const doc = new Y.Doc(), field = doc.getMap('field') as YDatabaseField;

  try {
    field.set(K.type, FieldType.Number);
    expect(() => writeButtonProperty(field, { label: 'ثبت', actions: [] })).toThrow();
    field.set(K.type, FieldType.RichText);
    field.set(K.is_primary, true);
    expect(() => writeButtonProperty(field, { label: 'ثبت', actions: [] })).toThrow();
    field.set(K.is_primary, false);
    writeButtonProperty(field, { label: 'ثبت', actions: [] });
    getTypeOptions(field, FieldType.RichText)?.set(BUTTON_PROPERTY_KEY, '{bad');
    expect(readButtonProperty(field)).toBeUndefined();
  } finally { doc.destroy(); }
});
