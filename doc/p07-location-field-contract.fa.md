# قرارداد پیشنهادی فیلد Location — P07

## دامنه و نتیجهٔ ممیزی

این یادداشت در `origin/main` فعلی، commit `7f4d0d1c02e8ce43eead3ff6e67f41f211b27443` بازبینی شد. قرارداد اولیه روی `80dfcbe` نوشته شده بود؛ در مبنای تازه pin محلی و وضعیت upstream دوباره بررسی شدند و همان نتیجه برقرار است. هدف تعیین شکاف لازم برای ذخیرهٔ Location در field و row است؛ این سند پیاده‌سازی persistence، سرویس نقشه یا geocoding نیست.

در Flutter، `frontend/appflowy_flutter/lib/plugins/database/domain/location.dart` یک value object محلی برای address اختیاری و جفت مختصات دارد؛ اعتبارسنجی بازه و JSON round-trip دارد، اما قرارداد سلول دیتابیس نیست. parser لینک نقشه نیز Location تایپ‌شده را تنها از مختصات صریح استخراج می‌کند.

## وضعیت نمونهٔ app-level در شاخهٔ مستقل — ۲ دسامبر ۲۰۲۶

در ادامهٔ P07، یک نمونهٔ محلی Map روی مدل فعلی اضافه شده است: فیلد Place در Rust/Collab همچنان `FieldType.URL` است؛ `Location` به URL استاندارد OSM برای مقدار cell تبدیل می‌شود و در `URLCellDataPB.content` موجود ذخیره می‌گردد. `ViewPB.extra` فقط شناسهٔ property انتخابی Map را نگه می‌دارد. مسیر Map از API معمول `FieldBackendService` و `CellBackendService` و guard مجوز/قفل استفاده می‌کند؛ `FieldType`, Collab pin, cell bytes و دادهٔ موجود تغییر نکرده‌اند.

این adapter پروتکل Location نیست و persistence بومی/مستقل از URL محسوب نمی‌شود. کلاینت قدیمی Place را لینک URL می‌بیند؛ کلاینت جدید فقط URL قابل‌تشخیص را به‌عنوان Place می‌خواند. نشانی تنها ذخیره می‌شود و مختصات ساختگی/geocode نمی‌شود. این راه‌حل UI را برای نمونهٔ محدود فعال می‌کند، اما نیاز به schema/codec مشترک، capability/version gate و migration در بخش «قرارداد لازم پیش از پیاده‌سازی» را رفع نمی‌کند. جزئیات renderer، tile, privacy و QA در [گزارش P07 Map](p07-map-parity-design.fa.md) است.

قرارداد فعلی دیتابیس مانع افزودن امن نوع فقط در این checkout است:

- `frontend/rust-lib/flowy-database2/src/entities/field_entities.rs`، `FieldPB` را با `id`, `name`, `icon`, `field_type`, `is_primary` و `type_option_data` می‌سازد. `FieldType` محلی wire valueهای ۰ تا ۱۴ را دارد؛ تست قرارداد این مقادیر را تثبیت کرده است.
- `frontend/rust-lib/flowy-database2/src/entities/macros.rs` هر مقدار ناشناختهٔ `FieldType` را به `RichText` تبدیل می‌کند. پس `15 = Location` فقط در یک کلاینت می‌تواند تعریف تازه را به متن تعبیر کند؛ استفاده از fallback فعلی برای سازگاری Location ایمن نیست.
- `frontend/rust-lib/flowy-database2/src/entities/cell_entities.rs` سلول را با `field_id`, `row_id`, بایت‌های `data` و نوع اختیاری حمل می‌کند. `CellProtobufBlob` در `services/cell/type_cell_data.rs` فقط ظرف بایت‌های opaque است؛ decode/encode و اعمال changeset باید از handler متناظر نوع عبور کند. Flutter نیز در `application/cell/cell_controller_builder.dart` برای هر نوع، loader و persistence متناظر انتخاب می‌کند.
- `frontend/rust-lib/Cargo.toml` و `Cargo.lock`، هشت crate از AppFlowy-Collab از جمله `collab-database 0.2.0` را همگی روی revision `4dfccef` (`4dfccefb9e4fd35240107b93fb4b5966295b452e`) pin کرده‌اند. در مبنای `7f4d0d1` نیز برای Location، `FieldType`، type option، cell codec/changeset یا قرارداد migration در Collab/Rust/Flutter وجود ندارد. این بررسی از pinهای manifest/lock و نوک شاخه‌های upstream در ۲ دسامبر ۲۰۲۶ استفاده کرد؛ hashهای upstream همان `be5aa89` و `7144295` باقی مانده‌اند.

