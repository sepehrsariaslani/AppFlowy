# قرارداد پیشنهادی API برای کنسول مدیریت هم‌بافت

**وضعیت: پیشنهاد طراحی؛ endpointهای این سند پیاده‌سازی نشده‌اند.** این سند قرارداد لازم برای فعال‌کردن بخش‌هایی را ثبت می‌کند که رابط Astryx آن‌ها را نشان می‌دهد اما سرویس فعلی API یا مجوز لازم را ندارد. مسیرها و schemaهای پیشنهادی باید با مالک Cloud و سیاست دسترسی تأیید شوند.

## مرزهای موجود

- نشست مدیر در `admin_frontend` سمت سرور نگه‌داری می‌شود. مرورگر نباید access token سرویس یا credential درگاه، پیامک و ایمیل را دریافت کند.
- Commerce فعلی در Cloud endpointهای `/api/admin/hambaft-commerce/overview`, `/orders` و `/expenses` دارد. checkout و callback زرین‌پال موجودند و تعرفه‌های Plus/Business در `plan_price_rial` ثابت هستند.
- داشبورد فعلی فقط شمار واقعی کاربران، فضاها، دعوت‌ها و مهمان‌ها را از `admin_home` می‌گیرد؛ نمودار رشد/فعال‌بودن زمانی یا مسیر تعامل هنوز منبع داده ندارد.
- خواندن فهرست قالب، دسته و سازنده در Cloud موجود است. نوشتن آن‌ها علاوه بر JWT، نقش `supabase_admin` و محدودیت ایمیل مشخص دارد؛ این مجوز با نقش عمومی مدیر کنسول یکسان نیست و نباید در proxy دور زده شود.
- endpointهای workspace با نام `page-view` برای سند و viewهای workspace هستند؛ این نام یا داده‌ها منبع تحلیل بازدید محصول نیستند.
- Cloud اعلان ایمیلی می‌فرستد، ولی در کد فعلی API مدیریت provider، قالب و گزارش تحویل کنسول پیدا نشد.

## مدیریت قالب‌های محصول

- BFF کنسول: `GET /web-api/admin/templates`, `GET /web-api/admin/templates/{template_id}`, `POST /web-api/admin/templates`, `PATCH /web-api/admin/templates/{template_id}`, `POST /web-api/admin/templates/{template_id}/publish` و `POST /web-api/admin/templates/{template_id}/archive`.
- دسته‌ها و سازندگان: `GET/POST /web-api/admin/template-categories`, `PATCH/DELETE /web-api/admin/template-categories/{category_id}`, `GET/POST /web-api/admin/template-creators` و `PATCH/DELETE /web-api/admin/template-creators/{creator_id}`. پاسخ فهرست باید جست‌وجو، فیلتر وضعیت، دسته، سازنده و صفحه‌بندی محدود داشته باشد.
- هر نوشتن `expected_revision` و `Idempotency-Key` می‌گیرد. قالب شامل نام، توضیح، category، creator، تصویر/preview مجاز، وضعیت draft/published/archived و زمان انتشار است. انتشار و آرشیو جدا از ویرایش پیش‌نویس ثبت می‌شود.
- Cloud باید مجوزهای scoped مانند `template_catalog.read` و `template_catalog.write` را برای principal کنسول بررسی کند. BFF نباید نشست مدیر را به `supabase_admin` تبدیل کند یا allowlist ایمیلی فعلی را دور بزند؛ migration مجوز باید جداگانه بررسی و پذیرفته شود. تا آن زمان CRUD UI غیرفعال می‌ماند.

## قرارداد مشترک

- مسیرهای `/web-api/admin/*` فقط proxy احراز‌شدهٔ نشست مدیر هستند. proxy پیش از هر خواندن یا نوشتن هویت و مجوز را سمت سرور بررسی می‌کند و token را به پاسخ یا log مرورگر نمی‌فرستد.
- APIهای Cloud نیز مستقل از UI نقش و دسترسی را دوباره بررسی می‌کنند. نبود مجوز باید پاسخ `403` و نبود سرویس پاسخ `503` بدهد؛ رابط نباید شکست را به دادهٔ خالی تعبیر کند.
- فهرست‌ها صفحه‌بندی cursor یا page/size محدود دارند؛ mutationها شناسهٔ idempotency می‌پذیرند؛ زمان‌ها UTC و مبالغ مالی همراه واحد صریح هستند.
- هر mutation مدیریتی به audit append-only با actor، action، object، زمان، نتیجه و request id نیاز دارد. secret، متن سند، ایمیل کامل و payload حساس در audit یا telemetry ذخیره نمی‌شوند.

