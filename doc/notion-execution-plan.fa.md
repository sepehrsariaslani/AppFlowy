# برنامهٔ اجرایی تکامل AppFlowy به تجربهٔ Notion

تاریخ: ۲۸ نوامبر ۲۰۲۶ — شاخهٔ اصلی: main

این فایل صف اجرایی ایجنت‌هاست؛ [نقشهٔ راه تفصیلی](notion-feature-parity-roadmap.fa.md) تاریخچه و جزئیات فنی را نگه می‌دارد. [CSV ۳۲۶ قابلیت](notion-feature-inventory-326.fa.csv) و [شکاف‌ها](notion-feature-gap-register.fa.md) مرجع پوشش قابلیت‌ها هستند، نه آمار تست runtime. قابلیت‌های نسخهٔ توزیعی AppFlowy که در checkout وجود ندارند نیز جزو دامنه‌اند. قبل از شروع هر فاز، آیتم‌های CSV مرتبط را دوباره از روی کد ممیزی کن؛ پس از پیاده‌سازی وضعیت و شاهد را در CSV و gap register نیز اصلاح کن. عناوین کاتالوگ ثابت‌اند مگر ممیزی جدید مستند شود.

## وضعیت و نقطهٔ ادامه
- فاز فعال توسعهٔ محلی: **P03 — Block Editor**؛ P02 به تحویل کد محلی رسیده ولی QA محلی باز است؛ موارد ابری به مرحلهٔ پایانی منتقل شدند (درخواست کاربر). P01 به نقطهٔ تحویل کد رسیده اما P01.06b/07/08 و تأیید runtime همچنان باز و مستقل هستند.
- نقطهٔ ادامه (۲۹ نوامبر): P03.02 بازبینی Equation (dialog/preview/validation)، سپس تکمیل P03.01/P03.03 و QA محلی P01.07/08؛ طراحی تطبیقی Page Style و اصلاح toolbar موبایل در آخرین نوبت ثبت شد. Cloud همچنان در صف پایانی است. سابقهٔ P02: P02 session تب‌ها، فیلترهای پیشرفتهٔ محلی و Command Palette دسکتاپ توسعه یافتند؛ آرشیو محلی موبایل و پایداری تب‌های home موبایل اضافه شد؛ تاریخچهٔ دائمی و فیلتر بازهٔ تاریخ/شناسه نویسنده اضافه شدند؛ آرشیو Cloud/native، جست‌وجوی چند workspace و QA بازند؛ نام نویسندگان با GetMemberInfo توسعه یافت و QA سرور باز است. P02.02 Archive محلی از home و داخل سند موبایل/دسکتاپ توسعه یافت؛ Cloud/native و QA انتقال/Trash مستقل باز است. QA فازهای قبلی همچنان باز است. همزمان بدهی P01.07/08 (بیلد/QA و context menu) را در اولین محیط قابل اجرا رفع کن. آغاز P02 به درخواست کاربر، نه به معنی تأیید P01.
- مبنای کد پیش از این مرحله: f6eb770 (Gallery: چهار حالت پیش‌نمایش، جست‌وجوی property و محافظت metadata). CI قبلی شکست خورد و لاگ‌ها 404 بودند؛ علت مشخص نشده است.
- فازهای بعدی با ترتیب زیر اجرا شوند؛ کار نیمه‌تمام بدون دلیل مستند رها نشود.
- علامت [x] به معنای تغییر کد/مستند ثبت‌شده است؛ فقط وقتی آزمون‌های لازم پاس شوند وضعیت فاز «تأییدشده» است.

## P01 — Design System (در حال تکمیل)
- [x] P01.01 پالت معنایی روشن/تیره در Material و Flowy و AppFlowy UI؛ حفظ تم سفارشی.
- [x] P01.02 توکن فاصله و radius؛ دکمه‌های Material دسکتاپ و appflowy_ui با هندسهٔ فشرده و گوشه‌های ۴/۶/۸/۱۲؛ اندازهٔ بزرگ برای فرم‌ها حفظ می‌شود.
- [x] P01.03 AFBaseButton: فوکوس و فعال‌سازی Enter/Space، semantics و وضعیت disabled برای callback غایب، بدون hover و focus ظاهری در حالت غیرفعال.
- [x] P01.04 منوی فشردهٔ مشترک، سایهٔ سبک‌تر، Popover با حاشیهٔ معنایی و پشتیبانی از تغییر controller و visible اولیه؛ احترام به کاهش انیمیشن.
- [x] P01.05 ورودی مشترک AFTextField با radius جدید و مدیریت تعویض controller بدون dispose کردن controller خارجی، حفظ متن هنگام انتقال به controller داخلی، به‌روزرسانی obscureText.
- [x] P01.06a modal و menu container/section و dropdown و tooltip: سایه/حاشیه/radius/فاصله، کنترل dropdown با صفحه‌کلید، انتخاب قابل تشخیص، تعویض controller و جلوگیری از انتخاب در حالت disabled؛ tooltip از رنگ معنایی Material، محافظت callbackهای portal پس از dispose و فوکوس محدود به خود دکمه. حداقل هدف لمسی ۴۴ در AFBaseButton روی Android/iOS در حد constraints والد.
- [ ] P01.06b ممیزی باقیماندهٔ componentها: badge/tag (بخشی از Chip theme)، dialog، context menu، pressed state، touch targets در والدهای دارای constraint ثابت. Material checkbox/radio/switch/chip/snackbar/progress/divider در هر دو پلتفرم با helper مشترک هماهنگ شده؛ Toast، Toggle اختصاصی (RTL/focus/keyboard/reduced motion)، scrollbar، loading/error و empty state موبایل نیز هماهنگ شدند؛ بررسی بصری و کامپوننت‌های باقی‌مانده باز است. هر مورد را با شاهد کد یا تغییر ثبت کن؛ از تکرار تم پرهیز کن.
- [ ] P01.07 اجرای flutter analyze و تست‌های theme (قدیمی و جدید)، بررسی خطای CI و build حداقل macOS؛ هر خطا را رفع کن و لاگ واقعی را ثبت کن. تست‌های جدید در test/unit_test/theme/notion_shared_components_test.dart.
- [ ] P01.08 بازبینی واقعی صفحات workspace، editor، database، settings، share، dialogs در Light/Dark و فارسی RTL/انگلیسی LTR؛ ثبت اختلاف و اصلاح. آزمون هدف لمسی ۴۴، text scaling، keyboard navigation و کاهش حرکت.
- معیار خروج: تمام آیتم‌ها بسته، تست/بیلد قابل استناد و بدون رگرسیون جدی. P01 هنوز تأییدشده نیست.