## ارزیابی ارتقای dependency

در snapshot بررسی‌شده، upstream `main` روی `be5aa89b4aeafd4e7159e92b86784c02caaa85ce` و branch `release/0.3.0` روی `7144295bd2ee4cfcbea93b38c91c204280a95c0a` است. هر دو **drop-in replacement سازگار برای Location نیستند**:

- هر دو snapshot، workspace چند crate را به عضو یکپارچهٔ `collab` تغییر داده‌اند؛ `collab-database` دیگر عضو/بستهٔ جداگانه نیست. AppFlowy در 80dfcbe به `collab`, `collab-database`, `collab-entity`, `collab-document`, `collab-folder`, `collab-importer`, `collab-plugins` و `collab-user` با نام‌های قدیمی وابسته است. اسکریپت `scripts/tool/update_collab_rev.sh` نیز همهٔ pinها را با هم به یک revision می‌برد؛ تعویض فقط یک dependency ممکن نیست.
- هر دو snapshot `FieldType` را تا ۱۶ گسترش داده‌اند: `Person=15` و `Rollup=16`، و type-option reader/writer برای این دو دارند؛ `Location` در enum یا این handlerها نیست. AppFlowy 80dfcbe و pin قدیمی `4dfccef` فقط ۰–۱۴ را می‌شناسند؛ Rust محلی هر مقدار دیگر را به `RichText` fallback می‌کند. تغییر revision تنها می‌تواند Person/Rollup را برای این کلاینت به نوع متن اشتباه تعبیر کند؛ مقدار ۱۵ برای Location آزاد نیست.
- upstream pin قدیمی `yrs 0.21.3` را در release شاخهٔ `0.3.0` به `0.24` و در main به `0.25` تغییر داده و APIهای Collab/database را ادغام کرده است. Rust 1.85 محلی با toolchain مورد نیاز upstream هم‌راستاست، اما این به‌تنهایی سازگاری API/CRDT را ثابت نمی‌کند.

**نتیجه:** تا زمان ممیزی، نه `main` در `be5aa89` و نه `release/0.3.0` در `7144295` برای Location قابل استفاده‌اند و هیچ نسخهٔ drop-in Location پیدا نشد. pinها و lockfile عمداً تغییر نمی‌کنند. حتی مهاجرت کامل به ساختار crate جدید، به‌تنهایی مدل Location اضافه نمی‌کند؛ باید ابتدا قرارداد Location در upstream پذیرفته شود، سپس یک ارتقای یکپارچه و جداگانه با code migration و آزمون‌های سازگاری انجام شود.

