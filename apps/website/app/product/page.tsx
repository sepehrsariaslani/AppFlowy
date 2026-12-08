import type { Metadata } from 'next';

import SeoData from '@/components/layout/seo-data';
import ProductOverview from '@/components/product/product-overview';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const title = 'امکانات هم‌بافت | فضای کار تیمی فارسی';
const description =
  'مستندات، پروژه‌ها، دیتابیس‌ها، نمای تقویم، جست‌وجو و فرم‌های داخلی هم‌بافت را بشناسید؛ همراه با توضیح روشن دربارهٔ وضعیت هر قابلیت در نسخهٔ فعلی.';

export const metadata: Metadata = hambaftPageMetadata('/product', title, description);

export default function ProductPage() {
  return (
    <>
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema('/product', title, description)} />
      <ProductOverview />
    </>
  );
}
