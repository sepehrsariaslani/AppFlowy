# هستهٔ backend هم‌بافت

این سرویس نخستین برش مستقل هم‌بافت است. APIهای ایمیل/گذرواژه با قرارداد GoTrue سازگارند، اما هویت، گذرواژه، کد تأیید و نشست‌ها را خود سرویس در PostgreSQL نگه می‌دارد. رمزها با scrypt هش می‌شوند، refresh tokenها چرخانده می‌شوند و جدول یا تنظیم سقف تعداد حساب وجود ندارد.

این هستهٔ مستقل ثبت‌نام چندحسابی، ورود ایمیل و Google OAuth، تأیید ایمیل، بازیابی گذرواژه، عضویت workspace، دعوت و پذیرش ایمیلی، پروفایل، فضاها، صفحات و همگام‌سازی سند را پیاده‌سازی کرده است. ساخت سند پیش‌فرض تراکنشی و idempotent است. WebSocket سند نوع Document را با عضویت workspace، دسترسی صفحه و قفل کنترل می‌کند. فهرست صفحه‌بندی‌شدهٔ فرادادهٔ دیتابیس‌ها و APIهای فقط‌خواندنی فهرست شناسهٔ ردیف، جزئیات ردیف و فهرست فیلدها در دسترس‌اند. ساخت پیش‌فرض ردیف نیز سند Database و DatabaseRow را در یک تراکنش ذخیره می‌کند و رسید idempotent برمی‌گرداند. ویرایش/حذف ردیف و فیلد، جست‌وجو و صفحه‌بندی ردیف، فایل و متن سند ردیف هنوز کامل نیست. ساخت ردیف برای نسل بازگردانی غیرتهی تا پیاده‌سازی API restore رد می‌شود. Google تا تنظیم secretهای OAuth غیرفعال می‌ماند. این image هنوز برای اتصال وب یا سایت زنده آماده نیست.

## تنظیمات

نمونهٔ نام تنظیمات در [`.env.example`](.env.example) است؛ مقدارهای واقعی را فقط در secretهای استقرار نگه دارید.

- `HAF_DATABASE_URL`: اتصال PostgreSQL با دسترسی فقط به schema `hambaft_core`.
- `HAF_AUTH_JWT_SECRET`: کلید HS256 سرویس هویت هم‌بافت، حداقل ۳۲ نویسه.
- `HAF_AUTH_JWT_ISSUER` و `HAF_AUTH_JWT_AUDIENCE`: اختیاری؛ اگر تنظیم شوند، در ساخت و اعتبارسنجی توکن استفاده می‌شوند.
- `HAF_WEB_ORIGINS`: مبدأهای دقیق، جداشده با کاما؛ درخواست‌های same-origin از reverse proxy به CORS نیاز ندارند.
- `HAF_WEB_BASE_URL`: مبدأ صفحهٔ وب برای ساخت لینک دعوت؛ باید یکی از `HAF_WEB_ORIGINS` باشد.
- `HAF_DATABASE_POOL_SIZE`: سقف اتصال PostgreSQL؛ پیش‌فرض ۲۰.
- `HAF_MAILER_AUTOCONFIRM`: اگر `true` باشد، حساب تازه بدون کد ایمیل تأیید می‌شود؛ پیش‌فرض خاموش است.
- `HAF_SMTP_HOST`, `HAF_SMTP_PORT`, `HAF_SMTP_SECURE`, `HAF_SMTP_USER`, `HAF_SMTP_PASSWORD`, `HAF_SMTP_FROM`: تنظیمات SMTP برای تأیید حساب، بازیابی گذرواژه و ارسال دعوت workspace. این مقادیر را فقط در secretهای استقرار قرار دهید.
- `HAF_AUTH_GOOGLE_CLIENT_ID`, `HAF_AUTH_GOOGLE_CLIENT_SECRET`, `HAF_AUTH_GOOGLE_REDIRECT_URI`: تنظیمات ورود گوگل. callback پیش‌فرضی که باید عیناً در Google Cloud ثبت شود `https://app.hambaft.ir/gotrue/callback` است. این متغیرها فقط در secretهای استقرار قرار می‌گیرند؛ وقتی هر سه مقدار تنظیم شوند، سرویس `google` را به وب اعلام می‌کند.
- `PORT`: پیش‌فرض ۸۰۸۰.

`HAF_WEB_ORIGINS` باید origin وب مانند `https://app.hambaft.ir` را شامل شود؛ مقصد OAuth فقط به همان origin و مسیر `/auth/callback` پذیرفته می‌شود. `HAF_WEB_BASE_URL` نیز باید یکی از همین originها باشد. ثبت‌نام با ایمیل وقتی autoconfirm خاموش است و ارسال دعوت workspace به SMTP نیاز دارند؛ بدون SMTP دعوت اصلاً ثبت نمی‌شود. دعوت هفت روز اعتبار دارد و فقط حسابی با ایمیل مقصد می‌تواند آن را بپذیرد. محدودسازی درخواست‌های ورود، ثبت‌نام، OAuth و ایمیل در PostgreSQL اتمی و بین replicaها مشترک است؛ این محدودسازی سقف تعداد حساب نیست.

پیش از اجرای سرویس، `npm run migrate` را با همان تنظیمات اجرا کنید. پس از مهاجرت موفق، `/healthz` سلامت اتصال پایگاه را نشان می‌دهد.

## API موجود

