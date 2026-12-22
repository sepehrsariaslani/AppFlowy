# تنظیم محیط ایزوله در سرور هم‌بافت

این الگوها برای سرور `app.hambaft.ir` هستند. فایل‌های خصوصی و گواهی TLS در مخزن قرار نمی‌گیرند.

## مسیرها

- `hambaft-worker-containerd.service` و `hambaft-worker-docker.service` موتور جداگانه را با تنظیمات `/etc/hambaft-worker/containerd.toml` و `docker.json` اجرا می‌کنند.
- در `docker.json` مقدار `@RUNSC_ROOT@` را با مسیر نسخهٔ تأییدشدهٔ gVisor جایگزین کنید. فایل‌های `runsc` و `containerd-shim-runsc-v1` باید از انتشار یکسان باشند. shim باید در مسیر اجرایی Docker قرار گیرد.
- کاربر و گروه سیستمی `hambaft-worker` را بسازید. `docker-wrapper` را با نام `docker` و دسترسی اجرایی در `/opt/hambaft-worker-runner/bin` نصب کنید. این فایل فقط به socket موتور خصوصی وصل می‌شود.
- از همان کامیت انتشار، `services/workers/runner/server.js` را در پوشهٔ `runner` و فایل‌های `services/workers/sdk` را در پوشهٔ هم‌سطح `sdk` کپی کنید. مقدار `@RUNNER_ROOT@` در واحد runner باید مسیر والد این دو پوشه باشد.
- تصویر محیط اجرا را با `services/workers/runner/Dockerfile` و ریشهٔ مخزن بسازید. آن را در موتور خصوصی با digest ثابت وارد کنید. پیش از راه‌اندازی، دسترسی تصویر با `--pull=never` را بررسی کنید.

## تنظیم خصوصی

در `/etc/hambaft-worker/runner.env` متغیرهای `WORKER_SANDBOX_IMAGE`، `WORKER_RUNNER_SECRET`، `WORKER_BROKER_URL`، `WORKER_RUNNER_HOST` و `WORKER_RUNNER_PORT` را تنظیم کنید. فایل باید فقط برای root خواندنی باشد. راز تصادفی مشترک باید در فایل خصوصی Agent نیز با نام `WORKER_RUNNER_SECRET` قرار گیرد. `WORKER_RUNNER_URL` در Agent به نشانی HTTPS داخلی و `WORKER_BROKER_URL` در runner به مسیر داخلی کارگزار اشاره می‌کنند.

الگوی Nginx روی درگاه ۸۰۴۱ گوش می‌دهد تا راه‌اندازی Nginx به وجود شبکهٔ Docker وابسته نباشد. دسترسی فقط از شبکهٔ Compose مجاز است. گواهی و محدودهٔ شبکه را با میزبان تطبیق دهید و در فایروال نیز ورودی این درگاه را فقط از رابط و محدودهٔ همان شبکه مجاز کنید. پس از بازسازی شبکه، نام رابط را دوباره بررسی کنید. هیچ دسترسی عمومی به socket یا درگاه ۸۰۴۰ باز نکنید.

پس از نصب واحدها، `systemctl daemon-reload`، اعتبارسنجی Nginx و راه‌اندازی سرویس‌ها را انجام دهید. ساخت مجاز، اجرای بدون ابزار و رد اعتبارنامهٔ نامعتبر را از داخل Agent بررسی کنید. برای تغییر موتور، واحدهای Docker و runner را پیش از توقف از نظر اجرای فعال بررسی کنید.
