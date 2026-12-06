import Link from 'next/link';

export default function HambaftBreadcrumbs({
  current,
  parents = [],
}: {
  current: string;
  parents?: ReadonlyArray<{ href: string; label: string }>;
}) {
  return (
    <nav aria-label='مسیر صفحه' className='mb-5'>
      <ol className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary'>
        {[{ href: '/', label: 'خانه' }, ...parents].map(({ href, label }) => (
          <li key={href} className='inline-flex min-w-0 items-center gap-2'>
            <Link href={href} className='rounded underline underline-offset-4 focus-visible:outline focus-visible:outline-2'>
              {label}
            </Link>
            <span aria-hidden='true'>/</span>
          </li>
        ))}
        <li aria-current='page' className='min-w-0 break-words font-medium text-text-primary'>{current}</li>
      </ol>
    </nav>
  );
}
