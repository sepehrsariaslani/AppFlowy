# قرارداد query برای Formula و Rollup (P05)

وضعیت: تحلیل و قرارداد پیشنهادی؛ هنوز پیاده‌سازی یا مهاجرت نشده است.

## وضعیت فعلی که از کد تأیید شد

- `FieldType.canCreateFilter` مقدار `RichText` را مجاز می‌داند و `FilterEditorBloc._createDefaultFilter` برای آن `TextFilterPB` می‌سازد. Rust نیز `FieldType::RichText` را به `TextFilterPB` تبدیل می‌کند.
- `FieldType.canCreateSort` نیز `RichText` را می‌پذیرد. Sort در Rust handler نوع فیلد را روی `row.cells[sort.field_id]` اجرا می‌کند.
- مقدار Formula/Rollup از metadata و evaluator محاسبه می‌شود؛ cell backing همچنان RichText است و خروجی typed در query layer قرار نمی‌گیرد.
- بنابراین فیلتر یا sort موجود روی فیلد محاسباتی ممکن است متن backing را بسنجد، نه مقدار قابل‌مشاهدهٔ Formula/Rollup. guardهای renderer جلوی این مسیر را نمی‌گیرند. فقط مخفی‌کردن فیلد از picker نیز query ذخیره‌شده را اصلاح نمی‌کند.

## قرارداد لازم پیش از فعال‌سازی

1. query باید metadata و dependency plan همان snapshot را بخواند و مقدار typed محاسباتی را از field ID پایدار بسازد؛ هیچ‌وقت از cell backing به‌عنوان fallback استفاده نکند.
2. محاسبه پیش از filter، sort، group، footer/aggregate و pagination انجام شود. نتیجهٔ page باید با revision داده، metadata و dependencyهای Relation هم‌خوان باشد؛ صفحه‌بندی صرفاً سمت Flutter پس از دریافت بخشی از ردیف‌ها parity ندارد.
3. نوع خروجی Formula/Rollup باید حفظ شود: null/empty، Boolean، Number، Text/RichText، Date/DateRange و List. مقایسه و sort بر اساس نوع واقعی و همان قواعد evaluator باشد، نه تبدیل پیش‌فرض به String.
4. Rollup باید Relation، view مقصد، property مقصد، rowهای مرتبط و cellهای آن‌ها را با مجوز read فعلی resolve کند. نبود دسترسی، metadata نامعتبر یا dependency ناقص باید fail-closed باشد و backing خام را وارد نتیجه نکند.
5. تغییر cell مقصد، relation، metadata یا schema باید query cache و صفحه‌بندی را invalidate کند. نسل قدیمی query نباید پس از تغییر relation یا فرمول نتیجهٔ قبلی را دوباره اعمال کند.
6. filter/sortهای قدیمی که به field ID محاسباتی اشاره دارند حفظ شوند؛ تا وقتی evaluator query آماده نشده، آن‌ها نباید بی‌صدا روی backing اعمال یا حذف شوند. مهاجرت باید جداگانه plan و rollback دقیق داشته باشد.

## Eligibility و نوع خروجی

- eligibility فقط وقتی برقرار است که metadata نسخهٔ شناخته‌شده و کامل باشد، ID فیلد در تعریف جاری view وجود داشته باشد، expression قابل parse باشد، همهٔ dependencyها resolve شوند و cycle نداشته باشند. Rollup نیز باید Relation، target و aggregation معتبر و قابل‌خواندن داشته باشد.
- evaluator فعلی خروجی را به‌صورت `Object?` برمی‌گرداند و static output type برای Formula تعریف نمی‌کند. typed query به type-check/inference نیاز دارد؛ branchهایی که خروجی ناسازگار دارند نباید با coercion خام به String یا RichText پذیرفته شوند.
- map عملگر اولیه باید صریح باشد و از conditionهای فعلی Rust استفاده کند: Number با `Equal`, `NotEqual`, `GreaterThan`, `LessThan`, `GreaterThanOrEqualTo`, `LessThanOrEqualTo`, `NumberIsEmpty`, `NumberIsNotEmpty`؛ Boolean با `IsChecked`/`IsUnChecked`؛ Text با `TextIs`, `TextIsNot`, `TextContains`, `TextDoesNotContain`, `TextStartsWith`, `TextEndsWith`, `TextIsEmpty`, `TextIsNotEmpty`؛ Date با conditionهای `DateStarts*`.
- DateRange، List/Page و FormulaRichText تا تعیین semantics typed و comparator، eligible نیستند؛ `DateEnds*` فقط در صورت مدل‌کردن خروجی دارای end date اضافه می‌شود. فهرست را نباید به رشتهٔ comma-separated تبدیل کرد و با TextFilter سنجید. Null فقط با empty/not-empty condition صریح و پشتیبانی‌شده در آن نوع قابل‌فیلتر است؛ false یا صفر نباید با null یکی شود. پشتیبانی‌نشدن یک type باید فیلد را از query eligibility خارج کند.
- Formulaهای invalid، دارای field ID حذف‌شده، دارای cycle یا type نامعلوم eligible نیستند. نسخهٔ metadata ناشناخته/خراب باید تمام RichTextهای view را در مسیر query هم محافظت کند؛ مقدار backing هرگز جایگزین نتیجهٔ نامعلوم نمی‌شود.
- Interim پیشنهادی تا آماده‌شدن evaluator: فیلد computed در pickerهای Text filter و Text sort عرضه نشود. در metadata خراب که computed IDها معلوم نیستند، همهٔ RichTextها از pickerهای Text کنار گذاشته شوند. این فقط جلوی query جدید را می‌گیرد؛ query ذخیره‌شده همچنان نیازمند fail-closed در query engine است و با تغییر UI حل نمی‌شود. در این slice pickerها تغییر نکرده‌اند.

