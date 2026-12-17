import * as Y from 'yjs';

import type { YDatabaseField } from '@/application/types';

import { FieldType } from '../database.type';
import {
  assertLineItemOwner,
  assertLineItemProduct,
  filterRelatedSubtableIds,
  isRelatedSubtableIndependent,
  isRelatedSubtableLineItems,
  markRelatedSubtableIndependent,
  markRelatedSubtableLineItems,
  RELATED_SUBTABLE_FIELDS_KEY,
  readRelatedSubtableFields,
  readRelatedSubtableValue,
  relatedSubtableValueKey,
  writeRelatedSubtableField,
} from '../related-subtables';

it('treats generic independent child tables and older line-item tables as independent rows', () => {
  const doc = new Y.Doc();
  const field = new Y.Map() as YDatabaseField;

  doc.getMap('root').set('field', field);
  markRelatedSubtableIndependent(field);
  expect(isRelatedSubtableIndependent(field)).toBe(true);
  expect(isRelatedSubtableLineItems(field)).toBe(false);

  markRelatedSubtableLineItems(field);
  expect(isRelatedSubtableIndependent(field)).toBe(true);
  expect(isRelatedSubtableLineItems(field)).toBe(true);
  doc.destroy();
});

it('allows retrying a line item only for its existing parent', () => {
  expect(() => assertLineItemOwner([], 'invoice-1')).not.toThrow();
  expect(() => assertLineItemOwner(['invoice-1'], 'invoice-1')).not.toThrow();
  expect(() => assertLineItemOwner(['invoice-2'], 'invoice-1')).toThrow();
  expect(() => assertLineItemOwner(['invoice-1', 'invoice-2'], 'invoice-1')).toThrow();
  expect(() => assertLineItemOwner([], '')).toThrow();
});

it('allows a recovered line item only when it contains exactly the expected product', () => {
  expect(() => assertLineItemProduct(['product-1'], 'product-1')).not.toThrow();
  expect(() => assertLineItemProduct([], 'product-1')).toThrow();
  expect(() => assertLineItemProduct(['product-2'], 'product-1')).toThrow();
  expect(() => assertLineItemProduct(['product-1', 'product-2'], 'product-1')).toThrow();
  expect(() => assertLineItemProduct(['product-1'], '')).toThrow();
});

describe('filterRelatedSubtableIds', () => {
  it('keeps every available relation field when no tab filter is supplied', () => {
    expect(filterRelatedSubtableIds(['relation-a', 'relation-b', 'relation-a'])).toEqual(['relation-a', 'relation-b']);
  });

  it('keeps the available order while limiting a tab to selected fields', () => {
    expect(filterRelatedSubtableIds(['relation-a', 'relation-b', 'relation-c'], ['relation-c', 'relation-a'])).toEqual([
      'relation-a',
      'relation-c',
    ]);
  });

  it('renders no relation subtables when the Properties tab owns every linked database tab', () => {
    expect(filterRelatedSubtableIds(['relation-a', 'relation-b'], [])).toEqual([]);
  });
});

it('persists and reads the independent line-item presentation marker', () => {
  const doc = new Y.Doc();
  const field = new Y.Map<unknown>() as YDatabaseField;

  doc.getMap('root').set('field', field);

  expect(isRelatedSubtableLineItems(field)).toBe(false);
  markRelatedSubtableLineItems(field);
  expect(isRelatedSubtableLineItems(field)).toBe(true);
});

describe('related subtable local columns', () => {
  it('stores custom column metadata on the Relation in stable order', () => {
    const doc = new Y.Doc();
    const relation = new Y.Map<unknown>() as YDatabaseField;

    doc.getMap('root').set('relation', relation);

    writeRelatedSubtableField(relation, {
      id: 'local-price',
      name: 'قیمت',
      fieldType: FieldType.RichText,
      createdAt: 20,
    });
    writeRelatedSubtableField(relation, {
      id: 'local-quantity',
      name: 'تعداد',
      fieldType: FieldType.RichText,
      createdAt: 10,
    });

    expect(readRelatedSubtableFields(relation).map(({ id }) => id)).toEqual(['local-quantity', 'local-price']);
  });

  it('keeps values scoped to a related row and local field', () => {
    const doc = new Y.Doc();
    const relationCell = new Y.Map<unknown>();

    doc.getMap('root').set('relation', relationCell);
    const first = relatedSubtableValueKey('product:1', 'local:quantity');
    const second = relatedSubtableValueKey('product:2', 'local:quantity');

    relationCell.set(first, '3');
    relationCell.set(second, '8');

    expect(readRelatedSubtableValue(relationCell, 'product:1', 'local:quantity')).toBe('3');
    expect(readRelatedSubtableValue(relationCell, 'product:2', 'local:quantity')).toBe('8');
    expect(readRelatedSubtableValue(relationCell, 'product:1', 'local:price')).toBe('');
  });

  it('ignores malformed legacy metadata without discarding keyed local columns', () => {
    const doc = new Y.Doc();
    const relation = new Y.Map<unknown>() as YDatabaseField;

    doc.getMap('root').set('relation', relation);
    relation.set(RELATED_SUBTABLE_FIELDS_KEY, '{malformed');
    writeRelatedSubtableField(relation, {
      id: 'local-quantity',
      name: 'تعداد',
      fieldType: FieldType.RichText,
      createdAt: 1,
    });

    expect(readRelatedSubtableFields(relation).map(({ id }) => id)).toEqual(['local-quantity']);
  });
});
