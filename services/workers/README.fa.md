# ورکرها و رابط‌های سفارشی هامبافت

این پیاده‌سازی برای وب و سرویس‌های JavaScript هامبافت است. کد، نسخه‌ها، داده‌ها و مجوزها در زیرساخت خود هامبافت نگهداری می‌شوند. اجرای آن به حساب، کلید یا سرویس Notion نیاز ندارد. راهنمای [معماری ورکرها](https://developers.notion.com/workers/get-started/overview)، [رابط‌های سفارشی](https://www.notion.com/help/custom-blocks) و [جداسازی اجرا](https://developers.notion.com/custom-blocks/guides/security) مرجع بررسی رفتار محصول بودند.

## قابلیت‌ها

- ورکرهای `database`، `sync`، `tool`، `webhook`، `oauth` و `pacer` از کد TypeScript یا JavaScript ساخته و نسخه‌بندی می‌شوند. اجرای دستی، گزارش، اشتراک در فضای کاری و بازگردانی نسخه در استودیو و CLI در دسترس است.
- بلوک سفارشی از منوی درج بلوک، نمای سفارشی از منوی افزودن نمای پایگاه و صفحهٔ سفارشی از کنترل بالای سند انتخاب می‌شوند. تغییر صفحه به حالت سفارشی محتوای سند را حفظ می‌کند. کنترل بازگردانی آن را دوباره نمایش می‌دهد.
- هر رابط به پایگاه‌های مشخص متصل می‌شود. کاربر دسترسی‌های درخواستی را پیش از اجرای رابط تأیید می‌کند و می‌تواند آن‌ها را لغو کند. مجوز واقعی صفحه و هر پایگاه هنگام درخواست دوباره بررسی می‌شود. ویرایش فقط با دسترسی معتبر و نسخهٔ ردیف ممکن است.
- SDK پایگاه، طرح فیلدها، جست‌وجو، فیلتر، مرتب‌سازی، صفحه‌بندی، خواندن و نوشتن ردیف و اشتراک خواندنی را ارائه می‌کند. اشتراک فعلی هر ۱۵ ثانیه بازخوانی می‌کند.
- همگام‌سازی افزایشی و جایگزینی اختیاری فقط روی ردیف‌های ثبت‌شدهٔ همان ورکر انجام می‌شوند. تغییر دستی ردیف باعث توقف درگیری نسخه می‌شود. وضعیت نامطمئن نیاز به بررسی و بازیابی صریح دارد.
- ابزارها از MCP قابل مدیریت و اجرا هستند. زمان‌بندی همگام‌سازی و دریافت وب‌هوک با رضایت کاربر، توقف و ازسرگیری پشتیبانی می‌شوند. وب‌هوک از توکن اختصاصی در سربرگ Authorization استفاده می‌کند.
- رازها و توکن‌های OAuth در سمت سرور رمز می‌شوند. OAuth از PKCE و وضعیت یک‌بارمصرف متصل به مرورگر استفاده می‌کند. درخواست شبکه به مبدأهای HTTPS اعلام‌شده محدود است و تغییر مسیر و نشانی خصوصی پذیرفته نمی‌شود.
- محدودکنندهٔ نرخ برای مبدأ اعلام‌شده در PostgreSQL مشترک است. ساخت پایگاه مدیریت‌شده به تأیید مالک نیاز دارد و وضعیت نامطمئن با اتصال دستی پایگاه تأییدشده رفع می‌شود.

## ساخت و استفاده

Node.js 24 لازم است. CLI را از ریشهٔ مخزن اجرا کنید.

```bash
node services/workers/cli/index.js init /tmp/my-worker --kind customBlock
node services/workers/cli/index.js init /tmp/habit-example --example habit-tracker
```

برای انتخاب پیام‌های فارسی CLI، مقدار `HAMBAFT_LOCALE=fa` را تنظیم کنید. در نبود آن، زبان محیط خوانده می‌شود. برای اجرای آزمون کامپایل، وابستگی‌های runner را با `npm ci --prefix services/workers/runner` نصب کنید.

متغیرهای `HAMBAFT_URL`، `HAMBAFT_WORKSPACE_ID` و `HAMBAFT_ACCESS_TOKEN` را در محیط امن تنظیم کنید. نشانی پیش‌فرض محلی `http://127.0.0.1:8003` است. برای محیط غیرمحلی HTTPS لازم است. توکن نشست را در مخزن یا فایل پروژه ذخیره نکنید.

```bash
node services/workers/cli/index.js deploy /tmp/my-worker
node services/workers/cli/index.js list
node services/workers/cli/index.js dev /tmp/habit-example --target-type page --target-id "$PAGE_ID"
node services/workers/cli/index.js run /tmp/sync-worker --input '[]'
node services/workers/cli/index.js logs
node services/workers/cli/index.js share /tmp/my-worker --shared
node services/workers/cli/index.js rollback /tmp/my-worker --version 1
```

برای پروژهٔ دارای رابط، `bindings.json` را با شناسهٔ پایگاه‌های واقعی پر کنید. برای پیش‌نمایش یک نما از `--target-type database` و شناسهٔ پایگاه استفاده کنید. پیش‌نمایش روی پورت ۸۰۴۱ اجرا می‌شود و به سرویس ایجنت نیاز دارد. نوشتن در پیش‌نمایش روی دادهٔ واقعی انجام می‌شود. نمونه‌های عادت، نمودار سازمانی، تختهٔ سفید، برنامه‌ریزی و همگام‌سازی در `services/workers/examples` هستند. شناسه‌های فیلد در `src/config.ts` را از طرح پایگاه واقعی بگیرید.

در وب، از بخش ایجنت‌ها «استودیو ورکر» را باز کنید. بسته شامل `manifest` و `files` است. اتصال پایگاه با نام معنایی در manifest تعریف و هنگام استفاده به شناسهٔ واقعی نگاشت می‌شود. کد مرورگر تابع پیش‌فرض `mount(root, context)` و کد سرور تابع پیش‌فرض `run({ input, kind })` صادر می‌کند. نمونهٔ API

```ts
import { databases, state, http, oauth, pacer, log, sync, secrets } from '@hambaft/workers';
const schema = await databases.schema('tasks');
const page = await databases.query('tasks', { limit: 50 });
const row = await databases.get('tasks', 'ROW_ID');
await databases.update('tasks', 'ROW_ID', { FIELD_ID: true }, row.revision);
```

مقادیر `cells` با شناسهٔ فیلد خوانده و نوشته می‌شوند. پاسخ صفحه‌بندی `next_cursor` دارد. برای اشتراک از `databases.subscribe` و تابع بازگشتی لغو استفاده کنید. کلیدهای `databases` در manifest با مقدار `read` یا `write` تعریف می‌شوند. رازها و OAuth در رابط مرورگر در دسترس نیستند.

برای محدودکردن نرخ، در manifest مبدأ را در `origins` و مثلاً `"pacers":{"api":{"origin":"https://api.example.com","intervalMs":1000}}` را تعریف کنید. `pacer.wait('api')` زمان انتظار را بررسی می‌کند. خود درخواست HTTP یا OAuth سهمیه را به‌صورت اتمی می‌گیرد و در صورت محدودیت رد می‌شود. زمان انتظار ممکن است با درخواست هم‌زمان تغییر کند. اجرای سرور محدودیت زمانی دارد.

همگام‌سازی با `sync.reconcile(binding, records, 'incremental')` انجام می‌شود. هر رکورد `{key,cells}` دارد. حالت `replace` نیازمند `allowReplace:true` و حداکثر ۲۰ رکورد مدیریت‌شده است. پیش از بازیابی، وضعیت واقعی Cloud را بررسی کنید. در بخش نگهداری استودیو، ورودی بازیابی شامل `binding`، `databaseId`، `key`، `action` با مقدار `keep` یا `forget` و برای `keep` شناسهٔ `rowId` است. اتصال پایگاه مدیریت‌شده به `binding`، `databaseId` و `viewId` نیاز دارد. ساخت آن به `binding`، `parentId`، `name` و فهرست اختیاری `fields` نیاز دارد.

## راه‌اندازی سرویس

۱. از ریشهٔ مخزن تصویر runner را بسازید.

```bash
docker build -f services/workers/runner/Dockerfile -t hambaft-worker-sandbox:local .
```

تصویر باید در مخزن داخلی با digest ثابت در دسترس میزبان runner باشد. میزبان باید Docker با runtime ثبت‌شدهٔ `runsc` داشته باشد و تصویر را پیشاپیش دریافت کند. runner از runtime جایگزین استفاده نمی‌کند. سرویس `services/workers/runner/server.js` روی میزبان اختصاصی با دسترسی کنترل‌شده به Docker اجرا می‌شود. دسترسی Docker را به ایجنت یا برنامهٔ وب ندهید.

۲. متغیرهای `WORKER_SANDBOX_IMAGE` با قالب `registry/image@sha256:...`، `WORKER_RUNNER_SECRET` با حداقل ۳۲ نویسهٔ تصادفی و `WORKER_BROKER_URL` با نشانی ثابت `https://HOST/agent-api/worker-broker` را در runner تنظیم کنید. HTTP فقط برای loopback پذیرفته می‌شود. نشانی runner را با TLS به سرویس ایجنت متصل کنید. در ایجنت `WORKER_RUNNER_URL` و همان `WORKER_RUNNER_SECRET` را تنظیم کنید. دسترسی شبکهٔ runner را در لایهٔ میزبان محدود کنید.

۳. مهاجرت افزایشی ایجنت را با نقش مالک schema اجرا کنید.

```bash
AGENTS_DATABASE_URL="$MIGRATION_DATABASE_URL" npm run migrate --prefix services/agents
```

نقش اجرای ایجنت به `USAGE` روی `hambaft_workers` و مجوزهای `SELECT, INSERT, UPDATE, DELETE` روی جدول‌های آن نیاز دارد. مجوزهای `hambaft_agents` و تابع بررسی نشست طبق راهنمای ایجنت حفظ شوند. پیکربندی اختیاری محیط در `services/agents/compose-service.yml` آمده است.

۴. برای OAuth، `WORKER_OAUTH_CALLBACK_URL` باید دقیقاً `AGENTS_PUBLIC_ORIGIN/agent-api/worker-oauth/callback` باشد. مقدار `WORKER_OAUTH_PROVIDERS` یک شیء JSON با کلید نام ارائه‌دهنده و فیلدهای `clientId`، `clientSecret`، `authorizationUrl`، `tokenUrl`، `scopes` و `resourceOrigins` است. رازها را فقط در محیط امن قرار دهید. مبدأهای لازم باید در manifest ورکر نیز اعلام شوند.

۵. وب را با `pnpm --dir apps/web run build` بسازید. استودیو به‌صورت بستهٔ جداگانه با React 19 و Astryx ساخته می‌شود. در توسعه `pnpm --dir apps/web dev` پیش‌نمایش را روی پورت ۸۰۰۳ اجرا می‌کند. مسیر `/agent-api` باید به ایجنت سازگار وصل شود.

## مرزهای فعلی

- اتصال مستقیم به Notion و سازگاری اجرایی با بسته‌ها یا CLI آن وجود ندارد. هر بستهٔ ورکر فعلاً یک نوع اصلی دارد. SDK، کتابخانهٔ React و فیلدهای اعلامی از API داخلی خود هامبافت استفاده می‌کنند.
- کتابخانه‌های مرورگر به React، React DOM، فایل‌های بسته و SDK محدودند. اجرای وابستگی دلخواه npm، دسترسی مستقیم شبکه از iframe و اجرای کد در صفحات عمومی پشتیبانی نمی‌شوند.
- رابط به شناسهٔ نسخهٔ ثابت متصل است. برای اعمال نسخهٔ جدید باید نمونهٔ رابط دوباره انتخاب شود. انتقال خودکار نمونه‌ها، ادغام تغییرات طرح پایگاه و ناوبری عمومی SDK هنوز کامل نشده‌اند.
- نمای سفارشی به پشتیبانی ساخت اتمی نمای پایگاه و نگهداری `extra` نیاز دارد. صفحهٔ سفارشی به مسیر مقایسه و ثبت اتمی metadata نیاز دارد. سرور فاقد این مسیرها عملیات را رد می‌کند.
- زمان‌بندی تا اعتبار نشست کاربر فعال است. پس از خطای نامطمئن، کار متوقف می‌شود. بازیابی و اجرای دوباره به بررسی کاربر نیاز دارد.
- اجرای واقعی به PostgreSQL، Cloud دارای مجوزهای لازم و میزبان دارای gVisor وابسته است. پذیرش یکپارچهٔ این سه بخش باید در محیط آزمایشی انجام شود.
