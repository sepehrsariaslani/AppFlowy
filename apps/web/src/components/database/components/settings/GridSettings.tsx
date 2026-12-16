import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDatabaseContext } from '@/application/database-yjs';
import { DatabaseViewLayout, UIVariant } from '@/application/types';
import GridSettingGroup from '@/components/database/components/settings/GridSettingGroup';
import Layout from '@/components/database/components/settings/Layout';
import Properties from '@/components/database/components/settings/Properties';
import DatabasePrintTemplatesDialog from '@/components/database/print/DatabasePrintTemplatesDialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import RelatedSubtableSetup from './RelatedSubtableSetup';

import type { ReactNode } from 'react';

/**
 * The Grid settings rows: properties, layout and grouping (desktop's order).
 * Also rendered by a dashboard widget's settings host.
 */
export function GridSettingsItems() {
  return (
    <>
      <Properties />
      <Layout currentLayout={DatabaseViewLayout.Grid} />
      <GridSettingGroup />
    </>
  );
}

function GridSettings({ children }: { children: ReactNode }) {
  const [adding, setAdding] = useState(false);
  const [printTemplatesOpen, setPrintTemplatesOpen] = useState(false);
  const { t } = useTranslation();
  const context = useDatabaseContext();
  const canConfigure = context.canWrite === true && !context.readOnly && Boolean(context.loadViewMeta) &&
    !context.isDashboardWidget && !context.isDocumentBlock && context.dataSource?.type !== 'history';
  const canManagePrintTemplates = Boolean(context.databasePageId) && context.variant !== UIVariant.Publish &&
    !context.isDashboardWidget && !context.isDocumentBlock && context.dataSource?.type !== 'history';

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <div className={'h-7 w-7'}>{children}</div>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        onCloseAutoFocus={(e) => e.preventDefault()}
        side={'bottom'}
        align={'end'}
        className={'!min-w-[120px]'}
      >
        <DropdownMenuGroup>
          <GridSettingsItems />
          {canManagePrintTemplates && (
            <DropdownMenuItem data-testid='database-print-templates-settings' onSelect={() => setPrintTemplatesOpen(true)}>
              {t('databasePrint.settingsAction')}
            </DropdownMenuItem>
          )}
          {canConfigure && <DropdownMenuItem onSelect={() => setAdding(true)}>{t('relatedSubtables.add')}</DropdownMenuItem>}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {adding && <RelatedSubtableSetup onClose={() => setAdding(false)} />}
    {printTemplatesOpen && <DatabasePrintTemplatesDialog open={printTemplatesOpen} onOpenChange={setPrintTemplatesOpen} />}
    </>
  );
}

export default GridSettings;
