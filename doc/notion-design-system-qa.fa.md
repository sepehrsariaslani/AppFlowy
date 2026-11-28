# معیار پذیرش و بازبینی Design System (P01)

هدف: تجربه نزدیک به Notion، حفظ Peyda، RTL، تقویم ایرانی، تم سفارشی و رفتار بومی AppFlowy.
اعداد اندازهٔ منطقی Flutter هستند؛ هدف طراحی هستند نه نتیجهٔ اندازه‌گیری رابط اجراشده.

| عنصر | دسکتاپ | موبایل |
|---|---|---|
| متن UI عمومی | ۱۴ | ۱۶ |
| متن منو و کنترل فشرده | ۱۳ | ۱۴ |
| توضیح/label | ۱۲ | ۱۲–۱۴ |
| عنوان dialog | ۱۶ | ۱۶–۱۸ |
| آیکون منو | ۱۶ | ۲۰ |
| کنترل فشرده | ۳۰–۳۲ | هدف لمسی حداقل ۴۴ |
| گوشه کنترل/منو/دیالوگ | ۴ / ۶ / ۸ | ۴–۶ / ۶ / ۸–۱۲ |
| فاصله | مضرب ۴ با استثنای کنترل‌های فشرده | مضرب ۴ |
| رنگ | surface, onSurface, onSurfaceVariant, primary, outlineVariant, error | همان نقش‌های معنایی |

## اجرای مستقل تست کامپوننت‌ها
از ریشه مخزن:
```sh
cd frontend/appflowy_flutter/packages/appflowy_ui
flutter pub get
flutter test test/notion_shared_components_test.dart
cd ../flowy_infra_ui
flutter pub get
flutter test test/notion_legacy_controls_test.dart
```
Workflow مستقل Design System CI نیاز به ساخت Rust یا Cloud ندارد. این جایگزین CI کامل نیست؛ تست‌های app-level هنوز باید با بیلد اصلی اجرا شوند.

## ماتریس بازبینی واقعی (همه باز تا شاهد واقعی)
- [ ] Workspace: sidebar، breadcrumb، تب، search، settings، share؛ RTL/LTR، روشن/تیره، تم سفارشی.
- [ ] Editor: متن فارسی/انگلیسی/ترکیبی، caret و انتخاب، slash، block action، toolbar، drag/drop، popup در لبهٔ پنجره.
- [ ] Database: grid، feed، gallery/list/board/calendar/timeline/chart/dashboard؛ Full Width روشن/خاموش؛ select tags، formula/rollup dialog، row detail، side peek.
- [ ] حالت‌های hover/pressed/focus/disabled، ESC/Enter/Space/Tab، text scale 1.0/1.3/2.0، reduced motion.
- [ ] موبایل: صفحهٔ ۳۶۰ و تبلت، باز شدن keyboard، هدف لمسی ۴۴ در حد constraints، scroll و bottom sheet.
- [ ] بررسی screenshot واقعی هر مورد، ثبت اندازه و ایراد، اجرای analyze و تست‌ها و build macOS.

## مرز باقی‌مانده
موتور editor 5.2.0 منوی راست‌کلیک را داخلی رسم می‌کند و API context menu builder نسخهٔ جدید را ندارد. بازطراحی کامل آن و ممیزی بلوک‌های دیگر نیاز به مهاجرت سازگار P03.05 یا patch محدود و تست‌شده دارد. تمام اجزای بالادستی را به‌عنوان اصلاح‌شده ثبت نکن. نتیجهٔ تست، screenshot و commit در execution plan ثبت شود.

## نتیجهٔ فعلی CI
Design System CI run 46135687293: هر دو job شکست خوردند، steps خالی و دریافت log خطای 404 BlobNotFound داشت. Flutter-CI نیز failure است. علت قابل تعیین نیست؛ اجرای محلی ضروری است.

## بیلد آزمایشی روی Mac Apple Silicon (از checkout خودت)
پروفایل development-mac-arm64 و task appflowy-dev از Makefile همین مخزن هستند. اگر تغییرات محلی داری، قبل از pull آن‌ها را بررسی و حفظ کن؛ از reset --hard یا حذف lockfile استفاده نکن.

```bash
git status --short
git pull --ff-only origin main
git rev-parse --short HEAD
flutter --version
rustc --version
cargo make --version
cd frontend
set -o pipefail
cargo make --profile development-mac-arm64 appflowy-dev 2>&1 | tee /tmp/appflowy-design-build.log
```

این task ابتدا Rust/FFI و سپس code generation، Flutter build و copy-to-product را انجام می‌دهد. نسخهٔ Flutter در CI پروژه 3.27.4، Rust 1.85.0 و cargo-make 0.37.18 است. در صورت بیلد موفق مسیر product از task copy-to-product-macos یا مسیر build زیر قابل دسترسی است (از frontend):
```bash
open appflowy_flutter/build/macos/Build/Products/Debug/AppFlowy.app
```
برای اطمینان از اجرای نسخه تازه، نمونهٔ قبلی AppFlowy را با Quit ببند. برای رفع خطا، اولین خطای واقعی و خروجی نسخه‌ها و SHA را ثبت کن. از ارتقای همزمان SDK یا حذف cache/دادهٔ workspace خودداری کن. ابتدا از داده‌های محلی مهم پشتیبان بگیر؛ برای بررسی از workspace آزمایشی استفاده کن. دستور بیلد در این نوبت اجرا نشده است.

