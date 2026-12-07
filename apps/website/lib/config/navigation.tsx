import { hambaftWorkspaceAction } from '@/lib/web-application';

import {
  DeveloperDocsIcon,
  ProductGuideIcon,
  TemplatesIcon,
  WhatsNewIcon,
  WebAppIcon,
  DesktopIcon,
  MobileIcon,
} from '@/components/icons/navigation-icons';

/**
 * Config for the navigation bar
 */
export const navigation: Item[] = [
  {
    name: 'محصول',
    href: '/',
    key: 'product',
  },
  {
    name: 'دانلود',
    href: '/download',
    key: 'download',
    placement: 'left',
    children: [
      {
        name: 'دانلود',
        key: 'download-group-1',

        children: [
          {
            key: '1',
            name: 'آی‌اواس و اندروید',
            href: '/download#ios-and-android',
            icon: <MobileIcon />,
            desc: '',
          },
          {
            key: '2',
            name: 'مک، ویندوز و لینوکس',
            href: '/download#macOS',
            icon: <DesktopIcon />,
            desc: '',
          },
          {
            key: '3',
            name: hambaftWorkspaceAction.label,
            href: hambaftWorkspaceAction.href,
            icon: <WebAppIcon />,
            desc: '',
          },
        ],
      },
    ],
  },
  {
    key: 'resources',
    name: 'منابع',
    children: [
      {
        key: 'resources-group-1',
        name: 'مطالب و ابزارها',
        children: [
          {
            key: 'hambaft-updates',
            name: 'تازه‌های هم‌بافت',
            desc: 'تغییرهای ثبت‌شده و وضعیت دسترسی',
            icon: <WhatsNewIcon />,
            href: '/updates',
          },
          {
            key: 'menu.updates',
          {
            key: 'hambaft-use-cases',
            name: 'کاربردهای هم‌بافت',
            desc: 'با نمونهٔ مدیریت پروژه یا برنامه‌ریزی محتوا شروع کنید',
            icon: <ProductGuideIcon />,
            href: '/use-cases',
          },
          {
            key: 'menu.templates',
            name: 'قالب‌های آماده',
            desc: 'صفحه‌های آماده برای شروع کار',
            icon: <TemplatesIcon />,
            href: '/starter-kits',
          },
        ],
      },
      {
        key: 'resources-group-2',
        name: 'آموزش',
        children: [
          {
            key: 'hambaft-content-planning',
            name: 'برنامه‌ریزی محتوا',
            desc: 'نمونهٔ جدول انتشار برای تیم محتوا',
            icon: <ProductGuideIcon />,
            href: '/use-cases/content-planning',
          },
          {
            key: 'hambaft-help',
            name: 'راهنمای هم‌بافت',
            desc: 'ورود، شروع کار و رفع مشکل',
            icon: <ProductGuideIcon />,
            href: '/help',
          },
          {
            key: '1',
            name: 'مستندات هم‌بافت',
            desc: 'راهنما و آموزش فارسی هم‌بافت',
            icon: <ProductGuideIcon />,
            href: 'https://docs.hambaft.ir/',
          },
          {
            key: '2',
            name: 'مستندات فنی هم‌بافت',
            desc: 'اسناد فنی و راهنمای نصب هم‌بافت',
            icon: <DeveloperDocsIcon />,
            href: 'https://docs.hambaft.ir/',
          },
        ],
      },
      {
        key: 'featured',
        name: 'پیشنهادهای هم‌بافت',
        children: [
          {
            key: 'hambaft-featured-project',
            name: 'یک پروژهٔ نمونه',
            href: '/use-cases/project-management',
            image: { src: '/images/hambaft-resource-project.svg', alt: '' },
          },
          {
            key: 'hambaft-featured-help',
            name: 'راهنمای شروع به کار با هم‌بافت',
            href: '/help',
            image: { src: '/images/hambaft-resource-help.svg', alt: '' },
          },
          {
            key: 'hambaft-featured-templates',
            name: 'قالب‌های فارسی برای شروع',
            href: '/starter-kits',
            image: { src: '/images/hambaft-resource-templates.svg', alt: '' },
          },
        ],
      },
    ],
  },
  {
    name: 'تعرفه‌ها',
    href: '/plans',
    key: 'pricing',
  },
  {
    name: 'راهنمای نصب',
    href: 'https://docs.hambaft.ir/',
    key: 'self-host',
  },
];

export interface Item {
  href?: string;
  children?: Item[];
  key: string;
  name: string;
  desc?: string;
  placement?: 'left' | 'right' | 'center';
  icon?: React.ReactNode;
  image?: {
    src: string;
    alt: string;
  };
}
