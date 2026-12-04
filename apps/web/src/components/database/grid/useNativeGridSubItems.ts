import { useCallback, useMemo, useState } from 'react';

import { readNativeSubItems } from '@/application/database-yjs/native-sub-items';
import { useNativeViewExtra } from '@/application/database-yjs/hooks/useNativeViewExtra';

const EMPTY_COLLAPSED: ReadonlySet<string> = new Set();

export function useNativeGridSubItems(enabled: boolean) {
  const { scope, extra } = useNativeViewExtra(enabled);
  const tree = useMemo(() => readNativeSubItems(extra), [extra]);
  const [folded, setFolded] = useState<{ scope: string; ids: ReadonlySet<string> }>();
  const collapsed = folded?.scope === scope ? folded.ids : EMPTY_COLLAPSED;

  const toggle = useCallback((rowId: string) => {
    setFolded((previous) => {
      const next = new Set(previous?.scope === scope ? previous.ids : EMPTY_COLLAPSED);

      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return { scope, ids: next };
    });
  }, [scope]);

  return useMemo(() => (tree?.enabled ? { tree, collapsed, toggle } : undefined), [tree, collapsed, toggle]);
}
