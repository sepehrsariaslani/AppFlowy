import Link from 'next/link';

import StarterSamplePreview from './starter-sample-preview';

import SeoData from '@/components/layout/seo-data';
import LocalTopicFinder from '@/components/shared/local-topic-finder';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

const title = 'قالب‌های شروع هم‌بافت | Hambaft';
const description =
  'قالب‌های فارسی برای فاکتور فروش، پروژه، محتوا، مشتری، جلسه و دخل‌وخرج؛ فایل‌های CSV را بگیرید و جدول شروع بسازید.';

export const metadata = hambaftPageMetadata('/starter-kits', title, description);

const searchKeywords = {
  projects: 'پروژه کار تسک کانبان مسئول',
  'project-costs': 'هزینه پروژه پرداخت بودجه فاکتور زیرجدول مبلغ',
  'client-approval': 'تایید تحویل مشتری آژانس استودیو بازبینی بازخورد',
  content: 'محتوا وبلاگ انتشار شبکه اجتماعی',
  'customer-follow-up': 'مشتری فروش پیام تماس پاسخ',
  'meeting-follow-up': 'جلسه تصمیم پیگیری صورت جلسه',
  'income-expense': 'مالی بودجه درآمد دریافت هزینه دخل خرج',
  invoice: 'فاکتور فروش صورت حساب صورتحساب مشتری کالا ردیف اقلام مالیات',
} as const;

const starterGroups = [
  { id: 'projects-and-teams', title: 'پروژه و کار تیمی' },
  { id: 'clients', title: 'مشتری و تحویل' },
  { id: 'money', title: 'هزینه و دخل‌وخرج' },
  { id: 'publishing', title: 'محتوا و انتشار' },
] as const;

const starters = [
  {
    id: 'projects',
    group: 'projects-and-teams',
    title: 'مدیریت کارهای پروژه',
    summary: 'با یک فهرست کوچک شروع کنید و معلوم کنید هر کار دست کیست و چه زمانی باید تحویل شود.',
    fields: ['عنوان کار', 'وضعیت', 'مسئول', 'موعد', 'یادداشت'],
    example: 'بازبینی صفحهٔ محصول، در حال انجام',
    filename: 'hambaft-project-work.csv',
  },
  {
    id: 'project-costs',
    group: 'money',
    title: 'ثبت هزینه‌های پروژه',
    summary: 'هزینه‌ها را با نام پروژه، مبلغ و وضعیت پرداخت در یک جدول مشترک ثبت کنید.',
    fields: ['شرح هزینه', 'نام پروژه', 'مبلغ', 'دسته', 'تاریخ ثبت', 'وضعیت پرداخت'],
    example: 'چاپ پوستر، بازطراحی سایت، ۲۵۰٬۰۰۰، پرداخت‌شده',
    filename: 'hambaft-project-costs.csv',
  },
  {
    id: 'content',
    group: 'publishing',
    title: 'برنامهٔ انتشار محتوا',
    summary: 'ایده‌ها و وضعیت آماده‌سازی را کنار شبکهٔ انتشار و تاریخ برنامه‌ریزی نگه دارید.',
    fields: ['عنوان محتوا', 'کانال', 'وضعیت', 'روز انتشار', 'یادداشت'],
    example: 'راهنمای خرید، وبلاگ',
    filename: 'hambaft-content-plan.csv',
  },
  {
    id: 'customer-follow-up',
    group: 'clients',
    title: 'پیگیری درخواست‌های مشتری',
    summary:
      'درخواست‌هایی را که از تماس، پیام یا مراجعهٔ حضوری می‌رسند یک‌جا ببینید و مشخص کنید کدام هنوز منتظر پاسخ است.',
    fields: ['عنوان درخواست', 'کانال', 'وضعیت', 'موعد پیگیری', 'یادداشت'],
    example: 'بررسی موجودی رنگ، در انتظار بررسی',
    filename: 'hambaft-customer-follow-up.csv',
  },
  {
    id: 'meeting-follow-up',
    group: 'projects-and-teams',
    title: 'پیگیری اقدام‌های جلسه',
    summary: 'تصمیم‌های جلسه را به کارهایی با یک مسئول و موعد مشخص تبدیل کنید.',
    fields: ['اقدام', 'مسئول', 'موعد', 'وضعیت', 'تصمیم جلسه'],
    example: 'بازبینی طرح صفحهٔ ورود، تیم طراحی',
    filename: 'hambaft-meeting-follow-up.csv',
  },
  {
    id: 'client-approval',
    group: 'clients',
    title: 'تأیید تحویل مشتری',
    summary: 'برای هر خروجی مشخص کنید چه کسی پیگیر است، موعد پاسخ کی است و مشتری چه اصلاحی خواسته.',
    fields: ['خروجی', 'پروژه', 'مرحلهٔ تأیید', 'مسئول پیگیری', 'موعد پاسخ', 'بازخورد'],
    example: 'طرح صفحهٔ محصول، منتظر تأیید',
    filename: 'hambaft-client-approval.csv',
  },
  {
    id: 'income-expense',
    group: 'money',
    title: 'ثبت دخل‌وخرج ساده',
    summary: 'دریافتی‌ها و هزینه‌های کوچک را در یک جدول ثبت کنید و گروه هر ردیف را جدا مشخص کنید.',
    fields: ['شرح', 'نوع گردش', 'مبلغ', 'تاریخ ثبت', 'دسته', 'یادداشت'],
    example: 'چاپ پوستر، هزینه، ۲۵۰٬۰۰۰',
    filename: 'hambaft-income-expense.csv',
  },
  {
    id: 'invoice',
    group: 'money',
    title: 'فاکتور فروش با جدول اقلام',
    summary: 'دو جدول نمونه برای سربرگ فاکتور و ردیف کالا بگیرید و بعد آن‌ها را با زیرجدول به هم وصل کنید.',
    fields: [
      'شماره فاکتور',
      'نام مشتری',
      'تاریخ صدور',
      'تاریخ سررسید',
      'وضعیت',
      'جمع پیش از مالیات',
      'مالیات',
      'مبلغ نهایی',
      'یادداشت',
    ],
    example: 'INV-1405-0001، مشتری نمونه ۱، پیش‌نویس',
    filename: 'hambaft-invoices.csv',
  },
] as const;

