import { DatabaseViewLayout } from '@/application/types';
import Layout from '@/components/database/components/settings/Layout';
import ListKeyboardProperties from '@/components/database/components/settings/ListKeyboardProperties';
import ListLayoutSettings from '@/components/database/components/settings/ListLayoutSettings';
import ListSettingGroup from '@/components/database/components/settings/ListSettingGroup';
import { useRelatedSubtableMenu } from '@/components/database/components/settings/useRelatedSubtableMenu';
import { useDatabasePrintTemplatesMenu } from '@/components/database/print/useDatabasePrintTemplatesMenu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import type { ReactNode } from 'react';

/** The List settings rows; also rendered by a dashboard widget's settings host. */
export function ListSettingsItems() {
  return (
    <>
      <ListKeyboardProperties />
      <Layout currentLayout={DatabaseViewLayout.List}>
        <ListLayoutSettings />
      </Layout>
      <ListSettingGroup />
    </>
  );
}

function ListSettings({ children }: { children: ReactNode }) {
  const printTemplates = useDatabasePrintTemplatesMenu();
  const subtable = useRelatedSubtableMenu();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <div className='h-7 w-7'>{children}</div>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align='end'
          className='!min-w-[120px]'
          onCloseAutoFocus={(event) => event.preventDefault()}
          side='bottom'
        >
          <DropdownMenuGroup>
            <ListSettingsItems />
            {printTemplates.menuItem}
            {subtable.menuItem}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {printTemplates.dialog}
      {subtable.dialog}
    </>
  );
}

export default ListSettings;
