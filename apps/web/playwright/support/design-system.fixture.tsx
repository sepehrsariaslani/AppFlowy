import { createInstance } from 'i18next';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import fa from '@/@types/translations/fa.json';
import en from '@/@types/translations/en.json';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription, DialogHeader, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import '@/styles/global.css';

const language = createInstance();
await language.use(initReactI18next).init({
  lng: 'fa', fallbackLng: 'en', resources: {
    fa: { translation: fa }, en: { translation: en },
  },
});
document.documentElement.setAttribute('data-dark-mode', String(matchMedia('(prefers-color-scheme: dark)').matches));

function Fixture() {
  const [selected, setSelected] = useState(-1);
  return (
    <main className='min-h-screen bg-surface-primary text-text-primary p-4 flex flex-col gap-4' data-testid='fixture'>
      <h1 className='text-lg font-semibold'>کنترل‌های مشترک</h1>
      <Tabs defaultValue='first'>
        <TabsList>
          <TabsTrigger value='first'>اول</TabsTrigger>
          <TabsTrigger value='disabled' disabled>غیرفعال</TabsTrigger>
          <TabsTrigger value='last'>آخر</TabsTrigger>
        </TabsList>
        <TabsContent value='first'>صفحه اول</TabsContent>
        <TabsContent value='last'>صفحه آخر</TabsContent>
      </Tabs>
      <div className='flex flex-wrap gap-2'>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button>منو</Button></DropdownMenuTrigger>
          <DropdownMenuContent align='start'>
            {Array.from({ length: 40 }, (_, index) => (
              <DropdownMenuItem key={index} disabled={index === 1} onSelect={() => setSelected(index)}>
                گزینه {index}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Popover>
          <PopoverTrigger asChild><Button>پنل</Button></PopoverTrigger>
          <PopoverContent align='start' data-testid='fixture-popover' className='p-3'>
            <p className='break-words'>متن پنل در عرض کوچک</p>
          </PopoverContent>
        </Popover>
        <Dialog>
          <DialogTrigger asChild><Button>پنجره</Button></DialogTrigger>
          <DialogContent size='sm'>
            <DialogHeader>
              <DialogTitle className='pe-12'>تنظیمات</DialogTitle>
              <DialogDescription>توضیحات تنظیمات</DialogDescription>
            </DialogHeader>
            <DialogFooter><DialogClose asChild><Button>تأیید</Button></DialogClose></DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <output data-testid='selection'>{selected}</output>
      <Progress value={65} aria-label='پیشرفت' variant='primary' />
      <Progress role='progressbar' aria-label='در حال بارگذاری' variant='primary' />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <I18nextProvider i18n={language}><Fixture /></I18nextProvider>
);
