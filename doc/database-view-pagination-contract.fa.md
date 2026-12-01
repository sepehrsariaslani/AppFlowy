# قرارداد صفحه‌بندی Gallery/List

## وضعیت فعلی

پیش از اتصال Flutter، Gallery و List فقط تعداد کارت‌های ساخته‌شده در Flutter را محدود می‌کردند. `GalleryPage._replaceGroups` نتیجهٔ کامل `DatabaseController._loadGroups` را می‌گرفت؛ درخواست `DatabaseEventGetGroups(DatabaseViewIdPB)` به `DatabaseEditor::load_groups` و `ViewEditor::v_load_groups` می‌رسید و `GroupPB::from(GroupData)` تمام `GroupData.rows` را در پاسخ می‌گذاشت. در آغاز، `GroupController::load_group_data` همهٔ row orderها را می‌خواند، فیلتر view را اجرا می‌کند و همهٔ ردیف‌ها را در گروه‌ها materialize می‌کند. اکنون Gallery/List از مسیر summary/page استفاده می‌کنند، اما مسیر open خود `DatabasePB.rows` را هنوز کامل می‌گیرد.

در مسیر قدیمی، تغییرات ردیف با `GroupRowsNotificationPB` جداگانه می‌آیند. این اعلان‌ها index مطلق دارند و `GroupController` سمت Dart آن‌ها را در لیست کامل گروه درج/حذف می‌کند؛ callbackهای گروه در `DatabaseController` نیز `GroupPB` کامل می‌فرستند. این مسیر برای consumerهای legacy حفظ شده است. Gallery/List دیگر index اعلان را روی cache صفحه‌ای اعمال نمی‌کنند و برای گروه از `SingleGroupListener` فقط جهت invalidation استفاده می‌کنند.

گام Rust به‌صورت additive پیاده شد: `GetGroupSummaries` فقط metadata/count/revision می‌دهد و `GetGroupRowsPage` صفحهٔ حداکثر ۵۰تایی می‌دهد. در گام Flutter، Gallery/List اکنون summary می‌گیرند و صفحهٔ ۲۴تایی را با `GetGroupRowsPage` می‌خوانند؛ `GetGroups` برای consumerهای دیگر بدون تغییر مانده است. revision یک token فرایندی از epoch یکتای group data و شمارندهٔ تغییرات عضویت/ترتیب است؛ با ایجاد مجدد controller epoch تازه می‌گیرد و با add/remove/insert ردیف تغییر می‌کند. صفحه revision را پیش از خواندن و پس از گرفتن RowMeta زنده بررسی می‌کند و در صورت تغییر `is_stale=true` و بدون ردیف برمی‌گرداند. Flutter revision و token درخواست هر گروه را پیش از اعمال پاسخ بررسی می‌کند، صفحه‌ها را با ID یکتا ادغام می‌کند و پاسخ stale را دور می‌اندازد.

Gallery/List اعلان `GroupRowsNotificationPB` را روی هر گروه فقط به‌عنوان invalidation در نظر می‌گیرند؛ indexهای اعلان روی cache ناقص اعمال نمی‌شوند. تغییر ساختار گروه نیز summaryها را دوباره می‌خواند. خطای summary یا page در UI پیام ترجمه‌شده و retry دارد. token revision پایدارسازی‌شده یا مجوز نیست و فقط برای عمر همان view editor اعتبار دارد.

## قرارداد API Rust و گام اتصال Flutter

API فعلی `GetGroups` برای consumerهای موجود دست‌نخورده مانده تا Board و دیگر مصرف‌کنندگان همان لیست کامل و اعلان‌ها را دریافت کنند. مسیر additive برای Gallery/List این قرارداد را دارد:

