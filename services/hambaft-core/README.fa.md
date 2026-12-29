# هستهٔ backend هم‌بافت

این سرویس نخستین برش مستقل هم‌بافت است. APIهای ایمیل/گذرواژه با قرارداد GoTrue سازگارند، اما هویت، گذرواژه، کد تأیید و نشست‌ها را خود سرویس در PostgreSQL نگه می‌دارد. رمزها با scrypt هش می‌شوند، refresh tokenها چرخانده می‌شوند و جدول یا تنظیم سقف تعداد حساب وجود ندارد.

در این مرحله ورود، ثبت‌نام، تأیید ایمیل، بازیابی گذرواژه، اطلاعات حساب، ساخت/فهرست فضای کاری، خواندن اعضا و افراد قابل‌منشن، پروفایل عضو، علاقه‌مندی‌ها، صفحات اخیر، درخت صفحه، ساخت/خواندن/همگام‌سازی HTTP و WebSocket یک سند Yjs پیاده‌سازی شده‌اند. ساخت سند پیش‌فرض تراکنشی و idempotent است. WebSocket سند نوع Document را با عضویت workspace، دسترسی صفحه و قفل کنترل می‌کند. دیتابیس، فایل، مجوزهای کامل اشتراک و همهٔ APIهای مصرفی وب هنوز آماده نیستند؛ این image را به وب یا سایت زنده وصل نکنید.

## تنظیمات

نمونهٔ نام تنظیمات در [`.env.example`](.env.example) است؛ مقدارهای واقعی را فقط در secretهای استقرار نگه دارید.

- `HAF_DATABASE_URL`: اتصال PostgreSQL با دسترسی فقط به schema `hambaft_core`.
- `HAF_AUTH_JWT_SECRET`: کلید HS256 سرویس هویت هم‌بافت، حداقل ۳۲ نویسه.
- `HAF_AUTH_JWT_ISSUER` و `HAF_AUTH_JWT_AUDIENCE`: اختیاری؛ اگر تنظیم شوند، در ساخت و اعتبارسنجی توکن استفاده می‌شوند.
- `HAF_WEB_ORIGINS`: مبدأهای دقیق، جداشده با کاما؛ درخواست‌های same-origin از reverse proxy به CORS نیاز ندارند.
- `HAF_DATABASE_POOL_SIZE`: سقف اتصال PostgreSQL؛ پیش‌فرض ۲۰.
- `HAF_MAILER_AUTOCONFIRM`: اگر `true` باشد، حساب تازه بدون کد ایمیل تأیید می‌شود؛ پیش‌فرض خاموش است.
- `HAF_SMTP_HOST`, `HAF_SMTP_PORT`, `HAF_SMTP_SECURE`, `HAF_SMTP_USER`, `HAF_SMTP_PASSWORD`, `HAF_SMTP_FROM`: تنظیمات SMTP برای تأیید حساب و بازیابی گذرواژه. این مقادیر را فقط در secretهای استقرار قرار دهید.
- `HAF_AUTH_GOOGLE_CLIENT_ID`, `HAF_AUTH_GOOGLE_CLIENT_SECRET`, `HAF_AUTH_GOOGLE_REDIRECT_URI`: تنظیمات ورود گوگل. callback پیش‌فرضی که باید عیناً در Google Cloud ثبت شود `https://app.hambaft.ir/gotrue/callback` است. این متغیرها فقط در secretهای استقرار قرار می‌گیرند؛ وقتی هر سه مقدار تنظیم شوند، سرویس `google` را به وب اعلام می‌کند.
- `PORT`: پیش‌فرض ۸۰۸۰.

`HAF_WEB_ORIGINS` باید origin وب مانند `https://app.hambaft.ir` را شامل شود؛ مقصد OAuth فقط به همان origin و مسیر `/auth/callback` پذیرفته می‌شود. ثبت‌نام با ایمیل وقتی autoconfirm خاموش است به SMTP نیاز دارد. محدودسازی درخواست‌های ورود، ثبت‌نام، OAuth و کدهای ایمیل در جدول PostgreSQL به‌صورت اتمی انجام می‌شود و بین replicaها مشترک است؛ کلید درخواست در پایگاه به‌صورت SHA-256 ذخیره می‌شود. این محدودسازی فقط جلوی درخواست‌های پرتکرار را می‌گیرد و سقف تعداد حساب نیست.

پیش از اجرای سرویس، `npm run migrate` را با همان تنظیمات اجرا کنید. پس از مهاجرت موفق، `/healthz` سلامت اتصال پایگاه را نشان می‌دهد.

## API موجود

