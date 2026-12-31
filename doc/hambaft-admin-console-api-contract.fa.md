# قرارداد API کنسول مدیریت هم‌بافت

**وضعیت: تیکت‌های کاربر، آمار تجمیعی first-party و ارسال آزمایشی SMTP برای مدیر واردشده در Hambaft Core پیاده‌سازی شده‌اند؛ بیشتر قراردادهای دیگر پیشنهادی‌اند.** قابلیت‌های باقی‌مانده به API و مجوز واقعی نیاز دارند و تا آن زمان در کنسول غیرفعال می‌مانند.

## مرزهای موجود

- نشست مدیر در `admin_frontend` سمت سرور نگه‌داری می‌شود. مرورگر نباید access token سرویس یا credential درگاه، پیامک و ایمیل را دریافت کند.
- Commerce فعلی در Cloud endpointهای `/api/admin/hambaft-commerce/overview`, `/orders` و `/expenses` دارد. checkout و callback زرین‌پال موجودند و تعرفه‌های Plus/Business در `plan_price_rial` ثابت هستند.
- ممیزی سورس `services/cloud-legacy/src/api/hambaft_commerce.rs` در ۲۰۲۶-۱۲-۳۱ تأیید کرد پنل مدیریتی فعلی فقط overview، فهرست/ساخت سفارش، فهرست/ساخت هزینه و ابطال هزینه دارد. در همین scope مسیر فقط callback زرین‌پال است؛ adapter یا callback زیبال، API مدیریت قیمت، endpoint فاکتور و دفترکل/reconciliation وجود ندارد. تابع قیمت‌گذاری در همان ماژول ثابت است و API ویرایش قیمت ندارد.
- API موجودی/اعتبار یا ledger برای حساب‌های کاربر نیز در مسیرهای مدیریتی Cloud و HAF Core پیدا نشد؛ endpoint فعلی order/subscription را به‌عنوان موجودی کیف پول فردی تفسیر نمی‌کند. مدیریت موجودی کاربر نیازمند قرارداد مستقل با ثبت تراکنش و audit است.
- داشبورد فعلی فقط شمار واقعی کاربران، فضاها، دعوت‌ها و مهمان‌ها را از `admin_home` می‌گیرد؛ نمودار رشد/فعال‌بودن زمانی یا مسیر تعامل هنوز منبع داده ندارد.
- خواندن فهرست قالب، دسته و سازنده در Cloud موجود است. نوشتن آن‌ها علاوه بر JWT، نقش `supabase_admin` و محدودیت ایمیل مشخص دارد؛ این مجوز با نقش عمومی مدیر کنسول یکسان نیست و نباید در proxy دور زده شود.
- endpointهای workspace با نام `page-view` برای سند و viewهای workspace هستند؛ این نام یا داده‌ها منبع تحلیل بازدید محصول نیستند.
- Cloud اعلان ایمیلی می‌فرستد، ولی در کد فعلی API مدیریت provider، قالب و گزارش تحویل کنسول پیدا نشد.
- Hambaft Core فقط `GET /api/admin/integrations` برای وضعیت boolean تنظیم SMTP و `POST /api/admin/integrations/email-test` برای پیام آزمایشی به ایمیل مدیر احراز‌شده دارد. endpoint مشاهده/ویرایش secret، template یا outbox/delivery ارائه نشده است. صفحهٔ «ارتباطات» از دکمهٔ «وضعیت SMTP و ارسال آزمایشی» به همان کارت مجاز صفحهٔ سلامت می‌رود؛ مدیریت پیامک و provider همچنان غیرفعال است.

## مدیریت قالب‌های محصول

- فهرست عمومی و SSR صفحه از `GET /api/template-center/template` می‌آید. BFF کنسول برای مدیر مجاز `GET /web-api/admin/templates/{view_id}`، `PUT /web-api/admin/templates/{view_id}` و `DELETE /web-api/admin/templates/{view_id}` را به GET/PUT/DELETE واقعی Cloud وصل می‌کند. مسیر ساخت اصلی همان جریان اشتراک‌گذاری اپ است؛ کنسول شناسهٔ view را جعل نمی‌کند.
- دسته‌ها از BFFهای `GET/POST /web-api/admin/template-categories` و `PUT/DELETE /web-api/admin/template-categories/{category_id}` مدیریت می‌شوند. سازنده‌ها از `GET/POST /web-api/admin/template-creators` و `PUT /web-api/admin/template-creators/{creator_id}` خوانده و ویرایش می‌شوند.
- هر mutation نشست GoTrue را سمت سرور بررسی می‌کند، درخواست نوشتن را به same-origin محدود می‌کند و نقش `supabase_admin` را همراه با ایمیل `admin@hambaft.ir` یا دامنهٔ `@appflowy.io` می‌سنجد؛ Cloud همین allowlist را مستقل هم اعمال می‌کند. توکن به مرورگر برنمی‌گردد.
- API Cloud برای حذف سازنده `ON DELETE CASCADE` دارد؛ کنسول حذف سازنده را ارائه نمی‌کند تا قالب‌های وابسته ناخواسته پاک نشوند. حذف قالب فقط رکورد کاتالوگ را حذف می‌کند و صفحهٔ منتشرشده را پاک نمی‌کند.
- API فعلی version/revision، idempotency key، draft/publish/archive جدا، فیلتر و صفحه‌بندی مدیریتی ندارد. تغییر قیمت/تخفیف قالب نیز جزو مدل فعلی نیست؛ این‌ها برای پیاده‌سازی کامل کاتالوگ به API و مجوز بازنگری‌شده نیاز دارند و در UI عملیاتی وانمود نمی‌شوند.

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

