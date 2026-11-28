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
