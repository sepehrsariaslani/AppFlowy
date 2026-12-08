import type { Metadata } from 'next';

import SeoData from '@/components/layout/seo-data';
import ProductOverview from '@/components/product/product-overview';
import { hambaftPageMetadata, hambaftPageSchema } from '@/lib/hambaft-site-metadata';

const title = 'امکانات هم‌بافت | فضای کار تیمی فارسی';
const description =
  'امکانات هم‌بافت را ببینید و وضعیت ۳۲۶ قابلیت در کد شاخهٔ اصلی را بررسی کنید؛ همراه با توضیح روشن دربارهٔ دامنه و محدودیت هر بخش.';

export const metadata: Metadata = hambaftPageMetadata('/product', title, description);

export default function ProductPage() {
  return (
    <>
      <SeoData id='hambaft-page-schema' data={hambaftPageSchema('/product', title, description)} />
      <ProductOverview />
    </>
  );
}
