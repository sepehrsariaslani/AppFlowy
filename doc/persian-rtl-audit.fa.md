# موجودی ممیزی فارسی‌سازی و RTL

تاریخ شروع: ۱ دسامبر ۲۰۲۶. این سند فهرست مرحله‌ای ترجمه‌های غایب و ناهماهنگی‌های RTL را برای دسکتاپ و موبایل نگه می‌دارد. موارد ابری تا پایان صف پروژه عقب می‌مانند. تغییرها باید انگلیسی/LTR و تم روشن/تاریک را حفظ کنند؛ بررسی runtime هنوز جایگزین ممیزی ایستا نشده است.

## روش و وضعیت کاتالوگ

برگ‌های JSON در `assets/translations/en-US.json` و `fa.json` با مسیر نقطه‌ای flatten و مقایسه شده‌اند. این شمارش یک نامزد‌یاب ایستا است: در کد، fallback زبان انگلیسی فعال است (`useFallbackTranslations: true` در `lib/startup/tasks/app_widget.dart`)، پس کلید غایب ممکن است در رابط فارسی انگلیسی نشان داده شود؛ همهٔ کلیدهای کاتالوگ الزاماً در مسیر اجرایی قابل‌دسترسی نیستند و باید با call site تطبیق داده شوند.

| وضعیت پس از این مرحله | تعداد برگ‌های JSON |
|---|---:|
| en-US | 3,414 |
| fa | 1,665 |
| موجود در en-US و غایب در fa | 1,764 |
| فقط در fa | 15 |

این شمارش روی شاخهٔ مستقل P01 مبتنی بر `origin/main=7f4d0d1` به‌علاوهٔ commitهای P01 انجام شده است: ۱٬۶۵۰ برگ از en-US در fa مقدار دارند؛ ۱٬۷۶۴ کلید غایب و ۱۵ کلید فارسیِ بدون همتا باقی است. اصلاح Calendar ساختار plural `calendar.settings.noDateHint` را با en-US همسان کرد و چهار کلید پرش ماه/سال را در هر دو زبان افزود. ۱۵ کلید فارسیِ بدون همتا هنوز از نظر اعتبار و مصرف بررسی نشده‌اند؛ این شمارش میزان کامل‌شدن رابط یا متن واقعاً قابل‌مشاهده در runtime نیست.

### تطبیق با worktree قبلی و شاخهٔ main

شاخهٔ WIP قبلی `codex/fa-rtl-audit` و worktreeهای قبلی حفظ شده‌اند. شاخهٔ مستقل جاری بر `origin/main=7f4d0d1` ساخته شد. بازبینی patch-id نشان داد `2149f56` با `645b3d7` و `c326c53` با `7f23685` یکسان‌اند؛ ترجمهٔ میانبرها و اصلاح سوییچر در main حاضر بودند و تکرار نشدند. بستهٔ `67af733` شامل ۴۷/۴۹ کلید `settings.workspacePage.*` و ۱۴/۱۵ کلید `settings.appearance.documentSettings.*` دارای call site مستقیم بود؛ فقط همین ۶۱ کلید منتقل شد. سه کلید بی‌ارجاع منتقل نشدند و هیچ کلید فارسی موجود حذف نشد.

## ترجمه‌های انجام‌شده

### Calendar — پوشش کلید و جداسازی locale اصلاح شد؛ QA باز

مواردی که پیش از اصلاح به انگلیسی fallback می‌شدند:

- دکمهٔ افزودن رویداد و عنوان/متن خالی صفحهٔ رویداد موبایل؛
- نام چهار نما (`day/week/month/year`)؛
- تغییر فیلد تاریخ چیدمان، راهنمای بازکردن رکورد، عنوان و شمارش رویدادهای زمان‌بندی‌نشده؛
- پرش به سال و تکثیر رویداد.

کلیدهای شمارش plural با `{count}` نگه داشته شده‌اند. عبارت «نمایش تعطیلات آخر هفته» به «نمایش روزهای آخر هفته» اصلاح شد و `calendar.settings.name` اکنون «تنظیمات تقویم» است. برای برچسب‌های پرش ماه/سال، چهار کلید هم‌معنا به هر دو زبان اضافه شد.