## P02 — Sidebar و Navigation
- [ ] P02.01 درخت صفحات/فضاها، Favorite/Recent، collapse، resize، context menu، indicator انتخاب. مسیرهای اصلی tree و Favorites و Recent و refresh/search و persistence محلی پیاده شدند؛ QA واقعی و مجوز باز است.
- [ ] P02.02 جابه‌جایی/تودرتویی/Drag & Drop، مجوز، archive/trash و بازیابی. کنترل مقصد و چرخه در Rust و MoveTo/search و cross-space و Trash/restore اصلاح شد؛ Archive مرحلهٔ محلی دسکتاپ پیاده شد؛ Cloud/mobile/native section و QA/مجوز باز است.
- [ ] P02.03 Breadcrumb، تب‌ها، Back/Forward، Search/Command Palette، shortcut و navigation موبایل. Breadcrumb تطبیقی و ترجمه و refresh، مدیریت تب‌ها و reorder و منوی همه تب‌ها و تاریخچه session Back/Forward پیاده شد؛ Search/Command Palette و labelهای موبایل پیاده شدند؛ میانبرهای اصلی Notion و راهنمای فارسی، فیلتر عنوان/همه و اصلاح RTL موبایل پیاده شد؛ فیلتر پیشرفته، shortcutهای ادیتور، mobile navigation کامل و persistence و QA باز است.
- معیار خروج: مسیرها و focus در RTL/LTR، drag و عملیات صفحه روی دادهٔ واقعی.

## صف پایانی سرور و Cloud (به درخواست کاربر)
- موارد وابسته به سرور، Cloud و سرویس خارجی در P02 و P04–P15 حفظ می‌شوند ولی مانع پیشروی قابلیت‌های محلی نیستند: Archive ابری/native، جست‌وجوی چند workspace (مسیر سرور؛ مسیر محلی جداگانه بررسی شود)، QA نام نویسنده روی Cloud، sync/collaboration، انتشار، فرم عمومی، integrations/OAuth و اتوماسیون سرور. هنگام استقرار self-host، مجوز، migration، API و تست چندکاربر را واقعی بررسی کن؛ هیچ مورد معوقی تأییدشده نیست.
- QA محلی، build و رفع خطاهای P01/P02 مستقل باز هستند و به Cloud موکول نشده‌اند.

## P03 — Block Editor
- [ ] P03.01 ممیزی بلوک‌ها، slash menu، floating toolbar، inline formatting، markdown، shortcuts. میانبرهای عددی 0–9، تبدیل انتخاب متوالی بلوک‌های متنی هم‌والدِ بدون فرزند، checkbox و تنظیمات میانبرها پیاده شد؛ انتخاب‌های تودرتو/مختلط، سایر میانبرها، اجرای تست و QA بازند.
- [ ] P03.02 drag/drop/nesting/columns، keyboard selection، clipboard، undo/redo، code و equation.
- [ ] P03.03 فایل، تصویر، ویدئو، embed، link preview، layout و page width/cover/icon. Full Width مستقل صفحه در منوی دسکتاپ و Page Style موبایل با metadata مشترک اضافه شد؛ تست اجرایی موبایل/تبلت و alignment باقی است.
- [ ] P03.04 تکمیل block linking، accessibility، عملکرد سند بزرگ و sync.
- معیار خروج: سناریوی ایجاد/ویرایش/حذف/انتقال و sync در چند پلتفرم.

## P04 — Database Views (Table, Board, Calendar, Timeline, Gallery, List, Feed, Chart, Dashboard)
- [ ] P04.01 ممیزی نماهای موجود؛ Gallery/List properties، card preview، peek، grouping.
- [ ] P04.02 Feed: UX، رسانه، نظرات، peek، reader و edit با مجوز؛ backend افزونهٔ Cloud و محدودیت‌ها.
- [ ] P04.03 Table/Board/Calendar/Timeline: multi-select، bulk edit، group، drag/resize، frozen columns، row detail، RTL.
- [ ] P04.04 Chart/Dashboard: series، data source، aggregation، فیلتر، layout و performance.
- [ ] P04.05 چندمنبعی و linked view، فیلتر/Sort/group، قفل و native view compatibility.
- معیار خروج: persistence، sync، access، real data، empty/error states؛ هر view در desktop/mobile.

## P05 — Formula و Rollup بومی
- [ ] P05.01 مدل مشترک Collab، protobuf و Rust؛ بررسی نسخه و مهاجرت بدون از دست دادن ID.
- [ ] P05.02 evaluator نوع‌دار، Relation dependency، cycle detection، cache/invalidation.
- [ ] P05.03 filter/sort/group/calculation بر خروجی محاسبه و rollup تودرتو؛ editor و validation. ایجاد Formula/Rollup از منوی واحد New Property در Grid دسکتاپ و موبایل اضافه شد؛ نوع محاسبه‌ای در Edit Property ستون دسکتاپ نمایش داده و بدون ردیف قابل ویرایش است. مدل native، تغییر نوع property موجود، سایر نماها و ویرایش header موبایل همچنان بازند.
- معیار خروج: migration/rollback، parity tests و sync؛ بدون تبدیل دادهٔ موجود قبل از تکمیل مسیرها.

## P06 — Buttons و Templates
- [ ] P06.01 database button property، تعریف و اجرای action، مجوز و تأیید destructive actions.
- [ ] P06.02 chain چند action، row templates با property/media و body، duplicate/import.
- [ ] P06.03 recurring templates با scheduler قابل بازیابی و اجرای idempotent.
- معیار خروج: عملیات واقعی ردیف/صفحه با گزارش خطا، حفظ داده و مجوز.

## P07 — Map View
- [ ] P07.01 مدل location، lat/lon/address و validation؛ provider قابل تنظیم بدون secret در client.
- [ ] P07.02 pin/card، فیلتر/sort/cluster، انتخاب مکان، preview و keyboard alternative.
- [ ] P07.03 offline/error/permission، موبایل و sync.
- معیار خروج: مکان واقعی با دادهٔ ذخیره‌شده؛ عدم افشای مکان/کلید بدون مجوز.

## P08 — Forms و انتشار عمومی
- [ ] P08.01 فرم داخلی: schema، conditional logic، attachment، preview، validation.
- [ ] P08.02 backend public token، anonymous/authenticated، revoke/rate limit، ضد سوءاستفاده.
- [ ] P08.03 branding، پیام تأیید، notifications، response analytics، موبایل.
- معیار خروج: ارسال واقعی بدون دورزدن مجوز و پاسخ تکراری کنترل‌شده؛ آزمایش self-host.

## P09 — Synced Blocks و Wiki
- [ ] P09.01 shared block identity/reference، sync، حذف/قطع ارتباط و conflict.
- [ ] P09.02 wiki layout، owner، verification و expiration، backlinks.
- معیار خروج: چند سند با محتوای مشترک و دسترسی معتبر؛ no cross-workspace leakage.

## P10 — Version History و Collaboration
- [ ] P10.01 snapshots/version diff و restore با مجوز و سیاست retention.
- [ ] P10.02 inline/thread comments، mentions، suggested edits و حل/بازگشایی.
- [ ] P10.03 notifications/inbox، حضور همکار، permissions و audit trail.
- معیار خروج: آزمایش دو کاربر و تعارض sync/restore بدون از دست رفتن داده.

