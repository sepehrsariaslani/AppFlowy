# قرارداد پیشنهادی صفحه‌بندی Gallery/List

## وضعیت فعلی

Gallery و List فقط تعداد کارت‌های ساخته‌شده در Flutter را محدود می‌کنند. `GalleryPage._replaceGroups` نتیجهٔ کامل `DatabaseController._loadGroups` را می‌گیرد؛ درخواست `DatabaseEventGetGroups(DatabaseViewIdPB)` به `DatabaseEditor::load_groups` و `ViewEditor::v_load_groups` می‌رسد و `GroupPB::from(GroupData)` تمام `GroupData.rows` را در پاسخ می‌گذارد. در آغاز، `GroupController::load_group_data` همهٔ row orderها را می‌خواند، فیلتر view را اجرا می‌کند و همهٔ ردیف‌ها را در گروه‌ها materialize می‌کند.

پس از بارگیری، تغییرات ردیف با `GroupRowsNotificationPB` جداگانه می‌آیند. این اعلان‌ها index مطلق دارند و `GroupController` سمت Dart آن‌ها را در لیست کامل گروه درج/حذف می‌کند. callbackهای گروه در `DatabaseController` نیز `GroupPB` کامل می‌فرستند. یک endpoint صفحه بدون تغییر مسیر initial load همچنان انتقال اول را نامحدود می‌گذارد؛ جایگزین‌کردن فهرست کامل با صفحه هم index اعلان‌ها را نسبت به cache ناقص نامعتبر می‌کند.

## قرارداد لازم پیش از پیاده‌سازی

API فعلی `GetGroups` برای consumerهای موجود باید دست‌نخورده بماند تا Board و دیگر مصرف‌کنندگان تا زمان مهاجرت، همان لیست کامل و اعلان‌ها را دریافت کنند. Gallery/List باید مسیر summary و page جدا داشته باشند:

1. `GetGroupSummaries(view_id)` پاسخ مرتب گروه‌ها را با `group_id`, `field_id`, `is_default`, `is_visible`, `row_count` و `revision` می‌دهد؛ `rows` در summary وجود ندارد.
2. `GetGroupRowsPage(view_id, group_id, offset, limit, revision)` فقط metadata ردیف‌های صفحه را در ترتیب فعلی گروه می‌دهد. سرور `limit` را به سقف ثابت (پیشنهاد: 50) محدود می‌کند و پاسخ `group_id`, `offset`, `limit`, `rows`, `row_count`, `revision`, `has_more` دارد.
3. هر تغییر مؤثر بر عضویت یا ترتیب گروه revision آن را افزایش می‌دهد؛ تغییر فیلتر، sort، group-by یا view reload نیز revision صفحه‌های درگیر را عوض می‌کند. درخواست revision قدیمی باید با پاسخ stale مشخص رد شود، نه این‌که صفحهٔ نامرتبط را بی‌صدا برگرداند.
4. Flutter فقط summaryها را ابتدا می‌گیرد و برای گروه بازشده صفحهٔ اول 24تایی را می‌خواند. «نمایش بیشتر» offset برابر تعداد ردیف‌های cacheشده می‌فرستد. پاسخ async با token نسل view/group بررسی می‌شود؛ صفحهٔ stale دور ریخته می‌شود. ردیف‌ها بر اساس ID dedupe و count از `row_count` گرفته می‌شود، نه طول cache.
5. هر اعلان گروه revision را جلو می‌برد و Flutter صفحه‌های آن گروه را invalid می‌کند و صفحهٔ اول را دوباره می‌گیرد. انتخاب‌ها با ID نگه داشته شوند؛ بازکردن/ویرایش ردیف همچنان از مسیرهای فعلی دسترسی و قفل عبور کند. هیچ کد UI نباید index اعلان قدیمی را روی لیست ناقص اعمال کند.

## دامنه و محدودیت

این قرارداد انتقال `GroupPB.rows` از Rust به Flutter و cache رابط را محدود می‌کند. `GroupController` فعلی برای محاسبهٔ groupها همهٔ ردیف‌های view را در حافظهٔ Rust می‌گیرد؛ بنابراین endpoint صفحه در این معماری، I/O یا محاسبهٔ داخلی Rust را صفحه‌بندی نمی‌کند. صفحه‌بندی واقعی در سطح storage/query نیازمند تغییر جداگانه در `DatabaseViewOperation` و grouping/filter/sort query است.

پیاده‌سازی امن در یک گام کوچک feasible نبود، چون هم initial response و هم live notification consumerها full-list semantics دارند. گام اول تغییر مدل/API و تست یکپارچهٔ Rust/Dart برای summary, page, cap, revision و stale response است؛ بعد Gallery/List به cache revisionدار و invalidation مهاجرت کنند. سپس QA هم‌زمانی تغییر گروه، فیلتر/مرتب‌سازی، انتخاب چندردیفی، دسترسی، Sync و گروه‌های بزرگ انجام شود. تا پایان این مهاجرت، Load more فقط رندر را کم می‌کند و نباید صفحه‌بندی backend نامیده شود.