در کد Calendar، `fa` شمسی با ماه/روز فارسی و رقم فارسی می‌ماند؛ localeهای دیگر از ماه/روز میلادی و `DateFormat` همان locale استفاده می‌کنند. انتخاب ماه موبایل در مسیر غیر فارسی نیز برچسب ماه، سال و کنش ترجمه‌شده دارد. روز هفته اکنون از یکشنبه تا شنبه قابل انتخاب است؛ تنظیم موجود هر نما حفظ می‌شود. هیچ دادهٔ رویداد تغییر نمی‌کند.

### دکمه‌های مشترک، Command Palette و خطاها — کلیدها ترجمه شد؛ QA باز

۶۹ کلید پرمصرفی که از en-US fallback می‌شدند ترجمه شدند: ۴۳ عملیات/پیام عمومی دکمه، ۱۹ متن Command Palette، پنج پیام `error` و دو بخش پیونددارِ پیام `errorDialog`. کلیدهای انگلیسی از قبل وجود داشتند و دست‌نخورده ماندند. این مسیرها در کد برای کارهای workspace، موبایل، editor، search و error page مصرف می‌شوند.

### Sidebar و Workspace — کلیدها ترجمه شد؛ QA باز

۴۴ کلید Sidebar و ۲۵ کلید Workspace تکمیل شدند؛ راهنمای empty state، tooltip جمع‌کردن بخش‌ها، زمان‌ها، فضای خصوصی/کاری، ورود و خروج از workspace و خطاهای ایجاد/بازکردن/حذف را پوشش می‌دهند. ترجمهٔ قدیمی `workspace.renameWorkspace` اشتباهاً «حذف» می‌گفت و به «تغییر نام فضای کاری» اصلاح شد. فقط متن‌های رابط تغییر کردند؛ هیچ سرویس یا رفتار Cloud عوض نشد.

### Space — کلیدها ترجمه شد؛ QA باز

۴۸ کلید ایجاد/مدیریت Space ترجمه شدند: نام و توضیح فضای عمومی/خصوصی، سطح دسترسی، تغییر نام/آیکون، حذف/تکثیر و خطا/موفقیت این عملیات. این تغییر فقط متن رابط است؛ بررسی authorization و رفتار sync/سرور در صف Cloud باقی می‌ماند.

### DatePicker و تاریخ‌های نسبی — کلیدهای مصرف‌شده ترجمه شدند؛ QA باز

۲۱ کلید DatePicker در ورودی تاریخ/زمان و انتخاب یادآور، و چهار کلید تاریخ نسبی مصرف‌شده در ارجاع تاریخ/یادآور ترجمه شدند. انتخاب‌گر شمسی مخصوص `fa` از قبل ترجمه داشت؛ این بسته مسیرهای عمومی DatePicker را هم کامل می‌کند. خانوادهٔ `time` هنوز ۱۸ برگ غایب دارد، اما جست‌وجوی ایستا در Dart برای `LocaleKeys.time_*` و مسیرهای `time.days/months/ago` مصرفی پیدا نکرد؛ پیش از ترجمه یا حذف باید احتمال مصرف پویا بررسی شود.

### Placeholder، Favorite و قفل صفحه — کلیدهای رابط ترجمه شدند؛ QA باز

پنج placeholder بلوک، یک برچسب breadcrumb، چهار پیام/عملیات Favorite و پنج وضعیت/راهنمای قفل صفحه ترجمه شدند. این متن‌ها در ادیتور، حالت خالی موبایل و محافظت از صفحه مصرف می‌شوند؛ جهت gesture افزودن Favorite در موبایل نیازمند بازبینی واقعی RTL است.

### تنظیمات میانبر — همهٔ کلیدهای صفحه ترجمه شدند؛ QA باز

هر ۹۶ کلید `settings.shortcutsPage.*` موجود در en-US به فارسی افزوده شد؛ همهٔ ۹۶ کلید ارجاع مستقیم Dart دارند. این بستهٔ محلی عنوان و خطاها، شرح کلیدهای حرکت/انتخاب، بلوک کد و سلول جدول، و تأیید بازنشانی/تعارض را پوشش می‌دهد. سه جای‌نگهدار کلید یا خطا با FSI/PDI در متن فارسی محصور شده‌اند تا رشته‌های LTR مانند `Ctrl+...` جهتشان را حفظ کنند. کلید انگلیسی تازه‌ای لازم نبود؛ رفتار و مقدار میانبرها تغییر نکردند. ردیف‌های کاتالوگ ۳۲۶: خط ۱۵۸ (دادهٔ ۱۵۷)، «Keyboard shortcuts»؛ خط ۱۱۷ (دادهٔ ۱۱۶)، «Equation block» برای برچسب inline equation. بررسی فهرست میانبرها و حرکت فیزیکی چپ/راست در LTR/RTL هنوز runtime لازم دارد.

