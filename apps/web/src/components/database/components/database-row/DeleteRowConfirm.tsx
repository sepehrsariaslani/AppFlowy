import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseViewLayout } from '@/application/database-yjs';
import { useDatabaseContextOptional } from '@/application/database-yjs/context';
import { useTrashAwareDeleteRowsDispatch } from '@/application/database-yjs/dispatch';
import { DatabaseViewLayout } from '@/application/types';
import { ConfirmModal } from '@/components/_shared/modal/ConfirmModal';
import { RelatedSubtableRemoveDialog } from '@/components/database/components/cell/relation/RelatedSubtableRemoveDialog';
import { Log } from '@/utils/log';

interface DeleteRowConfirmProps {
  open: boolean;
  onClose: () => void;
  rowIds: string[];
  onDeleted?: () => void;
}

/**
 * Mounted the first time it opens, then kept for the modal's exit transition:
 * a closed confirm renders nothing, so lists can keep one per row (W8).
 */
export function DeleteRowConfirm(props: DeleteRowConfirmProps) {
  const [opened, setOpened] = useState(props.open);
  const actions = useDatabaseContextOptional()?.relatedSubtableRowActions;

  if (props.open && !opened) setOpened(true);

  if (actions && props.open && props.rowIds.length === 1) {
    return <RelatedSubtableRemoveDialog rowId={props.rowIds[0]} actions={actions}
      onClose={props.onClose} onRemoved={props.onDeleted} />;
  }
  // Shared links must be removed individually through the owner.

  if (actions?.mode === 'linked') return null;

  return opened ? <DeleteRowConfirmModal {...props} /> : null;
}

function DeleteRowConfirmModal({ open, onClose, rowIds, onDeleted }: DeleteRowConfirmProps) {
  const { t } = useTranslation();
  const deleteRowsDispatch = useTrashAwareDeleteRowsDispatch();

  const layout = useDatabaseViewLayout();
  const handleDelete = () => {
    void deleteRowsDispatch(rowIds).catch((e) => {
      Log.error('[DeleteRowConfirm] delete rows failed', e);
    });
    onDeleted?.();
    onClose();
  };

  return (
    <ConfirmModal
      open={open}
      onClose={onClose}
      title={t('grid.row.delete')}
      description={t(
        layout === DatabaseViewLayout.Calendar ? 'calendar.deleteEventPrompt' : 'grid.row.deleteRowPrompt',
        { count: rowIds.length }
      )}
      cancelText={t('button.cancel')}
      confirmText={t('button.delete')}
      onConfirm={handleDelete}
      confirmTestId='delete-row-confirm-button'
    />
  );
}

export default DeleteRowConfirm;
