import { hambaftWorkspaceAction } from '@/lib/web-application';

export const links = [
  {
    name: 'برای تیم‌ها',
    link: '/for',
    children: [
      { name: 'تیم‌های سازمانی', link: '/for/enterprise' },
      { name: 'کسب‌وکارهای کوچک', link: '/for/small-business' },
      { name: 'استارتاپ‌ها', link: '/for/startups' },
      { name: 'تیم‌های توسعه', link: '/for/developers' },
    ],
  },
  {
    name: 'محصول',
    link: '/product',
    children: [
      { name: 'فهرست کامل قابلیت‌ها', link: '/product/all-features' },
      { name: 'مستندات و یادداشت‌ها', link: '/product/docs' },
      { name: 'پروژه‌ها و کارها', link: '/product/projects' },
      { name: 'دیتابیس‌ها و نماها', link: '/product/databases' },
      { name: 'نمای تقویم', link: '/product/calendar' },
      { name: 'جست‌وجو در فضای کار', link: '/product/search' },
      { name: 'فرم‌های داخلی', link: '/product/forms' },
      { name: 'ابزارهای هوش مصنوعی', link: '/product/ai' },
      { name: 'عامل‌های هوشمند', link: '/product/agents' },
      { name: 'جست‌وجوی هوشمند', link: '/product/enterprise-search' },
      { name: 'یادداشت جلسهٔ هوشمند', link: '/product/meeting-notes' },
      { name: 'ویکی و دانش تیمی', link: '/product/wiki' },
      { name: 'خودکارسازی‌های دیتابیس', link: '/product/automations' },
      { name: 'انتشار سایت و دامنهٔ اختصاصی', link: '/product/sites' },
    ],
  },
  {
    name: 'شرکت',
    children: [
      {
        name: 'راهنما و پشتیبانی هم‌بافت',
        link: '/help/contact',
      },
      {
        name: 'دربارهٔ هم‌بافت',
        link: '/about',
      },
      {
        name: 'تعرفه‌ها',
        link: '/plans',
      },
    ],
  },
  {
    name: 'دانلود',
    link: '/download',
    children: [
      {
        name: 'آی‌اواس و اندروید',
        link: '/download#ios-and-android',
      },

      {
        name: 'macOS',
        link: '/download#macOS',
      },

      {
        name: 'Windows',
        link: '/download#Windows',
      },

      {
        name: 'Linux',
        link: '/download#Linux',
      },
      {
        name: hambaftWorkspaceAction.label,
        link: hambaftWorkspaceAction.href,
      },
    ],
  },
  {
    name: 'منابع',
    children: [
      {
        name: 'مستندات هم‌بافت',
        link: 'https://docs.hambaft.ir/',
      },
      {
        name: 'راهنمای انتخاب نسخهٔ هم‌بافت',
        link: '/download#which-version',
      },
      {
        name: 'قالب‌های آماده',
        link: '/starter-kits',
      },
      {
        name: 'تازه‌های هم‌بافت',
        link: '/updates',
      },
      {
        name: 'سیاست حریم خصوصی AppFlowy',
        link: '/privacy',
      },
      {
        name: 'شرایط استفادهٔ AppFlowy',
        link: '/terms',
      },
    ],
  },
  {
    name: 'مقایسه',
    children: [
      {
        name: 'مقایسهٔ هم‌بافت و Notion',
        link: '/compare/hambaft-vs-notion',
      },
    ],
  },
  {
    name: 'پشتیبانی',
    children: [
      {
        name: 'راهنمای هم‌بافت',
        link: '/help',
      },
      {
        name: 'راهنما و پشتیبانی هم‌بافت',
        link: '/help/contact',
      },
    ],
  },
];