## P11 — Automations
- [ ] P11.01 schema trigger/condition/action و builder قابل اعتبارسنجی.
- [ ] P11.02 engine/server، scheduling، retry/idempotency، log و stop.
- [ ] P11.03 database actions، notification، webhook/email با secrets و مجوز محدود.
- معیار خروج: اجرای واقعی، تاریخچه، retry بدون duplicate و بررسی امنیت.

## P12 — تقویم مستقل
- [ ] P12.01 calendar workspace با data sources، agenda/week/month و deadline.
- [ ] P12.02 Google/Outlook OAuth، timezone، recurrence و sync/conflict.
- [ ] P12.03 availability/booking، notification، Jalali و RTL.
- معیار خروج: رفتار DST، همگام‌سازی و حفظ منطقهٔ زمانی/تاریخ.

## P13 — AI و Agents
- [ ] P13.01 مدل محلی/ابری، scope و permissions، citations، search و chat history.
- [ ] P13.02 agent builder، instructions، tools، trigger، runs/log و cancel.
- [ ] P13.03 autofill، AI editing، meeting/action items، memory و opt-in.
- معیار خروج: جلوگیری از prompt injection، secret exposure و اقدامات بی‌مجوز؛ تست مدل واقعی.

## P14 — API و Integrations
- [ ] P14.01 API/SDK و auth scoped، rate limits، webhooks و docs.
- [ ] P14.02 اتصال‌های Google Drive/Gmail/Slack/GitHub/Jira و مدیریت OAuth/secret.
- [ ] P14.03 importer/exporter، sync خارجی، mapping و conflict.
- معیار خروج: دادهٔ واقعی، revoke و audit؛ بدون ادعای اتصال ساختگی.

## P15 — Sites و Enterprise
- [ ] P15.01 multi-page publishing، navigation، domain، branding، SEO، analytics.
- [ ] P15.02 workspace management، roles/groups، SSO/SCIM/MFA در صورت پشتیبانی backend.
- [ ] P15.03 audit/retention/legal hold/DLP، backup/export، mobile capture/widget/clipper.
- [ ] P15.04 ممیزی نهایی هر ۳۲۶ آیتم؛ پوشش نسخهٔ توزیعی AppFlowy، پلتفرم‌ها و موارد خارج از دامنه مستند.
- معیار خروج: deployment/test واقعی برای هر قابلیت در دامنه؛ عدم علامت‌گذاری مواردی که به سرویس غیرموجود وابسته‌اند.

## ثبت پایان هر نوبت
هر ایجنت در همین بخش یک سطر شامل تاریخ، commit یا عنوان آن، آیتم‌ها، فایل‌های کلیدی، آزمون‌ها و نتیجه، مانع، گام بعدی ثبت کند. از ثبت SHA خود commit داخل همان commit خودداری کن؛ عنوان یکتا کافی است و SHA از git log قابل مشاهده است.
- ۲۸ نوامبر — style: یکپارچه‌سازی کامپوننت‌های مشترک و نقشه اجرایی فازها؛ P01.02–05، appflowy_ui و تست‌های theme. تست Flutter و بازبینی تصویری اجرا نشده؛ P01.07 و سپس P01.08 ادامه دارد.

- ۲۸ نوامبر — style: تکمیل منو، دیالوگ، دراپ‌داون و tooltip مشترک؛ P01.06a و اصلاح P01.03/04. فایل‌های appflowy_ui component/modal/menu/dropdown/popover و flowy_infra_ui/widget/flowy_tooltip.dart؛ تست هدف لمسی و RTL افزوده شد؛ تست و بیلد اجرا نشده‌اند. P01.07 همچنان اولین گام است.

- ۲۸ نوامبر — feat: عرض مستقل صفحه و منوی مشترک Property؛ P01.06b (بخش Material controls)، P03.03 و P05.03 (بخش UI). تست‌های page width و selection controls افزوده شدند؛ اجرا نشده‌اند. مدل metadata محاسبات دست‌نخورده، P01.07/08 و بخش‌های باقی‌مانده بازند.

- ۲۸ نوامبر — feat: یکپارچه‌سازی Property محاسباتی در موبایل و تنظیمات ستون؛ P05.03. منوی افزودن Grid موبایل و Edit Property دسکتاپ با editor واقعی، بدون تغییر مدل Rust. بررسی runtime و تغییر نوع native باز است.

- ۲۸ نوامبر — style: هماهنگی وضعیت‌های مشترک و Toggle اختصاصی؛ P01.06b. Toast/Scrollbar/Loading/Error/Empty و Toggle به تم و RTL و accessibility نزدیک شدند. CI آماده‌سازی macOS/Windows/Linux ناموفق و unit/integration skipped؛ تست و بازبینی واقعی باقی است.

## فرمان‌های بررسی (از ریشه مخزن)
```sh
git status
git log -8 --oneline
cd frontend/appflowy_flutter
flutter analyze
flutter test test/unit_test/theme/notion_controls_test.dart test/unit_test/theme/notion_palette_test.dart test/unit_test/theme/notion_shared_components_test.dart
# طبق راهنمای build مخزن، پیش‌نیازهای Rust/Protobuf را آماده کن و سپس:
flutter build macos --debug
```
اگر نسخهٔ SDK یا codegen متفاوت است طبق دستورهای پروژه اصلاح کن و خروجی واقعی را ثبت کن؛ صرف وجود این فرمان‌ها به معنی اجرای آن‌ها نیست.

## پیگیری تصاویر ۲۸ نوامبر — P01/P03/P04
- [x] اتصال حالت Full Width صفحه به نماهای دیتابیس؛ Feed در Full Width سقف کارت ندارد؛ جهت padding تب‌ها اصلاح شد. آزمون تغییر عرض بدون بازنشانی کنترلر باز است.
- [ ] P03.05: ارتقای کنترل‌شده appflowy-editor: 5.2.0 ref 470c4e7، upstream 6.1.0 ref 01eccc6 (۴۱ commit جلوتر؛ Flutter >=3.32 و intl ^0.20.2 در برابر 3.27.4/intl ^0.19). ابتدا SDK/lockfile/پلاگین‌ها و codegen در شاخهٔ integration تطبیق داده شوند؛ pin فعلی عمدی حفظ شد. مخزن AppFlowy رسمی 8fcee27 در تاریخچهٔ main موجود است، fork هنگام بررسی ۹۱ commit جلو و صفر عقب بود.

- [x] تم مشترک فشردهٔ Formula/Rollup (۱۳ بدنه، ۱۲ label، ۱۶ title)، RTL مستقل از Navigator؛ expression فرمول LTR.
- [x] جهت workspace در FlowyOverlay و RowDetail/RowPropertyList/DatabaseDocumentPage و عنوان ردیف؛ dialog مرکزی تا ۸۲۰، spacing فشرده و icon computed property.
- [ ] P01.07/08: اعتبارسنجی بصری چهار تصویر گزارش‌شده، RTL و LTR، sidebar و row popup و full page، Feed/Grid با viewport بزرگ و کوچک. CI قبلی ناموفق است.

