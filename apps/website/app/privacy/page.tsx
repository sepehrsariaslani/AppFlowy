import DocxPreview from '@/components/privacy/docx-preview';
import { Metadata } from 'next';
import { UpstreamLegalNotice } from '@/components/privacy/upstream-legal-notice';

const site_url = process.env.NEXT_PUBLIC_SITE_BASE_URL;

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'اطلاعیهٔ حریم خصوصی و مجوزها | هم‌بافت',
    description:
      'اطلاعیهٔ حریم خصوصی و مجوزهای نرم‌افزاری هم‌بافت.',
    alternates: {
      canonical: `${site_url}/privacy`,
    },
  };
}

function Page() {
  return (
    <div className={'privacy-policy'}>
      <UpstreamLegalNotice kind='privacy' />
      <DocxPreview docxUrl={'/privacy.docx'} showPersianStatus />
    </div>
  );
}

export default Page;
