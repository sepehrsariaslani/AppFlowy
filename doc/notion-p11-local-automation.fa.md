# P11 — اجرای دستی محدود اتوماسیون محلی

مبنای شاخه: `18ffb3d901e117c66fb5314b323e628467846e20`. فقط local workspace؛ اجرای خودکار، Cloud و اتصال خارجی فعال نشده‌اند.

- قرارداد نسخهٔ ۱، شناسهٔ UUID اجرا، مالک، workspace، دیتابیس، view و ردیف؛ trigger دستی، شرط Checkbox برابر مقدار و action تعیین مقدار Checkbox. دادهٔ ناشناخته، نسخهٔ نامعتبر، فیلد یا شناسهٔ نامعتبر و تعریف غیرفعال رد می‌شوند.
- مسیر native از event به DatabaseManager و DatabaseEditor می‌رسد. provider و workspace واقعی باید محلی باشند؛ owner، workspace، root و ancestry قابل مشاهدهٔ folder، قفل target/ancestor، اتصال view به database و عضویت row دوباره کنترل می‌شوند. شرط و عمل تحت write lock دیتابیس است؛ تغییر مقدار تکراری no-op و شرط برقرارنباشد skipped. فیلدها باید واقعاً Checkbox باشند. شرط خالی مانند Checkbox موجود برنامه unchecked است. readback در editor باز، اثبات flush پایدار Collab نیست.
- journal محلی نسخه‌دار در storage برنامه، به تفکیک owner/workspace/database/view/row، بدون نام، token، متن یا دادهٔ خام سلول است؛ تعریف bool و شناسه‌ها ذخیره می‌شوند. create_new و sync پیش از dispatch؛ نتیجهٔ terminal جداگانه، claim ناقص uncertain، duplicate بدون dispatch. قطع برق، crash چندپردازه، تغییر هم‌زمان workspace/قفل مستقل folder، و حذف journal توسط مالک OS همچنان باید در QA بررسی شوند. سقف ۵۰۰ run در هر row؛ حذف خودکار claim انجام نمی‌شود. نتیجهٔ Accepted فقط readback native است؛ خطای ثبت terminal نتیجهٔ unknown می‌دهد. خطاهای قبل از احراز دسترسی در history ذخیره نمی‌شوند.
- لغو پیش از ارسال ممکن است؛ عمل یک ردیف پس از dispatch rollback ندارد. retry خودکار، event delivery پایدار، scheduler، چند action و secret store نداریم. API سرور و web فعال نیستند. backend Cloud موجود legacy است و به قرارداد ACL و transactional queue/atomic write در deployment فعال نیاز دارد. 
- پنج تست واحد Rust برای schema، شرط، duplicate پس از reopen، claim هم‌زمان و رکورد خراب اضافه شد. اجرای تست، codegen، build، QA چندپلتفرم یا استقرار انجام نشده است. دستور پیشنهادی: `cd frontend/rust-lib && cargo test -p flowy-database2 automation::tests --lib`؛ سپس codegen پروتوباف/dispatch طبق روال پروژه و تست integration native و Flutter. این بسته partial است.

## رابط Flutter

- دکمهٔ اتوماسیون دستی در جزئیات ردیف دسکتاپ و موبایل؛ فقط حساب محلی. از `showDatabaseFeatureDialog` و theme مشترک و کلیدهای fa/en-US استفاده می‌شود. در builder محرک فقط دستی است؛ انتخاب Checkbox شرط و مقصد و تأیید صریح الزامی است. کلید run در طول همان dialog ثابت است، ارسال دوباره در همان dialog بسته می‌شود؛ لغو در preflight قبل از dispatch ممکن است. پس از dispatch نتیجه نامشخص بدون retry و بدون rollback خودکار گزارش می‌شود. تاریخچهٔ native همان row با آخرین ۲۰ وضعیت و زمان محلی، تاریخ جلالی برای fa، نمایش داده می‌شود. سازندهٔ rule قابل ذخیره و اجرای مجدد/trigger property نیست.
- اصلاح guard عضویت ردیف قبل از claim و قبل از برگرداندن duplicate و notification حتی هنگام readback نامشخص. نوع فیلد در native، قفل/مجوز تازه و انتخاب در UI دوباره کنترل می‌شوند. هم‌زمانی قفل folder و تغییر workspace با mutation هنوز تراکنش یکپارچه نیست و نیاز به تست دارد. در کار با دادهٔ واقعی قبل از merge آزمون لازم است.
- codegen جدید برای `DatabaseEventRunLocalAutomation` و `DatabaseEventListLocalAutomationRuns` و protobuf لازم است. تست‌ها، analyzer، Flutter/Rust build، UI QA، crash/power loss و Cloud/web اجرا یا تأیید نشده‌اند. این شاخه merge-ready اعلام نمی‌شود؛ قابلیت‌ها partial هستند.

