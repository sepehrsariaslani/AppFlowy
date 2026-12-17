import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseContextOptional } from '@/application/database-yjs';
import { UIVariant } from '@/application/types';
import DatabasePrintTemplatesDialog from '@/components/database/print/DatabasePrintTemplatesDialog';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';

export function useDatabasePrintTemplatesMenu() {
  const { t } = useTranslation();
  const context = useDatabaseContextOptional();
  const [open, setOpen] = useState(false);
  const canManage = Boolean(context?.workspaceId && context.databasePageId) &&
    context?.variant !== UIVariant.Publish && !context?.isDashboardWidget && !context?.isDocumentBlock &&
    context?.dataSource?.type !== 'history';

  return {
    menuItem: canManage ? (
      <DropdownMenuItem data-testid='database-print-templates-settings' onSelect={() => setOpen(true)}>
        {t('databasePrint.settingsAction')}
      </DropdownMenuItem>
    ) : null,
    dialog: open ? <DatabasePrintTemplatesDialog open={open} onOpenChange={setOpen} /> : null,
  };
}
