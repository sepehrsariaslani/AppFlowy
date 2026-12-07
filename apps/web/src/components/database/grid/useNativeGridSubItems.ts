import { useCallback, useMemo, useState } from 'react';

import { readNativeSubItems } from '@/application/database-yjs/native-sub-items';

const EMPTY_COLLAPSED: ReadonlySet<string> = new Set();
const EMPTY_GROUPS: ReadonlyMap<string, ReadonlySet<string>> = new Map();

export function useNativeGridSubItems({ scope, extra }: { scope: string; extra: unknown }, groupConfigId?: string) {
  const tree = useMemo(() => readNativeSubItems(extra), [extra]);
  const [folded, setFolded] = useState<{ scope: string; ids: ReadonlySet<string> }>();
  const collapsed = folded?.scope === scope ? folded.ids : EMPTY_COLLAPSED;

  const groupScope = JSON.stringify([scope, groupConfigId]);
  const [groupFolds, setGroupFolds] = useState<{ scope: string; groups: ReadonlyMap<string, ReadonlySet<string>> }>();
  const groupCollapsed = groupFolds?.scope === groupScope ? groupFolds.groups : EMPTY_GROUPS;

  const toggle = useCallback((rowId: string, groupId?: string) => {
    if (groupId !== undefined) {
      setGroupFolds((previous) => {
        const groups = new Map(previous?.scope === groupScope ? previous.groups : EMPTY_GROUPS);
        const ids = new Set(groups.get(groupId) ?? EMPTY_COLLAPSED);

        if (ids.has(rowId)) ids.delete(rowId);
        else ids.add(rowId);
        if (ids.size) groups.set(groupId, ids);
        else groups.delete(groupId);
        return { scope: groupScope, groups };
      });
      return;
    }
    setFolded((previous) => {
      const next = new Set(previous?.scope === scope ? previous.ids : EMPTY_COLLAPSED);

      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return { scope, ids: next };
    });
  }, [groupScope, scope]);

  const setBranchesCollapsed = useCallback((branches: readonly string[], collapse: boolean) => {
    setFolded((previous) => {
      const current = previous?.scope === scope ? previous.ids : EMPTY_COLLAPSED;
      const next = new Set(current);

      for (const id of branches) {
        if (collapse) next.add(id);
        else next.delete(id);
      }
      return { scope, ids: next };
    });
  }, [scope]);

  return useMemo(
    () => (tree?.enabled ? { tree, collapsed, groupCollapsed, toggle, setBranchesCollapsed } : undefined),
    [tree, collapsed, groupCollapsed, toggle, setBranchesCollapsed]
  );
}
