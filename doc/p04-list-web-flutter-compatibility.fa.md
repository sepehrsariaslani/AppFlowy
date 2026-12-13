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

## کنترل نشست و رقابت در List وب

تنظیمات و پیش‌نمایش در محدودهٔ نشست و نما نگهداری می‌شوند و تغییر مجوز یا نشست، نتیجهٔ قبلی و درخواست در جریان را بی‌اعتبار می‌کند. preview تاریخچه به سند زنده وصل نمی‌شود. نوشتن با دو بار خواندن metadata تغییر مشاهده‌شده را رد و کلیدهای ناشناخته را حفظ می‌کند، اما فاصلهٔ میان خواندن و نوشتن همچنان race دارد؛ فقط CAS سمت سرور و قرارداد سازگاری دو کلاینت می‌تواند این شکاف را ببندد. تست، تحلیل، build و QA واقعی انجام نشده است.

## وضعیت اجرایی Web List — ۲ دسامبر ۲۰۲۶

- وب اکنون `appflowy_list_view_settings` را برای تراکم، پیش‌نمایش و `color_field_id` می‌خواند و ذخیره می‌کند؛ این سه مقدار با Flutter در `View.extra` مشترک‌اند. تنظیم رنگ فقط propertyهای غیرعنوان Select/Multi-select را پیشنهاد می‌دهد. نخستین option انتخاب‌شده از semantic tokenهای رنگ استفاده می‌کند؛ cell و schema تغییر نمی‌کنند.
- ذخیرهٔ وب هنوز از PATCH معمولی extra استفاده می‌کند. queue محلی درخواست‌های همان view را سریالی و metadata تازه را حفظ می‌کند، اما CAS وب/سرور با Flutter نیست؛ تغییر هم‌زمان بین دو client می‌تواند تعارض داشته باشد. کلیدهای `show_icon` و `show_cover` در Yjs وب مستقل‌اند و با Flutter metadata sync نشده‌اند.
- وقتی پنجره دوباره فعال یا نمایان می‌شود، وب metadata authoritative را دوباره می‌خواند تا تغییرات Flutter در تنظیمات باز List منعکس شود؛ درخواست‌های تکراری هر view یکی می‌شوند و پاسخ قدیمی تنظیم محلی تازه‌تر را بازنویسی نمی‌کند. این refresh زنده نیست و تضمین CAS یا اعلان فوری بین دو client ایجاد نمی‌کند.
- تست/build و QA واقعی اجرا نشده‌اند؛ برای ادعای parity، تغییر هم‌زمان Web/Flutter، حالت read-only/revoke، fa/en، RTL/LTR و light/dark باید بررسی شود.

## بازخوانی پنجرهٔ تنظیمات Flutter

پنجرهٔ باز List/Gallery پس از اعلان تغییر نما metadata و دسترسی را دوباره می‌خواند و پاسخ قدیمی را رد می‌کند؛ رویداد هنگام ذخیره پس از عملیات رسیدگی می‌شود. این قابلیت تحویل اعلان یا همگام‌سازی فوری بین دستگاه‌ها را تضمین نمی‌کند. سرور legacy پوشه را جدا از انتشار تغییر CRDT می‌سازد، پس برای CAS اتمیک باید مسیر همگام‌سازی و تمام نویسنده‌ها در قرارداد مشترک پوشش داده شوند. اجرا و QA انجام نشده‌اند.

## ویژگی‌های کارت در وب

List وب `appflowy_gallery_view_settings.visible_property_ids` را با همان مفهوم Flutter می‌خواند: غیاب یعنی visibility نما، آرایهٔ خالی یعنی هیچ property غیرعنوان، و آرایهٔ صریح مستقل از جدول است. کاربر مجاز می‌تواند انتخاب را ویرایش یا بازنشانی کند؛ ساختار ناسالم بازنویسی نمی‌شود. این اشتراک قراردادِ داده است؛ دو نوع layout هنوز به هم تبدیل یا قابل‌نمایش یکسان نشده‌اند و ذخیرهٔ هم‌زمان CAS سروری ندارد. تست/build و QA انجام نشده است.

## روش بازکردن صفحه در List وب

انتخاب صریح center/side/fullPage در `appflowy_gallery_view_settings.open_mode` مشترک با Flutter خوانده و نوشته می‌شود؛ مقدار قدیمی `side_peek` نیز پذیرفته می‌شود. در نبود انتخاب صریح رفتار وب و تنظیم Yjs موجود آن حفظ می‌شود، از جمله پیش‌فرضی که ممکن است با Flutter متفاوت باشد. محدودیت‌های readonly، انتشار، موبایل و سند قفل‌شده از resolver موجود تبعیت می‌کنند؛ ویجت داشبورد کنترل مستقل دارد. CAS و سازگاری layout و QA واقعی بازند.

