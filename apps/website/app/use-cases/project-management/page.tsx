import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import SeoData from '@/components/layout/seo-data';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';
import { hambaftWorkspaceAction, hambaftWorkspaceUrl } from '@/lib/web-application';

const path = '/use-cases/project-management';
const title = 'مدیریت پروژه در هم‌بافت | Hambaft';
const description = 'نمونهٔ فارسی برنامه‌ریزی پروژه، از ثبت کار و تعیین مسئول تا بازبینی و تحویل.';
export const metadata = hambaftPageMetadata(path, title, description);

const actions = 'inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';
const surface = 'rounded-2xl border border-border bg-white p-5 sm:p-7';
const steps = [
  {
    id: 'collect',
    title: 'درخواست‌ها را به کار تبدیل کنید',
    text: 'برای هر خروجی یک ردیف بسازید. عنوان را با کاری قابل بررسی بنویسید و متن درخواست یا چک‌لیست پذیرش را در همان صفحه نگه دارید.',
  },
  {
    id: 'review',
    title: 'وضعیت و مسئول را شفاف کنید',
    text: 'در جدول، وضعیت، مسئول و موعد را ثبت کنید. همان کارها را در نمای برد بر اساس وضعیت مرور کنید تا بفهمید کدام مورد منتظر بازبینی است.',
  },
  {
    id: 'deliver',
    title: 'تحویل را با معیار پایان ثبت کنید',
    text: 'قبل از بستن کار، نتیجه را با چک‌لیست داخل صفحه تطبیق دهید. اگر منتظر مشتری هستید، در یادداشت بنویسید چه کسی باید چه چیزی را تأیید کند.',
  },
];
const guideSections = [
  { id: 'project-list-subtasks', label: 'زیرتسک‌ها' },
  { id: 'project-board-subgroups', label: 'شمار کارت‌های برد' },
  { id: 'project-dependencies', label: 'وابستگی و موعد' },
  { id: 'project-sprint-planning', label: 'مرور اسپرینت' },
  { id: 'project-subtables', label: 'هزینه‌های پروژه' },
] as const;

const sample = [
  { task: 'نهایی‌کردن متن صفحهٔ محصول', owner: 'تیم محتوا', stage: 'در حال انجام' },
  { task: 'بازبینی نسخهٔ موبایل', owner: 'تیم طراحی', stage: 'در انتظار بازبینی' },
  { task: 'ارسال نسخهٔ تأییدشده برای مشتری', owner: 'مدیر پروژه', stage: 'برای انجام' },
];

