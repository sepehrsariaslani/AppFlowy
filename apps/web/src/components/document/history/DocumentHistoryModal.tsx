import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Y from 'yjs';

import { CollabVersionRecord } from '@/application/collab-version.type';
import { Types, ViewIcon } from '@/application/types';
import ComponentLoading from '@/components/_shared/progress/ComponentLoading';
import { VersionHistoryDialog, VersionHistoryEmptyState } from '@/components/_shared/version-history';
import {
  useAppOperations,
  useCollabHistory,
  useGetSubscriptions,
  useCurrentWorkspaceId,
  useEventEmitter,
  useGetMentionUser,
  useLoadDatabaseRelations,
} from '@/components/app/app.hooks';
import { useSubscriptionPlan } from '@/components/app/hooks/useSubscriptionPlan';
import { Editor } from '@/components/editor';
import { EditorContextState } from '@/components/editor/EditorContext';
import { useCurrentUser } from '@/components/main/app.hooks';
import { Log } from '@/utils/log';

import { VersionList } from './DocumentHistoryVersionList';

type PreviewEditorProps = Pick<
  EditorContextState,
  | 'loadView'
  | 'bindViewSync'
  | 'loadViewMeta'
  | 'createRow'
  | 'eventEmitter'
  | 'getMentionUser'
  | 'getViewIdFromDatabaseId'
  | 'loadDatabaseRelations'
>;

type VersionPreviewBodyProps = {
  loading: boolean;
  error: string | null;
  activeDoc: Y.Doc | null;
  workspaceId?: string;
  viewId: string;
} & PreviewEditorProps;

const VersionPreviewBody = memo(function VersionPreviewBody({
  loading,
  error,
  activeDoc,
  workspaceId,
  viewId,
  ...editorProps
}: VersionPreviewBodyProps) {
  if (loading) {
    return <ComponentLoading />;
  }

  if (error) {
    return <VersionHistoryEmptyState>{error}</VersionHistoryEmptyState>;
  }

  if (!activeDoc) {
    return null;
  }

  return (
    <div className='appflowy-scroller h-full overflow-y-auto overflow-x-hidden'>
      <Editor
        workspaceId={workspaceId || ''}
        viewId={viewId}
        readOnly
        doc={activeDoc}
        fullWidth
        {...editorProps}
        uploadFile={undefined}
      />
    </div>
  );
});

type DocumentHistoryModalProps = {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  viewId: string;
  view?: {
    name: string;
    icon: ViewIcon | null;
  };
};

// A fresh session for every account/workspace/document and every opening.
export function DocumentHistoryModal(props: DocumentHistoryModalProps) {
  const workspaceId = useCurrentWorkspaceId();
  const currentUser = useCurrentUser();

  if (!props.open || !workspaceId || !currentUser || !props.viewId) return null;

  return <DocumentHistorySession key={JSON.stringify([currentUser.uid, workspaceId, props.viewId])} {...props} />;
}