## ادامهٔ موتور native

- قرارداد v2 با ۱ تا ۸ شرط و ۱ تا ۸ action Checkbox، AND/OR و رد فیلد تکراری؛ v1 journal همچنان خوانده می‌شود. تمام مراحل روی snapshot پیش از تغییر اعتبارسنجی می‌شوند؛ یک update_row و readback همهٔ targetها، نه اثبات flush یا atomicity پایدار Collab.
- `automation_rules.rs`: تعریف دستی با UUID، نام، owner/workspace/database/view/row و revision، ذخیرهٔ append-only، ایجاد غیرفعال، enable جدا از ویرایش، CAS، رد آخرین revision خراب بدون fallback؛ سقف ۵۰ تعریف در هر row، ۲۰۰ revision و رزرو آخرین revision برای disable. قفل manager فقط در یک process؛ هماهنگی بین process مستقل و power-loss باز است.
- eventهای ۷۷ تا ۷۹ save/list/run saved؛ فقط latest revision فعال با scope و schema معتبر اجرا می‌شود. source_rule_id/revision در journal و پاسخ، replay با همان id و payload متفاوت رد می‌شود. شش تست جدید schema/claim conflict و rule store افزوده شد؛ تست، codegen، build، runtime/QA اجرا نشده. UI قواعد ذخیره‌شده و محرک واقعی property، scheduler، Cloud/Web و integration هنوز باز هستند.

## رابط قواعد ذخیره‌شده و چندمرحله‌ای

- همان دیالوگ desktop/mobile: فهرست قواعد، تعریف جدید، نام و revision، save as disabled، enable/disable جدا، تشخیص ویرایش ذخیره‌نشده، ۸ شرط و ۸ action Checkbox، AND/OR، خطای property حذف‌شده/تکراری، run دقیق latest revision از native، نمایش provenance در تاریخچه با fa/en و تاریخ جلالی. لغو پیش از dispatch با پرچم صریح حتی هنگام خروج route؛ save نامشخص fail-closed تا بازکردن مجدد. هیچ trigger زمان‌بندی یا خارجی به UI فعال اضافه نشده است.
- بررسی compile/codegen و QA چندمرحله‌ای، persistence/lock race و چند process باقی است. دستور تست: `cd frontend/rust-lib && cargo test -p flowy-database2 --lib automation` و پس از codegen تست Flutter. این مرحله partial است.

## محرک مستقیم Checkbox

- trigger نسخه‌دار `checkbox_changed` با field ID و مقدار مقصد؛ فقط قواعد ذخیره‌شده و فعال. رویداد UpdateCell مستقیم با Yes/No در native و local scope، در صورت وجود rule مرتبط به مسیر before/after زیر database lock می‌رود. no-op/تغییر به مقدار دیگر یا readback نامشخص trigger نمی‌سازد. اجرای action مسیر مستقیم را فراخوانی نمی‌کند؛ cascade/loop ندارد. قواعد مطابق ترتیب پایدار نام و UUID اجرا می‌شوند؛ شرط هر rule دادهٔ پس از rule قبلی را می‌بیند. claim هر اجرا پیش از action؛ failure در rule نتیجهٔ موفق ویرایش کاربر را rollback یا retry نمی‌کند.
- این foreground trigger وابسته به event مستقیم Flutter است؛ sync/remote، bulk، import، clear، row create و زمان‌بندی پوشش ندارند. crash بین write و claim یا خطای خواندن rule می‌تواند رویداد را از دست بدهد؛ event outbox تراکنشی و server ACL موجود نیستند. خطای lookup فقط log غیرحساس؛ history برای claimهای ساخته‌شده. قفل manager process-local، race مستقل قفل folder و تغییر workspace هنوز نیازمند QA. از await folder lock زیر write lock دیتابیس اجتناب شد. تست trigger matching اضافه شد اما اجرا نشده؛ UI و codegen در این commit بازند.

