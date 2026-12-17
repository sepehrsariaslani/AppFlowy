import { DatabaseViewLayout } from '@/application/types';
import GridSettingGroup from '@/components/database/components/settings/GridSettingGroup';
import Layout from '@/components/database/components/settings/Layout';
import Properties from '@/components/database/components/settings/Properties';
import { useDatabasePrintTemplatesMenu } from '@/components/database/print/useDatabasePrintTemplatesMenu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { useRelatedSubtableMenu } from './useRelatedSubtableMenu';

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
  const subtable = useRelatedSubtableMenu();
  const printTemplates = useDatabasePrintTemplatesMenu();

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
          {printTemplates.menuItem}
          {subtable.menuItem}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {subtable.dialog}
    {printTemplates.dialog}
    </>
  );
}

export default GridSettings;