## نقش‌ها و دسترسی‌های پیشنهادی

| نقش | محدودهٔ مجاز پیشنهادی |
| --- | --- |
| `console_owner` | همهٔ scopeها، مدیریت دسترسی مدیران و credentialهای provider |
| `user_admin` | خواندن/مدیریت کاربران، فضاها، دعوت‌ها و SSO از endpointهای مجاز موجود |
| `template_manager` | خواندن و ویرایش کاتالوگ قالب، دسته و سازنده |
| `support_agent` | صف تیکت، پیام‌های کاربر و وضعیت رخدادهای پشتیبانی |
| `finance_admin` | سفارش، هزینه، پلن، فاکتور، تراکنش و گزارش مغایرت |
| `analytics_reader` | فقط خلاصه‌های تجمیعی محصول و KPIهای مجاز |
| `communications_admin` | وضعیت provider، قالب و outbox؛ نوشتن secret فقط با scope جداگانه |
| `ops_reader` | metrics، وضعیت سرویس، log پالایش‌شده، backup و audit خواندنی |
| `ops_operator` | actionهای allowlistشدهٔ سرویس و ساخت backup؛ بدون restore |
| `ops_restore` | restore تأییدشده پس از re-auth و بررسی checksum |

- یک مدیر می‌تواند چند نقش داشته باشد. نقش‌ها در session امضاشدهٔ سمت سرور resolve می‌شوند؛ UI فقط ناوبری را بر اساس capability محدود می‌کند و مجوز هر درخواست را خود API دوباره بررسی می‌کند. هیچ roleی از ایمیل، query یا دادهٔ ارسالی مرورگر استنتاج نمی‌شود.
- تغییر پلن/درگاه، نوشتن credential، حذف/قفل کاربر، restart سرویس و restore به reason، re-auth و audit نیاز دارند. scopeهای حساس پیش‌فرض deny هستند و ارتقای نقش فقط توسط `console_owner` انجام می‌شود.
- این ماتریس پیشنهاد است؛ endpoint فعلی `require_admin` و محدودیت `supabase_admin` هنوز همین RBAC را پیاده نمی‌کنند. تا احراز هویت و migration مجوزهای scoped آزمایش نشوند، نقش تازه به API موجود map نمی‌شود.

## پشتیبانی کاربر و رخداد سرویس

### تیکت و درخواست کاربر

- کاربر: `POST /api/support/tickets`, `GET /api/support/tickets`, `GET /api/support/tickets/{ticket_id}` و `POST /api/support/tickets/{ticket_id}/messages`.
- مدیر: `GET /api/admin/support/tickets`, `GET /api/admin/support/tickets/{ticket_id}`, `PATCH /api/admin/support/tickets/{ticket_id}` و `POST /api/admin/support/tickets/{ticket_id}/messages`.
- فیلدهای پایه: `ticket_id`, `category` (`bug` یا `request`), `subject`, `description`, `status`, `priority`, `assignee_id`, `created_at`, `updated_at` و پیام‌های زمان‌دار. مالکیت کاربر از token سمت سرور گرفته می‌شود، نه از شناسهٔ ارسالی مرورگر.
- وضعیت‌های پیشنهادی: `open`, `in_progress`, `waiting_for_user`, `resolved`, `closed`. تغییر وضعیت و مسئول فقط برای مدیر مجاز است و دلیل تغییر در audit ثبت می‌شود.
- پیوست‌ها باید از storage مجاز، نوع/حجم محدود، scan و URL کوتاه‌عمر استفاده کنند؛ مسیر فایل یا URL عمومی دلخواه از کاربر پذیرفته نشود.

### رخداد

