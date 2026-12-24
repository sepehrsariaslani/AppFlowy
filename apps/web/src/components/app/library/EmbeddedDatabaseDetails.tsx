import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ViewService } from '@/application/services/domains';
import { getView } from '@/application/services/js-services/http/view-api';
import { getTokenParsed } from '@/application/session/token';
import type { View } from '@/application/types';
import { useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { libraryDatabaseEntries, readLibraryDetails } from './databaseLibrary';

/** Resolve all views of a database to the same folder view used by Library. */
export function EmbeddedDatabaseDetails({ databaseId, viewId }: { databaseId: string; viewId: string }) {
  const { t } = useTranslation();
  const workspaceId = useCurrentWorkspaceId();
  const [target, setTarget] = useState<{ workspaceId: string; databaseId: string; view: View }>();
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
  }, [workspaceId, databaseId, viewId]);
  if (!target || target.workspaceId !== workspaceId || target.databaseId !== databaseId) return null;

  const details = readLibraryDetails(target.view);
  return <div className='flex flex-wrap items-start gap-x-6 gap-y-3 text-sm' data-testid='database-details-summary'>
    {details && (['owner', 'status', 'description'] as const).map((field) => (
      <div key={field} className='flex min-w-24 flex-col gap-1'>
        <span className='text-text-secondary'>{t(`databaseLibrary.${field}`)}</span>
        <span className='text-text-primary'>{details[field] || '—'}</span>
      </div>
    ))}
    {details?.properties.filter((item) => item.name).map((item) => (
      <div key={item.id} className='flex min-w-24 flex-col gap-1'>
        <span className='text-text-secondary'>{item.name}</span>
        <span className='text-text-primary'>{item.value || '—'}</span>
      </div>
    ))}
  </div>;
}