## UI محرک مستقیم

- انتخاب trigger دستی یا تغییر مستقیم Checkbox با field/value، تأیید مستقل فعال‌سازی خودکار، عدم اجرای دستی rule خودکار، امکان disable و توضیح محدودیت foreground در UI مشترک desktop/mobile؛ fa/en. شناسه و revision تاریخی به‌جای نام فعلی rule در history نمایش داده می‌شود. codegen، تست و QA اجرا نشده‌اند؛ trigger پایدار server/outbox و سایر eventها، scheduler، Cloud/Web و integration بازند.

## رگرسیون مسیر واقعی و محدودیت history

- `tests/database/automation_test.rs`: سه سناریوی native EventBuilder برای AND/OR و چند action و readback، invalid target بدون تغییر، replay و payload conflict؛ تعریف غیرفعال/فعال و trigger واقعی/no-op/disable و provenance و stale CAS؛ scope owner غلط و view lock. تست‌ها هنوز اجرا نشده‌اند. برای اجرا: `cd frontend/rust-lib && cargo test -p flowy-database2 --test main automation_`؛ تست واحد `cargo test -p flowy-database2 --lib automation`. Flutter/Rust/codegen در محیط این نوبت نصب نبودند. محدودیت history در UI روشن است و disable در سقف history مجاز می‌ماند؛ شمارش directory ناقص rule store اصلاح شد. هیچ ادعای QA یا parity کامل نیست.

## شرط اختیاری صریح

- ۳ دسامبر — P11.01/02: حالت صریح بدون شرط اضافی (kind: always) در تعریف v2، قواعد ذخیره‌شده و builder مشترک Flutter اضافه شد. شرط تهی، ترکیب Always با شرط دیگر و OR با Always رد می‌شوند؛ مجوز، journal، تأیید فعال‌سازی، اعتبارسنجی هدف و عدم recursion حفظ شدند. دو آزمون واحد و یک آزمون EventBuilder افزوده شد؛ تست، codegen، build و QA اجرا نشده‌اند. نسخه‌های قدیمی شرط جدید را نمی‌خوانند (fail-closed). scheduler، outbox، server ACL و Web همچنان بازند. [جزئیات](notion-p11-local-automation.fa.md).

- انتخاب بدون شرط اضافی در UI به یک شرط `{"kind":"always"}` و mode `all` تبدیل می‌شود؛ لیست تهی یا نوع ناشناخته معادل آن نیست. مسیر native واقعی دستی و direct edit از همان preflight و journal استفاده می‌کند. قرارداد v1 اجرای دستی تغییر نکرده است. فایل‌های تغییرکرده: automation.rs، automation_rules.rs، manager.rs، database_editor.rs، automation_test.rs، local_automation_dialog.dart و ترجمه‌های fa/en-US. بررسی ایستای anchor و JSON و تعداد خطوط CSV انجام شد؛ compile و اجرای تست در این مسیر انجام نشد. قدم بعد: outbox پایدار با مجوز تازه و زمان‌بندی server پس از بررسی deployment.

## محرک‌های تغییر متن و هر تغییر Checkbox

- ۳ دسامبر — P11.01/02: دو محرک native جدید، تغییر واقعی متن RichText و هر دو جهت تغییر Checkbox، در مسیر مستقیم UpdateCell و builder مشترک Flutter اضافه شدند. before/readback تحت write lock؛ no-op، فیلد نامعتبر، enable بدون نوع صحیح و dispatch دستی rule خودکار رد می‌شوند؛ متن سلول وارد تعریف یا journal نمی‌شود. یک تست واحد و یک integration EventBuilder اضافه شد؛ تست، codegen، build و QA اجرا نشده‌اند. محدود به ردیف/نمای محلی و برنامهٔ باز؛ outbox، scheduler، Cloud/Web و اکشن‌های دیگر بازند. [جزئیات](notion-p11-local-automation.fa.md).

- `text_changed` فقط field ID را ذخیره می‌کند؛ متن قدیم/جدید در حافظهٔ editor برای مقایسهٔ before/after است و نه در journal. `checkbox_toggled` فقط تغییر واقعی در هر دو جهت را می‌پذیرد. قواعد قبلی `checkbox_changed` بدون مهاجرت حفظ شدند؛ کلاینت قدیمی variant جدید را نمی‌خواند و fail-closed است. عملیات هنوز Checkbox است؛ زمان‌بندی و تضمین تحویل پایدار ارائه نشده‌اند. قدم بعد: طراحی scope سطح دیتابیس و outbox تراکنشی با storage/ACL تأییدشده؛ سپس scheduler. بررسی ایستای anchor و JSON و شمار خطوط CSV انجام شد؛ compile/QA باز است.