- [x] اصلاح کد مختصات selection/caret پاراگراف نسبت به RenderParagraph و Stack به جای جابه‌جایی ثابت؛ تست دستی Persian + mixed text و selection پس از wrap لازم است. بلوک‌های heading/list هنوز باید جداگانه تست شوند.

- [x] Grid header/body از viewport در Full Width استفاده می‌کند و بدون کشیدن اجباری ستون‌ها عرض خالی را پوشش می‌دهد؛ padding جهت‌دار. منوی افزودن و ویرایش Property محاسباتی در RowDetail به مسیر مشترک متصل شد؛ FlowyDialog مشترک نیز سطح و border و title فشرده دارد. تست Grid width افزوده شد؛ اجرا نشده.
- بررسی شاخهٔ upstream editor با نام flutter/3_27_4: ref 159a264 (۴۳ commit جلوتر) نیز در pubspec Flutter >=3.32 و intl ^0.20.2 اعلام می‌کند؛ صرف نام شاخه مجوز ارتقای مستقیم نیست.

- ۲۸ نوامبر — P01.06b: ممیزی و اصلاح خانوادهٔ قدیمی FlowyButton/FlowyIconTextButton (keyboard، focus، disabled، حفظ passive anchors)، FlowyTextField/StyledSearchTextInput (RTL start، تراکم، lifecycle controller/focus)، FlowyPopover (رنگ معنایی، جهت و reduced motion)، OptionOverlay/ListOverlay (ردیف، تراکم و border)، تکمیل نقش‌های typography و dialog theme دسکتاپ. تست regression افزوده شد ولی هنوز اجرا نشده است. P01.07/08، badge/tag، menu context خاص و ممیزی touch target در والدهای ثابت باز هستند.

- ۲۸ نوامبر — P01.06b: Select/Multi-select tags در Grid/Row/Feed/Card از هندسهٔ مشترک فشرده و کنتراست خوانا استفاده می‌کنند؛ رنگ ذخیره‌شده تغییر نکرده، جهت popup و فاصلهٔ RTL و کاهش حرکت در editor رعایت شد؛ GuestTag نیز هماهنگ شد. تست کنتراست افزوده شد، اجرا نشده. context menu خود editor از وابستگی خارجی می‌آید و هنوز باز است؛ CI prepare هر سه سیستم‌عامل failure و test jobs skipped.

- P01.06c — Slash Menu و toolbar: ترتیب بلوک‌های پایه قبل از AI، اندازه متن ۱۳/۱۴ و آیکون ۱۶/۲۰، تم معنایی موبایل و انتخاب‌ها، chevron جهت‌دار، انتقال RTL و تم به overlay و محافظت lifecycle، toolbar compact و pressed state. ContextMenu بالادست 5.2.0 صرفاً items را می‌پذیرد و builder ندارد؛ بازطراحی کامل آن در P03.05 پس از ارتقای editor. هیچ تست اجرایی هنوز تأیید نشده است.

- P01.07: مسیر مستقل Design System CI با Flutter 3.27.4 برای دو package UI و بدون وابستگی به بیلد Rust/Cloud اضافه شد؛ تست‌ها در سطح package نیز قابل اجرا هستند. [راهنمای QA و ماتریس بازبینی](notion-design-system-qa.fa.md) ثبت شد. تا زمانی که نتیجهٔ واقعی CI، analyze و بیلد و screenshots بررسی نشده، P01 تأییدشده نیست.

- P01.06d — AFBaseButton دارای pressed state و reset در لغو pointer؛ کنترل کلید در FlowyButton فقط هنگام focus مستقیم؛ FlowyIconButton بدون tooltip خالی و با گزینهٔ هدف لمسی مستقل (بدون تغییر اجباری ابعاد سلول‌های جدول)، جهت دکمهٔ block موبایل، reduced motion در toolbar و بستن امن callbackها. تست‌های package افزوده شد؛ CI مستقل run 46135687293 failure، هر دو job steps=[] و log 404 BlobNotFound؛ علت مشخص نیست. P01.07/08 و منوی داخلی Editor هنوز بازند.

- نقطهٔ تحویل برای آزمایش محلی: راهنمای Apple Silicon در notion-design-system-qa.fa.md با task واقعی appflowy-dev و profile development-mac-arm64، ثبت log و مسیر AppFlowy.app. بعد از pull، ابتدا نتیجهٔ بیلد و QA تصاویر را ثبت و خطاها را رفع کن. P01 بسته نیست؛ بازطراحی context menu داخلی موتور و تأیید runtime باقی است.

- آماده‌سازی بیلد محلی: ترجمه‌های اصلی en-US/fa با assets ادغام و یکسان شدند تا Code Generation کلیدهای جدید را حذف نکند و ترجمه‌های قبلی حفظ شوند. خطاهای generator دیگر silently نادیده گرفته نمی‌شوند، log verbose و غیرتعاملی مناسب tee است. اصلاحات lifecycle و Full Width کاور و جهت popup header. APIهای Material تغییرات اخیر با سورس Flutter 3.27.4 تطبیق داده شد؛ اجرای analyze/build همچنان باز است.

- ۲۸ نوامبر — fix: اصلاح جای‌گیری و صفحه‌کلید Dropdown؛ P01.06b و بررسی P01.07. `appflowy_ui` (dropdown_menu، popover، anchor، portal) عرض محدود در Row، قرارگیری بالا/پایین نسبت به ارتفاع واقعی trigger با محدودیت viewport، فوکوس اولین گزینه و پیمایش گزینه‌های در دسترس با جهت بالا/پایین، semantics انتخاب، Escape فقط برای popup بازِ بالاتر و بستن پیش از callback را اضافه کرد. سه آزمون widget برای RTL/تم تیره و صفحه‌کلید، لبهٔ پنجره و disabled افزوده شدند؛ اجرا نشده‌اند. Flutter/Dart در محیط بررسی موجود نیست و macOS در دسترس نیست؛ Flutter-CI run 46136715102 در prepare هر سه OS شکست خورد، تست‌ها skipped و لاگ macOS 404 BlobNotFound بود. علت شکست معلوم نیست؛ P01.07/08 باز هستند و پیمایش فهرست بلند، text scaling و بازگشت focus نیازمند بررسی runtime است. گام بعد: اجرای تست package و بیلد Apple Silicon، سپس QA تصویری؛ P02 هنوز شروع نشود.

