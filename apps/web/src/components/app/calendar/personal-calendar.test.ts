import { SelectOptionColor } from '@/application/database-yjs/fields/select-option/select_option.type';
import { ViewLayout } from '@/application/types';
import type { WorkspaceDatabaseWithViews } from '@/application/services/services.type';
import {
  buildPersonalCalendarCandidates,
  dayFlowDateToDate,
  PERSONAL_CALENDAR_METADATA_KEY,
  PERSONAL_CALENDAR_VIEW_TYPES,
  readPersonalCalendarPreferences,
  readWorkspacePersonalCalendarPreferences,
  selectedPersonalCalendarSources,
  writeWorkspacePersonalCalendarPreferences,
} from './personal-calendar';

function database(
  databaseId: string,
  views: WorkspaceDatabaseWithViews['views']
): WorkspaceDatabaseWithViews {
  return { database_id: databaseId, views };
}

describe('personal calendar sources', () => {
  it('converts DayFlow temporal values with the selected timezone and all-day boundary', () => {
    expect(dayFlowDateToDate({ epochMilliseconds: 1765841400000 }, 'Asia/Tehran')?.getTime()).toBe(1765841400000);

    const toZonedDateTime = jest.fn(() => ({ epochMilliseconds: 1765841400000 }));

    expect(dayFlowDateToDate({ year: 2026, month: 12, day: 16, toZonedDateTime }, 'Asia/Tehran', '23:59')?.getTime())
      .toBe(1765841400000);
    expect(toZonedDateTime).toHaveBeenCalledWith({ timeZone: 'Asia/Tehran', plainTime: '23:59' });
    expect(dayFlowDateToDate({}, 'Asia/Tehran')).toBeUndefined();
  });

  it('keeps all five DayFlow calendar views available to desktop and mobile controls', () => {
    expect(PERSONAL_CALENDAR_VIEW_TYPES).toEqual(['day', 'week', 'month', 'agenda', 'year']);
  });

  it('only offers real calendar tabs and prefers the independent view name', () => {
    const candidates = buildPersonalCalendarCandidates([
      database('db-1', [
        { view_id: 'grid', layout: ViewLayout.Grid, is_container: false, embedded: false, name: 'Grid', icon: null, parent_view_id: null },
        { view_id: 'linked-cal', layout: ViewLayout.Calendar, is_container: false, embedded: true, name: 'Linked calendar', icon: null, parent_view_id: null },
        { view_id: 'calendar', layout: ViewLayout.Calendar, is_container: false, embedded: false, name: 'Milestones', icon: null, parent_view_id: null },
        { view_id: 'container', layout: ViewLayout.Grid, is_container: true, embedded: false, name: 'Projects', icon: null, parent_view_id: null },
      ]),
      database('db-2', [
        { view_id: 'dashboard-calendar', layout: ViewLayout.Calendar, is_container: false, embedded: false, name: 'Dashboard', icon: null, parent_view_id: null, dashboard_owner: 'owner' },
      ]),
    ]);

    expect(candidates).toEqual([{ databaseId: 'db-1', viewId: 'calendar', name: 'Projects' }]);
  });

  it('rejects malformed or duplicate personal source settings safely', () => {
    expect(readPersonalCalendarPreferences({
      version: 1,
      sources: [
        { databaseId: 'db-1', viewId: 'view-1', color: SelectOptionColor.OptionColor1 },
        { databaseId: 'db-1', viewId: 'view-2', color: 'neon' },
        { databaseId: 'db-2', viewId: 'view-2', color: 'neon' },
        { databaseId: '', viewId: 'view-3' },
      ],
    })).toEqual({
      version: 1,
      sources: [
        { databaseId: 'db-1', viewId: 'view-1', color: SelectOptionColor.OptionColor1, visible: true },
        { databaseId: 'db-2', viewId: 'view-2', color: SelectOptionColor.OptionColor9, visible: true },
      ],
    });
    expect(readPersonalCalendarPreferences({ version: 3, sources: [] })).toEqual({ version: 1, sources: [] });
  });

  it('keeps preferences separated by workspace and ignores removed databases', () => {
    const preferences = {
      version: 1 as const,
      sources: [{ databaseId: 'db-1', viewId: 'stale-view', color: SelectOptionColor.OptionColor7, visible: false }],
    };
    const workspaceOneConfig = writeWorkspacePersonalCalendarPreferences({}, 'workspace-1', preferences);
    const metadata = { [PERSONAL_CALENDAR_METADATA_KEY]: workspaceOneConfig };
    const workspaceConfig = writeWorkspacePersonalCalendarPreferences(metadata, 'workspace-2', {
      version: 1,
      sources: [{ databaseId: 'db-2', viewId: 'view-2', color: SelectOptionColor.OptionColor8, visible: true }],
    });
    const enriched = { [PERSONAL_CALENDAR_METADATA_KEY]: workspaceConfig };

    expect(readWorkspacePersonalCalendarPreferences(enriched, 'workspace-1')).toEqual(preferences);
    expect(selectedPersonalCalendarSources([], preferences)).toEqual([]);
    expect(selectedPersonalCalendarSources([
      { databaseId: 'db-1', viewId: 'fresh-view', name: 'Projects' },
    ], preferences)).toEqual([{
      databaseId: 'db-1', viewId: 'fresh-view', name: 'Projects', color: SelectOptionColor.OptionColor7, visible: false,
    }]);
  });
});
