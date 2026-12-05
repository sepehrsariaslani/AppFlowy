import { useCallback, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { DatabaseContext } from '@/application/database-yjs/context';
import { UIVariant, type YDatabase, YjsDatabaseKey, YjsEditorKey } from '@/application/types';
import { getViewUrl } from '@/application/view-utils';
import { copyTextToClipboard } from '@/utils/copy';

const APP_ID = /^[\w-]+$/;

/** A private app route, not a published link or a permission grant. */
export function useCopyDatabaseViewLink() {
  const { t } = useTranslation();
  const context = useContext(DatabaseContext);
  const workspaceId = context?.workspaceId ?? '';
  const databaseDoc = context?.databaseDoc;
  const canCopyViewLink = Boolean(databaseDoc && APP_ID.test(workspaceId) && context &&
    context.canShare !== false && context.dataSource?.type !== 'history' && context.variant !== UIVariant.Publish &&
    !context.isDashboardWidget && !context.isDocumentBlock && !context.templateEditingRowId);

  const copyViewLink = useCallback(async (viewId: string) => {
    if (!canCopyViewLink || !APP_ID.test(viewId)) return;
    const database = databaseDoc?.getMap(YjsEditorKey.data_section)
      .get(YjsEditorKey.database) as YDatabase | undefined;
    const views = database?.get(YjsDatabaseKey.views);
    if (!views?.has(viewId)) return;

    const path = getViewUrl({ view_id: viewId }, workspaceId);

    if (!path) return;
    try {
      await copyTextToClipboard(new URL(path, window.location.origin).href);
      toast.success(t('shareAction.copyLinkSuccess'));
    } catch {
      toast.error(t('shareAction.copyLinkFailed'));
    }
  }, [canCopyViewLink, databaseDoc, t, workspaceId]);

  return { canCopyViewLink, copyViewLink };
}