## جزء ثبت مشروط stream در Cloud legacy

دستور Redis جدید مقایسهٔ last-generated-id و XADD را در یک script انجام می‌دهد و conflict یا stream غایب را بدون نوشتن برمی‌گرداند. این دستور هنوز استفاده نمی‌شود و به‌تنهایی CAS برای View.extra نیست: snapshot/cursor سازگار، pruning، حذف/بازساخت stream، مجوز صفحه و کلاینت قدیمی نیازمند راهکار و QA هستند. تست/build/Redis اجرا نشده است.

## witness جریان و محدودیت snapshot

جزء ثبت مشروط اکنون چهار فیلد وضعیت stream را با هم مقایسه می‌کند تا تغییرات و بعضی حذف‌ها و trimming در فاصلهٔ خواندن تا ثبت موجب conflict شوند. Redis بدون فیلد لازم و پاسخ malformed fail-closed هستند. این witness اثبات هم‌خوانی snapshot، نسل stream یا مجوز نیست و هنوز به endpoint/کلاینت متصل نشده است؛ تست Redis و build انجام نشده‌اند.

## خواندن اتمیک بازه و witness

جزء جداگانهٔ Redis بازهٔ محدود updateهای workspace و witness را در یک script برمی‌گرداند؛ مرز snapshot inclusive است. این کار کامل‌بودن بازه نسبت به snapshot، نسل stream، یا مجوز را ثابت نمی‌کند و هنوز به endpoint/کلاینت وصل نیست. سقف بایت پس از دریافت بازه بررسی می‌شود. تست Redis و build انجام نشده‌اند.

## اعتبارسنجی پاسخ بازه

پاسخ Redis پیش از استفاده از نظر ساختار، witness، مرز و ترتیب شناسه، فیلد تکراری، نوع collab و پرچم update کنترل می‌شود؛ پاسخ خالی محافظه‌کارانه است. این بررسی اثبات پوشش snapshot، نسل stream، یا مجوز نیست و هنوز به endpoint وصل نشده است. تست Redis و build انجام نشده‌اند.

## شمارش entry و حدود پوشش

witness پنج فیلد شامل طول stream دارد؛ توابع محافظه‌کارانه نبود حذف گزارش‌شده در incarnation فعلی و کامل‌بودن پاسخ نسبت به entryهای موجود را بررسی می‌کنند. این نتیجه اثبات منشأ snapshot یا عدم حذف و ساخت مجدد stream نیست و به مسیر ذخیره متصل نشده است؛ تست Redis و build انجام نشده‌اند.

## بازپخش candidate تأییدنشدهٔ پوشه

جزء cache فقط در صورت دریافت جریان کامل گزارش‌شده، updateهای پوشه را روی snapshot عرضه‌شده بازپخش می‌کند و ساختار Folder را بررسی می‌کند. نتیجه به endpoint وصل نیست و منشأ snapshot، نسل stream، Yjs pending و مجوز هنوز اثبات نشده‌اند؛ تست و build انجام نشده‌اند.

## کنترل داده‌های Yjs در انتظار

بازپخش candidate پیش از encode داده‌های update/delete در انتظار Yjs را رد می‌کند؛ مسیرهای قدیمی تغییر رفتار نکرده‌اند. منشأ snapshot، نسل stream و مجوز و اتصال endpoint هنوز باز است؛ تست و build انجام نشده‌اند.

## تغییر نوع‌دار تنظیمات در Cloud legacy

ماژول مستقل candidate تغییر یک تنظیم List را با مقایسهٔ مقدار قبلی و حفظ عضوهای دیگر JSON می‌سازد. کلید تکراری JSON هنوز تشخیص داده نمی‌شود؛ مجوز و CAS نیز پیاده نشده‌اند و endpoint ندارد. بررسی collab access در سرور قدیمی تنها نقش workspace را لحاظ می‌کند و برای صفحهٔ خصوصی کافی نیست؛ تست و build انجام نشده‌اند.

## حفظ metadata ناشناس

parser جدید objectهای تودرتو با کلید تکراری را رد و مقدار خام عضوهای دیگر را حفظ می‌کند؛ ترتیب کلید ممکن است تغییر کند. این candidate به endpoint متصل نیست و مجوز و CAS همچنان بازند؛ تست و build انجام نشده‌اند.

## بررسی ساختاری مسیر صفحه

جزء مستقل مسیر والد/فرزند، trash، قفل ثبت‌شده و markerهای فضای خصوصی را در snapshot عرضه‌شده بررسی می‌کند؛ نتیجه مجوز واقعی یا تأیید تازگی snapshot نیست و به endpoint وصل نشده است. ACL صفحه، رقابت مجوز و QA/build همچنان بازند.

## candidate مشترک مسیر و metadata

