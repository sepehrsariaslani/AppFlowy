# راهنمای monorepo پروژهٔ AppFlowy

این مخزن شامل برنامهٔ اصلی شخصی در ریشه و snapshot هفده مخزن رسمی در پوشه‌های جدا است. کدها با `git subtree --squash` وارد شده‌اند؛ فایل‌ها در خود این Git هستند و برای دریافتشان نیازی به submodule نیست. شناسهٔ دقیق مبدأ و مجوز هر بخش در [فهرست مبدأها](../scripts/monorepo/upstreams.csv) ثبت شده و متن مجوز هر پروژه در پوشهٔ خودش نگه داشته شده است. در snapshot Cloud، مقدار توکن در `tests/user/sign_in.rs` با مقدار ساختگی جایگزین شد تا اطلاعات حساس در GitHub منتشر نشود؛ بقیهٔ snapshotها با درخت commit ثبت‌شده برابر بودند. این snapshotها به معنی سازگاری اجرایی تأییدشده نیستند.

| مسیر | کاربرد |
| --- | --- |
| `frontend/` | برنامهٔ شخصی Flutter و Rust برای دسکتاپ و موبایل |
| `apps/web/` | برنامهٔ وب رسمی |
| `apps/website/` | سایت معرفی و قیمت‌گذاری AppFlowy؛ نیازمند تنظیم برای محصول شخصی |
| `services/cloud-legacy/` | کد متن‌باز Cloud آرشیوشده؛ مرجع و پایهٔ توسعه، نه سرور رسمی فعلی |
| `services/collab/` | مدل داده و کتابخانهٔ همکاری |
| `packages/` | ویرایشگر Flutter، Board، افزونه‌ها و Theme |
| `apps/web-clipper/`, `apps/chat/`, `apps/lai/` | برنامه‌های جانبی رسمی |
| `integrations/`, `clients/`, `templates/` | اتصال‌ها، کتابخانهٔ صورتحساب و قالب‌های رسمی |
| `docs/upstream-appflowy/` | مستندات رسمی با مجوز مستقل CC BY-SA |

## اتصال اجزا و محدودیت نسخه‌ها

