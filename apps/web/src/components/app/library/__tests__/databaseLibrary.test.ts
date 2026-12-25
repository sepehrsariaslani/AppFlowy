import { ViewLayout, type View } from '@/application/types';
import { emptyLibraryDetails, libraryDatabaseEntries, readLibraryDetails } from '../databaseLibrary';

const view = (extra: View['extra']) => ({ extra });

describe('database library details', () => {
  it('starts empty and round-trips named custom properties', () => {
    expect(readLibraryDetails(view(null))).toEqual(emptyLibraryDetails());
    const details = { version: 1 as const, owner: 'سپهر', status: 'در حال انجام', description: 'شرح', properties: [{ id: 'a', name: 'اولویت', value: 'بالا' }] };
    expect(readLibraryDetails(view({ hambaft_library: details }))).toEqual(details);
  });
  it('fails closed for future or malformed metadata rather than overwriting it', () => {
    expect(readLibraryDetails(view({ hambaft_library: { version: 2 } } as never))).toBeNull();
    expect(readLibraryDetails(view({ hambaft_library: { ...emptyLibraryDetails(), properties: [{ id: 'x', name: 'a', value: 'b' }, { id: 'x', name: 'c', value: 'd' }] } }))).toBeNull();
  });
  it('shows each underlying database once and chooses its container', () => {
    const tab = { view_id: 'grid', layout: ViewLayout.Grid, is_container: false, embedded: false, name: 'Grid', icon: null, parent_view_id: 'container' };
    const container = { ...tab, view_id: 'container', is_container: true };
    const rows = libraryDatabaseEntries([{ database_id: 'db', views: [tab, container] }, { database_id: 'db', views: [tab] }, { database_id: 'other', views: [tab] }]);
    expect(rows).toEqual([{ databaseId: 'db', viewId: 'container', viewIds: ['grid', 'container'] }, { databaseId: 'other', viewId: 'grid', viewIds: ['grid'] }]);
  });

  it('merges split catalog records before choosing the main database view', () => {
    const primary = { view_id: 'primary', layout: ViewLayout.Grid, is_container: false, embedded: false, name: 'Grid', icon: null, parent_view_id: 'container' };
    const container = { ...primary, view_id: 'container', is_container: true, name: 'Test' };

    expect(libraryDatabaseEntries([
      { database_id: 'split', views: [primary] },
      { database_id: 'split', views: [container] },
      { database_id: 'split', views: [primary] },
    ])).toEqual([{ databaseId: 'split', viewId: 'container', viewIds: ['primary', 'container'] }]);
  });
});
