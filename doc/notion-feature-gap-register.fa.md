# فهرست کامل تفاوت‌های قابلیت‌های Notion و AppFlowy شخصی

### ۲۰۲۶-۱۲-۱۲ | اپ وب: بازکردن ردیف از پیش‌نمایش گروه پنهان

- هر ردیف در پیش‌نمایش گروه پنهان برد، دکمهٔ مستقل «بازکردن ردیف» با نام همان ردیف دارد. کلیک روی عنوان باقی ماند؛ دکمهٔ آیکون به‌جای بازکردن ردیف، عمل خودش را انجام می‌دهد. مسیر ناوبری موجود، ترتیب گروه، نمایش/پنهان‌کردن و داده‌ها تغییر نکردند. [مبنای مقایسه: راهنمای برد Notion](https://www.notion.com/help/boards).
- پوشش رندر `HiddenItemMenu.test.tsx` برای انتخاب ردیف دقیق، استقلال آیکون و نبود مسیر ناوبری به CI اضافه شد. نتیجهٔ اجرای تازه، ناوبری واقعی مرورگر و استقرار هنوز تأیید نشده‌اند.

## ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: پاک‌سازی تحلیل ایستا در جدول و برد

- بازکردن پنجرهٔ ردیف جدول همچنان بدون انتظار برای بستن پنجره است؛ این قصد در کد صریح شد. وضعیت آیکون فیلتر با همان شرط غیرخالی سنجیده می‌شود و پنل تنظیمات برد کلید استاندارد Flutter می‌پذیرد. رفتار، چیدمان، مجوز و داده عوض نشده‌اند. [تحلیل قبلی](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/49024109448): مک/لینوکس ۸۵ و ویندوز ۱۳۸ پیام اطلاع‌رسانی؛ فایل نصب نداشت. نتیجهٔ اجرای تازه و دستگاه هنوز تأیید نشده‌اند.

## ۲۰۲۶-۱۲-۱۲ | اپ وب: بازکردن پیش‌نمایش گروه پنهان برد با صفحه‌کلید

- نام گروه پنهان و شمار کارها حالا کنترل واقعی با نام خواندنی برای بازکردن پیش‌نمایش دارند. دکمهٔ نمایان/پنهان جداست و با فوکوس دیده می‌شود؛ بازکردن پیش‌نمایش تنظیم نمایش گروه را تغییر نمی‌دهد. مسیر جابه‌جایی، مجوز و ردیف‌های خود پنجره تغییر نکرده‌اند. آزمون رندر در CI وب اضافه شد؛ نتیجه و پیمایش مرورگر واقعی هنوز تأیید نشده‌اند.

## ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: بررسی باز بودن داشبورد بعد از انتخاب منبع

- اگر داشبورد در زمان بررسی منبع بسته شود، پیام انتخاب نمای دیگر ظاهر نمی‌شود. اگر داشبورد بعد از انتخاب منبع کارت بسته شود، پنجرهٔ تأیید باز نمی‌شود. اعتبارسنجی دسترسی و نمای منبع، ساخت و ذخیرهٔ کارت دست‌نخورده‌اند. [تحلیل قبلی](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/49017989040): مک/لینوکس ۸۷ و ویندوز ۱۴۰ پیام اطلاع‌رسانی؛ فایل نصب نداشت. اجرای تازه و آزمون دستگاه هنوز تأیید نشده‌اند.

## ۲۰۲۶-۱۲-۱۲ | سایت فروش: تفاوت شمار منوی زیرگروه و کارت‌های نمایان

- راهنمای فارسی برد توضیح می‌دهد که عدد منوی رفتن به زیرگروه، کارهای یکتا را حتی برای بخش بسته می‌شمارد؛ یک کار در دو ستون دو بار شمرده نمی‌شود. شاهد رفتار اپ وب [آزمون برد](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48992321205) است. آزمون مرورگر ۳۹۰ پیکسل راهنمای فروش به‌روز شد؛ نتیجهٔ تازه هنوز تأیید نشده. اپ، قیمت، خرید و نسخهٔ زنده تغییری نکرده‌اند.

## ۲۰۲۶-۱۲-۱۲ | اپ وب: دسترسی صفحه‌کلید به اقدام‌های کارت برد

- نوار ویرایش و اقدام‌های کارت در برد با رسیدن فوکوس ظاهر می‌شود و تا زمانی که فوکوس داخل همان کارت است باقی می‌ماند. دکمه‌های آیکونی برچسب فارسی و انگلیسی دارند. انتخاب، حرکت کارت، نوشتن و محافظ حالت فقط‌خواندنی تغییر نکرده‌اند. آزمون رندر تغییر فوکوس و حالت فقط‌خواندنی به CI وب اضافه شد؛ نتیجه و آزمون مرورگر واقعی هنوز تأیید نشده‌اند.

## ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: بررسی باز بودن نمای زمان‌بندی

- بازکردن ردیف زمان‌بندی و نمایش خطای افزودن ردیف فقط وقتی ادامه دارد که زمینهٔ همان نما هنوز فعال باشد. دسترسی، خطای نمای فعال، داده و مسیر اصلی بازکردن ردیف دست‌نخورده‌اند. قالب‌بندی با همان `intl` که Easy Localization ارائه می‌کند ادامه دارد. [تحلیل قبلی](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/49012013461): مک/لینوکس ۸۹ و ویندوز ۱۴۲ پیام اطلاع‌رسانی؛ فایل نصب نداشت. اجرای تازه و دستگاه هنوز تأیید نشده‌اند.

## ۲۰۲۶-۱۲-۱۲ | اپ وب: پوشش پیوستهٔ تنظیمات Rollup

- آزمون رندر `RollupPropertyMenuContent.test.tsx` به فهرست صریح Web Native Parity CI اضافه شد؛ تغییر خود منو یا آزمون نیز همان CI را راه می‌اندازد. جست‌وجوی فارسی با حروف/اعداد عربی، پاک‌شدن جست‌وجو هنگام تغییر Relation، غیرفعال‌بودن انتخاب بعد از حذف Relation و گزینه‌های محاسبه/نمایش آزموده می‌شوند. رفتار محصول و داده عوض نشده است؛ نتیجهٔ CI در انتظار و آزمون زندهٔ Cloud خارج از این بررسی است.

## وب — فیلترهای پیشرفته و drag-and-drop (جزئی، ۲۰۲۶-۱۲-۰۸)

- پنل وب اکنون شرط/گروه را با drag handle جابه‌جا می‌کند: لبهٔ ردیف برای ترتیب هم‌والد و مرکز گروه برای انتقال به انتهای گروه. مسیرهای انتخاب مقصد و دکمه‌های جابه‌جایی، از جمله برای ورودی لمسی/صفحه‌کلید، حفظ شده‌اند. تغییر از مسیر واقعی Yjs، کنترل ACL و اعتبارسنجی چرخه/عمق عبور می‌کند.
- دو suite Jest هدفمند و ۸ تست با انتقال واقعی درخت Yjs موفق شدند؛ یک هشدار force-exit worker پس از موفقیت تست ثبت شد. ESLint هدفمند و بررسی حضور کلیدها/برابری placeholderهای تازهٔ fa/en موفق‌اند. بررسی کامل fa/en به‌علت ناهماهنگی قدیمی `mcp.setup.chatgpt.step4` (`@Hambaft`/`@هم‌بافت`) همچنان شکست می‌خورد.
- مبنا: [راهنمای رسمی فیلترهای Notion](https://www.notion.com/help/views-filters-and-sorts) گروه‌های AND/OR را تا سه لایه تو در تو می‌داند. وب ایجاد عمق چهارم را هنگام افزودن/تغییر شرط و انتقال گروه مسدود می‌کند؛ شرط‌های Formula بر پایهٔ نوع نتیجه و Rollup بر پایهٔ نوع هدف/تجمیع فیلتر می‌شوند. درخت‌های قدیمی عمیق‌تر حفظ می‌شوند و تغییرشان نمی‌تواند عمق را بیشتر کند. پوشش اجرایی Cloud/runtime هنوز تأیید نشده؛ UI و تست محلی به معنی تکمیل parity نیست.
- Vite با ۱۰٬۳۰۹ ماژول در ۲۲:۱۲ موفق شد؛ هشدارهای Browserslist، Tailwind، import پویا/ایستا و chunk بزرگ باقی‌اند. release `/srv/hambaft/web-release-advanced-filter-depth-20261208` روی `app.hambaft.ir` نصب شد. پس از آزادشدن cacheهای pnpm بلااستفاده، PostgreSQL healthy شد و `/api/server-info` و `/login` پاسخ ۲۰۰ دادند. دیسک ریشه هنوز ۹۹٪ پر است (حدود ۷۷۹ MiB آزاد)؛ Nginx بیرونی برای فایل‌های وب با buffering/cache خاموش reload شد تا از نوشتن فایل موقت هنگام پاسخ assetها جلوگیری کند. آزمون نشست مجاز و QA موبایل/RTL/تیره انجام نشده‌اند.

## وب — کارهای پیگیری جلسه (جزئی، ۲۰۲۶-۱۲-۰۸)

- از فهرست صریح اقدام‌های خلاصه می‌توان چند مورد را انتخاب کرد و آن‌ها را در یک تراکنش Yjs به Todo واقعی و تیک‌نخورده در Notes جلسه افزود؛ یادداشت قبلی حفظ می‌شود و متن کامل آیتم‌های بلند ذخیره می‌شود. هیچ AI یا درخواست بیرونی در این عملیات نیست.
- [راهنمای Notion AI Meeting Notes](https://www.notion.com/help/how-to-use-notion-notetaker) مهارت «Create follow-up tasks» را برای بعد جلسه معرفی می‌کند. استخراج معنایی از transcript و ساخت task در دیتابیس هنوز پشتیبانی نمی‌شود؛ API سایت `ai_enabled=false` و `enable_meeting=false` گزارش می‌کند. inventory همچنان جزئی است.
- ۴۶ تست در سه suite Jest موفق؛ ESLint فایل‌های تازه موفق است و gate کامل lint به‌علت خطاهای قالب‌بندی از قبل موجود در فایل‌های UI/تست باز می‌ماند. build Vite و release روی `app.hambaft.ir` موفق؛ API، login، bundleهای fa/en، CSS و Peyda طول کامل پاسخ دادند.

## وب — ویژگی سنجاق‌شده و پنل جزئیات در layout ردیف (جزئی، ۲۰۲۶-۱۲-۰۸)

- Editor وب اکنون حداکثر ۱۵ ویژگی را زیر عنوان سنجاق می‌کند و ویژگی‌های انتخاب‌شده را در aside جزئیات نمایش می‌دهد؛ شناسه‌های هر placement یکتا هستند و ویژگی کارت‌ها با renderer فعلی رندر می‌شود. هنوز نشست واقعی و ذخیرهٔ Cloud و رقابت چندکلاینتی، QA موبایل/RTL/تیره و رفتار native بررسی نشده‌اند. این فقط یک بخش از layout Notion است.
- آزمون‌های layout و ذخیره: ۱۰ تست در دو suite گذشتند؛ ESLint پس از اصلاح فاصله‌گذاری موفق شد. type-check کامل وب بعد از بیش از ۹ دقیقه بی‌خروجی دستی متوقف شد. Vite با ۱۰٬۳۰۹ ماژول در ۱۲:۳۷ ساخته و در release مستقل روی `app.hambaft.ir` نصب شد؛ `/login`، bundle ورودی، CSS و Peyda کد ۲۰۰ و Content-Length درست دادند؛ Compose و Nginx معتبرند. build هشدارهای Browserslist، Tailwind، import پویا/ایستا و chunk بزرگ دارد.

## وب — زبانهٔ زیرجدول Relation در صفحهٔ ردیف (جزئی، ۲۰۲۶-۱۲-۰۸)

- Relationهایی که به‌صورت زیرجدول معتبر تنظیم شده‌اند، در ویرایشگر layout می‌توانند زبانهٔ مستقل بگیرند؛ محتوای زبانه از رابطه و ردیف واقعی استفاده می‌کند و افزودن مورد تابع مجوز نوشتن است. زیرجدول منتخب از بخش ویژگی‌ها کنار می‌رود تا تکراری نشود؛ layout ساده رفتار پیشین را نگه می‌دارد.
- مرتب‌سازی، بازهٔ عددی، checkbox/date/select و نمایش جمع برای هر Relation در `field_settings` نمای والد ذخیره و پس از بازکردن دوباره بازیابی می‌شوند. جست‌وجو موقت است و فیلترها فقط ردیف‌های مرتبط و بارگیری‌شده را در بر می‌گیرند. ذخیره metadata/ACL/قفل/marker را دوباره بررسی می‌کند و با history در Yjs ثبت می‌شود.
- ۲۸ تست در دو suite Jest موفق؛ ESLint مدل و تست تازه و برابری ۷۹ کلید fa/en موفق‌اند. اجرای ESLint کامل چهار فایل به‌دلیل ۲۱۸ خطای legacy عمدتاً فاصله‌گذاری موفق نشد؛ هشدار force-exit worker Jest ثبت شد. بیلد Vite با ۱۰٬۳۱۱ ماژول در ۱۶:۴۶ موفق و release روی `app.hambaft.ir` فعال شد؛ API، login، JavaScript/CSS و Peyda پاسخ کامل ۲۰۰ دادند.
- این قابلیت به‌تنهایی «Linked view of data source» یا Tabbed view کامل Notion نیست: view مستقل با چند layout/query همهٔ ردیف‌های دیتابیس، تعامل نشست واقعی، CAS و sync چندکلاینتی Cloud و QA موبایل/RTL/تیره بازند. شمارش inventory تغییر نمی‌کند.

## وب — جهت و تم فارسی (جزئی، ۲۰۲۶-۱۲-۰۴)

- پیش‌فرض locale وب اکنون `fa` است؛ `lang/dir` و جهت MUI از زبان فعال پیروی می‌کنند، Peyda در چهار وزن بارگذاری می‌شود و رنگ‌های معنایی روشن/تاریک از tokenهای دسکتاپ تولید می‌شوند. تغییرها دادهٔ کاربر یا مدل sync را لمس نمی‌کنند.
- متن عنوان، ایمیل، رمز عبور، ثبت‌نام، توافق‌نامه و لینک وب‌سایت رسمی در مسیر ورود فارسی شد؛ لینک از تنظیم نسخهٔ محلی پورت ۸۰۰۴ استفاده می‌کند. تست هدفمند ۲۷ مورد و build تولید وب موفق‌اند.
- ورود حساب آزمایشی موجود از مرورگر به workspace رسید؛ `lang=fa`، `dir=rtl` و بارگذاری Peyda تأیید شدند. حالت تیره و عرض ۳۹۰ نیز بررسی شد و overflow افقی نداشت. ورود/نمایش به backend آزمایشی موجود از طریق پراکسی محلی انجام شد؛ backend و داده‌های آن تغییر نکردند.
- ایراد چیدمان RTL در workspace برطرف شد: سایدبار راست ثابت می‌ماند و محتوای اصلی به فضای باقی‌ماندهٔ سمت چپ منتقل می‌شود. در عرض ۱۲۸۰، پیش از اصلاح main تا x=۱۵۴۸ بیرون می‌زد؛ پس از اصلاح main در x=۰..۱۰۱۲ و سایدبار در x=۱۰۱۲..۱۲۸۰ بود. پنج تست هدفمند و build موفق‌اند؛ Peyda در مرورگر بارگذاری شد. صفحهٔ انتشار عمومی نیز از همان اصلاح جهت‌محور استفاده می‌کند.
- همهٔ ۴٬۹۳۵ برگ `en.json` در `fa.json` ترجمه دارند؛ ۱۲ برگ قدیمیِ فقط‌فارسی نگه داشته شده‌اند و در کد مصرفی ندارند. ۴۶ مقدار غیرخالیِ برابر انگلیسی نام/فرمت/کد/قالب هستند؛ بیشتر رشته‌های تازه ترجمهٔ ماشینی اولیه دارند و بازبینی زبانی کامل نشده. اسکن منبع رشته‌های hardcoded فراوانی در ماژول Presentation و چند فرم پیدا کرد؛ ترجمهٔ محتوای نمونهٔ workspace و QA بصری فارسی/RTL نیز بازند. preview ۸۰۰۳ در این بسته دست‌نخورده ماند.
- گام بعد: بازبینی UX workspace در اندازه‌های مختلف و بستن شکاف ترجمه؛ خطاهای type-check موجود در بخش‌های نامرتبط نیز باید جداگانه رسیدگی شوند.

## P05.06/09 — صف sync ردیف آفلاین (باز)

- تغییر سلول محلی پس از خروج/ورود باقی ماند و پس از `initRow` نویسنده و خواننده در یک نشست مستقل دریافت شد. در دو آزمایش بدون `initRow` نویسنده، مقدار در نشست مستقل خالی ماند. update محلی ردیف ابری اکنون با marker نسل‌دار در تراکنش RocksDB ثبت می‌شود، اما marker حذف نمی‌شود و worker بازپخش هنوز وجود ندارد. خطای ذخیره در API plugin به caller منتقل نمی‌شود؛ مسیرهای قدیمی، pagination، ACL/revoke و تأیید هم‌نسخه همچنان بازند.

## P05.06/09 — متن سند و بازخوانی مستقل (جزئی)

- یک متن سند ساختگی پس از ویرایش در قطعی WebSocket، خروج و ورود مجدد حفظ شد و نشست مستقل با data directory تازه آن را از Cloud آزمایشی خواند. محتوای Database، conflict، ACK و قطع برق آزموده نشده‌اند. شاخهٔ حذف خودکار هنگام `invalid_data` برداشته شد؛ نمونهٔ ساختار نامعتبر در تست به خطای داخلی تبدیل و هم پیش و هم پس از تغییر حفظ شد. بازیابی واقعی، خطاهای دیگر storage و sync پس از تعمیر همچنان بازند.

## P05.06/09 — خروج محلی و تغییرات ارسال‌نشده (جزئی)

- اتصال دسکتاپ پس از خروج بسته و ورود بعدی با اتصال تازه انجام می‌شود. در تست واقعی جداگانه، عنوان Folder هنگام قطع WebSocket محلی ماند، مقدار Cloud تا ورود دوباره قدیمی ماند و سپس تغییر محلی به Cloud رسید؛ بارگذاری با دادهٔ محلیِ موجود انجام می‌شود و شکست خواندن آن دیگر رکورد را حذف نمی‌کند. آزمون از account و marker ساختگی و proxy loopback استفاده کرد.
- هنوز باز: ابطال نشست سمت سرور و پاک‌شدن همهٔ token referenceها، cancellation درخواست HTTP و refresh هم‌زمان، خطای token removal، ماندگاری محتوای Page/Database و دیگر Collabها، تضمین ACK/صف برای همهٔ تغییرها و QA/build رسمی مک. این نتیجه فقط رفتار metadata یک Folder روی سرور آزمایشی 0.9.64 را ثابت می‌کند؛ P05 و آمادگی سرویس پولی کامل نیست.

## P05.06/09 — کنترل invalidation و پایداری sync (جزئی)

- تلاش اتصال پس از invalidation لغو و از تلاش `Lost` بدون token جلوگیری می‌شود؛ سه تست coordinator و build debug Rust موفق‌اند. آزمون واقعی تبادل نام نما با dylib تازه موفق بود، اما نامعتبرشدن زنده، خروج عادی، ابطال session سمت سرور، refresh هم‌زمان و همگام‌سازی محتوای دیتابیس هنوز بازند. اجرای ۲۰ ثانیه‌ای گاهی ناموفق بود، در حالی که دو اجرای ۹۰ ثانیه‌ای موفق شدند؛ تأخیر و علت تفاوت نیازمند بررسی‌اند.

## P05.06/09 — شکاف پایداری sync و API سرور قدیمی (باز)

- سرور قدیمی آزمایشی 0.9.64 هر دو handshake v1/v2 را پذیرفت و هسته با کتابخانهٔ دستی نما را خواند؛ انتقال نام نما میان هسته و HTTP در چند اجرای کنترل‌شده موفق و در دو اجرا ناموفق بود. یک اجرای موفق با socket v2 باز انجام شد؛ علت ناپایداری تعیین نشده است. وب فعلی مسیرهای outline و sharing این سرور را با 404 مواجه می‌کند. تست opt-in محافظت‌شده، بازتولید را ممکن می‌کند و هیچ مورد را verified نمی‌کند.

## P05.06/09 — سازگاری realtime دسکتاپ و Cloud (باز)

- در سرور تجاری آزمایشی، `/ws/v1` کلاینت Rust فعلی HTTP 404 می‌دهد و مسیر وب v2 با handshake معتبر باز می‌شود. SDK پین‌شده 404 را مانند 401 خطای احراز هویت گزارش می‌کند. مسیرهای realtime فرمت پیام متفاوت دارند؛ تغییر URL کافی نیست. آزمون ورود با کتابخانهٔ لینک‌شدهٔ قبلی، بارگذاری نمای Cloud را تأیید نکرد. اسکریپت opt-in بررسی handshake افزوده شد؛ sync دو دستگاه، قطع/وصل، revoke و build رسمی باید جداگانه تست شوند.

## P05.08 — Formula typed در Filter محلی Grid (جزئی)

- انجام‌شده: inference محافظه‌کارانهٔ Formula number/date با resolver بازگشتی Formula/Rollup؛ حلقه و نوع مبهم/ناشناخته قابل انتخاب نمی‌شوند. Filter تاریخ Formula از endpoint شروع/پایان range استفاده می‌کند. ۱۲ تست هدفمند موفق است.
- هنوز باز: آزمون یکپارچهٔ انتخاب و ذخیرهٔ Filter از UI/metadata View، Formula sort/group در Grid، پشتیبانی سایر نماها، موتور وب و Rust/Collab/Cloud، و هم‌ترازی کامل Formula 2.0. این مورد یا فاز P05 کامل/verified نیست.
- بررسی: `dart analyze` شش فایل، بدون خطا/هشدار و با ۳۵ مورد info قدیمی؛ تست localization موجود هشدار `databaseFormulaGraph.relatedSchemaChanged` نشان می‌دهد. بیلد انجام نشد. قدم بعد P05.09: تست FilterEditor/Controller و بازخوانی View.

## P05.07 — فیلتر عددی Rollup درصدی در Grid (۲۰۲۶-۱۲-۰۳)

- Rollupهای `percentEmpty` و `percentNotEmpty` همچنان به شکل fraction نوع‌دار (۰ تا ۱) محاسبه می‌شوند؛ `computedScalarQueryType` اکنون آن‌ها را Number Filter قابل‌انتخاب می‌کند و Filter ورودی را در مقیاس درصد نمایشی تفسیر می‌کند (۵۰ یعنی ۰٫۵). sort از ترتیب عددی fraction استفاده می‌کند و عنوان group درصد خوانا می‌سازد.
- تست projection با آستانهٔ فارسی ۵۰، مقدارهای ۵۰٪ و ۷۵٪ و null اجرا شد: `flutter test --no-pub test/unit_test/computed_query_projection_test.dart`، ۷ موفق. در تست‌های خطای موجود هشدار localization برای `databaseFormulaGraph.relatedSchemaChanged` دیده شد. تغییر دادهٔ ذخیره‌شده/metadata یا قرارداد wire ندارد؛ query فقط Grid محلی است.
- موارد باز: Formula typed number/date inference، خواندن query در سایر نماها، مدل native در Rust/Collab، snapshot revision اتمیک و CAS Cloud فعال. این slice به‌تنهایی مورد inventory را کامل نمی‌کند. یادداشت قبلی P05.03 که درصد را TextFilter می‌دانست، برای Grid محلی با این تغییر supersede شده است.

## P05.06 — CAS اتمیک Formula/Rollup در Cloud فعال (باز)

- ۴ دسامبر: روی توزیع تجاری محلی و view آزمایشی، دو حساب مالک و مهمان editor از snapshot مشترک استفاده کردند. PATCH قدیمی مهمان حتی با `If-Match` نامعتبر پذیرفته شد و `databaseComputedQueries` ثبت‌شدهٔ مالک را از `extra` حذف کرد. `apps/web/scripts/check-cloud-view-extra-cas.mjs` با fixture و opt-in محلی این نقص را بازتولید و با exit 1 گزارش می‌کند. این اثبات برای endpoint HTTP است؛ مسیر desktop/CRDT هنوز نیازمند آزمون مستقل است. همچنین read-only، ارتقا و revoke روی یک سند آزمایشی با دو حساب و درخواست HTTP بررسی شدند، نه روی Formula واقعی یا sync realtime.

- رویداد `UpdateViewExtraIfUnchanged` مقدار metadata را زیر قفل محلی `FolderManager` مقایسه و تغییر می‌دهد؛ آزمون‌های فعلی فقط همین مسیر محلی را پوشش می‌دهند. این سازوکار به‌تنهایی رقابت بین دستگاه‌ها، کاربرها یا replicaهای سرور را حل نمی‌کند.
- کلاینت از API مشترک `AppFlowy-Cloud` با revision `592f644` استفاده می‌کند، اما `services/cloud-legacy` طبق README خودش آرشیو شده و برای Cloud فعلی SaaS/self-host به کار نمی‌رود. backend فعال تجاری در checkout حاضر نیست؛ تغییر مسیر legacy یا تست محلی، اثبات CAS سرور فعال نخواهد بود.
- وضعیت: باز و نیازمند دسترسی به کد/قرارداد backend فعال و محیط integration با دو نویسنده و تغییر هم‌زمان ACL. تا آن زمان ذخیرهٔ Formula/Rollup فقط با تضمین‌های محلی و بازاعتبارسنجی خوش‌بینانه توصیف می‌شود؛ parity اتمیک Cloud ادعا نمی‌شود.

## P05.02/03 — نگه‌داری پیش‌نویس هنگام خطای ذخیره

- ویرایش فرمول و Rollup از مسیر مشخص‌شدهٔ ذخیره در خود دیالوگ استفاده می‌کند: تا پایان درخواست، ورودی‌ها و بستن دیالوگ مسدود می‌شوند؛ پیام خطای سرویس (و در صورت خالی‌بودن، پیام جایگزین ترجمه‌شده) داخل دیالوگ نشان داده می‌شود و پیش‌نویس برای اصلاح یا تلاش دوباره باقی می‌ماند. ویرایش از سلول و ویرایشگر ویژگی هر دو از همین مسیر عبور می‌کنند.
- سرویس ذخیره همچنان اعتبار Relation مبدأ، مجوز، schema مقصد و تازگی تعریف را پیش از نوشتن بررسی می‌کند. نام ویژگی فقط پس از ذخیره موفق تعریف تغییر می‌کند؛ خطای rename جداگانه گزارش می‌شود. در ساخت ویژگی، خطای سرویس نشان داده می‌شود و اگر پاک‌سازی فیلد موقت شکست بخورد، کاربر از باقی‌ماندن احتمالی آن آگاه می‌شود. کلیدهای جدید در fa/en-US هستند.
- تست ویجت تلاش دوباره افزوده شد. خطای regex در `computed_group_metadata.dart` که در بررسی پیشین پیدا شده بود اصلاح شد. اجرای فعلی `flutter test --no-pub test/widget_test/formula_editor_dialog_save_test.dart` پیش از اجرای سناریو با خطای کامپایل سراسری متوقف شد؛ از جمله بسته‌های `media_kit`، `media_kit_video`، `flutter_map` و `latlong2` در دسترس نیستند، bindingهای protobuf تولیدنشده‌اند، در `local_agent_edit_target.dart` پارامتر نام‌گذاری‌شدهٔ خصوصی، در `document_discussion_markers.dart` پرانتز ناقص، در `paste_from_block_link.dart` تابع تکراری، در `map_page.dart` مسیر import ناموجود، و در چند فایل دیگر ناسازگاری نوع/سازنده وجود دارد. `dart analyze` روی ۹ فایل این بسته بدون خطای کامپایل و با ۷۷ مورد info lint تمام شد؛ دو فایل ترجمهٔ JSON و `git diff --check` معتبرند. بیلد اجرا نشد.
- این بسته به‌تنهایی P05 را کامل یا تأییدشده نمی‌کند. گام بعد: رفع موانع کامپایل/تولید binding در شاخهٔ فعلی، اجرای تست تلاش دوباره، سپس QA تغییر هم‌زمان Relation و مجوز در نماهای مرتبط و Cloud.

## P05.02/03 — بازاعتبارسنجی ورودی مبدأ و ویرایشگر (ایجنت ۵، نوبت ششم، بستهٔ پنجم)

- Formula/Rollup cell پس از خواندن وابستگی‌ها Relation مبدأ را مجدداً می‌خواند و ترتیب/عضویت را مقایسه می‌کند؛ computed Query بعد از Relation read با revision و row identities snapshot تازهٔ Rust بررسی می‌شود. این خواندن اضافه هزینه دارد و snapshot اتمیک چنددیتابیس نیست. `NestedRollupRead` خطای ساختاری type option و بودجه را تفکیک می‌کند؛ picker از یک session محدود برای schemaهای مشترک استفاده می‌کند.
- ویرایشگر Rollup مقصد/Relation حذف‌شده یا aggregation نامعتبر را بی‌صدا جایگزین نمی‌کند؛ تغییر نام بعد از save موفق تعریف انجام می‌شود و خطای rename مستقل نمایش داده می‌شود. Formula picker نیز مقصد Rollup را با برچسب fa/en نمایش می‌دهد.
- ۵ تست جدید برای source revision/row identity، Relation order، type option، پاسخ ناقص و نوع خروجی؛ fixture قبلی projection با قرارداد تعداد مقدار/ردیف اصلاح شد. JSON/diff بررسی شدند؛ codegen/test/analyze/build اجرا نشده‌اند. مدل داده و CSV حفظ شدند. QA بعدی: UI واقعی سه دیتابیس محلی، تغییر هم‌زمان Relation/permissions، هزینهٔ re-read، Formula مقصد و snapshot/ACL سرور.

## P05.02/03 — جلوگیری از تعارض تعریف هنگام ذخیره (ایجنت ۵، نوبت ششم، بستهٔ چهارم)

- مسیر مشترک `RollupFieldService.writeComputedDefinition` برای Formula/Rollup، مجوز read/write، backing RichText غیر primary، تازگی تعریف مبدأ و همهٔ نماهای ثبت‌شده را قبل از تغییر بررسی می‌کند. `RelatedComputedSchema.applyViewUpdate` روی کپی عمیق draft تعارض بین نماها را پیش از CAS رد می‌کند؛ metadata نامرتبط حفظ می‌شود. `ComputedDefinitionWriteQueue` عملیات یک دیتابیس را در یک isolate سری می‌کند. CAS موجود `ViewBackendService.updateViewExtra` حفظ شده؛ بین دستگاه‌ها/دیتابیس‌ها تراکنش اتمیک نیست. اگر یکی از نماهای مبدأ قابل خواندن نباشد، save محافظه‌کارانه رد می‌شود.
- ۶ تست جدید برای حفظ metadata، رد draft متعارض/قدیمی/ناخوانا، serialization و آزادسازی queue پس از خطا نوشته شدند؛ test/analyze/build اجرا نشده‌اند. مدل داده و CSV تغییر نکرده‌اند. گام بعد: QA نوشتن در linked views و هم‌زمانی Cloud؛ نمایش خطای ذخیره و کنترل ورودی Relation مبدأ.

## P05.02/03 — اتصال رول‌آپ تودرتو به مسیر واقعی محلی (ایجنت ۵، نوبت ششم، بستهٔ سوم)

- `RollupFieldService` ارزیاب بازگشتی را به `loadRelatedPages` وصل می‌کند؛ Rollup cell، Formula Relation و computed Grid Query از همین مسیر مصرف می‌کنند. Property picker نوع منطقی را جدا از FieldPB نشان می‌دهد، مقصد Rollup معتبر را برچسب می‌زند و aggregation نامتناسب/چرخهٔ draft را هنگام انتخاب و save رد می‌کند. کنترل write guard قبل/بعد validation اضافه شد؛ فرمت ذخیره‌سازی و CSV حفظ شدند.
- ارزیاب تودرتو تنها با workspace type محلیِ user و workspace و شناسهٔ یکسان کاربر/فضای کاری فعال است؛ هر خواندن schema و سلول permission/identity را بررسی می‌کند. همهٔ وابستگی‌ها watch می‌شوند و re-read انجام می‌شود. Cloud تودرتو با خطای fa/en متوقف می‌شود؛ Formula به‌عنوان مقصد هنوز پشتیبانی نمی‌شود. سقف‌ها و تعارض metadata عمداً fail-closed هستند. این revalidation خوش‌بینانه است، نه snapshot اتمیک؛ Relation مبدأ از caller می‌آید و race هم‌زمان در چند دیتابیس هنوز تضمین سروری ندارد.
- بررسی ایستای diff، JSON و مسیر مصرف انجام شد؛ تولید binding event ۱۸۰، test/analyze/build و QA وب/موبایل/Cloud انجام نشده‌اند. برای QA: Flutter unit test فایل `nested_rollup_read_test.dart` و `computed_dependency_integrity_test.dart`، codegen معمول پروژه و سناریوی سه دیتابیس در workspace محلی؛ وضعیت P05 و CSV بدون تغییر.

## P05.02/03 — ارزیاب محدود رول‌آپ چنددیتابیس (ایجنت ۵، نوبت ششم، بستهٔ دوم)

- `NestedRollupRead` برنامهٔ read-only مبتنی بر (databaseId, fieldId) می‌سازد؛ چرخه حتی بدون ردیف، عمق ۱۲، سقف ۱۶ دیتابیس/۲۵۶ plan و ۴۰۹۶ سلول کنترل می‌شوند. نوع منطقی از aggregation می‌آید؛ Formula مقصد، Relation محاسباتی و backing ناسازگار رد می‌شوند. خواندن گروهی child IDs مشترک، aggregation مستقل هر parent و بررسی دوبارهٔ همهٔ سلول‌ها/تعریف‌ها در پایان پیاده شده است.
- ۱۲ تست روی ارزیاب و revalidation نوشته شد؛ این بسته هنوز به سرویس UI وصل نشده و به‌تنهایی قابلیت قابل‌استفاده اعلام نمی‌شود. build/test/analyze اجرا نشده‌اند؛ گام بعد: اتصال guarded محلی به `RollupFieldService` و selector، اعتبارسنجی draft cycle، حفظ مسیر Cloud قبلی. CSV و دادهٔ ذخیره‌شده بدون تغییر.

## P05.02/03 — قرارداد نوع خروجی محاسبه (ایجنت ۵، نوبت ششم، بستهٔ اول)

- `RollupAggregation.resultKind` نوع منطقی عدد، درصد، تاریخ، بازه و لیست را از backing RichText مستقل می‌کند؛ Query نوع scalar قبلی را از همین قرارداد می‌گیرد و رفتار درصد/لیست/بازه حفظ می‌شود. در numeric/date aggregation فقط null صریح خالی است؛ رشته/لیست خالیِ ناسازگار نیز خطا است. `RelatedComputedSchema` تعریف‌های immutable و conflict-checked همهٔ نماها را برای ارزیابی بعدی عرضه می‌کند.
- ۲ تست جدید و یک assertion برای immutable metadata افزوده شدند؛ test/analyze/build اجرا نشده‌اند. مدل ذخیره و CSV بدون تغییر. گام بعد: graph چنددیتابیس با type/permission/cycle و اتصال به خواندن واقعی محلی.

## P05.02/03 — مالکیت تعریف محاسباتی میان نماها (ایجنت ۵، نوبت پنجم)

- Rust `DatabaseEvent::GetDatabaseViewIds` با شمارهٔ آزاد ۱۸۰ و protobuf موجود `RepeatedDatabaseDescriptionPB`، شناسهٔ همهٔ نماهای ثبت‌شدهٔ دیتابیس را از workspace index می‌خواند؛ manager تعلق دوطرفه، وجود نمای ورودی، ID نامعتبر/تکراری و سقف ۶۴ را زیر یک read lock بررسی می‌کند. event قدیمی و schema داده تغییر نکرده‌اند. Dart dispatch طبق فرایند معمول پروژه باید از event map تولید شود؛ فایل تولیدشده commit نشده است.
- `RelatedComputedSchema` در مسیر واقعی `RollupFieldService.targetFieldsForRelation` و `loadRelatedPages` از تحلیل‌گر migration موجود برای بررسی پوشش کامل ثبت محلی، تعارض Formula/Rollup و union شناسه‌های computed استفاده می‌کند. backing RichText تعریف‌شده در نمای دیگر از مقصدهای فیزیکی حذف می‌شود. مجوز هر نما پیش از خواندن metadata و مجدداً پس از read کنترل می‌شود؛ metadata همهٔ نماها و schema مقصد قبل/بعد مقایسه و تمام نماهای ثبت‌شده watch می‌شوند. خطاهای fa/en برای index نامعتبر و تعارض تعریف افزوده شدند؛ هیچ تعریف/داده‌ای بازنویسی نشده است.
- این قرارداد محلی است؛ registry ممکن است در Cloud قدیمی یا ناقص باشد و ACL/snapshot اتمیک سرور نیست. همهٔ نماها باید قابل خواندن باشند؛ تعارض حتی در تعریف نامرتبط، تغییر metadata غیرمحاسباتی و مجموعهٔ بزرگ fail-closed هستند و هزینهٔ خواندن نیازمند QA است. Rollup تودرتو عمداً هنوز فعال نیست؛ پس از تثبیت قرارداد مالکیت و مجوز، ارزیاب بازگشتی محدود و snapshot مشترک لازم است.
- ۳ تست Rust و ۱۴ تست Dart نوشته شد؛ شش تست از مسیر واقعی خواندن metadata برای مجوز قبل/بعد، watch، تغییر index، پاسخ دیررس و هویت ناسازگار استفاده می‌کنند. بررسی ایستای diff و JSON انجام شد. codegen، test، analyze و build اجرا نشده‌اند؛ خروجی آمادهٔ اجرا یا parity وب/Cloud ادعا نمی‌شود. CSV ۳۲۶ قابلیت حفظ شده؛ وابستگی P04: شمارهٔ event و قرارداد snapshot/Query پیش از ادغام بررسی شوند.

## P05.02/03 — یکپارچگی مقدارهای نوع‌دار و snapshot محاسباتی (ایجنت ۵، نوبت چهارم)

- مسیر واقعی `rollup_field_service.dart` تعداد مقدارها را با تعداد ردیف‌های مرتبط تطبیق می‌دهد؛ عدد نامعتبر، مقدار غیرمتناهی، نوع ناسازگار و تاریخ نامعتبر به خطای ترجمه‌شده تبدیل می‌شوند نه نتیجهٔ ناقص. timestamp بومی Rust پیش از متن نمایش استفاده می‌شود تا زمان در صورت قالب date-only از بین نرود؛ ISO قدیمی قابل خواندن است.
- `editable_formula_cell.dart` از همان decoder عدد/تاریخ استفاده و خطای تبدیل را در سلول نشان می‌دهد. `formula_dependency_plan.dart` کلید غایب وابستگی را از null صریح جدا می‌کند؛ `computed_query_service.dart` فقط برای سلول غایب در ردیف کامل و schema شناخته‌شده مقدار خالی صریح می‌سازد. کلیدهای fa/en-US اضافه شدند.
- ۷ تست رگرسیون در `computed_dependency_integrity_test.dart` اضافه شد. بررسی ایستای anchor و JSON انجام شد؛ checkout محلی/Dart/Flutter در دسترس نیستند و test/analyze/build اجرا نشده‌اند. مدل metadata، دادهٔ سلول و CSV بدون تغییر؛ وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. Rollup تودرتوی بین دیتابیس‌ها همچنان رد می‌شود، زیرا تعریف canonical بین viewها و ACL/snapshot اتمیک فراهم نیست. قدم بعد: بررسی native view ownership و API خواندن snapshot مشترک، سپس QA روی Flutter. تغییر نوع/مجوز هم‌زمان در سرور همچنان نیازمند بررسی است.

## P05.02/03 — یکپارچگی projection و زمینهٔ خواندن Query (ایجنت ۵)

- `DatabaseController.requireCurrentComputedReadContext` دسترسی مبدأ، وجود view و metadata تازه را با تعریف‌های محاسباتی controller مقایسه می‌کند؛ تعریف stale/ناخوانا fail-closed است. مسیر Grid observed query قبل/بعد raw snapshot و محاسبه و مسیر loadRelatedPages قبل/بعد خواندن از آن استفاده می‌کنند. تغییر خارجی تعریف فعلاً نیاز به بازکردن مجدد view دارد؛ sync تعریف source/metadata و ACL اتمیک سرور باز است.
- `ComputedQueryService.indexRawRows` قبل از خواندن Relation عضویت و یکتایی candidate و row/cell را بررسی می‌کند. `projectRows` همان مسیر واقعی Filter/Sort/Group است و وجود تمام کلیدهای محاسباتی را حتی قبل از filter بررسی می‌کند؛ null صریح معتبر و نبود key خطاست. تعریف Rollup هنگام plan ثابت می‌شود، محاسبه sync شده و هر ۱۲۸ ردیف به event loop فرصت invalidation می‌دهد. ترتیب tie و شناسهٔ گروه قبلی حفظ شده. هیچ محاسبهٔ سروری ادعا نشده است.
- ۵ تست در `test/unit_test/computed_query_projection_test.dart` روی projection واقعی، شامل ۲۰۰۰ raw row / ۱۰۰۰ native candidate، فرمول عددی، فیلتر فارسی، ترتیب پایدار و گروه‌بندی، دادهٔ ناقص و duplicate نوشته شد؛ بدون محیط Flutter اجرا نشده و بنچمارک یا end-to-end اعلام نمی‌شود. تست‌های watcher نوبت سوم نیز اجرا نشده‌اند. CSV و نسخهٔ metadata بدون تغییر؛ وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. گام بعد: QA اجرا روی لپ‌تاپ/CI، کاهش هزینهٔ read و قرارداد وابستگی چند دیتابیس با مرجع canonical، ACL و snapshot مستقل.


## P05.02/03 — اشتراک اعلان و بازاعتبارسنجی محلی (ایجنت ۵، نوبت سوم)

- `RelatedNotificationHub` روی RustStreamReceiver یک اشتراک برای همهٔ watcherهای فعال همین isolate دارد؛ index رویداد/شناسه تنها خوانندهٔ مرتبط را نامعتبر می‌کند، اعلان‌های sharing/section/workspace/auth به شکل محافظه‌کارانه همه را نامعتبر می‌کنند. نسل stream، dispose و invalidation یک‌باره مانع فراخوانی stale و رشد اشتراک‌ها می‌شوند. داده/نتیجه/مجوز cache نمی‌شود. سقف‌های قبلی هر watcher حفظ و سقف row نیز اضافه شده است.
- Formula/Rollup به view مبدأ و cell/field و ردیف مرتبط subscribe می‌شوند؛ Grid پیش از raw snapshot مبدأ را زیر نظر می‌گیرد. بعد از هر read موفق یا ناموفق، fallback زمان‌بندی‌شدهٔ ۶۰ تا ۹۰ ثانیه و هنگام resume بازاعتبارسنجی می‌کند تا دیتابیس بسته و اعلان ازدست‌رفته برای همیشه نتیجهٔ قدیمی نسازند. نتیجه هنگام refresh پنهان می‌شود و read موجود دوباره schema/ACL را بررسی می‌کند. این بازه SLA امنیتی نیست؛ مجوز اتمیک سرور و قطع فوری دسترسی بدون اعلان تضمین نشده و خواندن درحال‌اجرا ممکن است طولانی شود. هزینهٔ polling و محرومیت محافظه‌کارانهٔ public/inherited Cloud باید QA شود.
- ۷ تست جدید برای routing، ۱۰۰۰ watcher مشترک، تغییر share/workspace/auth، حذف view/fetch row، dispose و timer اضافه شد. تست‌ها اجرا نشده‌اند؛ بررسی ایستای کد و anchor انجام شد. بدون Build/Analyze؛ مدل metadata و CSV بدون تغییر. وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. گام بعد: آزمون projection محلی Grid و قرارداد graph چند دیتابیس. CI قبلی Flutter/Docker skipped، commitlint/Rust/iOS failure؛ نسبت دادن iOS به Formula بدون لاگ مجاز نیست.


## P05.02/03 — رد پاسخ قدیمی و schema ناقص در بازبینی (ایجنت ۵)

- `checkedCellValue` در snapshot کامل فقط payload دارای نوع را می‌پذیرد؛ پاسخ خالی بدون نوع فقط در مسیر GetCell که عضویت ردیف جداگانه بررسی شده مجاز است. شناسهٔ تکراری ردیف/سلول و شناسهٔ ناسازگار در Query رد می‌شود. schema Relation مبدأ از backend قبل و بعد خواندن با controller مقایسه می‌شود. تغییر/حذف property مقصد و خطای دسترسی به مسیر خطای ترجمه‌شده می‌روند؛ Formula مستقیم وجود key ارجاع‌شده را نیز بررسی می‌کند. null ثبت‌شده با key حذف‌شده متفاوت است.
- انتشار نتیجهٔ سلول و Query علاوه بر epoch از وضعیت `RelatedDataWatch.canPublish` استفاده می‌کند. خطاهای async Query در Grid به حالت خطا/تلاش دوباره می‌رسند، تعریف stale در widget بدون تعریف controller به عنوان معتبر استفاده نمی‌شود. تست‌های جدید پاسخ دیررس، ردیف حذف‌شده، property حذف‌شده و payload بدون نوع را اضافه می‌کنند؛ تست واقعی integration/ACL و اعلان دیتابیس بسته هنوز اجرا نشده‌اند.
- لاگ CI کامیت `082b853f`: job commitlint خطای body-max-line-length (۲۰۰ نویسه)، job Rust-CI مرحله Ensure AppFlowy-Cloud is Running with Correct Version خطای pull access denied برای minio/minio دارد. تاریخچه بازنویسی نشده است؛ پیام کامیت‌های جدید کوتاه‌اند. Dart/Flutter در محیط PATH نیستند؛ بررسی ایستا/JSON انجام شد، test/analyze/build اجرا نشد. CSV، metadata و دادهٔ سلول بدون تغییر؛ parity وب، مدل بومی Rust/Collab، nested Rollup و QA همچنان بازند.


## P05.02/03 — اعلان تغییر مقصد و بازخوانی محلی (ایجنت ۵)

- پس از `e00ea7a2`، `RelatedDataWatch` رویدادهای موجود cell، field، view row و folder را قبل از خواندن ثبت می‌کند. Formula و Rollup از خواندن مستقیم Relation با بررسی ردیف استفاده می‌کنند و نتیجهٔ قبلی هنگام refresh پنهان می‌شود؛ epoch درخواست دیررس را رد می‌کند. هر بار خواندن watcher مستقل دارد و watcher قدیمی dispose می‌شود. در Rollup بررسی aggregation مقصد هنگام خواندن اعمال و مجوز نوشتن editor پیش/پس از dialog کنترل می‌شود.
- Grid computed query هم روی تغییر مقصد requery می‌شود؛ epoch و invalidation مانع انتشار پاسخ مشاهده‌شدهٔ قدیمی می‌شوند. loading و خطا/تلاش دوباره در Grid دسکتاپ نشان داده می‌شود. سقف هر watcher ۶۴ view، ۲۵۶ field و ۴۰۹۶ cell است. نبود اعلان برای دیتابیس بسته/تغییر ACL، رقابت همگام‌سازی، هزینهٔ watcher برای دیتابیس بزرگ و رویدادهای runtime نیازمند QA است. موبایل Query UI و سایر نماها هنوز بررسی/اتصال نشده‌اند.
- فایل‌های `related_data_watch.dart`، `rollup_field_service.dart`، `computed_query_service.dart`، سلول‌های Formula/Rollup، `database_controller.dart`، `grid_page.dart` و تست `computed_relation_schema_test.dart`. متن‌های ترجمه‌شده در بستهٔ قبلی استفاده شدند. وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. CSV حفظ شده است. بررسی ایستا انجام شد؛ تست، analyze و build اجرا نشده‌اند. گام بعد: QA اعلان دیتابیس بسته و ACL، آزمون end-to-end Grid، سپس قرارداد بومی گراف بین دیتابیس‌ها.


## P05.02/03 — اعتبارسنجی Relation و schema مقصد (ایجنت ۵، نوبت دوم)

- پس از `082b853f`: منبع Rust `RelationCellDataPB.row_ids: Vec<String>` است؛ `get_all_raw_rows` برای snapshot کامل ردیف‌های view در صورت خطا/کمبود ردیف fail می‌شود و نبود سلول در ردیف کامل را از payload نامعتبر جدا می‌کنیم. `CellPB::empty` در GetCell به‌تنهایی اثبات وجود ردیف نیست. resolver سخت‌گیر Dart فقط List شناسه‌های غیرخالی را می‌پذیرد، ترتیب و حذف تکراری حفظ می‌شود. `checkedCellValue` شناسه و نوع payload را بررسی می‌کند.
- مسیر مشترک `RollupFieldService` قبل/بعد خواندن ردیف مقصد از GetRowMeta، خواندن schema و metadata نسخه‌دار و `canReadPage` موجود استفاده می‌کند؛ aggregation عدد/تاریخ در Query با نوع فعلی مقصد تطبیق داده می‌شود. برای Formula مستقیم نوع مقصد در metadata قدیمی ثبت نشده و type inference کامل نیست. محافظ دسترسی محافظه‌کارانه است و ممکن است صفحات public/inherited Cloud را رد کند؛ ACL و snapshot اتمیک سرور نیست. Rollup تودرتو همچنان مسدود است: قرارداد per-view metadata و دسترسی/گراف بین دیتابیس‌ها نیازمند تعریف بومی است.
- ترجمهٔ fa/en-US در کلیدهای databaseFormulaGraph، بدون تغییر marker metadata یا دادهٔ سلول. CSV حفظ شده است. فایل‌ها: `rollup_field_service.dart`، `computed_query_service.dart`، `formula_dependency_plan.dart` و `test/unit_test/computed_relation_schema_test.dart`. وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. آزمون Flutter/analyze/build اجرا نشده؛ بررسی ایستای anchor و JSON انجام شده. CI قبلی commitlint و مرحلهٔ آماده‌سازی Cloud در Rust-CI شکست خورده‌اند؛ تاریخچه بازنویسی نشده است. گام بعد: اتصال خواندن مستقیم Relation و invalidation مقصد به widget و Grid Query، QA اعلان و ACL.


## P05.02 — یکپارچگی وابستگی Formula و مقدار یکتای Rollup (ایجنت ۵)

- مبنا: `18ffb3d901e117c66fb5314b323e628467846e20`، شاخهٔ مستقل `codex/notion-formula-rollup`. نمودار وابستگی Formula در Flutter ارتفاع زیرگراف مشترک را نگه می‌دارد؛ مسیر طولانی‌تر نمی‌تواند با استفاده از گرهٔ قبلاً دیده‌شده محدودیت عمق ۳۲ را دور بزند. چرخه همچنان رد می‌شود. دادهٔ Relation که هنوز خوانده نشده با Relation خالی یکسان نیست.
- `RollupFieldService` اکنون شمارش/نمایش یکتا را با کلیدهای نوع‌دار و ساختاری انجام می‌دهد، نه رشتهٔ نمایش locale؛ تاریخ با زمان دقیق، بازه با هر دو endpoint، لیست با مقایسهٔ عناصر و عدد با برابری عددی مقایسه می‌شود. اولین وقوع حفظ می‌شود. شمارش و سایر aggregationها تغییری در قرارداد metadata ندارند. برای Relation خالی نیز schema مقصد بررسی می‌شود؛ بدون property قابل خواندن، هویت صفحه ساخته نمی‌شود.
- `ComputedQueryService` و `EditableFormulaCell` از resolver مشترک استفاده می‌کنند: ترتیب Relation حفظ، ID تکراری حذف و پاسخ ناقص یا ID ناسازگار رد می‌شود؛ Rollup در Query دیگر تعداد صفحات را با فهرست ناقص مقدارها مخلوط نمی‌کند. خواندن همچنان از API موجود است؛ وجود قطعی ردیف حذف‌شده در صورتی که backend سلول خالی برگرداند و سازگاری snapshot چنددستگاهی تضمین نشده است.
- فایل‌های اصلی: `formula_dependency_plan.dart`، `rollup_field_service.dart`، `computed_query_service.dart`، `editable_formula_cell.dart`؛ تست رگرسیون جدید `test/unit_test/computed_dependency_integrity_test.dart`. متن خطای موجود ترجمه‌شده استفاده شد؛ schema، ID، دادهٔ سلول، marker نسخه ۰/۱ و query v1/v2 تغییر نکرده‌اند. هیچ migration یا مسیر جدید نوشتن داده/مجوز اضافه نشده است.
- وب (موتور TypeScript/Yjs مستقل)، Feed، Chart، Dashboard، Collab/Rust و فیلتر سروری تغییری نکرده‌اند؛ parity و QA بین‌پلتفرمی، Rollup تودرتو، اعتبارسنجی نوع در زمان تغییر schema مقصد، invalidation زندهٔ schema/Relation و مجوز اتمیک سرور همچنان بازند. این بسته تأیید کامل P05.02 یا P05.03 نیست؛ CSV بدون تغییر می‌ماند.
- بررسی: تطبیق ایستای anchorهای تغییر، بررسی فاصلهٔ انتهای خطوط افزوده، مقایسهٔ شاخه با مبنا از طریق GitHub؛ تست Flutter/analyze/build اجرا نشده‌اند (بدون checkout و toolchain محلی و طبق دستور عدم بیلد). گام بعد: ممیزی schema/ACL و invalidation تغییر مقصد Relation در widget و Query، سپس آزمون parity وب/Flutter و اتصال typed query به نماهای دیگر.


## P04.01 — اتصال append به نسل enroll‌شدهٔ فضای کاری

- هر دو مسیر واقعی `CollabManager::publish_update` و `CollabPersister::send_update` در حالت آزمایشی anchor تازهٔ PostgreSQL را می‌گیرند و به script تک‌کلیدی Redis می‌دهند. script نبود جریان، first متفاوت، نبود high-water دقیق، tag متفاوت در first/last/boundary، تاریخ trim شده و tail نامعتبر را قبل از XADD رد می‌کند؛ ایجاد نسل جدید یا adoption خودکار و append بدون anchor دیگر ممکن نیست. مسیر legacy بدون flag همان XADD است. sequence tail اشباع به‌صورت محافظه‌کارانه رد می‌شود.
- بررسی first/last/boundary اثبات همهٔ entryهای میانی نیست؛ replay کامل آن‌ها را بررسی می‌کند. کنترل PostgreSQL تا Redis یک تراکنش نیست؛ re-enrollment/restore باید با توقف همهٔ writerها انجام شود و Redis failover/تاریخ legacy و writer قدیمی هنوز نیازمند ممیزی‌اند. bootstrap generation و baseline عملیاتی همچنان دستی و اجرا نشده‌اند؛ flag خاموش بماند. هیچ پیام Redis پاک نشده است.
- فایل‌های `collab-stream/src/model.rs` و `collab_update_sink.rs`، trait `collab_storage.rs`، cache/store/manager و `group_init.rs` تغییر کردند. آزمون واقعی Redis با کلید تست یکتا برای missing/mismatch/trim و append معتبر اضافه شد، اجرا نشد. بررسی ایستا و شمار CSV انجام شد؛ checkout، rustfmt، build و آزمون‌ها اجرا نشدند. دستور بعدی: `cargo test -p collab-stream anchored_append` در Cloud legacy با Redis محلی.
- قدم بعد: تمرین bootstrap/restore و قرارداد writerهای قدیمی، recovery برای snapshot و cache/import، retention و GC و ACL سطح صفحه و endpoint List. مرحله ناقص است.

## P04.01 — حفاظت payload دارای replay coverage در برابر writer عادی

- migration `20261203000500_collab_replay_protection.sql` علامت replay_protected و constraint trigger مؤخر تا commit می‌افزاید. ثبت coverage در همان transaction علامت را فعال می‌کند؛ پاک‌کردن علامت رد می‌شود. در ردیف زندهٔ protected، تغییر SQL قدیمی که revision تازه بدون coverage هم‌نسخه ایجاد کند هنگام commit رد می‌شود. ردیف‌های دارای coverage از قبل علامت می‌گیرند؛ migration دادهٔ ناسازگار را تعمیر نمی‌کند. حذف فیزیکی و دستکاری مدیریتی DB و writerهای S3 قدیمی همچنان خارج از تضمین‌اند.
- نوشتن عادی single/bulk/import و CAS بدون claim روی payload protected با predicate SQL رد می‌شود؛ پیش از upload تک‌موردی نیز کنترل انجام می‌شود. مسیر snapshot واقعی فقط با claim معتبر از helper مخصوص عبور می‌کند؛ پس از CAS claim دوباره بررسی و coverage/anchor در همان transaction ثبت می‌شود. خواننده protected بدون coverage یا coverage نامعتبر را legacy تلقی نمی‌کند. bulk تکرار OID و طول خارج از محدودهٔ i32 را رد می‌کند. مسیر import هنوز قادر به ادغام امن تغییر با snapshot دارای coverage نیست؛ به‌جای overwrite خطا می‌گیرد. flag آزمایشی خاموش بماند.
- فایل‌های `collab_db_ops.rs` و `disk_cache.rs` و migration؛ آزمون SQL قبلی با بررسی شکست commit SQL قدیمی و موفقیت مسیر claim توسعه یافت و یک آزمون جدید برای bulk/unclaimed و پاک‌کردن marker اضافه شد. هیچ آزمون یا migration اجرا نشده؛ بررسی ایستای مصرف و شمار CSV انجام شد. دستور بعدی `cargo test versioned_collab_` (نیازمند DB/کامپایل؛ اجرا نشد). checkout/rustfmt و build در دسترس نبودند.
- قدم بعد: append generation-aware، rollout و recovery واقعی و ادغام import، GC/retention و ACL سطح صفحه. List ناقص است.

## P04.01 — حفاظت خواندن گروهی و دامنهٔ snapshot

- مسیر واقعی `CollabStoreImpl::batch_get_collab` قبلاً uid را نادیده می‌گرفت؛ اکنون عضویت و Action::Read و دامنهٔ object را قبل از خواندن و مجدداً پیش از بازگرداندن دادهٔ موفق بررسی می‌کند. خطا به نتیجهٔ همان object تبدیل می‌شود؛ نوع‌های متعارض برای یک OID و پاسخ ناقص batch رد می‌شوند. همین بررسی در خواندن تک‌موردی user انجام می‌شود، حتی برای object تازه که هنوز snapshot ندارد. مسیر realtime manager نیز برای object بدون ردیف دیگر اجازهٔ پیش‌فرض Read/Write نمی‌دهد. بررسی مجدد revoke یک fence اتمیک نیست و Casbin فعلی فقط workspace را بررسی می‌کند؛ ACL سطح صفحه و قفل List بازند.
- cache قدیمی Redis فقط OID دارد و revision/workspace/type/deletion را اثبات نمی‌کند؛ خواندن snapshot تک‌موردی و گروهی به selector مشترک disk منتقل شد (batch با ۱۶ I/O هم‌زمان). دادهٔ cache همچنان در مسیرهای قدیمی نوشته می‌شود ولی این خوانندگان از آن استفاده نمی‌کنند. هزینهٔ DB/S3 ممکن است بیشتر شود؛ cache revision-aware و اندازه‌گیری performance بازند. scoped miss از نوع اشتباه یا object متعلق به workspace دیگر به‌عنوان object تازه برای replay پذیرفته نمی‌شود.
- فایل‌های `collab_cache.rs`، `disk_cache.rs`، `collab_store.rs` و `collab_manager.rs` و دو آزمون واقعی API در `tests/collab/storage_test.rs` تغییر کردند. آزمون‌های cross-workspace/nonmember و type conflict افزوده شدند؛ اجرا نشده‌اند. بررسی ایستا، شمار CSV و اتصال به endpoint موجود انجام شد. تست/بیلد، rustfmt، checkout محلی و سرور در دسترس نبودند؛ دستور بعدی: `cargo test batch_read_rejects_` در Cloud legacy.
- قدم بعد: ACL سطح صفحه، append با anchor معتبر، recovery و import revision-aware و retention؛ flag آزمایشی خاموش و List ناقص بماند.

## P04.01 — اتصال نسل به enrollment صریح Workspace

- migration `20261203000400_workspace_replay_anchor.sql` جدول generation، first cursor، high-water کامل و baseline_reference در سطح workspace می‌سازد. هیچ backfill یا enrollment خودکار وجود ندارد؛ مسیر آزمایشی full read و saver بدون ردیف تأییدشده رد می‌شوند. حتی object بدون coverage قبلی باید با generation، first و high-water فضای کاری تطبیق داشته باشد. snapshot CAS، افزایش high-water و object coverage در همان transaction هستند؛ تغییر نسل، first یا عقب‌رفت مرز workspace حتی در رقابت objectهای متفاوت رد می‌شود.
- این migration ثبت baseline را خودکار یا امن نمی‌کند: فقط در محیط نگهداری پس از توقف writer/cleanup، backup سازگار PG/S3/Redis، بررسی تاریخ و بازسازی قابل‌اثبات، ثبت دستی مجاز است. هیچ workspace در این نوبت enroll نشده، هیچ داده‌ای migrate نشده و flag عملیاتی خاموش است. Redis append هنوز به جدول anchor متصل نیست؛ نسل recreate ممکن است پیام بپذیرد ولی reader/saver آزمایشی آن را رد می‌کند. failover با بازگردانی هم‌زمان PG/Redis و retention/GC و recovery واقعی همچنان بازند.
- فایل‌های `collab_storage.rs`، `collab_db_ops.rs`، `disk_cache.rs`، `collab_cache.rs`، migration و آزمون SQL تغییر کردند. یک آزمون مدل و یک آزمون SQL برای فقدان enrollment، rollback، sequence عقب‌تر و نسل/first نامعتبر اضافه شدند. بررسی ایستا و شمار CSV انجام شد؛ checkout، rustfmt، test، migration، Redis/S3 و build اجرا نشدند. دستور بعدی: `cargo test versioned_collab_workspace_anchor`.
- قدم بعد: قرارداد append و baseline migration/restore هماهنگ، حفاظت writerهای عمومی و import، سپس retention و ACL. List همچنان ناقص است.

## P04.01 — بازپخش صفحه‌بندی‌شدهٔ تاریخ جریان

- مسیر واقعی `get_tagged_history` اکنون صفحه‌های exclusive با حداکثر ۱۲۸ پیام و ۸ MiB دادهٔ خام در هر درخواست می‌خواند؛ مجموع ۸۱۹۲ پیام/۳۲ MiB payload و ۶۴ درخواست محدود است. هر صفحه witness اتمیک همان عملیات Redis را دارد. collector ترتیب سخت‌گیرانه، نسل مشترک، شمار کل، first/last و حذف‌نشدن تاریخ را کنترل می‌کند؛ هر تغییر witness حتی append هم‌زمان موجب خطا و تلاش مجدد از ابتداست. cursor فقط بعد از دریافت کل تاریخ برگردانده می‌شود. هیچ حذف یا پرش بر اساس cursor فعال نشده است.
- مسیر مشترک snapshot و full read به‌طور مستقیم این API را مصرف می‌کند. هزینهٔ نگه‌داری کل تاریخ و starvation در جریان پرترافیک هنوز باز است؛ این bounded pagination جایگزین retention یا اثبات تاریخ legacy نیست. flag آزمایشی خاموش بماند.
- فایل‌های `collab-stream/src/model.rs` و `collab/cache/mem_cache.rs`، سه آزمون collector برای مرز exclusive، تکرار/اختلاف نسل/trim و رد تاریخ ناقص اضافه شدند. بررسی ایستای anchor و مسیر مصرف انجام شد؛ آزمون Rust، Redis، migration، rustfmt و build اجرا نشده‌اند (checkout محلی در دسترس نبود). دستور بعدی: `cargo test -p collab-stream tagged_pages` در Cloud legacy.
- قدم بعد: binding صریح generation در workspace از baseline تأییدشده، کنترل همهٔ نویسنده‌ها، مسیر بازیابی legacy و پاک‌سازی مشروط؛ List ناقص است.

## P04.01 — ثبت مرز مشاهده‌شدهٔ replay همراه snapshot

- migration `20261203000300_collab_replay_coverage.sql` جدول coverage با workspace/object، storage_revision، generation و هر دو جزء Rid اضافه می‌کند. مسیر ثبت آزمایشی فقط Covered claim می‌پذیرد و پس از CAS همان transaction، مرز replay را ثبت می‌کند. rollback هر دو را برمی‌گرداند؛ generation متفاوت و cursor عقب‌تر رد می‌شوند. نوشتن عادی revision را تغییر می‌دهد و certificate قبلی عمداً invalid باقی می‌ماند تا به‌عنوان legacy بدون certificate تفسیر نشود. محدوده sequence مطابق پروتکل فعلی u16 است و ID خارج از آن رد می‌شود.
- مسیر واقعی group و workspace برای حالت آزمایشی از `save_generation_snapshot` مشترک استفاده می‌کند. claim قبل از خواندن، snapshot ثبت‌شده، witness و کل تاریخ retained در یک Redis script محدود (۵۱۲ پیام/۸ MiB)، کنترل generation و وجود boundary قبلی، کنترل revision پس از خواندن و replay با رد pending Yjs انجام می‌شوند. خواندن full و batch full نیز همین قرارداد را مصرف می‌کنند؛ generation/cursor ناسازگار، stream گم‌شده/trim شده/بیش از حد یا certificate invalid نتیجهٔ خطا دارند. مسیر workspace از watermark زمان‌بندی برای کشف object استفاده می‌کند و بازهٔ واقعی جدیدتر را می‌خواند. در flag آزمایشی مسیر indexing سابق در snapshot مشترک اجرا نمی‌شود و باید تکمیل شود.
- این coverage فقط مرز **مشاهده‌شده** را ثبت می‌کند؛ برای ردیف legacy بدون certificate بازپخش تاریخ کامل فعلی روی snapshot موجود ممکن است، ولی تاریخ قبل از ایجاد generation یا پیام از دست‌رفته قبل از اولین binding اثبات نمی‌شود. هیچ XDEL/XTRIM جدید یا پرش از پیام‌های قبل از cursor فعال نشده است. بازیابی legacy، ثبت نسل workspace در زمان ایجاد، حفظ identity در restore/failover، bounded pagination، retention و سازگاری writerهای عمومی بازند. flag عملیاتی خاموش بماند.
- فایل‌های اصلی `collab_db_ops.rs`، `collab_storage.rs`، `collab-stream/src/model.rs`، `mem_cache.rs`، `disk_cache.rs`، `collab_cache.rs`، `collab_store.rs`، `collab_manager.rs`، `group_init.rs` و migration؛ آزمون SQL rollback/monotonic cursor/generation/revision اضافه شد. دستور بعدی در Cloud legacy: `cargo test versioned_collab_replay_coverage`؛ نیازمند DB و کامپایل است و اجرا نشده. بررسی ایستای anchor و مسیر مصرف و شمار CSV انجام شد؛ checkout محلی، rustfmt، test، build، migration، Redis/S3 و QA اجرا نشدند.
- بازبینی نهایی: parser tagged از flag محیط برای آزمون مستقل شد و مسیر واقعی mem-cache از API صریح tagged استفاده می‌کند. سه آزمون parser برای sequence هم‌میلی‌ثانیه، tag گم‌شده/mixed، trim و پاسخ ناقص و یک آزمون مدل برای regression cursor/generation افزوده شدند؛ اجرا نشده‌اند. تابع can_advance_to در مسیر replay واقعی مصرف می‌شود. هیچ تغییر به Web/Flutter یا ۳۲۶ status داده نشده است.

- قدم بعد: تعریف enrollment و migration صریح نسل workspace از baseline تأییدشده، reader/writer عمومی و import با قرارداد revision و pagination، سپس پاک‌سازی مشروط دقیق بر اساس اثبات پوشش و ACL endpoint List. List ناقص است.


## P04.01 — بازبینی claim و شروع قرارداد generation در مسیرهای واقعی

- پس از CAS نیز انقضای claim در همان transaction دوباره کنترل می‌شود؛ اگر CAS پشت row lock منتظر مانده و زمان پایان یافته باشد، نتیجه rollback می‌شود. commit بعد از اعتبارسنجی ممکن است زمان ببرد؛ ادعای deadline مطلق یا fencing مشترک Redis نداریم. workspace snapshot از disk ثبت‌شده شروع می‌کند، خطای یک object مانع تلاش برای سایر objectها نمی‌شود و lease هر object صریح آزاد می‌شود؛ در انتها شکست جزئی گزارش می‌شود.
- در flag آزمایشی، دو مسیر واقعی append که از `UpdateStreamMessage::prepare_command` استفاده می‌کنند، به script تک‌کلیدی generation متصل‌اند؛ در ایجاد stream UUID تازه و در append بعدی generation tail واقعی استفاده می‌شود. stream موجود بدون tail معتبر/بدون tag رد می‌شود، نه اینکه migration حدسی انجام شود. خواندن workspace XRANGE و group XREAD پیش از فیلتر object، نبود/mixed/nil generation را رد می‌کنند. guarded append قدیمی بدون قرارداد نسل در این mode به conflict تبدیل می‌شود. برچسب هر entry اثبات اتصال snapshot ثبت‌شده به generation یا تاریخ پیش از ایجاد stream نیست؛ XDEL/XTRIM ایمن، ذخیرهٔ cursor کامل و بازیابی legacy همچنان بازند. flag عملیاتی خاموش بماند.
- آزمون‌های مدل برای mixed/legacy/nil generation اضافه شدند؛ اجرا نشده‌اند. ممیزی static مسیر prepare_command و دو خواننده و بررسی invariant CSV انجام شد؛ Redis واقعی، SQL، rustfmt و build اجرا نشده‌اند. فایل‌های `collab-stream/src/model.rs` و `client.rs`، `mem_cache.rs`، `disk_cache.rs`، `collab_cache.rs` و `collab_manager.rs` تغییر کردند.
- قدم بعد: تعریف migration صریح برای streamهای legacy و ثبت جفت generation/full cursor در همان commit snapshot، رد mismatch در خواندن و recovery و پاک‌سازی محدود بر اساس پوشش اثبات‌شده؛ قبل از این کار فعال‌سازی یا اتصال List endpoint ناامن است.


## P04.01 — claim پایگاه داده و حفاظت مسیر snapshot فضای کاری

- مسیر واقعی workspace snapshot قبلاً خطاهای replay و bulk را نادیده می‌گرفت و سپس XTRIM سراسری انجام می‌داد. اکنون خواندن پس از lease فضای کاری، پردازش تک‌موردی زیر همان lease per-object مورد استفادهٔ group، شرط نسخه پیش از replay، رد mixed type/pending Yjs و انتشار indexing فقط پس از commit انجام می‌شوند. خطا به caller می‌رسد و actor حتی پس از شکست زمان‌بندی بعدی را ثبت می‌کند. XTRIM سراسری update حذف شد (در legacy نیز)، و helper بدون مصرف‌کننده حذف شد؛ awareness trim مستقل باقی است. این تصمیم مصرف Redis را افزایش می‌دهد و نیاز به retention/capacity عملیاتی دارد؛ جایگزین GC امن نیست. XDEL group legacy همچنان باز و وابسته به lease غیراتمیک با پایگاه داده است.
- migration `20261203000200_collab_snapshot_claim.sql` claim مستقل PostgreSQL با token UUID و expiry ۶۰ ثانیه می‌افزاید. در mode آزمایشی، claim پیش از replay گرفته می‌شود؛ claim جدید قبلی را حتی بدون commit snapshot منسوخ می‌کند. بعد از upload، پیش از CAS، ردیف claim قفل و مالکیت و زمان DB بررسی می‌شود؛ commit/rollback قفل را آزاد می‌کند. این ترتیب writer منسوخ یا منقضی در زمان اعتبارسنجی را رد می‌کند؛ claim DB و lease Redis یک اتم نیستند و expiry در فاصله تا commit، failover، نسل stream، writerهای عمومی/قدیمی و ACL هنوز تضمین نشده‌اند. flag خاموش بماند.
- خواندن full در حالت آزمایشی دیگر به dirty timestamp یا timestamp ردیف به‌عنوان cursor اعتماد نمی‌کند: همهٔ updateهای باقی‌مانده replay و pending رد می‌شوند؛ batch full مسیر replay را برای همهٔ objectها انتخاب می‌کند. Rid inline آزمایشی صفر است تا cursor جعلی تولید نشود. parser Rid جزء اضافه/overflow را رد می‌کند و ترتیب sequence در یک میلی‌ثانیه حفظ می‌شود. هیچ نسل یا cursor پایدار معتبر ساخته نشده است؛ خواندن stream کامل ممکن است سنگین شود و تاریخ حذف‌شدهٔ قبلی را بازیابی نمی‌کند.
- فایل‌های اصلی: `collab_manager.rs`، `collab_cache.rs`، `disk_cache.rs`، `collab_db_ops.rs`، `collab_storage.rs`، `workspace.rs`، `collab-stream/src/client.rs`، `appflowy-proto/src/shared.rs` و migration. آزمون SQL claim supersession/expiry، آزمون snapshot نامعتبر و دو آزمون Rid اضافه شدند؛ اجرا نشده‌اند. دستور بعدی `cargo test versioned_collab_snapshot_claim` و تست‌های crateهای appflowy-proto/appflowy-collaborate؛ build، cargo/rustfmt و Redis/PG/S3/QA در این نوبت اجرا نشدند. بررسی anchorها، مسیر مصرف و شمار ۳۲۶ CSV در GitHub انجام شد.
- قدم بعد: generation صریح در append تمام writerها، اتصال شناسهٔ نسل به snapshot و cursor کامل ثبت‌شده، validation در replay و پاک‌سازی فقط با اثبات پوشش؛ سپس retention، import/cache، ACL و endpoint. List هنوز ناقص و حالت versioned غیرعملیاتی است.


## P04.01 — بازبینی نهایی قرارداد نسخه و سازگاری بازکردن List

- revision از sequence سراسری PostgreSQL تخصیص می‌یابد؛ ردیف‌های موجود بدون بازنویسی محتوا revision صفر دارند، ولی درج و تغییر بعدی مقدار یکتا می‌گیرد و بازساخت ردیف با همان OID به revision قبلی برنمی‌گردد. sequence در rollback ممکن است gap داشته باشد و cursor Redis نیست. قبل از upload نسخه‌دار payload بزرگ decode می‌شود و payload تهی رد می‌شود.
- نگاشت open_mode/side_peek در helper خالص مصرف‌شده توسط List وب جدا شد و آزمون Jest برای مقدارهای صریح، legacy true/false، مقدار ناشناخته و نبود تنظیم اضافه شد. دستور بعدی از apps/web: `pnpm test:unit -- list-open-mode`؛ اجرا نشد. آزمون SQL نیز اضافه شده ولی اجرا نشده است. flag آزمایشی خاموش بماند.
- عبارت قدیمی «بازساخت ردیف با همان revision» در گزارش‌های میانی با sequence اصلاح شده است؛ نسل Redis، انقضای lease و نویسنده‌های قدیمی همچنان بازند. هیچ commit میانی مستقل منتشر نمی‌شود؛ مجموعهٔ نهایی یک fast-forward است.


## P04.01 — شرط نسخه از پیش از بازپخش و دامنهٔ هویت

- در مسیر versioned آزمایشی، snapshot پس از اخذ lease و پیش از بازپخش Redis، شرط Missing یا Revision را از PostgreSQL می‌گیرد؛ `CollabStore::upsert_snapshot` همان شرط را تا SQL CAS حمل می‌کند. تغییر مشاهده‌شده پیش از upload زود رد می‌شود و CAS تغییر هنگام upload تا ثبت را رد می‌کند. حالت legacy همان مسیر قبلی است. در حالت آزمایشی، XDEL این مسیر پس از commit عمداً انجام نمی‌شود، زیرا lease و نسل/cursor Redis با commit اتمیک نیستند؛ مسیر XTRIM جداگانه همچنان باز و مانع rollout است. این کار fencing کامل نیست؛ lease منقضی بدون writer تازه، بازساخت ردیف با همان revision، writer قدیمی و cache/ACL همچنان ریسک‌اند.
- بررسی وجود collab برای مجوز از PostgreSQL انجام می‌شود؛ orphan S3 یا cache بدون ردیف، هویت ایجاد نمی‌کند و workspace دیگر رد می‌شود. tombstone همچنان هویت موجود است و مسیر نوشتن آن را رد می‌کند. حذف به workspace مقید شد؛ versioned/حالت آزمایشی فقط tombstone را ثبت می‌کند و GC/حذف فیزیکی فایل‌ها باز است. legacy delete هنوز کلید mutable را حذف می‌کند و race آن باید جداگانه حل شود.
- سه آزمون SQL در `tests/sql_test/versioned_collab_storage_test.rs` برای CAS دو transaction، rollback pointer، نوشتن SQL قدیمی، گذار inline، رقابت ایجاد، tombstone و rollback bulk اضافه شدند؛ هیچ S3 یا Redis واقعی در این آزمون‌ها شبیه‌سازی یا اجرا نشده است. چهار آزمون کوچک مدل revision/reference/key نیز موجودند. دستور بعدی در Cloud legacy: `cargo test versioned_collab_` (نیازمند DATABASE_URL آزمون، وابستگی‌ها و کامپایل؛ این نوبت اجرا نشد). بررسی anchor/مسیر مصرف و CSV ایستا انجام شد؛ rustfmt/compile/build/QA و migration اجرا نشدند.
- قدم بعد: تکمیل نسل stream و cursor کامل، fencing مستقل PostgreSQL/Redis، ممیزی XTRIM، مسیر versioned import writer و cacheهای جانبی؛ بازگردانی inline در محیط نگهداری پس از خواندن/اعتبارسنجی فایل معتبر و رفع legacy key کهنه، بدون حذف حدسی داده، باید در محیط آزمایش تمرین شود. سپس مجوز صفحه و endpoint List. flag production خاموش بماند.


## P04.01 — مرجع نسخه‌دار snapshot و جلوگیری از انتشار دادهٔ ثبت‌نشده

- migration افزایشی `20261203000100_collab_storage_revision.sql` به af_collab مرجع UUID فایل و revision شمارنده می‌افزاید؛ ردیف‌های قبلی بدون تغییر محتوا باقی می‌مانند. trigger تغییرهای محتوایی/حذف را شماره‌گذاری و نوشتن legacy روی ردیف دارای مرجع را رد می‌کند. خوانندهٔ قدیمی همچنان می‌تواند کلید mutable قدیمی را بخواند؛ نصب مختلط ایمن نیست.
- مسیر واقعی تک‌موردی، bulk و batch سرور به مسیر نسخه‌دار مشروط متصل‌اند. UUID مستقل برای هر upload و کلید جداگانه، فشرده‌سازی تمام EncodedCollab و انتظار برای آپلود، سپس INSERT مشروط یا UPDATE با revision مشاهده‌شده پیش از upload؛ شکست یا timeout در commit فایل بدون مرجع را حذف نمی‌کند. شرط از رقابت در بازهٔ upload تا ثبت حفاظت می‌کند، نه از candidate ساخته‌شده پیش از خواندن revision یا انقضای lease؛ CAS کامل CRDT، fencing و cursor/نسل هنوز بازند. flag `APPFLOWY_EXPERIMENTAL_VERSIONED_COLLAB_STORAGE=true` صرفاً برای آزمون کنترل‌شده تعریف شده و پیش‌فرض خاموش است؛ در محیط واقعی فعال نشود تا ممیزی writerها، readerها، ACL، ارتقا/بازگشت و آزمون شکست کامل شوند. با خاموش‌کردن flag پس از ثبت مرجع، بازگشت به reader قدیمی مجاز نیست.
- مسیر disk و import worker همیشه مرجع ثبت‌شده یا inline را می‌خوانند؛ برای فایل بیرونی revision و مرجع بعد از خواندن دوباره کنترل می‌شود و inline تازه اولویت دارد. در حالت نسخه‌دار مسیر snapshot cache تک‌موردی/گروهی از disk استفاده می‌کند و cache قدیمی منتشر نمی‌شود؛ این ممیزی همهٔ cacheهای جانبی نیست. legacy bulk همچنان ترتیب commit سپس upload دارد؛ تغییر آن بدون کلید immutable ممکن است فایل معتبر قبلی را بازنویسی کند. delete/GC نسخه‌دار و حذف workspace باید جداگانه طراحی شوند؛ فایل‌های نسخه‌دار بدون اثبات بی‌خطر بودن حذف نمی‌شوند.
- مستقل از flag، SQL تک و bulk رد شدن scope/type/deletion/reference را به خطا تبدیل می‌کنند؛ در مسیر bulk شناسهٔ تکراری رد می‌شود. batch فقط indexهای savepoint موفق پس از commit را به cache می‌دهد، خطای جزئی گزارش می‌شود؛ صف حافظه‌ای هنوز durable/retry-safe نیست. cache بیرون transaction قبل از commit منتشر نمی‌شود؛ import worker نیز cache پوشه و workspace database را تنها پس از commit invalidate می‌کند. خطای ارسال به صف به caller برمی‌گردد؛ cache قدیمی و رقابت invalidation همچنان نیازمند قرارداد revision هستند.
- وب: مقدار ناشناختهٔ صریح open_mode مانند Flutter به center برمی‌گردد؛ side_peek=false نیز center است، نبود metadata همچنان پیش‌فرض بومی وب را نگه می‌دارد. مسیر ذخیرهٔ تنظیمات cache همان dataSource را هدف می‌گیرد و پس از PATCH به‌جای انتشار خوش‌بینانه metadata مرجع را می‌خواند. PATCH هنوز CAS نیست؛ موفقیت PATCH همراه شکست readback وضعیت نامعلوم دارد. Flutter بدون تغییر است. endpoint جدید به‌دلیل ACL صفحه، قفل و قرارداد stream/snapshot باز متصل نشد.
- فایل‌های اصلی: migration، `collab_db_ops.rs`، `disk_cache.rs`، `collab_cache.rs`، `collab_store.rs`، `import_worker/worker.rs` و `apps/web/src/application/database-yjs/list-view-settings.ts`. سه آزمون Rust مدل reference/revision/key جایگزین آزمون‌های timestamp-only قبلی شده‌اند؛ اجرا نشده‌اند. anchorها، مسیرهای مصرف و شمار CSV با GitHub بررسی شدند. checkout محلی، rustfmt، test، build، PostgreSQL/S3/Redis و QA واقعی در دسترس نبودند.
- قدم بعد: تمرین migration و rollout با همهٔ سرویس‌ها خاموش، آزمون CAS دو transaction و شکست upload/commit و legacy writer، سپس انتقال revision از خواندن snapshot واقعی تا commit و پاک‌سازی Redis با نسل/cursor و مجوز؛ طراحی rollback و GC قبل از فعال‌سازی. List ناقص است.


## P04.01 — انتخاب منبع ذخیرهٔ ثبت‌شده و جلوگیری از حذف دیرهنگام فایل

- در خواندن تک‌موردی Cloud legacy، ردیف PostgreSQL با workspace، object و partition معتبر خوانده می‌شود؛ ردیف inline غیرتهی منبع اصلی است و فقط placeholder خالی و حذف‌نشده اجازهٔ خواندن کلید قدیمی S3 می‌دهد. بعد از دریافت S3 حتی در صورت خطای دریافت، ردیف دوباره بررسی می‌شود؛ inline تازه اولویت دارد، حذف/نبود ردیف رد می‌شود و تغییر timestamp در placeholder خطا می‌دهد. timestamp یکسان اثبات نسل یا نسخهٔ S3 نیست. cursor قدیمی S3 عمداً ساخته نمی‌شود.
- مسیر batch disk همین خواندن را با حداکثر ۱۶ درخواست هم‌زمان استفاده می‌کند و خطای هر object را برمی‌گرداند. مسیر created-since نیز فقط برای placeholderهای واقعی از همان خواندن استفاده می‌کند؛ مقدار زمان ردیف برای S3 بدون cursor حفظ می‌شود. batch به جای query گروهی از queryهای تک‌موردی استفاده می‌کند و هزینهٔ آن باید اندازه‌گیری شود.
- حذف async کلید mutable S3 پس از انتقال bulk به inline حذف شد؛ ممکن بود writer تازه از همان کلید استفاده کند. فایل قدیمی عمداً باقی می‌ماند؛ GC نسخه‌دار، هزینهٔ نگهداری و مسیرهای حذف/retention نیازمند بررسی‌اند. استقرار مختلط reader قدیمی S3-first و reader تازه ایمن نیست. ترتیب bulk upload/commit، overwrite کلید mutable، cache، fencing و ACL صفحه هنوز بازند. این تغییر اتصال endpoint List یا برابری وب/Flutter نیست.
- فایل‌های اصلی `services/cloud-legacy/libs/database/src/collab/collab_db_ops.rs` و `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/disk_cache.rs` هستند. سه آزمون Rust برای تصمیم پس از خواندن S3 افزوده شد؛ اجرا نشده‌اند. بررسی ایستای anchorها، مسیرهای خواندن، محدودیت concurrency و شمار CSV با GitHub انجام شد؛ checkout محلی، cargo/rustfmt، PostgreSQL/S3/Redis، build و QA در دسترس نبودند و اجرا نشدند.
- قدم بعد: طراحی storage reference نسخه‌دار با کلید immutable S3 و ثبت pointer در همان transaction PostgreSQL، بررسی تمام writerها و readerها (از جمله bulk، delete، cache و migration دادهٔ legacy)، fencing و cursor/نسل؛ سپس ACL و endpoint مشروط. تا تأیید چنددستگاهی List ناقص است.


## P04.01 — انتظار برای ذخیرهٔ فایل بزرگ snapshot

- مسیر تک‌موردی `CollabDiskCache::upsert_collab_with_transaction` برای snapshotهای بزرگ اکنون منتظر پایان بارگذاری S3 می‌ماند و خطای نهایی را برمی‌گرداند؛ پیش‌تر بارگذاری جداگانه شروع می‌شد و helper پس از برخی خطاها نیز موفقیت گزارش می‌کرد. در مسیر snapshot، خطای بارگذاری مانع ادامهٔ پاک‌سازی پیام‌های Redis می‌شود. بارگذاری موفق هنوز با commit PostgreSQL اتمیک نیست و اگر commit بعدی شکست بخورد ممکن است فایل S3 تغییر کرده باشد.
- بررسی نشان داد خواندن تک‌موردی ابتدا S3 را می‌خواند، در حالی که مسیر نوشتن تک‌موردی فایل S3 قدیمی را در انتقال به PostgreSQL حذف نمی‌کند؛ بازخوانی نسخهٔ قدیمی در این گذار نیازمند اصلاح و بررسی است. مسیر batch نیز چرخهٔ جداگانه دارد. fencing ذخیرهٔ خارجی، نسخه‌گذاری snapshot/cursor، Redis Cluster، writer قدیمی و ACL صفحه همچنان بازند؛ endpoint List متصل نشده است.
- فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/disk_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، S3/Redis و QA اجرا نشده‌اند. گام بعد: اصلاح انتخاب منبع در گذار S3/PostgreSQL همراه قرارداد اتمیک نسخهٔ snapshot و سپس fencing و ACL.


## P04.01 — کنترل مالکیت lease هنگام پاک‌سازی snapshot

- شناسهٔ lease به UUID تصادفی تغییر کرد تا دو دریافت پشت‌سرهم در یک میلی‌ثانیه از token یکسان استفاده نکنند. ذخیرهٔ snapshot پیش از نوشتن، مالکیت lease را بررسی می‌کند؛ پاک‌سازی پیام‌ها نیز در دسته‌های حداکثر ۵۱۲تایی با مقایسهٔ token و XDEL در یک script Redis انجام می‌شود. از دست رفتن lease یا خطا جلوی حذف‌های بعدی را می‌گیرد و خطا گزارش می‌شود؛ دسته‌های قبلی ممکن است قبلاً حذف شده باشند.
- بررسی پیش از نوشتن اتمیک با PostgreSQL/S3 نیست و fencing واقعیِ ذخیره ایجاد نمی‌کند؛ انقضای lease میان بررسی و نوشتن، writer قدیمی، بازساخت stream، XTRIM و مجوز صفحه همچنان بازند. script دارای دو کلید است و سازگاری آن با Redis Cluster و استقرار واقعی بررسی نشده است. شرط جریان کامل candidate پس از پاک‌سازی معمول همچنان کافی نیست و endpoint جدیدی متصل نشده است.
- فایل‌های `services/cloud-legacy/libs/collab-stream/src/lease.rs` و `services/cloud-legacy/services/appflowy-collaborate/src/group/group_init.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: fencing واقعی ذخیرهٔ snapshot و قرارداد cursor/نسل در همهٔ writerها و پاک‌سازی، سپس ACL صفحه و اتصال مشروط.


## P04.01 — محافظت ذخیرهٔ واقعی snapshot در Cloud legacy

- در `group_init.rs` ذخیرهٔ snapshot در صورت وجود update یا delete وابسته و ناتمام Yjs با خطا متوقف می‌شود؛ چون `encode_diff` آن داده‌ها را در خروجی نمی‌گذارد، در این حالت پیام‌های مربوط در Redis حذف نمی‌شوند تا در نوبت بعد امکان بازپخش پس از دریافت وابستگی‌ها وجود داشته باشد. داده‌ای که پیش از این تغییر از دست رفته باشد با این اصلاح بازیابی نمی‌شود.
- lease هر collab پیش از خواندن snapshot و updateها گرفته می‌شود تا رقابت نسخهٔ قدیمی میان writerهای به‌روز کمتر شود. lease کنونی ۶۰ ثانیه است و fencing یا تمدید ندارد؛ انقضا، writer قدیمی، مسیرهای دیگر، منشأ snapshot، ACL صفحه و commit اتمیک همچنان نیازمند راهکار و بررسی اجرایی‌اند. شرط جریان کامل candidate پس از پاک‌سازی معمول همچنان برقرار نیست و endpoint جدیدی متصل نشده است.
- فایل `services/cloud-legacy/services/appflowy-collaborate/src/group/group_init.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: fencing و قرارداد snapshot/cursor/نسل stream در همهٔ writerها و پاک‌سازی، سپس ACL صفحه و اتصال مشروط.


## P04.01 — وضعیت ویرایش تنظیمات List وب و محدودیت جریان سرور

- گزینه‌های تراکم، پیش‌نمایش، رنگ، ویژگی‌های کارت و روش بازکردن List وب تا خواندن metadata معتبر و فراهم‌بودن مسیر ذخیره غیرفعال می‌مانند. صفحهٔ قفل‌شده، حالت فقط‌خواندنی، history و نبود مجوز ویرایش نیز کنترل‌ها را غیرفعال می‌کنند؛ تغییر مجوز هنگام بازبودن منوی ویژگی‌ها گزینه‌های آن را هم غیرفعال می‌کند. خواندن دادهٔ خراب بخش Gallery مانع ویرایش تنظیمات مستقل List نمی‌شود. مجوز و قفل دوباره هنگام ذخیره نیز بررسی می‌شوند؛ این بررسی جایگزین CAS سروری نیست.
- بررسی Cloud legacy نشان داد `group_init.rs::save_attempt` پس از ذخیرهٔ snapshot، entryهای اعمال‌شده را با XDEL پاک می‌کند و `collab_manager.rs::prune_updates` نیز XTRIM دارد؛ بنابراین شرط تاریخچهٔ کامل candidate آزمایشی برای جریان‌های پاک‌سازی‌شده معمولاً برقرار نیست. زمان cache هم cursor کامل نیست. پیش از اتصال واقعی باید نگهداری snapshot و cursor/نسل معتبر و هماهنگی با حذف entryها و همهٔ نویسنده‌ها طراحی و پیاده‌سازی شود؛ ACL صفحه و بررسی اتمیک مجوز/قفل همچنان بازند.
- فایل‌های `apps/web/src/application/database-yjs/list-view-settings.ts` و `apps/web/src/components/database/components/settings/ListLayoutSettings.tsx` و اسناد P04 تغییر کردند. `git diff --check` و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build و QA اجرا نشده‌اند. گام بعد: قرارداد snapshot/cursor و نسل stream همراه با هماهنگی ذخیره، پاک‌سازی و ACL صفحه پیش از endpoint.


## P04.01 — دریافت آزمایشی snapshot و جریان از سرور

- تابع `prepare_cached_unverified_list_settings_draft` پس از بررسی نقش workspace و قالب درخواست، snapshot پوشه را از cache سرور و جریان کامل را با خواندن محدود Redis دریافت و به بازپخش آزمایشی متصل می‌کند. اندازهٔ snapshot و جریان هرکدام حداکثر ۸ مگابایت و تعداد entryهای جریان حداکثر ۵۱۲ است؛ خطا یا عبور از سقف بدون fallback رد می‌شود. نقش دوباره در مسیر آماده‌سازی کنترل می‌شود.
- زمان snapshot موجود ممکن است از PostgreSQL آمده باشد یا شمارهٔ sequence جریان را حفظ نکند؛ این دریافت اثبات منشأ یا نسل مشترک stream نیست. احراز هویت caller، ACL صفحه، بررسی اتمیک مجوز/قفل و commit هنوز بازند و تابع به endpoint یا ذخیره متصل نیست. فایل `services/cloud-legacy/src/biz/workspace/list_settings_draft.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد نسل stream و ACL صفحه پیش از هر اتصال واقعی.


## P04.01 — مقایسهٔ ساختاری نتیجهٔ بازپخش

- مقایسهٔ byte به byte نسخهٔ ترکیبی با جریان مستقل به مقایسهٔ `StateVector` و `Update` بازخوانی‌شدهٔ Yrs تغییر کرد. ترتیب متفاوت نگهداری clientها در encoding دیگر به‌تنهایی سبب رد نمی‌شود؛ اختلاف محتوای بلوک‌ها یا مجموعهٔ حذف‌ها همچنان رد می‌شود. تفاوت شکل بلوک‌های معادل ممکن است همچنان رد محافظه‌کارانه بدهد.
- این مقایسه اثبات منشأ snapshot، نسل stream، ACL صفحه یا هم‌زمانی commit نیست و هیچ endpoint یا مسیر ذخیره‌ای به آن متصل نشده است. فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد منشأ و نسل stream، ACL صفحه و بررسی اتمیک پیش از commit.


## P04.01 — رد تفاوت محتوای snapshot و بازپخش مستقل

- ساعت درج و بازه‌های حذف به‌تنهایی یکسان‌بودن محتوای شناسه‌های مشترک را اثبات نمی‌کنند. بازپخش آزمایشی اکنون پس از ترکیب snapshot با جریان، state vector و bytes نتیجه را با بازپخش مستقل جریان مقایسه و تفاوت را رد می‌کند؛ خروجی پذیرفته‌شده خود بازپخش مستقل جریان است. تفاوت نحوهٔ encode ممکن است دادهٔ معادل و سالم را نیز محافظه‌کارانه رد کند.
- این شرط منشأ snapshot، حذف و ساخت مجدد stream، ACL صفحه یا هم‌زمانی commit را اثبات نمی‌کند؛ هیچ endpoint یا مسیر ذخیره‌ای به آن متصل نیست. فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد منشأ و نسل stream، ACL صفحه و بررسی اتمیک پیش از commit.


## P04.01 — مقایسهٔ حذف‌های snapshot و جریان

- بازپخش آزمایشی Cloud legacy علاوه بر ساعت‌های درج، مجموعهٔ بازه‌های حذف‌شدهٔ snapshot و جریان مستقل را از دادهٔ بازسازی‌شده به دست می‌آورد؛ اگر جریان همهٔ حذف‌های مشاهده‌شده در snapshot را پوشش ندهد candidate رد می‌شود. دادهٔ Yjs در انتظار هنگام بازسازی رد می‌شود؛ این شرط محافظه‌کارانه می‌تواند برخی داده‌های سالم را نیز رد کند.
- این مقایسه منشأ snapshot، حذف و ساخت مجدد stream، ACL صفحه یا هم‌زمانی commit را اثبات نمی‌کند؛ هیچ endpoint یا مسیر ذخیره‌ای به آن متصل نیست. فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد منشأ و نسل stream، ACL صفحه و بررسی اتمیک پیش از commit.


## P04.01 — مقایسهٔ ساعت‌های درج snapshot و جریان

- بازپخش آزمایشی Cloud legacy نسخهٔ snapshot را از bytes واقعی بازسازی و جریان کامل گزارش‌شده را مستقل از آن بازپخش می‌کند؛ اگر ساعت درج هر client در جریان، snapshot را پوشش ندهد candidate رد می‌شود. در هر دو بازپخش update/delete ناتمام رد می‌شود؛ state vector ذخیره‌شدهٔ جداگانه به‌عنوان منبع حقیقت فرض نمی‌شود. این شرط محافظه‌کارانه ممکن است جریان‌های سالمی را که تاریخچهٔ اولیه در stream ندارند رد کند.
- state vector حذف‌ها را اثبات نمی‌کند و این مقایسه منشأ snapshot، حذف و ساخت مجدد stream، ACL صفحه یا هم‌زمانی commit را تضمین نمی‌کند. مسیر هنوز آزمایشی و بدون endpoint است. فایل‌های `services/cloud-legacy/libs/collab-stream/src/model.rs` و `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد منشأ و نسل stream، ACL و revalidation پیش از commit.


## P04.01 — ترکیب آزمایشی درخواست و بازپخش List

- `prepare_unverified_list_settings_draft` parser درخواست، بازپخش bounded جریان کامل، ساخت update روی کپی پوشه و بررسی نقش strong workspace را به یک مسیر آزمایشی متصل می‌کند؛ پردازش Yjs در worker انجام و نقش پس از آن دوباره بررسی می‌شود. در خطا یا بازپخش ناقص هیچ fallback به نوشتن بدون شرط انجام نمی‌شود.
- این تابع نه route است و نه مجوز یا commit: uid، snapshot و stream را caller عرضه می‌کند و اصالت آن‌ها، نسل stream، ACL صفحه و کنترل اتمیک مجوز/قفل هنوز اثبات نشده‌اند؛ خروجی نباید منتشر شود. List بومی وب و اتصال کلاینت‌ها نیز بازند. فایل‌های `services/cloud-legacy/src/biz/workspace/list_settings_draft.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: تأمین snapshot/witness معتبر و ACL صفحه پیش از هر endpoint یا commit.


## P04.01 — پیش‌بررسی نقش workspace برای candidate

- `preflight_unverified_list_settings` فقط وقتی کنترل دسترسی workspace در تنظیمات فعال است، نقش Member را با مسیر strong پیش و پس از آماده‌سازی candidate بررسی می‌کند. شناسهٔ نامعتبر، policy ناموفق و پیکربندی غیرفعال رد می‌شوند. هویت uid باید از احراز هویت caller بیاید و خود این تابع هویت را تأیید نمی‌کند.
- این پیش‌بررسی مجوز صفحه یا اجازهٔ commit نیست: provider قدیمی collab فقط نقش workspace را می‌سنجد؛ ACL صفحه، snapshot معتبر، نسل stream و تغییر هم‌زمان policy/قفل هنوز بازند. route متصل نشده و هیچ داده‌ای ذخیره نمی‌شود. فایل‌های `services/cloud-legacy/src/biz/workspace/list_settings_preflight.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد ACL صفحه و تضمین snapshot/نسل و revalidation اتمیک پیش از endpoint.


## P04.01 — قرارداد درخواست تغییر تنظیمات List

- parser مستقل درخواست سرور برای یک تغییر نوع‌دار List اضافه شد: `expected_extra` حتی در حالت null باید صریح باشد، نوع و مقدار تغییر الزامی‌اند و فیلد ناشناخته، کلید تکراری، شناسهٔ نامعتبر/تکراری و اندازهٔ بیش از حد رد می‌شوند. محدودیت‌های شناسه و metadata با patch مشترک‌اند؛ درخواست چند تغییر هم‌زمان یا مقدار بدون نوع پذیرفته نمی‌شود.
- این فقط قرارداد داخلی است؛ route، ACL صفحه، snapshot معتبر، نسل stream و CAS به آن متصل نشده‌اند و تغییر کاربر ذخیره نمی‌شود. فایل‌های `services/cloud-legacy/src/biz/workspace/list_settings_request.rs`، `list_extra_change.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد ACL صفحه و snapshot قابل اعتماد، اتصال fail-closed endpoint و کلاینت‌ها پس از تأیید هم‌زمانی.


## P04.01 — ساخت آزمایشی update تنظیمات روی کپی پوشه

- `build_unverified_list_settings_update` یک پوشهٔ جداگانه از snapshot عرضه‌شده می‌سازد، دادهٔ Yjs در انتظار را رد و بررسی مسیر و patch محدود List را اجرا می‌کند؛ سپس update نسخهٔ ۱ می‌سازد و مقدار حاصل را دوباره می‌خواند. کپی عرضه‌شده و وضعیت زنده تغییر داده نمی‌شوند. این خروجی candidate تأییدنشده است و هیچ endpoint آن را منتشر نمی‌کند.
- منشأ snapshot، نسل stream، ACL صفحه، تغییر هم‌زمان مجوز/قفل و append اتمیک هنوز بازند؛ List بومی وب نیز با این قالب پذیرفته نمی‌شود. فایل `services/cloud-legacy/src/biz/workspace/list_settings_candidate.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: snapshot معتبر، ACL صفحه و revalidation هم‌زمان پیش از اتصال endpoint.


## P04.01 — اتصال بررسی مسیر و candidate تنظیمات List

- ماژول `list_settings_candidate` بررسی ساختاری مسیر صفحه را به تولید تغییر محدود metadata متصل می‌کند؛ فقط نمای Grid با نشانگر صریح `appflowy_database_view_kind=list` پذیرفته می‌شود و مقدار قبلی دقیقاً بررسی می‌شود. نتیجه شامل workspace، view، space و مقدار قبلی/پیشنهادی است تا در مرحلهٔ بعد دوباره بررسی شود. List بومی وب با قالب متفاوت هنوز از این مسیر پذیرفته نمی‌شود.
- این candidate مجوز یا CAS نیست و هیچ endpoint آن را مصرف نمی‌کند؛ ACL واقعی صفحه، snapshot معتبر، نسل stream و revalidation هم‌زمان هنوز بازند. فایل‌های `services/cloud-legacy/src/biz/workspace/list_settings_candidate.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد ACL صفحه و snapshot قابل اعتماد، سپس endpoint مشروط با سازگاری وب و Flutter.


## P04.01 — بررسی ساختاری مسیر صفحه برای تنظیمات List

- ماژول `list_view_path` در Cloud legacy زنجیرهٔ والد/فرزند را تا workspace با سقف عمق و کنترل چرخه بررسی می‌کند؛ صفحه یا والد حذف‌شده، قفل ثبت‌شده، marker خصوصی ناسازگار، فضای خصوصی متعلق به دیگری و metadata ناسالم رد می‌شوند. فضای خصوصی فقط با تطابق marker شخصی و سازنده پذیرفته می‌شود؛ ساختارهای قدیمی یا مبهم ممکن است محافظه‌کارانه رد شوند.
- این صرفاً بررسی ساختاری snapshot عرضه‌شده است، مجوز نهایی نیست: نقش workspace، ACL صفحه، صحت snapshot، تغییر هم‌زمان مجوز/قفل و نسل stream هنوز کنترل نشده‌اند. متد به endpoint وصل نیست و هیچ grant یا ذخیره‌ای انجام نمی‌دهد. فایل‌های `services/cloud-legacy/src/biz/workspace/list_view_path.rs`، `list_extra_change.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد ACL واقعی صفحه، اتصال به snapshot معتبر و کنترل هم‌زمانی پیش از endpoint.


## P04.01 — جلوگیری از تخریب metadata ناشناس

- تغییر تنظیمات List در Cloud legacy با parser مبتنی بر RawValue کلید تکراری را در تمام objectهای تودرتو رد می‌کند و نمایش خام مقدار عضوهای دیگر، از جمله عددهای دقیق، را حفظ می‌کند؛ عمق و اندازهٔ metadata محدود است. ترتیب کلیدهای object ممکن است تغییر کند. feature موجود `raw_value` برای serde_json فعال شد؛ وابستگی با نسخهٔ جدید اضافه نشده است.
- این فقط candidate است و به endpoint وصل نیست؛ CAS، منشأ snapshot، نسل stream، قفل و مجوز صفحه بازند. فایل‌های `services/cloud-legacy/src/biz/workspace/list_extra_change.rs` و `services/cloud-legacy/Cargo.toml` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد مجوز صفحه و اتصال مشروط ایمن همراه بررسی اجرایی.


## P04.01 — آماده‌سازی تغییر محدود تنظیمات List در سرور

- ماژول `list_extra_change` در Cloud legacy برای تراکم، پیش‌نمایش، رنگ، ویژگی‌های کارت و روش بازکردن صفحه عملیات نوع‌دار دارد؛ مقدار قبلی را دقیق مقایسه، طول metadata و شناسه‌ها و تعداد/تکرار ویژگی‌ها را محدود و عضوهای دیگر JSON را حفظ می‌کند. metadata ناسالم و مقدار نامعتبر رد می‌شود. JSON بازنویسی می‌شود و parser فعلی کلید تکراری JSON را تشخیص نمی‌دهد؛ قبل از استفادهٔ واقعی باید این مورد نیز مسدود شود.
- این فقط تولید candidate است، نه CAS یا بررسی مجوز. ممیزی نشان داد `CollabAccessControlImpl::enforce_action` شناسهٔ object را نادیده می‌گیرد و صرفاً نقش workspace را بررسی می‌کند؛ برای صفحهٔ خصوصی کافی نیست. ماژول به endpoint وصل نیست و قفل، دسترسی صفحه، منشأ snapshot و نسل stream هنوز باید تأیید شوند. فایل‌های `services/cloud-legacy/src/biz/workspace/list_extra_change.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: تشخیص JSON تکراری و قرارداد مجوز صفحه و اتصال مشروط ایمن.


## P04.01 — رد وابستگی‌های ناتمام بازپخش پوشه

- بازسازی آزمایشی پوشه پیش از encode، `pending_update` و `pending_ds` را در تراکنش Yjs بررسی می‌کند و در صورت وابستگی یا حذف ناتمام با خطا متوقف می‌شود؛ `encode_diff` به‌تنهایی دادهٔ pending را حفظ نمی‌کند. سیاست سخت‌گیر فقط روی candidate جدید اعمال می‌شود و مسیرهای بازپخش موجود بدون تغییر رفتار باقی می‌مانند.
- منشأ snapshot، حذف/ساخت مجدد stream و مجوز صفحه هنوز تأیید نشده‌اند؛ مسیر candidate به endpoint یا ذخیرهٔ واقعی وصل نیست. فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد نسل stream و منشأ snapshot، بررسی مجوز و endpoint مشروط پیش از اتصال کلاینت‌ها.


## P04.01 — بازپخش آزمایشی جریان کامل پوشه

- `CollabCache::replay_unverified_folder_candidate` در Cloud legacy فقط وقتی parser بازهٔ کامل incarnation فعلی را گزارش کند، updateهای پوشهٔ workspace را روی snapshot عرضه‌شده بازپخش و ساختار حاصل را با سازندهٔ Folder بررسی می‌کند؛ type ناسازگار برای خود workspace رد می‌شود. نتیجه صراحتاً candidate تأییدنشده است و هیچ endpoint آن را مصرف نمی‌کند. فیلدهای بازه خصوصی شدند تا ساخت آن از بیرون مسیر parser اعتبارسنجی‌شده دور زده نشود.
- این کد منشأ snapshot، حذف و ساخت مجدد stream، وابستگی‌های Yjs در انتظار یا مجوز صفحه را تأیید نمی‌کند؛ بازپخش موفق به معنی CAS یا sync امن نیست. فایل‌های `services/cloud-legacy/libs/collab-stream/src/model.rs` و `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: تأیید provenance/generation و Yjs pending، سپس کنترل مجوز و endpoint مشروط.


## P04.01 — تشخیص محافظه‌کارانهٔ تاریخچهٔ کامل جریان

- witness جریان اکنون تعداد entryهای موجود Redis را نیز نگه می‌دارد و ثبت مشروط همهٔ پنج فیلد را بررسی می‌کند. پاسخ ناسازگار از نظر تعداد، اولین entry یا شناسهٔ حذف‌شده رد می‌شود. توابع جداگانه بررسی می‌کنند آیا Redis برای incarnation فعلی نبود حذف گزارش می‌کند و آیا پاسخ محدود تمام entryهای آن جریان را دربر دارد.
- این بررسی‌ها حذف و ساخت مجدد stream، دست‌کاری مدیریتی شمارنده، تعلق snapshot به همان نسل، کامل‌بودن snapshot یا مجوز صفحه را اثبات نمی‌کنند. هیچ endpoint یا کلاینتی به این کد متصل نیست؛ CAS و sync امن هنوز کامل نشده‌اند. فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد نسل stream و منشأ snapshot، سپس کنترل مجوز و اتصال fail-closed endpoint.


## P04.01 — اعتبارسنجی پاسخ بازهٔ جریان

- parser پاسخ Redis برای بازهٔ محدود اضافه شد: ساختار آرایه، witness، مرز snapshot و ترتیب شناسه‌ها و نبود فیلد تکراری را بررسی می‌کند؛ نوع collab و پرچم ناشناخته یا نامعتبر و پاسخ ناقص رد می‌شوند. پاسخ خالی Redis به‌عنوان وضعیت محافظه‌کارانه برگردانده می‌شود و به نوشتن بدون شرط تبدیل نمی‌شود.
- این parser کامل‌بودن updateهای حذف‌شده، منشأ snapshot، نسل stream یا دسترسی صفحه را اثبات نمی‌کند و هنوز به endpoint یا کلاینت وصل نیست. فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد پوشش snapshot و بازه، حفظ نسل stream و کنترل مجوز پیش از اتصال endpoint.


## P04.01 — خواندن محدود تغییرات همراه وضعیت جریان

- `UpdateStreamMessage::prepare_bounded_stream_read` برای Cloud legacy یک دستور Redis می‌سازد که witness و بازهٔ تغییرات workspace را در یک script می‌خواند. مرز snapshot در بازه لحاظ می‌شود تا update هم‌زمان در همان میلی‌ثانیه از قلم نیفتد؛ سقف درخواست ۵۱۲ update و ۸ مگابایت است و در تجاوز، نبود stream یا نبود فیلد لازم پاسخ خالی می‌دهد. محدودیت اندازه پس از دریافت بازه در script بررسی می‌شود و محدودیت حافظهٔ اولیهٔ Redis را تضمین نمی‌کند.
- این جزء هنوز به endpoint یا ذخیرهٔ کلاینت وصل نیست و درستی snapshot، کامل‌بودن بازه پس از pruning، نسل stream و مجوز صفحه را اثبات نمی‌کند؛ هیچ fallback بدون شرط مجاز نیست. فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: اثبات پوشش snapshot و بازه، حفظ نسل stream و کنترل مجوز پیش از اتصال endpoint.


## P04.01 — شناسایی تغییر و کوتاه‌شدن جریان سرور

- جزء ذخیرهٔ مشروط Cloud legacy اکنون یک witness شامل آخرین شناسه، شمار ورودی‌های افزوده‌شده، بیشترین شناسهٔ حذف‌شده و اولین ورودی را از XINFO در یک script می‌خواند؛ script ثبت، هر چهار مقدار را به‌صورت اتمیک با witness مقایسه می‌کند. پاسخ ناقص/نامعتبر، stream غایب یا Redis فاقد فیلدهای لازم رد می‌شود؛ خطا جایگزین نوشتن بدون شرط نمی‌شود.
- این مقایسه تغییرات و برخی حالت‌های حذف یا کوتاه‌شدن جریان را آشکار می‌کند، اما هم‌خوانی snapshot و witness، تشخیص قطعی حذف و ساخت مجدد stream، مجوز صفحه و مقاومت در برابر کلاینت قدیمی را ثابت نمی‌کند. هیچ endpoint یا مسیر ذخیره‌ای هنوز به این جزء وصل نشده است و CAS محصول کامل نیست.
- فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: snapshot معتبر در مرز witness، پروتکل نسل stream، مجوز و endpoint جداگانه با conflict پیش از اتصال کلاینت‌ها.


## P04.01 — جزء اتمیک جریان برای ذخیرهٔ مشروط

- در Cloud legacy، `UpdateStreamMessage::prepare_append_if_stream_unchanged` دستور Redis می‌سازد که `last-generated-id` جریان workspace را با cursor مورد انتظار مقایسه و XADD را در همان script اتمیک انجام می‌دهد. نبود جریان یا تغییر cursor نتیجهٔ خالی می‌دهد و خطای Redis باید به فراخواننده برگردد؛ هیچ fallback به نوشتن بدون شرط وجود ندارد. تغییر هر object در workspace نیز conflict محافظه‌کارانه ایجاد می‌کند.
- این فقط یک جزء زیرساختی است و به هیچ endpoint یا مسیر ذخیره متصل نشده است؛ شرط metadata و مجوز صفحه را بررسی نمی‌کند. گرفتن snapshot سازگار با cursor، حذف و ساخت مجدد stream، pruning و نویسنده‌های قدیمی باید پیش از استفاده حل و بررسی شوند؛ این تغییر CAS کامل یا sync امن را اثبات نمی‌کند.
- فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA چنددستگاهی اجرا نشده‌اند. گام بعد: پیاده‌سازی خواندن snapshot و cursor سازگار، کنترل مجوز و endpoint جداگانه با خطای conflict، سپس اتصال fail-closed کلاینت‌ها؛ سرور فعلی مستقر نشده است.


## P04.01 — روش بازکردن صفحهٔ List در وب

- انتخاب پنجرهٔ میانی، پنل کناری و صفحهٔ کامل برای List وب به تنظیمات متصل شد و مقدار صریح در `appflowy_gallery_view_settings.open_mode` به قالب Flutter ذخیره می‌شود؛ `side_peek` قدیمی نیز خوانده می‌شود. در نبود مقدار صریح، مقدار قبلی وب و پیش‌فرض موجود آن حفظ می‌شود. دکمهٔ پیش‌نمایش، حالت مطابق آیکن خود را درخواست می‌کند.
- مسیر بازکردن همچنان از resolver موجود عبور می‌کند؛ محدودیت‌های حالت فقط‌خواندنی، سند قفل‌شده، انتشار و موبایل حفظ شده‌اند. در ویجت داشبورد انتخاب و مسیر مستقل داشبورد حفظ شده است. این کار یکسان‌شدن layout وب و Flutter یا ذخیرهٔ اتمیک چنددستگاهی را ثابت نمی‌کند.
- فایل‌های `apps/web/src/application/database-yjs/context.ts`، `list-view-settings.ts`، `apps/web/src/application/types.ts`، `apps/web/src/components/database/Database.tsx`، `components/settings/ListLayoutSettings.tsx`، `list/List.tsx`، `list/ListRow.tsx` و `list/ListRowPeekButton.tsx` تغییر کردند. `git diff --check` و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build و اجرای واقعی انجام نشدند. گام بعد: قرارداد CAS در مسیر همگام‌سازی و سازگاری واقعی layout دو کلاینت، سپس QA دو دستگاه، مجوز، موبایل، RTL و تم.


## P04.01 — ویژگی‌های مستقل کارت List در وب

- وب تنظیم `appflowy_gallery_view_settings.visible_property_ids` را مانند کارت List/Gallery در Flutter می‌خواند: مقدار غایب از visibility نما پیروی می‌کند، آرایهٔ خالی فقط عنوان را نگه می‌دارد و انتخاب صریح می‌تواند property پنهان در جدول را روی کارت نشان دهد. عنوان و فیلد گروه طبق رفتار موجود کارت حفظ می‌شوند.
- منوی «ویژگی‌های کارت» با انتخاب مستقل و بازنشانی به visibility نما، ترجمهٔ فارسی/انگلیسی، حالت فقط‌خواندنی و history اضافه شد. نوشتن کلیدهای ناشناخته را حفظ و metadata ناسالم را رد می‌کند؛ از همان صف، بازخوانی و کنترل مجوز موجود استفاده می‌کند. این به معنی CAS سروری یا یکسان‌شدن مدل List بومی وب و Grid-backed Flutter نیست.
- فایل‌های `apps/web/src/application/database-yjs/list-view-settings.ts`، `apps/web/src/application/types.ts`، `apps/web/src/components/database/list/List.tsx`، `apps/web/src/components/database/components/settings/ListLayoutSettings.tsx` و ترجمه‌های `apps/web/src/@types/translations/fa.json` و `en.json` تغییر کردند. JSON/CSV و `git diff --check` بررسی شد؛ تست، تحلیل TypeScript، build و اجرای واقعی انجام نشدند. گام بعد: قرارداد CAS در مسیر همگام‌سازی و سازگاری واقعی قالب دو کلاینت؛ QA دو دستگاه، مجوز، RTL و تم همچنان باز است.


## P04.01 — پایداری و دسترسی تنظیمات و پیش‌نمایش List وب

- محدودهٔ cache تنظیمات به نشست، کاربر، فضای کاری و نما وابسته است؛ رویدادهای metadata، دسترسی و نشست آن را بی‌اعتبار می‌کنند و تا تأیید metadata پیش‌نمایش خاموش می‌ماند. نوشتن فقط کلیدهای تغییرکرده را حفظ و patch می‌کند، با بازخوانی و کنترل دوبارهٔ مجوز، قفل، نشست و تغییر مشاهده‌شدهٔ metadata؛ بین خواندن نهایی و نوشتن هنوز پنجرهٔ رقابت وجود دارد و این راهکار CAS سروری نیست.
- پیش‌نمایش سند فقط در محدودهٔ نشست، ردیف و نما نگهداری می‌شود؛ با تغییر مجوز/نشست پاک می‌شود، خواندن‌ها به چهار درخواست هم‌زمان محدودند و منبع ردیف برای بررسی سمت سرور ارسال می‌شود. در history سند زنده بازخوانی نمی‌شود؛ تصویر gallery، سقف ۱۲۰ بلوک/۲۴۰ نویسه و رعایت toggle بسته حفظ شده‌اند. این guardها اثبات امنیت یا همگام‌سازی عملی نیستند.
- فایل‌های `apps/web/src/application/database-yjs/list-view-settings.ts` و `apps/web/src/components/database/list/ListRowPreview.tsx` و اسناد P04 تغییر کردند. `git diff --check` و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build، اجرای برنامه و QA روی سرور انجام نشدند. گام بعد: قرارداد و اجرای CAS اتمیک server-side، سپس سازگاری واقعی Grid-backed Flutter و List وب؛ QA revoke، account switch، history، sync و RTL/light/dark همچنان باز است.


## پیشرفت P04.01 — Web List و قرارداد مشترک پیش‌نمایش

- Web List اکنون کلید Flutter `appflowy_list_view_settings` را از `View.extra` می‌خواند و تراکم ردیف و حالت‌های `none/cover/content/image` را per-view ذخیره می‌کند. خواندن content/image نزدیک viewport و با درخواست سرور انجام می‌شود؛ excerpt به ۱۲۰ بلوک/۲۴۰ نویسه محدود است و حالت image در نبود تصویر به متن برمی‌گردد. فارسی/RTL و ترجمهٔ fa/en پوشش داده شده‌اند.
- تنظیم `color_field_id` نیز در Web قابل انتخاب است؛ فقط propertyهای غیرعنوان Select/Multi-select پیشنهاد می‌شوند و نخستین مقدار انتخاب‌شده با tokenهای semantic روی سطح ردیف tint می‌دهد. تغییر رنگ فقط نمایش است و cell/schema را تغییر نمی‌دهد. با فعال یا نمایان‌شدن دوبارهٔ پنجره، تنظیمات تازهٔ List خوانده می‌شوند تا تغییر Flutter در view باز دیده شود؛ این refresh زنده نیست. ذخیرهٔ Web هنوز CAS بین Web و Flutter ندارد؛ هم‌زمانی چندکلاینت و QA روشن/تیره/RTL بازند.
- باز: revoke پس از بارگیری و هنگام بازماندن نما، همگام‌سازی تنظیمات بین دستگاه‌ها، QA روشن/تاریک و اجرایی، parity موبایل، List بومی Rust و صفحه‌بندی storage/query. این برش metadata قدیمی را مهاجرت یا حذف نمی‌کند.

ممیزی ایستای main محلی پس از ادغام بسته‌های آماده در **۲ دسامبر ۲۰۲۶**. کاتالوگ ۳۲۶ عنوان را پوشش می‌دهد؛ آزمون، build، Cloud و QA بصری در این نوبت اجرا نشدند. تست، build و QA runtime در این نوبت انجام نشده‌اند.

## نتیجهٔ کاتالوگ رسمی

| وضعیت در main محلی | تعداد |
|---|---:|
| غایب از این checkout | 115 |
| ناتمام یا فقط بخشی | 135 |
| موجود یا معادل | 69 |
| خارج از دامنهٔ مستقیم اپ | 7 |
| **جمع** | **326** |

همهٔ ۳۲۶ عنوان در [موجودی قابل فیلتر](notion-feature-inventory-326.fa.csv) و [ماتریس مالکیت](notion-feature-ownership-matrix.fa.csv) ثبت شده‌اند. ماتریس حوزه‌ها و وابستگی‌ها را مشخص می‌کند؛ شمارش شاخه‌ها و فاصله از main آن snapshot قدیمی و پیش از ادغام امروز است و برای واگذاری بعدی باید به‌روز شود.

در main محلی ادغام شدند: فرم‌های داخلی و دکمه‌های قالب؛ Chart و رنگ شرطی List؛ query و گروه‌بندی Formula/Rollup در Grid؛ Map؛ Calendar/Timeline و صفحه‌بندی نمایش Relation؛ بسته‌های Agent محلی؛ به‌روزرسانی‌های فارسی/RTL؛ و mirror ساختاری synced block فقط‌محلی با guardهای fail-closed برای ACL. این پیاده‌سازی‌ها به‌تنهایی برابری کامل با Notion یا آمادگی انتشار را ثابت نمی‌کنند.

## کارهای اصلی باقی‌مانده

- **صفحه‌بندی دیتابیس:** قرارداد API ثبت شده اما Grid هنوز DatabasePB.rows و RowCache کامل را هنگام بازشدن دریافت می‌کند؛ cursor، snapshot revisionدار و eventهای sparse-safe برای storage paging لازم‌اند.
- **Formula/Rollup:** query و grouping در Grid محلی‌اند؛ TextFilter برای همهٔ computed، NumberFilter برای Rollupهای عددی، و DateTimeFilter برای earliest/latest date پشتیبانی می‌شوند. metadata query v2 نسخهٔ v1 متنی را می‌خواند و نوع/نسخه/تعریف ناسازگار fail-closed است؛ کلاینت قدیمیِ v1-only نیز metadata v2 را رد می‌کند. Formula typed number/date، درصد Rollup، FieldType/Collab بومی، revision اتمیک بین snapshot و candidate rows، invalidation زندهٔ دیتابیس مقصد Rollup و پشتیبانی سایر نماها باقی‌اند. Codegen و Flutter QA نیز انجام نشده‌اند.
- **Sync و دسترسی ابری:** synced block فقط Local و همان workspace کار می‌کند. sync چندکاربر/دستگاه، write-through، snapshot پایدار پس از reopen و conflict حل نشده‌اند. برای Cloud باید ACL مؤثر/ارثی، تازگی و revoke در server واقعی تأیید شوند؛ قابلیت در این نسخه fail-closed است.
- **پیوند بلوک:** لینک داخلی ردشده در clipboard به متن ساده تبدیل می‌شود تا URL به preview network نرود؛ فهرست share محلی به‌تنهایی مجوز Cloud تازه/ارثی را اثبات نمی‌کند، پس Cloud/member/guest و revoke همچنان نیازمند ACL backend و QA هستند.
- **قالب ردیف دیتابیس:** مقادیر و بدنهٔ قالب پیش از هر مرحله مجوز/قفل را دوباره می‌سنجند و تغییر/حذف فیلد را بررسی می‌کنند؛ چندمرحله‌ای است و تراکنش اتمیک نیست، rollback قطعی/سند یتیم و مجوز backend نیازمند QA است. قالب معیوب با شناسهٔ تهی/تکراری رد می‌شود، اما ابزار تعمیر دادهٔ قدیمی وجود ندارد؛ مقدارهای پیش‌فرض ناشناخته هنگام ویرایش حفظ می‌شوند ولی هم‌زیستی کلاینت قدیمی و جدید باید QA شود.
- **Map:** پیاده‌سازی در main محلی به flutter_map و latlong2 وابسته است. flutter pub get به دلیل رد دسترسی registry در این محیط نتوانست pubspec.lock را به‌روز کند؛ Flutter CI در مخزن خودش pub get اجرا می‌کند، اما resolve، build و QA هنوز تأیید نشده‌اند.
- **فارسی و RTL:** شمارش ایستای فعلی ۱٬۷۵۶ برگ ترجمهٔ فارسیِ غایب نشان می‌دهد. ادامهٔ کار باید با call site و سپس QA واقعی RTL/LTR، موبایل/دسکتاپ و Light/Dark پیش برود.
- **Mermaid:** بلوک محلی برای graph/flowchart ساده با گره‌های پایه، جهت‌های اصلی، خط معمولی/ضخیم/چین‌چین، نشانگر دایره/ضربدر و labelهای `-->|label|` افزوده شده است؛ syntax پشتیبانی‌نشده به‌صورت منبع باقی می‌ماند. sequence/state/class diagram، directiveها، zoom/pan و QA واقعی هنوز کامل نیستند.
- **Quick capture:** از command palette در فضای جاری صفحهٔ سندی با عنوان و متن اولیه می‌سازد و آن را باز می‌کند؛ فارسی/انگلیسی و Markdown حفظ می‌شود. دسترسی از سیستم‌عامل/Share Extension، inbox مستقل و QA موبایل/دسکتاپ هنوز نیست.
- **فرم‌ها و Agentها:** فرم عمومی، انتشار/اعلان پاسخ و People schema؛ Agentهای مشترک، trigger/schedule و history همگام، هنوز به backend و کارهای جدا نیاز دارند.
- **QA و ادغام انتشار:** برای بسته‌های ادغام‌شده تست/analyze/build و QA چندنما، دسترسی، Sync و RTL اجرا نشده است؛ فقط بررسی‌های ایستای diff، JSON و CSV انجام شده‌اند.

«غایب» یعنی در مسیرهای بررسی‌شده کد متناظر پیدا نشد؛ «ناتمام» یعنی بخشی از جریان وجود دارد اما parity کامل یا اجرای Cloud/runtime تأیید نشده است. وضعیت سرور زنده و همهٔ سیستم‌عامل‌ها بررسی نشده‌اند.

## فهرست کامل قابلیت‌های غایب


### A

- Agent connected-app actions
- Agent instructions
- Agent MCP tools
- Agent Orchestration
- Agent permissions
- Agent run history
- Agent sharing and templates
- Agent templates
- Agent triggers
- AI Autofill
- AI connectors
- AI image generation/editing
- AI memory and personalization
- AI web search
- API
- API rate limits
- API webhooks
- Archive pages
- Asana importer
- Audit log
- Automation conditions
- Availability sharing

### B

- Booking links
- Bulk Editor
- Button property
- Button trigger

### C

- Calendar command menu
- Calendar mobile apps
- Column-based permissions Beta
- Confluence importer
- Connection allowlist
- Connections
- Connections management
- Content ownership transfer
- Contrast support
- Creation controls
- Custom Agents
- Custom domains
- Custom emoji uploads
- Custom HTML block

### D

- Dashboard view New (نمای مستقل روی Grid و چیدمان واکنش‌گرا اضافه شد؛ فیلتر مستقل تخت و منبع مستقل هر ویجت اضافه شد؛ کنترل‌های فعلی در fa/en هستند؛ فیلتر تودرتو و ترکیب چند منبع در یک کارت هنوز نیست)
- Dashboard widgets (کارت نمودار/KPI مستقل با تنظیم عرض، ارتفاع و ترتیب، افزودن، حذف، تکثیر و نام؛ Style، رنگ سری و حالت grouped/stacked Bar در تنظیمات همان کارت ذخیره می‌شوند؛ Drag & Drop با ذخیرهٔ ترتیب افزوده شد؛ متن کنترل‌های فعلی در fa/en است؛ انواع دیگر هنوز نیست)
- Data loss prevention
- Data residency
- Data retention
- Database automations
- Database sync
- Default enrollment
- Define variables
- Dependencies
- Domain management
- Duplicate public pages

### E

- Edit property
- Email notifications
- Enterprise key management Beta
- Evernote importer
- Export restrictions

### F

- Form notifications
- Forms on sites

### G

- Google Docs importer

### H

- HIPAA compliance
- HTML import

### I

- Inbox management with Notion Agent
- Insert blocks
- Internal integrations
- IP address restrictions

### L

- Legal hold
- Library
- Loom embed

### M

- Map view؛ در شاخهٔ مستقل P07 یک Map renderer واکنش‌گرا برای دسکتاپ/موبایل، tileهای OSM با attribution/User-Agent/cache، pan/zoom، marker تا ۱۰۰ ردیف، بازکردن صفحه از pin، انتخاب Map by و ویرایش/ذخیرهٔ نشانی و مختصات روی URL cell موجود اضافه شده است. این یک مسیر app-level سازگار با Collab فعلی است، نه FieldType یا CellData بومی Location؛ کلاینت قدیمی آن property را URL می‌بیند و migration انجام نشده. ساخت property صریح است؛ فهرست محلی عنوان/نشانی/مختصات را جست‌وجو می‌کند، با انتخاب ردیف مختصات‌دار نقشه روی آن می‌رود و نمای موبایل پنل‌های تمام‌ارتفاع دارد. جست‌وجوی آنلاین/geocoding، مکان جاری، فیلتر/مرتب‌سازی Place، page-open modes Map و QA/build بازند. pin فعلی Collab `4dfccef` است؛ upstream `be5aa89`/`7144295` Location ندارند و IDهای ۱۵/۱۶ را Person/Rollup مصرف می‌کنند. معیارها و محدودیت‌ها در [قرارداد Location](p07-location-field-contract.fa.md) و [گزارش P07 Map](p07-map-parity-design.fa.md) آمده‌اند؛ CSV row 174 عمداً ناتمام مانده است.
- Meeting audio recording Beta
- Meeting detection notifications Beta
- Meeting transcription Beta
- MFA enforcement
- Miro embed
- Mobile push notifications
- Mobile share extension
- Mobile widgets
- Monday.com importer
- Multi-source databases
- Multiple calendars

### N

- Navigation
- Network control
- No training on your data
- Notion Agent
- Notion Agents app
- Notion Calendar
- Notion CLI
- Notion Sites

### O

- OAuth for public integrations

### P

- Page added trigger
- Page analytics
- Participant identification Beta
- Presentation mode
- Property edited trigger
- Public integrations
- Public sharing restrictions

### Q

- Quip importer

### R

- Recurring templates
- Request access

### S

- SAML SSO
- Scheduled trigger
- Scheduling
- SCIM API
- SDK
- Searchable meeting notes Beta
- Seat and billing management
- Security and compliance
- Send email
- Send notification
- Send Slack notification
- SEO settings
- Session and device management
- Show confirmation
- Site analytics
- Skill templates
- Skills
- Sprints
- Sub-grouping
- Sub-items
- Suggested edits
- Synced block updates
- Synced blocks

### T

- Tabs Beta
- Transcription summary Beta
- Trello importer
- Two-step verification

### V

- Version history
- Video meeting join

### W

- Web Clipper
- Webhook actions
- Wiki
- Word importer
- Workers
- Workspace analytics

### Z

- ZIP/universal importer

## قابلیت‌های ناتمام یا دارای هم‌پوشانی جزئی


### A

- Advanced filters (گروه‌های تو در توی AND/OR با ویرایش و ذخیرهٔ واقعی در desktop/mobile و کنترل قفل و دسترسی؛ وب جابه‌جایی کشیدنی و سقف سه لایه را دارد. فیلتر Formula بر پایهٔ نوع نتیجه و Rollup بر پایهٔ نوع تجمیع در وب آزمون شده‌اند؛ تأیید اجرایی Cloud/runtime، QA نشست مجاز، موبایل، RTL و تم تیره باز است)
- Action item extraction Beta (وب موردهای صریح بخش اقدام‌های خلاصه را پیش‌نمایش می‌کند؛ موردهای انتخاب‌شده را به Todo واقعی و تیک‌نخورده در Notes همان جلسه می‌افزاید و متن/چک‌لیست Markdown را هم کپی می‌کند. استخراج معنایی از transcript یا ساخت task در دیتابیس ندارد؛ API فعلی `ai_enabled=false` و `enable_meeting=false` می‌دهد.)
- Agent knowledge
- AI chat history
- AI custom instructions
- AI editing
- AI meeting summaries
- AI model selection
- AI properties
- AI Q&A New
- AI translation
- AI writing
- Anonymous and named responses

### B

- Backups
- Bar charts (نمودار میله‌ای با شمارش ردیف یا تجمیع عددی و دسته‌بندی متن/انتخاب/چک‌باکس/عدد/تاریخ دارد؛ چهار معیار و subgroup دوم تا ۵۰ دسته به‌صورت سری مستقل در Bar واقعی رسم می‌شوند، با grouped/stacked و cumulative Sum/Count. محور تاریخ روز/ماه/سال بازهٔ خالی را حفظ می‌کند و فضای هر bucket را با طول واقعی زمان متناسب می‌سازد. computed property، multi-axis و QA کامل هنوز بازند)
- Block action
- Breadcrumb
- Button actions (بلوک دکمهٔ قالب سند تا ۸ action مرتب دارد: تنظیم property موجود ردیف برای RichText/Number/Checkbox/URL، درج Markdown یا ساخت صفحهٔ زیرمجموعه. تغییرها اتمی نیستند، trigger خودکار ندارد و propertyهای دیگر/QA بازند.)
- Button block (فرمت جدید action chain را در attributeهای بلوک نگه می‌دارد و legacy تک‌عملیاتی را می‌خواند؛ کلاینت قدیمی فقط نخستین action legacy را اجرا می‌کند و ممکن است هنگام ویرایش chain را حفظ نکند.)

### C

- Chart axes and colors (محور مقدار و تنظیمات ظاهر/رنگ در view/card موجودند؛ Bar افقی/عمودی و Line فاصلهٔ تاریخ را بر اساس طول واقعی بازهٔ روز/ماه/سال جلالی/میلادی می‌سازند و label/hit-test همان مختصات را دنبال می‌کنند؛ subgroup دوم تا ۵۰ دسته و حداکثر چهار معیار (۲۰۰ سری) با رنگ و visibility per-view/card وصل است؛ رنگ هر سری Bar/Line از semantic palette یا HEX کوتاه/بلند و RGB سه‌کاناله در `series_custom_colors` جداگانهٔ view/card ذخیره می‌شود؛ Automatic آن را پاک می‌کند و فرمت قدیمی `series_colors` حفظ است. در Bar با color-by-value مقدار شدت را می‌گیرد و رنگ سفارشی ته‌رنگ پایه است. بازهٔ شروع/پایان روزمحور با date picker بومی locale per-view/card ذخیره می‌شود؛ ردیف‌ها پیش از aggregation/cumulative برش می‌خورند، bucketهای مرزی روی روز انتخابی clip می‌شوند و بازهٔ بدون داده empty می‌ماند. سقف نمایش ۲۰۰ bucket است؛ multi-axis، alpha/RGBA و QA بازند؛ Line چندسری حالت stacked area دارد)
- Chart view (Bar/Line/Donut/KPI، چهار معیار، فیلترهای تودرتو و تنظیم per-view/card موجود است؛ Bar چندسری grouped/stacked و cumulative Sum/Count را حفظ می‌کند. Bar/Line تاریخ روز/ماه/سال جلالی/میلادی را به مختصات زمانی واقعی می‌برند؛ بازه‌های خالی تا ۲۰۰ مورد اخیر باقی می‌مانند و hit-test/labelها از همان مقیاس استفاده می‌کنند. subgroup دوم تا ۵۰ دسته (۴۹ + «سایر» در overflow) با حداکثر چهار معیار به داده و painter وصل است؛ metadata رنگ/visibility برای هر view یا Dashboard card مستقل است؛ رنگ semantic یا HEX/RGB هر سری Bar/Line نیز در همان metadata ذخیره می‌شود و color-by-value شدت را بر اساس مقدار اعمال می‌کند. بازهٔ شروع/پایان روزمحور با picker Jalali/Gregorian به‌صورت مستقل برای view/card ذخیره می‌شود؛ rowها پیش از aggregation/cumulative فیلتر و bucket مرزی clip می‌شوند؛ empty واقعی حفظ می‌شود. Line چندسری حالت stacked area با جمع مثبت/منفی جدا از صفر و شکست روی bucket کاملاً خالی دارد. فقط ۲۰۰ bucket اخیر نمایش داده می‌شود. computed property، multi-axis و QA بازند)
- Closed access
- Comment resolution — حل/بازکردن بحث ردیف با فیلتر نمایش بحث‌های حل‌شده؛ استقرار Cloud و بررسی اجرایی باقی است.
- Comments — بحث ردیف و پاسخ و ویرایش/حذف با ذخیرهٔ پایدار Local و افزونهٔ خصوصی Cloud؛ مجوز مستقل comment-only، نظرگذاری روی بلوک سند و استقرار/تأیید اجرایی باقی‌اند.
- Conditional color — Timeline اکنون رنگ‌بندی براساس property دارد؛ در ۲ دسامبر tint کارت List با یک property از نوع Select/Multi-select per-view اضافه شد و از رنگ option و semantic surface استفاده می‌کند. ruleهای چندگانه/شرطی برای متن، عدد، تاریخ، checkbox، relation/rollup و تعمیم به Board/Calendar/Feed هنوز نیست؛ این گام معادل کامل color rules در Notion نیست. جزئیات و ممیزی تمام viewها در [گزارش parity نماها](notion-view-parity-audit.fa.md).
- Copy link to block

### D

- Database events
- Database performance optimization
- Database search
- Database templates
- Donut charts (legend و بخش‌های دارای فضای کافی برچسب دسته/مقدار/درصد یا ترکیب آن‌ها را نشان می‌دهند؛ مجموع در مرکز اختیاری است؛ اندازهٔ حفره، ترتیب دستی بخش‌ها، رنگ دستی هر دسته و accent آغازگر پالت در metadata مستقل view/card ذخیره می‌شوند؛ منوی رنگ از surface/radius/spacing پوسته استفاده می‌کند و ۴۴px هدف لمس دارد؛ قوس‌های کوچک‌تر از حد fit و QA اجراشده باقی‌اند)
- Duplicate view

### E

- Edit pages
- Emoji reactions
- Enterprise search
- Event notifications

### F

- Feed view — نمای فید با metadata و visibility/filter/sort بومی Grid، خوانندهٔ صفحه‌بندی‌شدهٔ فقط‌خواندنی، قالب‌بندی متن، جدول سادهٔ متنی و فرمول ریاضی، تصاویر محلی مدیریت‌شده و Cloud هم‌مبدأ و خارجی، پیوست‌های سند و فیلد Media با دانلود محدود و اقدام صریح کاربر؛ نظرگذاری ردیف با Local و افزونهٔ Cloud اضافه شد؛ استقرار Cloud و مجوز comment-only، ارجاع صفحهٔ فرزند و دیتابیس‌های توکار با بازکردن مقصد و پیش‌نمایش نام/جدول محدود فقط‌خواندنی اضافه شد؛ Toggle محلی، فهرست مطالب، کپی کد، Callout، نمایش غیرفعال دکمهٔ قالب، پیش‌نمایش محتوای محدود صفحهٔ فرزند و کارت Embed با oEmbed متنی YouTube افزوده شدند؛ بلوک‌های ناشناخته در پیش‌نمایش محدود فرزند اکنون fallback ترجمه‌شده دارند و متنشان حفظ می‌شود؛ برد توکار با گروه‌بندی واقعی و agenda تقویم با تاریخ واقعی و محدودیت خواننده اضافه شد؛ رندر کامل انواع بلوک‌ها و propertyها، streaming و اجرای رسانهٔ خارجی درون برنامه و تأیید اجرایی/Cloud باقی‌اند؛ پخش داخلی فایل مستقیم صوت و ویدئو با media_kit و کنترل پخش و ذخیرهٔ موقت محدود پیاده شد (وابستگی‌ها هنوز resolve/build نشده‌اند).

- Figma embed
- File and image chat
- Find in page
- Form builder (پیش‌نمایش تعاملی تنظیمات ذخیره‌نشده بدون ایجاد ردیف؛ ارسال شبیه‌سازی‌شده صفحهٔ پایان runtime را نشان می‌دهد؛ عنوان و متن پایان از metadata بارگیری می‌شوند؛ برچسب و رنگ دکمهٔ ارسال هم در metadata ذخیره می‌شوند و رنگ از توکن‌های semantic پوسته است؛ کادر فرم به viewport و صفحه‌کلید واکنش نشان می‌دهد و متن بلند صفحهٔ پایان پیمایش می‌شود؛ emoji و شش جلد داخلی در preview/runtime نمایش داده می‌شوند؛ شرط نمایش چندگانهٔ Checkbox/SingleSelect/MultiSelect با AND/OR و به‌روزرسانی زندهٔ MultiSelect؛ metadata تک‌شرطی قدیمی همچنان خوانده می‌شود؛ سؤال انتخابی اجباری بدون گزینه قابل ذخیره نیست؛ ذخیره و ایجاد پاسخ پیش از mutation مجوز/قفل view را تازه بررسی می‌کنند و در حالت legacy قفل تازه می‌شود؛ نتیجهٔ picker دیررس پس از submit/dispose کنار گذاشته می‌شود و لغو داده را تغییر نمی‌دهد؛ XFile وب با path از نوع object URL بر پایهٔ bytes از event upload احرازشده و صف chunked عبور می‌کند؛ Local بومی bytes را ذخیره می‌کند؛ rollback موفق ردیف فایل‌های staged را best-effort پاک می‌کند و شکست rollback یا نتیجهٔ نامعلوم createRow submit مجدد را در همان dialog می‌بندد؛ idempotency backend برای retry پس از reopen/device ندارد؛ Local وب، codegen و QA upload بازند؛ انتشار عمومی و اعلان پاسخ هنوز نیست؛ سؤال Relation با بررسی canReadPage، انتخاب و جست‌وجوی محلی ردیف مقصد، سقف انتخاب و ثبت از event موجود پشتیبانی می‌شود)
- Form customization (عنوان و توضیح مستقل، ترتیب کشیدنی سؤال‌ها، عنوان/متن صفحهٔ پایان و تنظیم متن/رنگ دکمه در metadata نما؛ preview/runtime یک UI نهایی دارند؛ emoji فرم و شش جلد داخلی پشتیبانی می‌شوند؛ جلد سفارشی در Cloud و Local بومی پشتیبانی می‌شود؛ فایل قبلی پس از replace/remove برای حفظ viewهای کپی‌شده حذف نمی‌شود و احتمال فایل یتیم هست؛ Local Web storage پایدار ندارد؛ انتشار عمومی هنوز نیست)
- Form questions (عنوان سفارشی با fallback به نام property و توضیح اختیاری؛ پاسخ بلند متن، validator ایمیل RichText، ساعت اختیاری DateTime، نمایش select به‌صورت فهرست/کشویی و سقف انتخاب MultiSelect در metadata تنظیم می‌شوند؛ سقف نامعتبر رد می‌شود و ارقام فارسی/عربی تبدیل می‌شوند؛ schema پاسخ و ID گزینه‌ها تغییر نمی‌کنند؛ RichText validator ایمیل اختیاری دارد؛ نوع‌های پاسخ داخلی موجود؛ URL پاسخ داخلی فقط http/https می‌پذیرد و host بدون scheme را به https تفسیر می‌کند؛ گروه‌بندی هزارگان عدد پیش از نرمال‌سازی اعتبارسنجی می‌شود؛ XFile وب با path از نوع object URL ولی bytes قابل‌خواندن پیش از ساخت row خوانده می‌شود و Cloud workspace از event storage موجود upload می‌کند؛ خطای picker/خواندن ترجمه شده و Local وب پیش از row متوقف می‌شود؛ Relation با انتخاب ردیف‌های دیتابیس مقصد، سقف انتخاب و بررسی مجوز خواندن قبل از نمایش/ثبت اضافه شد؛ People، فرم عمومی و بخشی از گزینه‌های کامل Notion هنوز نیستند)
- Formula (فرمول‌های درون‌ردیفی با شناسهٔ ثابت property، توابع `let`/`lets` و `id()`، زنجیرهٔ متدهای متن/فهرست و دسترسی `current.prop()` به propertyهای عادی Relation؛ ذخیره در metadata همان view است و marker افزایشی نسخهٔ ۱ هنگام save می‌گیرد؛ metadata بی‌نسخه legacy خوانده می‌شود و نسخهٔ ناشناخته بارگذاری/بازنویسی نمی‌شود؛ تعارض تعریف یک property میان نماها باید در مهاجرت تشخیص داده شود و پشتیبانی backend هنوز محدود است)
- Formula editor (پنجرهٔ ساخت/ویرایش، درج ارجاع property و انتخاب property مقصد Relation دارد؛ ارجاع Formula همان ردیف با بررسی چرخه اضافه شده؛ ورودی Rollup همان ردیف افزوده شد؛ همهٔ توابع و Rollup تودرتوی مقصد هنوز نیستند)
- Freeze columns — منوی ستون در وب امکان ثابت‌کردن تا یک field id و لغو را دارد؛ مرز per-view در `layout_settings['0'].frozen_column_id` نگهداری می‌شود، range افقی ستون‌های خارج viewport را هم رندر می‌کند و `inset-inline-start` در RTL سمت راست را ثابت نگه می‌دارد. حفظ بقیهٔ تنظیمات Yjs و read-only guard با Jest ۹/۹ تست شد. build وب با ۱۰٬۳۱۳ ماژول موفق است و release `/srv/hambaft/web-release-grid-freeze-20261208` فعال شد؛ login، bundleها و Peyda روی دامنه smoke شدند. QA نشست واردشده/چندکلاینت و parity Flutter/Desktop هنوز باز است.
- Full-width pages

### G

- Gallery view (نمای کارت‌محور و تنظیم اندازهٔ کارت/جلد/propertyهای روی کارت، visibility مستقل هر view، Center/Side/Full page، group by Rust و خواندن summary/page گروه با revision در اپ شخصی ساخته شده؛ داده همچنان با layout از نوع Grid ذخیره می‌شود؛ DatabasePB/Grid و محاسبهٔ گروه در Rust همهٔ ردیف‌ها را materialize می‌کنند، پس صفحه‌بندی storage کامل نیست؛ پیش‌نمایش متنی محتوای سند واقعی دارد؛ پیش‌نمایش کامل رسانه/بلوک‌ها، Gallery بومی و QA باز است)
- Google Drive embed
- Guest management controls

### I

- Image editing and captions
- Inbox
- Invite controls

### L

- Line charts (گروه‌بندی روز/ماه/سال جلالی/میلادی تا ۲۰۰ bucket دارد؛ بازهٔ خالی حفظ و خط در مقدار ناموجود قطع می‌شود. مختصات هر نقطه در بازهٔ واقعی زمان قرار می‌گیرد، پس ماه‌ها/سال‌ها با مدت واقعی فاصله دارند؛ labelها نمونه‌برداری و hit-test متناسب‌اند. چهار معیار با subgroup دوم تا ۵۰ دسته قابل ترکیب است؛ cumulative Sum/Count برای هر سری حفظ می‌شود و رنگ هر سری از palette semantic یا HEX/RGB opaque مستقل انتخاب می‌شود. پنجرهٔ start/end روزمحور با تقویم بومی locale per-view/per-card ذخیره می‌شود؛ ردیف بیرون بازه پیش از تجمیع حذف، bucketهای لبه روی روز انتخابی clip و پنجرهٔ بدون ردیف empty می‌شود. stacked area چندسری مرز تجمعی مثبت/منفی و برچسب در میانهٔ هر ناحیه را رسم می‌کند؛ bucket بدون داده در همهٔ سری‌ها خط را قطع می‌کند. بالای ۲۰۰ bucket فقط آخرین ۲۰۰ مورد دیده می‌شود. computed properties و QA هنوز بازند)
- List view (نمای فهرست کارت‌محور شخصی بر پایهٔ Grid؛ تنظیم property مستقل، Center/Side/Full page، گروه‌بندی Rust، نمایش/پنهان‌کردن گروه بدون مقدار و تراکم ردیف فشرده/راحت در metadata همان view ذخیره می‌شوند؛ موبایل Center/Full page را نشان می‌دهد و Side در Center باز می‌شود؛ ردیف موبایل semantics button و عمل screen-reader دارد؛ native List در Rust و QA باز است؛ چک‌باکس popover برای پنهان/آشکارکردن گروه‌های مقدار‌دار با summary Rust و ذخیره از مسیر مجاز اضافه شد؛ گروه بدون مقدار کنترل جدا دارد) صفحه‌بندی گروه Flutter اکنون از summary/page استفاده می‌کند؛ storage و QA باز است. Flutter اکنون excerpt متن بدنهٔ ردیف را فقط‌خواندنی و بعد از guard دسترسی نمایش می‌دهد؛ متن خالی/بدون متن/بارگیری/دسترس‌ناپذیر ترجمه شده‌اند؛ پیش‌نمایش کامل رسانه و بلوک و QA باز است. در ۲ دسامبر، انتخاب per-view پیش‌نمایش List با حالت‌های بدون پیش‌نمایش/جلد/متن/تصویر اضافه شد؛ مقدار قدیمی همچنان متن را نشان می‌دهد. تصویر نخست از سند با مسیر رسانهٔ محدود و پس از guard دسترسی نمایش داده می‌شود و نبود تصویر به متن fallback می‌کند؛ QA تصویر، جلد و runtime باز است. List/Gallery image preview اکنون با پیمایش ترتیب سند تا ۲۰۰ بلوک تصویر را مستقل از سقف ۱۲ مورد Feed پیدا می‌کند و فرزندان Toggle بسته را نشان نمی‌دهد؛ پس از خواندن سند، preview فشرده ردیف و دسترسی view/سند را دوباره بررسی می‌کند. ترتیب/همگام‌سازی و مجوز Cloud نیازمند QA است؛ تصویر پس از ۲۰۰ بلوک به متن fallback می‌کند. وب: جهت List بر اساس زبان فعال تنظیم می‌شود؛ فاصلهٔ ردیف، کنترل صفحه‌بندی و گروه و فلش گروه برای RTL تنظیم شدند و عنوان/بارگیری/بازکردن ردیف و کنترل گروه در fa/en ترجمه شدند. این فقط بهبود رابط List بومی وب است؛ List سفارشی Grid-backed Flutter با List بومی وب مدل یکسانی ندارد و سازگاری metadata و همگام‌سازی هنوز پیاده نشده است؛ QA/runtime باز است. وب: در List بومی، کنترل نمایش آیکن صفحه به تنظیمات نما متصل است و کلید show_icon در layout_settings[4] با تاریخچهٔ Yjs ثبت می‌شود؛ حالت فقط‌خواندنی و metadata خراب نوشتن را می‌بندند. این تنظیم با List سفارشی Flutter همگام نشده؛ قرارداد و معیارها در p04-list-web-flutter-compatibility.fa.md ثبت شده و runtime/QA باز است. وب: List بومی اکنون جلد موجود صفحه را با GalleryPreview و مسیر تصویر احراز‌شده به‌صورت thumbnail کنار عنوان نشان می‌دهد؛ show_cover در layout_settings[4] per-view فعال/غیرفعال می‌شود، غیبت کلید پیش‌فرض true است و metadata خراب، حالت فقط‌خواندنی و history جلوی نوشتن را می‌گیرند. تغییرها در undo و sync فعلی Yjs ثبت می‌شوند؛ اتصال تنظیمات به List سفارشی Flutter و QA اجرایی/مجوز هنوز باز است. زیرساخت metadata: درخواست UpdateView یک precondition اختیاری expected_extra دریافت می‌کند؛ Flutter مقدار قبلی ViewPB.extra را می‌فرستد و Rust مقایسه و update را زیر همان folder write lock انجام می‌دهد؛ ناسازگاری، Conflict بازمی‌گرداند. این فقط مسیرهای manager با همان lock را پوشش می‌دهد؛ همگام‌سازی و CAS واقعی چنددستگاهی/Cloud و backend قدیمی هنوز ایمن فرض نمی‌شوند. کد generated protobuf باید در build بعدی دوباره تولید شود؛ تست/build/runtime اجرا نشده‌اند. برای جلوگیری از پذیرش بی‌صدای شرط توسط Rust قدیمی، مسیر ذخیرهٔ مشروط metadata از event مجزای UpdateViewExtraIfUnchanged=61 استفاده می‌کند؛ payload بدون expected_extra/extra یا دارای تغییرهای دیگر رد می‌شود و event قدیمی شرط را نمی‌پذیرد. dispatcher قدیمی handler این نام را ندارد؛ خطای decode آن نیز به failure تبدیل می‌شود. codegen هر دو binding/event، تست نسخهٔ مختلط و CAS سروری هنوز بازند.
- Link previews
- Linked view of data source
- Live database data
- Locked views
- Login methods

### M

- Map embed
- Markdown import
- MCP
- MCP connections

### N

- Notification settings
- Number charts (کارت KPI بدون گروه‌بندی و محاسبه از ردیف‌های واقعی نما هست؛ Dashboard چندکارت با منبع مستقل هر KPI اضافه شد؛ محاسبهٔ ترکیبی چند منبع هنوز نیست)

### O

- Offline access
- Open access
- Open page, form, or URL
- Open pages in preview mode
- Owners

### P

- Page font options
- Page layout
- Page management
- Page permission defaults
- Permissions
- Presence indicators
- Private access
- Profile New
- Property defaults
- Property visibility
- Public page publishing

### Q

- Quick filters
- Quick find

### R

- Rollup (اتصال Relation به یک property مقصد و محاسبهٔ نمایش مقدار، شمارش، درصد خالی، آمار عددی و بازه/قدیمی‌ترین/جدیدترین تاریخ؛ ذخیرهٔ جدید Relation، مقصد و نوع aggregation را بازبینی می‌کند و marker افزایشی نسخهٔ ۱ می‌گیرد؛ metadata بی‌نسخه legacy خوانده می‌شود و نسخهٔ ناشناخته بازنویسی نمی‌شود، اما مدل بومی و استفاده در فیلتر/مرتب‌سازی backend هنوز نیست)
- Restricted member
- Role-based access
- Row page templates

### S

- Search engine indexing
- Search filters
- Share links
- Shareable forms
- Sharing permissions
- Sidebar edit controls
- Site themes and styling
- Stacked and grouped charts (Bar چندسری grouped/stacked با محور مثبت/منفی و persistence مستقل view/card دارد. subgroup دوم تا ۵۰ دسته با حداکثر چهار معیار ترکیب شده و grouped/stacked/cumulative Sum/Count در مسیر واقعی query و painter حفظ می‌شود؛ «سایر» slot آخر overflow است و رنگ semantic یا HEX/RGB دلخواه برای هر سری grouped/stacked اعمال می‌شود. در Bar تاریخ‌محور start/end روزمحور پیش از aggregation/cumulative اعمال می‌شوند و bucketهای ابتدا/انتها با روز دقیق clip می‌شوند. Line چندسری stacked area دارد؛ مقدارهای مثبت و منفی جدا از صفر روی هم می‌نشینند، مرزها با خط نرم هماهنگ‌اند و bucketی که همهٔ سری‌ها خالی‌اند اتصال را قطع می‌کند. computed property و QA بازند)

### T

- Tabbed view
- Teamspaces
- Template buttons (درج بلوک یا ساخت صفحهٔ زیرمجموعه پیاده شده؛ زنجیرهٔ actionها و اتصال به دیتابیس هنوز نیست)
- Template gallery
- Time zone support
- Timeline view (تاریخ شروع و ویژگی اختیاری پایان، مقیاس هفته/ماه/سه‌ماهه/سال، جابه‌جایی کارت، تغییر ابتدا/انتهای بازه و ایجاد صفحهٔ زمان‌دار؛ مدل بومی backend هنوز نیست)
- Typeform embed

### U

- User Group

### V

- View controls

### W

- Web bookmark
- Workspace directory

## شواهد کلیدی از کد همین شاخه

- مدل view دیتابیس در `frontend/rust-lib/flowy-database2/src/entities/setting_entities.rs` فقط `Grid`، `Board` و `Calendar` دارد.
- نوع‌های فیلد در `frontend/rust-lib/flowy-database2/src/entities/field_entities.rs` هنوز Formula و Rollup نیستند؛ پیاده‌سازی شخصی هر دو روی property متنی و `ViewPB.extra` کار می‌کند. Formula از propertyهای همان ردیف و با `current.prop()` از propertyهای معمولی ردیف‌های Relation استفاده می‌کند؛ Rollup از Relation برای خواندن propertyهای مقصد استفاده می‌کند. خروجی Formula و Rollup در Formula دیگر همان ردیف قابل استفاده است؛ در فیلتر/مرتب‌سازی backend و Rollup تودرتوی مقصد هنوز مصرف نمی‌شود. `Summary` در مدل بومی همچنان فیلد AI است.
- `FieldType` محلی با `ProtoBuf_Enum` و `serde_repr` عددی است و مقدارهای ۰ تا ۱۴ را نگه می‌دارد؛ مقدار ناشناخته در تبدیل محلی فعلی به `RichText` برمی‌گردد. `collab-database` از revision `4dfccef` در AppFlowy-Collab pin شده و enum سمت Collab باید هم‌زمان گسترش یابد. افزودن نوع محاسبه‌ای باید شماره‌های فعلی و شناسهٔ property را ثابت نگه دارد و type option، cell codec، evaluator/query، filter/sort/group/footer و Flutter renderer را هماهنگ کند. `switch_to_field_type` قبل از ثبت type جدید، type option را transform می‌کند؛ برای همین نمی‌توان آن را migration بدون‌افت فرض کرد. تعریف فعلی زیر metadata هر view است؛ `databaseComputedFieldsVersion=1` اکنون فقط schema فعلی mapها را علامت می‌زند، نسخهٔ غایب/۰ legacy خوانده می‌شود و نسخهٔ ناشناخته load/save نمی‌شود. Dashboard، Feed preview و انتخاب مقصد Rollup شناسه‌های computed را از parser مشترک می‌گیرند؛ mapهای تعریف با ID نامعتبر رد می‌شوند و save نیز روی map ناسازگار متوقف می‌شود تا تعریف موجود با map خالی جایگزین نشود. تغییر بعدی format نیازمند گسترش parser پیش از افزایش نسخه است. مهاجرت به تعریف مشترک دیتابیس باید همهٔ viewها را بخواند و تعارض تعریف‌های یک `field_id` را حل کند؛ محتوای سلول‌های متنی قبلی نیز باید برای rollback حفظ شود. تست قرارداد شماره‌ها و fallback، به‌علاوه تست marker و parser افزوده شده‌اند؛ تغییر مرحلهٔ قبل جلوی ذخیرهٔ جدید Rollup با Relation/property حذف‌شده یا aggregation ناسازگار را می‌گیرد، اما metadata موجود تبدیل نمی‌شود و race و اعتبارسنجی backend باز است.
- `ComputedFieldDefinitions` یک مدل typed در Flutter برای همان JSON جاری است: Formula فقط expression متنی می‌پذیرد و Rollup از `RollupDefinition` parse می‌شود؛ read/save همهٔ mapها را پیش از اعمال اعتبارسنجی می‌کند و metadata unrelated و فیلدهای اضافی Rollup را حفظ می‌کند. این مدل هنوز در Rust/Collab ذخیره یا sync نمی‌شود؛ پیش از تغییر `FieldType` باید قرارداد enum و type-option/cell در revision هماهنگ‌شدهٔ Collab اضافه شود.
- ممیزی مصرف‌کننده‌های P05 (۱ دسامبر): `OpenRowPageButton` یک `TextCellBloc` مستقیم داشت و اکنون `shouldProtectRichTextField(fieldId)` را می‌گیرد؛ چون فعلاً فقط محتوای primary field را برای عنوان ثابت می‌خواند، رفتار نمایش تغییر نکرده است. Feed preview، Dashboard source و انتخاب مقصد Rollup metadata خراب/نسخه‌ناشناخته را با parser مشترک رد می‌کنند و دادهٔ خام را نشان نمی‌دهند. آن ممیزی شکاف Chart مستقل را نیز ثبت کرد؛ در ۲ دسامبر این مورد در شاخهٔ Chart با بررسی `shouldProtectRichTextField` در `_filterFields` رفع شد تا RichTextهای محافظت‌شده برای گروه‌بندی/فیلتر انتخاب نشوند. تست اختصاصی Chart در این تغییر اضافه نشده است. تست/analyze/build اجرا نشدند؛ `git diff --check` بررسی شد.
- ممیزی مصرف‌کننده‌های P05 (۱ دسامبر): `OpenRowPageButton` یک `TextCellBloc` مستقیم داشت و اکنون `shouldProtectRichTextField(fieldId)` را می‌گیرد؛ چون فعلاً فقط محتوای primary field را برای عنوان ثابت می‌خواند، رفتار نمایش تغییر نکرده است. Feed preview، Dashboard source و انتخاب مقصد Rollup metadata خراب/نسخه‌ناشناخته را با parser مشترک رد می‌کنند و دادهٔ خام را نشان نمی‌دهند. این شکاف در P05.03 بسته شد: `ChartPage._filterFields` اکنون `shouldProtectRichTextField` را اعمال می‌کند و ChartFilter ذخیره‌شدهٔ نامعتبر از داده خروجی نمی‌سازد. در query اصلی نیز filter/sort بومی قدیمی روی فیلد computed یا query بومی در viewی با metadata computed ناخوانا fail-closed است. تست/analyze/build اجرا نشدند؛ `git diff --check` بررسی شد.
- P05.03 — Formula/Rollup query در Grid بومی: Filter/Sort محلی قبلی حفظ است و group-by اکنون end-to-end در Flutter Grid فعال است. `ComputedQueryService` پس از native candidate query و computed filter/sort، از مقدارهای typed snapshot گروه می‌سازد؛ مقدار null/متن خالی/فقط فاصله یک گروه خالی دارد، گروه‌های دیگر با ID پایدار field ID + hash canonical مقدار شناخته می‌شوند و collision در همان نتیجه fail-closed است. ترتیب گروه مقدار صعودی است مگر sort computed روی همان فیلد جهت دیگری بخواهد؛ داخل گروه ترتیب computed sort و native tie-break حفظ می‌شود. کلید نسخه‌دار per-view `databaseComputedGrouping` فیلد انتخابی و collapsed IDs را نگه می‌دارد؛ header/collapse و تنظیم desktop/mobile با fa/en، semantics، theme tokens و chevron جهت‌دار RTL به Grid متصل‌اند. ویرایش Formula/Rollup از header موبایل به editor مشترک با بررسی مجوز وصل است؛ metadata ناخوانا editor فیزیکی headerهای RichText محافظت‌شده را می‌بندد؛ query filter editor برای Rollupهای scalar شرط عدد/تاریخ موجود را استفاده می‌کند. تغییر Formula/Rollup/query و notification ردیف‌های update/create/delete/reorder نتیجه را جایگزین و گروه را تازه می‌کند؛ row drag هنگام گروه‌بندی خاموش است. مسیر Rust موجود (`view_editor::v_group_by_field`, `view_group::new_group_controller`, `group_builder::make_group_controller`) فقط field/cell فیزیکی را می‌خواند و `ViewPB.extra` را نمی‌خواند؛ بنابراین grouping computed این slice محلی است و group pathهای فیزیکی دیگر تغییر نکرده‌اند. Chart مقدار computed را اجرا نمی‌کند و فیلدهای محافظت‌شده را از filter/group کنار می‌گذارد؛ DashboardSource/Feed preview query یا grouping computed را fail-closed رد می‌کنند؛ Board/Gallery/List/Calendar/Timeline هم از evaluator Grid استفاده نمی‌کنند. محدودیت: Filter در Grid AND سطح بالا است؛ TextFilter برای همهٔ computed، NumberFilter برای Rollupهای عددی، و DateTimeFilter برای earliest/latest date اجرا می‌شود. درصد Rollup به‌دلیل scale نمایش TextFilter می‌ماند و Formula عددی/تاریخی inference ندارد. metadata query نسخهٔ ۲ می‌نویسد، نسخهٔ ۱ را می‌خواند و نسخه/نوع/تعریف ناسازگار را fail-closed رد می‌کند؛ computed sort بر native مقدم و interleave نشده؛ Rollup مقصد تودرتو و live invalidation دیتابیس مقصد وجود ندارد؛ snapshot raw کامل است و با candidate `GetAllRows` revision اتمیک مشترک ندارد؛ inline subitems، group-state چندکلاینت و RTL/LTR/light/dark نیازمند QA است. Metadata version/shape/ID نامعتبر در load/save fail-closed است. تست/analyze/build اجرا نمی‌شود؛ فقط diff-check و بازبینی ایستا.
- فرم شخصی دیتابیس در `frontend/appflowy_flutter/lib/plugins/database/forms/presentation/database_form_dialog.dart` پاسخ داخلی شامل فایل و تصویر را هم در سلول Media ثبت می‌کند؛ انتشار عمومی و anonymous در این UI نیست.
- سازندهٔ قالب ردیف در `frontend/appflowy_flutter/lib/plugins/database/templates/presentation/database_templates_dialog.dart` بدنهٔ Markdown را به `DocumentDataPB` تبدیل می‌کند؛ `frontend/rust-lib/flowy-folder/src/manager.rs` حالا initial data را هنگام ساخت orphan document به handler سند می‌دهد.
- کد بک‌اند MCP یک client پایه دارد؛ به‌تنهایی معادل Agent/MCP directory یا مجموعهٔ ۲۰۰+ اتصال Notion نیست.
- «Copy link to block» در `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_configuration.dart` برای workspace محلی مخفی می‌شود؛ پیوند فعلی از دامنهٔ عمومی AppFlowy استفاده می‌کند.

## اختلاف با آنچه AppFlowy در سایت خودش اعلام می‌کند

یادداشت انتشار رسمی AppFlowy برای v0.15.0 از Dashboard و Charts می‌گوید و یادداشت v0.15.1 به Feed، Gallery، List و Formula/Rollup اشاره می‌کند. شاخهٔ رسمی `upstream/main` پس از تازه‌سازی در ۲۷ نوامبر هنوز روی `8fcee27` بود؛ برای همین Formula و Rollup این شاخه به‌شکل سفارشی روی metadata ساخته شده‌اند. این گزارش دربارهٔ **شاخهٔ Git محلی ما** است، نه تضمین همهٔ نسخه‌های توزیعی/Cloud AppFlowy.

## منابع

- [کاتالوگ کامل ۳۲۶ قابلیت Notion](https://www.notion.com/product/all-features)
- [نمای کلی قابلیت‌های Notion](https://www.notion.com/product/features)
- [تغییرات و انتشارهای AppFlowy](https://appflowy.com/what-is-new)
- [انتشارهای رسمی در GitHub](https://github.com/AppFlowy-IO/AppFlowy/releases)

- بهبود UX نمای Feed: کارت‌های مطالعه، تعامل مستقل عنوان/خواننده/گفتگو، نظرگذاری درون کارت، تنظیمات عرض و چیدمان property و نحوهٔ بازکردن صفحه با metadata مستقل view افزوده شدند؛ شمارش بازدید واقعی و پنل کناری غیرمدال هنوز باقی‌اند.

- پنل Side Peek غیرمدال و قابل تغییر عرض برای خواندن پست در Feed مستقل دسکتاپ اضافه شد؛ ویرایش همچنان با اکشن صریح و ادیتور بومی مرکزی انجام می‌شود. شمارش بازدید و ویرایش مستقیم پنل باقی‌اند.

- ممیزی P01: Dropdown مشترک در RTL/LTR عرض محدود و جای‌گیری تطبیقی دارد و گزینه‌ها قابل فوکوس و انتخاب با کلید هستند؛ Escape فقط popup باز بالاتر را می‌بندد. تست‌ها اضافه شده ولی اجرا نشده‌اند؛ برابری کامل دسترس‌پذیری و UI تأیید نشده و شمارش ۳۲۶ عنوان تغییر نکرده است.

- ۲۸ نوامبر — fix: تکمیل پیمایش مجازی منو و بازگشت فوکوس؛ P01.06b/07/08. `AFBaseButton` از FocusNode اختیاری با مالکیت فراخواننده پشتیبانی می‌کند. Dropdown به‌جای پیمایش فقط گزینه‌های mount‌شده، index فعال و ListView.builder با ارتفاع محاسبه‌شده از TextScaler دارد؛ Arrow/Home/End حتی خارج viewport، Enter/Space بدون تکرار انتخاب، Escape و بازگشت فوکوس پس از انتخاب/لغو، حالت خالی و تغییر فهرست، نشانگر focus و حفظ semantics انتخاب. سه آزمون جدید برای فهرست ۱۰۰ گزینه‌ای با RTL و scale=2، مالکیت focus و منوی خالی؛ اجرا نشده‌اند. Design System CI run 46138499712 هر دو job failure بدون steps، log 404 BlobNotFound؛ Flutter-CI run 46138499723 failure. در محیط Linux فعلی Flutter و Dart نصب نیستند؛ بیلد macOS، Tab/خروج با کلیک بیرون، text scale واقعی و QA تصویری هنوز نیاز به اجرا دارند. P01 بسته نیست؛ قدم بعد اجرای QA و رفع خطاهای بیلد و context menu موتور editor در مهاجرت سازگار.

- ۲۸ نوامبر — style: تکمیل چیدمان واکنش‌گرا منو و دیالوگ؛ P01.06b/08. AFMenu سقف ارتفاع متناسب viewport و scroll مشترک، AFMenuSection حذف scroll تو در تو در حالت بدون سقف، AFMenuItem semantics انتخاب و فاصلهٔ trailing، AFTextMenuItem callback nullable و رنگ disabled، AFModalHeader/Footer چیدمان wrap و گروه‌بندی واکنش‌گرا برای پنجرهٔ باریک/متن بزرگ و RTL. سه تست widget برای منوی بلند، آیتم غیرفعال و دیالوگ در scale=2 افزوده شد؛ اجرا نشده‌اند. انتخاب سقف پیش‌فرض ۶۵٪ viewport تا ۴۸۰ logical pixel و آستانه‌های ۳۲۰/۳۶۰ بر اساس چیدمان مشترک است و QA بصری لازم دارد. شمارش کاتالوگ ثابت است؛ P01.07/08 همچنان باز.

- ۲۸ نوامبر — fix: تکمیل وضعیت‌های کنترل موبایل و toolbar؛ P01.06b/08. FlowyOptionTile حداقل ارتفاع ۴۴، text field غیرفعال بدون autofocus/ویرایش، toggle واقعاً غیرفعال و حفظ isSelected، اکشن‌های text/checkbox با InkWell/semantics؛ AnimatedGestureDetector لغو gesture و reduced motion و feedback اختیاری؛ MobileToolbarIconItem جلوگیری از callback غیرفعال، semantics انتخاب، ۴۴ logical px و lifecycle listener؛ Undo/Redo شرط enable واقعی؛ toolbar overlay محافظت از dispose پیش از insert، separator/shadow معنایی و spacing غیرمنفی؛ popup long press پاک‌سازی overlay، محافظت RenderBox و hit test مستقل از ترتیب RTL. سه تست app-level اضافه شد و اجرا نشده‌اند. CI run 46138903686 هر دو job failure بدون steps؛ Flutter-CI 46138903772 failure. بیلد و QA بصری و context menu موتور editor همچنان باز؛ Flutter/Dart در محیط فعلی اجرا نشده. اندازه‌های جدید با توجه به معیار ۴۴ انتخاب شده و روی دستگاه واقعی نیاز به بررسی دارند.

- ۲۸ نوامبر — feat: منوی راست‌کلیک ادیتور با Design System؛ P01.06b/P03.01. در `editor_page.dart` فقط renderer پیش‌فرض desktop/web خاموش شده و انتخاب متن با موتور 5.2.0 باقی است. `notion_editor_context_menu.dart` با Listener غیررقابتی و OverlayPortal، فرمان‌های موجود Copy/Paste/Paste as plain text/Cut، تم مشترک AFMenu، آیکون ۱۶، RTL، محدودیت viewport، Hover و کلیدهای Arrow/Home/End/Enter/Space/Escape و dismiss با تغییر selection/click/scroll؛ حفظ focus و جلوگیری از اجرای selection قدیمی و عملیات نوشتن بدون مجوز. برای موبایل مسیر قبلی حفظ و ارتفاع toolbar از ۴۲ به ۵۰ اصلاح شد تا هدف ۴۴ در والد جا شود. دو تست هندسه اضافه شدند؛ اجرای Flutter، بررسی gesture/clipboard/permission، تعارض با منوی nested و مرورگر، و QA تصویری هنوز انجام نشده است. dependency pin و SDK تغییر نکردند. طراحی context menu متنی در لایه برنامه پیاده شد؛ ارتقای مستقل P03.05 و P01.07/08 باز هستند و فاز هنوز تأییدشده نیست.

- ۲۸ نوامبر — P02.01 شروع به درخواست کاربر، با بدهی تأیید P01.07/08. ممیزی static: FolderBloc/SpaceBloc/ViewBloc، Favorites، منوی صفحه و DnD موجودند؛ Recent در Command Palette و موبایل موجود است؛ بخش Recent مستقل دسکتاپ هنوز بررسی/پیاده نشده. SidebarResizer از مختصات global ثابت و جهت واقعی layout استفاده می‌کند (هدف hit ۶ و خط ۲، رنگ معنایی)، حاشیه/scroll inset جهت‌دار، collapse همیشه قابل دسترسی، FolderHeader دارای disclosure و عنوان منعطف و اکشن جدا، SpaceHeader با PositionedDirectional و کنترل مخفی غیرقابل لمس، ViewItem با نشانگر انتخاب پایدار حین scroll، focus و Enter/Space، chevron جهت‌دار. مدل داده/مجوز/DnD بدون تغییر؛ دو تست محاسبه resize اضافه شد، اجرا نشده. P02.01 باز: Favorites/Recent مستقل، تست واقعی tree/focus، resize/collapse و context menu. P01 هنوز تأییدشده نیست؛ بازبینی واقعی و CI شکست‌خورده مستقل از پیشرفت P02 باقی می‌ماند.

- ۲۸ نوامبر — P02.01 Page Tree: صف مشترک read-modify-write برای expandedViews با حفظ قالب JSON و بازیابی از JSON نامعتبر، ثبت فوری intent و revision برای جلوگیری از بازشدن شاخه با پاسخ دیرهنگام، اصلاح isLoading و Collapse All روی گره‌های شناخته‌شده و listenerهای mount‌شده؛ انتشار notifier و hover/height به زیرصفحه‌ها، ثبت expander در SpacePages اصلی، pulse تکرارشونده Collapse All، پاک‌سازی listener تعویض فضا، فلش‌های منطقی keyboard در RTL/LTR، semantics expanded و محدودسازی indentation به ۹۶ logical px. سه تست ذخیره‌سازی اضافه شد؛ Flutter اجرا نشده. Collapse All برای فرزندان عمیقِ بارگذاری‌نشده، پیمایش عمودی بین ردیف‌ها و منوی context مستقل از hover همچنان نیاز به تکمیل/QA دارند؛ P02.01 باز است. تغییرات کاربر c3d54e9 حفظ شد.

- ۲۸ نوامبر — P02.01 تکمیل مسیرهای اصلی Page Tree: FocusScope محدود به sidebar و Up/Down/Home/End روی ردیف‌های قابل فوکوس (نه اکشن‌های توکار)، Scrollable.ensureVisible؛ منوی صفحهٔ معمولی همیشه mount است، راست‌کلیک بدون hover و ContextMenu/Shift+F10، استفاده از SpaceBloc موجود به‌جای ایجاد listener مستقل برای هر ردیف؛ اکشن‌های سفارشی Favorites جداگانه باقی‌اند. Collapse All با lookup ancestry برای شناسه‌های expansion ذخیره‌شده و حفظ انتخاب بعدی کاربر در صف revision؛ در خطای backend فقط گره‌های قابل تأیید جمع می‌شوند. DnD با reset highlight، revalidation در drop، ناحیه top/center/bottom، رنگ semantic، رد source قفل/خود/فرزند و بررسی ancestor قبل از تغییر والد و cross-space؛ backend همچنان مرجع مجوز است. سه تست logic افزوده، اجرا نشده. محدودیت: رفتار drop offset واقعی و root/workspace ancestry و cross-space و permission باید تست شوند؛ move محلی از popup همچنان محدودیت موجود دارد؛ P02.02 و QA باز، بخش بعدی Favorites/Recent و ممیزی context menu سفارشی است.

- ۲۸ نوامبر — اصلاح تکمیلی P02: DragTargetDetails.offset در Flutter مبدأ feedback است؛ DraggableItem گزینهٔ dragAnchorStrategy با پیش‌فرض قبلی و Page Tree با pointerDragAnchorStrategy دارد تا ناحیه drop براساس نشانگر محاسبه شود. AutoScroller در rebuild بی‌دلیل بازسازی نمی‌شود و هنگام dispose متوقف می‌شود. Up/Home و Down/End سیاست scroll متفاوت دارند. QA واقعی pointer feedback روی desktop/mobile و auto-scroll باز؛ تنظیمات سایر استفاده‌کنندگان پیش‌فرض قبلی را حفظ می‌کند. تست Flutter اجرا نشده.

- ۲۸ نوامبر — P02.01 Favorites: ترتیب pinned در KV محلی با ID و حفظ ترتیب سایر فضاها؛ حذف toggle دوبارهٔ عضویت و timestamp در reorder، محافظت از index و fetch revision، dedup و پاک‌سازی state در خطا؛ pin/unpin با updateViewExtra و نتیجهٔ واقعی backend، کنترل section با chevron و حفظ collapse در expandedFolders مستقل، منوی راست‌کلیک و keyboard مشترک برای Favorites و pin جدا؛ Ctrl/Cmd-click بدون بازکردن دوبارهٔ صفحه. سه تست logic اضافه شد، اجرا نشده. ترتیب pinned عمداً محلی است و sync چند دستگاه ندارد؛ جستجوی More هنوز نیاز به refresh زنده و QA دارد. Recent بعدی.

- ۲۸ نوامبر — P02.01 Recent: sidebar مستقل در Folder و Space با history واقعی CachedRecentService، عنوان collapse، ۸ مورد اولیه و More تا سقف سرویس ۱۰۰، انتخاب و focus/RTL و keyboard و راست‌کلیک، بازکردن تب جدید و حذف مورد/پاک‌سازی history (نه حذف صفحه). CachedRecentService initialization مشترک و generation/revision برای جلوگیری از پاسخ workspace قبلی، reset فوری cache و صف stop listener، dedup و refresh؛ RecentViewsBloc محافظت پاسخ دیرهنگام و preview نامعتبر. Favorites More با تغییر bloc refresh می‌شود؛ حفظ query در refresh و QA باز. محدودیت: تعداد ۸ انتخاب طراحی و ترتیب pinned محلی، Recent collapse فقط در lifecycle، پاک‌سازی حداکثر موارد خوانده‌شده ۱۰۰، backend/permission و sync تست نشده‌اند. Flutter تست/بیلد انجام نشده؛ P02.02 جابه‌جایی/مجوز/archive/trash و P02.03 همچنان باز.

- ۲۸ نوامبر — تکمیل Favorites/Recent: FavoriteMenuBloc query را در refresh حفظ می‌کند، پاسخ دیرهنگام را رد می‌کند، ی/ک فارسی و عربی و نیم‌فاصله را در جستجو normalize می‌کند، دستهٔ Today با تاریخ تقویمی محلی محاسبه می‌شود. rename در popup Favorites به backend موجود متصل است حتی اگر popup بسته شود؛ Recent header/row اکشن فشرده ۲۸ و icon واقعی صفحه، وضعیت collapse محلی بر اساس workspace ذخیره می‌شود. integration test موجود recent_history_test.dart برای حضور دو صفحه در sidebar نیز گسترش یافت. هیچ تست اجرایی پاس‌شده گزارش نمی‌شود؛ Flutter CI ناموفق. P02.01 کد مسیرهای اصلی آماده است و QA باقی است؛ P02.02/03 اولویت بعدی.

- ۲۸ نوامبر — P02.02 Move: اعتبارسنجی زنجیرهٔ مقصد، چرخه، root، قفل، trash و sibling در FolderManager Rust تحت همان write lock؛ Dart ViewBloc از backend معتبر استفاده می‌کند و خطای ancestor root را به مانع UI تبدیل نمی‌کند. MoveTo search از مقصدهای غیرسند/قفل‌شده عبور نمی‌کند، ancestry و space واقعی نتیجه جستجو را بررسی و query قبل از load را حفظ می‌کند. مسیر cross-space ابتدا صفحهٔ منتشرشده را کنترل می‌کند و به جای unpublish خودکار قبل از انتقال، نیاز به unpublish صریح دارد؛ تغییر space فقط بعد از success، خطا toast. محدودیت: مجوزهای server/guest و private section و rollback در چند دستگاه نیاز به تست، popup Local هنوز غیرفعال؛ archive مستقل backend ندارد و Trash جایگزین آن نیست. تست Rust/Flutter اجرا نشده.

- ۲۸ نوامبر — P02.02 Trash: TrashBloc محافظت از درخواست تکراری/همزمان و آیتم stale، خواندن دوباره از backend پس از success و کنترل revision اعلان؛ desktop search فارسی، wrap اکشن‌ها، padding تطبیقی، empty state، غیرفعال bulk در لیست خالی، tooltip و رنگ خطا؛ mobile تأیید حذف دائمی تک‌صفحه و عدم نمایش toast موفقیت قبل از نتیجه، خطا از state. تست موجود trash_bloc_test.dart برای duplicate restore/delete توسعه یافت، اجرا نشده. Archive مستقل همچنان غایب است؛ به جای آن Trash استفاده نشده و مدل archive نیاز به مسیر native جداگانه با sync/permission دارد. Move/Trash و QA اجرایی بازند؛ P02.03 اولویت بعدی توسعه است.

- ۲۸ نوامبر — P02.02 تکمیل محافظت source ancestry در Rust (فرزند trash و چرخه/والد نامعتبر، عدم success در folder unavailable) و تست integration جدید move_nested_view_rejects_cycle_and_wrong_sibling در folder/local_test/test.rs، بررسی عدم تغییر parent بعد از ۴ انتقال نامعتبر و یک انتقال معتبر. پیام خطا و empty search و tooltip حذف تک‌صفحه اصلاح شد. هیچ تستی اجرا نشده؛ CI قبلی Flutter/Rust failure و Archive مستقل همچنان غایب است.

- ۲۸ نوامبر — P02.02 Archive مرحلهٔ local desktop: marker نسخه‌دار notion_archive_v1 در ViewPB.extra از backend موجود updateViewExtra؛ محتوای سند، ID، والد، ترتیب و عضویت favorite حذف یا منتقل نمی‌شوند. controller محدودهٔ Workspace محلی، index ancestry با cycle guard، خواندن all views مجاز، کنترل قفل و منع root/space/database، confirmation و خطای backend، Archive مستقل با جستجو/بازکردن/restore، پنهان‌سازی در Page Tree/Favorites/Recent و حفظ ترتیب pinned. چهار تست logic اضافه شد، اجرا نشده. محدودیت: archive یک visibility preference محلی در metadata است نه section native Rust؛ فقط desktop LocalW، Cloud/guest/mobile و sync/visibility سراسری (Command Palette/linked pages و مسیرهای خارج scope) هنوز پشتیبانی نشده، تغییر parent/metadata بیرونی نیاز به refresh، reorder pinned در حضور archived pin موقتاً غیرفعال است. P02.02 هنوز باز و Archive status partial؛ P02.03 Breadcrumb/Tabs اولویت توسعه بعدی.

- ۲۸ نوامبر — Archive تکمیلی: index ancestry بدون recursion و با cache مسیر، snapshot معتبر بر marker قدیمی Favorite/Child اولویت دارد، listener scoped با debounce ۲۵۰ms برای تغییر/انتقال/trash/restore و صف refresh بعد از mutation، cleanup subscription/timer، جستجوی فارسی و empty result، حذف More اضافی Favorites، capture شناسه قبل confirmation. تست پنجم درخت عمیق اضافه شد؛ Flutter CI ناموفق و هیچ تستی اجرا نشده. محدودیت‌های LocalW و پوشش دسکتاپ قبلی برقرار است.

- ۲۸ نوامبر — P02.03 Breadcrumb: فیلتر workspace/guest قبل از چیدمان و حفظ اولین صفحهٔ مجاز/صفحهٔ جاری، حالت compact زیر ۴۴۰ logical px با منوی والدها، separator و rename popover منطقی RTL، عنوان و tooltip بخش‌های Team/Private/Shared از fa/en-US notionUi، کنترل unknown بدون throw، refresh با اعلان و debounce/revision و Trash ancestry. دو تست path افزوده؛ اجرا نشده. الزام کاربر: تمام متن‌های جدید UI فارسی و انگلیسی با ترجمهٔ مرکزی؛ فارسی پیش‌فرض سفارشی حفظ شود. Tabs/Back/Forward بعدی؛ QA باز.

- ۲۸ نوامبر — P02.03 Tabs: currentIndex فقط از TabsBloc و ObjectKey برای PageManager در IndexedStack، اصلاح close/closeOthers و انتخاب identity، list copy در reorder/close/open و pin group، عدم جایگزینی pinned با صفحه جدید و reset تب‌های workspace قبلی، cleanup manager بعد frame؛ horizontal ReorderableListView با drag handle و منوی همهٔ تب‌ها، focus/keyboard و close ثابت، آیکون به‌روز؛ fa/en-US کلیدهای جدید و tabMenu فارسی اضافه شدند. ۲ تست logic افزوده، اجرا نشده. تغییر signature TabsEvent.moveTab نیازمند codegen موجود پروژه (فایل freezed در Git نیست) است. workspace switch و focus/drag واقعی و پایداری pinned بین restart و تاریخچهٔ back/forward همچنان باز؛ QA/CI باز.

- ۲۸ نوامبر — P02.03 Back/Forward: تاریخچهٔ session به‌ازای workspace با ۱۰۰ ID، حذف تکرار مجاور و شاخه forward بعد از navigation جدید، reset در switchWorkspace، lookup مجدد backend و محافظت revision/current plugin در برابر پاسخ دیرهنگام؛ دکمه‌های قبلی/بعدی RTL و متن fa/en، Alt+فلش منطقی در Windows/Linux و Cmd+Alt+فلش در macOS (در صورت عبور event از editor). سه تست logic اضافه شد، اجرا نشده. تغییر event نیازمند codegen؛ history ذخیره بین اجراها ندارد، صفحه ناموجود پیام خطا دارد ولی skip خودکار ندارد. Search/Command Palette/Mobile، QA و native archive باقی است.

- ۲۸ نوامبر — P02.03 Search/Command Palette: نرمال‌سازی ی/ک، نیم‌فاصله، اعراب و ارقام فارسی/عربی برای تطابق عنوان در cache مجاز backend (حداکثر ۱۰۰ fallback)، حفظ نتایج محتوا از موتور موجود، رد پاسخ workspace/query stale و reset/debounce/dispose stream، حذف نتایج ناموجود/Trash و فضای خالی، ردیف منعطف RTL، Arrow/Enter و Ctrl/Cmd+K در کنار P، حالت > با ۵ فرمان واقعی (صفحه جدید، قبلی/بعدی، بستن تب، سطل زباله)، ترجمه fa/en و برچسب‌های موبایل. دو تست normalize/rank اضافه شد؛ نیاز به codegen و QA، موتور full-text فارسی و فیلترهای پیشرفته و سایر میانبرهای Notion هنوز باز. موبایل از search مشترک و label فارسی بهره می‌برد؛ redesign جامع mobile و archive Cloud/native باز. مبنای میانبرها: https://www.notion.com/help/keyboard-shortcuts .

- ۲۸ نوامبر — P02.03 میانبرهای Notion (راهنمای رسمی https://www.notion.com/help/keyboard-shortcuts): Cmd/Ctrl+[ و ] برای history، T برای تب خالی (حداکثر یک Blank به‌علت ID فعلی)، Shift+T بازکردن آخرین تب بسته‌شده با lookup مجدد و workspace generation، ۳۰ ID در session، دکمهٔ + تب و فرمان‌های متناظر، ShortcutFooter و راهنمای فارسی کلیدها با کادرهای معنایی تم و جهت LTR خود کلیدها. حفظ Cmd/Ctrl+P/K/N/W/Backslash/Shift+L و pageUp/Down؛ حذف ثبت تکراری hotkey و unregister هنگام dispose. دو تست logic جدید؛ اجرا نشده. Cmd+L لینک و Cmd+Shift+N پنجرهٔ جدا، shortcutهای ادیتور/بلوک/دیتابیس و focus conflicts/RTL keyboard واقعی باقی است. New tab و reopen نیاز به codegen. Search و mobile کامل تأیید نشده‌اند؛ P02.03 باز.

- ۲۸ نوامبر — تکمیل P02.03: فیلتر مشترک همه نتایج/فقط عنوان با ChoiceChip و ترجمه fa/en در desktop/mobile، محافظت از preview فیلترشده؛ buffer نتیجه stream قبل از ثبت callback و پاکسازی هنگام dispose، reset ورودی desktop؛ اصلاح مسیر ثابت enum در BottomNavigationBar (label ترجمه فقط برای نمایش)، back button موبایل RTL، ارتفاع حداقل ۴۴، textAlign.start، عدم درخواست focus بی‌پایان و احترام به IME، ارتفاع محدود dialog میانبرها. تست/بیلد اجرا نشده، CI قبلی شکست خورد. فیلترهای تاریخ/نویسنده/فضا و موتور full-text و پوشش کامل shortcutهای Notion و ناوبری موبایل و QA باقی است؛ مرحلهٔ بعد P03 ممیزی editor shortcuts بعد از P02 handoff/QA.

- ۲۸ نوامبر — P03.01/P01.06b: میانبرهای Notion برای تبدیل بلوک متنی تک‌گره‌ای بدون فرزند (Cmd/Ctrl+Alt+0–6: متن، H1–H3، چک‌لیست، فهرست نشانه‌دار و شماره‌دار)، با حفظ delta، جهت و selection و کنترل editable؛ بازگرداندن Cmd/Ctrl+Enter برای چک‌لیست در کنار toggle؛ فهرست فرمان‌های استاندارد دیگر درجا فیلتر نمی‌شود و مرتب‌سازی تنظیمات فقط روی کپی انجام می‌شود. بازیابی میانبر غیرفعال، جست‌وجوی نرمال فارسی، نمایش همه bindingها با keycap معنایی و LTR، و اکشن ویرایش همیشه قابل دسترسی. fa/en-US و تست‌های جدید اضافه شدند؛ صرفاً بررسی static سورس و API موتور pin شده 470c4e7، Flutter/Dart و بیلد macOS اجرا نشده‌اند. انتخاب چند بلوک/فرزندان، 7–9، تعارض با میانبرهای سیستم و IME، و QA P01/P02 همچنان بازند؛ مرحله بعد تکمیل میانبرهای ساختاری و تست واقعی. P02 Archive Cloud/mobile/native نیز مستقل باز است.

- ۲۸ نوامبر — P02.01/03: تمرکز دوباره بر Sidebar/Navigation به درخواست کاربر. تاریخچهٔ قبلی/بعدی و بازکردن تب بسته‌شده از مقصد RecordNotFound (کد ۳ Rust GetView، شامل Trash/private/guest) و space عبور می‌کند؛ خطای موقت مقصد را حذف نمی‌کند. lookup در تغییر workspace/صفحه stale رد می‌شود. بازکردن تب و انتخاب تب، اجداد را با PageTreeExpansionStore.shared در همان صف ترجیحات ViewBloc باز می‌کند؛ حذف نوشتن مستقیم KV، محافظت از collapse جدید کاربر و مقصد قبلی، عدم ثبت خود صفحه. dedup فقط وقتی مقصد هنوز تب جاری است. چهار تست logic افزوده، Flutter/Dart و بیلد اجرا نشده‌اند. تاریخچه و pin هنوز session-only، Archive Cloud/mobile/native و فیلترهای پیشرفته و QA واقعی بازند. گام بعد: پایداری session تب‌ها و تکمیل UI ناوبری موبایل/Archive بدون دورزدن مجوز.

- ۲۸ نوامبر — P02.03: نوار تب حتی با یک تب نمایش داده می‌شود و + مسیر واقعی Blank/Command Palette را باز می‌کند (حداکثر یک Blank). منوی همهٔ تب‌ها بر اساس ID و کلیک بر اساس identity جاری resolve می‌شود؛ کلیک close دیگر ابتدا تب را select نمی‌کند؛ آخرین تب سندِ بدون pin به Blank تبدیل می‌شود تا reopen ممکن باشد. ExcludeFocus/ExcludeSemantics/TickerMode برای stack تب غیرفعال، dispose کنترلر animation نمای ثانویه، اکشن بازکردن سایدبار با صفحه‌کلید و RTL، و padding جهت‌دار header موبایل و محافظت debounce. انتخاب نمایش دائمی tab bar عمدی برای دسترسی به + است؛ رفتار پنجره باریک و overlay ثانویه، کلیدهای واقعی، mobile و runtime QA باز است. Flutter/Dart و بیلد اجرا نشده‌اند؛ P02 هنوز تأییدشده نیست.

- ۲۸ نوامبر — P02.03: بازیابی محلی تب‌های دسکتاپ و pin و انتخاب فعال با TabSession نسخه‌دار در KV جدا بر اساس account/workspace، صف ذخیره و سقف ۵۰ تب سند/دیتابیس، حفظ ترتیب pinned و Blank انتخاب‌شده؛ GetAllViews مجاز و workspace قبل/بعد lookup کنترل می‌شود؛ پاسخ دیرهنگام در navigation کاربر رد می‌شود، شکست read ذخیره قبلی را خودکار پاک نمی‌کند. startup listener فضای کاری به جای latest مشترک، session را بازیابی می‌کند؛ reset فضای کاری دیگر صفحه اول را خودکار باز نمی‌کند. چهار تست logic اضافه شد، اجرا نشده. محدودیت: history/closed tabs هنوز session-only، تب‌های utility/secondary و Blank غیرمنتخب ذخیره نمی‌شوند؛ وابسته به codegen Freezed، رفتار startup و switch واقعی و sync/guest و بیلد macOS نیازمند QA است. انتخاب workspace فعال همچنان با backend موجود انجام می‌شود، نه تغییر مدل حساب. مرحله بعد فیلترهای پیشرفته و تکمیل persistence history/space.

- ۲۸ نوامبر — P02.03 جست‌وجوی پیشرفته: SearchMetadataFilter مشترک desktop/mobile روی cache مجاز؛ تطابق عنوان فارسی، انتخاب space با ancestry و cycle guard، آخرین ویرایش امروز/۷/۳۰ روز با timestamp واقعی، ایجادشده یا ویرایش‌شده توسط حساب جاری، ترکیب و reset فیلترها، کنترل preview و open desktop و lookup مجدد موبایل قبل از push. ترجمه fa/en و سه تست logic افزوده شدند؛ اجرا نشده. محدودیت: فیلترها فقط روی نتایج و metadata فضای کاری فعال‌اند، فیلتر نویسنده فقط «من» (نه فهرست افراد) و date range سفارشی/تقویم شمسی و query بین workspaceها هنوز باز است. UI هنگام وجود نتیجه نمایش داده می‌شود؛ backend full-text و QA واقعی و codegen/session همچنان نیاز به بررسی دارند.

- ۲۸ نوامبر — P02.03: مرکز فرمان دسکتاپ از ۷ به ۱۶ فرمان توسعه یافت؛ ورودی مستقیم دکمهٔ «فرمان‌ها» و >، rank فارسی و alias انگلیسی، وضعیت disabled بر اساس تب/تاریخچه/فضای کاری، ArrowUp/Down و Enter از کادر ورودی با حفظ IME و جلوگیری از اجرای query stale، فهرست معنایی و کلیدهای LTR، و reset query در باز/بسته شدن overlay. فرمان‌ها از مسیرهای موجود TabsBloc، hotkeys، HomeSettingBloc و AppearanceSettingsCubit استفاده می‌کنند. providerهای بسته‌شده وارد overlay نمی‌شوند؛ updateBlocs فضای کاری overlay قبلی را می‌بندد. دو تست logic اضافه شد، اجرا نشده. محدودیت: Command Palette موبایل و فرمان‌های ادیتور/Archive مستقل، QA واقعی صفحه‌کلید/مجوز و CI بازند. مرحله بعد تکمیل Archive و ناوبری موبایل.

- ۲۸ نوامبر — P02.03: فرمان علاقه‌مندی با FavoriteBloc و state واقعی (۱۷ فرمان)، Enter در جست‌وجوی صفحه با انتخاب نتیجهٔ hover معتبر یا اولین نتیجهٔ فیلترشده، کنترل state زنده و جلوگیری از بازشدن دوبارهٔ overlay. بررسی static انجام شد؛ CI Flutter در اجرای قبلی در prepare شکست خورد، تست/بیلد دستی اجرا نشده؛ integration واقعی فرمان‌ها، دسترسی‌ها و موبایل همچنان بازند.

- ۲۸ نوامبر — P02.02: آرشیو فضای محلی موبایل از طریق PageArchiveHost در home، دکمهٔ Archive در header و اقدام برگشت‌پذیر در More صفحه؛ دیالوگ مشترک desktop/mobile با بازخوانی View مجاز پیش از بازکردن، restore و محافظ scope در metadata update. صفحات آرشیوی و descendants در tree/فضا/Recent/Favorites موبایل مخفی می‌شوند، عضویت یا محتوا حذف نمی‌شود؛ RTL padding در tree و header اصلاح شد. Cloud/guest و native section همچنان غیرفعال؛ منوی داخل سند و جست‌وجوی موبایل هنوز نیازمند اتصال جداگانه است. QA runtime باز؛ تست‌های PageArchiveIndex موجود باید اجرا شوند.

- ۲۸ نوامبر — P02.03: ناوبری home موبایل: ترتیب و تب منتخب در یک snapshot نسخه‌دار مستقل account/workspace، normalize ترتیب ناقص/خراب و bounds guard؛ ذخیرهٔ سریالی بین طول عمر blocها و حفظ هویت تب در reorder با KeyedSubtree؛ ترجمه Shared، AI entry جهت‌دار و ثابت کردن Future اولیه و جلوگیری از reset جست‌وجو در تغییرات غیر workspace. سه تست logic اضافه شدند، اجرا نشده. تنظیمات قدیمی مشترک عمداً به حساب تازه منتقل نمی‌شوند؛ QA واقعی drag/swipe و navigation موبایل باز است. P02.02 Archive local موبایل اضافه شد؛ Cloud/native و archive منوی داخل سند همچنان باز.

- ۲۸ نوامبر — P02.03: تاریخچهٔ Back/Forward (۱۰۰ شناسه) و تب‌های بسته‌شده (۳۰ شناسه) در snapshot محلی account/workspace ذخیره می‌شوند؛ cursor و مسیر forward بعد از حذف مقصد غیرمجاز بازیابی می‌شوند، دادهٔ v1 قدیمی همچنان خوانده می‌شود و cache مجاز restore را محدود می‌کند. تغییر revision تاریخچه حتی بدون تغییر TabsState ذخیره می‌شود؛ صف ذخیره بین blocها مشترک شد. دو تست اضافه شدند، اجرا نشده. اصلاح type alignment موبایل نیز انجام شد. باقی‌مانده: QA runtime و cloud، archive native/داخل سند، بازه‌های سفارشی/سایر نویسندگان و cross-workspace search.

- ۲۸ نوامبر — P02.03: بازهٔ ویرایش دلخواه با picker مشترک شمسی/میلادی، مرز روز محلی و پایان فراگیر؛ انتخاب سازنده/آخرین ویراستار از شناسه‌های واقعی ViewPB در cache مجاز، انتخابگر قابل جست‌وجو، ترکیب و reset فیلتر و حفظ آن در queryهای بدون نتیجه. WorkspaceMemberPB فقط email/name/role دارد و فاقد uid است؛ UI صریحاً شناسه را نمایش می‌دهد و نام حدسی نمی‌سازد. SearchQueryPB فاقد workspace_id و SearchManager دارای workspace_id فعال واحد است؛ جست‌وجوی چندفضایی نیاز به تغییر API، index و authorization دارد و پیاده‌سازی نشده. سه تست logic اضافه شد، اجرا نشده. QA و نام نویسنده و cloud/native archive بازند.

- اصلاح بازبینی همان مرحله: جداکنندهٔ widget در palette و importهای بدون استفاده اصلاح شدند؛ hint اصلی نتیجهٔ خالی و مسیر Trash حفظ شد؛ recent جست‌وجوی موبایل با marker/اجداد موجود در cache آرشیو را مخفی می‌کند، ولی جست‌وجوی صریح صفحات آرشیوی همچنان ممکن است. بررسی runtime انجام نشده است.

- ۲۸ نوامبر — P02.02: فرمان Archive/Restore در More داخل سند موبایل با بررسی workspace local، ShareBloc workspace، lock/access و refresh و guard مجدد قبل از mutation؛ controller scope صریح workspaceId و تطبیق backend current workspace قبل/بعد از read؛ بررسی id/marker پاسخ mutation. اصلاح قرارداد UpdateView در Rust: event اعلام ViewPB می‌کند ولی handler قبلاً () برمی‌گرداند؛ اکنون get_view_pb قبل/بعد و پاسخ واقعی. یک تست marker اضافه شد. Cloud/native archive هنوز باز (مجوز و sync)، نام اعضا و multi-workspace search نیازمند زیرساخت سرور؛ QA/CI اجرا نشده.

- ۲۸ نوامبر — P02.03: مسیر موجود UserEventGetMemberInfo (UID) برای نام نویسندگان به کار گرفته شد. cache Rust با session.user_id به‌جای uid عضو هدف، بازگشت پاسخ تازه بعد از TTL و guard account/workspace پس از remote اصلاح شد. انتخابگر نام/شناسه فقط UIDهای صفحات مجاز را در batchهای محدود ۶تایی/۲۴ نام در هر درخواست resolve می‌کند، با fallback شناسه و جست‌وجوی نام‌های دریافت‌شده؛ نام نمایش است و فیلتر همچنان بر شناسهٔ قطعی. تست Rust موجود UpdateView اکنون پاسخ ViewPB را parse و id را assert می‌کند. Cloud runtime و جست‌وجوی چند workspace و archive cloud/native هنوز باز؛ تست‌ها اجرا نشده‌اند.

- ۲۸ نوامبر — انتقال کارهای وابسته به Cloud/server به صف نهایی به درخواست کاربر؛ P03.01 شروع شد. shortcut 0–9، تبدیل چند بلوک متوالی هم‌والد در یک transaction، حفظ delta/selection و پرهیز از تبدیل ساختار تودرتو/مختلط، حفظ ID بلوک‌های هم‌نوع با update/no-op؛ تغییر نوع از مسیر replace بومی editor انجام می‌شود و ID جدید دارد. 7 Toggle، 8 Code، 9 Quote با keys سورس pinned plugin/editor بررسی شدند. راهنمای میانبر به‌روز؛ canonical ترجمه‌های notionUi جدید با assets همگام شد. دو تست اضافه شدند، اجرا نشده. گام بعد: تنظیمات عرض/استایل صفحه موبایل و بازبینی slash menu؛ QA محلی P01/P02 باز.

- ۲۸ نوامبر — P03.03/P01.06b: موبایل Page Style همان FullWidthAction دسکتاپ را با ViewBloc/Appearance/Access provider و حالت غیرفشرده استفاده می‌کند؛ scroll sheet برای پنجره کوچک، بررسی guard قبل/حین update و پاسخ واقعی ViewPB. تغییر اندازه متن/line height با semantic رنگ‌ها، انتخاب، Tooltip و reduced motion، و font picker تودرتو بدون استفاده از context بسته‌شده؛ ترجمه فارسی/انگلیسی در asset و canonical. صفحهٔ واقعی روی موبایل/تبلت و تغییر زنده عرض/Feed نیاز به QA دارد؛ تست runtime اجرا نشده. گام بعد: P03.01 slash menu و toolbar.

- ۲۸ نوامبر — fix: جست‌وجوی فارسی و پایداری منوی اسلش موبایل؛ P03.01/P01.06b. تطبیق نام زنده و keyword با یکسان‌سازی ی/ک، ارقام، نیم‌فاصله و اعراب فقط برای جست‌وجو؛ نتیجهٔ خالی تا تغییر انتخاب/بستن منو باقی می‌ماند و Enter بدون نتیجه به ادیتور برمی‌گردد؛ guard شناسهٔ بلوک، بررسی مقصد پیش از حذف selection و استفاده از selection پس از حذف. عرض ردیف ۲۴۰ و هدف ۴۴ قبلی، برچسب منعطف، semantics انتخاب و scroll عمودی ستون‌ها در ارتفاع موجود. سه تست logic افزوده شدند؛ Flutter/Dart و build در این محیط اجرا نشده‌اند؛ QA IME فارسی، منو، clipboard و دسکتاپ باز است. گام بعد: بازبینی Floating Toolbar دسکتاپ و Slash Menu موتور pinned، سپس QA P01/P03.

- ۲۹ نوامبر — fix: جای‌گیری واکنش‌گرای نوار ابزار شناور دسکتاپ؛ P03.01/P01.06b. حذف تخمین‌های عرض ۴۲۰/۴۹۰/۶۶۰، محاسبه از اندازهٔ واقعی child و viewport editor/overlay، انتخاب خط قابل مشاهده، RTL/LTR، flip بالا/پایین و اسکرول افقی در پنجرهٔ باریک، ارتفاع ۳۶ و حفظ reduced motion. ۴ تست هندسه اضافه شدند؛ اجرای Flutter و بررسی بصری/تعامل overlay و محدودیت upstream 470c4e7 انجام نشده‌اند. گام بعد: Slash Menu دسکتاپ، سپس QA.

- ۲۹ نوامبر — feat: منوی اسلش دسکتاپ با رابط فارسی و محافظ span؛ P03.01/P01.06b. renderer در لایه برنامه به جای SelectionMenu ثابت نسخه 470c4e7، با همان SelectionMenuItem handlerهای واقعی، viewport، RTL، رنگ معنایی، اسکرول، hover و Arrow/Tab/Home/End/Enter/Escape، جست‌وجوی نرمال فارسی و حالت خالی بدون clamp نامعتبر؛ ورود query در سند با transaction و حذف فقط span معتبر، کنترل permission/editable و شناسه بلوک. در local mode گزینه‌های AI مخفی شدند؛ + بلوک متن قبل از query را حذف نمی‌کند. ۴ تست logic افزوده شدند؛ Flutter/QA desktop، IME ترکیبی و Web، منوهای تودرتو و رفتار Undo هنوز اجرا نشده‌اند. گام بعد: QA منو و تکمیل تبدیل بلوک‌ها و shortcut.

- ۲۹ نوامبر — feat: تبدیل ده نوع بلوک در نوار ابزار؛ P03.01/P01.06b. TextHeadingActionList برای selection متوالی leaf هم‌والد به helper مشترک shortcut 0–9 متصل شد؛ نمایش نوع فعال و حالت mixed، منوی scroll و RTL، کنترل دوبارهٔ selection و IDها و editable پیش از تغییر، توازن keepEditorFocus و جلوگیری از trigger دوگانه. تبدیل toggle heading بدون فرزند به toggle معمولی level را پاک می‌کند؛ nesting/mixed ساختاری و جدول در toolbar همچنان محدودند. ۲ تست logic اضافه شدند؛ اجرای Flutter و بررسی Undo/Redo، پوسته و QA بصری باز. گام بعد: بازبینی ابزارهای inline و block action، P03.02.

- ۲۹ نوامبر — feat: خط‌خورده مستقیم و وضعیت معنایی ابزار قالب‌بندی؛ P03.01/P01.06b. Strikethrough با handler واقعی toggleAttribute در toolbar و راهنمای میانبر موجود؛ رنگ icon انتخاب‌شده از onSurface، semantics انتخاب، بازاعتبارسنجی selection و ID و editable قبل از format. منوی More اصلی جهت‌دار و بدون trigger/focus دوگانه، tooltip shortcut رنگ معنایی و محافظ read-only. ۲ تست logic اضافه شدند؛ اجرای Flutter، contrast بصری و منوهای تودرتو باقی است. گام بعد: P03.02 drag/drop/nesting و QA باز P01/P03.

- ۲۹ نوامبر — feat: جابه‌جایی گروهی بلوک‌ها و محافظ مقصد؛ P03.02. helper notion_block_range برای range متوالی هم‌والد با فرزندان؛ move up/down و drag عمودی/تودرتو از یک transaction delete+insert بدون deepCopy طبق moveNode موتور pinned، selection پس از انتقال با مسیر transform‌شده؛ ID در مدل محلی حفظ می‌شود، persistence backend هنوز نیازمند QA است. delete/duplicate روی range معتبر و محافظ ساختار table؛ حذف آخرین بلوک placeholder؛ preview همان guard مقصد و توقف auto-scroll هنگام پایان/dispose. Drag گروهی طرفین ستون عمداً هنوز رد می‌شود تا فقط یک بلوک به اشتباه جابه‌جا نشود؛ مسیر ساخت ستون موجود تغییر نکرده. چهار تست logic اضافه شدند؛ اجرای Flutter و بررسی Undo/Redo و reload backend انجام نشده. گام بعد: ستون‌بندی و resize، Clipboard و Undo/Redo.

- ۲۹ نوامبر — fix: تغییر عرض ستون‌ها با پیش‌نمایش موقت و تراکنش نهایی؛ P03.02. normalizer نسبت‌های نامعتبر/legacy بدون تغییر سند هنگام mount؛ resize دو ستون مجاور با حفظ مجموع، محدودیت حداقل، preview محلی در Row، commit واحد با skipHistoryDebounce، لغو و dispose بدون تغییر سند، کنترل تغییر همزمان ID/ratio و read-only؛ جهت RTL در pointer/keyboard و Arrow، double-click برای متعادل کردن جفت، semantics فارسی/انگلیسی در asset و canonical. چهار تست logic اضافه شدند؛ اجرای Flutter/QA، persistence و Undo و تغییر layout در حالت پنجره باریک بازند. گام بعد: side-drop گروهی و Clipboard.

- ۲۹ نوامبر — fix: Clipboard امن با تأیید write و snapshot؛ P03.02. trySetData وضعیت واقعی clipboard platform؛ Cut پس از write موفق و بررسی مجدد selection/type/محتوا و editable/context؛ copy/cut block selection کامل با فرزندان و marker cut تودرتو؛ حذف range مشترک با placeholder. Paste بعد از خواندن clipboard snapshot را دوباره بررسی می‌کند؛ payload native اولویت دارد، validation جدول دیگر از getSelectedNodes(withCopy:false) استفاده نمی‌کند، HTML قبل از parse selection را حذف نمی‌کند و log دادهٔ JSON خام حذف شد؛ plain text line endings بدون trim. ۴ تست logic افزوده شدند؛ Flutter/Clipboard واقعی و Undo/Redo و حالات پیچیدهٔ جدول/تصویر نیازمند QA. گام بعد: side-drop گروهی و میانبرهای ساختاری/Undo، سپس P03.03.

- ۲۹ نوامبر — feat: ساخت ستون با Drag گروهی و جهت RTL؛ P03.02. مسیر یکپارچهٔ side drop در column_drop_transaction برای range متوالی، ایجاد دو ستون یا افزودن ستون به layout موجود با نسبت نرمال، نگهداری placeholder در ستون خالی، انتخاب نتیجه، guard هدف/چرخه/جدول و یکسان‌سازی preview و commit؛ ترتیب چپ/راست با Directionality واقعی. مطابق مسیر insert/delete موجود، ID محتوا در side drop جدید است و حفظ لینک بلوک به ID قدیمی نیازمند backend Move واقعی است. چهار تست logic اضافه شدند؛ اجرای Flutter و بررسی persistence/Undo/Redo و رفتار واقعی drag باز است. گام بعد: میانبرهای ساختاری و undo/redo هدفمند.

- ۲۹ نوامبر — feat: انتخاب و میانبر ساختاری شبیه Notion؛ P03.02. Escape نخست انتخاب بلوک کامل و Escape بعد خروج، Shift+Arrow گسترش/جمع کردن range متوالی، Cmd/Ctrl+Shift+Up/Down انتقال در block mode برای حفظ میانبر انتخاب متن در inline mode، Cmd/Ctrl+Shift+D تکثیر و Backspace/Delete حذف کل range با guard؛ اتصال به فهرست CommandShortcutEvent قابل تنظیم و ترجمه فارسی/انگلیسی. پنج تست اضافه شدند؛ اجرای Flutter، تداخل کلیدها در Code/Table/IME و Undo و حفظ انتخاب بعد از reload نیازمند QA. گام بعد: Undo/Redo هدفمند و بررسی Code/Equation.

- ۲۹ نوامبر — fix: Undo/Redo هدفمند هر ادیتور و مرز تاریخچهٔ عملیات ساختاری؛ P03.02. EditorNotification ثبت/حذف listener با شناسه پایدار و target EditorState، تکرار اعلان، guard چند سند و rebind سرویس هنگام تعویض state؛ موبایل و دسکتاپ از درخواست scoped مشترک؛ حفظ باقی‌ماندهٔ redoStack در replay موتور pinned و seal قبل/بعد، عدم pop در read-only، seal قبل از move/duplicate/delete/column resize/block cut؛ ۳ تست logic. اجرای Flutter، بررسی history واقعی، سرور و selection type پس از Undo باز است؛ بعضی اعلان‌های قدیمی غیرhistory هنوز broadcast هستند. گام بعد: Code Block و Equation و QA محلی P03.

- ۲۹ نوامبر — fix: انتخاب زبان Code Block و کپی واقعی کد؛ P03.02. مدل مشترک جست‌وجو با ID اصلی engine و محدودهٔ index، no-results، arrow و reduced motion؛ popover جهت‌دار، کنترل editable/mounted و زبان معتبر پس از بازگشت از صفحه موبایل؛ موبایل جست‌وجو و زبان جاری را از route arguments می‌گیرد. دکمه Copy فقط پس از trySetData موفق پیام موفقیت می‌دهد و خطای فارسی/انگلیسی دارد. ۳ تست logic و parse چهار فایل ترجمه؛ Flutter/QA و wrap/line number و Equation بازند. گام بعد: Math Equation dialog و preview/validation، سپس P03.03 رسانه.

- ۲۹ نوامبر — اولویت صریح کاربر: موبایل؛ feat: درج دیتابیس واقعی از + و / در سند موبایل. mobile_database_insertion از ViewBackendService واقعی و Grid/Board/Calendar و metadata شش نمای List/Gallery/Timeline/Feed/Chart/Dashboard استفاده می‌کند؛ linked از picker و createDatabaseLinkedView؛ anchor شناسه و مسیر سطح اول و editable، حفظ پاراگراف و پیام فارسی خطا/درج ناموفق؛ ثبت undo boundary. در جدول و انتخاب غیرcollapsed و nesting گزینه اضافه نمی‌شود. چهار تست logic و parse چهار JSON انجام شد (فقط parse، تست Flutter اجرا نشده). گام بعد: تنظیمات و ایجاد view در موبایل، طراحی bottom sheet و QA و بازگشت P03.02 Equation.

- ۲۹ نوامبر — feat: طراحی فهرست افزودن بلوک و ایجاد نمای دیتابیس موبایل؛ اولویت صریح کاربر. AddBlockMenu از tile رنگی به فهرست جست‌وجوشدنی گروه‌بندی دیتابیس/بلوک با token معنایی، ۴۸px، RTL، حالت خالی و guard تغییر دوباره؛ ۹ نوع نما در MobileCreateDatabaseView با انتخاب یکتا و عملیات واقعی TabBarBloc (Gallery/List اکنون قابل ایجادند). MobileTabBarHeader در صفحه باریک دو ردیف، selector با token و ۴۴px، access همه نماها و کنترل‌ها با tooltip و ۴۴px؛ property list از controller نمای جاری و ایجاد property محاسبه‌ای استفاده می‌کند. parse چهار ترجمه موفق؛ Flutter/QA موبایل و بازبینی مجوزها و render gallery/feed باز. گام بعد: پایداری نمایش inline database و طراحی home/page و Equation.

- ۲۹ نوامبر — fix: نمایش امن دیتابیس در سند و کنترل‌های جدول موبایل. BuiltInPageWidget دیگر در failed lookup بلوک را حذف نمی‌کند؛ retry و پیام فارسی/انگلیسی و مسیر open full page با MobileRouter؛ کاهش padding موبایل و محافظ compact mode و tab index/controller؛ access نمای جاری و واکنش به تغییر مجوز، row drag/creation guard و FAB جهت‌دار و header ۴۴px. parse چهار فایل ترجمه موفق؛ Flutter/QA native، بازگشت از صفحه کامل، layout و retry واقعی نیازمند بررسی. گام بعد: home/sidebar و toolbar موبایل، برد/تقویم/تنظیمات property و نمایش تمامی انواع در موبایل، سپس Equation.

- ۲۹ نوامبر — feat: ناوبری موبایل و مسیر علاقه‌مندی‌ها؛ P02.03/P01.08. نوار پنج کنترل با چهار مقصد واقعی Router و action مستقل افزودن، mapping صریح branch، SafeArea و سطح معنایی/RTL/label فارسی؛ favorite branch مستقل با archive scope محلی، Future پایدار، خطای startup؛ منوی ایجاد صفحه از + در space جاری و حفظ fallback document در workspace قدیمی بدون space؛ کنترل تغییر space هنگام sheet. UI و scope هنوز نیازمند QA؛ parse ترجمه انجام شد. گام بعد: درخت صفحه و منوی فضای کاری.

- ۲۹ نوامبر — feat: درخت صفحات و header فضای موبایل؛ P02.01/P01.08. chevron RTL و کنترل ۴۴px، منوی مستقیم سه‌نقطه با callback موجود، حفظ swipe/drag و رنگ معنایی، کلید stable، محدودیت indent و حذف ID تکراری/چرخه در recursion، header فضای قابل collapse با انتخاب فضا و افزودن جدا و empty state؛ کنترل space تغییرکرده قبل از create و guard expand. سه تست logic اضافه؛ parse ترجمه انجام شد؛ QA Flutter و drag/RTL و permission runtime باز. گام بعد: تنظیمات صفحه و toolbar ادیتور موبایل و بازبینی Equation.

- ۲۹ نوامبر — style/fix: فهرست Recent/Favorite و دسترسی عملیات صفحه. کارت‌ها از thumbnail رنگی اجباری به ردیف فشرده با آیکون واقعی، cover فقط اگر موجود، متن و زمان با token و منوی مستقیم تبدیل شدند؛ loading و empty و padding هماهنگ؛ favorite branch فیلتر archive و empty؛ منوی عملیات rename/duplicate/delete/archive به access بارگیری‌شده و editable وابسته شد و callback دوباره بررسی می‌کند؛ MobileRouter اکنون addInRecent را رعایت می‌کند. بررسی بصری و runtime و همگام‌سازی workspace شاخه favorite باز؛ Flutter CI هنوز مانع تست است. گام بعد: تنظیمات صفحه و نوار ابزار ادیتور موبایل و بازبینی Equation.

- ۲۹ نوامبر — fix: تنظیمات واکنش‌گرای صفحه و پایداری نوار ابزار موبایل؛ P01.06b/P01.08/P03.01/P03.03. PageStyleOptionGroups در عرض کمتر از ۳۲۰ یا text scale بالای ۱٫۳ عمودی می‌شود تا گزینه‌ها هدف لمسی مناسب داشته باشند؛ جهت فلش فونت اصلاح شد. toolbar overlay هنگام تعویض EditorState دوباره متصل می‌شود، theme و جهت والد را می‌گیرد؛ menu با هویت آیتم به جای index و guard فهرست، pilot با index واقعی spacer و Timer مستقل، reduced motion و دکمهٔ بستن ۴۴ با label ترجمه‌شده. تست widget و index اضافه شد؛ بررسی ایستا با تطبیق anchorها انجام شد، Flutter/analyze/build و QA واقعی iOS/Android اجرا نشده‌اند. گام بعد: بازبینی Equation و تکمیل دسترسی/QA نوار ابزار و تنظیمات صفحه.

- ۲۹ نوامبر — feat: ویرایشگر مشترک معادله و پیش‌نمایش LaTeX؛ P03.02/P01.06b. ورودی LTR در پوسته RTL، preview قابل اسکرول، خطای فارسی/انگلیسی و جلوگیری از ثبت خالی/خطای parse؛ dialog تطبیقی و Ctrl/Cmd+Enter، لغو بدون تغییر، controller متعلق به فرم؛ guard editable/ID/formula هنگام ذخیره، حذف و اصلاح مسیر درج موبایل. Inline و block از فرم مشترک استفاده می‌کنند؛ رندر خطای قدیمی محلی شده. تست parser/widget اضافه و integration selector به‌روز شد؛ parse چهار JSON و بررسی ایستا انجام شد، Flutter/analyze/build و QA واقعی و خطاهای مرحلهٔ render مستقل باز هستند. گام بعد: P03.03 رسانه و QA P01.07/08.

- ۲۹ نوامبر — fix: پیش‌نمایش لینک واکنش‌گرا و ورودی رسانه؛ P03.03/P01.06b. کارت bookmark با عنوان واقعی، URL در حالت خطا، layout بدون ارتفاع ثابت، جهت منو و تصویر تطبیقی؛ Embed موجود کارت metadata است نه iframe تعاملی. parser دارای generation guard و cache best-effort، refresh هنگام تغییر URL، UTF-8 پیش‌فرض و query رمزگذاری‌شده oEmbed؛ ورودی URL فایل/تصویر HTTP(S) و خطای قابل اصلاح، کنترل ۴۴ موبایل، picker تک‌فایل و mounted و drop. تبدیل لینک به بلوک با slice واقعی و guard paragraph/selection/editable، بدون حذف فرزندان؛ selection پیچیده عمداً تبدیل نمی‌شود. تست URL اضافه شد، Flutter/analyze/build و QA شبکه/رسانه اجرا نشده؛ محدودیت redirect/private-network، امنیت embed تعاملی و caption/resize/video باقی‌اند. گام بعد: image caption/resize و Video.

- ۲۹ نوامبر — feat: توضیحات تصویر و اندازهٔ واکنش‌گرا؛ P03.03/P01.06b. Caption اختیاری روی بلوک تک‌تصویر و کل گالری با فرم فارسی، حذف با متن خالی، guard هویت و مقدار قبلی و read-only؛ metadata جدید در مدل عمومی Node، round-trip Rust/Cloud و export Markdown نیازمند QA. resize clamp به عرض والد، لغو drag و reset source/cache؛ دستگیرهٔ بزرگ‌تر، اصلاح gallery index و refresh grid هم‌تعداد، picker merge و کنترل برخی مسیرهای حذف/کپی. تست helper اضافه و چهار JSON parse شدند؛ Flutter/analyze/build و QA تصویر، persistence و native اجرا نشده. گام بعد: پخش video با مسیر media_kit موجود، caption تک‌تک تصاویر گالری و export/QA و guard مشترک mobile block actions.

- ۲۹ نوامبر — feat: بلوک ویدئو و caption اختصاصی گالری؛ P03.03. Video مستقل به slash موبایل/دسکتاپ و builder اضافه شد؛ لینک مستقیم HTTP(S) با پسوند ویدئو از dialog مشترک Feed با اعتبارسنجی سند مستقل، identity و block metadata و staging محدود استفاده می‌کند؛ لینک‌های غیرمستقیم فقط مرورگر. پخش داخل dialog است، نه inline؛ فایل محلی/Cloud، iframe و HLS و QA بومی باز. caption هر تصویر در JSON مدل و فهرست شماره‌دار گالری، guard snapshot و read-only؛ parserهای Markdown تصویر و ZIP caption را در alt صادر می‌کنند؛ export کل گالری/round-trip و Rust schema باید تست شود. تست مدل/escape اضافه شد و چهار JSON parse شدند؛ Flutter/analyze/build اجرا نشده‌اند. گام بعد QA ثبت Video در Rust، export و playback، سپس P03.01.

- ۲۹ نوامبر — feat: Crop محلی غیرمخرب و مسیر Embed؛ P03.03/P01.06b. Crop تک‌تصویر managed local با پیش‌نمایش و دو بازه، کنترل ابعاد/حجم و فایل PNG جدید؛ اصل برای undo حفظ می‌شود، Cloud/remote/gallery و مدیریت فایل‌های orphan باز. Embed مستقیم از slash موبایل/دسکتاپ با placeholder و URL معتبر، بازکردن صریح HTTPS در مرورگر داخلی موبایل در صورت پشتیبانی و مرورگر خارجی fallback؛ iframe داخل سند هنوز پیاده نشده و dependency native جدید اضافه نشد. guard مشترک mobile block actions و منوی embed. تست geometry و parse چهار ترجمه اضافه شد؛ Flutter/analyze/build و runtime و Rust/undo/export باز. گام بعد QA و ادامهٔ P03.01/P03.04؛ embed inline و crop پیشرفته در شکاف‌ها باز بمانند.

- ۲۹ نوامبر — feat: میانبر nesting و انتخاب گروهی؛ P03.01/P03.02. Tab/Shift+Tab فقط block mode و sibling range زنده، indent به انتهای فرزندان sibling قبلی و outdent پس از والد، بدون flatten یا تغییر ID؛ محدودیت جدول/ستون و جلوگیری از خالی‌کردن ستون در move معمولی. Ctrl/Cmd+A در block mode انتخاب هم‌والد، رفتار inline/table/code دست‌نخورده. قرارداد container مشترک drag و shortcut؛ منوی بلوک selection حاصل عملیات را حفظ می‌کند و guard تبدیل cross-parent اضافه شد. سه تست و چهار ترجمه parse شدند؛ Flutter/analyze/build، Undo واقعی و QA keyboard/IME اجرا نشدند. گام بعد P03.04 block linking و ممیزی دسترسی/کارایی؛ Embed inline و QA رسانه مستقل بازند.

- ۳۰ نوامبر — P04.01: List از popover تنظیم Gallery فقط کنترل propertyهای کارت را نمایش می‌دهد؛ تنظیمات در metadata همان view ذخیره و عنوان اصلی در کارت حفظ می‌شود. اکشن از منوی دسکتاپ و header موبایل در دسترس است؛ تست‌های serialization و انتخاب action نوشته شده‌اند ولی اجرا نشده‌اند. نوع ذخیره‌شده همچنان Grid است؛ native List، grouping، peek و QA بازند.

- ۳۰ نوامبر — P04.01: Gallery/List حالت Center/Side/Full page را در metadata همان view ذخیره می‌کنند؛ دسکتاپ Side را به `RowDetailPage` و Full page را پس از بازخوانی دسترسی/قفل به `DatabaseDocumentPlugin` وصل می‌کند؛ موبایل Full page را با route جزئیات باز می‌کند و Side را به Center تبدیل می‌کند. metadata قدیمی `side_peek` مهاجرت می‌شود. تست serialization/مهاجرت نوشته و اجرا نشده؛ grouping، native List و QA بازند.

- ۳۰ نوامبر — P04.01: انتخاب Group by برای Gallery/List از تنظیمات نمای Grid-backed فعال شد؛ گروه‌ها، ردیف‌های زندهٔ هر گروه و visibility موجود در group model مصرف می‌شوند و سربرگ‌ها قابل‌بستن‌اند. هر گروه اکنون ۲۴ کارت را در ابتدا می‌سازد و با Load more کارت‌های بیشتری را آشکار می‌کند؛ چون Rust همهٔ ردیف‌ها را یک‌جا برمی‌گرداند، صفحه‌بندی واقعی دریافت داده هنوز باز است. native List و QA نیز بازند.

- ۳۰ نوامبر — P04.01: visibility property در Gallery/List به metadata همان view محدود شد؛ تنظیمات همهٔ propertyهای غیراصلی از جمله موارد پنهان در Grid را می‌بیند و انتخاب explicit بر visibility سراسری غلبه می‌کند؛ مقدار پیش‌فرض با visibility فعلی Grid همگام است. تست منطق انتخاب نوشته شده و اجرا نشده؛ QA و کنترل‌های مستقل در viewهای دیگر بازند.

- ۳۰ نوامبر — P04.01: Gallery/List هنگام فعال بودن group by گزینهٔ نمایش گروه بدون مقدار دارند؛ وضعیت به metadata همان view ذخیره می‌شود و layout setting Board تغییر نمی‌کند. تست round-trip نوشته شده و اجرا نشده؛ pagination گروهی، native List و QA بازند.

- ۳۰ نوامبر — P04.02: پیش‌نمایش محتوای محدود صفحهٔ فرزند در Feed بلوک‌های ناشناخته/خالی را با fallback ترجمه‌شده نگه می‌دارد؛ متن استخراج‌شده حفظ می‌شود. تست تشخیص نوع بلوک نوشته شده و اجرا نشده؛ رندر کامل بلوک، QA و استقرار Cloud باز است.
- ۳۰ نوامبر — P04.01: Board امکان انتخاب propertyهای کارت را مستقل از visibility جدول پیدا کرد؛ انتخاب در metadata همان view است، عنوان اصلی/property گروه‌بندی حفظ می‌شوند و همان پنل در موبایل در دسترس است. گروه‌های Gallery/List نمایش کارت‌ها را مرحله‌ای می‌کنند، ولی داده همچنان eager-load است. تست و QA این تغییرها هنوز اجرا نشده‌اند.
- ۳۰ نوامبر — P04.03: چند کارت Board در دسکتاپ با Shift+Arrow و در موبایل با حالت «انتخاب کارت‌ها» انتخاب می‌شوند؛ نوار موبایل شمارش/پاک‌کردن انتخاب/حذف را دارد. تأیید، قفل و مجوز را دوباره بررسی و IDهای تکراری را حذف می‌کند. bulk edit و QA بازند؛ تست این تغییر هنوز اجرا نشده است.
- ۳۰ نوامبر — P04.03: رویداد UpdateCell و MoveGroupRow فعلی هر بار یک ردیف را می‌پذیرند؛ ارسال چند درخواست از کلاینت عملیات اتمی نیست و در خطا نیمه‌کاره می‌ماند. برای bulk edit/move امن به payload و عملیات دسته‌ای Rust نیاز است؛ UI چندویرایشی هنوز اضافه نشده.

- ۳۰ نوامبر — P04.01: propertyهای کارت Calendar را می‌توان مستقل از visibility دیتابیس برای هر view انتخاب کرد؛ عنوان اصلی حفظ می‌شود، تغییر در دسکتاپ/موبایل ذخیره و با اعلان view زنده اعمال می‌شود. تست، analyze، build و QA اجرا نشده‌اند؛ rollout و رفتار در view قفل/فقط‌خواندنی باید در QA بررسی شوند.

- ۳۰ نوامبر — P04.01: Timeline برای کارت‌های فشرده تنظیم visibility per-view گرفت؛ پیش‌فرض عنوان تنها باقی می‌ماند و انتخاب دستی property در desktop/mobile ذخیره و با اعلان view اعمال می‌شود. تست، analyze، build و QA اجرا نشده‌اند.
- ۱ دسامبر — fix: اکشن‌های hover کارت در P04.01 با `PositionedDirectional` در RTL به انتهای منطقی می‌روند؛ تست ویجت مکانی اضافه شده ولی اجرا نشده است. صفحه‌بندی و مسیر Rust دست‌نخورده‌اند؛ native List، visibility مستقل گروه و QA RTL/کنترل‌های توکار همچنان بازند.
- ۱ دسامبر — P08.01: فرم داخلی دیتابیس را ممیزی کردم؛ اعتبارسنجی URL پیش‌تر schemeهای غیر وب مثل `ftp://` را با پیشوند HTTPS می‌پذیرفت، درحالی‌که متن اصلی در پاسخ ذخیره می‌شد. validator فرم اکنون فقط HTTP/HTTPS را می‌پذیرد و ورودی دامنه یا host:port بدون scheme را به HTTPS تعبیر می‌کند. پاسخ همچنان در ردیف همان دیتابیس نوشته می‌شود؛ مسیر ایجاد/ویرایش و کنترل دسترسی تغییر نکرد. تغییر در `database_form_dialog.dart`، برنامهٔ اجرایی، inventory و همین gap register است. تست/analyze/build اجرا نشدند تا طبق برنامه به انتهای کدنویسی موکول بمانند؛ رفتار، مجوز و خطاهای runtime باید در QA بررسی شوند. فرم عمومی، انتشار و Cloud خارج از دامنه‌اند؛ گام بعد: regression test در نوبت QA و ممیزی منطق شرطی.
- ۱ دسامبر — P08.01: پیش از ذخیرهٔ تنظیمات یا ایجاد ردیف پاسخ، view هدف دوباره از backend خوانده می‌شود؛ با `sharedSection` روشن guard مشترک `canWriteView` lock/access را بررسی می‌کند و در حالت legacy lock تازه خوانده می‌شود. lookup ناموفق یا read-only mutation را fail-closed متوقف می‌کند و خطای ترجمه‌شده نشان می‌دهد. مسیر دادهٔ پاسخ و قالب metadata حفظ شد؛ تست، analyze، build اجرا نشدند. فرم عمومی و Cloud خارج از دامنه‌اند.

- ممیزی P11/P13 و شواهد کد در [سند ممیزی](notion-p11-p13-audit.fa.md)؛ موتور automation، agent و کنترل server-side همچنان بازند. مسیر درج دستی پاسخ AI محافظ مجوز و خطا دارد ولی ذخیرهٔ پایدار و QA آن تأیید نشده است.

- درج پیام AI در صفحه اکنون پاسخ درخواست‌های متن و بلوک و وجود شناسه‌ها در سند باز را بررسی می‌کند؛ اتمیک بودن، تأیید ذخیرهٔ پایدار و sync، تعارض هم‌زمان و QA بازند.

- ۱ دسامبر — بازبینی P09 روی base `43bd33b`: client trait و callsiteهای Cloud از نظر امضا با هم جور هستند، اما compile اجرا نشده است. در Cloud API rev پین `592f644`، guest/share list/get/put/revoke همه `FeatureNotAvailable` هستند؛ این pin نسخهٔ server deployment را مشخص نمی‌کند و URL runtime کاربر در این checkout معلوم نیست. AppFlowy-Cloud legacy archive شده و deploymentهای فعال فعلی از codebase تجاری می‌آیند؛ پشتیبانی backend باید با همان URL/version و حساب آزمایشی اثبات شود. در آفلاین Local فهرست خالی است؛ Cloud workspace خطا می‌گیرد و stale SQLite را به‌عنوان پاسخ نمی‌دهد. policy محلی برای owner/Local و direct member/guest، revoke، nested، error و cache قدیمی تست اضافه دارد؛ اجرای تست/build و QA واقعی انجام نشده است. تا تأیید effective ACL/freshness و authorization هنگام بازکردن سند، این مسیر merge-ready نیست.

- نمایش و بازکردن ارجاع وب chat اکنون از نشانی اعتبارسنجی‌شدهٔ مشترک استفاده می‌کند و خطای metadata محتوای خام را در log نمی‌نویسد؛ مجوز و صحت منبع و رفتار redirect هنوز تأیید نشده است.

- ۱ دسامبر — feat: فعال‌سازی صفحه‌کلید ردیف کارت؛ P04.01. RowCardContainer در List و سایر نماهای استفاده‌کننده با Tab فوکوس و با Enter/Space فعال می‌شود؛ callback کلیک و Shift حفظ شده‌اند. آزمون ویجت افزوده شده ولی تست، analyze، build و QA اجرا نشده‌اند؛ رفتار فوکوس در RTL و کنترل‌های توکار همچنان نیازمند بررسی است.
- ۱ دسامبر — P08.01: validator عدد پس از بررسی `num.tryParse` دیگر به حذف آزادانهٔ کاما/جداکنندهٔ هزارگان تکیه نمی‌کند؛ گروه نخست و گروه‌های بعدی باید در قالب سه‌رقمی باشند، جداکننده در fractional part یا مخلوط جداکننده‌ها رد می‌شود. ارقام فارسی/عربی، `٫` و مقدار ذخیره‌شده از مسیر normalizer فعلی حفظ شده‌اند. تست/analyze/build اجرا نشدند؛ regression/runtime QA در مرحلهٔ برنامه‌ریزی‌شده باز است.
- ۱ دسامبر — P08.01: MultiSelect به منابع شرطی اضافه شد؛ انتخاب یک گزینهٔ مشخص از همان مجموعه باعث نمایش سؤال وابسته می‌شود و با تغییر مجموعه، فرم فوراً rebuild می‌شود. ذخیره با ساختار موجود `field_id/value` انجام می‌شود و به schema یا پاسخ‌های قبلی مهاجرت نیاز ندارد. تست/analyze/build اجرا نشدند؛ رفتار انتخاب/پاک‌کردن و submit پاسخ شرطی در QA باز است.
- ۱ دسامبر — P08.01: ذخیرهٔ فرم وقتی فیلد انتخابی visible و required هیچ گزینه‌ای ندارد متوقف می‌شود؛ گزینه‌ها همچنان از type option دیتابیس خوانده می‌شوند و هیچ ردیف پاسخ یا metadata قدیمی تغییر نمی‌کند. پیام جدید fa/en اضافه شد؛ تست، analyze و build اجرا نشده‌اند و QA فرم‌ساز باز است.
- ۱ دسامبر — P10.01: پیش‌نمایش محلی snapshot از event جدیدی استفاده می‌کند که document ID و snapshot ID را جدا می‌گیرد؛ کنترل سند باز قبل و بعد از decode انجام می‌شود، زوج ID بررسی می‌شود و محتوای encoded به UI برنمی‌گردد. اندازهٔ BLOB با query جفت‌شده بررسی می‌شود؛ Rust فقط متن ساده با سقف ۸ MiB ورودی، ۲۵۶ KiB برای delta هر بلوک، ۱۲۰ بلوک، ۵۱۲ عملیات delta برای هر بلوک و ۶۰۰۰ نویسه می‌سازد؛ snapshot بزرگ‌تر برای preview unavailable است. fa/en شامل وضعیت empty/error/limited/read-only است. `git diff --check` و JSON ترجمه پاک هستند؛ تست/analyze/build، codegen، runtime access و Cloud/server مطابق صف اجرا نشده‌اند. محدودیت: gate بازبودن سند به‌تنهایی ACL مستقل یا workspace جاری را اثبات نمی‌کند؛ diff/restore و رسانه‌ها هم نیستند.

- ۱ دسامبر — P02.02 / CSV ردیف ۲۷۶ Sidebar edit controls: drag feedback صفحه اکنون از رنگ سطح و radius semantic تم استفاده می‌کند؛ تست روشن/تیره افزوده شد ولی اجرا نشده است. کد `draggable_view_item.dart` و `view_item.dart`؛ تست `sidebar_view_drag_feedback_test.dart`. این تغییر رفتار DnD یا مجوز را تأیید نمی‌کند؛ QA pointer، RTL، persistence و permission همچنان بازند.
- ۱ دسامبر — ممیزی P02.03: `TabsBloc` مقصد تاریخچه را با lookup backend تازه می‌سنجد و فقط خطای `RecordNotFound` را از history حذف می‌کند؛ خطاهای موقت مسیر را نگه می‌دارند. یادداشت قبلی CSV مبنی بر بازبودن skip مقصد ناموجود کهنه بود و اصلاح شد؛ reveal اجداد و QA واقعی باقی است.

- append پیام AI به سند موجود تا وجود append اتمیک با اعتبارسنجی anchor و مجوز/قفل backend و lease همهٔ مصرف‌کنندگان غیرفعال است. `DocumentManager` هنگام open مالکیت نمی‌دهد و close نشست مشترک را خارج می‌کند؛ صف isolate و readback پس از write جلوی race سایر مصرف‌کنندگان را نمی‌گیرند. شکست بخشی و persistence و QA واقعی بازند.

- P09 / مجوز Cloud مهمان: پاسخ احراز‌شدهٔ `get_shared_views` فقط ریشه‌های مستقیم را مجاز می‌کند؛ child viewهای cacheشده دیگر به‌عنوان فرزند مجاز وارد پاسخ نمی‌شوند و فهرست/دریافت مهمان به شناسهٔ ریشه محدود است. پاسخ DTO هنوز freshness/effective ACL برای فرزند را تضمین نمی‌کند؛ دسترسی مهمان به child تا قرارداد سرور و آزمون revoke زنده باز است. منبع پاسخ در نسخهٔ جاری درخواست Cloud است، نه cache محلی با refresh پس‌زمینه.

- P04 / حافظهٔ گروه: Gallery/List اکنون صفحه‌بندی گروه و cache محدود دارند، اما Rust `GroupData` هنوز `Row` کامل نگه می‌دارد چون `GroupPB` قدیمی برای Board و اعلان‌ها `RowMetaPB` کامل می‌فرستد. تبدیل cache به شناسه تنها پس از مهاجرت/hydrate consumerها امن است؛ مصرف حافظهٔ گروه‌های چندانتخابی و آزمون آن باز است.
- ۱ دسامبر — P04.02 / Feed reader snapshot: fallbackهای Quote/Code/Callout و بلوک ناشناخته از surface/radius/spacing توکن‌های AppFlowy UI استفاده می‌کنند؛ indent با EdgeInsetsDirectional در RTL/LTR حفظ می‌شود. تست widget برای light/dark و LTR/RTL افزوده شد ولی اجرا نشده؛ فایل‌ها `feed_document_snapshot.dart` و `feed_document_snapshot_theme_test.dart`. این بهبود style، رندر کامل بلوک‌ها یا مجوز/Cloud را تأیید نمی‌کند.

- P13: log مستقیم متن prompt/پاسخ/context/query و JSON نامعتبر در مسیرهای منتخب AI حذف شد؛ ممیزی همهٔ خطاها و سرویس‌ها، تست log capture و runtime و پاک‌سازی داده‌های قبلی انجام نشده‌اند.

- P13: [قرارداد پیشنهادی append AI](notion-ai-append-contract.fa.md) مرزهای anchor و مجوز و lease و idempotency و نتیجهٔ نامشخص را تعریف می‌کند؛ backend اتمیک و QA و persistence واقعی هنوز غایب یا تأییدنشده‌اند. رابط فعلی تغییری نکرده است.

- P13: API کنونی `ApplyAction` شرط anchor/مجوز و operation ID ندارد و Collab revision پین‌شده برای prev ناموجود جایگاه صفر را انتخاب می‌کند. append اتمیک و lease تمام مصرف‌کنندگان و persistence/dedupe مشترک نیازمند قرارداد و implementation لایه‌های مندرج در [ممیزی](notion-ai-append-contract.fa.md) است؛ UI فعلی تغییر نکرده.
- ۱ دسامبر — بازبینی P08 upload: payload native مقدارهای خالی `fileName/fileBytes` می‌فرستد؛ stage فایل یکتا است و خطای پیش از enqueue یا duplicate record فایل تازه را best-effort حذف می‌کند، بدون حذف رکورد/فایل موجود. codegen، تست/build و Cloud runtime اجرا نشده‌اند؛ QA binding و retry باقی است.
- ۲ دسامبر — P08.03: تصویر جلد سفارشی برای فرم داخلی به مسیر upload bytes موجود Cloud و ذخیرهٔ فایل Local بومی متصل شد؛ metadata type/value افزایشی دارد و preview پیش از ذخیره از bytes استفاده می‌کند؛ شکست save فایل تازه را best-effort پاک می‌کند. فایل قبلی پس از replacement/remove نگه داشته می‌شود چون Duplicate View همان metadata/URL را کپی می‌کند؛ reference-count برای حذف ایمن نداریم و احتمال فایل یتیم پذیرفته شده است. Local Web ذخیرهٔ پایدار ندارد و fail-closed می‌ماند. تست/build/codegen و runtime QA اجرا نشدند.

- ۲ دسامبر — P08.01: پاسخ نامعلوم `createRow` همان dialog را برای جلوگیری از submit مجدد غیرفعال می‌کند؛ backend پس از ساخت row، row detail را جدا می‌خواند و نبود detail را به UI به‌صورت failure می‌دهد. idempotency مقاوم بین dialogها و دستگاه‌ها موجود نیست و کاربر در وضعیت مبهم باید ردیف دیتابیس را بررسی کند.

- ۲ دسامبر — P10: تاریخچهٔ Local به snapshot خودکار محدودشده، preview/diff متنی و restore پشتیبان‌دار رسید؛ Server restore به دلیل نبود write ACL و revision/CAS غیرفعال است. بحث صفحه‌ای Local با reply/resolve/edit/delete و revision check اضافه شد، اما anchor، sync، mention اشخاص، inbox همکاری و Cloud ACL/API غایب‌اند. Snapshotهای legacy یا callback فاقد workspace provenance حفظ اما پنهان می‌مانند. Cloud/Guest/revoke، رسانهٔ جدا و QA runtime بازند؛ جزئیات در دو قرارداد P10 آمده‌اند.

- ۲ دسامبر — P10.01 concurrency fix: رزرو بازهٔ پنج‌دقیقه‌ای auto-snapshot اکنون با entry اتمیک per `(workspace, document)` انجام می‌شود تا دو handler هم‌زمان snapshot تکراری نسازند؛ خطای snapshot همچنان جلوی ویرایش را نمی‌گیرد. `git diff --check` بررسی شد؛ تست/build اجرا نشدند.

- ۲ دسامبر — P06.06: اجرای قالب ردیف پیش از هر مقدار و بدنه قفل/مجوز view را دوباره می‌خواند و تغییر فیلد را می‌سنجد؛ rollback فقط با مجوز تازه انجام می‌شود و عملیات چندمرحله‌ای اتمیک نیست. قالب با ID تهی/تکراری یا metadata/data نامعتبر fail-closed بارگیری نمی‌شود؛ ویرایش مقدارهای فیلدهای خارج از ادیتور و metadata ناشناخته را حفظ می‌کند. `git diff --check` بررسی شد؛ تست/build/QA نسخه‌های قدیمی، تعارض و rollback اجرا نشده‌اند.

- ۲ دسامبر — P03.04/P09: پیوند داخلی AppFlowy که به دلیل دسترسی/بررسی نشدن در صفحه درج نمی‌شود، به متن ساده paste می‌شود و از preview خارجی عبور نمی‌کند. این مرز، مجوز Cloud یا freshness/effective ACL صفحهٔ shareشده را حل نمی‌کند؛ QA Cloud و نقش‌ها باز است.
- ۲ دسامبر — P13.02 history follow-up: تاریخچهٔ محلی اکنون حذف انتخابی run با زوج `agentId/operationId` یا پاک‌کردن همهٔ اجراهای عامل انتخاب‌شده با تأیید دارد؛ تغییرها در صف نوشتن per-workspace با append سریال می‌شوند. رکورد persistence شامل version، run ID، agent ID، status، timestamp، پاسخ و نشانگر کوتاه‌شدن است؛ task/document/instructions/secret به‌عنوان فیلد ذخیره نمی‌شوند و تطبیق دقیق متن‌های ورودی و credential از پاسخ قبل از ذخیره جایگزین می‌شود. سقف پاسخ ۲۰٬۰۰۰ نویسه و preview صفحه‌ای ۵٬۰۰۰ نویسه است؛ پاسخ ناقص قابل درج نیست. Retry فقط prompt موقت dialog را آماده می‌کند و در نبود آن task را پاک می‌کند؛ اجرا خودکار نمی‌شود. Local Preferences فقط روی همین دستگاه است؛ Cloud/share/sync وجود ندارد. fa/en و RTL/theme-token حفظ شده‌اند. `git diff --check`، parse JSONهای fa/en، تطبیق ۱۰۷ کلید/placeholder `agentRunner` و parse/count CSV (۳۲۶ ردیف) پاک‌اند؛ تست/analyze/build/codegen و UI/API QA طبق درخواست اجرا نمی‌شوند.

### ۳ دسامبر ۲۰۲۶ — P13: ایمنی ویرایش و approval
- شاخه `codex/notion-ai-agents`: رضایت ارسال در ویرایش انتخاب بعد از تغییر عامل/درخواست/زمینه و شروع هر درخواست تازه باطل می‌شود. workspace پس از lookup مجوز دوباره بررسی می‌شود؛ در نتیجه نامشخص apply، preview باطل و apply مجدد همان preview مسدود می‌شود. approval MCP نامعتبر، تکراری یا بدون MCP فعال رد می‌شود. تست parser افزوده شد؛ تست، analyze، build و اجرای واقعی provider/Cloud انجام نشدند. atomicity، ACL سروری و persistence بازند. گام بعد: سخت‌گیری runner، تاریخچه و QA.

### ۳ دسامبر ۲۰۲۶ — P13: رضایت runner و تاریخچهٔ opt-in
- `local_agent_runner_dialog.dart`: رضایت ارسال پس از تغییر ورودی/عامل/زمینه و شروع هر اجرا باطل می‌شود. workspace و اعتبار سند قبل/بعد از تأیید MCP و قبل از درج پاسخ بازخوانی می‌شوند؛ بازکردن خروجی تاریخچه هنگام اجرا/نتیجه نامشخص مسدود است. بعد از تأیید نتیجه نامشخص درج، همان preview پاک می‌شود. ذخیره متن پاسخ هر اجرای runner پیش‌فرض خاموش و نیازمند opt-in است؛ رکورد قدیمی حفظ می‌شود، خروجی تازه redacted یا کوتاه‌شده قابل درج نیست. دو کلید fa/en اضافه و JSON parse شد. این کنترل‌ها client-side هستند؛ ACL سروری، atomicity، persistence، redaction کامل، اجرای provider و QA هنوز بازند. تست Flutter، analyze و build اجرا نشدند. گام بعد: QA مجوز/undo/عدم ارسال داده و MCP، سپس autofill با preview و بررسی revision.

### ۳ دسامبر ۲۰۲۶ — P13: کتابخانهٔ قالب محلی عامل
- Runner دارای انتخاب چهار قالب عملی خلاصه، ویرایش، ترجمه و اقدام‌هاست؛ انتخاب، فرم جدید ذخیره‌نشده با دستور ترجمه‌شده ایجاد می‌کند، نه اجرا. مدل فعلی باید بازبینی شود؛ کلید، task، scope سند، توکن، ابزارها، رضایت و history کپی نمی‌شوند. ذخیره با LocalAgentDefinitionStore موجود، شناسهٔ تازه و اجرای دستی بعدی انجام می‌شود. قالب‌های اشتراکی/Cloud، واردسازی خارجی و versioning باز هستند. JSON fa/en parse شد؛ تست، analyze، build و اجرای واقعی انجام نشدند. گام بعد: Autofill محدود و بازبینی‌شده.

### ۳ دسامبر ۲۰۲۶ — P13.03: تکمیل دستی یک سلول متنی
- مسیر جدید `local_ai_autofill_dialog.dart` در row detail دسکتاپ/موبایل روی ویژگی RichText غیرprimary و غیرمحاسباتی خالی، فقط LocalW و non-web فعال است. کاربر یک property متنی از همان ردیف را انتخاب می‌کند؛ متن دقیق منبع (حداکثر ۱۰٬۰۰۰ نویسه)، درخواست (۲۰۰۰) و دستور ثابت فقط با رضایت به Responses API و کلید موقت ارسال می‌شود. هیچ MCP یا history در این مسیر نیست. preview تا ۴۰۰۰ نویسه؛ قبل از ارسال/اعمال، workspace/مجوز/قفل/هویت فیلد/وجود ردیف و مقدار منبع/مقصد بررسی می‌شوند؛ write از API موجود سلول و readback انجام می‌شود. restore تا بازبودن dialog و در صورت تطبیق مقدار جدید ممکن است؛ نتیجه نامشخص retry خودکار ندارد. CAS/atomicity/persistence تضمین نشده؛ Cloud/Web، تنظیم property autofill پایدار، trigger و اجرای گروهی غایب‌اند. JSON fa/en parse شد؛ تست، analyze، build، provider و QA اجرا نشدند.

- P13.03 follow-up: callback اعتبار target اکنون هویت controller و view و cell را ثابت نگه می‌دارد؛ تغییر widget هدف عملیات را متوقف می‌کند. نبود منبع واجد شرایط و ورودی ناقص پیام ترجمه‌شده دارد؛ پس از خواندن منبع/مقصد، permission/lock/field دوباره بررسی و مقصد بازخوانی می‌شود. CAS همچنان موجود نیست؛ این فقط سخت‌گیری client-side است. تست/build/runtime اجرا نشده‌اند.

### ۳ دسامبر ۲۰۲۶ — P13.03: حافظهٔ دستی و شخصی‌سازی عامل
- `local_agent_memory_store.dart` و `local_agent_runner_dialog.dart`: یادداشت صریح تا ۴۰۰۰ نویسه، جدا با کلید نسخه‌دار حساب/Workspace/Agent در SharedPreferences همین دستگاه؛ ذخیره/ویرایش/حذف با preview و بررسی snapshot و scope. storage رمزنگاری‌شده نیست؛ secret وارد نشود. انتخاب قالب/عامل یا تغییر scope حافظه را به اجرا منتقل نمی‌کند. استفاده از یادداشت نمایش‌داده‌شده فقط opt-in هر اجرا و پس از readback تازه؛ `LocalAgentRuntime.run(approvedMemory: ...)` یادداشت را به‌عنوان reference untrusted به OpenAI می‌فرستد؛ MCP با حافظه حتی در runtime رد می‌شود، متن پاسخ run دارای حافظه در history ذخیره نمی‌شود. حذف عامل ابتدا حافظهٔ همین حساب را پاک می‌کند؛ دو عملیات اتمیک نیستند و حافظهٔ حساب‌های دیگر حذف نمی‌شود. یادگیری خودکار، memory extraction، RAG چندمنبعی، shared memory، Cloud sync، encryption، وب، و اتصال این حافظه به AI Edit/Autofill خارج از این مرحله‌اند. تست scope/حذف/تعارض/سقف نوشته شد؛ Flutter test/analyze/build، QA و API واقعی اجرا نشده‌اند. JSON fa/en و CSV بررسی می‌شوند. گام بعد: QA حافظه و سپس مدیریت اتصال‌های Agent با مجوز محدود.

- بازبینی تکمیلی P13 حافظه: پیش‌نمایش خروجی اجرای دارای حافظه و درج آن به همان account/workspace/agent محدود است؛ dialog ویرایش حافظه در تغییر scope یادداشت را پنهان می‌کند. مسیر read سند در runner به `canReadPage` موجود fail-closed متصل شد؛ fallback readOnly برای share نامعتبر دلیل دسترسی محسوب نمی‌شود و برخی shareهای inherited ممکن است تا تأیید backend رد شوند. قبل ارسال memory+document متن سند دوباره تطبیق داده می‌شود. تست رد حافظه نامعتبر و ترکیب MCP پیش از هر HTTP افزوده شد؛ تست Flutter/analyze/build اجرا نشدند. CI قبلی فقط commitlint بود.

### ۳ دسامبر ۲۰۲۶ — P13.02: مدیریت اتصال‌های محلی و MCP چنداتصالی
- `local_agent_connections.dart` کاتالوگ نسخه‌دار حداکثر ۲۰ نمایهٔ endpoint/name/label/allowlist/enabled جدا به تفکیک account و Workspace در preferences محلی؛ هیچ توکن در serialization نیست. dialog `local_agent_connections_dialog.dart` افزودن/ویرایش/حذف/فعال‌سازی و انتخاب صریح تا چهار اتصال برای هر اجرا، توکن موقت per-connection و ذخیره یا ذخیره+انتخاب دارد. runner انتخاب را بعد از اجرا/تغییر عامل/قالب پاک می‌کند؛ کاتالوگ انتخاب‌شده فقط برای آن اجرا جایگزین legacy single MCP است. `LocalAgentRuntime.run` ابزارهای چند MCP را با label یکتا و allowlist مستقل و require_approval always به Responses API می‌فرستد؛ قبل از request و هر approval و قبل از continuation snapshot و scope و read permission دوباره بررسی می‌شود؛ memory و ذخیره متن پاسخ برای catalog run غیرفعال‌اند. حذف/disable فقط محلی است، لغو توکن provider نیست؛ discovery OAuth/refresh/revoke/secure vault/tunnel/Cloud/Web، DNS/SSRF سمت provider، CAS cross-process، تست و QA بازند. API docs: https://developers.openai.com/api/docs/guides/tools-connectors-mcp . JSON fa/en parse شد؛ تست رگرسیون نوشته می‌شود، Flutter analyze/test/build و provider واقعی اجرا نشدند. گام بعد: QA و مدیریت lifecycle OAuth با backend واقعی.

- تکمیل P13.02: پاسخ mcp_call با approval ID و label/name/آرگومان JSON canonical و allowlist همان عملیات تطبیق می‌خورد؛ مشاهدهٔ فراخوانی نامعتبر نتیجه را uncertain می‌کند، نه rollback عمل خارجی. snapshot متن سند در guard اجرای چنداتصالی دوباره تطبیق داده می‌شود و preview آن با scope حساب/Workspace/Agent محدود است. تست رد observed call نامعتبر افزوده شد؛ تست Flutter/analyze/build و API اجرا نشدند. CI نخست فقط commitlint موفق است.

### ۳ دسامبر ۲۰۲۶ — P13.02: OAuth Device Authorization محلی
- `local_agent_device_oauth.dart` و `local_agent_device_oauth_dialog.dart`: RFC 8628 public client device grant با endpoint صریح trusted same-origin HTTPS و client ID، scope اختیاری؛ نمایش verification URI و کد، polling محدود به TTL/interval/slow_down، cancel با بستن پنجره، no redirects، پاسخ محدود، بدون ذخیره token/client secret. refresh و revoke RFC 7009 در همان dialog فقط در صورت پشتیبانی endpoint؛ خطای نامشخص credential را کنار می‌گذارد و retry خودکار ندارد. فقط access token و expiry به catalog selection و MCP grant واقعی منتقل می‌شوند؛ expiry قبل از اولین درخواست و continuation بررسی می‌شود. هیچ credential در preferences/history ثبت نمی‌شود. عدم نگهداری refresh پس از خروج تصمیم عمدی است؛ لغو بعد از خروج نیازمند provider است. Device grant فقط برای provider سازگار با same-origin و public client؛ نه OAuth authorization-code/PKCE عمومی MCP، discovery، dynamic registration، secure vault پایدار، Cloud یا Web. `apps/web/src/application/integrations/oauth.ts` جریان Cloud مستقل است و تغییر نکرد. RFC 8628 و RFC 7009. تست رگرسیون نوشته شد؛ Flutter test/analyze/build و provider واقعی اجرا نشده‌اند. گام بعد: QA و Skills/Orchestration؛ OAuth عمومی نیازمند backend/registration معتبر است.

### ۳ دسامبر ۲۰۲۶ — P13: اتصال مهارت Library به اجرای عامل
- `local_agent_skill_service.dart` و `local_agent_skill_picker.dart`: انتخاب یک سند واقعی دارای metadata `LibraryDefinition.kind == skill` از Workspace محلی فعال با حساب/Workspace/Agent ثابت، عدم نمایش archive/ancestor و membership؛ read ACL پیش/پس خواندن و استخراج فقط متن inline (بدون dereference فایل/صفحه/پیوند) تا ۸۰۰۰ نویسه و ۵۱۲ بلوک، پیش‌نمایش دقیق. runner سند را قبل از request دوباره می‌خواند و snapshot را تطبیق می‌دهد؛ رضایت هر اجرا تازه است و `approvedSkillInstructions` به instructions واقعی Responses API متصل است. MCP، memory و ذخیره متن پاسخ در skill run غیرفعال؛ scope پاسخ محدود. مهارت ترکیبی/اجرای ابزار/قالب مهارت/Cloud/Web و دسترسی سرور بازند. تست نوشته شده ولی Flutter test/analyze/build و provider/UI QA اجرا نشده‌اند. گام بعد: orchestration با approval بین مراحل و قالب مهارت.

### ۳ دسامبر ۲۰۲۶ — P13: زنجیرهٔ دستی عامل‌ها
- `local_agent_pipeline.dart` و `local_agent_pipeline_dialog.dart`: از runner در LocalW، ۲ تا ۴ تعریف ذخیره‌شده و فاقد MCP را انتخاب/مرتب می‌کند؛ task مشترک و کلید موقت، preview دستور دقیق هر مرحله و رضایت مستقل؛ هر click یک اجرای واقعی LocalAgentRuntime است. پاسخ قبلی فقط opt-in با سقف ۳۰هزار code unit به‌عنوان reference untrusted منتقل می‌شود. تعاریف ذخیره‌شده و scope دوباره قبل درخواست تطبیق می‌خورند؛ خطا، cancel و خروجی بیش از سقف زنجیره را متوقف می‌کنند. خروجی موقت و قابل copy است؛ سند، memory، skill، MCP، history و اجرای پس‌زمینه ندارند. اعتبارنامه در preferences نیست؛ هیچ trigger/branching/parallel/Cloud/Web/persistent workflow یا parity کامل ادعا نشده. اعتبار در لحظهٔ request client-side است؛ build/analyze/test/UI/provider QA انجام نشده؛ تست‌های regression نوشته شدند. graph مهارت قبل تبدیل سند از cycle/missing block محافظت شد. گام بعد: QA و web search opt-in/citations؛ orchestration خودکار نیازمند backend واقعی.

- تکمیل گیت P13: پیش از هر مرحلهٔ pipeline هویت حساب و LocalW و workspace از backend نیز تأیید می‌شوند؛ خطای خواندن مهارت قبل از درخواست به‌صورت خطای preflight گزارش می‌شود. رکورد Agent Orchestration در inventory به partial اصلاح شد. در سه commit قبلی CI صرفاً Commitlint موفق بود؛ JSON ترجمه‌ها معتبر و کلیدهای fa/en برابر، CSV ۳۲۶ ردیف چهارستونه بود. اجرای Flutter tests/analyze/build و API واقعی همچنان انجام نشده است.


### ۳ دسامبر ۲۰۲۶ — P13: پنجرهٔ پژوهش عمومی و منابع
- Runner به پنجرهٔ واقعی `LocalAgentWebSearchDialog` وصل شد؛ task عمومی جداگانه با مدل انتخابی و کلید موقت و رضایت مستقل ارسال می‌شود. متن سند، دستور خصوصی Agent، Skill، Memory و MCP ارسال نمی‌شوند؛ متن و ارجاع‌ها در history/document ذخیره نمی‌شوند. ارجاعات provider در جایگاه متن و فهرست منابع clickable هستند؛ بازکردن URL با تأیید و نمایش مقصد انجام می‌شود. حساب/workspace پیش از درخواست و پیش از نمایش/بازکردن منبع بررسی می‌شوند. نسخهٔ Web و Cloud runtime مستقل ندارند؛ این قابلیت BYOK native و partial است. fa/en و inventory به‌روز شدند؛ JSON parse و anchor/static review انجام شد؛ تست، analyze، build و provider/UI QA اجرا نشده‌اند.

- ۳ دسامبر — P02 وب: تکمیل بستهٔ فیلترهای metadata و تاریخ شمسی/میلادی و keyboard tree و جست‌وجوی چند workspace با roster واقعی. بازبینی نهایی: حذف import بلااستفاده، guard تغییر roster و layout cleanup و reset opening، AI overview در حالت فیلتر حتی در مصرف مستقیم BestMatch غیر فعال است و تست ViewList delegation اضافه شد. CSV ردیف Navigation از غایب به partial اصلاح شد و یادداشت Search filters/Workspace search/Sidebar edit controls/Tabs Beta به‌روز شد؛ تکمیل runtime ادعا نمی‌شود. آزمون مستقل Node 22 با تطبیق hash فایل تقویم و parser: ۱۱ assertion تهران و ۱۱ برلین پاس. محیط اجرای پروژه DNS GitHub ندارد و pnpm/Flutter نصب نیست؛ Jest/type-check/build و QA سرور/دستگاه باز. Archive native Cloud نیاز به مدل folder section و migration هم‌زمان در Rust/Cloud و policy visibility/index/sync/permission دارد؛ Flutter cross-workspace به SearchQueryPB/SearchManager و scope مجاز نیاز دارد. ادغام main انجام نشد.

- ۳ دسامبر — P11.01/02/03 (partial): قرارداد و اجرای native محدود Checkbox دستی در workspace محلی، کنترل native scope/lock و journal claim/result بدون retry خودکار؛ جزئیات و مرزهای QA در [سند P11](notion-p11-local-automation.fa.md). UI، codegen و integration/QA، scheduler، Cloud، webhook/email و secret store هنوز بازند؛ هیچ آیتم تکمیل اعلام نشده است.

- ۳ دسامبر — P11: builder و تاریخچهٔ یک‌بارهٔ دستی در جزئیات ردیف Flutter desktop/mobile، ترجمهٔ fa/en-US، تاریخ جلالی و تأیید صریح، لغو قبل از dispatch؛ مسیر native متصل است. ثبت duplicate/uncertain بدون ارسال دوباره، کنترل عضویت ردیف و notification عادی حفظ شدند. تست و codegen و QA و build اجرا نشده‌اند؛ وب، trigger پایدار، scheduler، server ACL و integrations هنوز بسته نشده‌اند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: قرارداد native قواعد دستی نسخه‌دار قابل ذخیره و فعال‌سازی جدا، CAS revision، AND/OR و ۸ شرط/عمل Checkbox در همان ردیف، provenance و رد replay متفاوت. تست‌ها اضافه شدند ولی اجرا نشده‌اند؛ codegen، UI، trigger خودکار، scheduler و server/Web بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: builder مشترک Flutter برای قواعد ذخیره‌شده، enable/disable مستقل، AND/OR و چند شرط/action Checkbox، اجرای latest revision، provenance تاریخچه، لغو صریح پیش از ارسال؛ ترجمهٔ fa/en. codegen، تست و QA اجرا نشده‌اند؛ trigger خودکار، scheduling، Cloud/Web و integration هنوز بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: محرک native مستقیم تغییر Checkbox در rule فعال محلی با before/after زیر database lock، عدم dispatch برای no-op و عدم recursion؛ بدون ادعای delivery پایدار. sync/bulk/import/Cloud/scheduler و UI/codegen/QA هنوز بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: انتخاب محرک تغییر مستقیم Checkbox در UI desktop/mobile و تأیید enable جدا و disable؛ قاعدهٔ خودکار فقط به native UpdateCell مستقیم وصل است و manual dispatch ندارد. محدودیت foreground/نبود delivery پایدار روشن است؛ codegen و QA، sync/bulk/import و scheduler و Cloud/Web همچنان بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: سه تست integration مسیر EventBuilder برای تغییر واقعی چند action، replay، trigger/no-op/disable، scope و lock اضافه شد؛ سقف journal و directory ناقص کنترل شدند. تست‌ها اجرا نشده و codegen/build/QA، outbox و scheduler و Cloud/Web بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/02: حالت صریح بدون شرط اضافی (kind: always) در تعریف v2، قواعد ذخیره‌شده و builder مشترک Flutter اضافه شد. شرط تهی، ترکیب Always با شرط دیگر و OR با Always رد می‌شوند؛ مجوز، journal، تأیید فعال‌سازی، اعتبارسنجی هدف و عدم recursion حفظ شدند. دو آزمون واحد و یک آزمون EventBuilder افزوده شد؛ تست، codegen، build و QA اجرا نشده‌اند. نسخه‌های قدیمی شرط جدید را نمی‌خوانند (fail-closed). scheduler، outbox، server ACL و Web همچنان بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/02: دو محرک native جدید، تغییر واقعی متن RichText و هر دو جهت تغییر Checkbox، در مسیر مستقیم UpdateCell و builder مشترک Flutter اضافه شدند. before/readback تحت write lock؛ no-op، فیلد نامعتبر، enable بدون نوع صحیح و dispatch دستی rule خودکار رد می‌شوند؛ متن سلول وارد تعریف یا journal نمی‌شود. یک تست واحد و یک integration EventBuilder اضافه شد؛ تست، codegen، build و QA اجرا نشده‌اند. محدود به ردیف/نمای محلی و برنامهٔ باز؛ outbox، scheduler، Cloud/Web و اکشن‌های دیگر بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/03: شرط خالی/غیرخالی بودن RichText و عمل تعیین/پاک‌کردن متن ثابت در همان ردیف، همراه Checkbox و AND/OR، در Rust و Flutter desktop/mobile پیاده شد. مقصدها پیش از هر write اعتبارسنجی می‌شوند؛ readback، no-op و journal replay حفظ شده‌اند. متن تنظیم‌شده (نه snapshot سلول) به‌صورت محلی در rule و claim ذخیره می‌شود؛ UI هشدار عدم ورود secret و سقف ۲۵۶ بایت UTF-8 دارد. یک تست واحد و یک integration واقعی افزوده شدند؛ تست/build/codegen/QA اجرا نشده‌اند. scope دیتابیس، scheduler، outbox، Cloud/Web و integration بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/03: مقایسهٔ Number با شش عملگر و تعیین عدد ثابت از مسیر native EventBuilder، Decimal دقیق و سقف ۱۸ رقم، کنترل نوع و رد قالب‌بندی نامطمئن پیش از write و readback اضافه شد. UI هنوز این variant را نمی‌سازد؛ یک تست واحد و یک integration افزوده شده و اجرا نشده‌اند. سایر انواع، scope دیتابیس، outbox، scheduler و Cloud/Web بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/03: UI مشترک desktop/mobile برای NumberCompare و SetNumber به موتور native کامیت bd288728 وصل شد؛ شش عملگر، نرمال‌سازی رقم فارسی/عربی و ممیز فارسی، اعتبارسنجی نوع، سقف ۱۸ رقم و ترجمه fa/en. فرمت‌های عددی که roundtrip دقیق ندارند fail-closed هستند. تست/build/codegen/QA اجرا نشده‌اند؛ scope دیتابیس، outbox، scheduler، Cloud/Web و سایر نوع‌ها بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: اصلاح خطای تولید patch رابط Number در کامیت d0d1090؛ رشتهٔ regex به‌علت تفسیر replacement و بخش تکراری فایل اصلاح شدند. بررسی ایستای یکتایی کلاس‌ها و validator انجام شد؛ analyzer و build و تست اجرا نشده‌اند.

## P08.01 — ایجنت ۶: اعتبارسنجی مستقل از viewport و کنترل ثبت

- فرم طولانی: پیش از هر ارسال واقعی یا شبیه‌سازی، پاسخ سؤال‌های فعال از مدل (حتی ویجت‌های ساخته‌نشده در ListView) اعتبارسنجی می‌شود؛ پاسخ‌های شرطی پنهان نوشته یا اعتبارسنجی نمی‌شوند. متن/عدد/URL/ایمیل از validator مشترک استفاده می‌کنند؛ عدد غیرمتناهی، انتخاب حذف‌شده و سقف انتخاب نامعتبر رد می‌شوند. تاریخ/پیوست اجباری نیز بدون اتکا به widget بررسی می‌شوند؛ Relation مسیر async قبلی را حفظ می‌کند. خطا همراه نام سؤال و ترجمه fa/en است؛ فرم بدون سؤال فعال ثبت نمی‌شود. پیش‌نمایش و ذخیره از بررسی مشترک تنظیمات استفاده می‌کنند.
- حین ذخیره/ارسال، ویرایش، focus، بستن dialog و پاسخ دیررس date picker محدود می‌شود؛ پس از آماده‌سازی پیوست، اعتبارسنجی و guard نوشتن دوباره اجرا می‌شوند. مسیر createRow/writeAnswer/rollback و schema قبلی حفظ شده‌اند. هیچ endpoint/مهاجرت/انتشار عمومی یا anonymous اضافه نشده است.
- فایل‌های تغییرکرده: `database_form_dialog.dart`، `form_answer_validation.dart`، `form_answer_validation_test.dart`، ترجمه‌های fa/en و چهار سند برنامه. تست‌های pure نوشته شدند؛ Flutter analyze/test/codegen/build و QA واقعی وب/موبایل/RTL/Cloud اجرا نشده‌اند (این محیط connector-only است). گام بعد: اجرای `flutter test test/unit_test/database/form_answer_validation_test.dart` و widget/integration test فرم بلند، شرط پنهان، پیوست و rollback؛ idempotency بین دستگاه‌ها، People، Local Web storage، public token/revoke/rate-limit، اعلان و تحلیل پاسخ بازند. تغییر مشترک دیتابیس/Rust/سرور انجام نشده؛ ترجمه‌ها و چهار سند ممکن است نیازمند حل تعارض در ادغام موازی باشند. P08 بسته نشده است.

## P08.01 — ایجنت ۶: حفظ metadata و فرم قدیمی

- فرم با metadata خراب/نسخه ناشناخته، شناسه سؤال تکراری یا شرط ناقص به‌عنوان فرم تازه باز نمی‌شود؛ حالت خطا، retry و close دارد. شرط معتبر اما وابسته به گزینه یا منبع حذف‌شده هنگام load حذف نمی‌شود؛ save/preview/submit تا اصلاح صریح شرط متوقف می‌شوند. ویژگی تازه دیتابیس در فرم ذخیره‌شده به‌صورت پیش‌فرض opt-in است. مقایسه snapshot `database_form` در callback موجود CAS از overwrite فرم تغییرکرده جلوگیری می‌کند؛ ثبت پاسخ نیز قبل از createRow metadata تازه را می‌سنجد. این preflight تراکنش اتمیک با ایجاد ردیف یا CAS بین دستگاه‌ها نیست.
- Formula/Rollup backing RichText از سؤال‌ها کنار گذاشته می‌شود و metadata محاسباتی تازه در save و submit دوباره بررسی می‌شود؛ guard controller قبل از write نیز حفظ می‌شود. در مدل بومی `field_entities.rs` نوع Person وجود ندارد؛ افزودن آن به schema مشترک P04/P05 و identity/ACL نیاز دارد. ۱۶ کلید locale غایب و ۴ کلید تازه برای retry/conflict/checkbox در fa/en اضافه شدند. هیچ تغییر Rust، shared controller، server، row schema یا endpoint عمومی ایجاد نشد. تحلیل اختصاصی پاسخ نیازمند provenance ردیف‌های فرم (با ردیف عادی یکسان نیستند)، notification و public/anonymous نیازمند backend هستند؛ Local Web storage و idempotency سراسری بازند.
- فایل‌های `database_form_dialog.dart`، `form_configuration_metadata.dart`، `form_configuration_metadata_test.dart`، fa/en و اسناد P08 تغییر کردند. JSON ترجمه parse و تمام کلیدهای مستقیم فرم بررسی شد؛ تست نوشته شد ولی Flutter/Dart analyze/test/build/codegen و QA runtime اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_configuration_metadata_test.dart test/unit_test/database/form_answer_validation_test.dart`، بررسی integration فرم قدیمی/تغییر هم‌زمان/شرط stale/فیلد تازه/RTL و طراحی provenance/idempotency مشترک. P08 همچنان باز است.

## P08.03 — ایجنت ۶: ثبت منشأ پاسخ و گزارش اولیهٔ داخلی

- مدل RowMetaPB فیلد منشأ پاسخ ندارد. برای گزارش محدود داخلی، پس از موفقیت همهٔ writeAnswerها (نه preview و نه rollback)، receipt شامل row ID و زمان UTC دستگاه در کلید مستقل `database_form_response_receipts` نسخهٔ ۱ از ViewPB.extra ثبت می‌شود. کلید به view ID مقید است تا Duplicate View پاسخ‌های مبدأ را به کپی نسبت ندهد؛ ۱۰۰۰ receipt سقف صریح است و دادهٔ قدیمی خودکار حذف نمی‌شود. مجوز خواندن/نوشتن و وجود row پیش از ثبت کنترل می‌شود؛ updateViewExtra از CAS موجود استفاده می‌کند. در شکست receipt، پاسخ موفق حذف نمی‌شود و صفحهٔ پایان با پیام fa/en امکان retry فقط همان receipt (idempotent بر اساس row ID) می‌دهد. این مسیر جدا از تراکنش row و غیرقطعی بین کلاینت‌هاست؛ شکست ثبت یا بستن فرم می‌تواند پاسخ ثبت‌شده ولی بدون receipt باقی بگذارد. idempotency ایجاد پاسخ، identity/anonymous، provenance قابل حسابرسی و migration پاسخ‌های قبلی ادعا نمی‌شود.
- گزارش واقعی از `getReportRows` و اشتراک row IDهای آن با receiptهای همان view ساخته می‌شود؛ فقط نتیجهٔ فیلتر بومی (نه computed query محلی)، بدون خواندن محتوای سلول یا شمارش rowهای حذف‌شده/غیرقابل‌دسترسی. `canReadPage` پیش/پس از query و قبل از نمایش بررسی می‌شود؛ تغییر extra موجب رد snapshot است، refresh دادهٔ قبلی را پنهان می‌کند. تعداد، آخرین تاریخ و نمودار هفت روز، empty/loading/error/retry، تاریخ محلی/جلالی و پوستهٔ مشترک افزوده شدند. گزارش snapshot دستی است، realtime/ACL سروری مستقل یا تحلیل پاسخ به تفکیک سؤال نیست و timestamp دستگاه معتبر حسابرسی نیست. سقف و پوشش ناقص در UI توضیح داده شده است.
- فایل‌های `database_form_dialog.dart`، `form_response_receipts.dart`، `form_response_report_dialog.dart`، `form_response_receipts_test.dart`، fa/en و اسناد P08 تغییر کردند. Rust، DB schema و server مشترک دست‌نخورده‌اند. JSON ترجمه parse و کلیدهای مستقیم فرم/گزارش بررسی شدند؛ شش تست pure نوشته شده ولی Flutter analyze/test/build/codegen و QA runtime اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_response_receipts_test.dart test/unit_test/database/form_configuration_metadata_test.dart test/unit_test/database/form_answer_validation_test.dart` و integration تست permission/CAS/retry/duplicate/delete/filter. Person، فرم standalone، Local Web storage، public token/revoke/rate-limit، اعلان، analytics پیشرفته و idempotency بین دستگاه‌ها بازند. P08 بسته نشده است.

## P08.03 — ایجنت ۶: تحلیل سؤال و خروجی CSV پاسخ‌ها

- از گزارش اولیهٔ پاسخ، dialog واقعی تحلیل سؤال‌ها با انتخاب propertyهای قابل نمایش فرم فعلی، شمارش سلول‌های دارای مقدار/خالی، توزیع checkbox و select بر اساس option ID، جست‌وجوی پاسخ و نمایش ۲۵تایی فهرست افزوده شد. داده‌ها از `getReportRows` و receipt همان view و `CellBackendService.getCell` فقط برای ردیف/سؤال منتخب خوانده می‌شوند؛ نه snapshot همهٔ rowهای خام. RichText/Number با UTF8، URL/Date/Select/Checkbox/Relation/Media با protobuf بومی decode می‌شوند؛ Relation و Media فقط تعداد، بدون مسیر/URL فایل یا خواندن دیتابیس مقصد. Formula/Rollup حذف می‌شوند. scope قبل/بعد با metadata/field signature/row ID مقایسه و read access دوباره کنترل می‌شود؛ خواندن سلول‌ها اتمیک یا realtime نیست و مقادیر فعلی هستند، نه پاسخ تاریخی. پاسخ‌های قدیمی فاقد receipt، eligibility تاریخی شرط‌ها و rowهای فیلترشده/حذف‌شده شمرده نمی‌شوند.
- CSV تک‌سؤال یا تمام سؤال‌های قابل گزارش، شناسهٔ row و زمان UTC، header با field ID، UTF-8 BOM، escape نقل‌قول/خط‌جدید و neutralize فرمول‌های Excel/Sheets. native desktop/mobile از file picker، وب از Blob با MIME CSV استفاده می‌کند. خروجی تازه پس از انتخاب مسیر دسکتاپ و کنترل مجوز و scope تولید می‌شود. سقف ۴۰۰۰ سلول و ۸ MiB، بدون truncation خاموش؛ جست‌وجو فقط نمایش را محدود می‌کند، نه خروجی. دسترسی در طول عملیات client-side است و نیاز به authorization سرور مستقل همچنان باز است. تغییر schema/Rust/server/shared services انجام نشده.
- فایل‌های `form_question_report_service.dart`، `form_report_values.dart`، `form_question_report_dialog.dart`، `form_response_report_dialog.dart`، conditional CSV IO، `form_report_values_test.dart`، fa/en و اسناد P08 تغییر کردند. JSON ترجمه parse شد؛ چهار تست pure/protobuf نوشته شده ولی Flutter analyze/test/build/codegen و QA runtime اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_report_values_test.dart test/unit_test/database/form_response_receipts_test.dart` و integration permission/cancel/filter/export دسکتاپ/وب/موبایل. provenance اتمیک، idempotency سراسری، Person، standalone، Local Web attachment، public/anonymous/revoke/rate-limit و اعلان باقی‌اند. P08 بسته نشده است.

## P08.01 — ایجنت ۶: صفحهٔ فرم مستقل با دیتابیس بومی

- از دکمهٔ فرم موجود در Grid دسکتاپ/موبایل، گزینهٔ ساخت فرم مستقل با نام دلخواه فعال است. پس از خواندن source و parent و کنترل read/write و lock، `ViewBackendService.createView` با Grid بومی، `viewId` مشخص و marker نسخه‌دار `database_form_standalone` بدون `database_id` اجرا می‌شود؛ parent فعلاً فقط Document/Space قابل‌ویرایش است. نتیجه با getView و getDatabaseId هر دو نما و مستقل بودن database ID تأیید می‌شود. در نتیجهٔ مبهم، create مجدد همان dialog غیرفعال است و کاربر باید فهرست صفحات را بررسی کند؛ rollback خودکار/حذف احتمالی داده انجام نمی‌شود. صفحه از مسیر ActionNavigation موجود باز می‌شود یا در فهرست صفحات قابل دسترسی است. هیچ پاسخ/فیلدی از source کپی نمی‌شود؛ seedهای پیش‌فرض native همان دیتابیس جدید هستند و پاسخ فرم شمرده نمی‌شوند.
- Desktop/Mobile Grid builders بر اساس marker به `StandaloneFormPage` می‌روند؛ controller متعلق به tab حفظ می‌شود و قبل از فرم با permission و open واقعی fields آماده می‌گردد. فرم همان editor/runtime/preview/validation/attachments/reporting قبلی را در صفحه به‌کار می‌برد (بدون Dialog تو در تو برای runtime)؛ دکمهٔ جدول داده‌ها به Grid واقعی همان database و بازگشت به فرم متصل است تا اضافه‌کردن property و مشاهدهٔ rowها ممکن باشد. مسیر initialRowId جدول را باز می‌کند. خواندن و نوشتن فرم مستقل در این مرحله فقط برای کاربر داخلی دارای مجوز قابل تأیید است؛ read-only فرم عمومی نیست. Clientهای قدیمی marker را نادیده گرفته و Grid بومی را می‌بینند. marker ناشناخته/خراب Grid fallback دارد. صفحهٔ standalone هنوز از دکمهٔ + سایدبار به‌صورت مستقیم قابل ساخت نیست و تب/آیکون اختصاصی فرم ندارد؛ محدودیت root/parent و ACL واقعی Cloud و mobile/web runtime باید QA شوند.
- فایل‌های `form_standalone_metadata.dart`، `create_standalone_form_dialog.dart`، `standalone_form_page.dart`، `database_form_dialog.dart`، `grid_page.dart`، `mobile_grid_page.dart`، `form_standalone_metadata_test.dart`، fa/en و اسناد P08 تغییر کردند. دو تست marker نوشته شد؛ Flutter analyze/test/build/codegen اجرا نشده است. گام بعد: `flutter test test/unit_test/database/form_standalone_metadata_test.dart`، integration ساخت/بازکردن/تعویض فرم و جدول/permission/نتیجهٔ مبهم و سپس مسیر ساخت مستقیم از صفحه/سایدبار. تغییر Rust/schema/server/endpoint عمومی انجام نشد. Person، provenance اتمیک، idempotency سراسری، Local Web attachment، public/anonymous/revoke/rate-limit و اعلان بازند. P08 بسته نشده است.

## P08.01 — ایجنت ۶: مسیر ساخت فرم از سایدبار و نمای متصل

- دکمهٔ مستقل فرم کنار ایجاد صفحهٔ سایدبار برای Space فعلی و کنار + صفحهٔ Document در درخت صفحات اضافه شد؛ با dialog مشترک و parent ID مشخص، مجوز read/write و lock دوباره بررسی می‌شوند، صفحهٔ Grid بومی بدون database_id ساخته و پس از تأیید باز می‌شود. در موبایل نوع Form به فهرست ساخت نما و مسیر slash/toolbar دیتابیس داخل سند اضافه شد؛ ساخت فرم مستقل در سند از همان dialog کنترل‌شده استفاده می‌کند و انتخاب منقضی را بازنویسی نمی‌کند. آیکون فرم در سایدبار و تب دسکتاپ و فهرست موبایل اضافه شد. رفتار ایجاد صفحهٔ عادی و کلید میانبر آن حفظ شد. workspace بدون Space فعلاً مسیر مستقیم ندارد.
- نمای Form در منوی + تب دیتابیس دسکتاپ و موبایل با dialog واقعی و `database_id` منبع ایجاد می‌شود؛ marker v1 با `linked_source_id` به parent view مقید است، database ID مقصد باید با منبع یکسان باشد. تنظیمات/receipt هر view مستقل می‌ماند. گارد منبع در prepare/load/write/current configuration و گزارش‌های کلی و سؤال قرار دارد؛ دسترسی parent، تطابق database ID و خوانا بودن/خالی بودن metadata محاسباتی parent بررسی می‌شود. چون metadata Formula/Rollup هنوز per-view است، منابع دارای computed property در parent موقتاً پشتیبانی نمی‌شوند. این گارد سمت کلاینت است، نه registry کل دیتابیس یا ACL اتمیک سرور؛ تغییر هم‌زمان در سایر viewها و مسیرهای legacy/جدول نیاز به integration QA دارند. هیچ endpoint عمومی، schema Rust یا تغییر Freezed اضافه نشد.
- فایل‌های form_standalone_metadata/linked_source_guard/create_standalone_form_dialog/standalone_form_page/database_form_dialog/form_question_report_service/form_response_report_dialog، sidebar_new_page_button/view_item، tab_bar_add_button/tab_bar_header، mobile_database_insertion/database_view_list، تست marker و تست enum mobile، fa/en و اسناد P08 تغییر کردند. JSON ترجمه parse شد؛ تست marker جدید و تست فهرست mobile به‌روزرسانی شد. Flutter analyze/test/build/codegen و QA runtime اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_standalone_metadata_test.dart test/unit_test/editor/mobile_database_insertion_test.dart`؛ تست integration مجوز، ایجاد واقعی، navigation و گزارش linked/standalone، بررسی registry محاسباتی بین نماها و merge با ایجنت‌های P02/P03/P04. Person، provenance اتمیک، idempotency سراسری، Local Web attachment، public/anonymous/revoke/rate-limit و اعلان بازند. P08 بسته نشده است.

## P08.03 — ایجنت ۶: حفاظت نشست، شناسه اختیاری و پایش گزارش

- `FormSubmissionSession` از API واقعی getCurrentUserProfile/getCurrentWorkspace شناسه account/workspace را گرفته و پیش از create، هر write، rollback، cleanup و ثبت/retry receipt بررسی می‌کند. در تغییر نشست، ادامهٔ نوشتن و rollback در حساب دیگر ممنوع است؛ امکان row ناقص و نتیجهٔ نامشخص باقی است و سرور هنوز تراکنش اتمیک ندارد. گزارش کلی و گزارش سؤال/CSV نیز به نشست زمان بازکردن گزارش مقید شده‌اند و access و linked source دوباره بررسی می‌شود. هیچ token/email/name در receipt ذخیره نمی‌شود.
- ثبت account ID در receipt نسخه ۱ اختیاری، پیش‌فرض خاموش و همراه توضیح فارسی/انگلیسی قابل‌مشاهده بودن برای خوانندگان گزارش و CSV است؛ preview چیزی ذخیره نمی‌کند. شناسه از نشست واقعی کلاینت گرفته می‌شود، نه input، اما metadata قابل‌تغییر است و attestation سرور نیست. receipt قدیمی بدون شناسه و active_question_ids خوانده می‌شود. شناسهٔ سؤال‌های فعال در لحظهٔ ارسال تا ۲۰۰ سؤال بدون محتوای جواب ثبت می‌شود و در گزارش/CSV قابل مشاهده است؛ نبودن شناسه/سؤال فعال به معنی anonymous یا جواب منفی نیست. تاریخچهٔ تغییرناپذیر و ذخیرهٔ مقادیر تاریخی هنوز نیاز به مدل سروری با ACL و retention دارد.
- گزارش کلی دارای گزینهٔ خاموش پیش‌فرض پایش ۳۰ ثانیه‌ای تا زمان باز و فعال بودن route گزارش، baseline و شمارش IDهای تازه قابل مشاهده، reset دستی و توقف هنگام failure/dispose است. تغییر فیلتر می‌تواند ردیف تازه قابل مشاهده محسوب شود؛ این inbox/email/push یا اعلان پس‌زمینه نیست. هیچ PII یا مقدار پاسخ در notification ذخیره نمی‌شود.
- فایل‌های `form_response_receipts.dart`، `form_submission_session.dart`، `database_form_dialog.dart`، `form_question_report_dialog.dart`، `form_question_report_service.dart`، `form_response_report_dialog.dart`، دو تست session/receipt، fa/en و اسناد P08 تغییر کردند. JSON ترجمه parse شد؛ تست‌های جدید نوشته شدند ولی Flutter analyze/test/build/codegen و integration QA اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_response_receipts_test.dart test/unit_test/database/form_submission_session_test.dart`؛ آزمون تغییر حساب/فضای کاری، receipt retry، ACL، polling و CSV. Person، snapshot واقعی، idempotency سراسری، Local Web attachment، public/anonymous/revoke/rate-limit و اعلان سروری بازند. P08 بسته نشده است.

## P08.02 — محافظت ساختار سؤال هنگام ارسال

- مسیر واقعی Rust `v_will_create_row` از `filter_controller.fill_cells` برای مقداردهی خودکار سلول‌ها استفاده می‌کند و `CellBuilder` برای Number فقط i64 می‌پذیرد؛ بنابراین تبدیل همهٔ جواب‌ها به `withCells` در کلاینت اتمیک و بدون افت داده نیست. `FormSubmissionSchemaGuard` از FieldPB کپی مستقل گرفته، فیلترهای بومی و schema سؤال‌ها (شامل type option) را پیش از create و بعد از آخرین write بررسی می‌کند. نمای فیلترشده به‌صورت fail-closed متوقف می‌شود تا سؤال خالی یا پنهان مقدار ناخواسته نگیرد. در تغییر schema پس از create، مسیر rollback قبلی با مجوز و نشست معتبر اجرا می‌شود. در upload چندفایلی نیز نشست/مجوز قبل از هر فایل و commit سلول بررسی می‌شود؛ در تغییر نشست پاکسازی فایل در حساب دیگر انجام نمی‌شود و احتمال فایل باقی‌مانده گزارش می‌شود. این کنترل client-side است، نه تراکنش اتمیک، و race در بازهٔ بین check/write همچنان ممکن است.
- Person بومی در enum Rust وجود ندارد (آخرین Media=14)؛ به هماهنگی P04، codec، cell editor، filter، sync و codegen نیاز دارد و با text/select جعلی جایگزین نشده است. فایل‌های guard/dialog/test، ترجمه و اسناد به‌روزرسانی شدند. دو تست schema نوشته شد؛ Flutter analyze/test/build اجرا نشده. گام بعد: `flutter test test/unit_test/database/form_submission_schema_guard_test.dart` و integration فیلتر، schema mutation و rollback. P08 بسته نشده است.

### اصلاح رگرسیون serialization در P08

- بازخوانی مستقیم blob شاخه نشان داد رشتهٔ regex شناسهٔ پاسخ‌دهنده در commit قبلی به‌اشتباه بخش بعدی فایل را دوباره درج کرده بود؛ `form_response_receipts.dart` از نسخهٔ سالم بازسازی شد و کلیدهای اختیاری و validator حفظ شدند. وجود دقیق یک تعریف هر class و regex کامل در متن بررسی شد. کپی FieldPB در guard/test از `fromBuffer(writeToBuffer())` استفاده می‌کند تا وابستگی به extension deepCopy حذف شود. تست اجرایی هنوز باز است.

## P08.03 — تفکیک وضعیت تاریخی سؤال و آمار عددی

- گزارش سؤال `FormQuestionEligibility` را از receipt واقعی به سه دسته active/inactive/unknown تفکیک می‌کند. رسید قدیمی یا بدون فهرست سؤال، unknown است و به‌اشتباه inactive نیست. شمارش هر سه گروه و فیلتر نمایشی گزارش، نمودار گزینه‌ها و فهرست پاسخ‌ها با denominator همان گروه وصل شد. CSV همچنان همهٔ پاسخ‌های مجاز محدوده را صادر می‌کند و فیلتر نمایشی این موضوع را توضیح می‌دهد. مقادیر سلول همچنان current هستند، نه snapshot تاریخی؛ سؤال حذف‌شده/جدید به عنوان فعال تاریخی استنباط نمی‌شود. آمار Number از دادهٔ بومی decodeشده، count/min/max/mean/median با کنارگذاشتن مقدار غیرعددی یا غیرمتناهی، بدون تبدیل حدسی currency/format، نمایش داده می‌شود. هیچ دادهٔ حساس تازه‌ای در view.extra ذخیره نشد.
- فایل‌های `form_question_statistics.dart`، `form_question_report_dialog.dart`، `form_question_statistics_test.dart`، fa/en و اسناد P08 تغییر کردند. سه تست نوشته شد؛ Flutter analyze/test/build و QA اجرا نشده. گام بعد: `flutter test test/unit_test/database/form_question_statistics_test.dart test/unit_test/database/form_response_receipts_test.dart test/unit_test/database/form_submission_schema_guard_test.dart`؛ QA native/Web و مسیر export. Person بومی، پاسخ اتمیک و immutable snapshot، idempotency سراسری، ACL عمومی/anonymous/revoke/rate-limit، اعلان سروری و Local Web attachment همچنان بازند.

## P10.01 — پیش‌نمایش ایزوله و diff متنی وب
- پیش‌نمایش سند وب فقط درخت ذخیره‌شده Yjs را به متن محدود (۲۵۶ بلوک/خط و ۲۰٬۰۰۰ نویسه) تبدیل می‌کند و ادیتور زنده، sync، metadata، رسانه و دیتابیس توکار را mount نمی‌کند. محتوای خارجی placeholder صریح دارد؛ پیش‌نمایش قالب‌دار سابق که داده زنده را نمایش می‌داد عمداً کنار گذاشته شد. انتخاب نسخه قدیمی‌تر diff خطی bounded دارد و پیش‌نمایش ناقص قابل مقایسه نیست؛ این diff قالب‌بندی یا محتوای توکار نیست.
- تست‌های Jest برای درخت، عدم mutation، محدودیت، جداسازی workspace و مقایسه اضافه شدند؛ E2E قدیمی بازیابی/دیتابیس توکار با سیاست fail-closed تطبیق داده شد. ترجمه fa/en و UI واکنش‌گرا با توکن‌های موجود. Jest/TS/build/E2E/RTL واقعی اجرا نشده‌اند؛ P10 باز است. API تاریخی مستقل اشیای توکار، ACL/lock/CAS سرور و QA همچنان لازمند.

## P10.02 — محافظت از داده بحث محلی
- repository به حساب و workspace نخستین نشست مقید است، پس از واکشی ancestor دوباره scope را می‌سنجد و پیش از rename فایل نیز مجوز و scope را کنترل می‌کند. این gate محلی اتمیک با تغییر ACL نیست؛ Cloud همچنان بسته است.
- حذف thread/reply با مجموعه کامل شناسه/revision پاسخ‌های وابسته که پیش از تأیید ثبت شده‌اند انجام می‌شود؛ تغییر یا اضافه‌شدن پاسخ باعث conflict بدون حذف می‌شود. حذف وابستهٔ نویسنده دیگر مجاز نیست. graph چرخه‌دار، orphan یا cross-thread رد می‌شود و فایل خراب بازنویسی نمی‌شود. retry همان create با ID/body/author/reply یکسان و revision صفر پذیرفته می‌شود.
- UI revision شروع ویرایش را نگه می‌دارد و پس از conflict draft را حفظ می‌کند؛ بحث‌ها در فهرست به‌صورت root و پاسخ‌های همان thread گروه می‌شوند. تست logic اضافه شد ولی Flutter/Dart/QA اجرا نشده‌اند. anchor و sync، API/ACL سرور و تست واقعی موبایل/RTL باز هستند؛ P10 ناقص می‌ماند.

## P10.02 — اتصال بحث Local به شناسهٔ بلوک
- ساخت thread از دکمهٔ بحث سند می‌تواند به‌صورت صریح به بلوک واحد انتخاب‌شده متصل شود؛ anchor فقط ID پایدار بلوک در سند است و reply زیر همان root می‌ماند. repository تعلق بلوک به ریشه و عضویت در children map را از DocumentDataPB می‌سنجد؛ وضعیت orphan/unavailable از هم جداست و هیچ بحثی خودکار به بلوک دیگر وصل نمی‌شود. کپی پیوند داخلی بلوک پس از بررسی دوباره مجاز است؛ پرش مستقیم/highlight و text-range CRDT هنوز پیاده نشده‌اند.
- فایل نسخه ۱ بدون anchor خوانده و حفظ می‌شود؛ با اولین anchor به schema ۲ ارتقا می‌یابد. کلاینت قدیمی نسخه ۲ را رد می‌کند تا anchor را بی‌صدا حذف نکند. نسخه ۲ پس از حذف آخرین anchor نیز حفظ می‌شود؛ rollback کلاینت قدیمی برای این فایل‌ها سازگار نیست. UI و ترجمه fa/en canonical/asset افزوده شد؛ تست serialize/reachability نوشته شد ولی Flutter/QA اجرا نشده. Cloud/sync فعال نشده‌اند.

- بازبینی نهایی این بسته: نشست پیش‌نمایش با زوج نسخه‌ها key مستقل دارد تا بازگشت به انتخاب قبلی نیز داده cache شده نشان ندهد؛ فایل repository پس از بررسی محتوای ثبت‌شده اصلاح و ساختار تک‌تعریف کلاس‌ها و regex اعتبارسنجی بازبینی شد. تست‌ها همچنان اجرا نشده‌اند.


## P10.01 — بازآزمایی تاریخچهٔ سند وب و انتخاب نسخه
- پس از شکست دریافت فهرست یا preview، دکمهٔ تلاش دوباره ابتدا فهرست تازهٔ مجاز را می‌گیرد و نشست preview قبلی را کنار می‌گذارد؛ دادهٔ نسخهٔ حذف‌شده یا فهرست ناموجود بازنمایی نمی‌شود. نسخه‌ها تازه‌ترین‌به‌قدیمی‌ترین مرتب، timestamp نامعتبر حذف، تاریخ آینده از فیلتر گذشته حذف و مقایسه هنگام تغییر فیلتر پاک می‌شود. حالت فهرست خالی از فیلتر بدون نتیجه جداست. سه تست Jest و ترجمه fa/en وب افزوده شد؛ تست، TypeScript، build و QA موبایل/RTL اجرا نشده‌اند (فقط بررسی ایستا و parse JSON در اتصال GitHub). Cloud restore همچنان بسته؛ Flutter، editor، Wiki و backend تغییر نکرده‌اند. گام بعد: QA اجرا و قرارداد ACL/CAS تاریخی سمت سرور و anchor پایدار متن.


## P10.02 — رفتن از نظر Local به بلوک سند
- `document_discussion_navigation.dart` و ثبت viewport در `editor_page.dart` به دکمهٔ «رفتن به بلوک» در `document_comments.dart` متصل شدند؛ مقصد فقط در EditorState اولیه، با شناسه یکتا و مسیر تازه، پس از واکشی مجدد بحث و بررسی Local/account/workspace/document معتبر است. در فهرست مجازی، row بالادست با لحاظ header بارگیری و بلوک واقعی با ensureVisible پیمایش می‌شود؛ selection، متن و وضعیت toggle تغییر نمی‌کند. بلوک پنهان، حذف‌شده، viewport مبهم یا پاسخ دیررس رد می‌شود. در صورت پیش‌نویس/ویرایش/پاسخ ارسال‌نشده پرش غیرفعال است؛ پس از پیمایش نیز scope و مرجع بحث پیش از بستن dialog دوباره خوانده می‌شوند.
- ترجمه‌های fa/en در assets و resources و سه تست منطقی `document_discussion_navigation_test.dart` افزوده شدند؛ چهار JSON parse شدند. Flutter SDK/checkout محلی در اتصال GitHub در دسترس نبود؛ `flutter test test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build، QA پیمایش واقعی موبایل/دسکتاپ/RTL، highlight مستقل و دسترسی اتمیک اجرا/تأیید نشده‌اند. فایل `editor_page.dart` مشترک با P03 است؛ Wiki و backend تغییر نکرده‌اند. Cloud comments/restore بسته و text-range CRDT، sync و QA بازند. قدم بعد: QA پرش/فوکوس پس از بسته‌شدن dialog، سپس anchor متن با قرارداد CRDT یا fail-closed محلی.


## P10.02 — برجسته‌سازی موقت مقصد گفت‌وگوی Local
- بعد از بسته‌شدن کامل route گفت‌وگو، همان repository مقید به account/workspace و همان EditorState دوباره بررسی می‌شوند؛ فهرست مجاز پیش و پس از پیمایش تازه خوانده می‌شود تا بازگشت focus به selection قبلی، بلوک اشتباه یا نشست منقضی باعث نشانه‌گذاری نشود. viewport تب غیرفعال (TickerMode) یا route غیرجاری رد می‌شود. بلوک با شناسه پایدار دوباره پیدا شده و outline دوثانیه‌ای با رنگ semantic theme در foreground painter همان ادیتور رسم می‌شود؛ هندسه فقط از RenderBox وابسته به همان viewport است و با حرکت/virtualization دوباره محاسبه می‌شود. هیچ selection، فرمت، schema، toggle یا دادهٔ سند تغییر نمی‌کند؛ marker تعاملی دائمی کنار همهٔ نظرات نیست.
- دکمهٔ لغو پیش‌نویس نظر اصلی اضافه شد تا pending ID پس از خطای ارسال، پرش را برای همیشه مسدود نکند؛ لغو هیچ نظر ذخیره‌شده‌ای را حذف نمی‌کند. فارسی/انگلیسی canonical و assets اضافه و چهار JSON parse شدند. تست widget هندسهٔ داخل viewport/خارج/جداشده افزوده شد؛ checkout/Flutter SDK در دسترس نبود و `flutter test test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build و QA واقعی زمان‌بندی route، keyboard، RTL، موبایل و دسکتاپ اجرا نشده‌اند. `editor_page.dart` مشترک با P03 است؛ Cloud و Wiki تغییر نکردند. گام بعد: QA پرش و highlight و قرارداد text-range پایدار؛ نظر روی بازهٔ متن، نشانگر دائمی، sync، ACL/CAS سرور و Collaboration Inbox هنوز بازند.


## P10.02 — شمارندهٔ گفت‌وگوهای باز و فیلتر بلوک
- `document_discussion_markers.dart` به blockWrapper ادیتور اصلی Local وصل شد: تعداد root باز با anchor معتبر (نه reply/resolved/orphan/unavailable)، فقط برای بلوک سطح اول نمایش داده می‌شود. کلیک با واکشی تازه، همان EditorState و repository مقید به حساب/workspace، پنل واقعی فیلترشده را باز می‌کند؛ ایجاد نظر جدید در فیلتر به همان بلوک مقید است. بازگشت به همهٔ بحث‌ها در صورت draft غیرفعال است. شمارنده پس از write موفق با سیگنال invalidation فاقد محتوا و دوره ۱۲ثانیه‌ای تازه می‌شود؛ اعلان پروفایل/workspace و view دادهٔ cache را پاک می‌کند. این ACL اتمیک نیست؛ Cloud، nested marker و متن انتخابی پوشش ندارند. نشانگر بالای بلوک در سمت انتهایی است و متن را نمی‌پوشاند. پنل در عرض >=۹۰۰ در سمت انتهایی و در موبایل وسط است؛ هنوز modal است، نه sidebar همزمان با ویرایش.
- چهار JSON ترجمه parse و دو تست شمارش در `document_discussion_markers_test.dart` اضافه شدند. Flutter SDK/checkout در اتصال GitHub در دسترس نیست؛ `flutter test test/unit_test/document_discussion_markers_test.dart test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build و QA واقعی RTL، موبایل/desktop، virtualization و تغییر workspace اجرا نشده‌اند. فایل‌های مشترک P03: editor_page.dart؛ Wiki/backend تغییری ندارند. قدم بعد: QA marker و پنل، سپس پنل غیرmodal با lifecycle صحیح و anchor بازهٔ متن؛ P10 باز است.


## P10.02 — پنل مستقل Local در صفحهٔ سند
- `DocumentDiscussionSidebar` در DocumentPage واقعی و controller اختصاصی DocumentPlugin قرار گرفت؛ دکمهٔ header و نشانگر بلوک در desktop به همین پنل متصل‌اند، در عرض کافی ادیتور و پنل همزمان فعال‌اند و subtree ادیتور جابه‌جا نمی‌شود. در عرض کمتر از ۷۲۰ پنل داخل همان صفحه روی سند می‌نشیند و focus/gesture/semantics سند پوشیده غیرفعال می‌شود؛ پرش در این حالت فقط پس از اعتبارسنجی و بدون draft پنل را می‌بندد. موبایل و Cloud fallback قبلی را حفظ می‌کنند. پرش در پنل عریض، پنل را نمی‌بندد و highlight بعد از بررسی مجدد scope انجام می‌شود.
- تغییر فیلتر/بستن پنل در draft یا write مسدود است؛ cache تب غیرفعال پاک و هنگام بازگشت از repository مقید مجدداً خوانده می‌شود. اعلان تغییر پروفایل/Workspace نشست بحث را invalidate می‌کند؛ scope backend اتمیک نیست. دو تست controller/عرض و چهار JSON parse شدند. Flutter SDK/checkout محلی در اتصال GitHub در دسترس نبود؛ `flutter test test/unit_test/document_discussion_sidebar_test.dart test/unit_test/document_discussion_markers_test.dart test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build، QA همزمانی focus/keyboard و resize/RTL واقعی اجرا نشده‌اند. فایل‌های مشترک P03/P09: document_page.dart و editor_page.dart و document.dart؛ Wiki/backend تغییر نکرده‌اند. nested marker، text-range، sync، ACL/CAS و Inbox همچنان بازند؛ P10 ناقص.


## P10.02 — گفت‌وگوهای تودرتو در نشانگر والد
- wrapper فعلی فقط در renderer سطح اول فراخوانی می‌شود؛ بدون تغییر موتور مشترک، شمارندهٔ والد تعداد threadهای بازِ خودش و فرزندان را نشان می‌دهد. گروه چندمقصدی منوی انتخاب بلوک اصلی/زیر‌بلوک با مسیر نمایشی و تعداد دارد؛ هر مقصد ID مستقل دارد، پس از انتخاب دوباره scope/عضویت گروه/شناسهٔ یکتا بررسی می‌شود و پنل به anchor واقعی متصل می‌شود. هیچ anchor به والد بازنویسی نمی‌شود و toggle بسته برای پرش خودکار باز نمی‌شود. این نشانگر مستقل در کنار تک‌تک بلوک‌های nested نیست؛ آن مرحله نیازمند تغییر renderer و QA P03 است.
- import صریح ToggleListBlockKeys از کامپوننت واقعی و HashSet identity برای traversal اصلاح شد؛ پیش‌نویس هنگام تغییر reply/edit محفوظ و امکان لغو در حالت read-only یا خطای خواندن اضافه شد. یک تست گروه nested/ID تکراری اضافه شد و چهار JSON parse شدند؛ Flutter/analyze/build و QA واقعی اجرا نشده‌اند. فایل مشترک موتور editor و Wiki/backend تغییر نکرد؛ P10 باز است.


## P10.02 — نظر روی متن انتخابی Local با snapshot محدود
- انتخاب inline تک‌بلوکِ متن ساده و بعضی فرمت‌های متنی در header و دکمهٔ toolbar دسکتاپ به composer موجود متصل شد. شناسهٔ پایدار بلوک، نوع، متن کامل محدود به ۴۰۹۶ واحد UTF-16 و start/end (نقل‌قول حداکثر ۵۱۲ واحد) در root ذخیره می‌شوند؛ surrogate split، متن خالی، embed، attribute ناشناخته و انتخاب چندبلوک رد می‌شوند. متن کامل در فایل محلی نظرات تکرار می‌شود تا برابری دقیق بررسی شود؛ حذف thread آن snapshot را هم حذف می‌کند. فایل schema ۳ در کلاینت قدیمی عمداً رد می‌شود، downgrade به schema ۲ بعد از حذف آخرین anchor متن نداریم. API ذخیره با barrier نوشته‌های ادیتور، اعتبارسنجی persisted delta و بازبینی پیش از rename کار می‌کند؛ CAS اتمیک با متن backend نیست.
- وضعیت متن به ازای هر root محاسبه و با متن live بررسی می‌شود؛ نقل‌قول تغییرکرده تاریخی است و هیچ جست‌وجوی مشابه/جابجایی offset انجام نمی‌شود. تطبیق snapshot معادل CRDT نیست (بازگشت به متن یکسان ممکن است دوباره match شود)؛ پرش و highlight همچنان بلوک‌محورند، نه رنگ‌آمیزی دقیق بازه. Cloud، انتخاب چندبلوک و نقل‌قول همگام‌شده غیرفعالند. سه تست logic و اصلاح test controller، چهار JSON parse؛ Flutter SDK/checkout در اتصال GitHub در دسترس نبود، `flutter test test/unit_test/discussion_text_anchor_test.dart test/unit_test/document_discussion_sidebar_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build و QA toolbar/RTL/mobile اجرا نشده‌اند. فایل مشترک P03: editor_page.dart؛ Wiki/backend تغییر نکرد. P10 باز است.


## P10.02 — برجسته‌سازی دقیق بازهٔ متن Local
- دکمهٔ «رفتن به متن انتخاب‌شده» فقط برای snapshot منطبق نمایش داده می‌شود. از پنل مستقل/موبایل و dialog به مسیر واقعی revealAndHighlight وصل شد؛ وضعیت anchor و root و snapshot قبل و بعد از پیمایش از repository تازه خوانده می‌شود و متن live در مقصد و هر paint تطبیق داده می‌شود. مستطیل‌های واقعی سطرها از selectable ادیتور و shiftWithBaseOffset به viewport تبدیل و clip می‌شوند؛ بدون تغییر selection، focus، سند یا تقریب offset. در صورت دادهٔ تاریخی، جایگزینی خودکار بازه نداریم و دکمهٔ قبلی رفتن به بلوک مستقل است. نشانگر موقت دوثانیه‌ای است و highlight دائمی متن/CRDT نیست.
- دو پوشش منطقی/هندسه در document_discussion_navigation_test.dart و چهار JSON parse؛ Flutter SDK/checkout محلی در اتصال GitHub در دسترس نبود؛ flutter test test/unit_test/document_discussion_navigation_test.dart test/unit_test/discussion_text_anchor_test.dart، analyze/build و QA واقعی RTL، چندسطر، scrolling، virtualization و موبایل اجرا نشده‌اند. موتور editor و Wiki/backend تغییر نکرد؛ P10 باز است.


## P10.01 — مقایسهٔ تصویری دو نسخهٔ وب
- پیش‌نمایش تاریخی وب با چیدمان یکپارچه و کنارهم، شمارهٔ خط واقعی هر نسخه، شمار خط‌های حذف/اضافه، فیلتر فقط تغییرات و وضعیت بدون اختلاف متنی گسترش یافت. ردیف‌های برابر LCS هم‌تراز و داخل hunk تغییر، خانه‌های خالی حفظ می‌شوند؛ هم‌ردیفی به معنی ID مشترک بلوک نیست. نمایش متن RTL/dir=auto و ترتیب ستون‌ها جهت زبان رابط را رعایت می‌کند. در preview محدود، کنترل diff غیرفعال می‌ماند؛ محتوای خارجی placeholder و قالب‌بندی تاریخی هنوز مقایسه نمی‌شوند. هیچ سند زنده/سرویس sync/restore فراخوانی نشد.
- دو تست Jest برای ترتیب/شماره‌گذاری و کنترل UI و JSON فارسی/انگلیسی parse اضافه شدند؛ Jest/TypeScript build در اتصال GitHub اجرا نشده و QA RTL/mobile/keyboard باز است. قدم بعد: diff قالب‌بندی امن و Suggested Edits با مجوز و CAS؛ Cloud restore همچنان بسته است.