جزء آزمایشی سرور فقط List صریح Grid-backed را پس از بازرسی ساختاری مسیر و مقایسهٔ مقدار قبلی برای patch آماده می‌کند. این نتیجه مجوز یا CAS نیست؛ native List وب، ACL، snapshot و اتصال endpoint همچنان بازند. تست/build انجام نشده است.

## update آزمایشی روی کپی پوشه

ساخت candidate تنظیمات Grid-backed List روی پوشهٔ بازسازی‌شده و جداگانه انجام می‌شود؛ دادهٔ pending رد و نتیجهٔ metadata دوباره خوانده می‌شود. هیچ ذخیره یا انتشار انجام نمی‌شود؛ snapshot معتبر، نسل stream، ACL و هم‌زمانی و سازگاری native وب هنوز باز است. تست/build انجام نشده است.

## قالب داخلی درخواست مشروط

parser داخلی برای یک تغییر با `expected_extra` صریح و اعتبارسنجی نوع، اندازه، کلید تکراری و مقادیر اضافه شد. route و کلاینت آن هنوز وجود ندارند؛ این قالب اثبات ACL، snapshot یا CAS نیست. تست و build انجام نشده‌اند.

## پیش‌بررسی نقش workspace

پیش‌بررسی candidate نقش Member را با مسیر strong دوبار کنترل و حالت کنترل دسترسی غیرفعال را رد می‌کند. این مجوز صفحه یا حفاظت در زمان commit نیست؛ route، ACL صفحه، snapshot معتبر و CAS هنوز بازند. تست/build انجام نشده است.

## ترکیب آزمایشی مراحل سرور

parser، بازپخش محدود، candidate و نقش workspace در یک مسیر آزمایشی ترکیب شدند. uid و snapshot و stream از caller می‌آیند؛ این مسیر page ACL، منشأ، نسل stream یا commit اتمیک را اثبات نمی‌کند و به endpoint وصل نیست. تست و build انجام نشده‌اند.

## ساعت‌های snapshot و جریان

بازپخش آزمایشی ساعت‌های درج snapshot واقعی را با جریان مستقل مقایسه و عدم پوشش را رد می‌کند. این شرط محافظه‌کارانه حذف‌ها، نسل stream، منشأ snapshot و ACL را ثابت نمی‌کند و ممکن است دادهٔ سالم قدیمی را رد کند. مسیر به endpoint وصل نیست؛ تست/build انجام نشده است.

## حذف‌های snapshot و جریان

بازپخش آزمایشی مجموعهٔ حذف‌های snapshot را با جریان مستقل مقایسه می‌کند و عدم پوشش را رد می‌کند؛ این شرط می‌تواند دادهٔ سالم را نیز رد کند و منشأ، نسل stream، ACL یا commit اتمیک را ثابت نمی‌کند. endpoint متصل نیست؛ تست و build انجام نشده‌اند.

## محتوای snapshot و جریان

بازپخش آزمایشی نتیجهٔ ترکیب snapshot را از نظر bytes و state vector با بازپخش مستقل جریان مقایسه می‌کند و نتیجهٔ متفاوت را رد می‌کند؛ خروجی پذیرفته‌شده از جریان مستقل است. تفاوت encode می‌تواند رد محافظه‌کارانه ایجاد کند. منشأ، نسل stream، ACL و commit اتمیک اثبات نشده‌اند؛ endpoint، تست و build وجود ندارند.

## مقایسهٔ ساختاری بازپخش

مقایسهٔ candidate به ساختار بازخوانی‌شدهٔ state vector و Yjs update تغییر کرد تا ترتیب byteهای map به‌تنهایی سبب رد نشود؛ اختلاف شکل بلوک‌های معادل هنوز می‌تواند رد محافظه‌کارانه دهد. منشأ، نسل stream، ACL و commit اتمیک اثبات نشده‌اند؛ endpoint و تست و build انجام نشده‌اند.

## دریافت آزمایشی از سرور

آماده‌سازی candidate می‌تواند پس از بررسی نقش، snapshot cache و جریان محدود Redis را از خود سرور بخواند. سقف snapshot و جریان هرکدام ۸ مگابایت و سقف entry جریان ۵۱۲ است. زمان cache شناسهٔ کامل جریان نیست؛ منشأ، نسل stream، ACL صفحه و commit اتمیک اثبات نشده‌اند. endpoint، تست و build انجام نشده‌اند.

## قفل تنظیمات و پاک‌سازی جریان

کنترل‌های تنظیمات List وب در حالت قفل، فقط‌خواندنی، history، metadata نامعتبر یا نبود مسیر ذخیره غیرفعال‌اند. سرور legacy پس از snapshot از XDEL و در مسیر دیگری از XTRIM استفاده می‌کند؛ شرط جریان کامل برای حالت پاک‌سازی‌شده کافی نیست. قرارداد snapshot/cursor و نسل، مجوز صفحه و ذخیرهٔ اتمیک هنوز بازند. تست/build/QA انجام نشده‌اند.