### تنظیمات Workspace و رنگ سند — ۶۱ کلید دارای call site؛ QA باز

۴۷ کلید `settings.workspacePage.*` از ۴۹ و ۱۴ کلید `settings.appearance.documentSettings.*` از ۱۵ منتقل شدند؛ هر ۶۱ کلید call site مستقیم Dart دارند و ساختار/placeholder با en-US برابر است. سه کلید `settings.workspacePage.appearance.description`، `settings.workspacePage.resetWidth.resetSuccess` و `settings.appearance.documentSettings.changeWidth` بدون ارجاع مستقیم باقی ماندند. تطبیق رشته‌های موجود نشان داد `workspace.failedToLoad` نام محصول را hardcode کرده بود؛ placeholder `@:appName` تکمیل شد و کلید حفظ شد (Workspace switcher, data row 324). تغییر رفتار یا رنگ انجام نشد. کاتالوگ تنظیمات: «Workspace settings»، data row 323 (CSV line 324). QA اجرایی باز است.

### newSettings — ترجمهٔ ۳۷ کلید مستقیم؛ QA باز

از ۶۹ کلید `newSettings.*` در en-US، ۳۴ کلید `newSettings.myAccount.*` و سه کلید `newSettings.syncState.*` که call site مستقیم داشتند ترجمه شدند. سه reference محلی `@:...` و placeholderهای `{min}`/`{max}` حفظ شدند؛ اعداد متغیر با FSI/PDI از متن RTL جدا هستند. متن تأیید حذف حساب به فارسی ترجمه شد؛ کد پذیرش متن محلی و عبارت‌های انگلیسی موجود را نگه می‌دارد. بازبینی تازهٔ کد Dart در `frontend/appflowy_flutter/lib` هیچ ارجاع `LocaleKeys` یا مسیر literal برای ۳۲ کلید باقی‌مانده پیدا نکرد؛ ۱۷ کلید حساب و ۱۵ کلید workplace زیر فهرست شده‌اند و فعلاً عمداً ترجمه نشده‌اند. این نتیجه ممیزی ایستا است و ساخت پویای کلید یا مصرف runtime را نمی‌سنجد. کاتالوگ: «Account settings»، data row 1 (CSV line 2). در `PasswordSuffixIcon` فاصلهٔ trailing از `EdgeInsetsDirectional.only(end: theme.spacing.m)` استفاده می‌کند. رفتار و رنگ دست‌نخورده‌اند؛ QA ورودی حذف حساب و RTL فرم رمز عبور باز است.

کلیدهای غایب بدون call site مستقیم:

- `newSettings.myAccount`: `subtitle`, `profileLabel`, `profileNamePlaceholder`, `accountSecurity`, `2FA`, `aiKeys`, `accountLogin`, `updateNameError`, `updateIconError`, `deleteAccount.subtitle`, `deleteAccount.deleteMyAccount`, `deleteAccount.dialogTitle`, `deleteAccount.dialogContent1`, `deleteAccount.dialogContent2`, `deleteAccount.failedToGetCurrentUser`, `password.toast.passwordSetupFailed`, `password.hint.enterYourPassword`.
- `newSettings.workplace`: `name`, `title`, `subtitle`, `workplaceName`, `workplaceNamePlaceholder`, `workplaceIcon`, `workplaceIconSubtitle`, `renameError`, `updateIconError`, `chooseAnIcon`, `appearance.name`, `appearance.themeMode.auto`, `appearance.themeMode.light`, `appearance.themeMode.dark`, `appearance.language`.

### نوار ابزار قالب‌بندی متن و پیوند — ۴۸ کلید دارای مصرف؛ QA باز