منابع upstream برای تکرار ممیزی: [FieldType در main `be5aa89`](https://github.com/AppFlowy-IO/AppFlowy-Collab/blob/be5aa89b4aeafd4e7159e92b86784c02caaa85ce/collab/src/database/entity.rs)، [FieldType در release `7144295`](https://github.com/AppFlowy-IO/AppFlowy-Collab/blob/7144295bd2ee4cfcbea93b38c91c204280a95c0a/collab/src/database/entity.rs)، [type-option reader/writer](https://github.com/AppFlowy-IO/AppFlowy-Collab/blob/be5aa89b4aeafd4e7159e92b86784c02caaa85ce/collab/src/database/fields/type_option/mod.rs) و [workspace manifest](https://github.com/AppFlowy-IO/AppFlowy-Collab/blob/be5aa89b4aeafd4e7159e92b86784c02caaa85ce/Cargo.toml).

## قرارداد لازم پیش از پیاده‌سازی

1. **مدل مشترک و wire format:** AppFlowy-Collab باید یک نوع Location پایدار برای field و cell تعریف کند. پیشنهاد مفهومی cell payload: `address` اختیاری و `latitude`/`longitude` با هم اختیاری؛ اگر مختصات حاضرند هر دو finite و در بازهٔ جغرافیایی باشند. شماره و presence فیلدهای protobuf، تغییرات schema و نسخهٔ Collab باید upstream تعیین و تثبیت شوند؛ این سند شمارهٔ wire field جعل نمی‌کند.
2. **FieldType و سازگاری:** مقدارهای ۰ تا ۱۴ بدون تغییر بمانند و هیچ کلاینتی پیش از هماهنگی upstream مقدار تازه منتشر نکند. کلاینت قدیمی اکنون مقدار ناشناخته را `RichText` می‌خواند؛ بنابراین ساخت یا نوشتن Location باید تا ارائهٔ قرارداد capability/version، رفتار صریح unsupported، یا راهکار توافق‌شدهٔ سازگاری کلاینت‌های قدیمی متوقف بماند. fallback به متن نباید دادهٔ باینری Location را بازنویسی کند.
3. **مسیر row و API:** Collab/Rust باید type option پیش‌فرض/codec، decode و encode cell، changeset معتبر، خواندن `CellPB` و اعلان تغییر را برای Location تعریف کند. API موجود `CellPB.data` فقط بایت opaque است و changeset عمومی به‌صورت رشته به handler فعلی نوع می‌رسد؛ وجود این ظرف‌ها به‌تنهایی پشتیبانی Location نیست. Flutter باید generated protobuf، mapping نوع، loader/controller/editor و ذخیرهٔ changeset را به همین قرارداد وصل کند.
4. **رفتارهای وابسته:** Rust باید برای Location رفتار مشخص filter/sort/group، import/export و تبدیل نوع را تعیین کند؛ تا آن زمان این قابلیت‌ها برای Location پشتیبانی‌شده محسوب نمی‌شوند. تغییر نوع URL موجود به Location نباید خودکار باشد، چون URL الزاماً مختصات یا آدرس ساختاریافته ندارد.
5. **مهاجرت و rollback:** مهاجرت آینده باید field تازه با ID یکتا بسازد؛ ID فیلدهای موجود و دادهٔ سلول‌هایشان ثابت بماند. هیچ URL یا row موجودی بدون انتخاب و تبدیل صریح کاربر بازنویسی نشود. سلول Location تازه می‌تواند خالی باشد. rollback باید payload ناشناخته را حذف یا به متن تبدیل نکند. قبل از فعال‌سازی نوشتن، خواندن/نوشتن کلاینت قدیمی و backup/rollback با upstream آزمایش شود.
6. **دسترسی، privacy و offline:** عملیات باید همان view/row authorization، قفل و مسیر sync ذخیرهٔ دیتابیس را رعایت کند. آدرس و مختصات کاربر از خود فیلد به سرویس بیرونی فرستاده نشوند؛ هیچ provider، کلید client یا geocoding در این کار تعریف نمی‌شود. تضمین offline تنها پس از تأیید persistence/sync محلی Collab قابل ادعا است.
7. **رابط کاربری:** در مرحلهٔ UI، همهٔ عنوان‌ها، خطاها و حالت‌های خالی باید fa/en داشته باشند؛ RTL، هر دو پوستهٔ روشن/تیره، semantic design tokenها، دسترس‌پذیری و مجوز خواندن/نوشتن view حفظ شوند. این commit برچسب یا UI اضافه نمی‌کند.

## معیارهای پذیرش قرارداد و مهاجرت

تا وقتی همهٔ موارد زیر روشن و قابل‌آزمون نشده‌اند، ساخت/نوشتن FieldType از نوع Location نباید فعال شود:

1. upstream یک شناسهٔ پایدار Location تعیین کند که با ۰–۱۶ و typeهای آینده تعارض نداشته باشد؛ ۰–۱۴ و معنای تاریخی آن‌ها تغییر نکند. انتخاب شناسه فقط در این سند انجام نمی‌شود.
2. قرارداد versioned برای FieldType، type option، cell payload، changeset و اعلان sync مشخص باشد: address اختیاری؛ مختصات یا هر دو حاضر و finite/range-valid یا هر دو غایب؛ حضور/نبود مقدار و نسخهٔ schema بی‌ابهام؛ protobuf field numberها از upstream تثبیت شوند.
3. یک revision یکپارچه و قابل‌ساخت برای همهٔ crate/APIهای Collab انتخاب شود؛ migration نام crateهای ادغام‌شده، `yrs` و FFI/Flutter در همان تغییر بررسی شود. ارتقای `collab-database` تنها یا مخلوط‌کردن revisionها پذیرفته نیست.
4. Rust/Collab برای Field و Row مسیرهای type-option پیش‌فرض، decode/encode، changeset، cache/notification و رفتارهای unsupported را پیاده کند؛ Flutter generated API، enum mapping، cell loader/controller، ویرایش و save را به همان wire contract وصل کند.
5. کلاینت ناسازگار قبل از read/write فیلد جدید با capability/version gate متوقف یا read-only شود. نوع ناشناخته نباید به RichText تبدیل و روی cell نوشته شود؛ field/cell خام ناشناخته باید حفظ شود.
6. مهاجرت فقط additive باشد: Location با field ID تازه، cellهای جدید خالی و row IDهای موجود ثابت. هیچ URL/field/cell موجود خودکار parse، تبدیل، حذف یا بازنویسی نشود. تبدیل احتمالی فقط عمل صریح و قابل‌لغو کاربر روی کپی است؛ فیلد مبدأ و مقدار مبدأ می‌مانند.
7. rollback/downgrade با دادهٔ واقعی آزمایش شود: کلاینت قدیمی Location را ویرایش نکند؛ payload و metadata ناشناخته حفظ یا از backup بازیابی شوند؛ downgrade شناسه یا cell موجود را به RichText تبدیل نکند.
8. تست‌های پذیرش شامل golden serialization Rust/Flutter، round-trip close/reopen، create/update/clear، sync چندکلاینتی و offline/reconnect، ناشناخته‌خوانی، backup/rollback، حفظ digest داده و IDهای قدیمی، و ACL/cross-view denial باشد. تنها پس از این‌ها analyze/build و QA پلتفرم تأیید شوند.
9. در UI، همهٔ label/error/empty state در `fa` و `en`، RTL، light/dark، semantic design tokens و دسترسی view رعایت شوند؛ هیچ درخواست بیرونی یا کلید provider برای خواندن/نوشتن Location لازم نباشد.

## ماتریس سازگاری داده

| داده/نسخه | AppFlowy 80dfcbe با pin `4dfccef` | upstream main `be5aa89` / release `7144295` | تصمیم پذیرش/مهاجرت |
|---|---|---|---|
| FieldType و cellهای موجود ۰–۱۴ | مسیر فعلی شناخته‌شده | همان wire IDها حفظ شده‌اند | read/write و payload موجود باید byte/semantics-preserving بماند؛ مهاجرت آن‌ها ممنوع است. |
| URL موجود، FieldType=6 و cell متنی | URL cell موجود؛ parser نقشه فقط استخراج محلی از لینک صریح انجام می‌دهد | URL همچنان نوع موجود است | خودکار به Location تبدیل نشود. اگر بعداً کاربر صریحاً تبدیل کند، فیلد Location تازه با ID تازه ساخته شود و URL/سلول اصلی باقی بماند. |
| Person/Rollup با IDهای ۱۵/۱۶ در upstream جدید | نوع محلی ناشناخته و fallback به RichText؛ ممکن است نمایش/نوشتن نادرست شود | در main `be5aa89` و release `7144295` enum و type-option reader/writer دارند | تا migration کامل AppFlowy و rollout gate، این داده روی 80dfcbe باز/ویرایش نشود؛ IDهای ۱۵/۱۶ را Location ننامند. |
| FieldType ناشناختهٔ آینده (از جمله Location قبل از پشتیبانی) | fallback فعلی به RichText | در هر دو snapshot فقط typeهای شناخته‌شده handler دارند | fail closed یا read-only با حفظ payload خام؛ هرگز save از مسیر RichText. |
| Location جدید، پس از قرارداد و پیاده‌سازی کامل | اکنون پشتیبانی نمی‌شود | در هر دو snapshot پشتیبانی نمی‌شود | rollout فقط به کلاینت‌های capabilityدار؛ Field ID تازه و cellهای خالی؛ row ID، URLها و فیلدهای قدیمی بدون تغییر. |
| downgrade/rollback پس از وجود Location | کلاینت 80dfcbe نمی‌تواند آن را امن بخواند | فقط نسخه‌های دارای همان schema | downgrade با gate/backup؛ تا وقتی payload حفظ و edit کلاینت قدیمی مسدود نشده، rollback تأیید نیست. |

این ماتریس معیار rollout است، نه مجوز اجرای migration. در مبنای این کار هیچ field، row، cell یا IDای تغییر نکرد.

## گام بعد

از upstream مالک Collab درخواست قرارداد رسمی schema/API، شناسهٔ نوع و سیاست سازگاری کلاینت قدیمی شود. پس از تثبیت آن، نخست تست قرارداد serialization و round-trip Rust/Flutter برای field و row اضافه شود؛ سپس پیاده‌سازی حداقلی بدون تبدیل دادهٔ قدیمی. تا آن زمان P07.01، persistence، Map view، QA، Cloud و مهاجرت باز می‌مانند.

این ممیزی هیچ ردیف دیتابیس یا ID ردیف/فیلدی را تغییر نداده است؛ «ردیف ۱۷۴» در گزارش پروژه، ردیف inventory با عنوان Map view است.