## محافظت snapshot سرور

ذخیرهٔ واقعی snapshot با update/delete ناتمام متوقف می‌شود و پیام‌های آن از جریان حذف نمی‌شوند. خواندن برای ذخیره اکنون پس از گرفتن lease انجام می‌شود، اما lease محدود به ۶۰ ثانیه است و fencing ندارد؛ writer قدیمی، انقضا، snapshot/cursor، ACL و commit اتمیک هنوز بازند. تست/build/Redis و QA انجام نشده‌اند.

## کنترل lease در پاک‌سازی snapshot

شناسهٔ lease تصادفی است و حذف هر دستهٔ پیام فقط با بررسی token در همان عملیات Redis انجام می‌شود. این محافظت نوشتن snapshot در PostgreSQL/S3 را fence نمی‌کند؛ انقضای lease حین نوشتن، writer قدیمی، Redis Cluster، نسل stream، ACL و commit اتمیک بازند. تست/build/Redis و QA انجام نشده‌اند.

## ذخیرهٔ snapshot بزرگ

نوشتن تک‌موردی snapshot بزرگ اکنون پایان بارگذاری S3 را انتظار می‌کشد و خطا را برمی‌گرداند تا پس از خطای آپلود پیام‌های جریان پاک نشوند. اتمی‌بودن با commit پایگاه داده و انتخاب منبع در گذار S3/PostgreSQL، مسیر batch، fencing، ACL و QA هنوز بازند. تست/build/S3/Redis اجرا نشده‌اند.

## انتخاب منبع ذخیرهٔ ثبت‌شده

خواندن تک‌موردی و گروهی disk اکنون ردیف PostgreSQL را با workspace/object/partition مقدم می‌داند؛ S3 فقط برای placeholder و پس از بازخوانی ردیف پذیرفته می‌شود. حذف دیرهنگام کلید mutable در bulk inline متوقف شده است؛ فایل قدیمی عمداً باقی می‌ماند. timestamp یکسان تضمین نسل نیست؛ migration خواننده‌ها، کلید immutable و pointer اتمیک، bulk upload/commit، cache، fencing، GC، ACL و QA بازند. سه تست واحد اضافه شدند ولی اجرا نشدند؛ build انجام نشده است.

## مرجع نسخه‌دار و cache ثبت‌نشده

مرجع UUID و revision در PostgreSQL با migration افزایشی اضافه شدند. خواندن disk و import مرجع را مصرف می‌کند؛ نوشتن نسخه‌دار در single/bulk/batch پشت flag خاموش قرار دارد. CAS revision فقط پنجرهٔ upload تا ثبت را پوشش می‌دهد، نه snapshot قدیمی پیش از مشاهدهٔ revision، lease یا cursor. فعال‌سازی production/نصب مختلط و rollback تأیید نشده است. batch cache فقط موارد commit‌شده، import cache پس از commit و وب readback واقعی تنظیمات را استفاده می‌کنند. قرارداد ACL/قفل و endpoint، پاک‌سازی و cache revision همچنان بازند؛ هیچ تست/build اجرا نشد.

## شرط پیش از بازپخش snapshot

در حالت آزمایشی versioned، Missing/Revision پیش از بازپخش گرفته و تا ثبت SQL حمل می‌شود. XDEL این مسیر عمداً متوقف است؛ XTRIM، نسل stream، lease مستقل و ACL هنوز بازند. existence از PostgreSQL و حذف با workspace scope انجام می‌شود؛ GC نسخه‌دار باز است. سه آزمون SQL و چهار آزمون واحد موجودند اما اجرا نشده‌اند. نسخهٔ production فعال نشود.

## بازبینی revision و سازگاری metadata

revision با sequence سراسری و بدون backfill محتوای legacy اختصاص می‌یابد؛ بازساخت ردیف revision را تکرار نمی‌کند. helper مشترک رفتار open_mode/side_peek در مسیر واقعی List وب مصرف می‌شود و آزمون Jest افزوده شد؛ تست و build اجرا نشده‌اند. flag آزمایشی همچنان خاموش است.

## claim پایگاه داده و مسیر workspace snapshot

