import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ViewService } from '@/application/services/domains';
import { getView } from '@/application/services/js-services/http/view-api';
import { getTokenParsed } from '@/application/session/token';
import type { View } from '@/application/types';
import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { DatabaseDetails } from './DatabaseDetails';
import { libraryDatabaseEntries, readLibraryDetails } from './databaseLibrary';

/** Resolve all views of a database to the same folder view used by Library. */
export function EmbeddedDatabaseDetails({ databaseId, viewId }: { databaseId: string; viewId: string }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const [target, setTarget] = useState<{ workspaceId: string; databaseId: string; view: View }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const userId = getTokenParsed()?.user.id;
    setTarget(undefined);
    if (!workspaceId || !userId || !databaseId) return;
    void ViewService.getWorkspaceDatabaseCatalog(workspaceId).then(async (catalog) => {
      const entry = libraryDatabaseEntries(catalog).find((item) => item.databaseId === databaseId && item.viewIds.includes(viewId));
      if (!entry) return;
      const view = await getView(workspaceId, entry.viewId, 0);
      if (active && getTokenParsed()?.user.id === userId && view.view_id === entry.viewId) setTarget({ workspaceId, databaseId, view });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [workspaceId, databaseId, viewId, revision]);
  if (!target || target.workspaceId !== workspaceId || target.databaseId !== databaseId) return null;
  const details = readLibraryDetails(target.view);
  return <div className='flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-text-secondary' data-testid='database-details-summary'>
    {details && (['owner', 'status', 'description'] as const).map((field) => details[field] && <span key={field}><span className='me-1'>{t(`databaseLibrary.${field}`)}:</span><span className='text-text-primary'>{details[field]}</span></span>)}
    {details?.properties.filter((item) => item.name && item.value).map((item) => <span key={item.id}><span className='me-1'>{item.name}:</span><span className='text-text-primary'>{item.value}</span></span>)}
    <DatabaseDetails databaseId={databaseId} viewId={target.view.view_id} inline onSaved={() => setRevision((n) => n + 1)} />
  </div>;
}