- Web از `APPFLOWY_BASE_URL`، `APPFLOWY_GOTRUE_BASE_URL` و `APPFLOWY_WS_BASE_URL` برای اتصال به سرور استفاده می‌کند؛ نمونه‌های `apps/web/dev.env` و `apps/web/deploy.env` و راهنمای `apps/web/doc/DEVELOPMENT_GUIDE.md` را ببینید. مقادیر باید برای سرور نصب‌شده و آدرس عمومی آن تنظیم شوند.
- AppFlowy دسکتاپ و موبایل نیز از تنظیمات سرور self-host خود استفاده می‌کند. یکی‌بودن URL به‌تنهایی سازگاری schema، نسخه، مجوز، امنیت یا همگام‌سازی را اثبات نمی‌کند.
- وب و سرور رسمی جدید به هم وابسته‌اند. [Cloud رسمی](https://github.com/AppFlowy-IO/AppFlowy-Cloud) اعلام کرده مخزن متن‌باز قدیمی آرشیو است و برای نسخهٔ جدید باید از [SelfHost Commercial](https://github.com/AppFlowy-IO/AppFlowy-SelfHost-Commercial) و imageهای رسمی طبق مجوز خودش استفاده شود. کد سرور تجاری در این monorepo وجود ندارد. هیچ سرویس یا image در این نوبت نصب یا اجرا نشده است.
- وابستگی‌های Flutter و Rust برنامهٔ شخصی هنوز به نسخه‌های قبلی Git اشاره دارند: Collab برابر `4dfccef` و Cloud client برابر `592f644`، در حالی که snapshotهای این monorepo جدیدترند. سرور legacy نیز Collab متفاوتی را pin کرده است. تغییر مسیر به پوشه‌های محلی بدون بررسی قرارداد داده و حل وابستگی‌ها ممکن است برنامه را بشکند. مسیرهای محلی این کتابخانه‌ها هنوز به سیستم build متصل نشده‌اند.
- AppFlowy Web از بستهٔ منتشرشدهٔ `@appflowyinc/editor` استفاده می‌کند؛ پوشهٔ `packages/editor` ویرایشگر Flutter جداگانه است. طراحی فارسی، RTL و قابلیت‌های اختصاصی نسخهٔ Flutter به‌طور خودکار به Web منتقل نشده‌اند.

## سایت معرفی و فروش

- سایت رسمی در `apps/website/` اضافه شد؛ در مخزن مبدأ فایل مجوز پیدا نشد و کاربر اعلام کرد اجازهٔ کپی و انتشار دارد. شناسهٔ snapshot در CSV ثبت شده است.
- سایت همچنان برند و لینک‌های AppFlowy را دارد و طبق `apps/website/README.md` قیمت Cloud را به‌طور پیش‌فرض از سرویس صورتحساب AppFlowy دریافت می‌کند. اتصال حساب، خرید، پرداخت، محتوا، برند و قیمت محصول شخصی هنوز تنظیم و تأیید نشده است. راهنمای ساخت و اجرای upstream در همان پوشه است.
- `external/appflowy-website/` یک checkout مستقل محلی است و بخشی از Git اصلی نیست؛ نسخهٔ داخل Git در `apps/website/` است.

## پروژه‌هایی که وارد نشدند

- `AppFlowy-Builder`، `AppFlowy-Web-Editor`، `AppFlowy-CI` و `AppFlowy-Docker-CI`: در بررسی مخزن مبدأ مجوز بازنشر روشنی یافت نشد؛ صرف عمومی بودن مخزن مجوز بازنشر نیست. این‌ها پیوند بیرونی‌اند و source آنها اینجا وجود ندارد.
- [AppFlowy-SelfHost-Commercial](https://github.com/AppFlowy-IO/AppFlowy-SelfHost-Commercial): توزیع با قرارداد تجاری خودش انجام می‌شود؛ راه‌اندازی از مخزن و imageهای رسمی طبق همان قرارداد است.
- `supabase`، `auth` و `y-crdt` fork پروژه‌های مستقل هستند؛ همچنان وابستگی بیرونی باقی می‌مانند. `AppFlowy-Gotrue` در زمان بررسی خالی بود. سایر وابستگی‌ها طبق lockfileهای خود پروژه‌ها دریافت می‌شوند.

## به‌روزرسانی یک subtree

ابتدا تغییرات محلی و وضعیت Git را بررسی کنید. نام و مسیر را از CSV بردارید؛ نمونه برای Web:

```sh
git fetch https://github.com/AppFlowy-IO/AppFlowy-Web.git main
git subtree pull --prefix=apps/web https://github.com/AppFlowy-IO/AppFlowy-Web.git main --squash -m 'chore: به‌روزرسانی برنامهٔ وب AppFlowy'
```

پیش از به‌روزرسانی Cloud، commitها و snapshot مبدأ را از نظر secret بررسی و از ورود دوبارهٔ توکن تست جلوگیری کنید؛ صرف حذف آن در commit بعدی کافی نیست. پس از بررسی تفاوت‌ها، مجوز، رفع تعارض و بررسی سازگاری، شناسهٔ جدید را در CSV ثبت کنید. دریافت upstream و ادغام آن خودکار انجام نمی‌شود. به‌روزرسانی این مخازن جدا از به‌روزرسانی upstream اصلی AppFlowy در ریشه است. هیچ‌وقت از force push استفاده نکنید.

## گام‌های باقی‌مانده

1. بررسی مسیر دسترسی و شرایط توزیع تجاری self-host.
2. ساخت مسیر توسعهٔ تکرارپذیر برای نسخه‌های سازگار سرور و Web، بدون کلید یا رمز ذخیره‌شده در Git.
3. ارزیابی migration وابستگی‌های Collab، Cloud client، editor و board به snapshot محلی با حفظ lockfile و سازگاری upstream.
4. بررسی ورود، مجوز، ساخت و ویرایش سند، sync هم‌زمان بین desktop و web، قطع ارتباط و بازیابی روی سرور واقعی؛ سپس بررسی فارسی، RTL، theme و قابلیت‌های اختصاصی هر کلاینت.

در این نوبت تست، نصب وابستگی، build، اجرای سرور و آزمایش اتصال انجام نشده است.
