# سازگاری نمای List میان برنامه و وب

مبنای بررسی: `origin/main@89e8d34ff`، ۲ دسامبر ۲۰۲۶. این سند قرارداد پیشنهادی و محدودیت پیاده‌سازی فعلی است؛ تأیید همگام‌سازی یا مهاجرت نیست.

## مدل‌های فعلی

- Flutter در `tab_bar_bloc.dart` یک view با `ViewLayoutPB.Grid` ایجاد و در JSON فیلد `ViewPB.extra` مقدار `appflowy_database_view_kind=list` را ذخیره می‌کند. تراکم، رنگ و پیش‌نمایش در `appflowy_list_view_settings` نگه‌داری می‌شوند. خود دیتابیس و query از Grid موجود استفاده می‌کنند.
- Web در `database-view-doc-ops.ts` و `list-layout.ts` یک نمای تازه را با `DatabaseViewLayout.List=4` در Yjs می‌سازد و تنظیمات را در `layout_settings['4']` ذخیره می‌کند. `DatabaseViews.tsx` نمای فعال را از مقدار layout در Yjs انتخاب می‌کند؛ نشانگر Flutter را بررسی نمی‌کند. enum نمای پوشه و enum layout دیتابیس عددهای متفاوت دارند.
- تبدیل `normalizeCreatedDatabaseListView` فیلدها و گروه‌ها را تغییر می‌دهد و فقط برای نمای تازه ایجادشده طراحی شده است؛ برای خواندن نمای موجود Flutter یا مهاجرت خودکار آن ایمن نیست.

## تصمیم‌های لازم برای مسیر مشترک

1. هنگام بازشدن view، هویت workspace/database/view، layout و extra پوشه و document دیتابیس باید به یک snapshot معتبر تعلق داشته باشند؛ نبود metadata، دادهٔ ناخوانا، تغییر workspace یا دسترسی نامعلوم نباید به تبدیل خودکار منجر شود.
2. خواندن نمای Grid دارای نشانگر List باید بدون تغییر Yjs و بدون فراخوانی همگام‌سازی گروه‌ها یا تغییر field settings باشد. قبل از فعال‌سازی renderer وب، toolbar، layout settings، grouping، sort/filter، حالت بازشدن ردیف، مجوز و مسیر نوشتن باید صریحاً با layout Grid سازگار شوند.
3. مسیر Web native List نباید برای Flutter فعلی به‌عنوان Grid فرض شود؛ تغییر schema یا تبدیل نوع نیازمند قرارداد versioned، سازگاری با نسخهٔ قدیمی، دادهٔ پشتیبان و rollback است.
4. تنظیمات مشترک مانند visibility، پیش‌نمایش، تراکم و رنگ به نگاشت با اولویت و رفتار نسخهٔ ناشناخته نیاز دارند. هر client باید کلیدهای ناشناخته را حفظ کند. نوشتن JSON کامل `ViewPB.extra` بدون revision/CAS ممکن است تغییر هم‌زمان را از بین ببرد؛ ادعای sync امن پیش از قرارداد backend درست نیست.
5. تأیید نهایی با دو client واقعی و سرور، تغییر هم‌زمان، مجوز read-only/revoke، حالت offline/reconnect، undo، حذف view و rollback و light/dark و fa/en انجام شود. تا آن زمان فهرست ۳۲۶ قابلیت باز می‌ماند.

## برش فعلی وب

تنظیم نمایش آیکن برای List بومی وب با کلید موجود `layout_settings['4'].show_icon` اضافه شده است. مقدار غایب به `true` برمی‌گردد؛ ساختار خراب جایگزین نمی‌شود؛ نوشتن در حالت read-only، history یا نبود اجازهٔ نوشتن رد می‌شود. این تنظیم به metadata اختصاصی List در Flutter متصل نیست و با آن sync نشده است. تست و build و QA اجرا نشده‌اند.

## جلد صفحه در List بومی وب

