import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CollabVersionRecord } from '@/application/collab-version.type';
import { Types, ViewIcon } from '@/application/types';
import ComponentLoading from '@/components/_shared/progress/ComponentLoading';
import { VersionHistoryDialog, VersionHistoryEmptyState } from '@/components/_shared/version-history';
import { useCollabHistory, useGetSubscriptions, useCurrentWorkspaceId } from '@/components/app/app.hooks';
import { useSubscriptionPlan } from '@/components/app/hooks/useSubscriptionPlan';
import { useCurrentUser } from '@/components/main/app.hooks';
import { Log } from '@/utils/log';
import { renderDateInAppLocale } from '@/utils/time';

import { VersionList } from './DocumentHistoryVersionList';

import { readDocumentSnapshot, type SnapshotText } from './documentSnapshotText';
import { DocumentSnapshotPreview } from './DocumentSnapshotPreview';

type Preview = { versionId: string; snapshot: SnapshotText | null };

function useSnapshot(viewId: string, versionId: string, previewCollabVersion: ReturnType<typeof useCollabHistory>['previewCollabVersion']) {
  const [preview, setPreview] = useState<Preview | null>(null);

  useEffect(() => {
    if (!versionId) return;
    let cancelled = false;

    setPreview(null);
    void (async () => {
      try {
        const doc = await previewCollabVersion?.(viewId, versionId, Types.Document);

        try {
          if (!cancelled) setPreview({ versionId, snapshot: doc ? readDocumentSnapshot(doc) : null });
        } finally {
          doc?.destroy();
        }
      } catch (error) {
        if (!cancelled) {
          Log.warn('Failed to preview document version', error);
          setPreview({ versionId, snapshot: null });
        }
      }
    })();

    return () => { cancelled = true; };
  }, [previewCollabVersion, versionId, viewId]);
  return versionId && preview?.versionId === versionId ? preview : null;
}