در `document.toolbar` هر ۲۲ کلید en-US فاقد ترجمه بودند. ۲۱ کلید دارای ارجاع مستقیم در toolbar ادیتور دسکتاپ/موبایل و منوی پیوند (۳۰ ارجاع Dart) به fa افزوده شدند. همچنین ۲۷ شناسهٔ دارای مصرف در همان بخش از `document.plugins`، `document.slashMenu`، `editor`، `inlineActions` و `shareAction` ترجمه شدند: خطای URL، نام بلوک‌های suggestion، پیام تبدیل لینک/کپی پیوند و صفحه‌های اخیر. عنوان `editor.text` نیز از طریق `EditorI18n` در toolbar مصرف می‌شود و ترجمه شد. `resetToDefaultFont` هیچ ارجاع مستقیمی ندارد و ترجمه نشده است. کلید en-US تازه و placeholder نداشتیم. کاتالوگ: «Rich text formatting»، data row 251؛ «Page links»، data row 222؛ «Page font options»، data row 219 برای کلید بی‌ارجاع. خطاهای جای‌گذاری فیزیکی در ویرایش پیوند به `PositionedDirectional` و `EdgeInsetsDirectional` با فاصلهٔ theme منتقل شدند؛ تراز آغازین suggestion/link hover و رنگ جداکننده از توکن متنی/حاشیه‌ای theme می‌آیند. بررسی runtime ترکیب متن فارسی/URL، اندازهٔ متن و دو پوسته باز است.

## شکاف‌های ترجمه به تفکیک اولویت

تعدادهای زیر برگ‌های غایب فعلی از scan ایستا هستند؛ پیش از ترجمه هر بسته باید call site و فعال‌بودن مسیر بررسی شود.

| اولویت | بخش‌ها | برگ غایب | اقدام |
|---|---|---:|---|
| بالا | `settings`, `newSettings` | 516 | از ۷۷۸ کلید، ۲۷۲ برگ فارسی دارند. ۹۶ کلید shortcuts، ۶۱ کلید workspace/document settings و ۳۷ کلید newSettings مستقیم ترجمه شده‌اند؛ ۳۲ کلید newSettings بی‌ارجاع در فهرست بالا ثبت شدند. ۴۸۴ برگ settings و موارد دارای call site را اولویت‌بندی کن. |
| بالا | `document`, `editor` | 356 | ۴۸ کلید دارای مصرف برای toolbar، پیوند و suggestion ترجمه شد؛ `resetToDefaultFont` بی‌ارجاع ماند. پیام‌ها و فرمان‌های دیگر را با call site اولویت‌بندی کن؛ code، URL و فرمول باید LTR بمانند. |
| بالا | `grid`, `board` | 186 | property، گروه، فیلتر، کارت و مسیرهای موبایل دیتابیس؛ موارد Cloud جدا بمانند. |
| متوسط | `signIn`, `autoUpdate`, `favorite`, `trash`, `pageStyle` | 82 | پیام‌های قابل‌مشاهدهٔ ورود، بازیابی، به‌روزرسانی و تنظیم صفحه. `error` و `errorDialog` از این بسته خارج شده‌اند. |
| متوسط | `shareTab`, `globalComment`, `shareAction`, `publish`, `invitation`, `requestAccess` | 162 | ترجمهٔ مسیرهای محلی؛ عملیات استقرار/سرویس Cloud تا صف پایانی. |
| پایین/ممیزی | `time` | 18 | call site ایستا پیدا نشد؛ مصرف پویا را بررسی کن و سپس دربارهٔ ترجمه یا stale بودن کلید تصمیم بگیر. |
| پایانی/وابسته | `ai`, `chat`, `notificationHub`, `subscribe`, `web`, `template` | 281 | ابتدا مسیر محلی و کلیدهای رابط را جدا کن؛ اتصال و سرویس میزبانی‌شده طبق برنامهٔ Cloud. |
| سایر مسیرهای پراکنده | namespaceهای باقی‌مانده | 174 | call site و وابستگی محلی/Cloud را تعیین کن؛ پیش از ترجمه، کلیدهای stale را جدا کن. |

## یافته‌ها و کارهای RTL