- عمومی: `GET /healthz`, `GET /api/server-info`, `GET /api/server-info/auth-providers`, مسیرهای GoTrue-compatible زیر `/gotrue`.
- هویت: `POST /gotrue/signup`, `POST /gotrue/token`, `POST /gotrue/resend`, `POST /gotrue/verify`, `POST /gotrue/recover`, `GET/PUT /gotrue/user`, `GET /gotrue/user/auth-info`, و مسیر OAuth گوگل در `/gotrue/authorize` و `/gotrue/callback`.
- تأیید نشست اپ: `GET /api/user/verify/:access-token`.
- دیتابیس: `GET /api/workspace/:id/database?offset=0&limit=200` فرادادهٔ نماهای قابل‌دسترسی را صفحه‌بندی می‌کند و `{ databases, has_more }` می‌دهد؛ `limit` باید بین ۱ تا ۲۰۰ باشد. `GET .../restore-state` نسل فعلی و `collab_version` سند را برمی‌گرداند؛ چون restore واقعی هنوز پشتیبانی نمی‌شود، شناسهٔ نسل به‌درستی `null` است. سندهای Yjs نوع Database و DatabaseRow در batch sync و WebSocket ذخیره می‌شوند؛ نگاشت شناسهٔ ردیف از `views[].row_orders` استخراج می‌شود و خواندن/نوشتن هر ردیف دوباره با ACL دیتابیس سنجیده می‌شود. سند ردیف با کلید واقعی Yjs وب یعنی `data.data` اعتبارسنجی می‌شود. `GET .../row`، `GET .../row/detail?ids=...` (حداکثر ۲۰۰ شناسه)، `GET .../fields` و `POST /api/workspace/:id/v2/database/:database_id/row/default` پیاده شده‌اند. ساخت ردیف فیلدها و نمای مبدأ را اعتبارسنجی می‌کند، با ترتیب نمای مبدأ و append نماهای دیگر Yjs سازگار است، قفل و مجوز نوشتن را کنترل می‌کند و با رسید idempotent، state ردیف و تغییر دیتابیس را در یک تراکنش ذخیره می‌کند. `database_restore_id` تهی پذیرفته می‌شود؛ نسل بازگردانی غیرتهی تا پیاده‌سازی restore رد می‌شود. ویرایش/حذف ردیف و فیلد، جست‌وجو و صفحه‌بندی ردیف و متن `with_doc=true` باقی‌اند؛ درخواست متن سند فعلاً ۵۰۱ می‌گیرد.
- نیازمند JWT: `GET /api/user/profile`, `POST /api/user/update`, `GET /api/user/workspace`, `GET/POST /api/workspace`, `PATCH/DELETE /api/workspace`, `POST /api/workspace/:id/leave`, `PUT /api/workspace/:id/open`, `GET/PUT/DELETE /api/workspace/:id/member`, `POST /api/workspace/:id/invite`, `GET /api/workspace/invite/:invite_id`, `POST /api/workspace/accept-invite/:invite_id`, `GET /api/workspace/:id/mentionable-person`, `GET /api/workspace/:id/workspace-profile`, `PUT /api/workspace/:id/update-member-profile`, `GET /api/workspace/:id/favorite`, `POST /api/workspace/:id/page-view/:view_id/favorite`, `GET /api/workspace/:id/recent`, `POST /api/workspace/:id/add-recent-pages`, `GET/POST /api/workspace/:id/spaces`, `POST /api/workspace/:id/space`, `PATCH /api/workspace/:id/space/:space_id`, `POST /api/workspace/:id/v2/space` برای ساخت اتمی فضای همراه سند، `GET /api/workspace/:id/view/:id` با عمق حداکثر ۵۰، `GET/POST /api/workspace/:id/views`, `POST /api/workspace/:id/v2/page-view/document/default`, `GET/PATCH /api/workspace/:id/page-view/:view_id`, `POST /api/workspace/:id/page-view/:view_id/move`, `GET /api/workspace/:id/trash`, `POST /api/workspace/:id/page-view/:view_id/move-to-trash`, `POST /api/workspace/:id/page-view/:view_id/restore-from-trash`, `DELETE /api/workspace/:id/trash/:view_id`, `POST /api/workspace/:id/restore-all-pages-from-trash`, `POST /api/workspace/:id/delete-all-pages-from-trash`, و GET/POST سندهای Document در `/api/workspace/v1/:id/collab/...`.
- همهٔ queryها پارامتری‌اند؛ مسیرهای workspace عضویت کاربر را در backend بررسی می‌کنند.

## پذیرش و انتشار

آزمون PostgreSQL واقعی دو حساب، workspace جدا، افزودن و حذف عضو، دعوت و SMTP محلی، پذیرش دعوت، عمق درخت، فهرست دیتابیس، کنترل دسترسی، restore-state و نسخهٔ collab، Yjs دیتابیس و ردیف، read API ردیف و فیلد، ساخت اتمی ردیف، retry هم‌زمان، replay رسید، اعمال delta، رد عضو از دیتابیس خصوصی و نمای قفل‌شده، realtime دو نشست، favorite، move، trash، ساخت و sync سند را پوشش می‌دهد. migration روی PostgreSQL موقت دوبار اجرا شد و `npm test` با PostgreSQL جداگانه ۱۸/۱۸ گذشت؛ کانتینر آزمون حذف شد. Docker build سرویس با مسیر restore-state موفق است. type-check وب در این برش اجرا نشده است. تست OAuth PKCE، state یک‌بارمصرف، redirect مجاز/غیرمجاز و callback کامل با Google mock را می‌سنجد؛ تبادل واقعی با Google هنوز انجام نشده است. اتصال production به این هسته، CRUD کامل دیتابیس/ردیف، فایل و مهاجرت داده هنوز انجام نشده‌اند؛ سایت زنده همچنان AppFlowy Cloud خودمیزبان است. Google واقعی به Client ID/Secret و callback نیاز دارد. تا تکمیل پوشش API و پذیرش staging، سرویس از production جدا می‌ماند.