- مسیر واقعی workspace snapshot قبلاً خطاهای replay و bulk را نادیده می‌گرفت و سپس XTRIM سراسری انجام می‌داد. اکنون خواندن پس از lease فضای کاری، پردازش تک‌موردی زیر همان lease per-object مورد استفادهٔ group، شرط نسخه پیش از replay، رد mixed type/pending Yjs و انتشار indexing فقط پس از commit انجام می‌شوند. خطا به caller می‌رسد و actor حتی پس از شکست زمان‌بندی بعدی را ثبت می‌کند. XTRIM سراسری update حذف شد (در legacy نیز)، و helper بدون مصرف‌کننده حذف شد؛ awareness trim مستقل باقی است. این تصمیم مصرف Redis را افزایش می‌دهد و نیاز به retention/capacity عملیاتی دارد؛ جایگزین GC امن نیست. XDEL group legacy همچنان باز و وابسته به lease غیراتمیک با پایگاه داده است.
- migration `20261203000200_collab_snapshot_claim.sql` claim مستقل PostgreSQL با token UUID و expiry ۶۰ ثانیه می‌افزاید. در mode آزمایشی، claim پیش از replay گرفته می‌شود؛ claim جدید قبلی را حتی بدون commit snapshot منسوخ می‌کند. بعد از upload، پیش از CAS، ردیف claim قفل و مالکیت و زمان DB بررسی می‌شود؛ commit/rollback قفل را آزاد می‌کند. این ترتیب writer منسوخ یا منقضی در زمان اعتبارسنجی را رد می‌کند؛ claim DB و lease Redis یک اتم نیستند و expiry در فاصله تا commit، failover، نسل stream، writerهای عمومی/قدیمی و ACL هنوز تضمین نشده‌اند. flag خاموش بماند.
- خواندن full در حالت آزمایشی دیگر به dirty timestamp یا timestamp ردیف به‌عنوان cursor اعتماد نمی‌کند: همهٔ updateهای باقی‌مانده replay و pending رد می‌شوند؛ batch full مسیر replay را برای همهٔ objectها انتخاب می‌کند. Rid inline آزمایشی صفر است تا cursor جعلی تولید نشود. parser Rid جزء اضافه/overflow را رد می‌کند و ترتیب sequence در یک میلی‌ثانیه حفظ می‌شود. هیچ نسل یا cursor پایدار معتبر ساخته نشده است؛ خواندن stream کامل ممکن است سنگین شود و تاریخ حذف‌شدهٔ قبلی را بازیابی نمی‌کند.

## generation در append و replay آزمایشی

- پس از CAS نیز انقضای claim در همان transaction دوباره کنترل می‌شود؛ اگر CAS پشت row lock منتظر مانده و زمان پایان یافته باشد، نتیجه rollback می‌شود. commit بعد از اعتبارسنجی ممکن است زمان ببرد؛ ادعای deadline مطلق یا fencing مشترک Redis نداریم. workspace snapshot از disk ثبت‌شده شروع می‌کند، خطای یک object مانع تلاش برای سایر objectها نمی‌شود و lease هر object صریح آزاد می‌شود؛ در انتها شکست جزئی گزارش می‌شود.
- در flag آزمایشی، دو مسیر واقعی append که از `UpdateStreamMessage::prepare_command` استفاده می‌کنند، به script تک‌کلیدی generation متصل‌اند؛ در ایجاد stream UUID تازه و در append بعدی generation tail واقعی استفاده می‌شود. stream موجود بدون tail معتبر/بدون tag رد می‌شود، نه اینکه migration حدسی انجام شود. خواندن workspace XRANGE و group XREAD پیش از فیلتر object، نبود/mixed/nil generation را رد می‌کنند. guarded append قدیمی بدون قرارداد نسل در این mode به conflict تبدیل می‌شود. برچسب هر entry اثبات اتصال snapshot ثبت‌شده به generation یا تاریخ پیش از ایجاد stream نیست؛ XDEL/XTRIM ایمن، ذخیرهٔ cursor کامل و بازیابی legacy همچنان بازند. flag عملیاتی خاموش بماند.

## P04.01 — ثبت مرز مشاهده‌شدهٔ replay همراه snapshot

