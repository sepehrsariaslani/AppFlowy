# نقشهٔ هم‌ترازی DocType فریپ با دیتابیس AppFlowy

## دامنه

هدف، بازآفرینی قابلیت‌های مدل و فرمِ یک DocType در مدل دیتابیس موجود AppFlowy است؛ هدف نصب Frappe/ERPNext یا اجرای کنترلرهای پایتون Frappe نیست. در Frappe، DocType هم metadata مدل و هم تعریف فرم است؛ ویژگی‌ها شامل نوع و گزینهٔ فیلد، ترتیب و چیدمان، naming، جدول فرزند، اعتبارسنجی/شرط‌های نمایشی، سطح دسترسی نقش و فیلد، و گردش‌کار هستند. نگاشت باید از مدل موجود Database/DatabaseView، ردیف Yjs و مجوز سرویس استفاده کند و هر مورد بدون پشتیبانی سرور را تا پیاده‌سازی واقعی ناقص علامت بزند.

منابع رسمی: [Understanding DocTypes](https://docs.frappe.io/framework/user/en/basics/doctypes)، [Field Types](https://docs.frappe.io/framework/user/en/basics/doctypes/fieldtypes)، [DocField](https://docs.frappe.io/framework/user/en/basics/doctypes/docfield)، [Child / Table DocType](https://docs.frappe.io/framework/user/en/basics/doctypes/child-doctype)، [Naming](https://docs.frappe.io/framework/user/en/basics/doctypes/naming)، [Users and Permissions](https://docs.frappe.io/framework/user/en/basics/users-and-permissions) و [DocType Layout](https://docs.frappe.io/framework/doctypes/doctype-layout).

## وضعیت انتشار

- گام نخست در commit محلی `d42a32f5d34` ساخته شد. release فعال وب `/srv/hambaft/web-release-frappe-doctype-20261209` است؛ release قبلی `/srv/hambaft/web-release-native-subtable-20261209-r2` و نسخهٔ قبلی `hambaft.stage.yml` برای بازگشت نگه داشته شده‌اند.
- `nginx -t` موفق بود. روی `https://app.hambaft.ir` مسیرهای `/`، `/login`، `/api/server-info` و سه دارایی اصلی index پاسخ ۲۰۰ دادند و runtime config درست بود. Playwright به‌دلیل نبود Chromium نصب‌شده قابل اجرا نبود؛ دریافت مرورگر با پاسخ ۴۰۳ منطقه‌ای از میزبان رسمی برگشت. ورود مرورگری یا فضای کاری واقعی انجام نشده است.
- در زیرجدول تازه، Relation کالا، تعداد و قیمت واحد موجود است. Relation مستقیم قبلی حذف نشده، ولی مقدارهایش هنوز به ردیف‌های جدول فرزند مهاجرت نمی‌شوند. این انتشار فقط گام اول است، نه پیاده‌سازی کامل DocType.

## ماتریس نگاشت و وضعیت

| قابلیت Frappe | نزدیک‌ترین قابلیت موجود | وضعیت و شرط تکمیل |
| --- | --- | --- |
| Data، Int/Float/Currency، Check، Date/Time، Select، Link، Attach و انواع محتوایی | `FieldType`، type options، cell renderer و Relation | ناقص: فهرست Frappe بسیار گسترده‌تر است؛ Date مستقل، Email/Phone/Data validation، Barcode، Signature، Geolocation، Duration، JSON و چند نوع دیگر نگاشت مستقیم ندارند. برای هر نوع باید ذخیره، renderer، فیلتر/مرتب‌سازی، import/export و localization بررسی شود. |
| Label، default، description، mandatory، unique، depends-on و read-only شرطی | metadata فیلد و editorهای ویژگی | ناقص: کنترل اجباری/یکتایی/شرطی در چندکلاینت باید در لایهٔ معتبرِ سمت سرور هم اجرا شود؛ صرفاً غیرفعال‌کردن کنترل UI پذیرفته نیست. |
| Section/Column/Tab break و چند Form Layout ارث‌بری‌شونده/شرطی | layout صفحهٔ ردیف، تب‌های قابل‌ویرایش و DatabaseView | جزئی: گروه و زبانهٔ ردیف موجود است؛ چیدمان چندگانهٔ نوع‌محور، شرط فعال‌سازی layout، ارث‌بری و Tab/Section/Column break هم‌ارزی کامل ندارند. |
| Child / Table با `parent`, `parenttype`, `parentfield`, `idx` | دیتابیس فرزند معمولی + ردیف‌های مستقل + Relation به والد/کالا | گام نخست در این تغییر: جدول مستقل ردیف کالا، Relation به دیتابیس کالا، تعداد و قیمت واحد، ترتیب ستون‌ها و پنهان‌کردن عنوان اجباری. پیوندهای مستقیم قدیمی حذف نمی‌شوند؛ مقدارهای موجود هنوز به‌طور خودکار به ردیف‌های فرزند تبدیل نشده‌اند. برای تکمیل باید مهاجرت ردیف‌به‌ردیف، بازیابی عملیات نیمه‌تمام و هم‌زمانی چندکاربر آزموده شود. |
| naming: مقدار کاربر، خودافزایشی، سری، فیلد/عبارت/UUID و naming rules | عنوان ردیف و شناسهٔ تولیدشده | ناقص: تولید شناسهٔ تجاری، یکتایی و قفل/تراکنش باید مرجع سرور داشته باشد. |
| Role Permission Manager، مجوز CRUD/submit/cancel/amend/share/report/export/import، مالکیت، User Permissions و permission level فیلد | ACL فضای‌کار/نما، مجوز ردیف و قفل | جزئی و متفاوت: مجوز AppFlowy باید حفظ شود؛ ماتریس role-action و سطح دسترسی فیلد در UI وب کافی نیست و به قرارداد و enforcement سرور/Rust نیاز دارد. |
| Workflow با state، action، انتقال مجاز و شروط | وضعیت‌های انتخابی، فیلتر و Timeline | ناقص: مقدار Select یا فیلتر، گردش‌کار نیست. transition باید سمت سرور مجازسنجی شود، تاریخچهٔ وضعیت و مجوز submit/cancel داشته باشد. |
| Controller hooks / Python و virtual DocType | سرویس‌های موجود AppFlowy | خارج از این نگاشت مستقیم: اجرای Python دلخواه یا اتصال virtual به منبع دلخواه بدون runtime و مجوز سرور ساخته نمی‌شود. |

## مراحل اجرایی

### گام ۱ — زیرجدول ردیف کالا

- از مدل واقعی Database و DatabaseView استفاده شود؛ برای هر سطر والد، پیوند Relation فقط به ردیف‌های فرزند همان والد محدود بماند.
- هر سطر فرزند باید مستقل باشد و Relation کالای خودش، تعداد و قیمت واحد را نگه دارد. دیتابیس تازه بدون ردیف نمونه ساخته می‌شود.
- دسترسی خواندن کالا و دسترسی نوشتن جدول فرزند از metadata معتبر سرویس بررسی شود؛ ACL یا قفل دور زده نشود.
- آزمون schema، تکرار امن، ACL، ذخیره/بازخوانی و ساخت ردیف مرتبط لازم است. فقط پس از build و انتشار همان تغییر، گام «آمادهٔ انتشار» می‌شود؛ parity DocType کامل نمی‌شود.

### گام ۲ — سازندهٔ schema و چیدمان

- کاتالوگ فیلد از انواع ذخیره‌شدهٔ موجود استخراج و تفاوت هر نوع Frappe ثبت شود.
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
