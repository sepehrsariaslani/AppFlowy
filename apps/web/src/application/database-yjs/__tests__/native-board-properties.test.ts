import { readNativeBoardPropertyIds, readNativeCardPropertyIds } from '../native-board-properties';

it('matches the installed property list and keeps empty distinct from absent', () => {
  const extra = { appflowy_board_view_settings: { visible_property_ids: ['owner', '', null, 5, 'owner', 'status'] } };
  expect([...readNativeBoardPropertyIds(extra) ?? []]).toEqual(['owner', 'status']);
  expect(readNativeBoardPropertyIds(JSON.stringify(extra))).toEqual(new Set(['owner', 'status']));
  expect(readNativeBoardPropertyIds({ appflowy_board_view_settings: { visible_property_ids: [] } })).toEqual(new Set());
  expect(readNativeBoardPropertyIds({ appflowy_board_view_settings: { visible_property_ids: 'owner' } })).toBeNull();
  expect(readNativeBoardPropertyIds('{broken')).toBeNull();
  expect(readNativeBoardPropertyIds(null)).toBeNull();
});

it('reads Calendar and Board property lists independently', () => {
  const extra = { appflowy_calendar_view_settings: { visible_property_ids: ['priority'] } };

  expect(readNativeCardPropertyIds(extra, 'calendar')).toEqual(new Set(['priority']));
  expect(readNativeBoardPropertyIds(extra)).toBeNull();
});

it('uses only Timeline settings for its bars and distinguishes an empty list', () => {
  const extra = {
    appflowy_timeline_view_settings: { visible_property_ids: [] },
    appflowy_board_view_settings: { visible_property_ids: ['owner'] },
  };

  expect(readNativeCardPropertyIds(extra, 'timeline')).toEqual(new Set());
  expect(readNativeCardPropertyIds({ appflowy_board_view_settings: extra.appflowy_board_view_settings }, 'timeline')).toBeNull();
});
