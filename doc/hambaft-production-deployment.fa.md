# انتشار وب هم‌بافت

مقصد انتشار اپ وب `https://app.hambaft.ir` است. پروژهٔ Compose با نام `hambaftstage` در `/root/hambaft-deployment/cloud` همین سایت زنده را اجرا می‌کند. تغییر در GitHub و پیش‌نمایش محلی، انتشار سایت محسوب نمی‌شوند.

## آماده‌سازی

1. `origin` را دریافت و SHA شاخهٔ `main` را ثبت کنید. از همان SHA در پوشهٔ جدا با `git archive` خروجی بگیرید. زیرماژول `apps/web/vendor/astryx` را با SHA ثبت‌شده در همان کامیت استخراج کنید. تغییرات ثبت‌نشدهٔ نشست‌های دیگر را وارد انتشار نکنید.
2. در `apps/web` فرمان `pnpm run build` را اجرا کنید. وجود `dist/index.html` و خروجی‌های `worker-studio`، `astryx-file-explorer` و `astryx-print-editor` را بررسی کنید.
3. تصویر `services/agents/Dockerfile` را از همان خروجی بسازید. روی این میزبان تصویر پایهٔ موجود `mirror2.chabokan.net/library/node:24-alpine` است. ورود ماژول `server.js` را در تصویر بررسی کنید.
4. از `hambaft.stage.yml`، فایل خصوصی `hambaft.agents.env` و schemaهای `hambaft_agents` و `hambaft_workers` در Postgreستان پشتیبان بگیرید. فایل‌های دارای اطلاعات اتصال را با دسترسی محدود نگه دارید.

## سرویس و پایگاه

مهاجرت‌های افزایشی `services/agents/schema.sql` و `services/agents/workers-schema.sql` را با نقش مالک schema اجرا کنید. نقش `hambaft_agents` به `USAGE` روی schemaها، دسترسی خواندن و نوشتن جدول‌ها، استفاده از sequenceها و اجرای `hambaft_agents.valid_session(uuid,uuid)` نیاز دارد. برای قفل‌ها مهلت کوتاه بگذارید. اعتبار index هم‌زمان `message_sender_latest` را طبق `services/agents/migrate.js` بررسی کنید.

قبل از بازسازی Agent، تعداد اجراهای در صف یا در حال اجرا را بررسی کنید. پس از تغییر تصویر در `hambaft.stage.yml`، با فرمان Compose زیر پیکربندی را اعتبارسنجی و فقط سرویس موردنظر را بازسازی کنید.

```sh
cd /root/hambaft-deployment/cloud
docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet
docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml up -d --no-deps --force-recreate --pull never hambaft_agents
```

سلامت داخلی `/health` و رد درخواست بدون نشست را بررسی کنید. تغییرات Cloud و کنسول برای انتشار وب لازم نیستند.

## اجرای مؤلفه‌های سفارشی

روی این میزبان، `hambaft-worker-containerd` و `hambaft-worker-docker` موتور جداگانهٔ محیط ایزوله را اجرا می‌کنند. سرویس `hambaft-worker-runner` با کاربر محدود به socket همان موتور وصل می‌شود. اجرای کد فقط با `runsc`، بدون شبکه و با محدودیت منابع انجام می‌شود. تنظیمات در `/etc/hambaft-worker` و واحدهای systemd نگهداری می‌شوند.

تصویر محیط ایزوله باید با digest ثابت در موتور خصوصی موجود باشد. نشانی TLS داخلی روی درگاه ۸۰۴۱ گوش می‌دهد تا راه‌اندازی Nginx به شبکهٔ Docker وابسته نباشد. فایروال و Nginx دسترسی را به شبکهٔ Compose محدود می‌کنند. راز مشترک در فایل‌های خصوصی تنظیمات Agent و runner قرار دارد. الگوهای واحدها، Nginx و تنظیمات موتور در [پوشهٔ استقرار](../services/workers/deploy/hambaft/README.fa.md) هستند. پس از تغییر runner، ساخت آزمایشی مجاز و رد درخواست بدون مجوز را از شبکهٔ Agent بررسی کنید.

## وب و بازگشت

خروجی `dist` را در پوشهٔ تازه‌ای زیر `/srv/hambaft` کپی کنید. index را از نسخهٔ جدید نگه دارید و فایل‌های asset نسخهٔ قبل را برای برگه‌های باز حفظ کنید. مسیر volume وب در `hambaft.stage.yml` را به پوشهٔ تازه تغییر دهید و فقط `appflowy_web` را با همان فرمان Compose بازسازی کنید.

صفحهٔ ورود، فایل ورودی جاوااسکریپت، `worker-studio/index.html` و فایل ورودی استودیو را روی دامنه بررسی کنید. با نشست مجاز، ساخت صفحه، انتخاب مدل، پیش‌نمایش و انتشار را بررسی کنید. برای بازگشت، تنظیمات قبلی Compose و مسیر وب و تصویر قبلی Agent را برگردانید و فقط سرویس‌های تغییرکرده را بازسازی کنید. پوشهٔ قبلی و پشتیبان پایگاه را تا پایان بررسی نگه دارید.

## انتشار ثبت‌شده در ۲۰۲۶-۱۲-۲۲

- نسخهٔ `959d21be860bd47786de5ec553a81facf029e466` از `main` روی `https://app.hambaft.ir` منتشر شد. خروجی وب در `/srv/hambaft/web-main-959d21be860b` و تصویر سرویس `hambaft/agents:main-959d21be860b` قرار دارند.
- ساخت کامل وب و تصویر Agent موفق بود. ورودی‌ها و فایل‌های جاوااسکریپت ورود، استودیو، مرورگر فایل و ویرایشگر چاپ از HTTPS عمومی دریافت و با خروجی ساخت مقایسه شدند. تنظیم Nginx معتبر بود و Agent سالم گزارش شد.
- مهاجرت‌های افزایشی و دسترسی نقش سرویس در پایگاه بررسی شدند. پیش از بازسازی Agent اجرای فعالی وجود نداشت. پشتیبان خصوصی تنظیمات و schemaها در `/root/.local/state/hambaft/custom-pages-deploy-20261222-4fNqoZ` نگهداری می‌شود.
- ساخت و اجرای آزمایشی در محیط gVisor از داخل Agent موفق بود. کارگزار اعتبارنامهٔ نامعتبر و درخواست عمومی بدون مجوز را رد کرد. تغییر در Cloud و کنسول انجام نشد.
- آزمون ساخت صفحه، انتخاب مدل و انتشار با حساب واقعی کاربر همچنان به نشست مجاز و مدل متصل نیاز دارد. این مسیر با حساب واقعی در این انتشار آزمایش نشد.

## انتشار تکمیلی تنظیمات ورکرها

- نسخهٔ وب `5f0ca4e17116f18c36afc8139f020109d19d45de` روی دامنه منتشر شد. فایل‌های ثبت‌شدهٔ وب با محتوای همین کامیت تطبیق داده شدند. کد سرویس Agent نسبت به نسخهٔ قبل تغییری نداشت و تصویر قبلی حفظ شد.
- ورودی‌ها و فایل‌های جاوااسکریپت هر چهار بخش از HTTPS عمومی با خروجی ساخت تطبیق داشتند. صفحهٔ ورود در Chromium با سه دکمه و بدون خطای صفحه نمایش داده شد.
- پشتیبان تنظیمات این انتشار در `/root/.local/state/hambaft/web-refresh-c6t97y` است. پذیرش ساخت صفحه با حساب واقعی همچنان انجام نشده است.