| وضعیت | بخش | یافته یا گام بعد |
|---|---|---|
| اصلاح کد شد، QA باز | Calendar انگلیسی | `calendar_page.dart` و `calendar_day.dart` اکنون برای localeهای غیر `fa` از تاریخ/نام روز/ماه میلادی و formatter محلی استفاده می‌کنند؛ weekend شنبه/یکشنبه است. Jalali و نام فارسی تنها در مسیر `fa` می‌ماند. بررسی runtime دسکتاپ/موبایل و LTR هنوز انجام نشده است. |
| بررسی ایستا، runtime باز | Calendar فارسی | `calendar_page.dart` جای‌گذاری سلول را با جهت متن محاسبه می‌کند؛ `shared/date/localized_date_picker.dart` برای `fa` انتخاب‌گر شمسی و رقم فارسی دارد. ترتیب روزها، آیکون ماه قبل/بعد، صفحهٔ خالی موبایل و ظاهر روشن/تاریک هنوز دستی بررسی نشده‌اند. |
| باز | Calendar، شروع هفته | تنظیم per-view اکنون همهٔ روزهای هفته را می‌پذیرد، اما مقدار پیش‌فرض backend برای نماهای تازه هنوز یکشنبه است. تصمیم و QA برای پیش‌فرض محلی شنبه در تقویم شمسی باز است؛ نباید انتخاب یکشنبهٔ ذخیره‌شدهٔ کاربر بازنویسی شود. |
| باز | Grid/List/Board و نماهای دیگر | موقعیت منو و popover، جهت جابه‌جایی property، متن ترکیبی فارسی/لاتین، کارت‌های موبایل و focus/selection را در RTL و LTR مقایسه کن. |
| باز | Editor | متن فارسی همراه URL، کد و فرمول؛ caret/selection بعد از wrap، نوار ابزار، منوی context و میانبر صفحه‌کلید را در هر دو جهت بازبینی کن. |
| اصلاح ایستای کد شد، QA باز | Toolbar و ویرایش پیوند Editor | labelهای toolbar استفاده‌شده ترجمه شدند؛ placement برچسب‌های ویرایش لینک و فاصلهٔ دکمهٔ تأیید موبایل جهت‌دار و مبتنی بر spacing token شد؛ alignment suggestion/link hover از start استفاده می‌کند و رنگ‌ها از semantic theme می‌آیند. آزمون واقعی RTL/LTR، viewport باریک و تم روشن/تیره باقی است. |
| اصلاح ایستای کد شد، QA باز | Workspace switcher | در `_sidebar_workspace_menu.dart` آیکون پیشرو و اقدام‌های انتهایی با `PositionedDirectional` روی start/end قرار گرفتند و فاصلهٔ اقدام با `EdgeInsetsDirectional` تنظیم شد؛ پیش‌تر stack overlay با جایگاه فیزیکی چپ/راست با `FlowyButton` جهت‌دار هم‌راستا نبود. رفتار RTL/LTR، hover و حداقل هدف لمسی هنوز runtime بررسی نشده است. |
| اصلاح ایستای کد شد، QA باز | فرم رمز عبور | آیکون trailing در `PasswordSuffixIcon` اکنون از `EdgeInsetsDirectional.only(end: theme.spacing.m)` استفاده می‌کند؛ پیش‌تر فاصله به راست فیزیکی چسبیده بود. حفظ mirror در LTR/RTL و ظاهر Light/Dark هنوز بصری تأیید نشده است. |
| باز | Workspace، Settings، Share و Dialog | ترتیب آیکون و متن، دکمه‌های trailing، عرض باریک، text scaling، focus و حداقل هدف لمسی را در Light/Dark و هر دو جهت بازبینی کن. |
| بررسی ایستا، runtime باز | تایپوگرافی | `defaultFontFamily` برابر Peyda است و ۹ وزن آن در `pubspec.yaml` ثبت شده‌اند. پوشش واقعی حروف فارسی/لاتین، fallback نمادها و خوانایی در Light/Dark هنوز بصری بررسی نشده است. |

## گام‌های بعد

1. ۵۱۶ کلید غایب `settings/newSettings` و سپس Editor/Database را با call site و row ID اولویت‌بندی کن؛ Cloud را تا صف پایانی نگه دار.
2. audit سبک Notion در RTL شروع شد: اصلاح ایستای overlay سوییچر Workspace ثبت شد؛ ادامهٔ صفحات workspace، editor، database، settings و dialogs و ثبت اختلاف‌ها باز است.
3. در هر بسته، `fa.json` را با en-US هم‌ساخت نگه دار و رشته‌های عددی/متغیر، rich-text و کلیدهای fallback را بازبینی کن.
4. پس از جمع‌شدن کدنویسی مطابق برنامهٔ اصلی، تست/build و QA تصویری را در فارسی RTL و انگلیسی LTR، موبایل/دسکتاپ و تم روشن/تیره اجرا و شاهد را اینجا ثبت کن.
