This is a [Next.js](https://nextjs.org/) project bootstrapped
with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
pnpm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and
load Inter, a custom Google Font.

## How to modify the content?

### Static Text Content

- `lib/config/home.tsx` - Home page content
- `lib/config/pages.tsx` - Other pages content

### Hambaft workspace entry

The branded navigation and home CTAs default to the verified public HTTPS app
at `https://app.hambaft.ir`. Set `NEXT_PUBLIC_WEB_APPLICATION_URL` before
building only when a different Hambaft app or staging host should be used.
Inherited AppFlowy hosts are rejected for Hambaft CTAs. This does not configure
a payment provider or change the upstream links still used by legacy pages.

### Hambaft search and sharing identity

Set `NEXT_PUBLIC_HAMBAFT_SITE_URL` to the verified HTTPS origin of the **marketing
site**, without a path. This is separate from the workspace/app address. The
Persian homepage and `/plans` publish their own canonical URLs only if this origin
is valid. When it is missing or rejected, those pages remain available but use
`noindex` and don't announce an upstream canonical. Test and preview builds
remain `noindex` even with a configured address.

The public `/sitemap.xml` lists only Hambaft routes with the configured origin.
Public `/robots.txt` advertises that map only on production with a valid origin.
Previews remain disallowed for crawlers. If the origin is missing or rejected,
the public map lists no URLs.

### Hambaft documentation hostname

The public guide is served at `https://docs.hambaft.ir/`. The same website service
uses the `docs.hambaft.ir` Host header to map `/` to the Persian getting-started
page and `/:article-slug` to the matching guide page. Set
`NEXT_PUBLIC_HAMBAFT_DOCS_URL` only when the documentation origin changes; it
defaults to `https://docs.hambaft.ir`. Route the docs hostname to the website
isolated documentation service on port `3101` and issue a TLS certificate that includes
`docs.hambaft.ir`. The Nginx virtual host example is in
`deploy/docs.hambaft.ir.nginx.conf`; obtain the certificate before enabling its
HTTPS server block. Marketing-host `/guide` paths redirect to the documentation host; guide pages declare their matching root-path docs URL as canonical. The marketing sitemap does not list guide pages; the docs host serves
its own root-path sitemap and robots file.

Inherited blog/template publishing scripts maintain their separate AppFlowy
fixtures under `scripts/legacy-seo/`, not under the public routes. Legacy pages
keep their individual metadata.

### Hambaft template gallery and starter kits

Set `APPFLOWY_CLOUD_URL` (server-only) to the Hambaft Cloud API origin when the
marketing site is deployed separately from the app, and set
`NEXT_PUBLIC_HAMBAFT_SITE_URL` to the canonical marketing origin. Set
`NEXT_PUBLIC_WEB_APPLICATION_URL` to the app origin. `NEXT_PUBLIC_HAMBAFT_API_URL`
is supported when server-only Cloud configuration is unavailable. Browser catalog
reads pass through the site's `/api/template-center` route, so the browser does not
need cross-origin API access. The duplicate action opens the configured app.
Template writes are authorized server-side for the `admin@hambaft.ir` GoTrue
`supabase_admin` account.

The Persian `/starter-kits` page publishes original UTF-8 sample CSV files from
`public/starter-files`. It does not purchase, install, or provision a template.
An authenticated Hambaft app deployment with CSV import may import either as a
new Grid.

### Hambaft downloads

The Persian `/download` page lists platform availability without offering
unverified binaries. It uses only the configured Hambaft workspace address for
browser entry. The separate link to AppFlowy explicitly opens AppFlowy’s official
download page, not a Hambaft installer. Keep established platform fragment
links so header, footer and shared help links remain usable.

### Hambaft plans and upstream Cloud pricing

Hambaft’s Persian `/plans` page does not announce prices or enable checkout. It is
linked from the Hambaft header, footer and homepage. The separate legacy `/pricing`
page labels its plans as upstream AppFlowy, not Hambaft.

`/pricing` reads Cloud Pro prices on the server from the public
`https://beta.appflowy.cloud/billing/api/v1/pricing` catalog. Set the server-only
`BILLING_API_BASE_URL` to use a different billing deployment. No Stripe credentials
or browser CORS configuration are needed.

Comparison tables, pricing cards, annual savings, FAQ examples, and JSON-LD all use
the same response. The API's yearly amount is the full annual charge in cents;
only the monthly equivalent is divided by twelve. Self-hosted prices remain local.

Next.js caches the validated catalog and refreshes it after 300 seconds, on incoming
requests. Failed requests or invalid catalogs leave the last valid prices available
while refreshes retry. If the first request fails with no cached catalog, the page
still renders Personal and self-hosted plans and shows Cloud Pro pricing as unavailable.
Pro amounts, savings, and structured offers are omitted until billing recovers;
the next request retries instead of caching the unavailable state. There are no
hard-coded replacement prices. Deploy billing first when rolling out new rates.

## Deploy

### Automatic Testing Environment Deployment

We have set up an automated deployment process for the testing environment. When code is merged into either the `main`
or `develop` branch, the system automatically deploys the changes to the testing environment. You can find the
deployment workflow configuration in `.github/workflows/deploy_dev.yml`.

### Manual Production Environment Deployment

To deploy changes to the production environment, follow these steps:

1. Visit the project's GitHub page.
2. Navigate to the "Actions" tab.
3. Click on "Manual Deploy to Production."
4. Select "Run workflow" to initiate a manual deployment to the production environment.

## Testing

Our testing framework of choice is Cypress. Comprehensive testing information will be provided in this section as the
project progresses.

```bash
pnpm run build
pnpm run start

pnpm run test
# or
pnpm run test:headless
```

The site fetches release and star data from the GitHub API at request time. Unauthenticated requests are limited to
60 per hour per IP, which is easy to exhaust in CI or on shared networks and causes the "What's New" banner test to fail.
Set `GITHUB_TOKEN` in the server's environment to authenticate those requests and raise the limit (the Test workflow
passes the built-in Actions token automatically).