- ۲۸ نوامبر — fix: تکمیل پیمایش مجازی منو و بازگشت فوکوس؛ P01.06b/07/08. `AFBaseButton` از FocusNode اختیاری با مالکیت فراخواننده پشتیبانی می‌کند. Dropdown به‌جای پیمایش فقط گزینه‌های mount‌شده، index فعال و ListView.builder با ارتفاع محاسبه‌شده از TextScaler دارد؛ Arrow/Home/End حتی خارج viewport، Enter/Space بدون تکرار انتخاب، Escape و بازگشت فوکوس پس از انتخاب/لغو، حالت خالی و تغییر فهرست، نشانگر focus و حفظ semantics انتخاب. سه آزمون جدید برای فهرست ۱۰۰ گزینه‌ای با RTL و scale=2، مالکیت focus و منوی خالی؛ اجرا نشده‌اند. Design System CI run 46138499712 هر دو job failure بدون steps، log 404 BlobNotFound؛ Flutter-CI run 46138499723 failure. در محیط Linux فعلی Flutter و Dart نصب نیستند؛ بیلد macOS، Tab/خروج با کلیک بیرون، text scale واقعی و QA تصویری هنوز نیاز به اجرا دارند. P01 بسته نیست؛ قدم بعد اجرای QA و رفع خطاهای بیلد و context menu موتور editor در مهاجرت سازگار.

- ۲۸ نوامبر — style: تکمیل چیدمان واکنش‌گرا منو و دیالوگ؛ P01.06b/08. AFMenu سقف ارتفاع متناسب viewport و scroll مشترک، AFMenuSection حذف scroll تو در تو در حالت بدون سقف، AFMenuItem semantics انتخاب و فاصلهٔ trailing، AFTextMenuItem callback nullable و رنگ disabled، AFModalHeader/Footer چیدمان wrap و گروه‌بندی واکنش‌گرا برای پنجرهٔ باریک/متن بزرگ و RTL. سه تست widget برای منوی بلند، آیتم غیرفعال و دیالوگ در scale=2 افزوده شد؛ اجرا نشده‌اند. انتخاب سقف پیش‌فرض ۶۵٪ viewport تا ۴۸۰ logical pixel و آستانه‌های ۳۲۰/۳۶۰ بر اساس چیدمان مشترک است و QA بصری لازم دارد. شمارش کاتالوگ ثابت است؛ P01.07/08 همچنان باز.

- ۲۸ نوامبر — fix: تکمیل وضعیت‌های کنترل موبایل و toolbar؛ P01.06b/08. FlowyOptionTile حداقل ارتفاع ۴۴، text field غیرفعال بدون autofocus/ویرایش، toggle واقعاً غیرفعال و حفظ isSelected، اکشن‌های text/checkbox با InkWell/semantics؛ AnimatedGestureDetector لغو gesture و reduced motion و feedback اختیاری؛ MobileToolbarIconItem جلوگیری از callback غیرفعال، semantics انتخاب، ۴۴ logical px و lifecycle listener؛ Undo/Redo شرط enable واقعی؛ toolbar overlay محافظت از dispose پیش از insert، separator/shadow معنایی و spacing غیرمنفی؛ popup long press پاک‌سازی overlay، محافظت RenderBox و hit test مستقل از ترتیب RTL. سه تست app-level اضافه شد و اجرا نشده‌اند. CI run 46138903686 هر دو job failure بدون steps؛ Flutter-CI 46138903772 failure. بیلد و QA بصری و context menu موتور editor همچنان باز؛ Flutter/Dart در محیط فعلی اجرا نشده. اندازه‌های جدید با توجه به معیار ۴۴ انتخاب شده و روی دستگاه واقعی نیاز به بررسی دارند.
- ۲۸ نوامبر — fix: رفع توقف code generation در P01.07. گزارش `build-1b0b401921c0-20261128-144157.log` نشان داد Rust release موفق شد (۷ دقیقه و ۳۳ ثانیه)، سپس اجرای `frontend/scripts/code_generation/generate.sh` با `Permission denied` متوقف شد؛ commit `7a3ff1cb2` مجوز اجرایی سه اسکریپت `generate.sh`، `flowy_icons/generate_flowy_icons.sh` و `freezed/generate_freezed.sh` را از `100755` به `100644` تغییر داده بود. مجوز اجرایی هر سه برگردانده شد؛ بررسی `-x` و `git diff --check` موفق بود. build/test دوباره طبق درخواست کاربر اجرا نشد. P01.07 باز است؛ گام بعد اجرای build محلی پس از درخواست کاربر و ثبت نتیجهٔ واقعی است.

- ۲۸ نوامبر — feat: منوی راست‌کلیک ادیتور با Design System؛ P01.06b/P03.01. در `editor_page.dart` فقط renderer پیش‌فرض desktop/web خاموش شده و انتخاب متن با موتور 5.2.0 باقی است. `notion_editor_context_menu.dart` با Listener غیررقابتی و OverlayPortal، فرمان‌های موجود Copy/Paste/Paste as plain text/Cut، تم مشترک AFMenu، آیکون ۱۶، RTL، محدودیت viewport، Hover و کلیدهای Arrow/Home/End/Enter/Space/Escape و dismiss با تغییر selection/click/scroll؛ حفظ focus و جلوگیری از اجرای selection قدیمی و عملیات نوشتن بدون مجوز. برای موبایل مسیر قبلی حفظ و ارتفاع toolbar از ۴۲ به ۵۰ اصلاح شد تا هدف ۴۴ در والد جا شود. دو تست هندسه اضافه شدند؛ اجرای Flutter، بررسی gesture/clipboard/permission، تعارض با منوی nested و مرورگر، و QA تصویری هنوز انجام نشده است. dependency pin و SDK تغییر نکردند. طراحی context menu متنی در لایه برنامه پیاده شد؛ ارتقای مستقل P03.05 و P01.07/08 باز هستند و فاز هنوز تأییدشده نیست.

- ۲۸ نوامبر — P02.01 شروع به درخواست کاربر، با بدهی تأیید P01.07/08. ممیزی static: FolderBloc/SpaceBloc/ViewBloc، Favorites، منوی صفحه و DnD موجودند؛ Recent در Command Palette و موبایل موجود است؛ بخش Recent مستقل دسکتاپ هنوز بررسی/پیاده نشده. SidebarResizer از مختصات global ثابت و جهت واقعی layout استفاده می‌کند (هدف hit ۶ و خط ۲، رنگ معنایی)، حاشیه/scroll inset جهت‌دار، collapse همیشه قابل دسترسی، FolderHeader دارای disclosure و عنوان منعطف و اکشن جدا، SpaceHeader با PositionedDirectional و کنترل مخفی غیرقابل لمس، ViewItem با نشانگر انتخاب پایدار حین scroll، focus و Enter/Space، chevron جهت‌دار. مدل داده/مجوز/DnD بدون تغییر؛ دو تست محاسبه resize اضافه شد، اجرا نشده. P02.01 باز: Favorites/Recent مستقل، تست واقعی tree/focus، resize/collapse و context menu. P01 هنوز تأییدشده نیست؛ بازبینی واقعی و CI شکست‌خورده مستقل از پیشرفت P02 باقی می‌ماند.
- ۲۸ نوامبر — fix: رفع خطای Flutter پس از عبور Rust و code generation. گزارش `build-fd0df76b29a8-20261128-152054.log` با `Error: Method not found: 'FlowySvg'` در `mobile_field_bottom_sheets.dart:99` متوقف شد؛ فایل از `flowy_svgs.g.dart` import نداشت. import افزوده شد. بررسی منبع export و `git diff --check` موفق بود؛ build/test دوباره طبق درخواست کاربر اجرا نشد. P01.07 باز است؛ گام بعد build محلی پس از درخواست کاربر و ثبت نتیجهٔ واقعی است.

