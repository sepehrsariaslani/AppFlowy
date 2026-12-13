# ممیزی نماهای دیتابیس AppFlowy در برابر Notion

تاریخ ممیزی: ۲ دسامبر ۲۰۲۶
مبنای محلی: `origin/main=33e8292`؛ subtree مربوط به `frontend/appflowy_flutter` با `f225933` یکسان است، پس تفاوت تازهٔ monorepo وب/Cloud/Collab شواهد Flutter این ممیزی را عوض نکرده است. وضعیت‌ها از کاتالوگ ۳۲۶تایی و roadmap همین checkout گرفته شده‌اند.

## نماها و وضعیت فعلی

Notion تنظیمات view را per-view نگه می‌دارد و برای layout، visibility property، filter، sort، group و sub-group کنترل جدا دارد. صفحات در Side peek، Center peek یا Full page باز می‌شوند؛ چیدمان پیش‌فرض به نوع نما وابسته است. AppFlowy این رفتارها را در چند نما پوشش می‌دهد، اما بعضی layoutهای شخصی هنوز metadata روی Grid هستند، نه قرارداد native Rust/Collab. برای مقایسهٔ قابلیت‌های جاری Notion به [راهنمای viewها و گروه‌بندی](https://www.notion.com/help/views-filters-and-sorts) و [فهرست راهنماهای database view](https://www.notion.com/help/category/database-views/all) رجوع شد.

| View در Notion | وضع AppFlowy در مبنای ممیزی | شکاف باقی‌ماندهٔ شاخص |
|---|---|---|
| Table | Grid دسکتاپ و موبایل، filter/sort، property و عملیات انتخاب ردیف دارد. | ویرایش گروهی و freeze ستون‌ها؛ QA کامل. |
| Board | گروه‌بندی کارت‌ها، تنظیم property و انتخاب چند کارت دارد. | layout و query هنوز در بخش‌هایی Grid-backed است؛ color rules عمومی و QA بازند. |
| Calendar | view تاریخ‌محور، تنظیم هفته و property کارت دارد؛ agenda موبایل از رویدادهای واقعی می‌آید. | Calendar یکپارچهٔ چندمنبعی و conditional color عمومی ندارد؛ چرخهٔ route و دسترسی نیازمند QA است. |
| Timeline | بازهٔ شروع/پایان، مقیاس، جابه‌جایی/تغییر بازه، گروه و رنگ بر اساس property دارد. | مدل بومی database-wide و برخی گروه‌بندی/وابستگی‌ها و QA بازند. |
| List | view فشردهٔ Grid-backed، density، property visibility، بازشدن صفحه، excerpt متن بدنه، کنترل گروه‌های دارای مقدار و انتخاب per-view پیش‌نمایش اولین تصویر سند دارد. این commit رنگ ردیف را از گزینهٔ Select/Multi-select per-view می‌گیرد. | native List و conditional color عمومی با ruleهای چندگانه/انواع property بیشتر هنوز نیستند؛ `DatabasePB.rows` نیز همچنان eager-load است. |
| Gallery | کارت کوچک/متوسط/بزرگ، cover، preview و property visibility دارد. | مدل native و preview کامل بلوک/رسانه و QA بازند. |
| Chart | Bar/Line/Donut/KPI، تا چهار معیار، فیلترهای تودرتو، grouped/stacked Bar و تنظیمات per-view/card دارد. تاریخ روز/ماه/سال جلالی یا میلادی با مدت واقعی bucket روی Bar/Line فاصله‌گذاری می‌شود؛ شکاف داده تا ۲۰۰ bucket اخیر حفظ می‌شود. Bar/Line همچنین property دوم را تا ۵۰ دسته (در صورت overflow، ۴۹ + «سایر») به سری‌ها می‌گستراند؛ تا چهار معیار، یعنی حداکثر ۲۰۰ ترکیب سری پشتیبانی می‌شود. | بازهٔ تاریخ دلخواه، computed properties، stacked area، multi-axis و QA اجرایی بازند. |
| Dashboard | کارت‌های مستقل با منبع view و layout واکنش‌گرا دارد. | filter سراسری و ترکیب کامل چند منبع در یک ویجت هنوز نیست. |
| Feed | preview بلوکی/رسانه و reader و گفت‌وگوی ردیف دارد. | رندر کامل همهٔ بلوک‌ها، پخش/streaming خارجی و بخش‌هایی از Cloud/permission QA بازند. |
| Map | در این checkout پیاده نشده است. | به Location ذخیره‌شده و قرارداد هماهنگ Collab/Rust/Flutter و migration سازگار نیاز دارد؛ value object محلی معادل property یا Map view نیست. Notion آن را به‌عنوان نقشهٔ تعاملی بر پایهٔ place property ارائه می‌کند؛ [راهنمای Map view](https://www.notion.com/help/maps). |
| Forms | فرم‌ساز داخلی متصل به دیتابیس موجود است. | فرم عمومی/انتشاری Notion و قابلیت‌های کامل برندینگ و پاسخ‌دهی هنوز نیستند؛ فرم، layout معمول database view محسوب نشده است. |

وضعیت‌های جزئی‌تر، از جمله pagination، subgroup و native layout، در [کاتالوگ CSV](notion-feature-inventory-326.fa.csv) و [gap register](notion-feature-gap-register.fa.md) باقی می‌مانند. راهنمای Notion نوع‌های layout و تنظیمات per-view را فهرست می‌کند؛ جزئیات و محدودیت هر view نیز در راهنمای [List](https://www.notion.com/help/lists)، [Board](https://www.notion.com/help/boards)، [Table](https://www.notion.com/help/tables)، [Timeline](https://www.notion.com/help/timelines)، [Chart](https://www.notion.com/help/charts) و [Dashboard](https://www.notion.com/help/dashboards) آمده است.

## گام پیاده‌شده: رنگ گزینه برای کارت List

Notion conditional color را per-view نگه می‌دارد و می‌تواند براساس property شرط، پس‌زمینهٔ صفحه را رنگ کند؛ دامنهٔ پشتیبانی اعلام‌شده شامل Table، Calendar، Timeline، List، Board و Feed و propertyهایی مانند Select، Multi-select، Status، Text، Number، Date و Checkbox است. [راهنمای رسمی database properties](https://www.notion.com/help/database-properties).

در AppFlowy مسیر رنگ در Timeline وجود داشت، اما List چنین کنترلی نداشت. List اکنون یک فیلد Select/Multi-select برای رنگ‌کردن ردیف انتخاب می‌کند؛ رنگ همان option از پالت theme موجود می‌آید و به‌صورت tint کم‌رنگ روی surface معنایی اعمال می‌شود. در Multi-select نخستین گزینهٔ انتخاب‌شده رنگ می‌دهد. انتخاب per-view در `ViewPB.extra` ذخیره می‌شود؛ تغییر دادهٔ ردیف یا schema ندارد و ذخیره همچنان از guard قفل/مجوز تنظیمات List عبور می‌کند. در property نامعتبر یا رنگ ناشناخته، ردیف خنثی می‌ماند.

این یک مرحلهٔ محدود از conditional color است، نه معادل کامل Notion: فقط List، فقط Select/Multi-select، یک property برای هر view، بدون ویرایشگر rule، بدون شرط‌های متنی/عددی/تاریخی/checkbox و بدون انتخاب رنگ مستقل از option. اجرای تم روشن/تیره و VoiceOver/TalkBack در این turn QA نشده و باید در صف P04 انجام شود.

## گام‌های بعدی بر اساس وابستگی

1. گسترش conditional color به Board، Calendar و Feed و افزودن rule editor/priority؛ ابتدا باید مدل metadata مشترک و ruleهای محدود و قابل‌اعتبارسنجی تعریف شود.
2. تکمیل subgroup و filterهای تودرتو طبق ردیف‌های CSV؛ هر مسیر باید backend filter/group را حفظ کند و برای metadata ناشناخته fail-safe باشد.
3. برای Map، ابتدا قرارداد Location در upstream Collab/Rust و version/migration لازم است؛ نمایش نقشه پیش از آن نباید mock شود.
4. native layout و pagination واقعی Gallery/List/Timeline نیازمند تغییرهای backend جداگانه است؛ `DatabasePB.rows` و Grid cache هنوز eager هستند.

## بازبینی ۷ دسامبر ۲۰۲۶ — مرز رنگ شرطی وب و نصبی

- **اپ وب، List:** انتخاب یک ستون Select/Multi-select یا Checkbox در هر نما. حالت چک‌باکس تیک‌خورده سبز و بدون تیک زرد است. تنظیم «بدون تیک» به شناسهٔ همان ستون محدود است؛ با تغییر ستون منتقل نمی‌شود. آزمون هدف `47802038968` و آزمون ذخیره و بازخوانی ساختگی `47806734077`.
- **نصبی، List:** گزینهٔ رنگِ تنظیم‌شده در وب خوانده می‌شود و شرط نیز در تنظیم فهرست نصبی قابل انتخاب است؛ دادهٔ خالی یا بارگیری‌نشده خنثی می‌ماند. آزمون هدف `47813376998` برای قانون انتخاب و ذخیره بود، نه خروجی نصب یا نمایش در حساب واقعی.
- **Timeline:** مسیر رنگ براساس ویژگی در `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/timeline_page.dart` دیده شد. شواهد `TimelineBar.tsx` و تنظیمات Timeline در اپ وب، همان رفتار را تأیید نمی‌کند. رنگ ستون‌های Board معادل قاعدهٔ رنگ ردیف نیست. دامنهٔ هم‌ارزی ردیف `Conditional color` همچنان «ناتمام یا فقط بخشی» است. [راهنمای Notion](https://www.notion.com/help/database-properties).


### ۱۳ دسامبر | صفحهٔ تسک وب: پیمایش زیرتسک‌ها و وابستگی‌ها

با فعال‌کردن «نمایش بیشتر» از کنترل دارای فوکوس، فوکوس به نخستین مورد تازه در همان فهرست می‌رود. فقط ردیف‌های نمایان فعلی مجازند؛ نمای داده، روابط و دسترسی تغییر نمی‌کنند. آزمون رندر با ۲۱ زیرتسک نمایان و یک مورد خارج از نما نوشته شد؛ نتیجهٔ CI در انتظار بررسی است. [مرجع زیرتسک Notion](https://www.notion.com/help/tasks-and-dependencies).


### ۱۳ دسامبر | نسخهٔ نصبی: کنترل عمر رابط در انتخاب ویژگی و گزارش فرم

انتخاب‌گر ویژگی فقط یکی از دو پنجرهٔ قبلی را باز می‌کند و انتظار روی همان انتخاب انجام می‌شود. در پیام موفقیت خروجی فرم، همان شرط زنده‌بودن صفحه و نسل درخواست صریح است. رفتار، کنترل مجوز و مسیر ثبت یا خروجی تغییر نکرده؛ نتیجهٔ تحلیل CI و ساخت نصاب هنوز تأیید نشده است.


### ۱۳ دسامبر | نسخهٔ نصبی: پاک‌سازی مقادیر پیش‌فرض رابط سند

سه آرگومان یکسان با پیش‌فرض فعلیِ منوی بلوک، منوی تصویر موبایل و چیدمان پاراگراف RTL حذف شدند. انتظار می‌رود ظاهر و جهت بدون تغییر باشند؛ تحلیل CI و نصاب جدید هنوز تأیید نشده‌اند.


### ۱۳ دسامبر | نسخهٔ نصبی: پاک‌سازی مقادیر پیش‌فرض پخش فید

دو مقدار پیش‌فرض توقف در پس‌زمینه و شروع‌نشدن خودکار در بازگشت از تنظیم ویدئو حذف شده‌اند؛ پیش‌فرض پخش و کپی سرآیند بایت فعلاً همان است. تحلیل CI تازه و رفتار روی دستگاه هنوز تأیید نشده‌اند.


### ۱۳ دسامبر | وب: برچسب فارسی مسئول ناشناس در گروه‌ها

در نماهایی که از قبل بر اساس «شخص» گروه‌بندی می‌شوند، نام نامشخص با برچسب ترجمه‌شده نشان داده می‌شود. نام قابل‌حل، شناسهٔ گروه، داده، دسترسی و نحوۀ تغییر مسئول عوض نشدند. آزمون نام معلوم، نام جایگزین و حالت حل‌نشده به CI وصل شد؛ نتیجه در انتظار بررسی است.

### ۱۳ دسامبر | نسخهٔ نصبی: پیش‌فرض جهت سند و ارتفاع نوار موبایل

در `DocumentAppearanceCubit` دو مقدار صریحِ false از مسیرهای بارگیری و همگام‌سازی جهت حذف شد؛ نگه‌داشتن جهت RTL و مسیر ذخیره دست‌نخورده‌اند. ارتفاع پیش‌فرض ۵۰ نوار موبایل در `EditorPage` تغییر نمی‌کند. این پاک‌سازی بر پایهٔ تحلیل قبلی (۶۰ پیام در macOS/Linux و ۱۱۳ در Windows، بدون نصاب) است؛ CI این تغییر و رفتار روی دستگاه هنوز تأیید نشده‌اند.

### ۱۳ دسامبر | وب: کار با شاخه‌های زیرتسک با صفحه‌کلید

در جدول و فهرست، پس از باز یا بسته‌کردن همهٔ شاخه‌های نمایان، دکمه‌ای که دیگر قابل‌اجرا نیست می‌تواند فوکوس فعلی را نگه دارد ولی دوباره عمل نمی‌کند و در ترتیب Tab بعدی نیست. فیلترها، مجوز، داده و محدودهٔ شاخه‌ها تغییر نکردند. آزمون رندر هر دو نما اضافه شد؛ نتیجه در انتظار CI است. [رفتار زیرتسک در Notion](https://www.notion.com/help/tasks-and-dependencies).

### ۱۳ دسامبر | نسخهٔ نصبی: اعلان مستقیم کتابخانهٔ شناسهٔ موجود

چهار مسیرِ اتوماسیون محلی، داشبورد، اسپرینت و ویژگی ردیف از `uuid` استفاده می‌کنند. همان وابستگی موجود در فهرست مستقیم هم اعلام شد؛ override و نسخهٔ قفل‌شدهٔ 4.5.1 بدون تغییر ماندند. این تغییر نصب بستهٔ تازه یا تغییر رفتار نیست. CI هنوز تأیید نشده.
