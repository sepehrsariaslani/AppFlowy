# قرارداد صفحه‌بندی Gallery/List

## وضعیت فعلی

Gallery و List فقط تعداد کارت‌های ساخته‌شده در Flutter را محدود می‌کنند. `GalleryPage._replaceGroups` نتیجهٔ کامل `DatabaseController._loadGroups` را می‌گیرد؛ درخواست `DatabaseEventGetGroups(DatabaseViewIdPB)` به `DatabaseEditor::load_groups` و `ViewEditor::v_load_groups` می‌رسد و `GroupPB::from(GroupData)` تمام `GroupData.rows` را در پاسخ می‌گذارد. در آغاز، `GroupController::load_group_data` همهٔ row orderها را می‌خواند، فیلتر view را اجرا می‌کند و همهٔ ردیف‌ها را در گروه‌ها materialize می‌کند.

پس از بارگیری، تغییرات ردیف با `GroupRowsNotificationPB` جداگانه می‌آیند. این اعلان‌ها index مطلق دارند و `GroupController` سمت Dart آن‌ها را در لیست کامل گروه درج/حذف می‌کند. callbackهای گروه در `DatabaseController` نیز `GroupPB` کامل می‌فرستند. یک endpoint صفحه بدون تغییر مسیر initial load همچنان انتقال اول را نامحدود می‌گذارد؛ جایگزین‌کردن فهرست کامل با صفحه هم index اعلان‌ها را نسبت به cache ناقص نامعتبر می‌کند.

گام Rust-only به‌صورت additive پیاده شد: `GetGroupSummaries` فقط metadata/count/revision می‌دهد و `GetGroupRowsPage` صفحهٔ حداکثر ۵۰تایی می‌دهد. `GetGroups` و اعلان‌های فعلی تغییر نکرده‌اند. revision یک token فرایندی از epoch یکتای group data و شمارندهٔ تغییرات عضویت/ترتیب است؛ با ایجاد مجدد controller epoch تازه می‌گیرد و با add/remove/insert ردیف تغییر می‌کند. صفحه revision را پیش از خواندن و پس از گرفتن RowMeta زنده بررسی می‌کند و در صورت تغییر `is_stale=true` و بدون ردیف برمی‌گرداند. این token پایدارسازی‌شده یا مجوز نیست و فقط برای عمر همان view editor اعتبار دارد. این endpointها هنوز به Flutter وصل نشده‌اند؛ بنابراین رفتار فعلی Gallery/List همچنان `GetGroups` کامل است.

## قرارداد API Rust و گام اتصال Flutter

API فعلی `GetGroups` برای consumerهای موجود دست‌نخورده مانده تا Board و دیگر مصرف‌کنندگان همان لیست کامل و اعلان‌ها را دریافت کنند. مسیر additive برای Gallery/List این قرارداد را دارد:

1. `GetGroupSummaries(view_id)` پاسخ مرتب گروه‌ها را با `group_id`, `field_id`, `is_default`, `is_visible`, `row_count` و `revision` می‌دهد؛ `rows` در summary وجود ندارد.
2. `GetGroupRowsPage(view_id, group_id, offset, limit, revision)` فقط metadata زندهٔ ردیف‌های صفحه را در ترتیب فعلی گروه می‌دهد. سرور `limit` را به 50 محدود می‌کند و پاسخ `group_id`, `offset`, `limit`, `rows`, `row_count`, `revision`, `has_more`, `is_stale` دارد.
3. هر تغییر مؤثر بر عضویت یا ترتیب گروه revision آن را تغییر می‌دهد؛ تغییر فیلتر یا group-by با بازسازی group data token تازه می‌گیرد. درخواست revision قدیمی با `is_stale=true` و بدون ردیف پاسخ می‌گیرد، نه این‌که صفحهٔ نامرتبط را بی‌صدا برگرداند.
4. Flutter فقط summaryها را ابتدا می‌گیرد و برای گروه بازشده صفحهٔ اول 24تایی را می‌خواند. «نمایش بیشتر» offset برابر تعداد ردیف‌های cacheشده می‌فرستد. پاسخ async با token نسل view/group بررسی می‌شود؛ صفحهٔ stale دور ریخته می‌شود. ردیف‌ها بر اساس ID dedupe و count از `row_count` گرفته می‌شود، نه طول cache.
5. هر اعلان گروه revision را جلو می‌برد و Flutter صفحه‌های آن گروه را invalid می‌کند و صفحهٔ اول را دوباره می‌گیرد. انتخاب‌ها با ID نگه داشته شوند؛ بازکردن/ویرایش ردیف همچنان از مسیرهای فعلی دسترسی و قفل عبور کند. هیچ کد UI نباید index اعلان قدیمی را روی لیست ناقص اعمال کند. اتصال Flutter و invalidation اعلان‌ها هنوز انجام نشده است.

## دامنه و محدودیت

این قرارداد انتقال `GroupPB.rows` از Rust به Flutter و cache رابط را محدود می‌کند. `GroupController` فعلی برای محاسبهٔ groupها همهٔ ردیف‌های view را در حافظهٔ Rust می‌گیرد؛ بنابراین endpoint صفحه در این معماری، I/O یا محاسبهٔ داخلی Rust را صفحه‌بندی نمی‌کند. صفحه‌بندی واقعی در سطح storage/query نیازمند تغییر جداگانه در `DatabaseViewOperation` و grouping/filter/sort query است.

گام کوچک Rust امن بود و انجام شد؛ مهاجرت end-to-end هنوز به‌خاطر full-list semantics مسیر initial و listenerها باز است. قدم بعد اتصال Flutter به endpointهای جدید و invalidation اعلان‌هاست. پس از جمع‌شدن کدنویسی P04، تست یکپارچهٔ Rust/Dart باید summary, ترتیب و پیوستگی صفحه‌ها، cap، revision، stale response، metadata زنده و race هم‌زمانی را بپوشاند؛ سپس `cargo test -p flowy-database2 --test main group_` و analyzer/build Flutter طبق برنامه اجرا شوند. QA دسترسی، قفل، Sync و گروه‌های بزرگ نیز پس از اتصال UI لازم است. Cloud همچنان در صف پایانی plan است و این API محلی آن را جلو نمی‌اندازد. تا آن زمان Load more فعلی فقط رندر را کم می‌کند و نباید صفحه‌بندی end-to-end تلقی شود.