- ۲۸ نوامبر — P02.01 Page Tree: صف مشترک read-modify-write برای expandedViews با حفظ قالب JSON و بازیابی از JSON نامعتبر، ثبت فوری intent و revision برای جلوگیری از بازشدن شاخه با پاسخ دیرهنگام، اصلاح isLoading و Collapse All روی گره‌های شناخته‌شده و listenerهای mount‌شده؛ انتشار notifier و hover/height به زیرصفحه‌ها، ثبت expander در SpacePages اصلی، pulse تکرارشونده Collapse All، پاک‌سازی listener تعویض فضا، فلش‌های منطقی keyboard در RTL/LTR، semantics expanded و محدودسازی indentation به ۹۶ logical px. سه تست ذخیره‌سازی اضافه شد؛ Flutter اجرا نشده. Collapse All برای فرزندان عمیقِ بارگذاری‌نشده، پیمایش عمودی بین ردیف‌ها و منوی context مستقل از hover همچنان نیاز به تکمیل/QA دارند؛ P02.01 باز است. تغییرات کاربر c3d54e9 حفظ شد.

- ۲۸ نوامبر — P02.01 تکمیل مسیرهای اصلی Page Tree: FocusScope محدود به sidebar و Up/Down/Home/End روی ردیف‌های قابل فوکوس (نه اکشن‌های توکار)، Scrollable.ensureVisible؛ منوی صفحهٔ معمولی همیشه mount است، راست‌کلیک بدون hover و ContextMenu/Shift+F10، استفاده از SpaceBloc موجود به‌جای ایجاد listener مستقل برای هر ردیف؛ اکشن‌های سفارشی Favorites جداگانه باقی‌اند. Collapse All با lookup ancestry برای شناسه‌های expansion ذخیره‌شده و حفظ انتخاب بعدی کاربر در صف revision؛ در خطای backend فقط گره‌های قابل تأیید جمع می‌شوند. DnD با reset highlight، revalidation در drop، ناحیه top/center/bottom، رنگ semantic، رد source قفل/خود/فرزند و بررسی ancestor قبل از تغییر والد و cross-space؛ backend همچنان مرجع مجوز است. سه تست logic افزوده، اجرا نشده. محدودیت: رفتار drop offset واقعی و root/workspace ancestry و cross-space و permission باید تست شوند؛ move محلی از popup همچنان محدودیت موجود دارد؛ P02.02 و QA باز، بخش بعدی Favorites/Recent و ممیزی context menu سفارشی است.

- ۲۸ نوامبر — اصلاح تکمیلی P02: DragTargetDetails.offset در Flutter مبدأ feedback است؛ DraggableItem گزینهٔ dragAnchorStrategy با پیش‌فرض قبلی و Page Tree با pointerDragAnchorStrategy دارد تا ناحیه drop براساس نشانگر محاسبه شود. AutoScroller در rebuild بی‌دلیل بازسازی نمی‌شود و هنگام dispose متوقف می‌شود. Up/Home و Down/End سیاست scroll متفاوت دارند. QA واقعی pointer feedback روی desktop/mobile و auto-scroll باز؛ تنظیمات سایر استفاده‌کنندگان پیش‌فرض قبلی را حفظ می‌کند. تست Flutter اجرا نشده.

- ۲۸ نوامبر — P02.01 Favorites: ترتیب pinned در KV محلی با ID و حفظ ترتیب سایر فضاها؛ حذف toggle دوبارهٔ عضویت و timestamp در reorder، محافظت از index و fetch revision، dedup و پاک‌سازی state در خطا؛ pin/unpin با updateViewExtra و نتیجهٔ واقعی backend، کنترل section با chevron و حفظ collapse در expandedFolders مستقل، منوی راست‌کلیک و keyboard مشترک برای Favorites و pin جدا؛ Ctrl/Cmd-click بدون بازکردن دوبارهٔ صفحه. سه تست logic اضافه شد، اجرا نشده. ترتیب pinned عمداً محلی است و sync چند دستگاه ندارد؛ جستجوی More هنوز نیاز به refresh زنده و QA دارد. Recent بعدی.

- ۲۸ نوامبر — P02.01 Recent: sidebar مستقل در Folder و Space با history واقعی CachedRecentService، عنوان collapse، ۸ مورد اولیه و More تا سقف سرویس ۱۰۰، انتخاب و focus/RTL و keyboard و راست‌کلیک، بازکردن تب جدید و حذف مورد/پاک‌سازی history (نه حذف صفحه). CachedRecentService initialization مشترک و generation/revision برای جلوگیری از پاسخ workspace قبلی، reset فوری cache و صف stop listener، dedup و refresh؛ RecentViewsBloc محافظت پاسخ دیرهنگام و preview نامعتبر. Favorites More با تغییر bloc refresh می‌شود؛ حفظ query در refresh و QA باز. محدودیت: تعداد ۸ انتخاب طراحی و ترتیب pinned محلی، Recent collapse فقط در lifecycle، پاک‌سازی حداکثر موارد خوانده‌شده ۱۰۰، backend/permission و sync تست نشده‌اند. Flutter تست/بیلد انجام نشده؛ P02.02 جابه‌جایی/مجوز/archive/trash و P02.03 همچنان باز.

- ۲۸ نوامبر — تکمیل Favorites/Recent: FavoriteMenuBloc query را در refresh حفظ می‌کند، پاسخ دیرهنگام را رد می‌کند، ی/ک فارسی و عربی و نیم‌فاصله را در جستجو normalize می‌کند، دستهٔ Today با تاریخ تقویمی محلی محاسبه می‌شود. rename در popup Favorites به backend موجود متصل است حتی اگر popup بسته شود؛ Recent header/row اکشن فشرده ۲۸ و icon واقعی صفحه، وضعیت collapse محلی بر اساس workspace ذخیره می‌شود. integration test موجود recent_history_test.dart برای حضور دو صفحه در sidebar نیز گسترش یافت. هیچ تست اجرایی پاس‌شده گزارش نمی‌شود؛ Flutter CI ناموفق. P02.01 کد مسیرهای اصلی آماده است و QA باقی است؛ P02.02/03 اولویت بعدی.