## شرط و عملیات متن

- ۳ دسامبر — P11.01/03: شرط خالی/غیرخالی بودن RichText و عمل تعیین/پاک‌کردن متن ثابت در همان ردیف، همراه Checkbox و AND/OR، در Rust و Flutter desktop/mobile پیاده شد. مقصدها پیش از هر write اعتبارسنجی می‌شوند؛ readback، no-op و journal replay حفظ شده‌اند. متن تنظیم‌شده (نه snapshot سلول) به‌صورت محلی در rule و claim ذخیره می‌شود؛ UI هشدار عدم ورود secret و سقف ۲۵۶ بایت UTF-8 دارد. یک تست واحد و یک integration واقعی افزوده شدند؛ تست/build/codegen/QA اجرا نشده‌اند. scope دیتابیس، scheduler، outbox، Cloud/Web و integration بازند. [جزئیات](notion-p11-local-automation.fa.md).

- `text_is_empty` با رشتهٔ خالی دقیق تطبیق دارد؛ فاصلهٔ سفید خالی نیست. `set_text` مقدار literal محدود به ۲۵۶ بایت UTF-8 و بدون control غیر از newline/tab است؛ مقدار خالی پاک‌کردن صریح است. مقدارهای ثابت کاربر در rule/journal محلی به‌شکل plaintext ذخیره می‌شوند، ولی متن قبلی یا متن محرک در history ذخیره نمی‌شود. نسخهٔ ۱ دستی فقط Checkbox می‌ماند و کلاینت قدیمی variant تازه را fail-closed رد می‌کند. بررسی ایستای anchor، JSON و شمار خطوط CSV انجام شد. تست‌ها اجرا نشده‌اند؛ گام بعد: scope سطح دیتابیس و outbox تراکنشی یا پشتیبانی امن Select/Number/Date.

- ۳ دسامبر — P11.01/03: مقایسهٔ Number با شش عملگر و تعیین عدد ثابت از مسیر native EventBuilder، Decimal دقیق و سقف ۱۸ رقم، کنترل نوع و رد قالب‌بندی نامطمئن پیش از write و readback اضافه شد. UI هنوز این variant را نمی‌سازد؛ یک تست واحد و یک integration افزوده شده و اجرا نشده‌اند. سایر انواع، scope دیتابیس، outbox، scheduler و Cloud/Web بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/03: UI مشترک desktop/mobile برای NumberCompare و SetNumber به موتور native کامیت bd288728 وصل شد؛ شش عملگر، نرمال‌سازی رقم فارسی/عربی و ممیز فارسی، اعتبارسنجی نوع، سقف ۱۸ رقم و ترجمه fa/en. فرمت‌های عددی که roundtrip دقیق ندارند fail-closed هستند. تست/build/codegen/QA اجرا نشده‌اند؛ scope دیتابیس، outbox، scheduler، Cloud/Web و سایر نوع‌ها بازند. [جزئیات](notion-p11-local-automation.fa.md).

- `number_compare` و `set_number` از Decimal و native number handler استفاده می‌کنند؛ قبل از تغییر هر سلول، مقدار تولیدشده باید دقیقاً با decimal ورودی برابر باشد. مقایسه روی raw NumberCellData بدون تبدیل floating point است. قالب‌های درصد/ارز یا دادهٔ قدیمی که raw را غیرقابل‌تفسیر یا گرد می‌کنند فعلاً رد می‌شوند. مقدار ثابت در journal محلی ذخیره می‌شود. محرک Number یا clear عدد اضافه نشده؛ قدم بعد Select و Date با اعتبارسنجی گزینه/تاریخ و scope دیتابیس. فقط بررسی ایستای anchor و JSON/CSV انجام شد.

- ۳ دسامبر — P11: اصلاح خطای تولید patch رابط Number در کامیت d0d1090؛ رشتهٔ regex به‌علت تفسیر replacement و بخش تکراری فایل اصلاح شدند. بررسی ایستای یکتایی کلاس‌ها و validator انجام شد؛ analyzer و build و تست اجرا نشده‌اند.