## آماده‌سازی بیلد پیش از تحویل
- منابع canonical ترجمه en-US/fa با assetها ادغام و یکسان شدند؛ کلیدهای جدید notionParity، Gallery و Form و کلیدهای موجود Timeline و Template حفظ شدند؛ هیچ مقدار مشترکی تغییر نکرد.
- generator اصلی و generatorهای icon/freezed در اولین خطا متوقف می‌شوند؛ وضعیت واقعی build_runner در خروجی pipe/tee حفظ می‌شود، spinner در خروجی غیرترمینال اجرا نمی‌شود و log codegen verbose است.
- سازگاری APIهای CheckboxThemeData، RadioThemeData، SwitchThemeData، DialogThemeData، ProgressIndicatorThemeData و RawMaterialButton با سورس Flutter 3.27.4 بررسی شد. این بررسی جایگزین analyze نیست.
- اصلاح محافظت lifecycle در cover/loading/header و Full Width کاور. هیچ بیلدی در این نوبت اجرا نشده است.

## بررسی تکمیلی Dropdown
- ۲۸ نوامبر — fix: اصلاح جای‌گیری و صفحه‌کلید Dropdown؛ P01.06b و بررسی P01.07. `appflowy_ui` (dropdown_menu، popover، anchor، portal) عرض محدود در Row، قرارگیری بالا/پایین نسبت به ارتفاع واقعی trigger با محدودیت viewport، فوکوس اولین گزینه و پیمایش گزینه‌های در دسترس با جهت بالا/پایین، semantics انتخاب، Escape فقط برای popup بازِ بالاتر و بستن پیش از callback را اضافه کرد. سه آزمون widget برای RTL/تم تیره و صفحه‌کلید، لبهٔ پنجره و disabled افزوده شدند؛ اجرا نشده‌اند. Flutter/Dart در محیط بررسی موجود نیست و macOS در دسترس نیست؛ Flutter-CI run 46136715102 در prepare هر سه OS شکست خورد، تست‌ها skipped و لاگ macOS 404 BlobNotFound بود. علت شکست معلوم نیست؛ P01.07/08 باز هستند و پیمایش فهرست بلند، text scaling و بازگشت focus نیازمند بررسی runtime است. گام بعد: اجرای تست package و بیلد Apple Silicon، سپس QA تصویری؛ P02 هنوز شروع نشود.

- ۲۸ نوامبر — fix: تکمیل پیمایش مجازی منو و بازگشت فوکوس؛ P01.06b/07/08. `AFBaseButton` از FocusNode اختیاری با مالکیت فراخواننده پشتیبانی می‌کند. Dropdown به‌جای پیمایش فقط گزینه‌های mount‌شده، index فعال و ListView.builder با ارتفاع محاسبه‌شده از TextScaler دارد؛ Arrow/Home/End حتی خارج viewport، Enter/Space بدون تکرار انتخاب، Escape و بازگشت فوکوس پس از انتخاب/لغو، حالت خالی و تغییر فهرست، نشانگر focus و حفظ semantics انتخاب. سه آزمون جدید برای فهرست ۱۰۰ گزینه‌ای با RTL و scale=2، مالکیت focus و منوی خالی؛ اجرا نشده‌اند. Design System CI run 46138499712 هر دو job failure بدون steps، log 404 BlobNotFound؛ Flutter-CI run 46138499723 failure. در محیط Linux فعلی Flutter و Dart نصب نیستند؛ بیلد macOS، Tab/خروج با کلیک بیرون، text scale واقعی و QA تصویری هنوز نیاز به اجرا دارند. P01 بسته نیست؛ قدم بعد اجرای QA و رفع خطاهای بیلد و context menu موتور editor در مهاجرت سازگار.

- ۲۸ نوامبر — style: تکمیل چیدمان واکنش‌گرا منو و دیالوگ؛ P01.06b/08. AFMenu سقف ارتفاع متناسب viewport و scroll مشترک، AFMenuSection حذف scroll تو در تو در حالت بدون سقف، AFMenuItem semantics انتخاب و فاصلهٔ trailing، AFTextMenuItem callback nullable و رنگ disabled، AFModalHeader/Footer چیدمان wrap و گروه‌بندی واکنش‌گرا برای پنجرهٔ باریک/متن بزرگ و RTL. سه تست widget برای منوی بلند، آیتم غیرفعال و دیالوگ در scale=2 افزوده شد؛ اجرا نشده‌اند. انتخاب سقف پیش‌فرض ۶۵٪ viewport تا ۴۸۰ logical pixel و آستانه‌های ۳۲۰/۳۶۰ بر اساس چیدمان مشترک است و QA بصری لازم دارد. شمارش کاتالوگ ثابت است؛ P01.07/08 همچنان باز.

- ۲۸ نوامبر — fix: تکمیل وضعیت‌های کنترل موبایل و toolbar؛ P01.06b/08. FlowyOptionTile حداقل ارتفاع ۴۴، text field غیرفعال بدون autofocus/ویرایش، toggle واقعاً غیرفعال و حفظ isSelected، اکشن‌های text/checkbox با InkWell/semantics؛ AnimatedGestureDetector لغو gesture و reduced motion و feedback اختیاری؛ MobileToolbarIconItem جلوگیری از callback غیرفعال، semantics انتخاب، ۴۴ logical px و lifecycle listener؛ Undo/Redo شرط enable واقعی؛ toolbar overlay محافظت از dispose پیش از insert، separator/shadow معنایی و spacing غیرمنفی؛ popup long press پاک‌سازی overlay، محافظت RenderBox و hit test مستقل از ترتیب RTL. سه تست app-level اضافه شد و اجرا نشده‌اند. CI run 46138903686 هر دو job failure بدون steps؛ Flutter-CI 46138903772 failure. بیلد و QA بصری و context menu موتور editor همچنان باز؛ Flutter/Dart در محیط فعلی اجرا نشده. اندازه‌های جدید با توجه به معیار ۴۴ انتخاب شده و روی دستگاه واقعی نیاز به بررسی دارند.
