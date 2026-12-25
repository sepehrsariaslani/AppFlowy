import { t } from 'i18next';
import * as Y from 'yjs';

import { FieldType } from '@/application/database-yjs/database.type';
import { CollabOrigin, YjsDatabaseKey } from '@/application/types';

const fieldKeys: Partial<Record<FieldType, string>> = {
  [FieldType.RichText]: 'text', [FieldType.Number]: 'numbers', [FieldType.Checkbox]: 'checkbox',
  [FieldType.SingleSelect]: 'select', [FieldType.MultiSelect]: 'multiselect', [FieldType.DateTime]: 'date',
  [FieldType.Checklist]: 'checklist', [FieldType.Relation]: 'relation', [FieldType.Media]: 'media',
  [FieldType.URL]: 'url', [FieldType.LastEditedTime]: 'modified', [FieldType.CreatedTime]: 'created',
  [FieldType.CreatedBy]: 'createdBy', [FieldType.LastEditedBy]: 'editedBy', [FieldType.Summary]: 'summary',
  [FieldType.Translate]: 'translate', [FieldType.Person]: 'person', [FieldType.Time]: 'time',
  [FieldType.Rollup]: 'rollup', [FieldType.Formula]: 'formula',
};

export function defaultFieldLabel(type: FieldType, fallback: string): string {
  const key = fieldKeys[type];

  return key ? t('databaseDefaults.fields.' + key, { defaultValue: fallback }) || fallback : fallback;
}

export function defaultViewLabel(name: string): string {
  const keys: Record<string, string> = {
    Grid: 'grid', Board: 'board', Calendar: 'calendar', Chart: 'chart', List: 'list',
    Gallery: 'gallery', Feed: 'feed', Form: 'form', 'Form builder': 'form', Timeline: 'timeline',
  };

  return keys[name] ? t('databaseDefaults.views.' + keys[name], { defaultValue: name }) || name : name;
}

// Only call for a database just created by this client. Never translate
// existing user-authored names or infer defaults when opening a database.
export function localizeCreatedDatabaseFields(doc: Y.Doc): void {
  const database = doc.getMap('data').get('database');

  if (!(database instanceof Y.Map)) return;
  const fields = database.get(YjsDatabaseKey.fields);

  if (!(fields instanceof Y.Map)) return;
  const defaults: Record<string, string> = {
    Name: 'name', Title: 'title', Description: 'description', Type: 'type',
    Done: 'done', Date: 'date', Tags: 'tags', Status: 'status',
  };

  doc.transact(() => {
    fields.forEach(field => {
      if (!(field instanceof Y.Map)) return;
      const name = field.get(YjsDatabaseKey.name);

      if (typeof name !== 'string' || !defaults[name]) return;
      const label = t('databaseDefaults.initial.' + defaults[name], { defaultValue: name }) || name;

      if (label !== name) field.set(YjsDatabaseKey.name, label);
    });
  }, CollabOrigin.Local);
}