- ۲۸ نوامبر — P02.02 Move: اعتبارسنجی زنجیرهٔ مقصد، چرخه، root، قفل، trash و sibling در FolderManager Rust تحت همان write lock؛ Dart ViewBloc از backend معتبر استفاده می‌کند و خطای ancestor root را به مانع UI تبدیل نمی‌کند. MoveTo search از مقصدهای غیرسند/قفل‌شده عبور نمی‌کند، ancestry و space واقعی نتیجه جستجو را بررسی و query قبل از load را حفظ می‌کند. مسیر cross-space ابتدا صفحهٔ منتشرشده را کنترل می‌کند و به جای unpublish خودکار قبل از انتقال، نیاز به unpublish صریح دارد؛ تغییر space فقط بعد از success، خطا toast. محدودیت: مجوزهای server/guest و private section و rollback در چند دستگاه نیاز به تست، popup Local هنوز غیرفعال؛ archive مستقل backend ندارد و Trash جایگزین آن نیست. تست Rust/Flutter اجرا نشده.

- ۲۸ نوامبر — P02.02 Trash: TrashBloc محافظت از درخواست تکراری/همزمان و آیتم stale، خواندن دوباره از backend پس از success و کنترل revision اعلان؛ desktop search فارسی، wrap اکشن‌ها، padding تطبیقی، empty state، غیرفعال bulk در لیست خالی، tooltip و رنگ خطا؛ mobile تأیید حذف دائمی تک‌صفحه و عدم نمایش toast موفقیت قبل از نتیجه، خطا از state. تست موجود trash_bloc_test.dart برای duplicate restore/delete توسعه یافت، اجرا نشده. Archive مستقل همچنان غایب است؛ به جای آن Trash استفاده نشده و مدل archive نیاز به مسیر native جداگانه با sync/permission دارد. Move/Trash و QA اجرایی بازند؛ P02.03 اولویت بعدی توسعه است.

- ۲۸ نوامبر — P02.02 تکمیل محافظت source ancestry در Rust (فرزند trash و چرخه/والد نامعتبر، عدم success در folder unavailable) و تست integration جدید move_nested_view_rejects_cycle_and_wrong_sibling در folder/local_test/test.rs، بررسی عدم تغییر parent بعد از ۴ انتقال نامعتبر و یک انتقال معتبر. پیام خطا و empty search و tooltip حذف تک‌صفحه اصلاح شد. هیچ تستی اجرا نشده؛ CI قبلی Flutter/Rust failure و Archive مستقل همچنان غایب است.
- ۲۸ نوامبر — fix: رفع تداخل نام `TextDirection` پس از رفع import آیکون‌ها. گزارش `build-c3d54e985b4f-20261128-155322.log` سه خطای `Member not found: 'rtl'` در `view_item.dart:640/1005` و `sidebar_top_menu.dart:98` ثبت کرد؛ هر دو فایل `easy_localization` را بدون پنهان‌کردن `TextDirection` وارد کرده بودند. importها اکنون `TextDirection` را hide می‌کنند تا enum Flutter استفاده شود. `git diff --check` موفق بود و جست‌وجوی static مورد اجرایی مشابه دیگری نیافت؛ build/test دوباره طبق درخواست کاربر اجرا نمی‌شود. P01.07 همچنان باز است؛ گام بعد build محلی پس از درخواست کاربر و ثبت نتیجهٔ واقعی است.

- ۲۸ نوامبر — P02.02 Archive مرحلهٔ local desktop: marker نسخه‌دار notion_archive_v1 در ViewPB.extra از backend موجود updateViewExtra؛ محتوای سند، ID، والد، ترتیب و عضویت favorite حذف یا منتقل نمی‌شوند. controller محدودهٔ Workspace محلی، index ancestry با cycle guard، خواندن all views مجاز، کنترل قفل و منع root/space/database، confirmation و خطای backend، Archive مستقل با جستجو/بازکردن/restore، پنهان‌سازی در Page Tree/Favorites/Recent و حفظ ترتیب pinned. چهار تست logic اضافه شد، اجرا نشده. محدودیت: archive یک visibility preference محلی در metadata است نه section native Rust؛ فقط desktop LocalW، Cloud/guest/mobile و sync/visibility سراسری (Command Palette/linked pages و مسیرهای خارج scope) هنوز پشتیبانی نشده، تغییر parent/metadata بیرونی نیاز به refresh، reorder pinned در حضور archived pin موقتاً غیرفعال است. P02.02 هنوز باز و Archive status partial؛ P02.03 Breadcrumb/Tabs اولویت توسعه بعدی.

- ۲۸ نوامبر — Archive تکمیلی: index ancestry بدون recursion و با cache مسیر، snapshot معتبر بر marker قدیمی Favorite/Child اولویت دارد، listener scoped با debounce ۲۵۰ms برای تغییر/انتقال/trash/restore و صف refresh بعد از mutation، cleanup subscription/timer، جستجوی فارسی و empty result، حذف More اضافی Favorites، capture شناسه قبل confirmation. تست پنجم درخت عمیق اضافه شد؛ Flutter CI ناموفق و هیچ تستی اجرا نشده. محدودیت‌های LocalW و پوشش دسکتاپ قبلی برقرار است.
- ۲۸ نوامبر — fix: رفع تداخل تکرارشدهٔ `TextDirection` در Favorites و Recent. گزارش `build-210c9ea36a37-20261128-162309.log` خطای `Member not found: 'rtl'` را در `favorite_folder.dart:174` و `sidebar_recent_folder.dart:106` ثبت کرد. importهای `easy_localization` در هر دو فایل `TextDirection` را hide می‌کنند؛ اسکن کل Flutter دیگر مورد اجرایی مشابهی پیدا نکرد و `git diff --check` موفق بود. build/test طبق درخواست کاربر تکرار نشد؛ P01.07 باز است و اجرای بعدی build پس از درخواست کاربر لازم است.

- ۲۸ نوامبر — P02.03 Breadcrumb: فیلتر workspace/guest قبل از چیدمان و حفظ اولین صفحهٔ مجاز/صفحهٔ جاری، حالت compact زیر ۴۴۰ logical px با منوی والدها، separator و rename popover منطقی RTL، عنوان و tooltip بخش‌های Team/Private/Shared از fa/en-US notionUi، کنترل unknown بدون throw، refresh با اعلان و debounce/revision و Trash ancestry. دو تست path افزوده؛ اجرا نشده. الزام کاربر: تمام متن‌های جدید UI فارسی و انگلیسی با ترجمهٔ مرکزی؛ فارسی پیش‌فرض سفارشی حفظ شود. Tabs/Back/Forward بعدی؛ QA باز.

