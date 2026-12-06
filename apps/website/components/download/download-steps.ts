import { StaticImageData } from 'next/image';
import macImg1 from '@/assets/images/download/mac-download-step-1.webp';
import macImg2 from '@/assets/images/download/mac-download-step-2.webp';
import macImg3 from '@/assets/images/download/mac-download-step-3.webp';

import winImg1 from '@/assets/images/download/win-download-step-1.webp';
import winImg2 from '@/assets/images/download/win-download-step-2.webp';
import winImg3 from '@/assets/images/download/win-download-step-3.webp';

import linuxImg1 from '@/assets/images/download/linux-download-step-1.webp';
import linuxImg2 from '@/assets/images/download/linux-download-step-2.webp';
import linuxImg3 from '@/assets/images/download/linux-download-step-3.webp';

export type DesktopOS = 'macos' | 'windows' | 'linux';

export interface DownloadStep {
  title: string;
  description: string;
  image?: StaticImageData;
}

const manualDownloadStep = {
  title: '۱. انتخاب بسته',
  description: 'بستهٔ مناسب سیستم‌عامل‌تان را از بخش بالا یا صفحهٔ رسمی AppFlowy انتخاب کنید.'
};

export function getOsFromName(name?: string): DesktopOS {
  const normalized = name?.toLowerCase().replaceAll(' ', '');

  if (normalized?.includes('windows')) return 'windows';
  if (normalized?.includes('linux')) return 'linux';
  return 'macos';
}

export function getDownloadSteps(os: DesktopOS): DownloadStep[] {
  switch (os) {
    case 'windows':
      return [
        {
          ...manualDownloadStep,
          image: winImg1,
        },
        {
          title: '۲. نصب AppFlowy',
          description: `فایل نصب ویندوز با پسوند ‎.exe را از پوشهٔ دریافت‌ها باز کنید و مراحل نصب را دنبال کنید.`,
          image: winImg2,
        },
        {
          title: '۳. باز کردن AppFlowy',
          description: `از منوی Start ویندوز، AppFlowy را باز کنید.`,
          image: winImg3,
        },
      ];
    case 'linux':
      return [
        {
          ...manualDownloadStep,
          image: linuxImg1,
        },
        {
          title: '۲. نصب AppFlowy',
          description: `بستهٔ لینوکس را متناسب با توزیع خود انتخاب و نصب کنید: AppImage، ‎.deb یا ‎.rpm.`,
          image: linuxImg2,
        },
        {
          title: '۳. باز کردن AppFlowy',
          description: `از فهرست برنامه‌های لینوکس، AppFlowy را باز کنید.`,
          image: linuxImg3,
        },
      ];
    case 'macos':
    default:
      return [
        { ...manualDownloadStep, image: macImg1 },
        {
          title: '۲. نصب AppFlowy',
          description: `فایل AppFlowy.dmg را باز کنید و AppFlowy را به پوشهٔ Applications بکشید.`,
          image: macImg2,
        },
        {
          title: '۳. باز کردن AppFlowy',
          description: `از پوشهٔ Applications مک، AppFlowy را باز کنید.`,
          image: macImg3,
        },
      ];
  }
}
