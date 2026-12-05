import type { View } from '@/application/types';
import { isDatabaseContainer } from '@/application/view-utils';

/** Only an authoritative, unlocked view in the original scope can be renamed. */
export async function readMobileViewForRename(
  viewId: string,
  workspaceId: string,
  stillCurrent: () => boolean,
  load: (id: string) => Promise<View | null | undefined>
): Promise<View | null> {
  if (!viewId || !workspaceId || !stillCurrent()) return null;
  const view = await load(viewId);

  if (!stillCurrent() || !view || view.view_id !== viewId || view.is_locked || isDatabaseContainer(view) ||
    (view.workspace_id && view.workspace_id !== workspaceId)) return null;

  return view;
}
