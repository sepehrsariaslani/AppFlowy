# نقشهٔ هم‌ترازی DocType فریپ با دیتابیس AppFlowy

## دامنه

هدف، بازآفرینی قابلیت‌های مدل و فرمِ یک DocType در مدل دیتابیس موجود AppFlowy است؛ هدف نصب Frappe/ERPNext یا اجرای کنترلرهای پایتون Frappe نیست. در Frappe، DocType هم metadata مدل و هم تعریف فرم است؛ ویژگی‌ها شامل نوع و گزینهٔ فیلد، ترتیب و چیدمان، naming، جدول فرزند، اعتبارسنجی/شرط‌های نمایشی، سطح دسترسی نقش و فیلد، و گردش‌کار هستند. نگاشت باید از مدل موجود Database/DatabaseView، ردیف Yjs و مجوز سرویس استفاده کند و هر مورد بدون پشتیبانی سرور را تا پیاده‌سازی واقعی ناقص علامت بزند.

منابع رسمی: [Understanding DocTypes](https://docs.frappe.io/framework/user/en/basics/doctypes)، [Field Types](https://docs.frappe.io/framework/user/en/basics/doctypes/fieldtypes)، [DocField](https://docs.frappe.io/framework/user/en/basics/doctypes/docfield)، [Child / Table DocType](https://docs.frappe.io/framework/user/en/basics/doctypes/child-doctype)، [Naming](https://docs.frappe.io/framework/user/en/basics/doctypes/naming)، [Users and Permissions](https://docs.frappe.io/framework/user/en/basics/users-and-permissions) و [DocType Layout](https://docs.frappe.io/framework/doctypes/doctype-layout).

## وضعیت انتشار

- گام نخست در commit محلی `d42a32f5d34` ساخته شد. release فعال وب `/srv/hambaft/web-release-frappe-doctype-20261209` است؛ release قبلی `/srv/hambaft/web-release-native-subtable-20261209-r2` و نسخهٔ قبلی `hambaft.stage.yml` برای بازگشت نگه داشته شده‌اند.
- `nginx -t` موفق بود. روی `https://app.hambaft.ir` مسیرهای `/`، `/login`، `/api/server-info` و سه دارایی اصلی index پاسخ ۲۰۰ دادند و runtime config درست بود. Playwright به‌دلیل نبود Chromium نصب‌شده قابل اجرا نبود؛ دریافت مرورگر با پاسخ ۴۰۳ منطقه‌ای از میزبان رسمی برگشت. ورود مرورگری یا فضای کاری واقعی انجام نشده است.
- در زیرجدول تازه، Relation کالا، تعداد و قیمت واحد موجود است. Relation مستقیم قبلی حذف نشده، ولی مقدارهایش هنوز به ردیف‌های جدول فرزند مهاجرت نمی‌شوند. این انتشار فقط گام اول است، نه پیاده‌سازی کامل DocType.
- گام بعدی مهاجرت Relationهای قدیمی در release `/srv/hambaft/web-release-line-items-migration-20261211` منتشر شد. هر پیوند قدیمی یک ردیف مستقل در دیتابیس فرزند می‌سازد؛ ردیف فرزند Relation یک‌کالایی، تعداد و قیمت واحد خودش را دارد و ردیف فاکتور به ردیف فرزند Relation می‌شود. شناسه‌های قطعی مانع ردیف تکراری در retry می‌شوند؛ سلول Relation قدیمی تا پایان ایجاد و پیوند موفق حفظ و سپس فقط از نمایش پنهان می‌شود. آزمون هدف ۷/۷ و smoke عمومی موفق‌اند؛ فضای کاری واقعی و ذخیره/بازخوانی Cloud بررسی نشده‌اند، پس تکمیل چندکلاینت باز است. Release قبلی `/srv/hambaft/web-release-line-items-direct-20261210` و backup تنظیم Compose در دسترس‌اند.
- در گام چیدمان ۲۰۲۶-۱۲-۱۲، ترتیب ویژگی‌های داخل هر زبانهٔ ردیف قابل‌ویرایش و در renderer رعایت می‌شود؛ ترتیب سراسری Database دست‌نخورده می‌ماند و drag subset خاموش است. آزمون هدف ۱۵/۱۵، ESLint هدفمند و build Vite با ۱۰٬۳۱۴ ماژول و خروجی ۴۷ MiB موفق‌اند. type-check کامل شکست خورد و type-check محدود ۵۶ diagnostic در وابستگی‌های دیگر داشت، بدون خطای مستقیم در سه فایل تغییرکرده. نسخهٔ `/srv/hambaft/web-release-row-tab-order-20261212` منتشر شد؛ Compose و `nginx -t` موفق‌اند و مسیرهای `/`، `/login`، `/api/server-info` به‌همراه JS/CSS و bundleهای fa/en و Database با release تطبیق بایت‌به‌بایت دارند. QA با workspace واقعی و ذخیره/بازخوانی Cloud همچنان باز است.
- در گام توضیحات ویژگی ۲۰۲۶-۱۲-۱۲، `description` در metadata همان فیلد Yjs ویرایش می‌شود؛ منوی ویژگی آن را تنظیم می‌کند، tooltip جزئیات ردیف نشان می‌دهد، duplicate حفظش می‌کند و undo/redo پشتیبانی دارد. CreatedBy/LastEditedBy توضیح‌پذیرند ولی type switch ندارند. ترجمهٔ fa/en و آزمون‌های تاریخچه/منو افزوده شدند؛ آزمون‌ها ۹/۹ و ۳/۳ و ESLint، JSON و `git diff --check` موفق‌اند. Vite 6.4.2 با ۱۰٬۳۱۵ ماژول در ۷:۰۹، خروجی ۴۷ MiB ساخت؛ هشدارهای Browserslist، Tailwind، import پویای مشترک و chunkهای بزرگ باقی‌اند. release فعال `/srv/hambaft/web-release-doctype-field-description-20261212-r2` است و commit `0717695895c` برای جلوگیری از رندر تکراری زیرجدول را هم دربر می‌گیرد؛ release قبلی و backup تنظیمات Compose حفظ شده‌اند. Compose و `nginx -t` موفق، مسیرهای عمومی سه‌گانه ۲۰۰ و assetهای index و فارسی با release byte-identical هستند. QA واردشده و round-trip واقعی Cloud تأیید نشده است.
- قرارداد native در `flowy-database2` یک `raw_field_type` افزایشی با شمارهٔ protobuf ۸ دارد؛ enum قدیمی `field_type` و migration ذخیره‌سازی Collab دست‌نخورده‌اند. برای شناسهٔ پشتیبانی‌نشده، خروجی native ID خام را می‌دهد و type option پیش‌فرض RichText نمی‌سازد. Dart binding با `protoc_plugin 21.1.2` تولید شد؛ آزمون موقت Dart شناسهٔ ۱۵ و marker Relation را round-trip کرد. در Flutter، نوع خام با enum محلی سنجیده می‌شود: جدول و کارت به‌جای رندر جعلی RichText پیام محدودیت نشان می‌دهند و انتخاب نوع/ویرایش type option برای نوع ناشناخته بسته است. آزمون واحد تشخیص IDهای پشتیبانی‌شده و ناشناخته اضافه شد، اما Flutter/Dart در این میزبان نصب نیست و آزمون/تحلیل اجرا نشد. آزمون دائمی DTO در Rust افزوده شده، اما اجرای قبلی cargo پیش از تست متوقف شد؛ نتیجهٔ Rust test باز است. خروجی‌های protobuf تولیدشده در این مخزن محلی و ignoreشده‌اند و هنگام build با feature `dart` دوباره تولید می‌شوند. QA Cloud/چندکلاینت باز است.

## ماتریس نگاشت و وضعیت

| قابلیت Frappe | نزدیک‌ترین قابلیت موجود | وضعیت و شرط تکمیل |
| --- | --- | --- |
| Data، Int/Float/Currency، Check، Date/Time، Select، Link/Dynamic Link، Table و Table MultiSelect، Attachment و انواع محتوایی/نمایشی | `FieldType`، type options، cell renderer و Relation | ناقص: Frappe بیش از ۳۰ نوع دارد؛ Data می‌تواند اعتبارسنجی Name/Email/Phone/URL داشته باشد و نوع‌های meta مانند Section/Column/Tab Break داده ذخیره نمی‌کنند. وب شناسه‌های ۰–۱۹ دارد؛ enumهای عملیاتی Collab و Rust `flowy-database2` در checkout جاری هر دو ۰–۱۴ هستند، درحالی‌که `Field.field_type` و کلیدهای type option در Yjs Collab عدد خام‌اند. `FieldPB::new` اکنون شناسهٔ خام را در `raw_field_type` حفظ می‌کند و type option پیش‌فرض RichText برای شناسهٔ ناشناخته نمی‌سازد؛ enum قبلی هنوز fallback RichText دارد و UI native renderer این نوع‌ها را اجرا نمی‌کند. محافظ نوشتن native برای IDهای خارج از ۰–۱۴ در مسیر سلول، مقدار اولیهٔ ردیف، پاک‌کردن، حذف/تکثیر فیلد، تغییر نوع/type option، bulk update و automation محلی اضافه شده است؛ این محافظ به‌معنی پشتیبانی نوع تازه نیست. Formula/Rollup نصب‌شده در `ViewPB.extra` با فیلد RichText پشتیبان پیاده شده‌اند و migration جدا می‌خواهند. Number format وب نمایش ارز و درصد دارد، اما semantics جداگانهٔ Currency/Percent در Frappe نیست. Date مستقل، Dynamic Link، Barcode، Signature، Geolocation، Duration، JSON، Password و اعتبارسنجی سمت سرور نگاشت کامل ندارند. |
| Label، default، description، mandatory، unique، depends-on و read-only شرطی | metadata فیلد و editorهای ویژگی | description اکنون در Yjs metadata قابل‌ویرایش است، با duplicate کپی و در جزئیات ردیف tooltip می‌شود؛ این هنوز قواعد اعتبارسنجی نیست. required/unique/depends-on/read-only شرطی ناقص‌اند و enforcement معتبر سمت سرور و چندکلاینت لازم است. |
| Section/Column/Tab break و چند Form Layout ارث‌بری‌شونده/شرطی | layout صفحهٔ ردیف، تب‌های قابل‌ویرایش و DatabaseView | جزئی: گروه و زبانهٔ ردیف موجود است و ترتیب ویژگی در هر گروه تنظیم می‌شود؛ چیدمان چندگانهٔ نوع‌محور، شرط فعال‌سازی layout، ارث‌بری و Tab/Section/Column break هم‌ارزی کامل ندارند. |
| Child / Table با `parent`, `parenttype`, `parentfield`, `idx` | دیتابیس فرزند معمولی + ردیف‌های مستقل + Relation به والد/کالا | جزئی و منتشرشده: ساخت ردیف مستقل، Relation کالا، تعداد/قیمت، ترتیب ستون و مهاجرت retry-safe Relationهای قدیمی پیاده‌سازی شده‌اند. مهاجرت از مسیر `createCloudRow` و کنترل نوشتن موجود استفاده می‌کند. QA حساب واقعی، ذخیره/بازخوانی Cloud، دو کاربر هم‌زمان، حذف/ویرایش ردیف فرزند و پاک‌سازی ردیف orphan هنوز باز است؛ بنابراین هنوز هم‌ارزی کامل `parentfield/idx` و پذیرش چندکاربر تأیید نشده است. |
| naming: مقدار کاربر، خودافزایشی، سری، فیلد/عبارت/UUID و naming rules | عنوان ردیف و شناسهٔ تولیدشده | ناقص: تولید شناسهٔ تجاری، یکتایی و قفل/تراکنش باید مرجع سرور داشته باشد. |
| Role Permission Manager، مجوز CRUD/submit/cancel/amend/share/report/export/import، مالکیت، User Permissions و permission level فیلد | ACL فضای‌کار/نما، مجوز ردیف و قفل | جزئی و متفاوت: مجوز AppFlowy باید حفظ شود؛ ماتریس role-action و سطح دسترسی فیلد در UI وب کافی نیست و به قرارداد و enforcement سرور/Rust نیاز دارد. |
| Workflow با state، action، انتقال مجاز و شروط | وضعیت‌های انتخابی، فیلتر و Timeline | ناقص: مقدار Select یا فیلتر، گردش‌کار نیست. transition باید سمت سرور مجازسنجی شود، تاریخچهٔ وضعیت و مجوز submit/cancel داشته باشد. |
| Controller hooks / Python و virtual DocType | سرویس‌های موجود AppFlowy | خارج از این نگاشت مستقیم: اجرای Python دلخواه یا اتصال virtual به منبع دلخواه بدون runtime و مجوز سرور ساخته نمی‌شود. |

## مراحل اجرایی

### گام ۱ — زیرجدول ردیف کالا

- از مدل واقعی Database و DatabaseView استفاده شود؛ برای هر سطر والد، پیوند Relation فقط به ردیف‌های فرزند همان والد محدود بماند.
- هر سطر فرزند باید مستقل باشد و Relation کالای خودش، تعداد و قیمت واحد را نگه دارد. دیتابیس تازه بدون ردیف نمونه ساخته می‌شود.
- دسترسی خواندن کالا و دسترسی نوشتن جدول فرزند از metadata معتبر سرویس بررسی شود؛ ACL یا قفل دور زده نشود.
- schema، ساخت ردیف، Relation کالا، ترتیب و retry idempotent پیاده‌سازی و روی وب منتشر شده‌اند؛ suite هدفمند ۷/۷ است. برای پذیرش گام، QA واردشدهٔ create/edit/reload، مجوز واقعی و Cloud و تعارض هم‌زمان هنوز اجرا شود. parity DocType کامل نمی‌شود.

### گام ۲ — سازندهٔ schema و چیدمان

- کاتالوگ Frappe با منبع رسمی Field Types مرور شد. قرارداد `raw_field_type` با شمارهٔ ۸ به `FieldPB` افزوده شد؛ binding Flutter تولید شد و آزمون موقت Dart شناسهٔ خام و marker Relation را round-trip کرد، بی‌آنکه enum قدیمی تغییر کند. Flutter اکنون شناسه را برای جلوگیری از نمایش RichText ساختگی مصرف می‌کند و ویرایش type option را برای شناسهٔ ناشناخته می‌بندد؛ آزمون واحد اضافه شده، ولی به‌دلیل نبود Flutter/Dart در میزبان هنوز اجرا نشده است. آزمون Rust دائمی افزوده شده اما هنوز به اجرا نرسیده؛ Collab Cloud و چندکلاینت نیز QA نشده‌اند. گام بعد اجرای آزمون Rust و QA پروتکل؛ سپس هر نوع به‌صورت جدا با storage، renderer، فیلتر/مرتب‌سازی، localization و مجوزها پیاده و آزموده شود.
- ترتیب، گروه، زبانه، visibility، default و تنظیمات نوع در همان Database/DatabaseView ذخیره شوند.
- پیاده‌سازی هر نوع جدید به renderer سلول، فرم ردیف، جست‌وجو/فیلتر/مرتب‌سازی، خروجی و fa/en نیاز دارد.

### گام ۳ — اعتبارسنجی و naming

- قرارداد نسخه‌دار برای قواعدی مثل required، unique، read-only/depends-on و naming تعریف شود.
- قواعد هنگام نوشتن و submit در سرور enforce شوند؛ رفتار آفلاین/تعارض چندکلاینتی مشخص و آزموده شود.
- پیام خطا و شرح فیلد به ترجمهٔ فارسی/انگلیسی نیاز دارند.

### گام ۴ — مجوز و گردش‌کار

- ماتریس role/action و permission level فقط پس از افزودن بررسی سمت سرور/Rust و پوشش API ساخته شود.
- state machine، انتقال مجاز، کنشگر، تاریخچه و شرط‌های transition در API امن تعریف شود.
- آزمون با نقش‌های کم‌دسترسی، قفل، دسترسی مستقیم API و رقابت هم‌زمان ضروری است؛ حساب Administrator به‌تنهایی معیار پذیرش نیست.

## معیار پذیرش سراسری

هر گام باید داده را بدون حذف یا کپی پنهان نگه دارد، در ذخیره/بارگیری دوباره و چندکلاینت پایدار بماند، ACL و قفل را در سرور رعایت کند، در فارسی/RTL و تم روشن/تاریک کار کند، کلیدهای fa/en داشته باشد، آزمون رفتار واقعی و build تولیدی بگذراند، و فایل‌های این سند، `notion-execution-plan.fa.md` و `notion-feature-parity-roadmap.fa.md` همراه همان commit به‌روز شوند. ساخت UI یا آزمون mock به‌تنهایی تکمیل قابلیت محسوب نمی‌شود.
