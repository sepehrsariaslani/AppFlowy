import { Clock3, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Favorite } from '@/components/app/favorite';
import { SidebarRecents } from '@/components/app/SidebarRecents';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function SidebarPageTabs() {
  const { t } = useTranslation();
  const tabClass = 'min-w-0 flex-1 items-center gap-1.5 px-1 text-xs data-[state=active]:font-semibold ' +
    'data-[state=active]:after:h-[2px] data-[state=active]:after:bg-text-secondary';

  return (
    <Tabs defaultValue='favorites' className='mx-2 mt-3 gap-2 border-t border-border-primary pt-2'>
      <TabsList aria-label={t('sideBar.workspace')} className='w-full justify-start gap-1 border-b border-border-primary'>
        <TabsTrigger value='favorites' className={tabClass}>
          <Star aria-hidden='true' className='h-4 w-4' />{t('sideBar.favorites')}
        </TabsTrigger>
        <TabsTrigger value='recent' className={tabClass}>
          <Clock3 aria-hidden='true' className='h-4 w-4' />{t('recentPages')}
        </TabsTrigger>
      </TabsList>
      <TabsContent value='favorites'>
        <Favorite embedded />
      </TabsContent>
      <TabsContent value='recent'>
        <SidebarRecents embedded />
      </TabsContent>
    </Tabs>
  );
}
