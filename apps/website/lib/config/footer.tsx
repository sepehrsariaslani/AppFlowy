import Twitter from '@/components/icons/twitter';
import Github from '@/components/icons/github';
import Discord from '@/components/icons/discord';
import { hambaftWorkspaceAction } from '@/lib/web-application';
import Youtube from '@/components/icons/youtube';

export const externalLinks = [
  {
    key: 'discord',
    icon: (
      <i className={'text-white'}>
        <Discord />
      </i>
    ),
    link: 'https://discord.gg/9Q2xaN37tV',
  },
  {
    key: 'youtube',
    icon: (
      <i className={'text-white'}>
        <Youtube />
      </i>
    ),
    link: 'https://www.youtube.com/@AppFlowyHQ',
  },
  {
    key: 'twitter',
    icon: (
      <i className={'text-white'}>
        <Twitter />
      </i>
    ),
    link: 'https://twitter.com/appflowy',
  },

  {
    key: 'github',
    icon: (
      <i className={'text-white'}>
        <Github />
      </i>
    ),
    link: 'https://github.com/AppFlowy-IO/appflowy',
  },
];

export const links = [
  {
    name: 'شرکت',
    children: [
      {
        name: 'تماس با AppFlowy',
        link: 'mailto:support@appflowy.io',
      },
      {
        name: 'دربارهٔ هم‌بافت',
        link: '/about',
      },
      {
        name: 'سیاست حریم خصوصی AppFlowy',
        link: '/privacy',
      },
      {
        name: 'شرایط استفادهٔ AppFlowy',
        link: '/terms',
      },
      {
        name: 'فرصت‌های شغلی AppFlowy',
        link: '/join',
        badge: 1,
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
        name: 'راهنمای AppFlowy',
        link: 'https://appflowy.com/guide/getting-started-with-appflowy',
      },
      {
        name: 'مستندات فنی AppFlowy',
        link: 'https://appflowy.com/docs/Step-by-step-Self-Hosting-Guide---From-Zero-to-Production',
      },
      {
        name: 'قالب‌های آماده',
        link: '/starter-kits',
      },
      {
        name: 'ویدیوهای AppFlowy',
        link: 'https://www.youtube.com/@AppFlowyHQ',
      },
      {
        name: 'تازه‌های هم‌بافت',
        link: '/updates',
      },
      {
        name: 'تازه‌های AppFlowy',
        link: '/what-is-new',
      },
      {
        name: 'اتصال Zapier به AppFlowy',
        link: 'https://zapier.com/apps/appflowy/integrations',
      },
      {
        name: 'بلوک‌های AppFlowy',
        link: '/appflowy-blocks',
      },
      {
        name: 'خوراک خبرهای AppFlowy',
        link: '/blog/feed.xml',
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
      {
        name: 'مقایسهٔ AppFlowy و Notion',
        link: '/compare/notion-vs-appflowy',
      },
      {
        name: 'مقایسهٔ AppFlowy و Confluence',
        link: '/compare/appflowy-vs-confluence',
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
        name: 'پشتیبانی AppFlowy',
        link: 'mailto:support@appflowy.io',
      },
      {
        name: 'راهنما و پشتیبانی هم‌بافت',
        link: '/help/contact',
      },
      {
        name: 'گزارش خطا به AppFlowy',
        link: 'https://github.com/AppFlowy-IO/AppFlowy/issues/new/choose',
      },
      {
        name: 'درخواست قابلیت از AppFlowy',
        link: 'https://github.com/AppFlowy-IO/AppFlowy/issues/new/choose',
      },
      {
        name: 'انجمن AppFlowy',
        link: 'https://discord.gg/9Q2xaN37tV',
      },
      {
        name: 'گفت‌وگوهای AppFlowy',
        link: 'https://forum.appflowy.com/',
      },
    ],
  },
];
