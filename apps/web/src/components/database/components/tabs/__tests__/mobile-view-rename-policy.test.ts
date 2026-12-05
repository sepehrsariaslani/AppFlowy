import type { View } from '@/application/types';

import { readMobileViewForRename } from '../mobile-view-rename-policy';

const visible = { view_id: 'board', workspace_id: 'work', name: 'کارها', is_locked: false } as View;

it('uses an authoritative response for the requested view and not the database container', async () => {
  const load = jest.fn().mockResolvedValue(visible);
  await expect(readMobileViewForRename('board', 'work', () => true, load)).resolves.toBe(visible);
  expect(load).toHaveBeenCalledWith('board');

  for (const result of [
    null,
    { ...visible, view_id: 'other' },
    { ...visible, workspace_id: 'other' },
    { ...visible, is_locked: true },
    { ...visible, extra: { is_database_container: true } },
  ]) {
    load.mockResolvedValueOnce(result);
    await expect(readMobileViewForRename('board', 'work', () => true, load)).resolves.toBeNull();
  }
});

it('does not perform a lookup after access is lost or use a reply from a previous context', async () => {
  const load = jest.fn().mockResolvedValue(visible);
  await expect(readMobileViewForRename('board', 'work', () => false, load)).resolves.toBeNull();
  expect(load).not.toHaveBeenCalled();

  let active = true;
  load.mockImplementationOnce(async () => { active = false; return visible; });
  await expect(readMobileViewForRename('board', 'work', () => active, load)).resolves.toBeNull();
});
