import { fireEvent, render, screen } from '@testing-library/react';
import * as Y from 'yjs';

import { DatabaseContext, type DatabaseContextState } from '@/application/database-yjs/context';
import { DatabaseTemplateFilterProvider, useDatabaseTemplateFilter } from '@/application/database-yjs/template/filter-context';
import { writeTemplateSource } from '@/application/database-yjs/template/source';
import { type YDatabase, YjsDatabaseKey as K, YjsEditorKey as E, type YDoc } from '@/application/types';

import { DatabaseTemplateFilterAction } from '../DatabaseTemplateFilterAction';

function Selection() {
  const { templateId } = useDatabaseTemplateFilter();

  return <output data-testid='selection'>{templateId}</output>;
}

it('searches stored template names, selects by identity, and clears the view filter', () => {
  const doc = new Y.Doc() as YDoc;
  const database = new Y.Map() as YDatabase;

  database.set(K.id, 'database');
  database.set(K.metas, new Y.Map() as never);
  doc.getMap(E.data_section).set(E.database, database);
  writeTemplateSource(database, 'row-1', { templateId: 'one', name: 'گزارش کیفی' });
  writeTemplateSource(database, 'row-2', { templateId: 'two', name: 'سفارش' });
  const context = { databaseDoc: doc, readOnly: true } as DatabaseContextState;

  render(
    <DatabaseContext.Provider value={context}>
      <DatabaseTemplateFilterProvider activeViewId='view'>
        <DatabaseTemplateFilterAction />
        <Selection />
      </DatabaseTemplateFilterProvider>
    </DatabaseContext.Provider>
  );
  fireEvent.click(screen.getByTestId('database-template-filter'));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'كيفي' } });
  fireEvent.click(screen.getByRole('button', { name: 'گزارش کیفی' }));
  expect(screen.getByTestId('selection').textContent).toBe('one');
  fireEvent.click(screen.getByTestId('database-template-filter'));
  fireEvent.click(screen.getByRole('button', { name: 'grid.rowTemplate.allTemplates' }));
  expect(screen.getByTestId('selection').textContent).toBe('');
  doc.destroy();
});
