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
    name: 'برای تیم‌ها',
    href: '/for',
    key: 'audiences',
    children: [
      {
        key: 'hambaft-audience-pages',
        name: 'مسیرهای کاری',
        children: [
          {
            key: 'audience-enterprise',
            name: 'تیم‌های سازمانی',
            desc: 'بررسی نیازها و وضعیت نسخه',
            icon: <ProductGuideIcon />,
            href: '/for/enterprise',
          },
          {
            key: 'audience-small-business',
            name: 'کسب‌وکارهای کوچک',
            desc: 'فروش، مشتری و دخل‌وخرج',
            icon: <ProductGuideIcon />,
            href: '/for/small-business',
          },
          {
            key: 'audience-startups',
            name: 'استارتاپ‌ها',
            desc: 'برنامه‌ریزی محصول و محتوا',
            icon: <ProductGuideIcon />,
            href: '/for/startups',
          },
          {
            key: 'audience-developers',
            name: 'تیم‌های توسعه',
            desc: 'کارهای فنی و دانش پروژه',
            icon: <DeveloperDocsIcon />,
            href: '/for/developers',
          },
        ],
      },
    ],
  },
  {
    name: 'محصول',
    key: 'product',
    href: '/product',
    children: [
      {
        key: 'product-pages',
        name: 'امکانات فضای کار',
        children: [
          {
            key: 'product-all-features',
            name: 'فهرست کامل قابلیت‌ها',
            desc: 'وضعیت ۳۲۶ قابلیت بررسی‌شده',
            icon: <ProductGuideIcon />,
            href: '/product/all-features',
          },
          {
            key: 'product-docs',
            name: 'مستندات و یادداشت‌ها',
            desc: 'صفحه‌ها و دانش تیمی',
            icon: <ProductGuideIcon />,
            href: '/product/docs',
          },
          {
            key: 'product-projects',
            name: 'پروژه‌ها و کارها',
            desc: 'برنامه‌ریزی و پیگیری اجرا',
            icon: <ProductGuideIcon />,
            href: '/product/projects',
          },
          {
            key: 'product-databases',
            name: 'دیتابیس‌ها و نماها',
            desc: 'اطلاعات ساختاریافته برای کار تیم',
            icon: <ProductGuideIcon />,
            href: '/product/databases',
          },
          {
            key: 'product-calendar',
            name: 'نمای تقویم',
            desc: 'موعدها در نمای همان دیتابیس',
            icon: <ProductGuideIcon />,
            href: '/product/calendar',
          },
          {
            key: 'product-search',
            name: 'جست‌وجو در فضای کار',
            desc: 'یافتن عنوان صفحه‌های مجاز',
            icon: <ProductGuideIcon />,
            href: '/product/search',
          },
          {
            key: 'product-forms',
            name: 'فرم‌های داخلی',
            desc: 'ثبت پاسخ در دیتابیس فضای کار',
            icon: <ProductGuideIcon />,
            href: '/product/forms',
          },
          {
            key: 'product-ai',
            name: 'ابزارهای هوش مصنوعی',
            desc: 'قابلیت‌های انتخابی نسخه‌های پشتیبانی‌شده',
            icon: <ProductGuideIcon />,
            href: '/product/ai',
          },
          {
            key: 'product-agents',
            name: 'عامل‌های هوشمند',
            desc: 'اجرای محلی و دستی در نسخهٔ نصبی',
            icon: <ProductGuideIcon />,
            href: '/product/agents',
          },
          {
            key: 'product-enterprise-search',
            name: 'جست‌وجوی هوشمند',
            desc: 'مرور محدود نتیجه‌ها همراه با منبع',
            icon: <ProductGuideIcon />,
            href: '/product/enterprise-search',
          },
          {
            key: 'product-meeting-notes',
            name: 'یادداشت جلسهٔ هوشمند',
            desc: 'وضعیت فعال‌سازی در سرویس وب',
            icon: <ProductGuideIcon />,
            href: '/product/meeting-notes',
          },
          {
            key: 'product-wiki',
            name: 'ویکی و دانش تیمی',
            desc: 'نمای محدود محلی صفحه‌های موجود',
            icon: <ProductGuideIcon />,
            href: '/product/wiki',
          },
          {
            key: 'product-automations',
            name: 'خودکارسازی‌های دیتابیس',
            desc: 'قواعد محدود در نسخهٔ نصبی محلی',
            icon: <ProductGuideIcon />,
            href: '/product/automations',
          },
          {
            key: 'product-sites',
            name: 'انتشار سایت و دامنهٔ اختصاصی',
            desc: 'وضعیت سایت‌ساز عمومی و فرم‌های روی سایت',
            icon: <ProductGuideIcon />,
            href: '/product/sites',
          },
        ],
      },
      {
        key: 'product-start',
        name: 'شروع و آشنایی',
        children: [
          {
            key: 'product-templates',
            name: 'قالب‌های آماده',
            desc: 'گالری قالب‌های هم‌بافت',
            icon: <TemplatesIcon />,
            href: '/templates',
          },
          {
            key: 'product-use-cases',
            name: 'کاربردهای هم‌بافت',
            desc: 'نمونه‌های کاربردی برای شروع',
            icon: <ProductGuideIcon />,
            href: '/use-cases',
          },
          {
            key: 'product-comparison',
            name: 'مقایسه با Notion',
            desc: 'بررسی تفاوت‌ها و مسیر انتقال',
            icon: <ProductGuideIcon />,
            href: '/compare/hambaft-vs-notion',
          },
        ],
      },
    ],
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
    name: 'راهنمای انتخاب نسخهٔ هم‌بافت',
    href: '/download#which-version',
    key: 'version-guide',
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
