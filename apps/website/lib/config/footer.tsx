import { hambaftWorkspaceAction } from '@/lib/web-application';

export const links = [
  {
    name: 'شرکت',
    children: [
      {
        name: 'راهنما و تماس با هم‌بافت',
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
        name: 'راهنمای نصب هم‌بافت',
        link: 'https://docs.hambaft.ir/',
      },
      {
        name: 'قالب‌های آماده',
        link: '/starter-kits',
      },
      {
        name: 'تازه‌های هم‌بافت',
        link: '/updates',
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