در وب `layout_settings[4].show_cover` در کنار `show_icon` خوانده و با دکمهٔ مستقل ذخیره می‌شود. در صورت وجود cover، thumbnail با renderer موجود Gallery و منبع تصویر احراز‌شده نمایش می‌یابد. نبود کلید مقدار true دارد؛ دادهٔ نادرست بازنویسی نمی‌شود و کلید ناسالم مانع تغییر کلید سالم دیگر نیست. این تنظیمات با Flutter Grid-backed همگام نیستند؛ اجرای واقعی و سازگاری سرور هنوز بررسی نشده است.

## شرط هم‌زمانی محلی در Flutter/Rust

زیرساخت metadata: درخواست UpdateView یک precondition اختیاری expected_extra دریافت می‌کند؛ Flutter مقدار قبلی ViewPB.extra را می‌فرستد و Rust مقایسه و update را زیر همان folder write lock انجام می‌دهد؛ ناسازگاری، Conflict بازمی‌گرداند. این فقط مسیرهای manager با همان lock را پوشش می‌دهد؛ همگام‌سازی و CAS واقعی چنددستگاهی/Cloud و backend قدیمی هنوز ایمن فرض نمی‌شوند. کد generated protobuf باید در build بعدی دوباره تولید شود؛ تست/build/runtime اجرا نشده‌اند. این precondition به API وب یا سرور تجاری اضافه نشده و خود به‌خود دو قالب List را یکسان نمی‌کند.

## سازگاری backend داخلی قدیمی

برای جلوگیری از پذیرش بی‌صدای شرط توسط Rust قدیمی، مسیر ذخیرهٔ مشروط metadata از event مجزای UpdateViewExtraIfUnchanged=61 استفاده می‌کند؛ payload بدون expected_extra/extra یا دارای تغییرهای دیگر رد می‌شود و event قدیمی شرط را نمی‌پذیرد. dispatcher قدیمی handler این نام را ندارد؛ خطای decode آن نیز به failure تبدیل می‌شود. codegen هر دو binding/event، تست نسخهٔ مختلط و CAS سروری هنوز بازند. این event فقط قابلیت شرط محلی را تشخیص می‌دهد و مدرک وجود CAS روی سرور یا همگام‌شدن دو مدل List نیست.

## وضعیت اجرایی Web List — ۲ دسامبر ۲۰۲۶

- وب اکنون `appflowy_list_view_settings` را برای تراکم، پیش‌نمایش و `color_field_id` می‌خواند و ذخیره می‌کند؛ این سه مقدار با Flutter در `View.extra` مشترک‌اند. تنظیم رنگ فقط propertyهای غیرعنوان Select/Multi-select را پیشنهاد می‌دهد. نخستین option انتخاب‌شده از semantic tokenهای رنگ استفاده می‌کند؛ cell و schema تغییر نمی‌کنند.
- ذخیرهٔ وب هنوز از PATCH معمولی extra استفاده می‌کند. queue محلی درخواست‌های همان view را سریالی و metadata تازه را حفظ می‌کند، اما CAS وب/سرور با Flutter نیست؛ تغییر هم‌زمان بین دو client می‌تواند تعارض داشته باشد. کلیدهای `show_icon` و `show_cover` در Yjs وب مستقل‌اند و با Flutter metadata sync نشده‌اند.
- وقتی پنجره دوباره فعال یا نمایان می‌شود، وب metadata authoritative را دوباره می‌خواند تا تغییرات Flutter در تنظیمات باز List منعکس شود؛ درخواست‌های تکراری هر view یکی می‌شوند و پاسخ قدیمی تنظیم محلی تازه‌تر را بازنویسی نمی‌کند. این refresh زنده نیست و تضمین CAS یا اعلان فوری بین دو client ایجاد نمی‌کند.
- تست/build و QA واقعی اجرا نشده‌اند؛ برای ادعای parity، تغییر هم‌زمان Web/Flutter، حالت read-only/revoke، fa/en، RTL/LTR و light/dark باید بررسی شود.