- ۲۸ نوامبر — P02.03 Tabs: currentIndex فقط از TabsBloc و ObjectKey برای PageManager در IndexedStack، اصلاح close/closeOthers و انتخاب identity، list copy در reorder/close/open و pin group، عدم جایگزینی pinned با صفحه جدید و reset تب‌های workspace قبلی، cleanup manager بعد frame؛ horizontal ReorderableListView با drag handle و منوی همهٔ تب‌ها، focus/keyboard و close ثابت، آیکون به‌روز؛ fa/en-US کلیدهای جدید و tabMenu فارسی اضافه شدند. ۲ تست logic افزوده، اجرا نشده. تغییر signature TabsEvent.moveTab نیازمند codegen موجود پروژه (فایل freezed در Git نیست) است. workspace switch و focus/drag واقعی و پایداری pinned بین restart و تاریخچهٔ back/forward همچنان باز؛ QA/CI باز.

- ۲۸ نوامبر — P02.03 Back/Forward: تاریخچهٔ session به‌ازای workspace با ۱۰۰ ID، حذف تکرار مجاور و شاخه forward بعد از navigation جدید، reset در switchWorkspace، lookup مجدد backend و محافظت revision/current plugin در برابر پاسخ دیرهنگام؛ دکمه‌های قبلی/بعدی RTL و متن fa/en، Alt+فلش منطقی در Windows/Linux و Cmd+Alt+فلش در macOS (در صورت عبور event از editor). سه تست logic اضافه شد، اجرا نشده. تغییر event نیازمند codegen؛ history ذخیره بین اجراها ندارد، صفحه ناموجود پیام خطا دارد ولی skip خودکار ندارد. Search/Command Palette/Mobile، QA و native archive باقی است.

- ۲۸ نوامبر — P02.03 Search/Command Palette: نرمال‌سازی ی/ک، نیم‌فاصله، اعراب و ارقام فارسی/عربی برای تطابق عنوان در cache مجاز backend (حداکثر ۱۰۰ fallback)، حفظ نتایج محتوا از موتور موجود، رد پاسخ workspace/query stale و reset/debounce/dispose stream، حذف نتایج ناموجود/Trash و فضای خالی، ردیف منعطف RTL، Arrow/Enter و Ctrl/Cmd+K در کنار P، حالت > با ۵ فرمان واقعی (صفحه جدید، قبلی/بعدی، بستن تب، سطل زباله)، ترجمه fa/en و برچسب‌های موبایل. دو تست normalize/rank اضافه شد؛ نیاز به codegen و QA، موتور full-text فارسی و فیلترهای پیشرفته و سایر میانبرهای Notion هنوز باز. موبایل از search مشترک و label فارسی بهره می‌برد؛ redesign جامع mobile و archive Cloud/native باز. مبنای میانبرها: https://www.notion.com/help/keyboard-shortcuts .

- ۲۸ نوامبر — P02.03 میانبرهای Notion (راهنمای رسمی https://www.notion.com/help/keyboard-shortcuts): Cmd/Ctrl+[ و ] برای history، T برای تب خالی (حداکثر یک Blank به‌علت ID فعلی)، Shift+T بازکردن آخرین تب بسته‌شده با lookup مجدد و workspace generation، ۳۰ ID در session، دکمهٔ + تب و فرمان‌های متناظر، ShortcutFooter و راهنمای فارسی کلیدها با کادرهای معنایی تم و جهت LTR خود کلیدها. حفظ Cmd/Ctrl+P/K/N/W/Backslash/Shift+L و pageUp/Down؛ حذف ثبت تکراری hotkey و unregister هنگام dispose. دو تست logic جدید؛ اجرا نشده. Cmd+L لینک و Cmd+Shift+N پنجرهٔ جدا، shortcutهای ادیتور/بلوک/دیتابیس و focus conflicts/RTL keyboard واقعی باقی است. New tab و reopen نیاز به codegen. Search و mobile کامل تأیید نشده‌اند؛ P02.03 باز.

- ۲۸ نوامبر — تکمیل P02.03: فیلتر مشترک همه نتایج/فقط عنوان با ChoiceChip و ترجمه fa/en در desktop/mobile، محافظت از preview فیلترشده؛ buffer نتیجه stream قبل از ثبت callback و پاکسازی هنگام dispose، reset ورودی desktop؛ اصلاح مسیر ثابت enum در BottomNavigationBar (label ترجمه فقط برای نمایش)، back button موبایل RTL، ارتفاع حداقل ۴۴، textAlign.start، عدم درخواست focus بی‌پایان و احترام به IME، ارتفاع محدود dialog میانبرها. تست/بیلد اجرا نشده، CI قبلی شکست خورد. فیلترهای تاریخ/نویسنده/فضا و موتور full-text و پوشش کامل shortcutهای Notion و ناوبری موبایل و QA باقی است؛ مرحلهٔ بعد P03 ممیزی editor shortcuts بعد از P02 handoff/QA.

- ۲۸ نوامبر — P03.01/P01.06b: میانبرهای Notion برای تبدیل بلوک متنی تک‌گره‌ای بدون فرزند (Cmd/Ctrl+Alt+0–6: متن، H1–H3، چک‌لیست، فهرست نشانه‌دار و شماره‌دار)، با حفظ delta، جهت و selection و کنترل editable؛ بازگرداندن Cmd/Ctrl+Enter برای چک‌لیست در کنار toggle؛ فهرست فرمان‌های استاندارد دیگر درجا فیلتر نمی‌شود و مرتب‌سازی تنظیمات فقط روی کپی انجام می‌شود. بازیابی میانبر غیرفعال، جست‌وجوی نرمال فارسی، نمایش همه bindingها با keycap معنایی و LTR، و اکشن ویرایش همیشه قابل دسترسی. fa/en-US و تست‌های جدید اضافه شدند؛ صرفاً بررسی static سورس و API موتور pin شده 470c4e7، Flutter/Dart و بیلد macOS اجرا نشده‌اند. انتخاب چند بلوک/فرزندان، 7–9، تعارض با میانبرهای سیستم و IME، و QA P01/P02 همچنان بازند؛ مرحله بعد تکمیل میانبرهای ساختاری و تست واقعی. P02 Archive Cloud/mobile/native نیز مستقل باز است.
- ۲۸ نوامبر — fix: اصلاح ارجاع PersianSearch.normalize و import نوع KeyEventResult در میانبرها، و آزمون صریح عدم تغییر ترتیب dispatch. بررسی static انجام شد؛ تست و بیلد اجرا نشده‌اند.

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

- ۲۸ نوامبر — P03.03/P01.06b: موبایل Page Style همان FullWidthAction دسکتاپ را با ViewBloc/Appearance/Access provider و حالت غیرفشرده استفاده می‌کند؛ scroll sheet برای پنجره کوچک، بررسی guard قبل/حین update و پاسخ واقعی ViewPB. تغییر اندازه متن/line height با semantic رنگ‌ها، انتخاب، Tooltip و reduced motion، و font picker تودرتو بدون استفاده از context بسته‌شده؛ ترجمه فارسی/انگلیسی در asset و canonical. صفحهٔ واقعی روی موبایل/تبلت و تغییر زنده عرض/Feed نیاز به QA دارد؛ تست runtime اجرا نشده. گام بعد (این مرحله): P03.01 slash menu و toolbar.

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
