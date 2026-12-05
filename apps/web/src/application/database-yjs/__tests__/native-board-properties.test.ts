import { readNativeBoardPropertyIds } from '../native-board-properties';

it('matches the installed property list and keeps empty distinct from absent', () => {
  const extra = { appflowy_board_view_settings: { visible_property_ids: ['owner', '', null, 5, 'owner', 'status'] } };
  expect([...readNativeBoardPropertyIds(extra) ?? []]).toEqual(['owner', 'status']);
  expect(readNativeBoardPropertyIds(JSON.stringify(extra))).toEqual(new Set(['owner', 'status']));
  expect(readNativeBoardPropertyIds({ appflowy_board_view_settings: { visible_property_ids: [] } })).toEqual(new Set());
  expect(readNativeBoardPropertyIds({ appflowy_board_view_settings: { visible_property_ids: 'owner' } })).toBeNull();
  expect(readNativeBoardPropertyIds('{broken')).toBeNull();
  expect(readNativeBoardPropertyIds(null)).toBeNull();
});