- **پیاده‌سازی جاری:** کاربر با `POST /api/user/support/tickets` تیکت می‌سازد و با `GET /api/user/support/tickets`, `GET /api/user/support/tickets/{ticket_id}` و `POST /api/user/support/tickets/{ticket_id}/messages` فقط تیکت‌های خودش را می‌خواند یا پاسخ می‌دهد. Core شناسه و ایمیل را از token تأییدشده می‌گیرد؛ شناسهٔ ارسالی مرورگر برای مالکیت پذیرفته نمی‌شود.
- مدیر با `GET /api/admin/support/tickets?status=all|open|in_progress|resolved|closed`, `GET /api/admin/support/tickets/{ticket_id}`, `PATCH /api/admin/support/tickets/{ticket_id}/status` و `POST /api/admin/support/tickets/{ticket_id}/messages` صف، گفتگو، وضعیت و پاسخ را می‌بیند. BFF نشست مدیر `/web/admin/support/tickets...` را تأیید می‌کند و Core دوباره نقش `supabase_admin` را از GoTrue می‌سنجد.
- دسته‌ها `bug`, `question`, `billing`, `other` و وضعیت‌ها `open`, `in_progress`, `resolved`, `closed` هستند. برای ساخت تیکت subject بین ۳ تا ۱۶۰ نویسه و پیام بین ۱۰ تا ۸۰۰۰ نویسه لازم است؛ ساخت تیکت به ۵ درخواست در ۱۵ دقیقه و پاسخ کاربر به ۳۰ درخواست در ۱۵ دقیقه محدود شده است. صف مدیر حداکثر ۲۰۰ و فهرست شخصی حداکثر ۱۰۰ تیکت برمی‌گرداند؛ گفتگو آخرین ۳۰۰ پیام را دارد.
- جدول‌های `hambaft_core.support_tickets` و `support_ticket_messages` در schema افزایشی ساخته می‌شوند. پاسخ مدیر تیکت باز را به `in_progress` می‌برد؛ پاسخ کاربر به تیکت حل‌شده/بسته آن را `open` می‌کند. حذف تیکت یا پیام از API ارائه نشده است.
- **هنوز پیاده‌سازی نشده:** اولویت، مسئول، پیوست، رخداد سرویس، audit تغییرات و نقش مستقل `support_agent`. دسترسی مدیریتی این برش همان نقش مدیر `supabase_admin` است؛ جدول RBAC پیشنهادی بالا به مجوز واقعی نگاشت نشده است. پیوست آینده باید از storage مجاز، نوع/حجم محدود، scan و URL کوتاه‌عمر استفاده کند؛ مسیر فایل یا URL عمومی دلخواه از کاربر پذیرفته نشود.

### رخداد

- `GET /api/admin/incidents`, `GET /api/admin/incidents/{incident_id}`, `POST /api/admin/incidents` و `PATCH /api/admin/incidents/{incident_id}`؛ timeline با `POST /api/admin/incidents/{incident_id}/events` افزوده می‌شود.
- رکورد شامل عنوان، سرویس، severity، status، شروع/پایان، مسئول، اثر کاربر و eventهای زمان‌دار است. منبع alert خودکار باید پیش از نمایش رخدادهای خودکار مشخص شود؛ تا آن زمان فقط رخداد ثبت‌شدهٔ واقعی نشان داده شود.
- تغییر severity/status و بستن رخداد audit می‌شود. حذف فیزیکی timeline مجاز نیست.

## آمار first-party محصول

- وب‌اپ هر رویداد را به `POST /api/analytics/events` در Hambaft Core می‌فرستد. کنسول از `GET /web/admin/analytics?days=7|30|90&group=route|placement|control|event` می‌خواند؛ Rust فقط نشست مدیر را می‌پذیرد و Core توکن را با GoTrue بررسی می‌کند.
- allowlist ثبت‌شده شامل `page_view`, `impression`, `click` و دسته‌های ثابت مسیر، جایگاه و نوع کنترل است. مسیر واقعی، query، نام workspace، عنوان سند، متن دکمه، selector آزاد، ایمیل، شناسهٔ کاربر یا cookie وارد جدول نمی‌شود.
- جدول روزانه فقط شمارنده‌ها را نگه می‌دارد. پنجرهٔ گزارش ۷/۳۰/۹۰ روز است و شمارنده‌ها بعد از ۱۸۰ روز پاک می‌شوند. کلید rate limit از IP پشت reverse proxy هش می‌شود و حداکثر یک روز باقی می‌ماند.
- آمار مستقل از Google Search Console است. صفحهٔ ورود یا مسیرهای عمومی، workspace و view را فقط به دسته‌های ثابت تبدیل می‌کند؛ بنابراین گزارش روی دستهٔ مسیر و ناحیهٔ رابط است، نه نام یا متن واقعی صفحه.
- پیکربندی production: `HAF_CONSOLE_GOTRUE_URL=http://gotrue:9999` در Core و `ADMIN_FRONTEND_HAF_CORE_URL=http://hambaft_core:8080` در console. endpoint مدیریت بدون نشست مدیر یا در نبود GoTrue fail-closed است.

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
