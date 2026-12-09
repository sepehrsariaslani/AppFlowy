import Link from 'next/link';
import { notFound } from 'next/navigation';

import HambaftBreadcrumbs from '@/components/layout/hambaft-breadcrumbs';
import { guideArticles, guideBySlug } from '@/lib/hambaft-guide';
import { hambaftPageMetadata } from '@/lib/hambaft-site-metadata';

export function generateStaticParams() {
  return [...guideArticles.map(({ slug }) => ({ slug })), { slug: 'getting-started-with-appflowy' }];
}

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const article =
    params.slug === 'getting-started-with-appflowy'
      ? {
          slug: params.slug,
          title: 'شروع کار با هم‌بافت',
          category: 'راهنمای اصلی',
          summary: 'از ساخت اولین صفحه تا سازمان‌دهی فضاها، همکاری با دیگران و کار با دیتابیس‌ها.',
          sections: [
            {
              title: 'به هم‌بافت خوش آمدید',
              paragraphs: [
                'این راهنما قدم‌به‌قدم قابلیت‌های اصلی هم‌بافت را معرفی می‌کند. از مقاله‌های زیر برای شروع استفاده کنید و هر زمان که لازم بود به این صفحه برگردید.',
              ],
            },
          ],
        }
      : guideBySlug[params.slug];
  if (!article) return {};
  return hambaftPageMetadata(`/guide/${article.slug}`, `${article.title} | راهنمای هم‌بافت`, article.summary);
}

export default function GuideArticlePage({ params }: { params: { slug: string } }) {
  const isStartPage = params.slug === 'getting-started-with-appflowy';
  const article = isStartPage
    ? {
        slug: params.slug,
        title: 'شروع کار با هم‌بافت',
        category: 'راهنمای اصلی',
        summary: 'از ساخت اولین صفحه تا سازمان‌دهی فضاها، همکاری با دیگران و کار با دیتابیس‌ها.',
        sections: [
          {
            title: 'به هم‌بافت خوش آمدید',
            paragraphs: [
              'این راهنما قدم‌به‌قدم قابلیت‌های اصلی هم‌بافت را معرفی می‌کند. از مقاله‌های زیر برای شروع استفاده کنید و هر زمان که لازم بود به این صفحه برگردید.',
            ],
          },
        ],
      }
    : guideBySlug[params.slug];
  if (!article) notFound();
  const currentIndex = guideArticles.findIndex(({ slug }) => slug === article.slug);
  const previous = guideArticles[currentIndex - 1];
  const next = guideArticles[currentIndex + 1];

  return (
    <section
      lang='fa'
      dir='rtl'
      aria-labelledby='hambaft-guide-article-title'
      data-testid='hambaft-guide-article'
      className='mx-auto grid w-full max-w-[1240px] gap-8 px-4 pb-16 pt-28 sm:px-8 sm:pt-36 lg:grid-cols-[minmax(0,1fr)_280px]'
    >
      <article className='min-w-0'>
        <HambaftBreadcrumbs current={article.title} parents={[{ href: '/', label: 'راهنما' }]} />
        <header className='border-b border-border pb-6'>
          <p className='text-sm font-semibold text-text-secondary'>{article.category}</p>
          <h1 id='hambaft-guide-article-title' className='text-style-h1 mt-2 font-bold text-text-primary'>{article.title}</h1>
          <p className='mt-3 text-base leading-8 text-text-secondary'>{article.summary}</p>
        </header>
        {article.sections.length > 1 && (
          <nav aria-labelledby='hambaft-guide-toc' className='mt-6 rounded-xl border border-border p-3 sm:p-4'>
            <p id='hambaft-guide-toc' className='text-sm font-semibold text-text-primary'>در این مقاله</p>
            <ol className='mt-2 grid gap-1 text-sm sm:grid-cols-2'>
              {article.sections.map(({ title }, index) => (
                <li key={title}>
                  <a href={`#section-${index + 1}`}
                    className='flex min-h-11 items-center rounded-md px-2 text-text-primary hover:bg-gray-50 focus-visible:outline focus-visible:outline-2'>
                    {title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div className='prose prose-lg mt-7 max-w-none prose-headings:text-text-primary prose-p:leading-8 prose-p:text-text-secondary'>
          {article.sections.map((section, index) => (
            <section key={section.title} id={`section-${index + 1}`} tabIndex={-1}
              aria-labelledby={`section-heading-${index + 1}`} className='mb-8 scroll-mt-24 focus-visible:outline focus-visible:outline-2'>
              <h2 id={`section-heading-${index + 1}`} className='text-xl font-bold text-text-primary'>{section.title}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.steps && (
                <ol className='list-decimal space-y-2 pe-6 text-sm leading-8 text-text-secondary'>
                  {section.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              )}
            </section>
          ))}
        </div>
        {isStartPage && (
          <div className='mt-8 grid gap-3 sm:grid-cols-2'>
            {guideArticles.map((item) => (
              <Link
                key={item.slug}
                href={`/${item.slug}`}
                className='rounded-xl border border-border p-4 hover:bg-gray-50'
              >
                <span className='font-semibold text-text-primary'>{item.title}</span>
                <span className='mt-1 block text-sm leading-6 text-text-secondary'>{item.summary}</span>
              </Link>
            ))}
          </div>
        )}
        <nav
          aria-label='پیمایش مقاله‌ها'
          className='mt-10 flex flex-wrap justify-between gap-3 border-t border-border pt-5'
        >
          {previous && !isStartPage ? (
            <Link
              href={`/${previous.slug}`}
              className='rounded-lg border border-border px-4 py-3 text-sm text-text-primary'
            >
              ← {previous.title}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={`/${next.slug}`} className='rounded-lg border border-border px-4 py-3 text-sm text-text-primary'>
              {next.title} →
            </Link>
          )}
        </nav>
      </article>
      <aside
        className='h-fit rounded-2xl border border-border bg-white p-5 lg:sticky lg:top-24'
        aria-label='فهرست راهنما'
      >
        <h2 className='font-bold text-text-primary'>مقاله‌های راهنما</h2>
        <ul className='mt-3 space-y-1'>
          <li>
            <Link
              aria-current={isStartPage ? 'page' : undefined}
              href='/'
              className='block rounded px-2 py-2 text-sm text-text-primary hover:bg-gray-50'
            >
              شروع کار با هم‌بافت
            </Link>
          </li>
          {guideArticles.map((item) => (
            <li key={item.slug}>
              <Link
                aria-current={item.slug === article.slug ? 'page' : undefined}
                href={`/${item.slug}`}
                className='block rounded px-2 py-2 text-sm leading-6 text-text-secondary hover:bg-gray-50 aria-[current=page]:bg-gray-50 aria-[current=page]:font-semibold aria-[current=page]:text-text-primary'
              >
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      </aside>
    </section>
  );
}
