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
موتور editor 5.2.0 API context menu builder ندارد. منوی متن desktop/web اکنون در لایه برنامه با renderer بومی غیرفعال و انتخاب متن بومی حفظ شده پیاده شده است؛ باید در اجرای واقعی، راست‌کلیک روی متن انتخاب‌شده و انتخاب کلمه، clipboard، RTL، لبه پنجره، منوی nested، read-only و dismissal بررسی شود. ارتقای P03.05 و سایر اجزای بالادست مستقل و باز هستند. نتیجهٔ تست، screenshot و commit در execution plan ثبت شود.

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

- ۲۸ نوامبر — feat: منوی راست‌کلیک ادیتور با Design System؛ P01.06b/P03.01. در `editor_page.dart` فقط renderer پیش‌فرض desktop/web خاموش شده و انتخاب متن با موتور 5.2.0 باقی است. `notion_editor_context_menu.dart` با Listener غیررقابتی و OverlayPortal، فرمان‌های موجود Copy/Paste/Paste as plain text/Cut، تم مشترک AFMenu، آیکون ۱۶، RTL، محدودیت viewport، Hover و کلیدهای Arrow/Home/End/Enter/Space/Escape و dismiss با تغییر selection/click/scroll؛ حفظ focus و جلوگیری از اجرای selection قدیمی و عملیات نوشتن بدون مجوز. برای موبایل مسیر قبلی حفظ و ارتفاع toolbar از ۴۲ به ۵۰ اصلاح شد تا هدف ۴۴ در والد جا شود. دو تست هندسه اضافه شدند؛ اجرای Flutter، بررسی gesture/clipboard/permission، تعارض با منوی nested و مرورگر، و QA تصویری هنوز انجام نشده است. dependency pin و SDK تغییر نکردند. طراحی context menu متنی در لایه برنامه پیاده شد؛ ارتقای مستقل P03.05 و P01.07/08 باز هستند و فاز هنوز تأییدشده نیست.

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


## اجرای CI شاخهٔ اختصاصی P01 — ۲ دسامبر ۲۰۲۶

- ۲ دسامبر — P01.07 رفع خطاهای CI: run 46965289569 پکیج appflowy_ui را اجرا کرد (۱۳ موفق، ۲ ناموفق: pressed پس از unfocus و Home/End در Dropdown طولانی RTL/scale=2)؛ job flowy_infra_ui موفق گزارش شد. AFBaseButton به تغییر primary focus و تعویض FocusNode واکنش می‌دهد و رنگ pressed صفحه‌کلید را فقط برای primary focus اعمال می‌کند؛ تست با انتقال صریح فوکوس به کنترل دیگر دقیق شد. Dropdown با viewport دارای ارتفاع محدود و ListView ثابت (بدون shrinkWrap) و مالک فوکوس واحد، پیمایش و reveal پس از layout را اصلاح می‌کند؛ تست گزینهٔ انتخاب‌شدهٔ خارج viewport اضافه شد. Design System CI همچنین job وب با pnpm 10 از packageManager و lockfile و تست‌های مشترک Jest دارد. نتیجهٔ اجرای جدید و QA بصری/بیلد macOS همچنان باز است؛ وضعیت ۳۲۶ عنوان تغییر نکرد.


- ۲ دسامبر — P01.07: run 46965914534 وب ۳۰/۳۰ و legacy ۵/۵ موفق، appflowy_ui ۱۴/۱۶ موفق؛ pressed رفع شد، دو تست reveal فهرست طولانی ناموفق ماند. علت محتمل clipping در ShadPositionDelegate: اگر هیچ طرف trigger برای منوی ۳۰۰px کافی نباشد، positionDependentBox ممکن است منو را بیرون viewport ببرد. برای anchor دارای targetGap ارتفاع child به بیشترین فضای آزاد یکی از دو طرف محدود شد؛ سایر anchorها دست‌نخورده، scroll offset مستقل و Home/End روی extents واقعی. تست هندسه و assert محدودهٔ دید و انتخاب pointer اضافه شدند. وب: عرض منو محدود به فضای Radix، focus textarea و reduced motion/عرض tooltip اصلاح شد. نتیجهٔ CI جدید، تست browser CSS و QA بصری/بیلد هنوز تأیید نشده؛ inventory تغییر نکرد.


- ۳ دسامبر — P01.06b/07: run 46967173133 هر سه job سبز (Web ۳۰، appflowy_ui ۱۷، legacy ۵؛ جمع ۵۲). اکنون Tag مشترک وب radius معنایی و truncate، TagsInput حذف native با label فارسی/انگلیسی و focus، هدف coarse ۴۴، guard disabled/readOnly و IME، و حفظ handler شناسه‌های واقعی SelectOptionCellMenu دارد؛ badge فیلتر focus و RTL و هدف لمسی گرفت. Flutter محاسبهٔ contrast 4.5 برای Tag/GuestBadge به helper مشترک منتقل شد، remove دارای tooltip و درخواست هدف ۴۴ است؛ تست رنگ و تست TagsInput اضافه شد. CI مسیر select-option را هم پوشش می‌دهد. نتیجهٔ تست جدید و QA بصری/بیلد هنوز باز؛ اثر constraints والد در Flutter و تم‌های سفارشی وب نیازمند بررسی واقعی است. شمارش inventory ثابت.


