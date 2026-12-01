# قرارداد پیشنهادی فیلد Location — P07

## دامنه و نتیجهٔ ممیزی

این یادداشت بر مبنای `origin/main` در `5cefb8f77a482d09f8bada4d1a2aea17c6831037` تهیه شده است. هدف آن تعیین شکاف لازم برای ذخیرهٔ Location در field و row است؛ این سند پیاده‌سازی persistence، سرویس نقشه یا geocoding نیست.

در Flutter، `frontend/appflowy_flutter/lib/plugins/database/domain/location.dart` یک value object محلی برای address اختیاری و جفت مختصات دارد؛ اعتبارسنجی بازه و JSON round-trip دارد، اما قرارداد سلول دیتابیس نیست. parser لینک نقشه نیز Location تایپ‌شده را تنها از مختصات صریح استخراج می‌کند.

قرارداد فعلی دیتابیس مانع افزودن امن نوع فقط در این checkout است:

- `frontend/rust-lib/flowy-database2/src/entities/field_entities.rs`، `FieldPB` را با `id`, `name`, `icon`, `field_type`, `is_primary` و `type_option_data` می‌سازد. `FieldType` محلی wire valueهای ۰ تا ۱۴ را دارد؛ تست قرارداد این مقادیر را تثبیت کرده است.
- `frontend/rust-lib/flowy-database2/src/entities/macros.rs` هر مقدار ناشناختهٔ `FieldType` را به `RichText` تبدیل می‌کند. پس `15 = Location` فقط در یک کلاینت می‌تواند تعریف تازه را به متن تعبیر کند؛ استفاده از fallback فعلی برای سازگاری Location ایمن نیست.
- `frontend/rust-lib/flowy-database2/src/entities/cell_entities.rs` سلول را با `field_id`, `row_id`, بایت‌های `data` و نوع اختیاری حمل می‌کند. `CellProtobufBlob` در `services/cell/type_cell_data.rs` فقط ظرف بایت‌های opaque است؛ decode/encode و اعمال changeset باید از handler متناظر نوع عبور کند. Flutter نیز در `application/cell/cell_controller_builder.dart` برای هر نوع، loader و persistence متناظر انتخاب می‌کند.
- `frontend/rust-lib/Cargo.toml` و `Cargo.lock`، `collab-database` را روی AppFlowy-Collab revision `4dfccef` pin کرده‌اند. در این checkout برای Location، `FieldType`، type option، cell codec/changeset یا قرارداد migration در Collab/Rust/Flutter وجود ندارد.

## قرارداد لازم پیش از پیاده‌سازی

1. **مدل مشترک و wire format:** AppFlowy-Collab باید یک نوع Location پایدار برای field و cell تعریف کند. پیشنهاد مفهومی cell payload: `address` اختیاری و `latitude`/`longitude` با هم اختیاری؛ اگر مختصات حاضرند هر دو finite و در بازهٔ جغرافیایی باشند. شماره و presence فیلدهای protobuf، تغییرات schema و نسخهٔ Collab باید upstream تعیین و تثبیت شوند؛ این سند شمارهٔ wire field جعل نمی‌کند.
2. **FieldType و سازگاری:** مقدارهای ۰ تا ۱۴ بدون تغییر بمانند و هیچ کلاینتی پیش از هماهنگی upstream مقدار تازه منتشر نکند. کلاینت قدیمی اکنون مقدار ناشناخته را `RichText` می‌خواند؛ بنابراین ساخت یا نوشتن Location باید تا ارائهٔ قرارداد capability/version، رفتار صریح unsupported، یا راهکار توافق‌شدهٔ سازگاری کلاینت‌های قدیمی متوقف بماند. fallback به متن نباید دادهٔ باینری Location را بازنویسی کند.
3. **مسیر row و API:** Collab/Rust باید type option پیش‌فرض/codec، decode و encode cell، changeset معتبر، خواندن `CellPB` و اعلان تغییر را برای Location تعریف کند. API موجود `CellPB.data` فقط بایت opaque است و changeset عمومی به‌صورت رشته به handler فعلی نوع می‌رسد؛ وجود این ظرف‌ها به‌تنهایی پشتیبانی Location نیست. Flutter باید generated protobuf، mapping نوع، loader/controller/editor و ذخیرهٔ changeset را به همین قرارداد وصل کند.
4. **رفتارهای وابسته:** Rust باید برای Location رفتار مشخص filter/sort/group، import/export و تبدیل نوع را تعیین کند؛ تا آن زمان این قابلیت‌ها برای Location پشتیبانی‌شده محسوب نمی‌شوند. تغییر نوع URL موجود به Location نباید خودکار باشد، چون URL الزاماً مختصات یا آدرس ساختاریافته ندارد.
5. **مهاجرت و rollback:** مهاجرت آینده باید field تازه با ID یکتا بسازد؛ ID فیلدهای موجود و دادهٔ سلول‌هایشان ثابت بماند. هیچ URL یا row موجودی بدون انتخاب و تبدیل صریح کاربر بازنویسی نشود. سلول Location تازه می‌تواند خالی باشد. rollback باید payload ناشناخته را حذف یا به متن تبدیل نکند. قبل از فعال‌سازی نوشتن، خواندن/نوشتن کلاینت قدیمی و backup/rollback با upstream آزمایش شود.
6. **دسترسی، privacy و offline:** عملیات باید همان view/row authorization، قفل و مسیر sync ذخیرهٔ دیتابیس را رعایت کند. آدرس و مختصات کاربر از خود فیلد به سرویس بیرونی فرستاده نشوند؛ هیچ provider، کلید client یا geocoding در این کار تعریف نمی‌شود. تضمین offline تنها پس از تأیید persistence/sync محلی Collab قابل ادعا است.
7. **رابط کاربری:** در مرحلهٔ UI، همهٔ عنوان‌ها، خطاها و حالت‌های خالی باید fa/en داشته باشند؛ جهت RTL، design tokenهای semantic، دسترس‌پذیری و مجوز خواندن/نوشتن view حفظ شوند. این commit برچسب یا UI اضافه نمی‌کند.

## گام بعد

از upstream مالک Collab درخواست قرارداد رسمی schema/API، شناسهٔ نوع و سیاست سازگاری کلاینت قدیمی شود. پس از تثبیت آن، نخست تست قرارداد serialization و round-trip Rust/Flutter برای field و row اضافه شود؛ سپس پیاده‌سازی حداقلی بدون تبدیل دادهٔ قدیمی. تا آن زمان P07.01، persistence، Map view، QA، Cloud و مهاجرت باز می‌مانند.

این ممیزی هیچ ردیف دیتابیس یا ID ردیف/فیلدی را تغییر نداده است؛ «ردیف ۱۷۴» در گزارش پروژه، ردیف inventory با عنوان Map view است.