- migration `20261203000300_collab_replay_coverage.sql` جدول coverage با workspace/object، storage_revision، generation و هر دو جزء Rid اضافه می‌کند. مسیر ثبت آزمایشی فقط Covered claim می‌پذیرد و پس از CAS همان transaction، مرز replay را ثبت می‌کند. rollback هر دو را برمی‌گرداند؛ generation متفاوت و cursor عقب‌تر رد می‌شوند. نوشتن عادی revision را تغییر می‌دهد و certificate قبلی عمداً invalid باقی می‌ماند تا به‌عنوان legacy بدون certificate تفسیر نشود. محدوده sequence مطابق پروتکل فعلی u16 است و ID خارج از آن رد می‌شود.
- مسیر واقعی group و workspace برای حالت آزمایشی از `save_generation_snapshot` مشترک استفاده می‌کند. claim قبل از خواندن، snapshot ثبت‌شده، witness و کل تاریخ retained در یک Redis script محدود (۵۱۲ پیام/۸ MiB)، کنترل generation و وجود boundary قبلی، کنترل revision پس از خواندن و replay با رد pending Yjs انجام می‌شوند. خواندن full و batch full نیز همین قرارداد را مصرف می‌کنند؛ generation/cursor ناسازگار، stream گم‌شده/trim شده/بیش از حد یا certificate invalid نتیجهٔ خطا دارند. مسیر workspace از watermark زمان‌بندی برای کشف object استفاده می‌کند و بازهٔ واقعی جدیدتر را می‌خواند. در flag آزمایشی مسیر indexing سابق در snapshot مشترک اجرا نمی‌شود و باید تکمیل شود.
- این coverage فقط مرز **مشاهده‌شده** را ثبت می‌کند؛ برای ردیف legacy بدون certificate بازپخش تاریخ کامل فعلی روی snapshot موجود ممکن است، ولی تاریخ قبل از ایجاد generation یا پیام از دست‌رفته قبل از اولین binding اثبات نمی‌شود. هیچ XDEL/XTRIM جدید یا پرش از پیام‌های قبل از cursor فعال نشده است. بازیابی legacy، ثبت نسل workspace در زمان ایجاد، حفظ identity در restore/failover، bounded pagination، retention و سازگاری writerهای عمومی بازند. flag عملیاتی خاموش بماند.
- فایل‌های اصلی `collab_db_ops.rs`، `collab_storage.rs`، `collab-stream/src/model.rs`، `mem_cache.rs`، `disk_cache.rs`، `collab_cache.rs`، `collab_store.rs`، `collab_manager.rs`، `group_init.rs` و migration؛ آزمون SQL rollback/monotonic cursor/generation/revision اضافه شد. دستور بعدی در Cloud legacy: `cargo test versioned_collab_replay_coverage`؛ نیازمند DB و کامپایل است و اجرا نشده. بررسی ایستای anchor و مسیر مصرف و شمار CSV انجام شد؛ checkout محلی، rustfmt، test، build، migration، Redis/S3 و QA اجرا نشدند.
- بازبینی نهایی: parser tagged از flag محیط برای آزمون مستقل شد و مسیر واقعی mem-cache از API صریح tagged استفاده می‌کند. سه آزمون parser برای sequence هم‌میلی‌ثانیه، tag گم‌شده/mixed، trim و پاسخ ناقص و یک آزمون مدل برای regression cursor/generation افزوده شدند؛ اجرا نشده‌اند. تابع can_advance_to در مسیر replay واقعی مصرف می‌شود. هیچ تغییر به Web/Flutter یا ۳۲۶ status داده نشده است.

- قدم بعد: تعریف enrollment و migration صریح نسل workspace از baseline تأییدشده، reader/writer عمومی و import با قرارداد revision و pagination، سپس پاک‌سازی مشروط دقیق بر اساس اثبات پوشش و ACL endpoint List. List ناقص است.


## P04.01 — بازپخش صفحه‌بندی‌شدهٔ تاریخ جریان

- مسیر واقعی `get_tagged_history` اکنون صفحه‌های exclusive با حداکثر ۱۲۸ پیام و ۸ MiB دادهٔ خام در هر درخواست می‌خواند؛ مجموع ۸۱۹۲ پیام/۳۲ MiB payload و ۶۴ درخواست محدود است. هر صفحه witness اتمیک همان عملیات Redis را دارد. collector ترتیب سخت‌گیرانه، نسل مشترک، شمار کل، first/last و حذف‌نشدن تاریخ را کنترل می‌کند؛ هر تغییر witness حتی append هم‌زمان موجب خطا و تلاش مجدد از ابتداست. cursor فقط بعد از دریافت کل تاریخ برگردانده می‌شود. هیچ حذف یا پرش بر اساس cursor فعال نشده است.
- مسیر مشترک snapshot و full read به‌طور مستقیم این API را مصرف می‌کند. هزینهٔ نگه‌داری کل تاریخ و starvation در جریان پرترافیک هنوز باز است؛ این bounded pagination جایگزین retention یا اثبات تاریخ legacy نیست. flag آزمایشی خاموش بماند.
- فایل‌های `collab-stream/src/model.rs` و `collab/cache/mem_cache.rs`، سه آزمون collector برای مرز exclusive، تکرار/اختلاف نسل/trim و رد تاریخ ناقص اضافه شدند. بررسی ایستای anchor و مسیر مصرف انجام شد؛ آزمون Rust، Redis، migration، rustfmt و build اجرا نشده‌اند (checkout محلی در دسترس نبود). دستور بعدی: `cargo test -p collab-stream tagged_pages` در Cloud legacy.
- قدم بعد: binding صریح generation در workspace از baseline تأییدشده، کنترل همهٔ نویسنده‌ها، مسیر بازیابی legacy و پاک‌سازی مشروط؛ List ناقص است.


## P04.01 — اتصال نسل به enrollment صریح Workspace