const starterGroupCatalog = starterGroups.map((group) => ({
  ...group,
  entries: starters.filter((starter) => starter.group === group.id),
}));
const starterCountFormat = new Intl.NumberFormat('fa-IR');

const invoiceItemFields = ['شماره فاکتور', 'شرح کالا', 'تعداد', 'بهای واحد', 'تخفیف', 'درصد مالیات'] as const;

export default function HambaftStarterKitsPage() {
  return (
    <div
      lang='fa'
      dir='rtl'
      data-testid='hambaft-starters'
      className='mx-auto w-full max-w-[1160px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema('/starter-kits', title, description)} />
      <header className='mb-8 max-w-[660px]'>
        <h1 className='text-style-h1 font-bold text-text-primary'>قالب‌های شروع هم‌بافت</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          به‌جای جدول خالی، با یک نمونهٔ فارسی شروع کنید. این فایل‌ها رایگان‌اند و چند ردیف نمونه دارند که می‌توانید با
          کارهای خودتان جایگزین کنید.
        </p>
        <p className='mt-3 text-sm leading-7 text-text-secondary'>
          فایل‌های این صفحه با قالب‌های قابل‌پیش‌نمایش گالری فرق دارند.{' '}
          <Link href='/templates' data-testid='hambaft-starter-gallery' className='font-medium underline underline-offset-4'>
            دیدن گالری قالب‌ها
          </Link>
        </p>
      </header>
      <LocalTopicFinder
        topics={starters.map(({ id, title, fields, summary }) => ({
          id: `starter-${id}`,
          label: title,
          terms: `${searchKeywords[id]} ${fields.join(' ')} ${summary}`,
        }))}
        testId='hambaft-starter-search'
        labels={{
          title: 'قالب مناسب کارتان را پیدا کنید',
          placeholder: 'مثلاً پروژه، جلسه یا هزینه',
          results: 'قالب‌های مطابق جست‌وجو',
          empty: 'قالبی پیدا نشد. واژهٔ کوتاه‌تری وارد کنید یا فهرست پایین را ببینید.',
          count: '{count} قالب پیدا شد.',
          clear: 'پاک کردن جست‌وجو',
        }}
      />
      <nav aria-label='گروه‌های قالب شروع' data-testid='hambaft-starter-group-nav' className='mb-8 flex flex-wrap gap-2'>
        {starterGroupCatalog.map(({ id, title, entries }) => (
          <a
            key={id}
            href={`#starter-group-${id}`}
            className='min-h-11 inline-flex items-center rounded-lg border border-border px-3 text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
          >
            {title}
            <span className='ms-2 text-xs tabular-nums text-text-secondary'>
              ({starterCountFormat.format(entries.length)} قالب)
            </span>
          </a>
        ))}
      </nav>
      <div className='space-y-8'>
        {starterGroupCatalog.map((group) => (
          <section
            key={group.id}
            id={`starter-group-${group.id}`}
            aria-labelledby={`starter-group-${group.id}-title`}
            className='scroll-mt-28'
          >
            <h2 id={`starter-group-${group.id}-title`} className='text-style-h4 mb-4 font-bold text-text-primary'>
              {group.title}
            </h2>
            <div className='grid min-w-0 gap-4 md:grid-cols-2'>
              {group.entries.map(({ id, title, summary, fields, example, filename }) => (
                  <article
                    id={`starter-${id}`}
                    data-testid={`starter-${id}`}
                    aria-labelledby={`starter-${id}-title`}
                    key={id}
                    className='flex min-w-0 scroll-mt-28 flex-col items-start rounded-2xl border border-border bg-white p-5 sm:p-7'
                  >
                    <h3 id={`starter-${id}-title`} className='text-lg font-bold text-text-primary'>
                      {title}
                    </h3>
                    <p className='mt-3 text-sm leading-7 text-text-secondary'>{summary}</p>
                    <ul aria-label='ستون‌های فایل' className='mt-4 flex flex-wrap gap-2'>
                      {fields.map((field) => (
                        <li key={field} className='rounded-full border border-border bg-gray-50 px-3 py-1 text-xs'>
                          {field}
                        </li>
                      ))}
                    </ul>
                    <p className='mt-4 text-sm leading-7 text-text-secondary'>نمونه: {example}</p>
                    <a
                      href={`/starter-files/${filename}`}
                      download={filename}
                      className='mt-5 rounded-lg bg-night-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-night-blue/90 focus-visible:outline focus-visible:outline-2'
                    >
                      دریافت فایل <bdi lang='en'>CSV</bdi>
                      <span className='sr-only'> برای {title}</span>
                    </a>
                    <StarterSamplePreview
                      filename={filename}
                      fields={fields}
                      label={id === 'projects' ? 'پیش‌نمایش فایل پروژه' : `پیش‌نمایش ${title}`}
                      testId={id === 'projects' ? 'hambaft-project-csv-preview' : `hambaft-${id}-csv-preview`}
                    />
                    {id === 'projects' && (
                      <div className='mt-3 text-sm leading-7 text-text-secondary'>
                        <p>
                          با یک پروژهٔ واقعی شروع کنید: ردیف‌های نمونه را با کارهای همین هفته عوض کنید و برای هر کار یک
                          مسئول و موعد بنویسید. نام مسئول در فایل به‌تنهایی دسترسی یا اعلان ایجاد نمی‌کند.
                        </p>
                        <Link
                          href='/use-cases/project-management'
                          className='mt-3 inline-flex min-h-11 items-center rounded font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                        >
                          نمونهٔ اجرای پروژه را ببینید
                        </Link>
                      </div>
                    )}
                    {id === 'invoice' && (
                      <>
                        <a
                          href='/starter-files/hambaft-invoice-items.csv'
                          download='hambaft-invoice-items.csv'
                          className='mt-4 rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'
                        >
                          دریافت فایل CSV اقلام فاکتور
                        </a>
                        <StarterSamplePreview
                          filename='hambaft-invoice-items.csv'
                          fields={invoiceItemFields}
                          label='پیش‌نمایش ردیف‌های کالا'
                          testId='hambaft-invoice-items-csv-preview'
                        />
                        <div className='mt-3 text-sm leading-7 text-text-secondary'>
                          <p>
                            هر فایل را جداگانه وارد کنید. بعد از ساخت دو جدول، از تنظیمات نمای فاکتورها «افزودن زیرجدول»
                            را بزنید و جدول اقلام را پیوند دهید؛ سپس در صفحهٔ هر فاکتور ردیف‌هایش را اضافه یا پیوند کنید.
                          </p>
                          <p className='mt-2'>
                            شماره‌های نمونه دستی‌اند؛ فایل‌ها شماره‌گذاری خودکار و محاسبهٔ جمع را تنظیم نمی‌کنند.
                          </p>
                          <Link
                            href='/use-cases/sales-invoice'
                            className='mt-3 inline-block font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                          >
                            راهنمای ساخت فاکتور با زیرجدول
                          </Link>
                        </div>
                      </>
                    )}
                    {id === 'project-costs' && (
                      <div className='mt-3 text-sm leading-7 text-text-secondary'>
                        <p>
                          «نام پروژه» در فایل فقط متن است و ارتباط نمی‌سازد. اگر نسخهٔ وب شما زیرجدول دارد، پس از وارد
                          کردن فایل، نوع ستون مبلغ را بررسی کنید و ردیف‌ها را از داخل پروژه پیوند دهید.
                        </p>
                        <Link
                          href='/use-cases/project-management#project-subtables'
                          className='mt-3 inline-block font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                        >
                          راهنمای اتصال هزینه‌ها به پروژه
                        </Link>
                      </div>
                    )}
                    {id === 'client-approval' && (
                      <div className='mt-3 text-sm leading-7 text-text-secondary'>
                        <p>
                          این فایل فقط برای ثبت دستی است؛ برای مشتری پیام نمی‌فرستد و جای تأیید رسمی یا قرارداد نیست.
                        </p>
                        <Link
                          href='/use-cases/client-approval'
                          className='mt-3 inline-block font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                        >
                          نمونهٔ پیگیری تحویل را ببینید
                        </Link>
                      </div>
                    )}
                    {id === 'customer-follow-up' && (
                      <p className='mt-3 text-sm leading-7 text-text-secondary'>
                        این فایل نمونه هیچ نام یا شماره‌ای ندارد و یادآوری، پیام یا تماس خودکار راه نمی‌اندازد.
                      </p>
                    )}
                    {id === 'customer-follow-up' && (
                      <Link
                        href='/use-cases/customer-follow-up'
                        className='mt-3 text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                      >
                        نمونهٔ پیگیری مشتری را ببینید
                      </Link>
                    )}
                    {id === 'meeting-follow-up' && (
                      <Link
                        href='/use-cases/meeting-follow-up'
                        className='mt-3 text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                      >
                        نمونهٔ پیگیری جلسه را ببینید
                      </Link>
                    )}
                    {id === 'income-expense' && (
                      <div
                        className='mt-3 text-sm leading-7 text-text-secondary'
                        data-testid='starter-income-expense-notes'
                      >
                        <p>
                          برای هر ردیف یک مبلغ مثبت ثبت کنید و «دریافت» یا «هزینه» را در ستون نوع گردش بنویسید. واحد مبلغ
                          را برای کل جدول یکسان نگه دارید.
                        </p>
                        <p className='mt-1'>
                          این فقط فایل ثبت نمونه است؛ مانده را خودکار حساب نمی‌کند، به بانک وصل نمی‌شود و جای نرم‌افزار
                          حسابداری نیست.
                        </p>
                        <Link
                          href='/use-cases/income-expense'
                          className='mt-3 inline-block font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                        >
                          نمونهٔ ثبت دخل‌وخرج را ببینید
                        </Link>
                      </div>
                    )}
                    {id === 'content' && (
                      <Link
                        href='/use-cases/content-planning'
                        className='mt-3 text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'
                      >
                        نمونهٔ برنامه‌ریزی محتوا را ببینید
                      </Link>
                    )}
                  </article>
                ))}
            </div>
          </section>
        ))}
      </div>
      <section
        aria-labelledby='hambaft-starter-import'
        className='mt-9 rounded-xl border border-border bg-gray-50 p-5 sm:p-7'
      >
        <h2 id='hambaft-starter-import' className='text-style-h4 font-bold text-text-primary'>
          چطور فایل را وارد کنم؟
        </h2>
        <ol className='mt-3 list-decimal space-y-2 ps-5 text-sm leading-7 text-text-secondary'>
          <li>
            فایل <bdi lang='en'>CSV</bdi> را دانلود کنید.
          </li>
          <li>
            اگر فضای کار وب شما واردکردن <bdi lang='en'>CSV</bdi> را پشتیبانی می‌کند، با دسترسی ویرایش منوی صفحهٔ مقصد را
            باز کنید و «وارد کردن» ← <bdi lang='en'>CSV</bdi> را انتخاب کنید.
          </li>
          <li>
            فایل یک جدول تازه می‌سازد. بعد از ورود، نوع ستون موعد و وضعیت را بررسی کنید و ردیف‌های نمونه را با دادهٔ
            خودتان عوض کنید.
          </li>
        </ol>
        <p className='mt-4 text-sm leading-7 text-text-secondary'>
          این فایل‌ها جدول داده‌اند؛ نما، یادآوری یا اتوماسیون را خودکار اضافه نمی‌کنند.
        </p>
        {hambaftWorkspaceUrl ? (
          <Link
            href={hambaftWorkspaceAction.href}
            data-testid='hambaft-starters-workspace'
            className='mt-3 inline-block text-sm font-medium underline underline-offset-4'
          >
            {hambaftWorkspaceAction.label}
          </Link>
        ) : null}
      </section>

    </div>
  );
}