export default function ProjectManagementUseCase() {
  return (
    <div lang='fa' dir='rtl' data-testid='hambaft-project-use-case'
      className='mx-auto w-full max-w-[1040px] px-4 pb-16 pt-28 sm:px-8 sm:pt-36'
    >
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema(path, title, description)} />
      <HambaftBreadcrumbs current='مدیریت پروژه' parents={[{ href: '/use-cases', label: 'کاربردها' }]} />
      <header className='max-w-[660px]'>
        <p className='text-sm font-semibold text-text-secondary'>نمونهٔ کاربردی هم‌بافت</p>
        <h1 className='mt-3 text-style-h1 font-bold text-text-primary'>مدیریت پروژه از درخواست تا تحویل</h1>
        <p className='mt-4 text-base leading-8 text-text-secondary'>
          فرض کنید قرار است فروشگاه یک مشتری را آماده کنید. با یک جدول مشترک شروع کنید تا معلوم باشد هر کار دست چه کسی است، چه چیزی برای بازبینی آماده است و چه چیزی هنوز تحویل نشده.
        </p>
      </header>
      <ol aria-label='مراحل مدیریت پروژه' className='mt-8 grid list-none gap-3 md:grid-cols-3'>
        {steps.map(({ id, title, text }, index) => (
          <li className={`${surface} scroll-mt-24`} key={id} id={id === 'deliver' ? 'project-step-deliver' : undefined}
            data-testid={`project-step-${id}`}>
            <p className='text-sm text-text-secondary'>مرحلهٔ {['۱', '۲', '۳'][index]}</p>
            <h2 className='mt-2 text-lg font-bold text-text-primary'>{title}</h2>
            <p className='mt-3 text-sm leading-7 text-text-secondary'>{text}</p>
            {id === 'deliver' && (
              <a href='/use-cases/client-approval'
                className='mt-2 inline-flex min-h-11 items-center rounded text-sm font-semibold text-text-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
                دیدن نمونهٔ پیگیری تأیید مشتری
              </a>
            )}
          </li>
        ))}
      </ol>
      <figure aria-labelledby='hambaft-project-sample-title' className={`mt-5 ${surface}`}>
        <figcaption id='hambaft-project-sample-title' className='mb-3 flex flex-wrap items-center gap-3'>
          <span className='text-lg font-bold text-text-primary'>نمونهٔ پروژهٔ فروشگاه</span>
          <span className='rounded-full border border-border px-3 py-1 text-xs text-text-secondary'>دادهٔ نمایشی</span>
        </figcaption>
        <ul className='divide-y divide-border'>
          {sample.map(({ task, owner, stage }) => (
            <li key={task} className='grid min-w-0 gap-1 py-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]'>
              <span className='font-medium text-text-primary'>{task}</span>
              <span className='text-sm text-text-secondary'>{owner}</span>
              <span className='text-sm text-text-secondary'>{stage}</span>
            </li>
          ))}
        </ul>
      </figure>
      <nav aria-label='بخش‌های راهنمای پروژه' className='mt-5 flex flex-wrap gap-2' data-testid='hambaft-project-guide-nav'>
        {guideSections.map(({ id, label }) => (
          <a key={id} href={`#${id}`}
            className='inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
            {label}
          </a>
        ))}
      </nav>
      <section id='project-list-colors' aria-labelledby='project-list-colors-title' data-testid='project-list-colors-guide'
        className={`mt-5 scroll-mt-28 ${surface}`}>
        <h2 id='project-list-colors-title' className='text-lg font-bold text-text-primary'>کارهای باز را در نمای فهرست مشخص کنید</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر در وب برای کارها ستون چک‌باکس «انجام شد» دارید، در تنظیمات نمای فهرست، «رنگ‌آمیزی ردیف بر اساس» را روی همان ستون بگذارید. اگر گزینهٔ «شرط رنگ چک‌باکس» را می‌بینید، «بدون تیک» را انتخاب کنید تا کارهای باز زرد ملایم شوند.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          رنگ فقط ظاهر همین نما را تغییر می‌دهد؛ کاری را پنهان، جابه‌جا یا تمام نمی‌کند. اگر گزینه را نمی‌بینید، نوع نما، دسترسی و نسخهٔ فضای کار را بررسی کنید.
        </p>
      </section>
      <section id='project-list-subtasks' aria-labelledby='project-list-subtasks-title' data-testid='project-list-subtasks-guide'
        className={`mt-5 scroll-mt-28 ${surface}`}>
        <h2 id='project-list-subtasks-title' className='text-lg font-bold text-text-primary'>بین فهرست تخت و زیرتسک‌های تودرتو جابه‌جا شوید</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر در نمای فهرست وب گزینهٔ «نوع ردیف‌ها» را می‌بینید، برای دیدن شاخه‌ها «نمای تودرتوی زیرتسک‌ها» را انتخاب کنید. اگر می‌خواهید ردیف‌های قابل‌مشاهده را پشت سر هم مرور کنید، «والدها و زیرتسک‌ها» را بزنید.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          وقتی در همین نما به حالت تودرتو برگردید، شاخه‌های جمع‌شده همچنان بسته می‌مانند. این جابه‌جایی فیلترهای نما را کنار نمی‌زند و هیچ تسکی را جابه‌جا یا ذخیره نمی‌کند. اگر گزینه را نمی‌بینید، نوع نما، دسترسی و نسخهٔ فضای کار را بررسی کنید.
        </p>
      </section>
      <section id='project-board-subgroups' aria-labelledby='project-board-subgroups-title'
        className={`mt-5 scroll-mt-28 ${surface}`}>
        <h2 id='project-board-subgroups-title' className='text-lg font-bold text-text-primary'>
          شمار کارت‌های نمایان را با تعداد کارهای یکتا اشتباه نگیرید
        </h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر برد زیرگروه‌های نسخهٔ وب شمار کارت‌های نمایان را نشان می‌دهد، «۵۰ از ۵۱» یعنی در بخش‌های باز ۵۰ کارت می‌بینید.
          با «نمایش بیشتر» کارت باقی‌مانده را ببینید. زیرگروه‌های بسته در این شمارش نیستند.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر کاری در چند جای برد نمایش داده شود، هر کارت جدا حساب می‌شود. عدد کنار عنوان ستون، کارهای یکتای همان ستون را می‌شمارد.
          بازکردن زیرگروه یا دیدن کارت بیشتر هیچ کاری را جابه‌جا نمی‌کند.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر در فهرست «رفتن به زیرگروه» کنار نام گروه عددی هست، آن عدد تعداد کارهای یکتای همان زیرگروه است، حتی اگر بسته باشد.
          مثلاً اگر یک کار در دو ستون همان زیرگروه دیده شود، در عدد کنار نام گروه فقط یک بار شمرده می‌شود.
          نام گروه را انتخاب کنید و «برو به زیرگروه» را بزنید. به عنوان همان گروه می‌روید، ولی اگر گروه بسته است، بسته می‌ماند.
          پس از دیدن کارت‌های بیشتر هم می‌توانید
          با «برگشت به کارت‌های صفحهٔ اول» به ابتدای برد و تعداد اولیه برگردید، بدون اینکه کارت‌ها جابه‌جا شوند.
        </p>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          برای دیدن یک کار در گروه پنهان، بخش «گروه‌های پنهان» را باز کنید و روی نام گروه بزنید. کنار ردیف دلخواه،
          «بازکردن ردیف» را انتخاب کنید. با کلید تب هم می‌توانید به همین دکمه برسید. این کار گروه را دوباره روی برد نمایش نمی‌دهد؛
          دکمهٔ چشم فقط برای تغییر نمایش گروه است.
        </p>
      </section>
      <section id='project-dependencies' aria-labelledby='project-dependencies-title' data-testid='project-dependencies-guide'
        className={`mt-5 scroll-mt-28 ${surface}`}>
        <h2 id='project-dependencies-title' className='text-lg font-bold text-text-primary'>قبل از تغییر موعد، وابستگی‌ها را بررسی کنید</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          فرض کنید «بازبینی نسخهٔ موبایل» عقب افتاده و می‌خواهید ببینید چه کارهایی به آن وابسته‌اند. اگر در نسخهٔ وب کنار تایم‌لاین «فهرست وابستگی‌ها» را می‌بینید، آن را باز کنید.
        </p>
        <ol className='mt-3 list-decimal space-y-2 ps-5 text-sm leading-7 text-text-secondary'>
          <li>«بازبینی نسخهٔ موبایل» را جست‌وجو کنید. «فقط پیش‌نیاز» را انتخاب کنید تا کارهایی را ببینید که بازبینی پیش‌نیازشان است.</li>
          <li>برای دیدن کارهای لازم قبل از خود بازبینی، همان نام را نگه دارید و «فقط کار وابسته» را انتخاب کنید.</li>
          <li>«فقط تداخل‌ها» پیوندهایی را نشان می‌دهد که در این نما برایشان تداخل تشخیص داده شده. برای بررسی، صفحهٔ یکی از کارها را باز کنید.</li>
        </ol>
        <div className='mt-4 rounded-lg border border-border bg-gray-50 p-4' data-testid='project-dependency-order'>
          <h3 className='font-semibold text-text-primary'>تداخل‌ها را اول ببینید، بدون حذف بقیه</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر گزینهٔ «ترتیب فهرست» در نسخهٔ وب شما هست، «اول تداخل‌ها» را بزنید و «فقط تداخل‌ها» را خاموش بگذارید. این‌طوری تداخل‌ها بالاتر می‌آیند، ولی بقیهٔ نتیجه‌ها هم می‌مانند. برای مقایسهٔ فاصلهٔ ثبت‌شده بین کارها، «فاصله از کم به زیاد» یا برعکس را انتخاب کنید.
          </p>
        </div>
        <p className='mt-3 text-sm leading-7 text-text-secondary'>
          این فهرست فقط کارهای زمان‌دارِ قابل‌مشاهدهٔ همین نما را بررسی می‌کند. جست‌وجو، فیلتر و مرتب‌سازی، تاریخ یا پیوند کارها را تغییر نمی‌دهند.
        </p>
      </section>
      <section id='project-sprint-planning' aria-labelledby='project-sprint-planning-title' data-testid='project-sprint-planning-guide'
        className={`mt-5 scroll-mt-28 ${surface}`}>
        <h2 id='project-sprint-planning-title' className='text-lg font-bold text-text-primary'>کارهای دورهٔ بعد را کنار بک‌لاگ بررسی کنید</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          فرض کنید تیم فروشگاه می‌خواهد بعد از تحویل نسخهٔ اول، کارهای باقی‌مانده را مرور کند. اگر در جدول نسخهٔ وب گزینهٔ «برنامه‌ریزی اسپرینت» را می‌بینید، از همان‌جا شروع کنید.
        </p>
        <ol className='mt-3 list-decimal space-y-2 ps-5 text-sm leading-7 text-text-secondary'>
          <li>در بخش «اسپرینت‌ها» روی «برنامه‌ریزی اسپرینت» بزنید.</li>
          <li>کارهای دورهٔ فعال، دورهٔ بعدی، آخرین دورهٔ بسته و بک‌لاگ را بررسی کنید. اگر لازم است، فیلترهای جدول را چک کنید تا بدانید چه کارهایی از نما بیرون مانده‌اند.</li>
          <li>نام دوره را باز کنید و برای دیدن جزئیات، روی خود کار بزنید. انتخاب این حالت، کارها را به دورهٔ دیگری منتقل نمی‌کند.</li>
        </ol>
        <div id='project-sprint-list-review' className='mt-4 scroll-mt-28 border-t border-border pt-3' data-testid='project-sprint-list-review'>
          <h3 className='text-sm font-bold text-text-primary'>مرور اسپرینت در نمای فهرست</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر همین نما از قبل برنامهٔ اسپرینت دارد، چیدمان آن را به «فهرست» تغییر دهید. وقتی بخش «اسپرینت‌ها» در همان نما ظاهر شد، می‌توانید دوره‌ها و بک‌لاگ را در فهرست بدون گروه یا با گروه‌بندی اصلی مرور کنید. اگر در نسخهٔ وب شما مرورِ گروه‌بندی ثانویه فعال است، فقط ردیف‌های زیرگروه‌های باز شمرده می‌شوند. این کار برنامه‌ای را از نمای دیگر کپی نمی‌کند.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            شمارش فهرست فقط ردیف‌هایی را در نظر می‌گیرد که فعلاً نشان داده می‌شوند. در نمای تودرتو، زیرتسک‌های شاخه‌های بسته شمرده نمی‌شوند. اگر یک کار در دو زیرگروه باز دیده شود، فقط یک بار به شمار می‌آید. اگر تعداد با جدول فرق دارد، فیلترها، گروه‌های بسته یا پنهان و گزینهٔ نمایش ردیف‌های بیشتر را بررسی کنید. باز و بسته کردن شاخه‌ها، عضویت کارها در اسپرینت را تغییر نمی‌دهد.
          </p>
        </div>
        <div className='mt-4 border-t border-border pt-3' data-testid='project-sprint-board-review'>
          <h3 className='text-sm font-bold text-text-primary'>مرور اسپرینت در برد و زیرگروه‌های آن</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر همان نما برنامهٔ اسپرینت دارد و بخش «اسپرینت‌ها» در برد معمولی نمایش داده می‌شود، مرور فقط کارت‌های ستون‌های نمایان را در نظر می‌گیرد. کارِ مشترک بین دو ستون یک‌بار شمرده می‌شود.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            در حالت زیرگروه‌های برد، فقط کارت‌های بخش‌های باز و بارگذاری‌شده شمرده می‌شوند. هنگام انتخاب گروهی، مرور غیرفعال است. نگاه‌کردن به مرور، کارها را بین دوره‌ها جابه‌جا نمی‌کند.
          </p>
        </div>
        <div id='project-sprint-gallery' className='mt-4 scroll-mt-28 border-t border-border pt-3'>
          <h3 className='text-sm font-bold text-text-primary'>مرور اسپرینت در گالری وب</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر گالری از قبل برنامهٔ اسپرینت دارد و گزینهٔ «اسپرینت‌ها» در همان نما دیده می‌شود، از آنجا دوره‌ها را مرور کنید. شمارش فقط کارت‌های روی صفحه را در نظر می‌گیرد.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر تعداد کمتر از انتظار است، جست‌وجو، گروه‌های بسته و گزینهٔ نمایش کارت‌های بیشتر را بررسی کنید. اگر نسخهٔ وب شما مرورِ گروه‌بندی ثانویه را در همان نما نشان می‌دهد، فقط کارت‌های زیرگروه‌های باز شمرده می‌شوند. اگر یک کارت در دو زیرگروه باز باشد، فقط یک بار شمرده می‌شود. این شمارش زمان یا عضویت کارها را تغییر نمی‌دهد.
          </p>
        </div>
        <div className='mt-4 border-t border-border pt-3' data-testid='project-sprint-planning-default'>
          <h3 className='text-sm font-bold text-text-primary'>ترتیب پیش‌فرض برنامه‌ریزی را بخوانید</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر گزینهٔ «ترتیب برنامه‌ریزی: فعال، بعدی، آخرین بسته» را در اپ وب می‌بینید، اسپرینت فعال اول است، اسپرینت بعدی و آخرین اسپرینت بسته‌شده بعد از آن می‌آیند و بک‌لاگ آخر می‌ماند.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر فیلترهای جدول یا جست‌وجو اسپرینت بعدی را پنهان کنند، اسپرینت دیگری جای آن نمی‌آید. خلاصهٔ قابل‌کپی همان بخش‌های روی صفحه را به همان ترتیب نشان می‌دهد.
          </p>
        </div>
        <div className='mt-4 border-t border-border pt-3' data-testid='project-sprint-name-order'>
          <h3 className='text-sm font-bold text-text-primary'>دوره‌ها را بر اساس نام مرتب کنید</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر چند اسپرینت در همان بخش دیده می‌شوند و منوی «ترتیب اسپرینت‌ها» در دسترس است، «نام: از ابتدا به انتهای الفبا» را انتخاب کنید. مثلاً «پکیج ۲» قبل از «پکیج ۱۲» می‌آید. برای ترتیب معکوس، گزینهٔ دیگرِ نام را بزنید.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            بک‌لاگ آخر می‌ماند و ترتیب تسک‌های داخل هر دوره تغییر نمی‌کند. «کپی خلاصهٔ همین فهرست» هم همان ترتیب روی صفحه را رعایت می‌کند.
          </p>
        </div>
        <div id='project-sprint-name-search' className='mt-4 scroll-mt-28 border-t border-border pt-3'>
          <h3 className='text-sm font-bold text-text-primary'>اسپرینت را با نام پیدا کنید و تعداد نتیجه‌ها را بخوانید</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر گزینهٔ «جست‌وجوی نام اسپرینت» را در اپ وب می‌بینید، بخشی از اسم دوره را بنویسید.
            شمارش نتیجه فقط اسپرینت‌های مطابق و تسک‌های قابل‌مشاهدهٔ آن‌ها در همین نما را نشان می‌دهد؛ بک‌لاگ در شمارش جست‌وجو نیست.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر «بازنشانی جست‌وجو و ترتیب اسپرینت‌ها» در دسترس است، آن را بزنید تا نام جست‌وجوشده و ترتیب به حالت اولیه برگردند.
            حالت انتخابی، مثل «برنامه‌ریزی اسپرینت»، و فیلترهای جدول به‌هم نمی‌خورند.
          </p>
        </div>
        <div id='project-current-sprint-status' className='mt-4 scroll-mt-28 border-t border-border pt-3'
          data-testid='project-current-sprint-status-guide'>
          <h3 className='text-sm font-bold text-text-primary'>فقط کارهای ناتمامِ همین دوره را پیدا کنید</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر در دورهٔ فعال یا برنامه‌ریزی‌شده «وضعیت فعلی تسک» را می‌بینید، «ناتمام» را بزنید و برای پیدا کردن یک کار مشخص، بخشی از اسمش را در جست‌وجوی عنوان وارد کنید. این فیلتر به چک‌باکس تکمیلِ همان جدول نیاز دارد.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            «نامشخص» یعنی وضعیت به‌درستی در دسترس نیست؛ مثلاً ردیف هنوز بارگیری نشده. این کارها را ناتمام حساب نکنید. برای دورهٔ بسته، به نتیجهٔ ثبت‌شدهٔ زمان بستن نگاه کنید، نه چک‌باکس فعلی.
          </p>
        </div>
        <div id='project-backlog-status' className='mt-4 scroll-mt-28 border-t border-border pt-3'
          data-testid='project-backlog-status-guide'>
          <h3 className='text-sm font-bold text-text-primary'>کارهای ناتمامِ بدون اسپرینت را پیدا کنید</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            در اپ وب، در بخش «اسپرینت‌ها» روی «فقط بک‌لاگ» بزنید و «بک‌لاگ» را باز کنید. اگر «وضعیت فعلی تسک» را می‌بینید، «ناتمام» را انتخاب کنید. این فیلتر به ستون تیکِ تکمیل که از قبل برای اسپرینت‌ها تنظیم شده نیاز دارد.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            کارهایی که هنوز بارگیری نشده‌اند در «نامشخص» می‌مانند، نه «ناتمام». نتیجه فقط مربوط به کارهای همین نماست و فیلتر چیزی را جابه‌جا نمی‌کند. ممکن است نسخهٔ فعلی فضای کارتان هنوز این فیلتر را نداشته باشد.
          </p>
        </div>
        <div id='project-sprint-review-reset' className='mt-4 scroll-mt-28 border-t border-border pt-3'>
          <h3 className='text-sm font-bold text-text-primary'>هنگام مرور، فیلترهای همین اسپرینت را از نو تنظیم کنید</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            اگر فیلتر وضعیت و جست‌وجوی عنوان هم‌زمان فعال‌اند و فقط می‌خواهید عبارت جست‌وجو را پاک کنید،
            «پاک‌کردن جست‌وجوی تسک» را بزنید. فیلتر وضعیت سر جایش می‌ماند.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            برای بازگشت به ترتیب و فیلترهای اولیهٔ همین بخش، اگر «بازنشانی مرور تسک‌ها» را در اپ وب می‌بینید آن را بزنید.
            این دکمه فیلترهای جدول یا اسپرینت دیگر را عوض نمی‌کند و وضعیت هیچ تسکی تغییر نمی‌کند.
          </p>
        </div>
        <div className='mt-4 border-t border-border pt-3' data-testid='project-closed-sprint-counts'>
          <h3 className='text-sm font-bold text-text-primary'>در گزارش دورهٔ بسته، ناتمام با ثبت‌نشده فرق دارد</h3>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            «ناتمام» یعنی کار هنگام بستن دوره ناتمام ثبت شده؛ «ثبت‌نشده» یعنی برای آن کار نتیجه‌ای از زمان بستن نداریم. مثلاً اگر از سه کارِ قابل‌مشاهده، یکی انجام‌شده، یکی ناتمام و یکی ثبت‌نشده باشد، فقط یک کار قطعاً ناتمام بوده.
          </p>
          <p className='mt-2 text-sm leading-7 text-text-secondary'>
            جمع به کارهای همین نما محدود است. قبل از فرستادن خلاصه، فیلترهای جدول را چک کنید و اگر گزینهٔ «کپی خلاصهٔ همین فهرست» را می‌بینید از همان استفاده کنید. کپی، وضع هیچ کاری را تغییر نمی‌دهد.
          </p>
        </div>
        <p className='mt-3 text-sm leading-7 text-text-secondary'>
          این راهنما مربوط به رفتاری است که در کد اپ وب آزمایش شده؛ ممکن است نسخهٔ فعلی فضای کارتان هنوز آن را نداشته باشد.
        </p>
      </section>
      <section id='project-subtables' aria-labelledby='project-subtables-title' data-testid='project-subtables-guide'
        className={`mt-5 scroll-mt-28 ${surface}`}>
        <h2 id='project-subtables-title' className='text-lg font-bold text-text-primary'>هزینه‌های هر پروژه را همان‌جا ببینید</h2>
        <p className='mt-2 text-sm leading-7 text-text-secondary'>
          اگر در نسخهٔ وب فضای کارتان «افزودن زیرجدول» را می‌بینید، کافی است این تنظیم را یک‌بار برای جدول پروژه‌ها انجام دهید. هر پروژه فقط هزینه‌های مرتبط با خودش را نشان می‌دهد و برای گزارش کلی همان جدول مشترک هزینه‌ها را دارید.
        </p>
        <ol className='mt-3 list-decimal space-y-2 ps-5 text-sm leading-7 text-text-secondary'>
          <li>در تنظیمات نمای جدولی پروژه‌ها، «افزودن زیرجدول» را بزنید و جدول هزینه‌ها را انتخاب کنید یا یک جدول جدید بسازید.</li>
          <li>صفحهٔ یک پروژه را باز کنید و بخش «زیرجدول» را باز کنید تا ردیف‌های مرتبط را ببینید.</li>
          <li>«افزودن یا پیوند ردیف» را بزنید. اگر ردیف تازه بسازید، به همین پروژه پیوند می‌خورد.</li>
        </ol>
        <p className='mt-3 text-sm leading-7 text-text-secondary'>
          اگر در نسخهٔ وبِ فضای کارتان سلول مبلغ قابل ویرایش است، همان‌جا روی مبلغ بزنید و عدد را ثبت کنید. اگر سلول فقط‌خواندنی است، اول دسترسی و قفل جدول را بررسی کنید. اگر ویرایش مستقیم در نسخهٔ شما نیست و اجازهٔ ویرایش دارید، ردیف هزینه را باز کنید. دریافت فایل نمونهٔ پروژه این ارتباط را خودکار تنظیم نمی‌کند.
        </p>
        <div className='mt-4 rounded-lg border border-border bg-gray-50 p-4' data-testid='project-subtable-browse'>
          <h3 className='font-semibold text-text-primary'>بین هزینه‌های همین پروژه بگردید</h3>
          <ul className='mt-2 list-disc space-y-2 ps-5 text-sm leading-7 text-text-secondary'>
            <li>در «جست‌وجوی ردیف‌های بارگیری‌شده» نام هزینه یا متن ستون نمایان را وارد کنید. <bdi>كارت 12</bdi> هم <bdi>کارت ۱۲</bdi> را پیدا می‌کند.</li>
            <li>روی عنوان یا سرستون عددی مثل «مبلغ» بزنید. کلیک اول صعودی، دوم نزولی و سوم بازگشت به ترتیب اولیه است. مثلاً مبلغ ۲ قبل از ۱۰ می‌آید و ردیف بدون مبلغ آخر می‌ماند.</li>
            <li>اگر چیزی پیدا نشد، «نمایش ردیف‌های بیشتر» را بزنید تا ردیف‌های بعدی همان پروژه هم بررسی شوند. جست‌وجو و مرتب‌سازی، جدول اصلی و پیوندها را عوض نمی‌کنند.</li>
          </ul>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            این راهنما مربوط به اپ وب است؛ ممکن است نسخهٔ فعلی فضای کارتان هنوز این گزینه‌ها را نداشته باشد.
          </p>
        </div>
        <details id='project-cost-review' data-testid='project-cost-review'
          className='mt-4 scroll-mt-28 rounded-lg border border-border bg-gray-50 p-4'>
          <summary className='cursor-pointer rounded font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
            مبلغ‌های جاافتاده را پیدا کنید و جمع را بررسی کنید
          </summary>
          <ol className='mt-3 list-decimal space-y-2 ps-5 text-sm leading-7 text-text-secondary'>
            <li>برای پیدا کردن هزینه‌های بدون مبلغ، در «فیلتر عددی» ستون «مبلغ» را انتخاب کنید و شرط «فقط خانه‌های خالی» را اعمال کنید. مبلغ صفر، خالی نیست.</li>
            <li>برای جمع هزینه‌های یک دسته یا وضعیت، اول همان دسته یا وضعیت را فیلتر کنید. بعد «نمایش جمع ستون‌های عددی» را بزنید.</li>
            <li>جمع فقط برای ردیف‌های نمایان و بارگیری‌شده است. اگر ردیف دیگری مانده، «نمایش ردیف‌های بیشتر» را بزنید؛ اگر پیغام عدم دسترسی دیدید، جمع را کامل در نظر نگیرید.</li>
          </ol>
          <p className='mt-3 text-sm leading-7 text-text-secondary'>
            مثلاً اگر دو ردیف ۲۵۰٬۰۰۰ و ۱۸۰٬۰۰۰ را ببینید، جمعِ همین دو ردیف ۴۳۰٬۰۰۰ است؛ نه لزوماً جمع کل پروژه.
          </p>
        </details>
        <details id='project-missing-costs' data-testid='project-missing-costs'
          className='mt-4 scroll-mt-28 rounded-lg border border-border bg-gray-50 p-4'>
          <summary className='cursor-pointer rounded font-semibold text-text-primary focus-visible:outline focus-visible:outline-2'>
            اگر ردیف هزینه‌ای را نمی‌بینید
          </summary>
          <ul className='mt-3 list-disc space-y-2 ps-5 text-sm leading-7 text-text-secondary'>
            <li>اگر شمارنده مثلاً «۲ ردیف از ۵ ردیف بارگیری‌شده» نشان می‌دهد، «پاک‌کردن همهٔ فیلترهای زیرجدول» را بزنید. این کار داده یا پیوندی را حذف نمی‌کند و ردیف تازه‌ای هم بارگیری نمی‌کند.</li>
            <li>اگر گزینهٔ «نمایش ردیف‌های بیشتر» هست، آن را بزنید. اگر پیام «بعضی از ردیف‌های پیوندخورده فعلاً در دسترس نیستند» می‌بینید، نتیجه را کامل ندانید. اگر دکمهٔ «تلاش دوباره برای خواندن ردیف‌ها» هست، از همان استفاده کنید.</li>
            <li>اگر «باز کردن جدول اصلی» را می‌بینید، از آن برای بررسی جدول مشترک هزینه‌ها استفاده کنید. پیدا شدن یک هزینه در جدول اصلی به این معنی نیست که به همین پروژه پیوند خورده.</li>
          </ul>
        </details>
        <a href='/starter-kits#starter-project-costs'
          className='me-4 mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دریافت قالب ثبت هزینه‌های پروژه
        </a>
        <a href='/use-cases/income-expense' className='mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
          دیدن نمونهٔ ثبت دخل‌وخرج
        </a>
      </section>
      <div className='mt-6 flex flex-wrap gap-3'>
        <a href='/starter-kits#starter-projects' className={`${actions} bg-black text-white`}>دریافت قالب شروع پروژه</a>
        <a href='/help#first-project' className={`${actions} border border-border text-text-primary`}>راهنمای اولین پروژه</a>
        {hambaftWorkspaceUrl && (
          <a href={hambaftWorkspaceAction.href} className={`${actions} border border-border text-text-primary`}>
            {hambaftWorkspaceAction.label}
          </a>
        )}
      </div>
    </div>
  );
}