- عمومی: `GET /healthz`, `GET /api/server-info`, `GET /api/server-info/auth-providers`, مسیرهای GoTrue-compatible زیر `/gotrue`.
- هویت: `POST /gotrue/signup`, `POST /gotrue/token`, `POST /gotrue/resend`, `POST /gotrue/verify`, `POST /gotrue/recover`, `GET/PUT /gotrue/user`, `GET /gotrue/user/auth-info`, و مسیر OAuth گوگل در `/gotrue/authorize` و `/gotrue/callback`.
- تأیید نشست اپ: `GET /api/user/verify/:access-token`.
- نیازمند JWT: `GET /api/user/profile`, `POST /api/user/update`, `GET /api/user/workspace`, `GET/POST /api/workspace`, `PATCH/DELETE /api/workspace`, `POST /api/workspace/:id/leave`, `PUT /api/workspace/:id/open`, `GET/PUT /api/workspace/:id/member` برای عضویت حسابی که قبلاً ثبت‌نام کرده، `GET /api/workspace/:id/mentionable-person`, `GET /api/workspace/:id/workspace-profile`, `PUT /api/workspace/:id/update-member-profile`, `GET /api/workspace/:id/favorite`, `POST /api/workspace/:id/page-view/:view_id/favorite`, `GET /api/workspace/:id/recent`, `POST /api/workspace/:id/add-recent-pages`, `GET/POST /api/workspace/:id/spaces`, `POST /api/workspace/:id/space`, `PATCH /api/workspace/:id/space/:space_id`, `POST /api/workspace/:id/v2/space` برای ساخت اتمی فضای همراه سند، `GET /api/workspace/:id/view/:id` با عمق حداکثر ۵۰، `GET/POST /api/workspace/:id/views`, `POST /api/workspace/:id/v2/page-view/document/default`, `GET/PATCH /api/workspace/:id/page-view/:view_id`, `POST /api/workspace/:id/page-view/:view_id/move`, `GET /api/workspace/:id/trash`, `POST /api/workspace/:id/page-view/:view_id/move-to-trash`, `POST /api/workspace/:id/page-view/:view_id/restore-from-trash`, `DELETE /api/workspace/:id/trash/:view_id`, `POST /api/workspace/:id/restore-all-pages-from-trash`, `POST /api/workspace/:id/delete-all-pages-from-trash`, و GET/POST سندهای Document در `/api/workspace/v1/:id/collab/...`.
- همهٔ queryها پارامتری‌اند؛ مسیرهای workspace عضویت کاربر را در backend بررسی می‌کنند.

## پذیرش و انتشار

آزمون PostgreSQL واقعی دو حساب و workspace جدا، افزودن حساب ثبت‌شده به workspace، کنترل Owner، خروج عضو، حذف workspace، مسیر پروفایل، عمق درخت ۵۰، favorite/pinned، move، trash/restore/purge، صفحات اخیر، ساخت و replay سند، sync HTTP، تبادل تغییر میان دو نشست WebSocket و منع دسترسی متقاطع را تأیید می‌کند. تست‌های هسته با DB نه از نه موفق‌اند. تست OAuth خاموش‌بودن بدون secret، PKCE، state یک‌بارمصرف، redirect مجاز/غیرمجاز و callback کامل با Google mock را می‌سنجد؛ تبادل واقعی با Google هنوز انجام نشده است. تست قرارداد احراز هویت وب ۱۵/۱۵، workspace ۱۱/۱۱، پروفایل ۶/۶، page ۹/۹، view ۳/۳ و trash ۳/۳ موفق‌اند؛ workspace با API واقعی create/list/update فضا را هم می‌سنجد. Fixtureهای page/view ایجاد صفحه را از مسیر HTTP انجام می‌دهند؛ تست duplicate-page هنوز موفقیت تکرار را کامل assert نمی‌کند. فضای اصلی هر workspace عمومی است تا عضوهای مجاز بتوانند آن را ببینند؛ فضاهای public/private قابل ذخیره‌اند. ACL سفارشی و دعوت ایمیلی یا پذیرش لینک هنوز پشتیبانی نمی‌شوند و درخواست ACL سفارشی صریحاً ۵۰۱ می‌گیرد. بررسی `node --check`، `git diff --check` و build Docker موفق‌اند؛ `npm audit --omit=dev` صفر آسیب‌پذیری گزارش کرد. type-check وب با کد ۱۳۷ متوقف شد. lint مستقیم آزمون workspace با کد ۱ تمام شد و خطاهای قبلی همان فایل را گزارش کرد؛ مواردی که در آزمون تازه اضافه شده بود اصلاح شد. اتصال production به این هسته، مسیرهای دیتابیس/فایل و مهاجرت داده هنوز انجام نشده‌اند؛ سایت زنده همچنان از AppFlowy Cloud خودمیزبان استفاده می‌کند. فعال‌سازی Google به Client ID/Secret و ثبت callback نیاز دارد. تا تکمیل APIهای لازم و پذیرش staging، سرویس از production و پایگاه فعلی جدا بماند.