- migration `20261203000400_workspace_replay_anchor.sql` جدول generation، first cursor، high-water کامل و baseline_reference در سطح workspace می‌سازد. هیچ backfill یا enrollment خودکار وجود ندارد؛ مسیر آزمایشی full read و saver بدون ردیف تأییدشده رد می‌شوند. حتی object بدون coverage قبلی باید با generation، first و high-water فضای کاری تطبیق داشته باشد. snapshot CAS، افزایش high-water و object coverage در همان transaction هستند؛ تغییر نسل، first یا عقب‌رفت مرز workspace حتی در رقابت objectهای متفاوت رد می‌شود.
- این migration ثبت baseline را خودکار یا امن نمی‌کند: فقط در محیط نگهداری پس از توقف writer/cleanup، backup سازگار PG/S3/Redis، بررسی تاریخ و بازسازی قابل‌اثبات، ثبت دستی مجاز است. هیچ workspace در این نوبت enroll نشده، هیچ داده‌ای migrate نشده و flag عملیاتی خاموش است. Redis append هنوز به جدول anchor متصل نیست؛ نسل recreate ممکن است پیام بپذیرد ولی reader/saver آزمایشی آن را رد می‌کند. failover با بازگردانی هم‌زمان PG/Redis و retention/GC و recovery واقعی همچنان بازند.
- فایل‌های `collab_storage.rs`، `collab_db_ops.rs`، `disk_cache.rs`، `collab_cache.rs`، migration و آزمون SQL تغییر کردند. یک آزمون مدل و یک آزمون SQL برای فقدان enrollment، rollback، sequence عقب‌تر و نسل/first نامعتبر اضافه شدند. بررسی ایستا و شمار CSV انجام شد؛ checkout، rustfmt، test، migration، Redis/S3 و build اجرا نشدند. دستور بعدی: `cargo test versioned_collab_workspace_anchor`.
- قدم بعد: قرارداد append و baseline migration/restore هماهنگ، حفاظت writerهای عمومی و import، سپس retention و ACL. List همچنان ناقص است.


## P04.01 — حفاظت خواندن گروهی و دامنهٔ snapshot

- مسیر واقعی `CollabStoreImpl::batch_get_collab` قبلاً uid را نادیده می‌گرفت؛ اکنون عضویت و Action::Read و دامنهٔ object را قبل از خواندن و مجدداً پیش از بازگرداندن دادهٔ موفق بررسی می‌کند. خطا به نتیجهٔ همان object تبدیل می‌شود؛ نوع‌های متعارض برای یک OID و پاسخ ناقص batch رد می‌شوند. همین بررسی در خواندن تک‌موردی user انجام می‌شود، حتی برای object تازه که هنوز snapshot ندارد. مسیر realtime manager نیز برای object بدون ردیف دیگر اجازهٔ پیش‌فرض Read/Write نمی‌دهد. بررسی مجدد revoke یک fence اتمیک نیست و Casbin فعلی فقط workspace را بررسی می‌کند؛ ACL سطح صفحه و قفل List بازند.
- cache قدیمی Redis فقط OID دارد و revision/workspace/type/deletion را اثبات نمی‌کند؛ خواندن snapshot تک‌موردی و گروهی به selector مشترک disk منتقل شد (batch با ۱۶ I/O هم‌زمان). دادهٔ cache همچنان در مسیرهای قدیمی نوشته می‌شود ولی این خوانندگان از آن استفاده نمی‌کنند. هزینهٔ DB/S3 ممکن است بیشتر شود؛ cache revision-aware و اندازه‌گیری performance بازند. scoped miss از نوع اشتباه یا object متعلق به workspace دیگر به‌عنوان object تازه برای replay پذیرفته نمی‌شود.
- فایل‌های `collab_cache.rs`، `disk_cache.rs`، `collab_store.rs` و `collab_manager.rs` و دو آزمون واقعی API در `tests/collab/storage_test.rs` تغییر کردند. آزمون‌های cross-workspace/nonmember و type conflict افزوده شدند؛ اجرا نشده‌اند. بررسی ایستا، شمار CSV و اتصال به endpoint موجود انجام شد. تست/بیلد، rustfmt، checkout محلی و سرور در دسترس نبودند؛ دستور بعدی: `cargo test batch_read_rejects_` در Cloud legacy.
- قدم بعد: ACL سطح صفحه، append با anchor معتبر، recovery و import revision-aware و retention؛ flag آزمایشی خاموش و List ناقص بماند.


## P04.01 — حفاظت payload دارای replay coverage در برابر writer عادی

