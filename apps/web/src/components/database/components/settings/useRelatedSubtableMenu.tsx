import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseContextOptional } from '@/application/database-yjs';
import { UIVariant } from '@/application/types';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';

import RelatedSubtableSetup from './RelatedSubtableSetup';

export function useRelatedSubtableMenu() {
  const [open, setOpen] = useState(false);
  const { t } = useTranslation();
  const context = useDatabaseContextOptional();
  const canConfigure = context?.canWrite === true && !context.readOnly && Boolean(context.loadViewMeta) &&
    context.variant !== UIVariant.Publish && !context.isDashboardWidget && !context.isDocumentBlock &&
    context.dataSource?.type !== 'history';

  return {
    menuItem: canConfigure ? <DropdownMenuItem onSelect={() => setOpen(true)}>{t('relatedSubtables.add')}</DropdownMenuItem> : null,
    dialog: open ? <RelatedSubtableSetup onClose={() => setOpen(false)} /> : null,
  };
}