- `GET /api/admin/incidents`, `GET /api/admin/incidents/{incident_id}`, `POST /api/admin/incidents` و `PATCH /api/admin/incidents/{incident_id}`؛ timeline با `POST /api/admin/incidents/{incident_id}/events` افزوده می‌شود.
- رکورد شامل عنوان، سرویس، severity، status، شروع/پایان، مسئول، اثر کاربر و eventهای زمان‌دار است. منبع alert خودکار باید پیش از نمایش رخدادهای خودکار مشخص شود؛ تا آن زمان فقط رخداد ثبت‌شدهٔ واقعی نشان داده شود.
- تغییر severity/status و بستن رخداد audit می‌شود. حذف فیزیکی timeline مجاز نیست.

## آمار first-party محصول

- وب‌اپ رویدادهای مجاز را به `POST /api/product-events` به شکل batch می‌فرستد؛ endpoint مدیریت فقط خلاصه می‌خواند: `GET /api/admin/product-analytics/summary?from=...&to=...&group_by=day|route|placement|event`.
- allowlist اولیه: `page_view`, `placement_impression`, `placement_click`. `route_key`, `placement_key` و `control_key` از شناسه‌های محدود و تعریف‌شده در کد UI می‌آیند؛ بنابراین گزارش نشان می‌دهد کدام جایگاه و کدام کنترل دیده یا کلیک شده است. مختصات خام، selector دلخواه، متن آزاد، query حساس، عنوان/محتوای سند، ایمیل یا شناسهٔ مستقیم کاربر ثبت نمی‌شود.
- گزارش می‌تواند بر اساس روز، route، placement، control و event گروه‌بندی شود و مسیر پرترافیک، impression و نرخ کلیک کنترل‌ها را نشان دهد؛ پاسخ خامِ session یا ردیف رویداد فردی به کنسول داده نمی‌شود.
- سرور زمان را تعیین/اعتبارسنجی می‌کند، نرخ را محدود می‌کند و نتیجه را روزانه تجمیع می‌کند. در پاسخ مدیریت فقط تعداد و قیف تجمیعی برمی‌گردد؛ ردیف رویداد فردی و شناسهٔ session خام به کنسول داده نمی‌شود.
- retention، حداقل تعداد نمونه برای نمایش برش‌ها و سیاست consent/privacy باید پیش از فعال‌سازی مشخص شوند. این گزارش مستقل از Google Search Console است.

## پلن، پرداخت و فاکتور

