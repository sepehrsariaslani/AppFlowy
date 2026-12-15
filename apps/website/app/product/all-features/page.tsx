import type { Metadata } from 'next';
import Link from 'next/link';

import SeoData from '@/components/layout/seo-data';
import HambaftFeatureDirectory, { type FeatureCoverage } from '@/components/product/hambaft-feature-directory';
import featureCoverage from '@/data/hambaft-feature-coverage.json';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const title = 'فهرست ۳۲۶ قابلیت بررسی‌شده | هم‌بافت';
const description =
  'وضعیت ۳۲۶ قابلیت بررسی‌شده در شاخهٔ اصلی هم‌بافت را جست‌وجو کنید؛ موجود، جزئی، خارج از دامنه یا هنوز پیاده‌نشده.';
const path = '/product/all-features';
const auditDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'long', timeZone: 'UTC' })
  .format(new Date(featureCoverage.generatedAt + 'T00:00:00Z'));
const auditSource = `https://github.com/sepehrsariaslani/AppFlowy/blob/${featureCoverage.sourceRevision}/${featureCoverage.sourceFile}`;

export const metadata: Metadata = hambaftPageMetadata(path, title, description);

export default function HambaftAllFeaturesPage() {
  return (
    <div lang='fa' dir='rtl' className='mx-auto w-full max-w-[1240px] px-4 pb-20 pt-24 sm:px-7 sm:pt-32'>
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <header className='mx-auto max-w-[850px] text-center'>
        <p className='text-sm font-semibold text-text-secondary'>راهنمای انتخاب هم‌بافت</p>
        <h1 className='text-style-h1 mt-4 font-bold leading-tight text-text-primary'>
          فهرست ۳۲۶ قابلیت بررسی‌شده و وضعیت هم‌بافت
        </h1>
        <p className='mx-auto mt-5 max-w-[740px] text-base leading-8 text-text-secondary'>
          این موجودی تحلیلی ۳۲۶ موردی از صفحات رسمی راهنما، محصول و تازه‌های Notion گردآوری شده است. وضعیت هر مورد با
          موجودی فنی شاخهٔ اصلی هم‌بافت سنجیده شده تا دامنهٔ پشتیبانی روشن باشد.
        </p>
        <p className='mx-auto mt-3 max-w-[740px] text-sm leading-7 text-text-secondary'>
          این صفحه ممیزی هم‌بافت است و تأیید Notion یا فهرست رسمی و جامع آن محصول محسوب نمی‌شود. منابع:{' '}
          <a
            href='https://www.notion.com/product/all-features'
            target='_blank'
            rel='noreferrer'
            className='font-semibold text-text-primary underline underline-offset-4'
          >
            نمایهٔ امکانات Notion
          </a>
          {' · '}
          <a
            href='https://www.notion.com/help'
            target='_blank'
            rel='noreferrer'
            className='font-semibold text-text-primary underline underline-offset-4'
          >
            راهنمای Notion
          </a>
          {' · '}
          <a
            href='https://www.notion.com/releases'
            target='_blank'
            rel='noreferrer'
            className='font-semibold text-text-primary underline underline-offset-4'
          >
            تازه‌های Notion
          </a>
          .
        </p>
      </header>

      <section
        aria-label='توضیح مبنای وضعیت قابلیت‌ها'
        className='mx-auto mt-8 max-w-[1000px] rounded-xl border border-border bg-gray-50 p-4 text-sm leading-7 text-text-secondary sm:p-5'
      >
        این وضعیت‌ها نتیجهٔ ممیزی کد شاخهٔ اصلی هستند؛ فعال‌بودن در نسخهٔ زنده، سرویس ابری، حساب یا همهٔ پلتفرم‌ها را
        تضمین نمی‌کنند. «موجود یا معادل» به معنای برابری کامل با Notion نیست. موارد جزئی، غایب یا بیرون از دامنهٔ اپ
        قابلیت آمادهٔ فروش هم‌بافت محسوب نمی‌شوند.
        <p className='mt-2' data-testid='hambaft-feature-audit-source'>
          تاریخ این ممیزی: <time dateTime={featureCoverage.generatedAt}>{auditDate}</time>
          {' · '}
          <a href={auditSource} className='inline-block rounded font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
            دیدن منبع همین ممیزی در گیت‌هاب
          </a>
        </p>
      </section>

      <nav aria-label='نمونه‌های عملی هم‌بافت' className='mx-auto mt-4 flex max-w-[1000px] flex-wrap gap-x-5 gap-y-1 px-2 text-sm text-text-primary'>
        <Link href='/use-cases' className='inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دیدن نمونه‌های کاربردی
        </Link>
        <Link href='/starter-kits' className='inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دیدن قالب‌ها و فایل‌های نمونه
        </Link>
      </nav>

      <HambaftFeatureDirectory
        features={featureCoverage.features as FeatureCoverage[]}
        statusCounts={featureCoverage.statusCounts}
      />
    </div>
  );
}
