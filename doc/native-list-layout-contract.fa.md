# ممیزی قرارداد native List

تاریخ ممیزی: ۱ دسامبر ۲۰۲۶
پایه: `origin/main` در `43bd33b191a0afa62d96d10c72ddc7bdab190464`
ردیف موجودی: `List view`، شناسهٔ گروه `L`، سطر ۱۶۵ در `notion-feature-inventory-326.fa.csv`

## نتیجه

قرارداد فعلی برای ساخت native List کافی نیست. Flutter هنوز List را به‌عنوان نوع واقعی layout نمی‌فرستد؛ یک view با `ViewLayoutPB.Grid` می‌سازد و نوع List را با کلید `appFlowyDatabaseViewKindKey=list` در `ViewPB.extra` مشخص می‌کند. مسیرهای بازشدن و خواندن ردیف هم از Grid و endpointهای دیتابیس مشترک استفاده می‌کنند. افزودن renderer یا عوض‌کردن نام layout در Flutter به‌تنهایی native List ایجاد نمی‌کند و ذخیره‌سازی جدید را با Rust/Collab/Cloud ناسازگار می‌کند.

در این ممیزی کد Rust/Flutter، protobuf یا دادهٔ ذخیره‌شده تغییر نکرد. تغییر مستقل و امن در این پایه، ثبت همین شکاف قراردادی و gateهای لازم است.

## زنجیرهٔ فعلی

| لایه | قرارداد فعلی | مانع native List |
| --- | --- | --- |
| Flutter ساخت view | `application/tab_bar_bloc.dart`، `createListView`، `ViewLayoutPB.Grid` همراه `listDatabaseViewExtra()` | discriminator واقعی List به Rust فرستاده نمی‌شود. |
| تشخیص و renderer | `domain/database_view_kind.dart`، `isListDatabaseView` از `extra`; `grid_page.dart` و `mobile_grid_page.dart`، Grid controller/row API و GalleryPage مشترک با پرچم List | هویت List در metadata نمای Flutter است، نه `ViewPB.layout`. |
| enum پوشه | `flowy-folder/src/entities/view.rs`: `ViewLayoutPB` شامل Document=0, Grid=1, Board=2, Calendar=3, Chat=4 است؛ `is_database` و تبدیل‌های `From<ViewLayout>` و Cloud DTO نیز List ندارند. `flowy-folder/src/view_operation.rs` تبدیل protobuf به `collab_folder::ViewLayout` را محدود می‌کند. | لازم است نوع به‌صورت additive در protobuf، قرارداد Collab Folder و DTO ابری پشتیبانی شود. |
| enum دیتابیس/API | `flowy-database2/src/entities/setting_entities.rs`: `DatabaseLayoutPB` فقط Grid=0, Board=1, Calendar=2 دارد و تبدیلش به/از `collab_database::views::DatabaseLayout` exhaustive است. `DatabasePB`, `CreateDatabaseViewPayloadPB`, `DatabaseViewSettingPB` و layout settings همین enum را در API می‌گیرند/می‌دهند. | نوع List در API و مدل layout ذخیره‌شوندهٔ Collab Database وجود ندارد. |
| dispatch و lifecycle | `flowy-core/src/deps_resolve/folder_deps/mod.rs`, `folder_deps_database_impl.rs` و `full_indexed_data_provider.rs` handler، ساخت پیش‌فرض، linked-view/layout update و تشخیص CollabType را فقط برای Grid/Board/Calendar دیتابیس می‌شناسند. `flowy-database2/src/services/database_view/layout_deps.rs`, `view_editor.rs` و `services/database/util.rs` نیز تبدیل/تنظیمات layout را برای همین سه مورد دارند. | List باید از ساخت و بازشدن تا update، index و تنظیمات با semantics دیتابیس ثبت شود؛ صرف enum کافی نیست. |
| Flutter API | `domain/layout_service.dart` و `widgets/database_layout_ext.dart` فقط Grid/Board/Calendar را تبدیل می‌کنند. controller از `view.layout` برای ساخت `DatabaseLayoutPB` استفاده می‌کند. | تولید enum جدید بدون تبدیل‌ها و تفکیک List از Grid در controller و renderer کفایت نمی‌کند. |

## وابستگی و codegen

- `frontend/rust-lib/Cargo.lock`، `collab-folder` و `collab-database` را از AppFlowy-Collab با revision `4dfccef` pin می‌کند. تبدیل‌های exhaustive در این checkout هیچ variant دیگری از `ViewLayout` یا `DatabaseLayout` را نمی‌پذیرند؛ در این pin، upstream باید `collab_folder::ViewLayout::List` و `collab_database::views::DatabaseLayout::List` را اضافه کند.
- همان lockfile، `client-api` و `client-api-entity` را از AppFlowy-Cloud با revision `592f644` می‌گیرد. تبدیل `client_api::entity::workspace_dto::ViewLayout` در `flowy-folder/src/entities/view.rs` همهٔ مقادیر موجود را به‌طور exhaustive نگاشت می‌کند؛ DTO/API ابری و سرویس‌های مربوط به view هم باید List را بشناسند. سازگاری سرور مستقر باید جداگانه تأیید شود.
- `flowy-folder` و `flowy-database2`، schema protobuf را از enumهای Rust تولید می‌کنند. `flowy-ast/src/event_attrs.rs` مقدارهای صریح discriminant را می‌خواند، `flowy-codegen` فایل‌های proto را می‌سازد و build.rs این دو crate با feature `dart` تولید Dart را اجرا می‌کند. بنابراین enumهای محلی باید مقدار ثابت و تازهٔ append-only داشته باشند؛ مقدارهای فعلی نباید جابه‌جا شوند. پیشنهاد مقدار محلی `ViewLayoutPB::List = 5` و `DatabaseLayoutPB::List = 3` است، مشروط به هماهنگی همین شماره‌ها با قرارداد نسخه‌دار upstream/API. فایل‌های تولیدشدهٔ Rust/Dart را دستی ویرایش نکنید؛ codegen باید با تنظیمات و متغیرهای محیطی لازم اجرا شود.
- API مهم برای تغییر هماهنگ: `ViewPB.layout`; `CreateViewParams`; `DatabasePB.layout_type`; `CreateDatabaseViewPayloadPB.layout_type`; `DatabaseViewSettingPB.layout_type`; `DatabaseSettingChangesetPB.layout_type`; `LayoutSettingChangesetPB`; تبدیل‌های view/database layout؛ create/open/close handlerهای Folder؛ ساخت default/linked view و تغییر layout. قرارداد Cloud باید همان معنا را در DTO و persistence حمل کند.

