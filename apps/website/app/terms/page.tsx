import DocxPreview from '@/components/privacy/docx-preview';
import { Metadata } from 'next';
import { UpstreamLegalNotice } from '@/components/privacy/upstream-legal-notice';

const site_url = process.env.NEXT_PUBLIC_SITE_BASE_URL;

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'اطلاعیهٔ شرایط و مجوزها | هم‌بافت',
    description:
      'اطلاعیه دربارهٔ اسناد حقوقی و مجوزهای نرم‌افزاری هم‌بافت.',
    alternates: {
      canonical: `${site_url}/terms`,
    },
  };
}

function Page() {
  return (
    <div className={'terms flex flex-col gap-10'}>
      <UpstreamLegalNotice kind='terms' />
      <DocxPreview docxUrl={'/terms.docx'} showPersianStatus />
    </div>
  );
}

export default Page;