Feel free to update this README with more details as the project evolves. If you have any questions or need further
assistance, please don't hesitate to reach out. Happy coding!

### Peyda for the Persian website

Use the original licensed variable Web WOFF2 for the marketing site's domain.
Supply it at `public/fonts/hambaft/peyda-variable.woff2` from the deployment's
private build input, or mount it into the runner's `/app/public/fonts/hambaft`
directory. Do not commit the commercial font or repurpose app-only TTFs.
Set `HAMBAFT_PEYDA_WEBFONT=1` for the website only after the file is in place.
Without opt-in the website never requests it. With opt-in disabled or the file
missing, Persian text first tries the locally installed Peyda family when exposed
by the browser, then the existing system fallbacks. English text keeps Inter. The public WOFF2 URL is served from the same site as the page.

### Website images and static assets

By default production serves `/_next/static` and `/public` assets on the site's
own origin. `NEXT_PUBLIC_SITE_BASE_URL` is not a CDN setting. If you have a CDN
with the built `.next/static` directory, set the separate
`NEXT_PUBLIC_WEBSITE_ASSET_PREFIX` before building, using an explicit HTTPS URL.
Public paths such as `/hambaft-mark.svg` and images in `public/images` stay on
the marketing site origin. When running Next standalone outside the included
Dockerfile, ship both `.next/static` and `public` alongside the standalone app.
The Hambaft home project example is HTML, not a missing AppFlowy screenshot.


۱۳ دسامبر: جست‌وجوی فارسی راهنما با «اولین خلاصه» یا «نخستین خلاصه» کاربر را به بخش پیگیری جلسه و پیوند پیش‌نمایش خلاصه می‌رساند. آزمون مسیر ۳۹۰ پیکسل افزوده شد؛ این تغییر قابلیت اپ یا انتشار زنده نیست.


۱۳ دسامبر: منوی سایت مسیر «راهنمای انتخاب نسخهٔ هم‌بافت» را در دسکتاپ و موبایل به راهنمای داخلی دانلود وصل می‌کند. مستندات فنی همچنان جدا در منابع قرار دارند. فایل نصب یا راهنمای فنی تازه‌ای منتشر نشده است.

۱۳ دسامبر: پیوند «دیدن نمونهٔ مدیریت پروژه» در بخش اولین پروژهٔ راهنما مستقیماً راهنمای پروژه را باز می‌کند، نه فهرست عمومی قابلیت‌ها. مسیر موبایل به Cypress افزوده شد؛ سایت زنده تغییر نکرده است.

۱۳ دسامبر: راهنمای فارسی اسپرینت، گروه‌بندی اصلی فهرست وب را بر پایهٔ Web CI 49087800679 توضیح می‌دهد و محدودیت گروه‌بندی ثانویه را جدا می‌کند. این توضیح تأیید انتشار اپ یا سایت نیست.

۱۳ دسامبر: راهنمای فارسی اسپرینت، برد معمولی را بر پایهٔ Web CI 49101880448 توضیح می‌دهد. شمارش کارهای یکتا و محدودیت انتخاب گروهی و گروه‌بندی ثانویه در آزمون مسیر موبایل آمده‌اند؛ این توضیح تأیید انتشار اپ یا سایت نیست.

۱۳ دسامبر: راهنمای فارسی برد حالا حالت زیرگروه‌ها را هم بر پایهٔ Web CI 49113258777 توضیح می‌دهد: فقط کارت‌های بخش‌های باز و بارگذاری‌شده وارد مرور می‌شوند، نه کل برد. محدودیت گروه‌بندی ثانویهٔ نمای فهرست دست‌نخورده است. این توضیح تأیید انتشار اپ یا سایت نیست.

۱۳ دسامبر: صفحهٔ فارسی فرصت‌های شغلی AppFlowy فقط نشان محتوای اصلی مشترک سایت را دارد تا راهبری صفحه‌خوان تکراری نشود. نام پروژهٔ اصلی، نشانی‌ها و پیوند پرش به محتوا حفظ شده‌اند. بررسی یک نشان محتوای اصلی در آزمون ۳۹۰ پیکسلِ اجراشونده در CI قرار گرفت؛ نتیجهٔ اجرای تازه و انتشار هنوز تأیید نشده‌اند.

۱۳ دسامبر: راهنمای فارسی فاکتور فروش برای صفحه‌خوان فقط از نشان محتوای اصلی مشترک سایت استفاده می‌کند. مسیر دریافت نمونه‌ها، توضیح آمادگی و پیوند پرش به محتوا حفظ شده‌اند. بررسی ساختار در آزمون موبایل موجود افزوده شد؛ CI هنوز تأیید نشده است.

۱۳ دسامبر: صفحه‌های فارسی «برای تیم‌ها» و «همهٔ قابلیت‌ها» فقط از نشان محتوای اصلی مشترک سایت استفاده می‌کنند. راست‌چین، عنوان‌ها، پیوندها و پرش به محتوا حفظ شده‌اند. آزمون مرورگر ۳۹۰ پیکسل افزوده شد؛ CI هنوز تأیید نشده است.

۱۳ دسامبر: مقاله‌های آرشیوی AppFlowy از نشان محتوای اصلی مشترک سایت استفاده می‌کنند. عنوان و متن اصلی، پیوندها و داده‌های انتشار دست‌نخورده‌اند. آزمون مسیر مستقیم مقاله در ۳۹۰ پیکسل افزوده شد؛ CI هنوز تأیید نشده است.
