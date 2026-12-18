import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { YDatabase } from '@/application/types';

import { templateSourceRowIds } from './source';

interface TemplateFilter {
  templateId: string;
  setTemplateId: (id: string) => void;
}

const TemplateFilterContext = createContext<TemplateFilter>({ templateId: '', setTemplateId: () => undefined });

/** A view-local filter. Selecting it never changes the shared view's filters. */
export function DatabaseTemplateFilterProvider({ activeViewId, children }: { activeViewId: string; children: ReactNode }) {
  const [selection, setSelection] = useState({ viewId: activeViewId, templateId: '' });
  const templateId = selection.viewId === activeViewId ? selection.templateId : '';
  const setTemplateId = useCallback((id: string) => setSelection({ viewId: activeViewId, templateId: id }), [activeViewId]);
  const value = useMemo(() => ({ templateId, setTemplateId }), [templateId, setTemplateId]);

  useEffect(() => {
    setSelection((current) => current.viewId === activeViewId ? current : { viewId: activeViewId, templateId: '' });
  }, [activeViewId]);

  return <TemplateFilterContext.Provider value={value}>{children}</TemplateFilterContext.Provider>;
}

export const useDatabaseTemplateFilter = () => useContext(TemplateFilterContext);

/** Observe source identities without loading every row document. */
export function useTemplateSourceScope(database: YDatabase) {
  const { templateId } = useDatabaseTemplateFilter();
  const subscribe = useCallback((notify: () => void) => {
    if (!templateId) return () => undefined;
    database.observe(notify);
    return () => database.unobserve(notify);
  }, [database, templateId]);
  const snapshot = useCallback(
    () => templateId ? JSON.stringify(templateSourceRowIds(database, templateId)) : '',
    [database, templateId]
  );
  const rowIds = useSyncExternalStore(subscribe, snapshot, snapshot);

  return useMemo(() => ({
    templateId,
    rowIds: templateId ? new Set<string>(JSON.parse(rowIds) as string[]) : undefined,
  }), [rowIds, templateId]);
}
