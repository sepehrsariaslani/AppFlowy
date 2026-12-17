
import { DatabaseViewLayout } from '@/application/types';
import { useDatabasePrintTemplatesMenu } from '@/components/database/print/useDatabasePrintTemplatesMenu';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

import Layout from './Layout';

import type { ReactNode } from 'react';

/** Flutter's Form settings expose Layout, without row properties or grouping. */
export default function FormSettings({ children }: { children: ReactNode }) {
  const printTemplates = useDatabasePrintTemplatesMenu();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <div className='h-7 w-7'>{children}</div>
        </DropdownMenuTrigger>
        <DropdownMenuContent side='bottom' align='center' sideOffset={8} className='w-60' data-testid='form-settings-menu'>
          <DropdownMenuGroup>
            <Layout currentLayout={DatabaseViewLayout.Form} />
            {printTemplates.menuItem}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {printTemplates.dialog}
    </>
  );
}