1. `GetGroupSummaries(view_id)` پاسخ مرتب گروه‌ها را با `group_id`, `field_id`, `is_default`, `is_visible`, `row_count` و `revision` می‌دهد؛ `rows` در summary وجود ندارد.
2. `GetGroupRowsPage(view_id, group_id, offset, limit, revision)` فقط metadata زندهٔ ردیف‌های صفحه را در ترتیب فعلی گروه می‌دهد. سرور `limit` را به 50 محدود می‌کند و پاسخ `group_id`, `offset`, `limit`, `rows`, `row_count`, `revision`, `has_more`, `is_stale` دارد.
3. هر تغییر مؤثر بر عضویت یا ترتیب گروه revision آن را تغییر می‌دهد؛ تغییر فیلتر یا group-by با بازسازی group data token تازه می‌گیرد. درخواست revision قدیمی با `is_stale=true` و بدون ردیف پاسخ می‌گیرد، نه این‌که صفحهٔ نامرتبط را بی‌صدا برگرداند.
4. Flutter فقط summaryها را ابتدا می‌گیرد و برای گروه بازشده صفحهٔ اول 24تایی را می‌خواند. «نمایش بیشتر» offset برابر تعداد ردیف‌های cacheشده می‌فرستد. پاسخ async با token نسل view/group بررسی می‌شود؛ صفحهٔ stale دور ریخته می‌شود. ردیف‌ها بر اساس ID dedupe و count از `row_count` گرفته می‌شود، نه طول cache.
5. هر اعلان گروه باعث invalidation cache همان گروه می‌شود؛ Flutter summary تازه می‌گیرد و صفحهٔ اول را با revision تازه دوباره بارگیری می‌کند. پاسخ‌های async با نسل view/group و revision بررسی می‌شوند. انتخاب‌ها با ID نگه داشته می‌شوند؛ بازکردن/ویرایش ردیف از مسیرهای فعلی دسترسی و قفل عبور می‌کند. هیچ کد UI index اعلان قدیمی را روی لیست ناقص اعمال نمی‌کند. اتصال اولیه و invalidation سمت Flutter پیاده شده‌اند؛ QA مسابقهٔ اعلان هم‌زمان، مجوز و sync هنوز انجام نشده است.

## دامنه و محدودیت

این قرارداد انتقال `GroupPB.rows` از Rust به Flutter و cache رابط را محدود می‌کند. همچنین `DatabasePB.rows` و `GridBloc.rowCache` هنوز همهٔ ردیف‌های view را در مسیر open می‌گیرند؛ پس Gallery/List دیگر payload کامل `GroupPB.rows` را تکرار نمی‌کنند، اما کل انتقال دادهٔ دیتابیس هنوز صفحه‌بندی نشده است. `GroupController` فعلی برای محاسبهٔ groupها همهٔ ردیف‌های view را در حافظهٔ Rust می‌گیرد؛ بنابراین endpoint صفحه در این معماری، I/O یا محاسبهٔ داخلی Rust را صفحه‌بندی نمی‌کند. صفحه‌بندی واقعی در سطح storage/query نیازمند تغییر جداگانه در `DatabaseViewOperation` و grouping/filter/sort query است.

گام امن اتصال Flutter انجام شده، اما این کار صفحه‌بندی کامل storage نیست و تا build تولید wrapperهای Dart و اجرای تست‌ها تأیید اجرایی نشده است. پس از جمع‌شدن کدنویسی P04، تست یکپارچهٔ Rust/Dart باید summary، ترتیب و پیوستگی صفحه‌ها، سقف، revision، stale response، metadata زنده و race هم‌زمانی را بپوشاند؛ سپس `cargo test -p flowy-database2 --test main group_` و analyzer/build Flutter طبق برنامه اجرا شوند. QA دسترسی، قفل، Sync و گروه‌های بزرگ نیز باز است. Cloud همچنان در صف پایانی plan است و این API محلی آن را جلو نمی‌اندازد. «نمایش بیشتر» اکنون برای گروه‌های Gallery/List صفحهٔ بعد را از Rust می‌گیرد؛ لیست خارج از گروه هنوز از مسیر موجود Grid می‌آید.
