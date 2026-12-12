import LocalTopicFinder, { type LocalTopic } from '@/components/shared/local-topic-finder';

export default function HelpTopicSearch({ topics }: { topics: readonly LocalTopic[] }) {
  return (
    <div id='search-help' tabIndex={-1} className='scroll-mt-24 focus-visible:outline focus-visible:outline-2'>
      <LocalTopicFinder topics={topics} testId='hambaft-help-search' labels={{
        title: 'جست‌وجو در راهنمای هم‌بافت',
        placeholder: 'مثلاً ورود، فایل CSV یا تعرفه',
        results: 'نتیجه‌های جست‌وجو',
        empty: 'موضوعی پیدا نشد. واژهٔ کوتاه‌تری جست‌وجو کنید یا از موضوع‌های پایین استفاده کنید.',
        count: '{count} موضوع پیدا شد.',
        clear: 'پاک کردن جست‌وجو',
      }} />
    </div>
  );
}
