# معیار پذیرش برابری تجربه AppFlowy با Notion

تاریخ: ۱ دسامبر ۲۰۲۶. مبنا: شاخه main خصوصی. این سند وضعیت **پیاده‌سازی** را از **تأیید برابری** جدا می‌کند. تا رفع شکاف‌های P01/P02/P03/P04، افزودن فیچر جدید جایگزین تکمیل رفتار موجود نیست.

## قواعد ثابت
- کنترل‌ها در جای معادل Notion و در گردش کار اصلی، نه دکمه یا پنجره جدا به عنوان جایگزین دائمی.
- مدل داده و عملیات واقعی، persistence، مجوز backend، Undo در عملیات مرتبط، خطا و تغییر هم‌زمان؛ بدون حذف داده هنگام مهاجرت.
- فارسی/RTL/Peyda/جلالی، روشن و تیره، keyboard/focus، دسکتاپ و موبایل.
- تأیید فقط پس از build و تست unit/integration، بازکردن مجدد داده و مقایسه تصویری با Notion. هیچ کامیتی به‌تنهایی معیار تکمیل نیست.
- Cloud در مرحله پایانی، حفظ تغییرات محلی و عدم force push.

## مراجع رفتار
- https://www.notion.com/help/tasks-and-dependencies
- https://www.notion.com/help/tables
- https://www.notion.com/help/sprints
- https://www.notion.com/help/boards
- https://www.notion.com/help/customize-your-database
- https://www.notion.com/help/views-filters-and-sorts

## چک‌لیست پذیرش

| قابلیت | تغییر اخیر | شکاف باقی‌مانده / معیار تست |
|---|---|---|
| Sub-items | projection inline جدول، title cell indent، collapse/expand، create/reparent/detach در منوی ردیف، toggle غیرمخرب | رابطه دوطرفه native در سطح دیتابیس، نمایش nested/flattened و فیلترهای Notion، انتقال/duplicate/delete زیرشاخه با سیاست تأیید، drag/drop امن، سایر نماها، موبایل و بازکردن row detail |
| Dependencies | toggle در More settings، drag connector روی Timeline، نشانگر و خطوط | Relation بومی دوطرفه در کل دیتابیس، سه حالت جابه‌جایی تاریخ و avoid weekends، undo و تراکنش، تعامل connector برای حذف و RTL، تست تاریخ و تغییر هم‌زمان |
| Sprints | confirm next dates، next/backlog/keep، current/next و ایجاد future، snapshot تاریخی | Task database با Status/Assignee/Due date، Sprint board و views جاری/آینده/گذشته/بک‌لاگ، database-wide relation، تنظیم cadence و auto complete واقعی در سرور، کنترل تغییر dates |
| Row selection/Bulk | checkbox hover، select-all header، Shift range، highlight، contextual toolbar | مقایسه منوی property با Notion، انواع دیگر فیلد، selection keyboard/accessibility، atomic bulk، موبایل و انواع نما، تست پوشش row collapse و sort/filter |
| Sub-grouping | تنظیمات اصلی View settings، swimlane هم‌تراز Board، Gallery/List و حفظ pagination | drag/drop دو ویژگی بدون partial writes، ایجاد کارت در intersection، hidden groups و native Rust، Person/Relation/Date و سایر انواع، mobile settings و QA scroll |
| Design System | کنترل‌های مشترک قبلاً اصلاح شده‌اند | visual matrix همه صفحه‌ها/کامپوننت‌ها در light/dark، spacing، accessibility، فونت و RTL؛ P01 باز |
| Sidebar & Navigation | Favorite/Recent/Trash و Move To اصلاح شده‌اند؛ Command Palette ساخت Quick capture از متن Markdown در فضای جاری را دارد | page tree و drag، advanced search، shortcuts، mobile navigation و persistence/permission QA؛ ثبت سریع سیستم‌عامل و inbox مستقل هم بازند؛ P02 باز |
| Block Editor | metadata لینک و conversion اصلاح شده‌اند؛ بلوک Mermaid محلی برای زیرمجموعهٔ flowchart، label و style اتصال، ویرایش منبع و fallback متن اضافه شد | full Mermaid grammar، HTML/Presentation، Clipboard/Undo، large documents، RTL cursor و QA؛ P03 همچنان باز |
| Feed/Gallery/List/Timeline/Chart/Dashboard/Form | پیاده‌سازی‌های قبلی و اصلاحات پراکنده | parity در هر view، property editor، open mode، pagination/group/filter/sort و تست عملکرد؛ کاتالوگ اصلی ملاک وضعیت باز است |

## QA اجباری پیش از علامت complete
1. build Flutter و Rust/codegen؛ test unit و integration. خطاها را قبل از ادامه فیچر حل کنید.
2. workspace واقعی با دست‌کم دو view از یک دیتابیس و چند row، چند parent، task dependency، چند sprint و group؛ مجوز read-only و edit، حالت locked و offline.
3. مقایسه مستقیم با Notion در desktop و mobile، روشن/تیره، فارسی/RTL، text scaling و keyboard. ثبت screenshot/video و اختلاف‌ها.
4. بررسی persistence پس از restart، تغییر هم‌زمان، rollback/undo و عدم از دست رفتن داده. فقط سپس تغییر وضعیت در CSV.
