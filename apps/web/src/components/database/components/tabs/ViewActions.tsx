import { useTranslation } from 'react-i18next';

import { View } from '@/application/types';
import { ReactComponent as DeleteIcon } from '@/assets/icons/delete.svg';
import { ReactComponent as DuplicateIcon } from '@/assets/icons/duplicate.svg';
import { ReactComponent as LinkIcon } from '@/assets/icons/link.svg';
import { ReactComponent as EditIcon } from '@/assets/icons/edit.svg';
import { DatabaseViewCreationHint } from '@/components/_shared/DatabaseViewCreationItem';
import {
  DropdownMenuGroup, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';

import { mobileViewAppearances, type MobileViewAppearance } from './mobile-view-appearance';
import { useCopyDatabaseViewLink } from './useCopyDatabaseViewLink';

export function DatabaseViewActions({
  onOpenRenameModal,
  onOpenDeleteModal,
  onDuplicate,
  view,
  deleteDisabled,
  duplicateDisabled,
  duplicateDisabledReason,
  appearance,
  readOnly,
}: {
  deleteDisabled: boolean;
  appearance?: { mode: MobileViewAppearance; setMode: (mode: MobileViewAppearance) => void };
  readOnly?: boolean;
  duplicateDisabled?: boolean;
  duplicateDisabledReason?: string;
  view: View;
  onDuplicate?: (viewId: string) => void;
  onOpenRenameModal: (view: View) => void;
  onOpenDeleteModal: (viewId: string) => void;
}) {
  const { t } = useTranslation();
  const { canCopyViewLink, copyViewLink } = useCopyDatabaseViewLink();

  return (
    <DropdownMenuGroup>
      {appearance && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('databaseMobileAppearance.action')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={appearance.mode}
              aria-label={t('databaseMobileAppearance.browserOnly')}
              onValueChange={(value) => {
                const selected = mobileViewAppearances.find((option) => option === value);
                if (selected) appearance.setMode(selected);
              }}
            >
              {mobileViewAppearances.map((mode) => (
                <DropdownMenuRadioItem key={mode} value={mode}>
                  {t(`databaseMobileAppearance.${mode}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      {!readOnly && <DropdownMenuItem
        data-testid='database-view-action-rename'
        onSelect={() => {
          onOpenRenameModal(view);
        }}
      >
        <EditIcon />
        {t('button.rename')}
      </DropdownMenuItem>}
      {!readOnly && onDuplicate ? (
        <DatabaseViewCreationHint reason={duplicateDisabledReason}>
          <DropdownMenuItem
            data-testid='database-view-action-duplicate'
            disabled={duplicateDisabled}
            onSelect={() => {
              onDuplicate(view.view_id);
            }}
          >
            <DuplicateIcon />
            {t('button.duplicate')}
          </DropdownMenuItem>
        </DatabaseViewCreationHint>
      ) : null}
      {!readOnly && canCopyViewLink ? (
        <DropdownMenuItem data-testid='database-view-action-copy-link' onSelect={() => void copyViewLink(view.view_id)}>
          <LinkIcon />
          {t('databaseViewLink.copy')}
        </DropdownMenuItem>
      ) : null}
      {!readOnly && <DropdownMenuItem
        data-testid='database-view-action-delete'
        disabled={deleteDisabled}
        variant={'destructive'}
        onSelect={() => {
          onOpenDeleteModal(view.view_id);
        }}
      >
        <DeleteIcon />
        {t('button.delete')}
      </DropdownMenuItem>}
    </DropdownMenuGroup>
  );
}