## دامنهٔ لازم برای مرحلهٔ پیاده‌سازی

1. در AppFlowy-Collab، enumهای view/database را با variant List و رفتار lifecycle لازم اضافه کنید؛ در AppFlowy-Cloud DTO، endpoint و persistence را هماهنگ کنید و revisionهای سازگار و منتشرشده را مصرف کنید.
2. در این مخزن، enumهای protobuf را با مقدارهای تازهٔ append-only و تبدیل‌های دوطرفه گسترش دهید؛ `is_database`, Folder handler registration, create/open/close, default data, linked view, update-layout, full-text CollabType و import/publish مسیرها را مرور و پوشش دهید.
3. مسیرهای Database API، layout settings، field settings و template/default را با semantics مشخص برای List تکمیل کنید. اگر List از همان row/field Collab مدل استفاده می‌کند، این را در contract تست کنید؛ لازم نیست قالب row یا serialization سلول‌ها عوض شود. تا آن آزمون، تشابه داده را فرض نکنید.
4. protobuf و Dart را از pipeline رسمی regenerate کنید؛ Flutter conversion، controller، layout dispatch، desktop/mobile renderer، selector و نمایش metadata را به نوع واقعی List وصل کنید. تنظیمات و کلیدهای قدیمی `extra` همچنان خوانده شوند تا viewهای موجود قابل بازشدن باشند.
5. renderer جدید باید از semantic theme/design tokens موجود استفاده کند؛ هیچ رنگ/کامپوننت موازی hardcode نشود. fa/en، RTL/LTR، light/dark، text scaling و semantics صفحه‌کلید/اسکرین‌ریدر حفظ شوند. تغییرات پیشین ردیف موبایل و callback آن باید باقی بماند.

## مهاجرت و سازگاری

- Viewهای فعلی List با `layout=Grid` و marker در `extra` معتبرند. خواندن این marker را حفظ کنید؛ migration نباید `extra` یا تنظیمات per-view را پاک/بازنویسی کند.
- این مرحله نیازمند تغییر فرمت ردیف، سلول یا Collab row data نیست و نباید pagination Gallery/List را تغییر دهد. برای native شدن، layout view و layout دیتابیس باید در مسیر واحد و مجاز تغییر کنند؛ تغییر یک‌طرفه می‌تواند نمایش/API ناهماهنگ بسازد.
- migration خودکار همهٔ viewهای قدیمی را پیش از پشتیبانی readerها اجرا نکنید. ابتدا نسخه‌های Flutter، Rust، Cloud و Collab باید قرارداد افزایشی را بخوانند/بنویسند. رفتار protobuf هنگام دریافت enum ناشناخته و round-trip آن بین نسخه‌های قدیمی/جدید در این checkout اثبات نشده است؛ mixed-version rollout به آزمون و سیاست نسخه/قابلیت نیاز دارد. تا عبور آن gate، دادهٔ ذخیره‌شده را به enum جدید ننویسید.
- بعد از rollout سازگار، تبدیل هر view قدیمی باید marker و دسترسی view را بررسی کند و تغییر `ViewLayout` و `DatabaseLayout` را به‌صورت همگام، قابل‌تکرار و بازیابی‌پذیر با حفظ `extra`, row IDs, settings, locks و ACL انجام دهد؛ اتمی‌بودن بین دو شیء Collab فرض نشود. در شکست، view قدیمی باید قابل بازگشت/بازخوانی بماند. این گام هنوز طراحی/پیاده‌سازی نشده است.

## گیت‌ها و اقدام بعدی

P04.01 باز می‌ماند. گام بعد: تثبیت و انتشار قرارداد List در AppFlowy-Collab و AppFlowy-Cloud (enum/API/DTO/persistence و سازگاری نسخه‌ها)، سپس پیاده‌سازی Rust، codegen و Flutter در یک مرحلهٔ هماهنگ. پس از جمع‌شدن کدنویسی طبق صف `doc/notion-execution-plan.fa.md`، Rust regression و Flutter test/analyze/build، QA ساخت/بازکردن/linked-view/permission/migration در fa/en و RTL/LTR و accessibility اجرا شوند؛ Cloud در صف پایانی پروژه باقی بماند.

در این ممیزی فقط مستندات تغییر می‌کنند. `git diff --check` اجرا می‌شود؛ تست/analyze/build/Cloud خارج از نوبت هستند چون شرط لازم، قرارداد upstream هنوز غایب است و هیچ پیاده‌سازی کدی برای آزمون وجود ندارد.