- ۳ دسامبر — P01.06b/07 تم و فرم: run 46971077773 هر سه job سبز (وب ۴۰، appflowy_ui ۱۹، legacy ۵). مسیر واقعی appearance در app_widget برای تم غیرپیش‌فرض اکنون با adaptMaterialTheme رنگ‌های surface/text/outline/accent را از Material انتخابی به semantic tokens منتقل می‌کند؛ پیش‌فرض و font/spacing و status/badge palette حفظ می‌شوند. کنتراست متن اصلی/ثانویه و onFill بررسی می‌شود؛ همهٔ رنگ‌های status و hover یا تمام تم‌های سفارشی هنوز audit نشده‌اند. CustomTheme JSON stub مستقل و بدون consumer همچنان خارج این اتصال است. AFTextField enabled/readOnly، focus error، پیام live، هدف ارتفاع موبایل، مالکیت controller و validation بعد از IME و بدون selection-only اصلاح شد. وب: aria-invalid برای destructive، focus ghost، اندازه‌گیری textarea RTL و جلوگیری از override نوع password. سه تست Flutter و دو تست وب اضافه شد. اجرای جدید CI و کامپایل اپ کامل و QA بصری باز است؛ وضعیت inventory ثابت.


- ۳ دسامبر — P01.08: run 46971857016 سه job سبز (وب ۴۲، modern ۲۲، legacy ۵؛ جمع ۶۹). هر دو BottomSheetHeader واقعی موبایل به AFMobileSheetHeader در modal مشترک وصل شدند؛ title/actions بدون Stack هم‌پوشان، جهت RTL و wrap مستقل، در عرض کوچک یا text scale بالا چیدمان دو ردیف. Modal sheet استاندارد reduced motion و transition sheet رنگ سطح تم را رعایت می‌کنند. MobileQuickActionButton حداقل ارتفاع به‌جای ارتفاع ثابت، فاصله و رنگ معنایی و متن چندخطی؛ MobileSettingItem محدودیت trailing و عنوان چندخطی؛ Tabs وب focus و هدف coarse. یک تست widget برای header با RTL/scale 2 و دو callback واقعی و تست وب اضافه شد. CI تازه و app-level build/QA صفحات و تمام اندازه‌های والد هنوز باز است. CSV تغییر نکرد.


- ۳ دسامبر — P01: CI 47075892525 هر سه job سبز. Popover عرض viewport و reduced motion؛ Dialog/AlertDialog نام بستن با i18n و هدف coarse 44 و wrap footer؛ Progress مقدار finite/clamp و semantics برای حالت determinate، SVG تزئینی. spinner بدون مقدار همچنان تزئینی است مگر consumer نقش/نام بدهد، چون بسیاری داخل button هستند. تست progress افزوده شد؛ QA مرورگر و CI جدید باز.


- ۳ دسامبر — P01: AFMenu حالت keyboardNavigation اختیاری برای منوهای صرفاً عملیاتی با FocusScope، Home/End/Arrow، skip disabled و reveal دارد؛ به دو consumer واقعی access-level و shared-page actions وصل شد، منوهای مختلط و context menu مستقل دست‌نخورده. Radix Dropdown/Tabs جهت را از زبان جاری یا dir صریح می‌گیرند تا رفتار کلیدها هم RTL باشد؛ تست واقعی menu و دو تست جهت اضافه شد. CI و QA اپ کامل باز.


- ۳ دسامبر — P01: اصلاح کنتراست متن status روی سطح تم سفارشی با حفظ رنگ تا حد ممکن (ترکیب با endpoint خوانا) و رنگ مستقل متن دکمهٔ primary/destructive بر اساس fill واقعی؛ AFFilledIconTextButton.disabled به AFBaseButton disabled واقعی وصل شد و label در عرض محدود wrap می‌شود. تصحیح نوع indexOf در پیمایش menu. سه تست Flutter افزوده شد؛ مصرف‌کنندگان filled text در dialog/share/account موجودند، نسخهٔ icon-text فعلاً مصرف‌کنندهٔ production یافت نشد. QA رنگ hover/pressed و تست CI جدید باز؛ inventory تغییر نکرد.


- ۳ دسامبر — P01.07/08: CI 47086379988 سبز (وب ۴۶، appflowy_ui ۲۷، legacy ۵؛ جمع ۷۸). برای QA واقعی CSS/keyboard یک Playwright fixture مستقل از Cloud با کامپوننت‌های production و ترجمه fa، چهار project desktop/mobile × light/dark، screenshot evidence، تست RTL tabs، End/Enter/Escape منو، عرض popover و dialog، نام بستن، coarse hit-target و reduced motion اضافه شد؛ CI مرورگر مستقل با artifact تصاویر/trace دارد. این fixture جایگزین ممیزی صفحات واقعی یا مقایسه تصویری با Notion نیست. CI تازه هنوز تأیید نشده و app-level build/QA باز است.