function DocumentHistorySession({ open, onOpenChange, viewId, view }: DocumentHistoryModalProps) {
  const { loadViewMeta, createRow, getViewIdFromDatabaseId, loadView, bindViewSync } = useAppOperations();
  const { getCollabHistory, previewCollabVersion } = useCollabHistory();
  const getSubscriptions = useGetSubscriptions();
  const eventEmitter = useEventEmitter();
  const getMentionUser = useGetMentionUser();
  const loadDatabaseRelations = useLoadDatabaseRelations();
  const workspaceId = useCurrentWorkspaceId();
  const currentUser = useCurrentUser();
  const { isPro } = useSubscriptionPlan(getSubscriptions);
  const { t } = useTranslation();
  const [versions, setVersions] = useState<CollabVersionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<'all' | 'last7Days' | 'last30Days' | 'last60Days'>('all');
  const [onlyShowMine, setOnlyShowMine] = useState(false);
  const [preview, setPreview] = useState<{ versionId: string; doc: Y.Doc | null; failed: boolean } | null>(null);

  const visibleVersions = useMemo(() => {
    let filtered = [...versions];

    if (onlyShowMine && currentUser) {
      filtered = filtered.filter((version) => version.editors.some((editor) => editor.toString() === currentUser.uid));
    }

    const now = new Date();

    filtered = filtered.filter((version) => {
      if (dateFilter === 'all') {
        return true;
      }

      const diffTime = Math.abs(now.getTime() - version.createdAt.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (dateFilter === 'last7Days') {
        return diffDays <= 7;
      } else if (dateFilter === 'last30Days') {
        return diffDays <= 30;
      } else if (dateFilter === 'last60Days') {
        return diffDays <= 60;
      }

      return true;
    });

    return filtered;
  }, [versions, onlyShowMine, currentUser, dateFilter]);

  const handleClose = useCallback(() => onOpenChange(false), [onOpenChange]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setVersions([]);
    setSelectedVersionId('');
    void (async () => {
      try {
        if (!getCollabHistory) throw new Error('History unavailable');
        const data = await getCollabHistory(viewId);
        if (!cancelled) setVersions(data.filter((version) => !version.deletedAt));
      } catch (error) {
        if (!cancelled) {
          Log.warn('Failed to load document history', error);
          setError('versionHistory.documentPreviewFailed');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [viewId, getCollabHistory]);

  useEffect(() => {
    setSelectedVersionId((id) => visibleVersions.some((version) => version.versionId === id)
      ? id : visibleVersions[0]?.versionId || '');
  }, [visibleVersions]);

  // Do not reuse a cached historical document after selecting another version.
  // Each response is tied to this mounted session and selected version.
  useEffect(() => {
    if (!selectedVersionId) return;
    let cancelled = false;
    let ownedDoc: Y.Doc | null = null;
    setPreview(null);
    void (async () => {
      try {
        const doc = await previewCollabVersion?.(viewId, selectedVersionId, Types.Document);
        if (cancelled) { doc?.destroy(); return; }
        ownedDoc = doc || null;
        setPreview({ versionId: selectedVersionId, doc: ownedDoc, failed: !ownedDoc });
      } catch (error) {
        if (!cancelled) {
          Log.warn('Failed to preview document version', error);
          setPreview({ versionId: selectedVersionId, doc: null, failed: true });
        }
      }
    })();
    return () => { cancelled = true; ownedDoc?.destroy(); };
  }, [previewCollabVersion, selectedVersionId, viewId]);

  const selectedIsVisible = visibleVersions.some((version) => version.versionId === selectedVersionId);
  const activePreview = selectedIsVisible && preview?.versionId === selectedVersionId ? preview : null;

  return (
    <VersionHistoryDialog
      open={open}
      onClose={handleClose}
      title={view?.name || t('untitled')}
      testId='version-history-modal'
      sidebar={
        <VersionList
          versions={visibleVersions}
          selectedVersionId={selectedVersionId}
          onSelect={setSelectedVersionId}
          dateFilter={dateFilter}
          onlyShowMine={onlyShowMine}
          onDateFilterChange={setDateFilter}
          onOnlyShowMineChange={setOnlyShowMine}
          onClose={handleClose}
          isPro={isPro}
        />
      }
    >
      <VersionPreviewBody
        loading={loading || (selectedIsVisible && !activePreview)}
        error={error || activePreview?.failed ? t('versionHistory.documentPreviewFailed') : null}
        activeDoc={activePreview?.doc || null}
        workspaceId={workspaceId}
        viewId={viewId}
        loadView={loadView}
        bindViewSync={bindViewSync}
        loadViewMeta={loadViewMeta}
        createRow={createRow}
        eventEmitter={eventEmitter}
        getMentionUser={getMentionUser}
        getViewIdFromDatabaseId={getViewIdFromDatabaseId}
        loadDatabaseRelations={loadDatabaseRelations}
      />
    </VersionHistoryDialog>
  );
}

export default DocumentHistoryModal;