- migration `20261203000500_collab_replay_protection.sql` علامت replay_protected و constraint trigger مؤخر تا commit می‌افزاید. ثبت coverage در همان transaction علامت را فعال می‌کند؛ پاک‌کردن علامت رد می‌شود. در ردیف زندهٔ protected، تغییر SQL قدیمی که revision تازه بدون coverage هم‌نسخه ایجاد کند هنگام commit رد می‌شود. ردیف‌های دارای coverage از قبل علامت می‌گیرند؛ migration دادهٔ ناسازگار را تعمیر نمی‌کند. حذف فیزیکی و دستکاری مدیریتی DB و writerهای S3 قدیمی همچنان خارج از تضمین‌اند.
- نوشتن عادی single/bulk/import و CAS بدون claim روی payload protected با predicate SQL رد می‌شود؛ پیش از upload تک‌موردی نیز کنترل انجام می‌شود. مسیر snapshot واقعی فقط با claim معتبر از helper مخصوص عبور می‌کند؛ پس از CAS claim دوباره بررسی و coverage/anchor در همان transaction ثبت می‌شود. خواننده protected بدون coverage یا coverage نامعتبر را legacy تلقی نمی‌کند. bulk تکرار OID و طول خارج از محدودهٔ i32 را رد می‌کند. مسیر import هنوز قادر به ادغام امن تغییر با snapshot دارای coverage نیست؛ به‌جای overwrite خطا می‌گیرد. flag آزمایشی خاموش بماند.
- فایل‌های `collab_db_ops.rs` و `disk_cache.rs` و migration؛ آزمون SQL قبلی با بررسی شکست commit SQL قدیمی و موفقیت مسیر claim توسعه یافت و یک آزمون جدید برای bulk/unclaimed و پاک‌کردن marker اضافه شد. هیچ آزمون یا migration اجرا نشده؛ بررسی ایستای مصرف و شمار CSV انجام شد. دستور بعدی `cargo test versioned_collab_` (نیازمند DB/کامپایل؛ اجرا نشد). checkout/rustfmt و build در دسترس نبودند.
- قدم بعد: append generation-aware، rollout و recovery واقعی و ادغام import، GC/retention و ACL سطح صفحه. List ناقص است.


## P04.01 — اتصال append به نسل enroll‌شدهٔ فضای کاری

- هر دو مسیر واقعی `CollabManager::publish_update` و `CollabPersister::send_update` در حالت آزمایشی anchor تازهٔ PostgreSQL را می‌گیرند و به script تک‌کلیدی Redis می‌دهند. script نبود جریان، first متفاوت، نبود high-water دقیق، tag متفاوت در first/last/boundary، تاریخ trim شده و tail نامعتبر را قبل از XADD رد می‌کند؛ ایجاد نسل جدید یا adoption خودکار و append بدون anchor دیگر ممکن نیست. مسیر legacy بدون flag همان XADD است. sequence tail اشباع به‌صورت محافظه‌کارانه رد می‌شود.
- بررسی first/last/boundary اثبات همهٔ entryهای میانی نیست؛ replay کامل آن‌ها را بررسی می‌کند. کنترل PostgreSQL تا Redis یک تراکنش نیست؛ re-enrollment/restore باید با توقف همهٔ writerها انجام شود و Redis failover/تاریخ legacy و writer قدیمی هنوز نیازمند ممیزی‌اند. bootstrap generation و baseline عملیاتی همچنان دستی و اجرا نشده‌اند؛ flag خاموش بماند. هیچ پیام Redis پاک نشده است.
- فایل‌های `collab-stream/src/model.rs` و `collab_update_sink.rs`، trait `collab_storage.rs`، cache/store/manager و `group_init.rs` تغییر کردند. آزمون واقعی Redis با کلید تست یکتا برای missing/mismatch/trim و append معتبر اضافه شد، اجرا نشد. بررسی ایستا و شمار CSV انجام شد؛ checkout، rustfmt، build و آزمون‌ها اجرا نشدند. دستور بعدی: `cargo test -p collab-stream anchored_append` در Cloud legacy با Redis محلی.
- قدم بعد: تمرین bootstrap/restore و قرارداد writerهای قدیمی، recovery برای snapshot و cache/import، retention و GC و ACL سطح صفحه و endpoint List. مرحله ناقص است.

### ۱۳ دسامبر ۲۰۲۶ | مرور اسپرینت در لیست با گروه‌بندی اصلی وب

مرور اسپرینت از همان نمای فعال و همان ردیف‌های نمایش‌داده‌شده پس از فیلتر، بستن گروه و صفحه‌بندی استفاده می‌کند. ردیف تکراری یک‌بار شمرده می‌شود؛ گروه پنهان، گروه بسته و صفحهٔ بعدی پیش از بارگذاری وارد مرور نمی‌شوند. این تغییر گروه‌بندی ثانویه، جابه‌جایی تسک، نوشتن برنامهٔ اسپرینت یا همگام‌سازی با Flutter را فعال نمی‌کند. آزمون رندر List برای مشاهده و بارگذاری ردیف‌های ساختگی اضافه شد؛ CI و کار با حساب واقعی هنوز تأیید نشده‌اند. [راهنمای اسپرینت Notion](https://www.notion.com/help/sprints).