- کاتالوگ پیشنهادی: `GET /api/admin/hambaft-commerce/plans`, `PUT /api/admin/hambaft-commerce/plans/{plan_id}` و `GET /api/admin/hambaft-commerce/price-history`. قیمت جدید version و `effective_at` دارد؛ سفارش snapshot همان نسخه را ثبت می‌کند تا تغییر بعدی مبلغ سفارش قبلی را عوض نکند.
- فاکتور مستقل به جدول و چرخهٔ دادهٔ جدا نیاز دارد: `GET /api/admin/hambaft-commerce/invoices`, `GET /api/admin/hambaft-commerce/invoices/{invoice_id}` و export مجاز. فاکتور صادرشده تغییرناپذیر است؛ اصلاح با credit/void و دلیل ثبت‌شده انجام می‌شود.
- درگاه قابل انتخاب از allowlist سمت سرور است. زرین‌پال مسیر موجود است. برای Zibal، adapter جدید باید درخواست/بازگشت/verify را در سرور انجام دهد؛ موفقیت فقط پس از verify سمت سرور و تطبیق مبلغ، سفارش و شناسهٔ پیگیری ثبت می‌شود. callback تکراری idempotent است و کلید مرچنت فقط secret سمت سرور می‌ماند. مرجع رسمی: [مستندات API درگاه پرداخت زیبال](https://help.zibal.ir/ipg/).
- گزارش مغایرت باید به تراکنش تأییدشده و گزارش provider متکی باشد؛ عدد برآوردی فعلی سود، جای دفترکل یا reconciliation را نمی‌گیرد.

## پیامک و ایمیل

- ارائه‌دهندهٔ SMS باید به‌صورت adapter سمت سرور انتخاب شود؛ پیش از انتخاب provider و دسترسی حساب، ارسال فعال نمی‌شود. API پیشنهادی برای مدیر: `GET /api/admin/communications/providers`, `PUT /api/admin/communications/providers/{provider_id}` و `GET /api/admin/communications/deliveries`.
- `GET` فقط نام، وضعیت اتصال و زمان آخرین بررسی را برمی‌گرداند. credential با mutation جداگانه نوشته می‌شود، در پاسخ mask/بازخوانی نمی‌شود و در secret store نگه‌داری می‌شود.
- قالب پیام versioned است؛ ارسال شامل delivery id، provider id، نوع قالب، وضعیت، زمان و کد خطای پاک‌سازی‌شده است. ایمیل‌های خروجی یک outbox مدیریتی صفحه‌بندی‌شده با جست‌وجوی نوع/وضعیت/زمان دارند؛ preview فقط از قالب مجاز و با مجوز `communications.message_preview` قابل مشاهده است. شماره/آدرس گیرنده در جدول عمومی analytics یا log قابل‌جست‌وجو قرار نمی‌گیرد و در فهرست‌ها mask می‌شود.
- email notification موجود Cloud باید از تنظیم provider کنسول تفکیک بماند تا اتصال واقعی provider و سیاست ارسال روشن شود.

## سلامت میزبان و audit

- `/api/admin/host-metrics?range=...` فقط از منبع پایش زیرساختِ مجاز، CPU، حافظه و فضای دیسک را با واحد و زمان نمونه برمی‌گرداند. وب‌کانتینر نباید برای خواندن میزبان دسترسی privileged بگیرد یا مسیر دلخواه فایل سیستم را باز کند.
- `/api/admin/system/services` وضعیت سرویس‌های allowlistشده، revision، uptime و آخرین health check را می‌دهد. `GET /api/admin/system/services/{service_id}/logs?cursor=...` فقط logهای محدود و پالایش‌شده را می‌دهد؛ دسترسی به محیط، secret، فایل دلخواه یا command shell ارائه نمی‌شود.
- `POST /api/admin/system/services/{service_id}/actions` فقط actionهای allowlistشده مانند `restart` یا `reload` را با reason، تأیید صریح، `Idempotency-Key` و ثبت audit صف می‌کند. پاسخ job id و وضعیت واقعی worker است؛ اجرای shell دلخواه از مرورگر ممنوع است.
- `GET /api/admin/system/backups` زمان، اندازه، مقصد، وضعیت checksum و نتیجهٔ آخرین backup تأییدشده را نشان می‌دهد. درخواست backup یک job سمت‌سرور است؛ retention فقط یک نسخهٔ کامل و تأییدشده را نگه می‌دارد. Restore ابتدا dry-run و اعتبارسنجی checksum می‌خواهد و فقط با مجوز جدا، تأیید روشن و ثبت کامل audit اجرا می‌شود.
- `/api/admin/audit-events?cursor=...` فقط read-only و صفحه‌بندی‌شده است؛ جست‌وجو روی actor، action، object و زمان مجاز است. payload حساس، token و متن محتوا نمایش داده نمی‌شوند.
- تا انتخاب و اتصال منبع metrics، runner سرویس و storage غیرقابل‌دستکاری audit، این APIها وضعیت `unconfigured` دارند و کارت‌ها عدد یا عملیات تخمینی نشان نمی‌دهند.

## ترتیب تحویل و پذیرش

1. مالکیت API، نقش مدیر و پل امن نشست را مشخص کنید؛ تفاوت مجوز CRUD قالب‌های Cloud را حل کنید.
2. قیمت versioned، پرداخت دومرحله‌ای Zibal، فاکتور immutable و reconciliation را در محیط تست با idempotency و callback تکراری بپذیرید.
3. API تیکت و رخداد را با مالکیت کاربر، پیوست مجاز، timeline و audit بپذیرید.
4. event allowlist، privacy/retention و خروجی تجمیعی first-party را پیش از ثبت اولین رویداد تأیید کنید.
5. providerهای پیامک/ایمیل، secret store و گزارش delivery را با credential آزمایشی و بدون افشای secret بپذیرید.
6. host metrics، service runner، backup jobs و audit را از منبع زیرساخت معتبر وصل کنید؛ سپس UI هر بخش را از وضعیت unavailable به دادهٔ واقعی تغییر دهید.

تا عبور هر مرحله از آزمون permission، failure، idempotency و مرورگر، endpoint پیشنهادی همان‌طور غیرفعال می‌ماند.
