# هستهٔ backend هم‌بافت

این سرویس نخستین برش مستقل هم‌بافت است. APIهای ایمیل/گذرواژه با قرارداد GoTrue سازگارند، اما هویت، گذرواژه، کد تأیید و نشست‌ها را خود سرویس در PostgreSQL نگه می‌دارد. رمزها با scrypt هش می‌شوند، refresh tokenها چرخانده می‌شوند و جدول یا تنظیم سقف تعداد حساب وجود ندارد.

در این مرحله ورود، ثبت‌نام، تأیید ایمیل، بازیابی گذرواژه، اطلاعات حساب، ساخت/فهرست فضای کاری، بازکردن فضای کاری و نمای درختی فضای اصلی پیاده‌سازی شده‌اند. صفحه، دیتابیس، فایل، مجوزهای اشتراک و همگام‌سازی realtime هنوز در این سرویس نیستند؛ بنابراین این image را به وب یا سایت زنده وصل نکنید.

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
- نیازمند JWT: `GET /api/user/profile`, `POST /api/user/update`, `GET /api/user/workspace`, `GET/POST /api/workspace`, `PATCH /api/workspace`, `PUT /api/workspace/:id/open`, `GET /api/workspace/:id/spaces`, `GET /api/workspace/:id/view/:id`.
- همهٔ queryها پارامتری‌اند؛ مسیرهای workspace عضویت کاربر را در backend بررسی می‌کنند.

## پذیرش و انتشار

پذیرش چندحسابی با PostgreSQL واقعی، اتصال به رابط وب، مسیرهای سند/دیتابیس/فایل و realtime و مهاجرت داده هنوز انجام نشده‌اند. دو آزمون واحد محدودکنندهٔ نرخ با pool شبیه‌سازی‌شده موفق‌اند؛ این‌ها جای آزمون PostgreSQL را نمی‌گیرند. کد ورود Google آماده است، اما فعال‌سازی واقعی به Client ID/Secret و ثبت callback نیاز دارد. تا تکمیل این موارد، سرویس از production و پایگاه فعلی جدا بماند.
