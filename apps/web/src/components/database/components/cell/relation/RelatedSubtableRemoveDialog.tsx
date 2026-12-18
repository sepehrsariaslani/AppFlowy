import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import type { RelatedSubtableRowActions } from '@/application/database-yjs/context';
import { useTrashAwareDeleteRowsDispatch } from '@/application/database-yjs/dispatch';
import { ConfirmModal } from '@/components/_shared/modal/ConfirmModal';

export function RelatedSubtableRemoveDialog({
  rowId, actions, onClose, onRemoved,
}: {
  rowId: string;
  actions: RelatedSubtableRowActions;
  onClose: () => void;
  onRemoved?: () => void;
}) {
  const { t } = useTranslation();
  const deleteRows = useTrashAwareDeleteRowsDispatch();
  const [busy, setBusy] = useState(false);
  const owned = actions.mode === 'owned';

  async function remove() {
    if (busy) return;
    setBusy(true);
    try {
      if (owned) await deleteRows([rowId]);
      else await actions.unlink(rowId);
      onRemoved?.();
      onClose();
    } catch {
      toast.error(t('relatedSubtables.removeFailed'));
    } finally {
      setBusy(false);
    }
  }

  return <ConfirmModal open onClose={() => { if (!busy) onClose(); }} onConfirm={() => void remove()}
    loading={busy} title={t(owned ? 'relatedSubtables.deleteRow' : 'relatedSubtables.unlinkRow')}
    description={t(owned ? 'relatedSubtables.deleteRowConfirm' : 'relatedSubtables.unlinkRowConfirm')}
    confirmText={t(owned ? 'button.delete' : 'relatedSubtables.unlinkRow')} />;
}