## وابستگی implementation به P04 و Rust

- P04.01 نیازمند snapshot/revision و ترتیب پایدار ردیف پیش از pagination است؛ computed filter/sort باید روی همان snapshot و پیش از slice صفحه اعمال شود. قرارداد مربوط: `database-view-pagination-contract.fa.md`.
- Rust query مسیر خواندن synchronous cell برای sort دارد و FilterPB با `FieldType` نوع cell را انتخاب می‌کند. Rollup هم برای resolve کردن Relation و cellهای دیتابیس دیگر نیازمند مرحلهٔ async permission-aware قبل از comparator است.
- implementation باید evaluator typed در Rust یا AST/versioned contract مشترک با parity اثبات‌شده بسازد؛ Dart evaluator فعلی به‌تنهایی در sort/filter Rust قابل فراخوانی نیست. cache key باید شامل view metadata revision، expression/dependency revision، row revision و relation-target revision باشد.
- تغییر target cell، Relation، field type، فرمول، دسترسی read یا metadata باید cache و query snapshot را invalidate کند. sort/filter/group/footer باید از یک provider و یک typed value snapshot استفاده کنند تا نتیجه‌ها با هم فرق نکنند.

## سازگاری Collab و کلاینت قدیمی

- قرارداد فعلی field/filter/sort، `FieldType.RichText` و cell payload متنی را می‌شناسد. metadata Formula/Rollup فعلی در Flutter view extra است و query engine native آن را تفسیر نمی‌کند.
- فعال‌سازی query محاسباتی به قرارداد versioned در Rust/Collab، type option و مسیر FFI نیاز دارد. قبل از نوشتن metadata یا query جدید باید معلوم شود کلاینت قدیمی آن را حفظ می‌کند یا هنگام save حذف/نادیده می‌گیرد.
- rollback باید query adapter را خاموش کند، درحالی‌که `field_id`، تعریف‌های Formula/Rollup، filter/sortهای قبلی و تمام cell payloadهای RichText را دست‌نخورده نگه می‌دارد.
- تا عبور از ماتریس کلاینت قدیمی، permission، dependency invalidation، query pagination و rollback، تغییر مدل یا مهاجرت داده فعال نمی‌شود.

## شواهد کد

- Flutter filter picker: `frontend/appflowy_flutter/lib/plugins/database/grid/application/filter/filter_editor_bloc.dart` و `frontend/appflowy_flutter/lib/util/field_type_extension.dart`.
- Flutter sort picker: `frontend/appflowy_flutter/lib/plugins/database/grid/application/sort/sort_editor_bloc.dart` و `frontend/appflowy_flutter/lib/util/field_type_extension.dart`.
- Rust filter adapter: `frontend/rust-lib/flowy-database2/src/services/filter/entities.rs`.
- Rust sort reads the stored row cell: `frontend/rust-lib/flowy-database2/src/services/sort/controller.rs`.
- Computed field protection and evaluation currently live in the Flutter database/formula path; see `DatabaseController.shouldProtectRichTextField` and `FormulaDependencyPlan`.

## نتیجه

این سند blocker اجرایی query را دقیق می‌کند؛ خودش query یا data migration را فعال نمی‌کند. گام بعد باید در مالکیت native Rust/Collab انجام شود و هم‌زمان با AppFlowy main هماهنگ شود تا با query، pagination و تغییرات Chart تداخل نکند.
