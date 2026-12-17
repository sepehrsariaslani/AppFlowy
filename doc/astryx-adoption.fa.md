# آماده‌سازی Astryx برای سیستم طراحی وب AppFlowy

## نسخهٔ دریافت‌شده

- مخزن کامل Astryx از Meta در `apps/web/vendor/astryx` به‌صورت Git submodule قرار دارد.
- commit دقیق: `445c3d8351580c72e106ee52d18b75f4cd286421`؛ نسخهٔ Core و CLI برابر `0.7.27` و مجوز مخزن MIT است.
- کاتالوگ Core، سورس کامپوننت‌ها، themeها، مستندات و CLI در همین checkout هستند. نقطهٔ شروع کاتالوگ `apps/web/vendor/astryx/packages/core/README.md` و سورس هر کامپوننت در `apps/web/vendor/astryx/packages/core/src/` است.
- برای گرفتن submodule در cloneهای دیگر: `git submodule update --init --recursive apps/web/vendor/astryx`.

## جایگاه در AppFlowy

Astryx از این پس مرجع اصلی طراحی و انتخاب کامپوننت برای رابط React وب است. ابتدا کاتالوگ Astryx بررسی می‌شود؛ اگر کامپوننت یا الگوی لازم موجود است، همان مبنا قرار می‌گیرد و رفتار محصول در اجزای AppFlowy می‌ماند. کامپوننت‌های بومی صفحه، ادیتور، دیتابیس، sync و مجوزها یک‌باره با نمونه‌های نمایشی جایگزین نمی‌شوند.

فعلاً فقط منبع کامل کنار کد وب قرار گرفته است؛ وابستگی runtime اضافه نشده و رابط موجود تغییر نکرده است. دلیلش ناسازگاری نسخه است: AppFlowy Web به React/ReactDOM `18.2` وابسته است، اما `@astryxdesign/core@0.7.27` به React و ReactDOM نسخهٔ `19+` نیاز دارد. ادغام مستقیم پیش از ارتقای سازگار می‌تواند برنامه را در bundle/runtime دچار خطا کند.

## گام‌های ادغام runtime

1. مسیر ارتقای سازگار از React 18 به React 19 را بررسی و وابستگی‌های وب را ارتقا دهید؛ build و مسیرهای اصلی را بپذیرید.
2. `@astryxdesign/core@0.7.27`، `@astryxdesign/theme-neutral@0.7.27`، `@stylexjs/stylex` و `@astryxdesign/cli@0.7.27` را طبق راهنمای رسمی نصب و تنظیم کنید.
3. یک theme اختصاصی بسازید که tokenهای semantic موجود AppFlowy در حالت روشن/تاریک، قلم Peyda و مقیاس تایپوگرافی را نگاشت کند؛ رنگ‌ها یا tokenهای موازی و hardcode نسازید.
4. از کنترل‌ها و layoutهای عمومی شروع کنید و سپس صفحه‌ها را تدریجی مهاجرت دهید. در هر گام متن فارسی/انگلیسی، RTL، جلالی، تم‌های سفارشی، دسترس‌پذیری، موبایل و رفتار واقعی AppFlowy را حفظ و بررسی کنید.
5. امکانات اختصاصی AppFlowy را در لایهٔ محصول نگه دارید؛ Astryx فقط لایهٔ طراحی و اجزای قابل‌استفادهٔ مجدد را تأمین می‌کند.

این checkout حدود ۴۶۱ مگابایت است، چون کل مخزن upstream شامل نمونه‌ها، مستندات و ابزارهای توسعه نیز دریافت شده است؛ فقط تاریخچهٔ Git به‌صورت shallow نگهداری می‌شود. این submodule از Flutter/native استفاده نمی‌شود؛ آن پلتفرم‌ها همچنان `appflowy_ui` را دارند.

## وضعیت و بررسی

- دریافت submodule بررسی شد: `git submodule status apps/web/vendor/astryx` روی همان commit بالا قرار دارد و با HEAD مخزن عمومی `meta/astryx` که در زمان دریافت مشاهده شد تطبیق دارد.
- نیازمندی نسخه با `apps/web/package.json` و `packages/core/package.json` مقایسه شد؛ runtime integration، نصب dependency، build وب و آزمون‌ها در این گام انجام نشده‌اند.
- گام بعد از handoff فعلی برنامهٔ اجرا: ارزیابی ارتقای React 19 در ورک‌تری جدا، سپس پیاده‌سازی theme فارسی/RTL و مهاجرت تدریجی کامپوننت‌ها.