function SnapshotSelection({ viewId, selectedId, olderId, loading, error, emptyHistory, onRetry, previewCollabVersion }: {
  viewId: string; selectedId: string; olderId: string; loading: boolean; error: string | null;
  emptyHistory: boolean; onRetry: () => void;
  previewCollabVersion: ReturnType<typeof useCollabHistory>['previewCollabVersion'];
}) {
  const { t } = useTranslation();
  const active = useSnapshot(viewId, selectedId, previewCollabVersion);
  const older = useSnapshot(viewId, olderId, previewCollabVersion);
  const pending = loading || (!!selectedId && !active) || (!!olderId && !older);
  const failed = !!error || (!!active && !active.snapshot) || (!!older && !older.snapshot);

  if (failed) return (
    <VersionHistoryEmptyState role='alert'>
      <div className='flex flex-col items-center gap-3'>
        <span>{t('versionHistory.documentPreviewFailed')}</span>
        <button type='button' className='rounded border border-line-divider px-4 py-2 text-text-primary' onClick={onRetry}>
          {t('versionHistory.retryHistory')}
        </button>
      </div>
    </VersionHistoryEmptyState>
  );
  if (pending) return <ComponentLoading />;
  if (!active?.snapshot) return <VersionHistoryEmptyState>{t(emptyHistory ? 'versionHistory.noVersions' : 'versionHistory.noMatchingVersions')}</VersionHistoryEmptyState>;
  return <DocumentSnapshotPreview snapshot={active.snapshot} older={older?.snapshot || undefined} />;
}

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
  const { getCollabHistory, previewCollabVersion } = useCollabHistory();
  const getSubscriptions = useGetSubscriptions();
  const currentUser = useCurrentUser();
  const { isPro } = useSubscriptionPlan(getSubscriptions);
  const { t } = useTranslation();
  const [versions, setVersions] = useState<CollabVersionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
  const [dateFilter, setDateFilter] = useState<'all' | 'last7Days' | 'last30Days' | 'last60Days'>('all');
  const [onlyShowMine, setOnlyShowMine] = useState(false);
  const [compareVersionId, setCompareVersionId] = useState('');
  const [requestAttempt, setRequestAttempt] = useState(0);

  const retryHistory = useCallback(() => {
    // Re-fetch the authorized list as well as the preview. Never reuse a failed session.
    setLoading(true);
    setError(null);
    setVersions([]);
    setSelectedVersionId('');
    setCompareVersionId('');
    setRequestAttempt((attempt) => attempt + 1);
  }, []);

  const visibleVersions = useMemo(() => {
    let filtered = [...versions];

    if (onlyShowMine && currentUser) {
      filtered = filtered.filter((version) => version.editors.some((editor) => editor.toString() === String(currentUser.uid)));
    }

    const now = new Date();

    filtered = filtered.filter((version) => {
      if (dateFilter === 'all') {
        return true;
      }

      const diffTime = now.getTime() - version.createdAt.getTime();

      if (diffTime < 0 || !Number.isFinite(diffTime)) return false;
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

    return filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }, [versions, onlyShowMine, currentUser, dateFilter]);

  const handleClose = useCallback(() => onOpenChange(false), [onOpenChange]);

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setError(null);
    setVersions([]);
    setSelectedVersionId('');
    setCompareVersionId('');
    void (async () => {
      try {
        if (!getCollabHistory) throw new Error('History unavailable');
        const data = await getCollabHistory(viewId);

        if (!cancelled) setVersions(data.filter((version) => !version.deletedAt && Number.isFinite(version.createdAt.getTime())));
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
  }, [viewId, getCollabHistory, requestAttempt]);

  useEffect(() => {
    setSelectedVersionId((id) => visibleVersions.some((version) => version.versionId === id)
      ? id : visibleVersions[0]?.versionId || '');
  }, [visibleVersions]);

  const selectedVersion = visibleVersions.find((version) => version.versionId === selectedVersionId);
  const comparisonOptions = selectedVersion ? visibleVersions.filter((version) => version.versionId !== selectedVersionId && version.createdAt < selectedVersion.createdAt) : [];
  const olderId = comparisonOptions.some((version) => version.versionId === compareVersionId) ? compareVersionId : '';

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
          onSelect={(id) => { setCompareVersionId(''); setSelectedVersionId(id); }}
          dateFilter={dateFilter}
          onlyShowMine={onlyShowMine}
          onDateFilterChange={(filter) => { setCompareVersionId(''); setDateFilter(filter); }}
          onOnlyShowMineChange={(onlyMine) => { setCompareVersionId(''); setOnlyShowMine(onlyMine); }}
          onClose={handleClose}
          isPro={isPro}
        />
      }
    >
      <div className='flex h-full min-h-0 flex-col'>
        {comparisonOptions.length > 0 && <label className='flex flex-wrap items-center gap-2 border-b border-line-divider p-3 text-sm text-text-secondary'>
          {t('versionHistory.snapshotCompareWith')}
          <select className='min-w-0 max-w-full rounded border border-line-divider bg-background-primary p-2 text-text-primary' value={olderId} onChange={(event) => setCompareVersionId(event.target.value)}>
            <option value=''>{t('versionHistory.snapshotNoCompare')}</option>
            {comparisonOptions.map((version) => <option key={version.versionId} value={version.versionId}>{version.name || renderDateInAppLocale(version.createdAt, 'MMM D, YYYY h:mm A')}</option>)}
          </select>
        </label>}
        <div className='min-h-0 flex-1'>
          <SnapshotSelection key={JSON.stringify([requestAttempt, selectedVersion?.versionId || '', olderId])}
            viewId={viewId} selectedId={selectedVersion?.versionId || ''} olderId={olderId}
            loading={loading} error={error} emptyHistory={versions.length === 0} onRetry={retryHistory}
            previewCollabVersion={previewCollabVersion} />
        </div>
      </div>
    </VersionHistoryDialog>
  );
}

export default DocumentHistoryModal;
