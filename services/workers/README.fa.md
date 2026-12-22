# ورکرها و رابط‌های سفارشی هامبافت

این پیاده‌سازی برای وب و سرویس‌های JavaScript هامبافت است. کد، نسخه‌ها، داده‌ها و مجوزها در زیرساخت خود هامبافت نگهداری می‌شوند. اجرای آن به حساب، کلید یا سرویس Notion نیاز ندارد. راهنمای [معماری ورکرها](https://developers.notion.com/workers/get-started/overview)، [رابط‌های سفارشی](https://www.notion.com/help/custom-blocks) و [جداسازی اجرا](https://developers.notion.com/custom-blocks/guides/security) مرجع بررسی رفتار محصول بودند.

## پروژهٔ چندقابلیتی

پروژه با `schemaVersion: 2` چند قابلیت نام‌دار و فایل‌های مشترک دارد. هر قابلیت شناسهٔ ورکر، نسخه و مجوزهای مستقل دارد. انتشار پروژه همهٔ قابلیت‌ها را در یک تراکنش ثبت می‌کند. شناسهٔ قابلیت هنگام انتشار نسخهٔ بعد ثابت می‌ماند. ورکرهای تک‌قابلیتی موجود همچنان قابل استفاده‌اند.

```json
{
  "schemaVersion": 2,
  "name": "CRM",
  "capabilities": {
    "lookup": { "kind": "tool", "entry": "lookup.ts" },
    "events": { "kind": "webhook", "entry": "events.ts" }
  }
}
```

حداکثر هشت قابلیت در هر پروژه مجاز است. فایل‌ها در `src` قرار می‌گیرند. اتصال‌ها و تنظیمات CLI در `bindings.json` و `configuration.json` با کلید نام قابلیت ثبت می‌شوند. برای اجرای یک قابلیت، آن را با `--capability` مشخص کنید. برای پیش‌نمایش یک قابلیت رابط سفارشی، شناسه و نوع مقصد را نیز بدهید.

```sh
node services/workers/cli/index.js init /tmp/crm-worker --kind project
node services/workers/cli/index.js dev /tmp/crm-worker
node services/workers/cli/index.js deploy /tmp/crm-worker
node services/workers/cli/index.js run /tmp/crm-worker --capability lookup
node services/workers/cli/index.js share /tmp/crm-worker --capability lookup --shared
node services/workers/cli/index.js rollback /tmp/crm-worker --version 1
```

تغییر نام، نوع یا حذف قابلیت منتشرشده در این نسخه پشتیبانی نمی‌شود. بازگردانی فقط زمانی انجام می‌شود که نسخهٔ مقصد همهٔ نام‌ها و نوع‌های کنونی را داشته باشد. بازگردانی نسخهٔ جدیدی می‌سازد و فایل‌های محلی را تغییر نمی‌دهد. اشتراک در سطح هر قابلیت انجام می‌شود. اشتراک کد منبع پروژه با دیگران فعلاً بسته است، زیرا فایل‌های پروژه مشترک‌اند. انتشار CLI پس از قطع پاسخ از کلید ذخیره‌شده در `.hambaft-pending.json` استفاده می‌کند.

ابزارهای MCP با نام‌های `list_worker_projects`، `get_worker_project`، `deploy_worker_project` و `restore_worker_project` از مجوز همان کاربر استفاده می‌کنند. برای انتشار یا بازگردانی، کلید یکتای تلاش مجدد را ارائه کنید.

## قابلیت‌ها

- ورکرهای `database`، `sync`، `tool`، `webhook`، `oauth` و `pacer` از کد TypeScript یا JavaScript ساخته و نسخه‌بندی می‌شوند. اجرای دستی، گزارش، اشتراک در فضای کاری و بازگردانی نسخه در استودیو و CLI در دسترس است.
- بلوک سفارشی از منوی درج بلوک، نمای سفارشی از منوی افزودن نمای پایگاه و صفحهٔ سفارشی از کنترل بالای سند انتخاب می‌شوند. بخش سفارشی چیدمان ردیف از نوار تنظیمات چیدمان پایگاه اضافه می‌شود و ردیف جاری را دریافت می‌کند. تغییر صفحه به حالت سفارشی محتوای سند را حفظ می‌کند. کنترل بازگردانی آن را دوباره نمایش می‌دهد.
- هر رابط به پایگاه‌های مشخص متصل می‌شود. کاربر دسترسی‌های درخواستی را پیش از اجرای رابط تأیید می‌کند و می‌تواند آن‌ها را لغو کند. مجوز واقعی صفحه و هر پایگاه هنگام درخواست دوباره بررسی می‌شود. ویرایش فقط با دسترسی معتبر و نسخهٔ ردیف ممکن است.
- SDK پایگاه، طرح فیلدها، جست‌وجو، فیلتر، مرتب‌سازی، صفحه‌بندی، خواندن و نوشتن ردیف و اشتراک خواندنی را ارائه می‌کند. اتصال نام‌گذاری‌شدهٔ صفحه، نگاشت ویژگی و قلاب‌های React نیز در دسترس‌اند. اشتراک فعلی هر ۱۵ ثانیه بازخوانی می‌کند.
- همگام‌سازی افزایشی و جایگزینی اختیاری فقط روی ردیف‌های ثبت‌شدهٔ همان ورکر انجام می‌شوند. تغییر دستی ردیف باعث توقف درگیری نسخه می‌شود. وضعیت نامطمئن نیاز به بررسی و بازیابی صریح دارد.
- ابزارها از MCP قابل مدیریت و اجرا هستند. زمان‌بندی همگام‌سازی و دریافت وب‌هوک با رضایت کاربر، توقف و ازسرگیری پشتیبانی می‌شوند. وب‌هوک‌های قدیمی از توکن اختصاصی در سربرگ Authorization استفاده می‌کنند. وب‌هوک‌های مدیریت‌شده نشانی محرمانه و صف پایدار دارند.
- اگر فهرست انتخابگر بلوک، نما یا صفحه خالی باشد، دکمهٔ «باز کردن استودیوی ورکر» استودیو را در برگهٔ تازه باز می‌کند؛ با بازگشت به انتخابگر، فهرست دوباره دریافت می‌شود. فقط مؤلفه‌های منتشرشده‌ای که مالک یا با کاربر به اشتراک گذاشته شده‌اند نمایش داده می‌شوند.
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
node services/workers/cli/index.js skills analytics --from 2026-12-01 --to 2026-12-21 --json
```

بستهٔ CLI فرمان `hambaft` و نام قدیمی `hambaft-workers` را ارائه می‌کند. `hambaft skills analytics` گزارش مصرف نسخه‌های مهارت سفارشی و داخلی را از دادهٔ اجراهای همان فضای کاری می‌خواند؛ فقط مالک فضای کاری مجاز است. بازهٔ تاریخ فراگیر و حداکثر ۳۶۶ روز است. گزینهٔ `--json` خروجی فشردهٔ ماشین‌خوان و برای خطا نیز یک شیء JSON روی stderr تولید می‌کند. این گزارش دادهٔ تاریخیِ ثبت‌شده در اجراها را می‌شمارد و برای اجراهایی که نسخهٔ مهارت در آن‌ها ثبت نشده، مصرفی نمی‌سازد.

برای فراخوانی API بومی هم‌بافت از `hambaft api METHOD /api/... [--body JSON | --body-file PATH|-] [--json]` استفاده کنید. روش‌های GET، POST، PUT، PATCH و DELETE پشتیبانی می‌شوند. مسیر فقط وقتی پذیرفته می‌شود که شناسهٔ فضای کاری تنظیم‌شده را در یکی از خانواده‌های `/api/workspace/<id>`، `/api/search/<id>`، `/api/file_storage/<id>` یا `/api/hambaft-file-explorer/<id>` داشته باشد. این پوشش مسیرهای واقعی Cloud هامبافت است و قرارداد Notion را پیاده نمی‌کند. Cloud مجوز هر درخواست را دوباره بررسی می‌کند؛ پذیرش مسیر به‌تنهایی مجوز ایجاد نمی‌کند. مسیرهای مدیر، کاربر، مدل هوش مصنوعی و فضای کاری دیگر از این فرمان پذیرفته نمی‌شوند. توکن نشست فقط از `HAMBAFT_ACCESS_TOKEN` خوانده می‌شود و در فایل پروژه ذخیره نمی‌شود.

برای بدنهٔ طولانی یا داده‌ای که نمی‌خواهید در سابقهٔ shell بماند، JSON را از فایل یا ورودی استاندارد بخوانید:

```bash
hambaft api POST "/api/workspace/$HAMBAFT_WORKSPACE_ID/page-view" --body-file ./request.json --json
cat ./request.json | hambaft api POST "/api/workspace/$HAMBAFT_WORKSPACE_ID/page-view" --body-file - --json
```

برای پروژهٔ دارای رابط، `bindings.json` را با شناسهٔ پایگاه‌های واقعی و `configuration.json` را با اتصال صفحه‌ها و ویژگی‌ها پر کنید. برای پیش‌نمایش نما از `--target-type database` و شناسهٔ پایگاه استفاده کنید. برای بخش ردیف، `--placement row --row-id "$ROW_ID"` نیز لازم است. پیش‌نمایش CLI روی پورت ۸۰۴۱ اجرا می‌شود و تغییرها را روی دادهٔ واقعی اعمال می‌کند. پیش‌نمایش استودیو فقط‌خواندنی است و اندازهٔ موبایل و رایانه دارد.

نمونه‌های گردونهٔ فیلم، دفتر خاطرات و نقشهٔ تصویری از استودیو یا CLI قابل بارگیری‌اند. پس از ساخت پایگاه‌ها، نام و نوع ستون‌ها را در انتخاب‌گر تعیین کنید. تصاویر نمونه‌ها به JPEG کوچک تبدیل و در فیلد متن ذخیره می‌شوند. نمونه‌های قدیمی‌تر عادت، نمودار سازمانی، تختهٔ سفید، برنامه‌ریزی و همگام‌سازی در `services/workers/examples` هستند و شناسهٔ فیلدهای آن‌ها در `src/config.ts` تعیین می‌شود.

برای بسته‌بندی وابستگی‌های نصب‌شدهٔ پروژه در دستگاه نویسنده، ابتدا `npm ci --prefix services/workers` را اجرا کنید. سپس گزینهٔ `--bundle` را به فرمان `dev` یا `deploy` بیفزایید. وابستگی‌ها به فایل مستقل تبدیل می‌شوند و React و SDK از میزبان می‌آیند. مجوز و اندازهٔ خروجی را پیش از انتشار بررسی کنید.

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

### همگام‌سازی چندبخشی

در تنظیمات ورکر همگام‌سازی، یک اتصال پایگاه با دسترسی نوشتن انتخاب کنید. نمونهٔ بخش مربوط به manifest در حالت افزایشی چنین است.

```json
{"kind":"sync","databases":{"target":"write"},"sync":{"binding":"target","mode":"incremental","allowDelete":true}}
```

تابع ورکر مکان‌نمای آخر را در `state` دریافت می‌کند و تغییرات صفحه را برمی‌گرداند. کلید هر ردیف باید شناسهٔ پایدار منبع باشد. کلیدهای `properties` شناسهٔ فیلدهای پایگاه مقصد هستند.

```ts
export default async function run({ state }: { state: { cursor?: string } | null }) {
  const page = await fetchPage(state?.cursor);
  return {
    changes: page.items.map(item => ({ type:'upsert', key:item.id, properties:item.cells })),
    hasMore: Boolean(page.nextCursor),
    ...(page.nextCursor ? { nextState:{cursor:page.nextCursor} } : {}),
  };
}
```

`fetchPage` در این نمونه باید با تابع منبع خودتان جایگزین شود. هر صفحه تا ۲۰ تغییر و مکان‌نما تا ۱۶ کیلوبایت پشتیبانی می‌شود. `type:'delete'` فقط در حالت افزایشی با `allowDelete:true` پذیرفته می‌شود. برای جایگزینی کامل، `sync.mode` را `replace` و `allowReplace` را `true` کنید. حذف ردیف‌های ثبت‌شده و دیده‌نشده پس از آخرین صفحه آغاز می‌شود. تغییر هم‌زمان ردیف باعث توقف حذف می‌شود. هر چرخه حداکثر ۱۰۰۰ صفحه و ۱۰٬۰۰۰ کلید دارد.

اجرای دستی کار را در صف قرار می‌دهد. پیشرفت و خطا از تنظیمات یا CLI قابل بررسی است. پیش‌نمایش فقط صفحهٔ بعد را اجرا می‌کند و به نوشتن پایگاه، تغییر وضعیت و درخواست شبکهٔ غیر `GET/HEAD` اجازه نمی‌دهد. اجرای واقعی صفحه نیز همین محدودیت‌های ابزار را دارد و تغییرات مقصد را میزبان پس از اعتبارسنجی اعمال می‌کند. برای بازنشانی مکان‌نما، کار فعال را متوقف کنید. داده و نگاشت ردیف‌ها حفظ می‌شوند. پس از خطای نامطمئن Cloud ابتدا نگاشت ناتمام را بررسی و بازیابی کنید.

```bash
hambaft sync status --id WORKER_UUID
hambaft sync preview --id WORKER_UUID --bindings '{"target":"DATABASE_UUID"}'
hambaft sync trigger --id WORKER_UUID --bindings '{"target":"DATABASE_UUID"}'
hambaft sync schedule --id WORKER_UUID --bindings '{"target":"DATABASE_UUID"}' --interval 1800 --confirm
hambaft sync pause --id WORKER_UUID --job JOB_UUID
hambaft sync resume --id WORKER_UUID --job JOB_UUID --confirm
hambaft sync reset --id WORKER_UUID --binding target --database DATABASE_UUID --confirm
```

ورکرهای قدیمی همچنان با `sync.reconcile(binding, records, 'incremental')` کار می‌کنند. حالت قدیمی `replace` نیازمند `allowReplace:true` و حداکثر ۲۰ رکورد مدیریت‌شده است. در بخش نگهداری استودیو، ورودی بازیابی شامل `binding`، `databaseId`، `key`، `action` با مقدار `keep` یا `forget` و برای `keep` شناسهٔ `rowId` است. اتصال پایگاه مدیریت‌شده به `binding`، `databaseId` و `viewId` نیاز دارد. ساخت آن به `binding`، `parentId`، `name` و فهرست اختیاری `fields` نیاز دارد.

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

ذخیرهٔ پیش‌نویس و نسخه‌های صفحه به جدول‌های `page_drafts` و `page_draft_versions` نیاز دارد. هنگام آماده‌سازی سرور، مهاجرت سرویس ایجنت را اجرا و دسترسی نقش اجرای ایجنت به هر دو جدول جدید را نیز برقرار کنید. بازگردانی نسخه ابتدا آن را به ویرایشگر می‌آورد؛ ذخیرهٔ آن یک نسخهٔ تازه می‌سازد و در صورت تغییر هم‌زمان با تعارض متوقف می‌شود.

۴. برای OAuth، `WORKER_OAUTH_CALLBACK_URL` باید دقیقاً `AGENTS_PUBLIC_ORIGIN/agent-api/worker-oauth/callback` باشد. مقدار `WORKER_OAUTH_PROVIDERS` یک شیء JSON با کلید نام ارائه‌دهنده و فیلدهای `clientId`، `clientSecret`، `authorizationUrl`، `tokenUrl`، `scopes` و `resourceOrigins` است. رازها را فقط در محیط امن قرار دهید. مبدأهای لازم باید در manifest ورکر نیز اعلام شوند.

۵. وب را با `pnpm --dir apps/web run build` بسازید. استودیو به‌صورت بستهٔ جداگانه با React 19 و Astryx ساخته می‌شود. در توسعه `pnpm --dir apps/web dev` پیش‌نمایش را روی پورت ۸۰۰۳ اجرا می‌کند. مسیر `/agent-api` باید به ایجنت سازگار وصل شود.

نمای مدیریت فضای کاری نقش مالک را در Cloud بررسی می‌کند و شمار ورکرها، اجراها و فراخوانی‌های ۳۰ روز اخیر را نشان می‌دهد. توقف مالک روی اجراهای آیندهٔ همان کار اثر می‌گذارد. پس از رفع توقف، صاحب کار باید برای ادامه دوباره رضایت دهد. برای استفاده، مهاجرت بالا باید ستون `admin_paused` را در جدول `jobs` ایجاد کند.

مالک می‌تواند ورکرهای کل فضای کاری را با تأیید غیرفعال کند. اجراهای تازه، فراخوانی ابزار و دریافت وب‌هوک متوقف می‌شوند؛ اجرای آغازشده ممکن است پایان یابد. تاریخچه، توقف کار و لغو اعتبارنامه در دسترس می‌مانند. فعال‌سازی دوباره می‌تواند کارهای فعال قبلی و زمان‌بندی‌های عقب‌افتاده را اجرا کند. مهاجرت افزایشی جدول `workspace_policy` را بسازید و به نقش سرویس دسترسی خواندن و نوشتن آن بدهید.

## قرارداد رابط سفارشی

یک تعریف می‌تواند چند محل نمایش داشته باشد. `placements` از `block`، `view`، `page` و `row` انتخاب می‌شود. برای ردیف، `rowAccess` به‌صورت پیش‌فرض `read` است. نمونهٔ manifest

```json
{
  "name": "Project tasks",
  "kind": "customBlock",
  "entry": "index.tsx",
  "placements": ["block", "view", "row"],
  "rowAccess": "read",
  "databases": { "tasks": "write" },
  "pages": { "brief": "read" },
  "properties": {
    "tasks": {
      "title": { "name": "Title", "type": "RichText" },
      "done": { "name": "Done", "type": "Checkbox" }
    }
  }
}
```

قالب اتصال نمونه در `configuration.json` چنین است. شناسه‌های زیر را با مقدار واقعی جایگزین کنید.

```json
{
  "pages": { "brief": "11111111-1111-4111-8111-111111111111" },
  "properties": { "tasks": { "title": "field1", "done": "field2" } }
}
```

قلاب `useDatabase('tasks', { limit: 50 }, true)` داده را با کلیدهای معنایی می‌خواند. `databases.byKey('tasks')` عملیات خواندن و نوشتن را با همین کلیدها فراهم می‌کند. `pages.get/content/rename/updateBlock` روی صفحهٔ متصل کار می‌کنند. `rows.current/update` فقط ردیف جاری در محل چیدمان ردیف را می‌پذیرند. `navigation.openPage/openDatabase/openRow` مقصد متصل را پس از تأیید بیننده باز می‌کنند؛ بازکردن ردیف ابتدا عضویت آن را در پایگاه متصل بررسی می‌کند. `getContext` و قلاب `useWorkerContext` محل، میزبان و بیننده را ارائه می‌کنند. `getTheme` و `useWorkerTheme` توکن‌های رنگ و حالت تیره را می‌خوانند.

سه نمونهٔ قابل نصب رفتارهای متفاوت را نشان می‌دهند: گردونهٔ فیلم با پخش خودکار قابل توقف، تغییر پوستر و بازکردن صفحهٔ ردیف؛ دفتر خاطرات با تاریخ جلالی و ورق‌زدن قابل کاهش حرکت؛ نقشه با تصویر بارگذاری‌شده و نشانگرهای متصل به ردیف. اتصال ویژگی‌های نمونه همچنان در زمان نصب قابل نگاشت به شناسه‌های واقعی همان پایگاه است.

### ساخت رابط با هوش مصنوعی

در استودیو، توضیح فارسی یا انگلیسی را بنویسید و یکی از مدل‌های حساب AI فعال در بخش اتصال‌های ایجنت را انتخاب کنید. استودیو نام حساب فعال را نشان می‌دهد و اگر اتصال قطع باشد، برای اتصال یا اتصال دوباره مسیر بخش اتصال‌ها را ارائه می‌کند. کد تولیدشده فقط به‌صورت پیش‌نویس قابل‌ویرایش وارد ویرایشگر بسته می‌شود؛ پیش از انتشار باید آن را بررسی کنید، اتصال داده‌ها را انتخاب کنید و پیش‌نمایش بگیرید. ساخت خودکار به معنی انتشار یا اجرای بدون بررسی نیست.

نمونه‌های تازه آخرین نسخهٔ سازگار را دنبال می‌کنند. نمونه‌های قدیمی تا انتخاب صریح کاربر روی نسخهٔ خود باقی می‌مانند. تغییر مجوز یا اتصال به تأیید دوباره نیاز دارد. تغییر ناسازگار طرح روی آخرین نسخهٔ سازگار متوقف می‌شود و کاربر باید نمونه را جایگزین کند. مالک می‌تواند مؤلفه را برای استفاده به اشتراک بگذارد و دسترسی به کد منبع را جداگانه تنظیم کند. دسترسی به محل نصب و منابع متصل در Cloud بررسی می‌شود.

## مرزهای فعلی

- اتصال مستقیم به Notion و سازگاری اجرایی با بسته‌ها یا CLI آن وجود ندارد. قراردادها و داده‌ها متعلق به هامبافت هستند.
- اجرای وابستگی از شبکه در قاب و اجرای کد در صفحات عمومی پشتیبانی نمی‌شوند. وابستگی‌های قابل بسته‌بندی باید پیش از انتشار در دستگاه نویسنده آماده شوند.
- API صفحه به عنوان و محتوای سند و ویرایش متن بلاک با کنترل نسخه محدود است. پروفایل عمومی اعضا و بازکردن نشانی خارجی پشتیبانی نمی‌شوند. اشتراک داده با بازخوانی دوره‌ای انجام می‌شود.
- نمای سفارشی به پشتیبانی ساخت اتمی نمای پایگاه و نگهداری `extra` نیاز دارد. صفحه و چیدمان ردیف به مسیر مقایسه و ثبت اتمی metadata نیاز دارند. سرور فاقد این مسیرها عملیات را رد می‌کند.
- زمان‌بندی تا اعتبار نشست کاربر فعال است. پس از خطای نامطمئن، کار متوقف می‌شود و بررسی و بازیابی صریح لازم است.
- اجرای واقعی به PostgreSQL، Cloud دارای مجوزهای لازم و میزبان دارای gVisor وابسته است. پذیرش یکپارچه با دو حساب و بررسی مرورگر در محیط آزمایشی لازم است.

منابع پژوهش در [بررسی بلوک‌های سفارشی](../../doc/notion-custom-blocks-research.fa.md) آمده‌اند.

## اشتراک با اعضای منتخب

مالک در تنظیمات ورکر یا پروژه، عضو را اضافه می‌کند و سطح «امکان اتصال» یا «مدیریت و انتشار» را انتخاب می‌کند. خواندن کد منبع با گزینهٔ جداگانه مجاز می‌شود. دسترسی پروژه شامل قابلیت‌های آن است. مدیریت اشتراک در اختیار مالک باقی می‌ماند. اعضا برای داده‌ها به مجوز Cloud خود نیاز دارند. اجرای ورکر دارای راز شخصی برای دیگران بسته می‌ماند.

برای دریافت فهرست از CLI، شناسه را همراه نوع پروژه مشخص کنید.

```sh
hambaft share --id WORKER_ID --members
hambaft share --id PROJECT_ID --members --project
hambaft share --id PROJECT_ID --members --project --grants grants.json --confirm
```

فایل تغییر باید شمارهٔ `revision` دریافت‌شده و آرایهٔ `grants` را داشته باشد. هر عضو شامل `user_id`، مقدار `connect` یا `manage` در `level` و مقدار بولی `source_access` است. آرایهٔ خالی همهٔ مجوزهای منتخب را لغو می‌کند. اشتراک قدیمی با کل فضای کاری مستقل است و باید جداگانه خاموش شود. تغییر هم‌زمان با تعارض متوقف می‌شود. ابزارهای MCP متناظر `get_worker_members` و `set_worker_members` هستند.

## وب‌هوک مدیریت‌شده

در مشخصات قابلیت `webhook` تنظیمات زیر را قرار دهید. نام راز باید در فهرست `secrets` باشد و مقدار آن را در تنظیمات ورکر ذخیره کنید. تنظیم امضا و شناسهٔ تحویل اختیاری است.

```json
{
  "kind": "webhook",
  "entry": "events.ts",
  "secrets": ["signing"],
  "webhook": {
    "ratePerMinute": 60,
    "retrySafe": false,
    "dedupeHeader": "x-github-delivery",
    "signature": {
      "header": "x-hub-signature-256",
      "secret": "signing",
      "prefix": "sha256="
    }
  }
}
```

ورکر آرایه‌ای از رویدادها را در `input` دریافت می‌کند. هر رویداد `deliveryId`، `method`، `headers`، `body` و `rawBody` دارد. بدنهٔ شیء JSON در `body` قرار می‌گیرد. برای بدنه‌های دیگر `body` شیء خالی است و متن اصلی در `rawBody` می‌ماند. امضا با بایت‌های اصلی UTF-8 و HMAC-SHA256 بررسی می‌شود. سربرگ‌های اعتبارنامه و پراکسی به ورکر منتقل نمی‌شوند. بدنه تا ۹۶ کیبی‌بایت پذیرفته می‌شود.

پس از انتشار، مقدار راز را ذخیره و کار وب‌هوک را بسازید. نشانی محرمانه فقط هنگام ساخت نشان داده می‌شود. درخواست `POST` به نشانی با پاسخ ۲۰۲ و شناسهٔ تحویل پذیرفته می‌شود و پردازش در صف انجام می‌گیرد. `AGENTS_PUBLIC_ORIGIN` باید مبدأ عمومی HTTPS یا نشانی HTTP محلی باشد و مسیر `/agent-api` به سرویس ایجنت برسد. ثبت نشانی کامل وب‌هوک در گزارش پراکسی را غیرفعال کنید.

شناسهٔ ارائه‌دهنده در صورت تنظیم `dedupeHeader` الزامی است. درخواست یکسان تا هفت روز دوباره اجرا نمی‌شود. استفاده از همان شناسه با بدنهٔ متفاوت رد می‌شود. تاریخچهٔ تحویل و نتیجهٔ نامشخص از تنظیمات قابل مشاهده‌اند. تلاش مجدد دستی نیازمند تأیید است. با `retrySafe:true` حداکثر سه تلاش خودکار انجام می‌شود. این گزینه را تنها برای ورکرهایی فعال کنید که تکرار عملیات آن‌ها ایمن است. دادهٔ تحویل رمزگذاری می‌شود و سوابق پایان‌یافته پس از هفت روز پاک می‌شوند. صف هر کار حداکثر ۱۰۰۰ تحویل در انتظار یا اجرا دارد. هنگام توقف، تحویل‌های موجود تا ادامهٔ کار در صف می‌مانند.

پس از مهاجرت، نقش اجرای سرویس باید روی جدول‌های تازه نیز مجوز داشته باشد. نام نقش را با نقش واقعی سرویس جایگزین کنید.

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON
  hambaft_workers.webhook_limits,
  hambaft_workers.webhook_deliveries
TO hambaft_agents_runtime;
```

```sh
hambaft webhook create --id WORKER_UUID --bindings '{}' --confirm
hambaft webhook status --job JOB_UUID
hambaft webhook retry --job JOB_UUID --delivery DELIVERY_UUID --confirm
```

ابزارهای MCP متناظر `create_worker_webhook`، `list_worker_webhook_deliveries` و `retry_worker_webhook_delivery` هستند. نسخه‌های قدیمی فاقد تنظیم `webhook` مسیر توکن سربرگ را حفظ می‌کنند.

## بررسی سفارشی و پاسخ هم‌زمان وب‌هوک

برای پروتکل‌هایی که پاسخ چالش یا روش امضای ویژه دارند، در تنظیمات قابلیت وب‌هوک بررسی سفارشی را فعال کنید. در مشخصات از `"verify":{"secrets":["signing"]}` درون `webhook` استفاده کنید و نام راز را در `secrets` قابلیت نیز قرار دهید. بررسی امضای داخلی و بررسی سفارشی هم‌زمان فعال نمی‌شوند. رازها را پیش از ساخت کار در بخش اجرا ذخیره کنید.

فایل ورودی باید تابع نام‌دار `verify` و تابع پیش‌فرض پردازش تحویل را صادر کند. نمونهٔ زیر امضای HMAC را بررسی می‌کند. برای چالش‌های GET و HEAD، منطق تأیید مخصوص ارائه‌دهنده را اضافه کنید و `deliver:false` برگردانید.

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { WebhookVerificationRequest, WebhookVerificationContext,
  WebhookVerificationResponse } from '@hambaft/workers';

export function verify(request: WebhookVerificationRequest,
  context: WebhookVerificationContext): WebhookVerificationResponse {
  const secret = context.secrets.signing;
  const signature = request.headers['x-signature'] ?? '';
  if (request.method !== 'POST' || !secret || !/^[a-f0-9]{64}$/i.test(signature))
    return { status: 401, deliver: false };
  const expected = createHmac('sha256', secret).update(request.rawBody).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex')))
    return { status: 401, deliver: false };
  return { status: 202, deliver: true };
}

export default async function run({ input }) {
  return { received: input.length };
}
```

درخواست شامل `method`، `url`، `query`، سرآیندهای پالایش‌شده و `rawBody` است. فقط رازهای انتخاب‌شده به `context.secrets` می‌رسند. تابع بررسی در محیط ایزوله با سقف چهار ثانیه اجرا می‌شود و به عملیات داده یا شبکه دسترسی ندارد. پاسخ باید وضعیت ۲۰۰ تا ۲۹۹ یا ۴۰۰ تا ۴۹۹ داشته باشد. بدنه تا ۸ کیبی‌بایت و نوع محتوا از `text/plain` یا `application/json` پذیرفته می‌شود. در صورت حذف `deliver`، وضعیت موفق تحویل را وارد صف می‌کند و وضعیت خطا تحویل نمی‌شود. مقدار صریح `deliver` این رفتار را تغییر می‌دهد.

پس از پنج شکست پیاپی تابع یا پایان مهلت اجرای آن، بررسی مسدود می‌شود. خطای زیرساخت به شمار شکست‌ها افزوده نمی‌شود. وضعیت را در تاریخچهٔ تحویل ببینید و پس از بررسی تابع و رازها، آن را بازنشانی کنید. غیرفعال کردن بررسی اجازهٔ تحویل POST بدون اجرای تابع را می‌دهد و نیازمند تأیید است.

```sh
hambaft webhook verification --job JOB_UUID
hambaft webhook verify --job JOB_UUID --enable --confirm
hambaft webhook verify --job JOB_UUID --disable --confirm
```

ابزارهای MCP متناظر `get_worker_webhook_verification` و `set_worker_webhook_verification` هستند. تغییر وضعیت به تأیید صریح نیاز دارد.

## ابزار ورکر برای ایجنت

در تنظیمات قابلیت «ابزار»، گزینهٔ در دسترس قرار دادن برای ایجنت را روشن کنید. عنوان، توضیح کاربرد، فیلدهای ورودی و در صورت نیاز شِمای خروجی را مشخص کنید. ویرایشگر دیداری فیلدهای ساده و مقدار تهی را پشتیبانی می‌کند. برای آرایه، شیء تودرتو، محدودیت‌ها و تعریف‌های محلی از ویرایش JSON استفاده کنید. تنظیمات فقط‌خواندنی عملیات نوشتن از مسیر دادهٔ ورکر را مسدود می‌کند. درخواست GET بیرونی ممکن است در سرویس مقصد اثر داشته باشد، پس مبدأ باید مورد اعتماد باشد.

پس از انتشار، در تنظیمات ایجنت ابزار را انتخاب و برای هر اتصال، شناسهٔ پایگاه را تعیین کنید. ایجنت محدود فقط از پایگاه‌های موجود در منابع خودش استفاده می‌کند. سرویس مجوز کاربر و اشتراک ورکر را هنگام اجرا دوباره بررسی می‌کند. ابزارهای دارای امکان نوشتن تابع سیاست تأیید ایجنت هستند. اگر نسخهٔ ابزار پس از درخواست تأیید تغییر کند، تأیید تازه لازم است. ورکر مشترک دارای راز برای اعضای دیگر در فهرست ابزارها نمایش داده نمی‌شود.

نمونهٔ بخش `tool` در `manifest.json`

```json
{
  "title": "Find customer",
  "description": "Find a customer by name.",
  "readOnlyHint": true,
  "inputSchema": {
    "type": "object",
    "properties": { "name": { "type": "string" } },
    "required": ["name"],
    "additionalProperties": false
  },
  "outputSchema": { "type": "string" }
}
```

تابع ورکر ورودی را در `input` دریافت می‌کند. خروجی پس از اجرا با شِمای اختیاری سنجیده می‌شود. در صورت خطای خروجی، پیش از اجرای دوبارهٔ ابزار نوشتنی نتیجهٔ احتمالی عملیات را بررسی کنید.

```ts
export default async function run({ input }: { input: { name: string } }) {
  return input.name;
}
```

پروژه‌های ساخته‌شده با CLI تعریف نوع `@hambaft/workers/schema-builder` را نیز دریافت می‌کنند. می‌توانید شِما را در ابزار توسعه بسازید و با `JSON.stringify` در قرارداد منتشر کنید.

```ts
import { j, type Infer } from '@hambaft/workers/schema-builder';

const schema = j.object({ name: j.string().describe('Customer name'), limit: j.integer().nullable() });
type Input = Infer<typeof schema>;
const json = JSON.stringify(schema, null, 2);
```

ورودی ریشه باید شیء با `properties`، `required` و `additionalProperties: false` باشد. شِما از نوع‌های ساده، آرایه، `anyOf`، قالب‌های مشخص و ارجاع به `$defs` محلی بدون چرخه پشتیبانی می‌کند. ارجاع بیرونی و عبارت منظم دلخواه پذیرفته نمی‌شوند. محدودیت اندازه و عمق هنگام انتشار بررسی می‌شود. پذیرش نهایی با حساب مدل و runner واقعی در محیط آزمایشی لازم است.

### رازهای محدود به ورکر و پروژه

پس از انتشار، در بخش «اتصال‌ها» تنظیمات ورکر یا پروژه را انتخاب کنید. نام و مقدار راز در همان صفحه ذخیره می‌شوند. مقدار ذخیره‌شده دوباره نمایش داده نمی‌شود. قابلیت‌های پروژه از محدودهٔ مشترک همان پروژه استفاده می‌کنند و هر قابلیت تنها رازهای اعلام‌شده در مشخصات خودش را می‌خواند. مالک می‌تواند راز را تغییر دهد یا با تأیید حذف کند.

ورکرهای قدیمی تا زمان انتقال از رازهای شخصی پیشین استفاده می‌کنند. انتقال با تأیید، رازهای اعلام‌شده در نسخه‌های موجود را به محدودهٔ همان ورکر یا پروژه کپی می‌کند. حذف راز از محدودهٔ تازه به مقدار شخصی بازنمی‌گردد. اعضای دیگر به رازهای مالک دسترسی ندارند.

```bash
hambaft env list --id WORKER_ID
hambaft env set --id WORKER_ID --name API_KEY --value-file /secure/api-key
hambaft env set --id PROJECT_ID --project --name API_KEY --value-file -
hambaft env migrate --id WORKER_ID --confirm
hambaft env delete --id PROJECT_ID --project --name API_KEY --confirm
```

ورودی `-` از ورودی استاندارد خوانده می‌شود و نویسه‌های پایان خط را حفظ می‌کند. برای جلوگیری از ثبت راز در تاریخچهٔ فرمان، مقدار را در آرگومان فرمان وارد نکنید. ابزارهای MCP فقط نام‌ها، انتقال و حذف تأییدشده را ارائه می‌کنند. ثبت مقدار را از تنظیمات یا CLI انجام دهید تا مقدار وارد گفت‌وگوی ایجنت نشود.
