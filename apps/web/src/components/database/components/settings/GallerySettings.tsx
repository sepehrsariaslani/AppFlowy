import { Children } from 'react';
import { useTranslation } from 'react-i18next';

import { DatabaseViewLayout } from '@/application/types';
import GalleryLayoutSettings, {
  GALLERY_POPOVER_SHELL_CLASS_NAME,
} from '@/components/database/components/settings/GalleryLayoutSettings';
import GallerySettingGroup from '@/components/database/components/settings/GallerySettingGroup';
import Layout from '@/components/database/components/settings/Layout';
import Properties from '@/components/database/components/settings/Properties';
import { useRelatedSubtableMenu } from '@/components/database/components/settings/useRelatedSubtableMenu';
import { useDatabasePrintTemplatesMenu } from '@/components/database/print/useDatabasePrintTemplatesMenu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

import type { ReactNode } from 'react';

/** The Gallery settings rows; also rendered by a dashboard widget's settings host. */
export function GallerySettingsItems() {
  return (
    <>
      <Properties gallery />
      <Layout currentLayout={DatabaseViewLayout.Gallery}>
        <GalleryLayoutSettings />
      </Layout>
      <GallerySettingGroup />
    </>
  );
}

export function GallerySettings({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const printTemplates = useDatabasePrintTemplatesMenu();
  const subtable = useRelatedSubtableMenu();
  const settingsLabel = t('settings.title');
  const trigger = Children.only(children);

  return (
    <>
      <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger aria-label={settingsLabel} asChild>
            {trigger}
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{settingsLabel}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent
        align='end'
        className={cn(GALLERY_POPOVER_SHELL_CLASS_NAME, 'w-[240px] !min-w-[240px] p-2')}
        side='bottom'
      >
        <DropdownMenuGroup>
          <GallerySettingsItems />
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

export default GallerySettings;
