# برنامهٔ اجرایی تکامل AppFlowy به تجربهٔ Notion

## کنسول مدیریت هم‌بافت و شمار کاربران (جزئی، ۲۰۲۶-۱۲-۱۳)

- مقایسهٔ کنسول قدیمی با پنل Rust نشان داد جایگزینی، بخشی از قابلیت‌ها را حذف کرده بود؛ این یک بازگردانی کامل نیست. سورس برنامهٔ قدیمی Next در این مخزن در دسترس نیست. پنل Rust فعلی صفحه‌های کاربران، جزئیات/ساخت کاربر، قالب‌ها، SSO، فضای کاری مشترک و مصرف کاربر را دارد.
- قابلیت واقعی «وضعیت سرویس‌ها» به `/console/web/components/admin/health` اضافه شد و فقط برای مدیر باز می‌شود. وضعیت Cloud، GoTrue، Search و Redis را از health endpoint یا اتصال واقعی می‌خواند؛ برای Worker در این استقرار health endpoint قابل اتکایی پیدا نشد و مورد ساختگی نمایش داده نمی‌شود. آزمون دسترسیِ بدون نشست به مسیر ۳۰۳ می‌گیرد.
- بخش‌های باقی‌ماندهٔ پنل قدیمی شامل پشتیبان‌گیری، اسناد همگام‌سازی، گزارش‌های کلاینت/سرور، به‌روزرسانی دسکتاپ، تنظیمات AI و اتصال‌ها، مجوزها، importer، انتشار، عیب‌یابی جست‌وجو و تاریخچهٔ نسخه است. گزارش ممیزی در ماتریس مالکیت این مخزن Enterprise/Sites ثبت شده و طبق درخواست حذف قابلیت‌های تجاری خارج از دامنه است؛ اشتراک/ارتقا و MCP نیز خارج از دامنه‌اند.
- قابلیت «مدیریت فضاهای کاری» به‌صورت فهرست خواندنی و صفحه‌بندی‌شده پیاده شد: `GET /api/admin/workspaces` در Cloud نقش JWT برابر `supabase_admin` را مستقل بررسی می‌کند؛ workspaceهای مقداردهی‌شده را با مالک، شمار اعضای غیرمهمان، تاریخ ایجاد و وضعیت حذف‌شده برمی‌گرداند. با انتخاب هر workspace، `GET /api/admin/workspaces/{workspace_id}/members` اعضای فعال را با نام، ایمیل، نقش و زمان عضویت نشان می‌دهد؛ هر دو فهرست صفحه‌بندی‌شده و فقط‌خواندنی‌اند. سقف هر صفحه ۱۰۰ مورد است. مسیر کنسول `/console/web/components/admin/workspaces` است و متن‌ها از `frontend/resources/translations/fa.json` و `en-US.json` خوانده می‌شوند.
- قابلیت «فهرست دعوت‌ها» از `GET /api/admin/invitations` دادهٔ واقعی جدول Cloud را با صفحه‌بندی محدود می‌خواند. از صفحهٔ اعضای هر فضا، مدیر سامانه می‌تواند با `POST /api/admin/workspaces/{workspace_id}/invitations` دعوت عضو یا مهمان بسازد؛ Cloud نقش `supabase_admin`، فعال‌بودن workspace، قالب ایمیل و نقش مجاز را بررسی و ایمیل واقعی ارسال می‌کند. در فهرست دعوت‌ها، لغو فقط برای دعوت‌های درانتظار نمایش داده می‌شود؛ `DELETE /api/admin/invitations/{invite_id}` شرط وضعیت `pending` را در خود SQL اعمال می‌کند و در رقابت با پذیرش، دعوت پذیرفته‌شده را حذف نمی‌کند.
- فهرست مهمان‌های فعال از `GET /api/admin/guests` عضویت‌های واقعی را با صفحه‌بندی محدود می‌خواند. صفحهٔ مدیر امکان تبدیل مهمان به عضو عادی با `POST /api/admin/workspaces/{workspace_id}/guests/{guest_id}/promote` و حذف با `DELETE /api/admin/workspaces/{workspace_id}/guests/{guest_id}` را دارد. Cloud هر دو عملیات را فقط برای حساب و workspace فعال و عضویت فعلی با نقش مهمان انجام می‌دهد؛ تغییر نقش با `UPDATE ... WHERE role_id = Guest` و حذف با شرط مشابه انجام می‌شود و مالک workspace قابل‌تغییر یا حذف نیست.
- مدیریت اعضای عادی هم به صفحهٔ همان فضا اضافه شد: حذف از `DELETE /api/admin/workspaces/{workspace_id}/members/{member_id}` فقط برای مدیر `supabase_admin`، فضا و حساب فعال و نقش فعلی عضو/مهمان مجاز است؛ SQL مالک فضا را رد می‌کند و پس از حذف، سیاست‌های دسترسی workspace و collab پاک می‌شوند. دکمهٔ مالک در رابط نمایش داده نمی‌شود؛ درخواست حذف هم‌مبدأ است و موفقیت، فهرست را تازه می‌کند. فایل‌ها: `services/cloud-legacy/src/api/admin.rs`، `services/cloud-legacy/src/biz/workspace/ops.rs`، `services/cloud-legacy/admin_frontend/src/{ext/api.rs,i18n.rs,templates.rs,web_api.rs,web_app.rs}`، دو قالب `admin_workspace_members.html` و `message.html`، آزمون `tests/console_render/main.rs` و ترجمه‌های `frontend/resources/translations/{fa.json,en-US.json}`.
- نمای کلی صفحهٔ خانهٔ کنسول اکنون تعداد حساب‌های ثبت‌شده، فضاهای کاری، دعوت‌ها و مهمان‌ها را از GoTrue و APIهای صفحه‌بندی‌شدهٔ Cloud می‌خواند. درخواست‌ها هم‌زمان‌اند و خطای هر سرویس با «در دسترس نیست» نمایش داده می‌شود، نه صفر ساختگی. متن‌ها از `adminDashboard` در ترجمه‌های فارسی/انگلیسی خوانده می‌شوند؛ آزمون رندر، مقدارهای واقعی نمونه و حالت عدم‌دسترسی را بررسی می‌کند. فایل‌ها: `admin_frontend/src/{i18n.rs,templates.rs,web_app.rs}`، `templates/pages/admin_home.html`، `assets/console.css`، `tests/console_render/main.rs` و دو فایل ترجمه.
- آزمون کنسول پس از افزودن حذف عضو: `cargo test -p admin_frontend --test console_render -j2` برابر ۳۲/۳۲، آزمون باینری `cargo test -p admin_frontend --bin admin_frontend -j2` برابر ۶/۶ و `cargo check -p appflowy-cloud --lib -j1` موفق شدند. `rustup run 1.86.0 rustfmt --edition 2021 --config-path services/cloud-legacy/rustfmt.toml --check` برای فایل‌های Rust تولیدی، `git diff --check` و اعتبارسنجی JSON ترجمه‌ها موفق‌اند. آزمون Cloud با دستور `cargo test -p appflowy-cloud --lib admin_workspace_member_removal_tests::admin_member_removal_excludes_workspace_owners -j1` آغاز شد، اما بعد از بیش از ۱۷ دقیقه هنوز در حال build وابستگی native `librocksdb-sys` بود؛ پیش از اجرای test binary متوقف شد و نتیجهٔ آزمون Cloud باز است.
- آزمون کنسول پس از مدیریت مهمان: `cargo test -p admin_frontend --test console_render -j2` برابر ۳۲/۳۲ و `cargo test -p admin_frontend --bin admin_frontend -j2` برابر ۶/۶ موفق شدند؛ target روی `/dev/shm` قرار گرفت. آزمون رندر مسیرهای تغییر/حذف مهمان و آزمون ترجمهٔ فارسی/انگلیسی را می‌سنجد. `cargo check -p appflowy-cloud --lib -j1` موفق شد و ۳۱٫۱۴ ثانیه طول کشید؛ تنها هشدار مربوط به تابع استفاده‌نشدهٔ موجود `replaying_updates` در `appflowy-collaborate` بود. تست واحد Cloud در این نوبت اجرا نشد؛ ساخت test binary به native `librocksdb` نیاز دارد و فضای پارتیشن ریشه حدود ۱۴۵ مگابایت است. `rustfmt --check` فایل‌های کد تولیدی و `git diff --check` موفق‌اند.
- آزمون‌های این برش پس از داشبورد: `CARGO_TARGET_DIR=/dev/shm/hambaft-admin-target CARGO_INCREMENTAL=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_PROFILE_DEV_DEBUG=0 cargo test -p admin_frontend --test console_render -j2` برابر ۳۲/۳۲ و `cargo test -p admin_frontend --bin admin_frontend -j2` برابر ۷/۷ گذشتند. Rustfmt 1.86 برای سه فایل production، `git diff --check` و parse هر دو JSON ترجمه موفق‌اند. Rustfmt کامل فایل integration به‌دلیل قالب‌بندی قدیمی کل فایل معیار نیست؛ بخش جدید با آزمون رندر کامپایل و اجرا شد.
- ساخت Release Cloud با Rust 1.86 و `SQLX_OFFLINE=true` موفق شد؛ چون Docker Hub برای image سازنده TLS timeout داد، از Rust میزبان استفاده شد و includeهای protobuf از crate vendored تأمین شدند. باینری ۴۹ MiB است و `ldd` داخل image پایهٔ Ubuntu 24.04 همهٔ کتابخانه‌ها را پیدا کرد. image محلی `hambaft/appflowy-cloud:console-2026-12-13-r1` ساخته شد. باینری Release کنسول هم ساخته و در image `hambaft/admin-frontend:console-2026-12-13-r1` بسته‌بندی شد؛ `ldd` و وجود CSS/JavaScriptهای asset بررسی شدند. این imageها فقط محلی‌اند.
- smoke image تازهٔ کنسول در کانتینر موقت روی شبکهٔ داخلی انجام شد: برنامه listen کرد و `GET /console/web/components/admin/workspaces` بدون نشست، پاسخ ۳۰۳ به صفحهٔ ورود داد. کانتینر موقت حذف شد؛ ورود مدیر و endpointهای Cloud پس از rollout هنوز smoke نشده‌اند.
- کش‌های قابل‌بازسازی Cargo در `services/cloud-legacy/target` (۴٫۹ GiB) و دو image بدون کانتینر حذف شدند؛ buildهای جدید در `/dev/shm` اجرا و پس از بسته‌بندی پاک شدند. فضای آزاد ریشه از ۱۸۵ MiB به حدود ۵٫۰ GiB رسید. کانتینرهای فعال دست‌نخورده‌اند: Cloud همچنان `0.22.2` و پنل همچنان `2026-12-12-r4` و healthy است؛ imageهای تازه هنوز rollout نشده‌اند و آزمون Cloudِ مربوط به حذف مالک نیز همچنان اجرا نشده است.
- گام بعد: تأیید کاربر برای rollout کنترل‌شدهٔ دو image روی stage و آزمون smoke مسیرهای مدیریتی؛ پس از آن، ادامهٔ تطبیق رفتارهای کنسول قدیمی شامل پشتیبان‌گیری، گزارش‌ها، عیب‌یابی جست‌وجو، مجوزها و تنظیمات AI. قابلیت‌های تجاریِ خارج از دامنه همچنان حذف می‌مانند.
- در اجرای قبلی این گام، `cargo test -p admin_frontend --bin admin_frontend -j2` برابر ۱/۱، `cargo test -p admin_frontend --test console_render -j2` برابر ۲۸/۲۸ و `cargo build -p admin_frontend --bin admin_frontend -j2` موفق شدند. اجرای مجدد در این نوبت هنگام ساخت وابستگی‌ها با SIGTERM متوقف شد و به تست نرسید. `rustfmt --check` برای فایل‌های Rust دست‌خوردهٔ برنامه و `git diff --check` موفق‌اند؛ بررسی قالب‌بندی کل package به‌دلیل قالب‌بندی قدیمی چند فایل تست موفق نیست. در سرویس فعال، ورود کنسول ۲۰۰، مسیرهای مدیریتی بدون نشست ۳۰۳ و بررسی مستقیم Cloud/GoTrue/Search با ۲۰۰ و Redis با `PONG` پاسخ دادند. نشست مدیر برای مشاهدهٔ صفحهٔ واردشده آزمایش نشد.
- image پنل فعال به `hambaft/admin-frontend:2026-12-12-r4` ارتقا یافت و نشانی health جست‌وجو در Compose فعال تنظیم شد؛ فقط کانتینر پنل بازسازی شد. نسخهٔ قبلی override با پسوند `before-admin-health-r4-20261212` حفظ شد. داده‌های کاربر و workspace دست‌کاری نشدند. گام بعد: بازگردانی قابلیت‌های باقی‌مانده پس از یافتن سورس قدیمی یا افزودن APIهای مدیریتیِ واقعی و مجاز.
- شمار خواندنی پایگاه احراز هویت فعال: ۲ کاربر غیرحذف‌شده و ۱ مدیر؛ حساب مالک هم‌بافت مدیر است. هیچ کاربر یا دادهٔ workspace تغییر نکرد.
- پنل Rust با نام و نشان هم‌بافت ساخته و در مسیر `https://app.hambaft.ir/console` پشت Nginx فعال شد. مسیر `/hambaft-console` به کنسول اصلی هدایت می‌شود. صفحهٔ ورود فارسی و راست‌چین است؛ فهرست ارائه‌دهندگان ورود از تنظیمات واقعی GoTrue می‌آید، نه از گزینه‌های ثابت و خاموش. مسیر اصلی به ورود ایمیلی می‌رود. ارسال ایمیل آزمایشی انجام نشد.
- دسترسی مدیریتی در کد به نقش `supabase_admin` محدود است. فهرست کاربران صفحه‌بندی ۱۰۰۰تایی دارد، شناسه‌های تکراری را حذف می‌کند، حساب‌های حذف‌شده را نمی‌شمارد و خطای API را به‌جای فهرست خالی/عدد صفر گزارش می‌کند. آزمون نقش و صفحه‌بندی در تغییر قبلی ثبت شده است.
- کنسول `/console` از GoTrue، Redis و APIهای AppFlowy Cloud خودمیزبان استفاده می‌کند. پنل قدیمی از مسیر عمومی برداشته و در profile جداگانهٔ Compose قرار گرفت؛ دو کانتینر متوقف و image آن حذف شدند و حدود ۱۰۱ مگابایت فضا آزاد شد. این جداسازی رابط مدیریت است؛ backend، مدل کاربر و sync هنوز از AppFlowy جدا نشده‌اند. برای استقلال کامل، جایگزین سازگارِ احراز هویت، workspace، مجوز و sync باید جداگانه با نسخهٔ کپی‌شدهٔ داده آزمایش شود.
- تنظیمات فعال بیرون مخزن Git در `/root/hambaft-deployment/cloud/hambaft.override.yml` و `/root/hambaft-deployment/cloud/docker/nginx/nginx.conf` تغییر کرد؛ نسخه‌های پیش از تغییر با پسوندهای `before-hambaft-console-20261212`، `before-hambaft-console-r2-20261212` و `before-hambaft-console-cutover-20261212` کنار همان فایل‌ها نگه داشته شدند. Compose معتبر و `nginx -t` موفق بود. smoke عمومی: `/console` ورود فارسی را با ۲۰۰ برمی‌گرداند، مسیر مدیریتیِ بدون نشست ۳۰۳، نشان ۲۰۰ و alias هدایت می‌شود؛ image پنل قدیمی حذف و Cloud فعال healthy بود.
- آزمون `cargo test -p admin_frontend --test console_render -j2` برابر ۲۷/۲۷ و آزمون باینری مدیریتی ۱/۱ موفق‌اند؛ ساخت باینری و image محلی موفق، `rustfmt --check` برای `web_app.rs` و `git diff --check` موفق‌اند. کل آزمون package یک مورد integration به نام `oauth::oauth_sign_in` دارد که به سرویس localhost:3000 نیاز دارد و در این محیط با connection refused شکست خورد. `cargo fmt -p admin_frontend -- --check` نیز به ناسازگاری قالب‌بندی قدیمی چند فایل تست برخورد می‌کند.
- فایل‌های استقرار بیرون Git هستند و push انجام نشد. گام بعد: آزمایش ورود واقعی مالک و فهرست کاربران با نشست امن، سپس طراحی backend مستقل روی کپی داده؛ تا آن زمان این کار «جداسازی کامل از AppFlowy» محسوب نمی‌شود.

## DocType فریپ — حفظ شناسهٔ خام نوع فیلد در قرارداد native (جزئی، ۲۰۲۶-۱۲-۱۲)

- `FieldPB` اکنون فیلد افزایشی `raw_field_type` با شمارهٔ protobuf برابر ۸ دارد؛ enum قدیمی `field_type` دست‌نخورده است. `FieldPB::new` شناسهٔ خام `Field.field_type` را نگه می‌دارد و برای نوع ناشناخته type option پیش‌فرض RichText نمی‌سازد. منبع: `frontend/rust-lib/flowy-database2/src/entities/field_entities.rs`؛ `flowy-codegen` پروتوی محلی را ساخت و مولد پین‌شدهٔ Dart binding را تولید کرد.
- آزمون موقت Dart با `protobuf 3.1.0` پیام واقعی `FieldPB` را serialize/parse کرد و `raw_field_type=15` و marker موجود Relation را حفظ کرد؛ موفق بود. آزمون دائمی DTO برای round-trip Rust نیز افزوده شده، اما `cargo test -p flowy-database2 --lib field_type_contract_tests -j4` به تست نرسید: dependency عادی `rocksdb` از منبع C++ ساخته می‌شود؛ پس از حدود ۱۵ دقیقه و شروع ۴۲ واحد object، اجرا لغو شد تا فشار دیسک بیشتر نشود. نتیجهٔ Rust test باز است. `git diff --check` موفق؛ `rustfmt --check` فقط اختلاف‌های قالب‌بندی ازقبل‌موجود در بخش Relation همین فایل را گزارش می‌کند.
- این گام فقط شناسهٔ خام را از مرز native عبور می‌دهد؛ نوع ناشناخته هنوز renderer و type option بومی ندارد و نوشتن آن در مسیر native بسته می‌ماند. Collab `Field.field_type` را عدد خام ذخیره می‌کند، اما enum عملیاتی Collab و Rust فعلی هر دو ۰–۱۴ هستند. QA ذخیره/بازخوانی Cloud و round-trip چندکلاینت انجام نشده است. گام بعد: اجرای آزمون Rust پس از فراهم‌شدن فرصت build، سپس مصرف شناسهٔ خام در Flutter برای نمایش محدودیت نوع؛ بعد پیاده‌سازی یک نوع در هر مرحله همراه ACL و ذخیره‌سازی.

## حذف سرویس MCP تجاری از استقرار فعال (۲۰۲۶-۱۲-۱۲)

- سرویس `appflowy_mcp` از تنظیمات Compose فعال Hambaft حذف شد؛ مسیرهای MCP و OAuth از Nginx، شبکهٔ خصوصی `mcp_proxy`، متغیرهای MCP از `.env`، `.env.stage` و `deploy.env`، و نام سرویس از فهرست نویسندگان پشتیبان‌گیری برداشته شدند. فایل‌های استقرار در `/root/hambaft-deployment/cloud` قرار دارند و این پوشه مخزن Git نیست.
- کانتینر یا ایمیج MCP از قبل روی میزبان وجود نداشت. کانتینر Nginx فعال با پروژهٔ `hambaftstage` بازسازی شد؛ Compose فقط سرویس‌های اصلی را فهرست می‌کند و شبکهٔ MCP دیگر وجود ندارد. `docker compose config`، `nginx -t` و درخواست‌های محلی/عمومی بررسی شدند؛ `/mcp` اکنون به برنامهٔ وب می‌رسد و `server-info` هیچ `mcp_url` یا `mcp_status` اعلام نمی‌کند.
- cache مرورگرهای Cypress و Playwright با دستورهای رسمی پاک شد و ۵۱۷ مگابایت فضا آزاد شد. آزمون مرورگر بعدی به دانلود دوبارهٔ این cacheها نیاز دارد. داده‌های workspace و سرویس‌های Cloud/Auth/Search تغییر نکردند. تغییر ذخیره‌نشدهٔ کاربر در `field_entities.rs` حفظ شد.
- گام بعد در صورت نیاز کاربر: طراحی و پیاده‌سازی سرویس MCP مستقل هم‌بافت با احراز هویت و مجوزهای واقعی workspace؛ دسترسی MCP در حال حاضر فعال نیست.

## زیرجدول رابطه‌ای — رفع نمایش تکراری (۲۰۲۶-۱۲-۱۲)

- ریشهٔ نمایش دو زیرجدول، رندر هم‌زمان `RowRelatedSubtables` در `RowPageSections` و محتوای ارسالی `DatabaseRow` بود. رندر دوم حذف شد تا زیرجدول عادی یا زبانه‌ای فقط از مالک چیدمان رندر شود.
- ستون‌های Relation دیتابیس فرزند از مسیر موجود `FieldType.Relation` و `RelationCellMenu` استفاده می‌کنند؛ داده یا مجوز تازه‌ای ساخته نشد. فایل کد: `apps/web/src/components/database/DatabaseRow.tsx`.
- بررسی ایستا مسیرهای رندر و `git diff --check` موفق بود. آزمون UI اجرا نشد؛ `pnpm` در محیط نیست و ESLint محلی پس از بیش از یک دقیقه بدون خروجی متوقف شد، پس lint نتیجهٔ تأییدشده ندارد. برنامهٔ AppFlowy دسکتاپ صفحهٔ ورود نشان داد و workspace واقعی در دسترس نبود؛ گام بعد QA واردشده برای یک‌بارنمایی، ساخت ردیف و بازشدن dropdown رابطه است.

## ادغام شاخهٔ remote develope (۲۰۲۶-۱۲-۱۲)

- شاخهٔ `origin/develope` با سر `b318f467fb0` از مبنای مشترک `2f62ff80fa8` ادغام شد؛ پیش از ادغام ۲۴۷ commit اختصاصی و تفاوت در ۷۶۹ فایل داشت. این ادغام، تغییرهای دو commit محلی `main` را نیز نگه می‌دارد.
- ده تعارض محتوایی با حفظ رفتارهای هر دو طرف حل شد: `apps/web/src/components/editor/components/blocks/ai-meeting/AIMeetingBlock.tsx`، `apps/web/src/components/editor/components/blocks/ai-meeting/__tests__/AIMeetingBlock.summary.test.tsx`، `apps/web/src/components/editor/components/blocks/ai-meeting/ai-meeting.references.ts`، `apps/website/cypress/e2e/home-fa.cy.ts`، `doc/notion-execution-plan.fa.md`، `doc/notion-feature-parity-roadmap.fa.md`، `frontend/appflowy_flutter/assets/translations/en-US.json`، `frontend/appflowy_flutter/assets/translations/fa.json`، `services/cloud-legacy/admin_frontend/assets/console.css` و `services/cloud-legacy/admin_frontend/templates/components/message.html`.
- `git diff --cached --check` و parse چهار فایل ترجمهٔ وب/نصبی موفق بودند؛ آزمون‌های وب و Flutter آن ادغام اجرا نشدند. شاخهٔ `main` محلی با `origin/main` هم‌تراز است و هیچ push انجام نشده؛ بنا به درخواست کاربر، push به GitHub و حذف remote branch انجام نمی‌شود. تغییرهای این گام در همین checkout نگه داشته و محلی commit می‌شوند.

## بررسی نتیجهٔ شاخهٔ P04

- تاریخچهٔ `codex/p04-gallery-list-pagination` ثبت شد؛ کد جاری `GetGroupSummaries`/`GetGroupRowsPage`، اتصال Gallery/List، revision تازهٔ گروه پیش از اعلان group-by، صف حداکثر چهار صفحه و پاک‌سازی انتخاب ردیف حذف‌شده را دارد. `GalleryPage`, `database_view_service.dart`, `database_controller.dart` و `view_editor.rs` بررسی شدند.
- بهینه‌سازی همان شاخه که `GroupData.rows` را از `Vec<Row>` به `Vec<RowId>` تبدیل می‌کند اعمال نشد: `GroupPB::from` و مصرف‌کننده‌های قدیمی مانند Board و مسیرهای اعلان هنوز `RowMetaPB` کامل می‌خواهند؛ تبدیل به metadata فقط شناسه، فیلدهای ردیف را خالی می‌فرستد. بهینه‌سازی cache پس از مهاجرت یا hydrate کردن همهٔ consumerهای legacy و آزمون آن‌ها قابل انجام است.
- بررسی ایستا با `rg` و خواندن مسیرهای مصرف‌کننده انجام شد؛ Flutter/Dart در PATH نیست. `cargo fmt` به فایل protobuf تولیدشدهٔ موجودنبود برخورد کرد و آزمون Rust با ۵٫۹ گیگابایت فضای آزاد اجرا نشد. گام بعد: مهاجرت Board/consumerهای legacy به API صفحه‌بندی یا hydrate امن metadata، سپس آزمون Rust و Flutter.


## پایان ادغام شاخه‌ها و بررسی پیش از انتشار

- تاریخچهٔ `codex/wip-local-before-upstream-20261201` ثبت شد؛ تغییرهای Feed با متن قالب‌بندی‌شده و بزرگ‌نمایی تصویر، نگهبان و ذخیرهٔ سریالی استایل صفحه، خطای ذخیرهٔ تنظیمات حساب، جهت RTL، dropdown و target لمسی ۴۴ پیکسلی در کد جاری وجود دارند و تست موبایل trailing نیز حاضر است.
- ترجمهٔ قدیمی شاخه که `fa.json` را به پنج خط کاهش می‌داد و `pubspec.lock` که URL mirror و نسخه‌های کهنه/حذف dependency داشتند اعمال نشدند؛ فایل‌های کامل و به‌روز main حفظ شدند. پس از این تطبیق، هیچ شاخهٔ محلی باز برای ادغام باقی نمانده است؛ پیش از push عادی باید وضعیت worktree اصلی، remote و فضای پوشه‌های باقی‌مانده بررسی شود.
- بررسی‌ها تا این مرحله: `git diff --check` و parse JSON فارسی/انگلیسی موفق؛ قابلیت‌های map، Location، List، فرم، Feed، استایل صفحه و تنظیمات کاربر با کد و تست‌های موجود تطبیق شدند. Flutter/Dart موجود نیست. `cargo fmt -p flowy-folder -- --check` به فایل تولیدشدهٔ protobuf موجودنبود برخورد کرد؛ rustfmt مستقیم اختلاف‌های قالب‌بندی قدیمی همین فایل را نیز نشان داد. فضای آزاد ۵٫۹ گیگابایت و `target` فقط ۲۲ مگابایت بود؛ build/test Rust شروع نشد تا فضای کاربر پر نشود.

- شاخهٔ `codex/p13-append-race-de7` ادغام شد: درج پیام در سند موجود قبل از بازکردن سند متوقف می‌شود، کلید `chatAppendUnavailable` در فارسی/انگلیسی افزوده شد و تست برای پیام خالی، فراخوانی هم‌زمان و پشت‌سرهم اضافه شد. ساخت صفحهٔ تازه تغییر نکرده است. این گارد race واقعی backend را حل نمی‌کند؛ درج تا پیاده‌سازی append اتمیک و lease backend غیرفعال می‌ماند. آزمون Flutter، analyze، build و QA اجرا نشده‌اند چون Flutter/Dart در محیط موجود نیست.

- شاخه‌های تکراری `codex/p13-append-race-2186` و `codex/p13-append-race-43bd` پس از مقایسهٔ تغییر کد با گارد `de7` در تاریخچه ثبت شدند؛ تست جاری علاوه بر هم‌زمانی، متن خالی و درخواست پشت‌سرهم را نیز پوشش می‌دهد. تفاوت رفتار مفیدی بیرون از گاردی که ادغام شد باقی نماند.

- شاخهٔ `codex/p09-acl-local-80df` در تاریخچه ثبت شد. `flowy-folder/src/manager.rs` اکنون پاسخ Cloud را فقط برای ریشه‌های صریح نگه می‌دارد؛ child viewهای cacheشده از پاسخ share حذف می‌شوند و فهرست/دریافت مهمان فقط ریشه‌های مستقیماً فهرست‌شده را می‌پذیرد. مسیر جاری Cloud ابتدا API احراز‌شده را می‌خواند؛ بازنویسی شاخه به پاسخ cache محلی همراه refresh پس‌زمینه ادغام نشد. سیاست کلی Dart که همهٔ Cloud را رد می‌کرد هم اعمال نشد، چون چندین مسیر جاری از lookup مستقیم Cloud استفاده می‌کنند. تست Rust جدید نوشته شد ولی اجرا و QA زنده بازند.

- شاخهٔ `codex/p04-gallery-list-pagination` در تاریخچه ثبت شد؛ API صفحه‌بندی و کنترل‌های revision/selection آن در پیاده‌سازی جاری موجود بود. بهینه‌سازی نگهداری فقط `RowId` به دلیل خروجی ناقص `GroupPB.rows` و مصرف‌کننده‌های قدیمی اعمال نشد؛ این مورد به‌عنوان کار باز و نه قابلیت تکمیل‌شده ثبت شد.

- شاخهٔ `codex/main-map-release` پس از تطبیق commitهای Location/map URL، جهت‌گذاری و keyboard نمای List، تنظیمات تراکم/بازشدن List و شرط‌های فرم در تاریخچه ثبت شد؛ کد جاری و تست‌های متناظر همان قابلیت‌ها یا نسخهٔ کامل‌تری دارند. درخت قدیمی شاخه نسبت به main فایل‌های زیادی از ساختار جاری را حذف می‌کند؛ آن حذف‌ها اعمال نشدند. آزمون Flutter باز است چون SDK نصب نیست.

- شاخهٔ `codex/wip-local-before-upstream-20261201` پس از تطبیق ۲۴ فایل در تاریخچه ثبت شد. کدهای permission-aware استایل صفحه، ذخیرهٔ خطاپذیر پروفایل، RTL، نمایش runهای متن Feed و بازکردن تصویر در main موجودند؛ `fa.json` کوچک‌شده و lockfile قدیمی شاخه به‌جای main نگذاشته شدند. تست Flutter باز است.


- شاخهٔ `codex/p10-history-collab-local` در تاریخچه ادغام شد: preview و diff در `snapshot_history_action.dart` و `snapshot_text_diff.dart` موجودند؛ کنترل فعلی Cloud برای snapshot از درخواست سند backend استفاده می‌کند. قرارداد سهم مستقیم/تو‌در‌تو و revoke در Cloud زنده تأیید نشده است. `git diff --cached --check` موفق؛ آزمون Flutter/Rust باز است.


- شاخهٔ `codex/p09-synced-wiki-local` در تاریخچه ادغام شد: نگهبان ancestry نامعتبر و آزمون‌های آن در `flowy-folder/src/manager.rs` وجود دارند؛ سیاست جدیدتر به‌جای استنتاج اشتراک ارثی از cache، شواهد اشتراک مستقیم می‌خواهد. سهم ارثی و مجوز Cloud نیازمند آزمون زنده است. `git diff --cached --check` موفق؛ آزمون Flutter/Rust باز است.


- شاخهٔ `codex/p08-forms-main-43bd33b` ادغام شد: آپلود بایتی فرم در `database_form_dialog.dart`، `document_service.dart` و `flowy-storage/src/manager.rs` موجود است؛ کنترل دیررس picker و پاک‌سازی فایل موقت جدیدتر حفظ شد. کلیدهای زبان موجودند؛ `git diff --cached --check` موفق. اجرای Flutter/Rust و QA وب و storage باز است.


- شاخهٔ `codex/p08-forms-mainline-5cefb8f` ادغام شد: در `database_form_dialog.dart` خوانایی فایل محلی پیش از ایجاد ردیف با `XFile.length` بررسی می‌شود؛ مسیر آپلود بایتی وب حفظ شد. `git diff --cached --check` موفق؛ اجرای آزمون Flutter و QA فایل محلی/وب باز است.


- شاخهٔ `codex/p09-acl-gate-main-b257e4a` ادغام شد: patch سه تغییر کد با شاخهٔ ادغام‌شدهٔ `codex/p09-acl-gate-main-80dfcbe` یکسان است؛ اسناد در تاریخچه محفوظ‌اند. `git diff --cached --check` موفق؛ آزمون Flutter/Rust و Cloud باز است.


- شاخهٔ `codex/p09-acl-gate-main-80dfcbe` ادغام شد: سیاست و آزمون دسترسی در Flutter با شاخه یکسان‌اند؛ `flowy-folder/src/manager.rs` همان کنترل‌های اشتراک همراه بهبودهای بعدی را دارد. `git diff --cached --check` موفق؛ اجرای آزمون Flutter/Rust و ACL زنده باز است.


- شاخهٔ `codex/p11-p13-foundation` ادغام شد: منبع داخلی AI پیش از نمایش و بازکردن با `canReadPage` بررسی می‌شود؛ کلیدهای فارسی/انگلیسی به ترجمه افزوده شد. محافظ درج تازه‌تر حفظ شد. `git diff --cached --check` و اعتبار JSON موفق؛ Flutter و QA Cloud در دسترس نبودند و بررسی ACL زنده و هم‌زمانی باز است.


- شاخهٔ `codex/p13-append-api-80df` ادغام شد: گزارش خطای نبود پایگاه ذخیره در `collab_builder.rs` وجود دارد و `doc/notion-ai-append-contract.fa.md` با نسخهٔ شاخه یکسان است. `git diff --cached --check` موفق؛ اجرای آزمون Rust و API اتمیک درج باز است.


- شاخهٔ `codex/p13-main-safe-local` ادغام شد: تبدیل پیام و بررسی مجوز پیش از بازکردن نشست در `chat_edit_document_service.dart` انجام می‌شود تا ورودی نامعتبر نشست اضافه نسازد. `git diff --cached --check` موفق؛ آزمون Flutter و هم‌زمانی بین کلاینت‌ها باز است.


- شاخهٔ `codex/p13-anchor-main43bd` ادغام شد: `chat_edit_document_service.dart` درج‌های همین isolate را صف می‌کند، پیش از درج تصویر تازه می‌خواند، anchor و درخت درج‌شده را کنترل می‌کند و نشست مشترک را خودسرانه نمی‌بندد. این کنترل اتمیک بین کلاینت‌ها نیست و نشست ممکن است باز بماند. `git diff --cached --check` موفق؛ Flutter در PATH نیست و آزمون هم‌زمانی، session و QA Cloud باز است. گام بعد: تصمیم فنی دربارهٔ API درج اتمیک و ادغام شاخه‌های P13.


- شاخهٔ `codex/p12-p14-p15-audit` ادغام شد: صفحهٔ روز تقویم موبایل در `mobile_calendar_events_screen.dart` از `state.allEvents` وضعیت جاری را می‌خواند و تغییر و حذف رویداد را پوشش می‌دهد. اسناد قبلی در تاریخچه محفوظ‌اند؛ `git diff --cached --check` موفق و آزمون Flutter باز است.


- شاخهٔ `codex/p10-snapshot-acl-5cefb8f` ادغام شد؛ patch کد با `6ba66c319b2` ادغام‌شده یکسان است و اسناد در تاریخچه محفوظ‌اند. `git diff --cached --check` موفق؛ اجرای آزمون Rust و Cloud باز است.


- شاخهٔ `codex/p10-snapshot-acl-43bd33b` ادغام شد: کنترل دسترسی جاری در `document_deps.rs` از بررسی سند در backend و کنترل مجزای محیط محلی استفاده می‌کند و جایگزین بررسی قدیمی ancestry شده است. اسناد و کد پیشین در تاریخچه محفوظ‌اند؛ `git diff --cached --check` موفق و آزمون Rust و Cloud باز است.


- چهار شاخهٔ `codex/p10-snapshot-audit-4017dcb`، `codex/p10-snapshot-revoke-43bd33b`، `codex/p10-snapshot-revoke-9355f7a` و `codex/p10-snapshot-revoke-de7eadf` پس از مقایسهٔ patch کد با `ee716e763f4` ادغام شدند؛ کد یکسان بود و اسناد قدیمی در تاریخچه محفوظ‌اند. `git diff --cached --check` موفق؛ اجرای آزمون Rust و QA Cloud باز است.


- شاخهٔ `codex/p05-richtext-consumer-audit-b257e4a` ادغام شد؛ patch کد با `274f39c79d3` که قبلاً ادغام شد یکسان بود و اسناد در تاریخچه حفظ شدند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter باز است.


- شاخهٔ `codex/p05-failclosed-migration-contract-43bd33b` ادغام شد؛ patch کد با `8cd381f75a2` که قبلاً ادغام شد یکسان بود و اسناد در تاریخچه حفظ شدند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter باز است.


- شاخهٔ `codex/p05-failclosed-migration-contract` ادغام شد. مدل metadata و آزمون‌های شاخه با نسخه جاری مقایسه شدند؛ نگهبان ویرایش در `text_cell_bloc.dart` و `editable_cell_skeleton/text.dart` شامل بررسی مجدد هنگام ذخیره است. `git diff --cached --check` موفق؛ اجرای آزمون Flutter و QA باز است.


- شاخهٔ `codex/p04-gallery-list-pagination-main43bd` ادغام شد: مدل نسل درخواست و دو آزمون آن با نسخه فعلی یکسان‌اند؛ صف محدود درخواست‌ها، پاک‌کردن انتخاب ردیف حذف‌شده و کنترل نسل در `gallery_page.dart` بررسی شدند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter و QA باز است.


- شاخهٔ صرفاً مستنداتی `codex/p04-delegation-central-9355f7a` در تاریخچه ادغام شد؛ گزارش‌های قبلی قابل بازیابی و وضعیت جاری اسناد حفظ شد. `git diff --cached --check` موفق؛ آزمون اجرایی لازم نبود.


- شاخهٔ صرفاً مستنداتی `codex/p04-delegation-central-4017dcb` در تاریخچه ادغام شد؛ گزارش‌های قبلی قابل بازیابی و وضعیت جاری اسناد حفظ شد. `git diff --cached --check` موفق؛ آزمون اجرایی لازم نبود.


- شاخهٔ صرفاً مستنداتی `codex/p04-delegation-central` در تاریخچه ادغام شد؛ گزارش‌های قدیمی از طریق تاریخچه قابل بازیابی‌اند و وضعیت جاری اسناد حفظ شد. `git diff --cached --check` موفق؛ آزمون اجرایی لازم نبود.


- شاخهٔ `codex/p04-04-chart-dashboard-local` ادغام شد: مدل و آزمون مرتب‌سازی دسته و درصد دونات عیناً در نسخه جاری وجود دارند؛ تنظیم پالت و ترتیب در `chart_page.dart` و آزمون تنظیمات بررسی شدند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter باز است.


- شاخهٔ `codex/p04-04-chart-review-80dfcbe` ادغام شد: نگهبان انتخاب فیلد محاسباتی در `chart_field_eligibility.dart` و `chart_page.dart` در نسخهٔ جاری وجود دارد و آزمون تاریخی `chart_field_eligibility_test.dart` حفظ شد. کلیدهای ترجمه در دو زبان موجودند؛ `git diff --cached --check` موفق. اجرای آزمون Flutter و QA نمودار باز است.


- شاخهٔ `codex/p04-04-chart-review-b257e4a` ادغام شد: بیست‌وچهار کلید نمودار در فارسی و انگلیسی حفظ و کد جدیدتر نمودار و آزمون‌های هماهنگ‌شده حفظ شد. JSON و `git diff --cached --check` موفق؛ `flutter test` و QA نمودار به دلیل نبود Flutter بازند.


- شاخهٔ `codex/p04-04-chart-review-de7eadf` ادغام شد؛ patch کد با `00cba77dbce` یکسان است و اسناد قبلی در تاریخچه محفوظ‌اند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter باز است.


- شاخهٔ `codex/p04-04-chart-review-9355f7a` ادغام شد؛ patch کد با `00cba77dbce` یکسان است و اسناد قبلی در تاریخچه محفوظ‌اند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter باز است.


- شاخهٔ `codex/p04-04-category-color-5cefb8f` ادغام شد؛ patch کد آن با `00cba77dbce` ادغام‌شده یکسان است و اسناد قدیمی در تاریخچه حفظ شدند. `git diff --cached --check` موفق؛ آزمون Flutter باز است.


- آزمون قدیمی بازنشانی رنگ در `chart_view_settings_test.dart` با قرارداد کنونی حذف کلید خالی و خواندن دوباره هماهنگ شد؛ مسیر ذخیره در `chart_page.dart` کلید قبلی را حذف می‌کند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter باز است.


- شاخهٔ `codex/p04-04-category-color-43bd33b` ادغام شد: پیاده‌سازی فعلی رنگ دسته‌های نمودار که رنگ‌های بیشتر و API مجموعه دارد حفظ شد؛ آزمون شاخه در `chart_donut_category_colors_test.dart` با API فعلی تطبیق داده شد و آزمون تنظیمات نیز حفظ شد. کلیدهای زبان در فایل‌های فعلی وجود دارند؛ `git diff --cached --check` موفق. اجرای `flutter test test/unit_test/chart_donut_category_colors_test.dart test/unit_test/chart_view_settings_test.dart` به دلیل نبود Flutter باز است.


- شاخهٔ `codex/p04-03-board-timeline-local` ادغام شد: بیست کلید فارسی و انگلیسی قدیمی در فایل‌های ترجمه حفظ شدند، قابلیت‌های فعلی Timeline در `timeline_page.dart` حفظ شد و آزمون `database_timeline_localization_test.dart` اضافه شد. JSON و `git diff --cached --check` بررسی شد؛ دستور `flutter test test/widget_test/database_timeline_localization_test.dart` به علت نبود Flutter و QA واقعی باز است.


- شاخهٔ `codex/p04-02-feed-local` ادغام شد؛ کد و آزمون تم Feed با نسخه فعلی مقایسه شدند و فقط تفاوت قالب‌بندی داشتند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter باز است.


- شاخهٔ `codex/p04-01-list-row-preview-80dfcbe` ادغام شد. پیش‌نمایش فشرده و کلیدهای فارسی/انگلیسی در کد فعلی وجود دارند؛ بررسی دوبارهٔ مجوز و ردیف پس از بارگذاری و نمایش زیرآیتم‌های جدید در `row_document_preview.dart` و `gallery_page.dart` حفظ شدند. `git diff --cached --check` موفق؛ آزمون Flutter و QA نمای فهرست باز است.


- شاخهٔ `codex/p03-block-link-80df` ادغام شد: بررسی اعتبار بلوک و فضای کاری، نتیجهٔ clipboard و ترجمهٔ پیام با نسخه فعلی مقایسه شد؛ قابلیت جدیدتر بلوک همگام نیز حفظ شد. `git diff --cached --check` موفق؛ آزمون Flutter و clipboard واقعی باز است.


- شاخهٔ `codex/p01-fa-rtl-ee6f4a1` ادغام شد؛ ممیزی آن با `doc/persian-rtl-audit-2026-12-03.fa.md` یکسان است و کلیدهای فارسی آن در JSON فعلی وجود دارند. `git diff --cached --check` موفق؛ اجرای آزمون Flutter باز است.


- ادغام شاخهٔ `codex/p01-fa-rtl-20261203`: کلیدهای ترجمه در JSON فعلی وجود دارند و placeholder خطای بارگیری `@:appName` حفظ شده است. ممیزی تاریخی در `doc/persian-rtl-audit-2026-12-03.fa.md` ثبت شد؛ `git diff --cached --check` موفق و آزمون Flutter به علت نبود ابزار باز است.


- نسخهٔ تاریخی قرارداد صفحه‌بندی ردیف از شاخهٔ `codex/p04-storage-row-pagination-80dfcbe` در `doc/database-view-pagination-contract-2026-12-01.fa.md` نگهداری شد؛ سند جاری `doc/database-view-pagination-contract.fa.md` مبناست. بررسی `git diff --cached --check` انجام شد؛ آزمون اجرایی برای سند نیاز نبود.


- نسخهٔ تاریخی قرارداد موقعیت از شاخهٔ `codex/p07-location-data-contract` در `doc/p07-location-field-contract-2026-12-01.fa.md` حفظ شد؛ قرارداد به‌روز در `doc/p07-location-field-contract.fa.md` مبناست. بررسی `git diff --cached --check` انجام شد؛ آزمون اجرایی برای سند نیاز نبود.


- ممیزی تاریخی نمای پیوندی از شاخهٔ `codex/p04-05-linked-views-local` در `doc/linked-view-audit-2026-12-01.fa.md` حفظ شد. بررسی `git diff --cached --check`؛ آزمون اجرایی لازم نبود. وضعیت روز و بررسی ACL در نقشهٔ راه جاری پیگیری می‌شود.


## ادغام ممیزی قدیمی نمای List

- سند تاریخی `doc/native-list-layout-contract.fa.md` از شاخهٔ `codex/p04-01-native-list-audit-43bd` حفظ شد. متن وضعیت جاری و نقشهٔ راه جدیدتر مبناست؛ سند قدیمی به‌تنهایی نشانهٔ تأیید رفتار فعلی نیست. `git diff --cached --check` بررسی شد؛ آزمون اجرایی برای ادغام سند انجام نشد. گام بعد: بررسی شاخه‌های مستقل باقی‌مانده.


## بررسی مسیر نقشه و ادغام باقی‌مانده

- دو نمونهٔ UTF-8 نامعتبر از `codex/main-map-release` در `frontend/appflowy_flutter/test/unit_test/plugins/database/map_url_coordinates_test.dart` حفظ شد؛ parser جاری خطای `FormatException` را در هر دو مسیر Google و OpenStreetMap می‌بندد. آزمون `flutter test test/unit_test/plugins/database/map_url_coordinates_test.dart` از `frontend/appflowy_flutter` به علت نبود Flutter اجرا نشد. ادغام شاخهٔ مادر به علت تعارض‌های بیشتر در فرم، نمودار و دیتابیس هنوز باز است.


## ادغام آزمون لغو دسترسی تاریخچه

- آزمون `snapshot_preview_is_denied_when_access_is_revoked_after_size_check` و ابزار آن در `frontend/rust-lib/flowy-document/tests/document/` به کد جدید اضافه شد. `git diff --cached --check` موفق بود. دستور `cargo test -p flowy-document snapshot_preview_is_denied_when_access_is_revoked_after_size_check` از `frontend/rust-lib` شروع به ساخت کرد اما به علت تنها ۵ گیگابایت فضای آزاد و نیاز به build تازه متوقف شد؛ نتیجهٔ آزمون و Cloud زنده باز است.


## ادغام تقویم قدیمی

- شاخهٔ `codex/calendar-p12-p14-p15-43bd33b` با حفظ پیاده‌سازی جدیدتر ادغام شد: بارگذاری رویداد و حذف رویداد بی‌تاریخ یا پنهان، بروزرسانی فهرست موبایل از state، کنترل دسترسی و جلوگیری از بازگشت دادهٔ قدیمی در `calendar_bloc.dart` و `mobile_calendar_events_screen.dart` بررسی شدند. Flutter در PATH نیست؛ اجرای `flutter analyze` و آزمون‌های Calendar در `frontend/appflowy_flutter` و QA واقعی باز است.


## ادامهٔ ادغام شاخه‌ها

- ادغام شاخهٔ `codex/calendar-p12-p14-p15-43bd33b` در فایل‌های Calendar موبایل، bloc، router و سه سند تعارض داشت و لغو شد؛ ۵۱ شاخه هنوز در `main` ادغام نشده‌اند. Flutter در PATH موجود نیست؛ پس از حل تعارض‌ها اجرای آزمون‌های Calendar و `flutter analyze` از `frontend/appflowy_flutter` و QA پلتفرم باز است. ادغام با انتخاب کورکورانهٔ یک طرف و حذف شاخه‌ها مجاز نیست. گام بعد: مقایسهٔ رفتار Calendar در دو طرف، حل تعارض و بررسی سایر شاخه‌ها. انتشار GitHub هنوز انجام نشده است.


## ادغام شاخهٔ قدیمی تاریخچه

- شاخهٔ `codex/p10-snapshot-revoke-4017dcb` و یادداشت محلی آن در تاریخچه حفظ شد. کنترل دسترسی جاری در `frontend/rust-lib/flowy-core/src/deps_resolve/document_deps.rs` بررسی عضویت و دریافت سند از سرور را دارد و برای فضای محلی و بازیابی کنترل‌های بعدی را نیز نگه می‌دارد؛ کد قدیمی جایگزین آن نشد. بررسی Cloud زنده و سناریوهای revoke باز است.


## ادغام تغییرات زیرجدول (۲۰۲۶-۱۲-۰۹)

- شاخهٔ `codex/hambaft-integrated` شامل ستون‌های محلی و زیرجدول مستقل با تغییرهای تازهٔ انتخاب دیتابیس کالا ترکیب شد. ترجمه‌های `apps/web/src/@types/translations/fa.json` و `en.json` و فایل‌های مرتبط زیر `apps/web/src/application/database-yjs/` و `apps/web/src/components/database/` ادغام شدند.
- بررسی: دو suite `related-subtables.test.ts` و `RowRelatedSubtables.native.test.tsx` با Jest، ۷/۷ موفق؛ `git diff --cached --check` موفق. QA فضای کاری واقعی و پایداری Cloud باز است. گام بعد: بررسی بقیهٔ شاخه‌ها و تعارض‌های آنها.


## زیرجدول مستقل فاکتور — انتخاب مستقیم کالا (منتشرشده، ۲۰۲۶-۱۲-۱۱)

- فرم ساخت زیرجدول مستقل اجازه می‌دهد دیتابیس کالا را مستقیماً انتخاب کنند؛ ساخت دیگر به Relation قبلی در فاکتور وابسته نیست. ستون Relation کالا هر ردیف را به حداکثر یک کالا محدود می‌کند و quantity/unit price روی ردیف مستقل می‌مانند. فایل‌ها در commit `9446ff4d5be`: `RelatedSubtableSetup.tsx`، `child-table-schema.ts`، آزمون‌ها و ترجمه‌های fa/en.
- دو suite هدفمند، ۱۰/۱۰ آزمون گذراندند و `git diff --check` موفق شد. Jest هشدار خروج اجباری worker داد. Build Vite در `/srv/hambaft/web-build-line-items-direct-20261209` تولید و در release `/srv/hambaft/web-release-line-items-direct-20261210` نصب شد. سرویس `hambaftstage-appflowy_web-1` روی release جدید است؛ Compose config و `nginx -t` موفق‌اند. `/`, `/login` و `/api/server-info` عمومی ۲۰۰ دادند؛ index و bundleهای اصلی، فارسی و انگلیسی با فایل‌های release بایت‌به‌بایت تطبیق شدند. Runtime config هم‌بافت حاضر است. نسخهٔ قبلی `/srv/hambaft/web-release-frappe-doctype-20261209` و تنظیم پیشین `hambaft.stage.yml.before-line-items-direct-20261210` حفظ شدند.
- commit تغییر در شاخهٔ اصلی محلی است؛ هیچ push به GitHub انجام نشد. QA با حساب واقعی، ساخت ردیف کالا و ذخیره/بازگشایی Cloud انجام نشده است. ESLint روی دو فایل پیاده‌سازی بدون خطا گذشت؛ فایل آزمون به‌دلیل ignore شدن بررسی نشد و lint یک هشدار برای همان فایل داد. ادامهٔ parity Frappe همچنان باز است: مهاجرت Relationهای قدیمی، فرم‌ها و layout، اعتبارسنجی، naming، مجوز فیلد/نقش و workflow؛ گام بعد بررسی انتخاب جدول فرزند موجود و اجرای QA واردشده است.

## هم‌ترازی DocType فریپ — گام زیرجدول مستقل (در حال انجام، ۲۰۲۶-۱۲-۰۹)

- مستند رسمی Frappe بررسی شد. محدوده و ماتریس نگاشت فیلد، چیدمان، child table، اعتبارسنجی، naming، دسترسی و گردش‌کار در `doc/frappe-doctype-parity.fa.md` ثبت شده است. این کار نصب Frappe یا اجرای controller پایتون نیست و نباید شکاف‌های backend به‌صورت UI ساختگی پوشانده شوند.
- در گام پایه، مسیر زیرجدول مستقل به‌صورت دیتابیس/نمای معمول AppFlowy ساخته شد: Relation به کالا، تعداد و قیمت واحد؛ دیتابیس تازه ردیف نمونه ندارد و عنوان اجباری فقط در نما پنهان می‌شود. مهاجرت پیوندهای مستقیم قدیمی در بخش انتشار ۲۰۲۶-۱۲-۱۱ پایین‌تر ثبت شده است.
- فایل‌های کد این گام در `apps/web/src/application/database-yjs/child-table-schema.ts`، `apps/web/src/application/services/js-services/http/page-default-creation.ts` و اجزای تنظیم زیرجدول/ترجمه هستند؛ سند نگاشت `doc/frappe-doctype-parity.fa.md` است. آزمون سه suite هدفمند ۲۷/۲۷ گذشت؛ ESLint هدفمند و `git diff --check` موفق‌اند و JSON ترجمه‌های fa/en معتبر است. Vite 6.4.2 با ۱۰٬۳۱۴ ماژول در ۱۱:۰۹ build شد؛ خروجی ۴۷ MiB است و smoke محلیِ index و سه دارایی اصلی ۲۰۰ داد. هشدارهای Browserslist، کلاس Tailwind و import پویا ثبت شدند؛ Jest هشدار force-exit worker داشت. QA فضای کاری واردشده و ذخیرهٔ Cloud انجام نشده است.
- commit محلی `d42a32f5d34` با عنوان فارسی ثبت شد؛ هیچ push به GitHub انجام نشد. release `/srv/hambaft/web-release-frappe-doctype-20261209` با mount سرویس `hambaftstage-appflowy_web-1` فعال است. نسخهٔ قبلی `/srv/hambaft/web-release-native-subtable-20261209-r2` و پشتیبان `hambaft.stage.yml.before-frappe-doctype-20261209` حفظ شدند. `nginx -t`، مسیرهای عمومی `/`، `/login` و `/api/server-info` و سه دارایی اصلی همگی ۲۰۰ شدند؛ runtime config و mount فعال بررسی شد. Playwright مرورگر نداشت و دریافت Chromium از میزبان رسمی با ۴۰۳ منطقه‌ای رد شد؛ آزمون مرورگر زنده انجام نشد.
- گام بعد از انتشار مهاجرت: QA واردشده برای ساخت/ویرایش/بازخوانی و مجوز Cloud، سپس سازندهٔ schema و چیدمان/زبانهٔ DocType. پذیرش چندکاربر و persistence Cloud تأیید نشده است؛ انتشار این برش parity کامل DocType نیست.

## DocType فریپ — مهاجرت پیوندهای قدیمی به ردیف فرزند (منتشرشده، ۲۰۲۶-۱۲-۱۱)

- `RelatedSubtableSetup.tsx` پیوند هر کالای قدیمی را از ردیف فاکتور می‌خواند، با `initialDatabaseRow` و `createCloudRow` یک Row مستقل در دیتابیس اقلام می‌سازد، Relation کالای همان Row را تنظیم و شناسهٔ Row فرزند را به Relation فاکتور اضافه می‌کند. شناسه‌ها از دیتابیس/فیلد/فاکتور/کالا به‌صورت قطعی ساخته می‌شوند؛ مقصد مهاجرت تا پایان ذخیره می‌ماند و خطا یا نبود دسترسی، فیلد قدیمی را آشکار و دست‌نخورده نگه می‌دارد. مسیر از کنترل نوشتن Cloud موجود عبور می‌کند؛ سرویس یا ACL تازه‌ای شبیه‌سازی نشده است.
- فایل‌ها: `apps/web/src/application/database-yjs/related-subtables.ts`، `child-table-schema.ts`، `related-subtable-view-settings.ts`، `selector.ts`، `apps/web/src/components/database/components/settings/RelatedSubtableSetup.tsx` و `__tests__/RelatedSubtableSetup.test.tsx`. آزمون هدف ۷/۷ گذشت؛ ESLint هدفمند و `git diff --check` موفق‌اند. تایپ‌چک با importهای بخش زیرجدول در فایل‌های تغییرکرده خطا نداشت؛ سه خطای بیرون از این دامنه در `dispatch.ts`، `template/store.ts` و `chat-input/related-views/index.tsx` باقی است. Jest با هشدار شناخته‌شدهٔ force-exit worker پایان یافت.
- بیلد نهایی Vite 6.4.2 با ۱۰٬۳۱۴ ماژول، ۷:۳۴ و خروجی ۴۷ MiB موفق شد. هشدارهای Browserslist، کلاس‌های مبهم Tailwind، import پویای مشترک و اندازهٔ chunkها باقی‌اند. release `/srv/hambaft/web-release-line-items-migration-20261211` روی `hambaftstage-appflowy_web-1` فعال است؛ نسخهٔ قبلی `/srv/hambaft/web-release-line-items-direct-20261210` و پشتیبان `/root/hambaft-deployment/cloud/hambaft.stage.yml.before-line-items-migration-20261211` حفظ شده‌اند. Compose config و `nginx -t` موفق‌اند. `/`، `/login` و `/api/server-info` پاسخ ۲۰۰ دادند؛ index و bundleهای اصلی، bundle کد مهاجرت و فایل ترجمهٔ فارسی با release بایت‌به‌بایت برابر شدند.
- هیچ push به GitHub انجام نشد. QA با حساب واردشده برای ساخت/بازگشایی دادهٔ Cloud و تعارض دو کاربر انجام نشده است؛ بنابراین پذیرش چندکلاینت و پایداری سرویس Cloud هنوز باز است. گام بعد: QA واردشده، سپس سازندهٔ schema و چیدمان/زبانهٔ DocType در مدل Database/DatabaseView؛ بعد validation/naming سمت سرور، دسترسی نقش/فیلد و workflow. این انتشار parity کامل DocType نیست.

## DocType فریپ — ترتیب ویژگی‌های زبانه‌های ردیف (منتشرشده، ۲۰۲۶-۱۲-۱۲)

- ویرایش چیدمان اکنون ترتیب ویژگی‌های انتخاب‌شده در هر گروه/زبانه را با دکمه‌های بالا/پایین تغییر می‌دهد. `DatabaseRowProperties` ترتیب ذخیره‌شده را هنگام نمایش رعایت می‌کند و برای subset چیدمان، drag سراسری ستون‌ها را خاموش می‌کند تا ترتیب schema اصلی ناخواسته تغییر نکند. دکمه‌های تازه حداقل سطح لمس ۴۴ پیکسلی دارند و کلیدهای فارسی/انگلیسی به ترجمهٔ وب افزوده شدند.
- فایل‌ها: `apps/web/src/application/database-yjs/row-page-layout.ts` و آزمون آن؛ `apps/web/src/components/database/components/database-row/DatabaseRowProperties.tsx`؛ `RowPageSections.tsx` و آزمون آن؛ `apps/web/src/@types/translations/fa.json` و `en.json`.
- دو suite هدفمند، ۱۵/۱۵ آزمون گذراندند؛ ESLint هدفمند، `git diff --check` و JSON/کلیدهای تازهٔ ترجمهٔ fa/en موفق شدند. `pnpm type-check` کامل روی HEAD فعلی با خطاهای متعدد در بخش‌های موجود پروژه شکست خورد؛ آزمون TypeScript محدود به سه فایل تغییرکرده نیز ۵۶ خطای importشده در `dispatch.ts`، تنظیمات نما، خروجی template، Gallery/Board و بخش‌های دیگر نشان داد، اما هیچ diagnostic در سه فایل تغییرکرده نداشت. `pnpm i18n:fa:check` به اختلاف پیشین placeholder در `mcp.setup.chatgpt.step4` رسید (`@هم‌بافت` در برابر `@Hambaft`) که به این تغییر مربوط نیست. build Vite 6.4.2 با ۱۰٬۳۱۴ ماژول، heap چهار گیگابایتی، ۱۵:۵۳ و خروجی ۴۷ MiB موفق شد. هشدارهای Browserslist، سه کلاس Tailwind، import پویای مشترک و chunkهای بزرگ ثبت شدند.
- release `/srv/hambaft/web-release-row-tab-order-20261212` از طریق سرویس `hambaftstage-appflowy_web-1` روی `https://app.hambaft.ir` فعال شد. backup تنظیمات در `/root/hambaft-deployment/cloud/hambaft.stage.yml.before-row-tab-order-20261212` و release قبلی `/srv/hambaft/web-release-line-items-migration-20261211` برای بازگشت حفظ شدند. Compose config و `nginx -t` موفق‌اند؛ `/`، `/login` و `/api/server-info` همگی HTTP 200 دادند. index، JS اصلی، common، CSS، Database، ترجمهٔ فارسی و انگلیسی با release بایت‌به‌بایت برابر شدند؛ bundle فارسی سه کلید جدید ترتیب را دارد.
- QA تعاملی با حساب workspace واقعی در دسترس نبود؛ بنابراین عملکرد ذخیره و بازخوانی چیدمان از Cloud در نشست واقعی تأیید نشده است. type-check کامل پروژه همچنان با خطاهای موجود شکست می‌خورد؛ نتیجه سبز تلقی نمی‌شود. هیچ push به GitHub انجام نشد. گام بعد طبق نقشهٔ DocType: آزمون واردشدهٔ create/edit/reload/ACL برای زیرجدول، سپس ادامهٔ سازندهٔ schema و پوشش فیلدها؛ validation/naming سمت سرور و role/field permission و workflow همچنان مراحل باز هستند.

## ممیزی قرارداد نوع‌فیلد DocType (۲۰۲۶-۱۲-۱۲)

- مستند رسمی Field Types فریپ با enumهای کد مقایسه شد. وب AppFlowy شناسه‌های ۰–۱۹ دارد؛ enumهای عملیاتی Collab و Rust database2 در checkout جاری هر دو ۰–۱۴ هستند، هرچند `Field.field_type` و کلیدهای type option در Collab عدد خام هستند. نتیجهٔ این ممیزی برای پیشگیری از معرفی نوع ناسازگار در `doc/frappe-doctype-parity.fa.md` ثبت شد.
- `FieldPB::new` عدد خام را به enum محلی تبدیل می‌کرد؛ `impl_into_field_type!` برای مقدار ناشناخته RichText می‌سازد. از commit `12a5bcac662` نوشتن native برای شناسه‌های خارج از ۰–۱۴ در مسیر سلول مستقیم/changeset/bulk، مقدار اولیهٔ ردیف، پاک‌کردن سلول/فیلد، حذف/تکثیر فیلد، تغییر type option/نوع و automation محلی fail-closed است. commit جاری `raw_field_type=8` را افزوده و از ساخت type option ساختگی RichText جلوگیری می‌کند. شناسه‌های Collab ناشناخته پیش از APIهای عملیاتی هنوز renderer یا type option بومی ندارند؛ Formula/Rollup در Flutter فعلی با marker `ViewPB.extra` و RichText backing field نگه داشته می‌شوند و migration جدا می‌خواهند.
- binding Dart با مولد پین‌شدهٔ `protoc_plugin 21.1.2` تولید شد و آزمون round-trip موقت مقدار خام ۱۵ را همراه marker Relation حفظ کرد. Flutter اکنون شناسهٔ خام را می‌سنجد: جدول و کارت برای ID ناشناخته پیام محدودیت می‌دهند و ویرایش type option و تعویض نوع را نمی‌پذیرند؛ آزمون واحد برای شناسهٔ خام افزوده شد. Flutter/Dart در میزبان نصب نیستند، پس تست و تحلیل Flutter این گام اجرا نشد؛ `git diff --check` اجرا می‌شود. آزمون دائمی Rust اضافه شده، اما اجرای Cargo برای ساخت RocksDB از منبع به مرحلهٔ اجرای تست نرسید؛ نتیجهٔ Rust باز است. گام بعد: آزمون Rust و QA پروتکل؛ هیچ نوع تازه‌ای پشتیبانی‌شده اعلام نمی‌شود. QA واقعی Cloud و زیرجدول با نشست واردشده همچنان باز است.

## DocType فریپ — توضیح ویژگی‌ها (منتشرشده، ۲۰۲۶-۱۲-۱۲)

- برای هر فیلد دیتابیس، توضیح در metadata همان فیلد Yjs ذخیره می‌شود، از منوی ویژگی قابل‌ویرایش است و در tooltip نام ویژگیِ جزئیات ردیف نمایش می‌یابد. توضیح هنگام duplicate حفظ می‌شود و تغییرش undo/redo دارد. فیلدهای سیستمی CreatedBy/LastEditedBy هم توضیح می‌گیرند، اما type switch برایشان باز نمی‌شود. کلیدهای فارسی و انگلیسی اضافه شدند.
- فایل‌ها: `apps/web/src/application/types.ts`، `database-yjs/dispatch.ts` و `dispatch/field.ts`، `field-metadata-history.test.tsx`، `PropertyMenu.tsx`، `RowPropertyPrimitive.tsx`، `FormulaEditorPopover.test.tsx` و ترجمه‌های وب fa/en. آزمون تاریخچه ۹/۹ و آزمون منوی ویژگی ۳/۳ گذشتند؛ ESLint هدفمند، parse JSON هر دو زبان و `git diff --check` موفق شدند. Vite 6.4.2 با ۱۰٬۳۱۵ ماژول در ۹:۰۱ و خروجی ۴۷ MiB ساخت شد. هشدارهای Browserslist، کلاس‌های مبهم Tailwind، import پویای مشترک و chunkهای بزرگ باقی‌اند؛ تایپ‌چک کامل در این برش اجرا نشد.
- release نهایی `/srv/hambaft/web-release-doctype-field-description-20261212-r2` از mount سرویس `hambaftstage-appflowy_web-1` روی `https://app.hambaft.ir` فعال است؛ این build commit محلی `0717695895c` برای حذف رندر تکراری زیرجدول را نیز شامل می‌شود. release قبلی `/srv/hambaft/web-release-field-description-20261212` و نسخهٔ پیش از توضیحات `/srv/hambaft/web-release-row-tab-order-20261212` حفظ شدند. backup تنظیمات پیش از انتشار نهایی در `/root/hambaft-deployment/cloud/hambaft.stage.yml.before-doctype-r2-20261212` است. Compose config و `nginx -t` موفق‌اند؛ `/`، `/login` و `/api/server-info` همگی ۲۰۰ دادند. سه دارایی اصلی index و bundle فارسی با release تطبیق بایت‌به‌بایت شدند و متن تازه در bundle فارسی دیده شد.
- هیچ push به GitHub انجام نشد. QA تعاملی با حساب workspace و ذخیره/بازخوانی Cloud بررسی نشد؛ metadata از مدل مشترک Yjs استفاده می‌کند، اما آزمون چندکاربر و workspace واقعی همچنان باز است. مرحلهٔ بعد طبق ممیزی، قرارداد wire و round-trip انواع FieldType بین وب، Collab و کلاینت native است؛ سپس اعتبارسنجی سمت سرور، naming، مجوز فیلد/نقش و workflow.

## سایت هم‌بافت — صفحه‌های معرفی مخاطبان (جزئی، ۲۰۲۶-۱۲-۰۹)

- ساختار صفحه‌های عمومی Notion شامل خانه، محصول، سازمان‌ها، قیمت، قالب‌ها، راهنما و مشتریان مرور شد. در هم‌بافت، مسیرهای فارسی `/for`، `/for/small-business`، `/for/startups`، `/for/enterprise` و `/for/developers` با متن، نمونهٔ رابط و توکن‌های خود سایت اضافه شدند؛ تصویر یا نشان Notion و ادعای مشتریان آن کپی نشده است. صفحهٔ خانه نیز سه نمونهٔ کاربردی دارد.
- فایل‌ها: `apps/website/app/for/page.tsx`، `apps/website/app/for/[slug]/page.tsx`، `apps/website/components/product/hambaft-audience-page.tsx`، `apps/website/components/product/hambaft-use-case-showcase.tsx`، `apps/website/lib/hambaft-audiences.ts`، `apps/website/lib/config/navigation.tsx`، `apps/website/lib/config/footer.tsx`، `apps/website/components/layout/nav/drawer-nav.tsx`، `apps/website/lib/hambaft-site-metadata.ts`، `apps/website/cypress/e2e/hambaft-audience-pages-fa.cy.ts`، `apps/website/cypress/e2e/hambaft-homepage-fa.cy.ts`، `apps/website/cypress/e2e/hambaft-mobile-nav-fa.cy.ts` و `apps/website/scripts/tests/hambaft-search-policy.test.mjs`.
- بررسی‌ها: `next build --no-lint` موفق و ۲۲۶ مسیر تولید شد؛ ESLint هدفمند و Prettier موفق؛ آزمون سیاست جست‌وجو ۲/۲؛ Cypress صفحه‌های مخاطبان ۹/۹، خانه ۲/۲ و منوی موبایل ۱/۱، جمعاً ۱۲/۱۲. هشدارهای موجود شامل نبود اختیاری `sharp`، دادهٔ قدیمی Browserslist و مسیر پویای تعرفهٔ Cloud باقی‌اند.
- محدودیت و گام بعد: هنوز سایت تازه منتشر نشده است. زرین‌پال merchant ID و backend امن سفارش/تأیید پرداخت و اشتراک ندارد؛ قیمت فقط برای معرفی نمایش داده می‌شود و پرداخت واقعی فعال نیست. پس از ادغام ورک‌تری‌های هم‌بافت، شاخهٔ نتیجه بازبینی و به GitHub فرستاده شود؛ فروش واقعی پس از فراهم‌شدن پذیرندگی و backend پیگیری شود.

## وب — ردیف مستقل زیرجدول و دسترسی به ویرایش چیدمان (در حال انجام، ۲۰۲۶-۱۲-۰۹)

- کاربر تأیید کرد هر ردیف والد باید زیرجدولی با ردیف‌های مستقل، فیلدهای خودش مانند تعداد و قیمت، و Relation هر ردیف به جدول کالا داشته باشد. پیاده‌سازی فعلی Relation را مستقیماً به جدول کالا وصل می‌کند؛ بنابراین همان schema و ردیف‌های کالا را نشان می‌دهد و نیاز تازه را برآورده نمی‌کند. دادهٔ فعلی نباید با تغییر marker یا پاک‌کردن Relation بازنویسی شود.
- چیدمان ردیف: وقتی حل نمای پیش‌فرض دیتابیس مقدار خالی می‌دهد، `RowPageSections.tsx` نمای جاری را با `loadViewMeta` معتبر می‌کند و امکان ویرایش را نشان می‌دهد؛ ذخیره در نمای قفل‌شده یا بدون مجوز نوشتن رد می‌شود. در حالت fallback تنظیمات روی همان نمای جاری ذخیره می‌شوند، نه لزوماً همهٔ نماهای دیتابیس. آزمون Jest `RowPageSections.test.tsx` هشت مورد از جمله ذخیره در fallback و جلوگیری از ذخیره در نمای قفل‌شده را گذراند.
- آزمون `useRowOrdersSelector.progressive.test.tsx -t 'unfiltered grid restricted'` نشان داد Grid بدون فیلتر پس از تغییر عضویت و تهی‌شدن دامنه فقط شناسه‌های مرتبط را نشان می‌دهد. مشکل تأییدشدهٔ مدل داده با محدودکردن این Grid حل نمی‌شود. آزمون‌ها با `--forceExit` پایان یافتند؛ `git diff --check` موفق است.
- گام بعد: طراحی و پیاده‌سازی دیتابیس واسط واقعی با شناسهٔ پایدار و ردیف‌های مستقل، ستون Relation به کالا، مالکیت هر ردیف والد، مجوز هر دو دیتابیس، همگام‌سازی و بازیابی عملیات ناقص؛ مهاجرت یا نمایش رابطه‌های قبلی بدون حذف داده و تضمین نگهداری در برابر دو کاربر هم‌زمان لازم است. سپس آزمون کامل create/edit/reload/permissions و انتشار. build و انتشار این اصلاح جزئی انجام نشده‌اند.

## وب — انتشار زیرجدول با نمای اصلی (جزئی، ۲۰۲۶-۱۲-۰۹)

- کد اپ از commit `8428e5821a7` در `/srv/hambaft/web-release-native-subtable-20261209-r2` با Vite 6.4.2 و ۱۰٬۳۱۳ ماژول ساخته و روی `app.hambaft.ir` فعال شد. تنظیم آدرس سرویس در index تزریق شد؛ نسخهٔ قبلی `/srv/hambaft/web-release-grid-freeze-20261208` و پشتیبان `hambaft.stage.yml.before-native-subtable-20261209` برای بازگشت حفظ شدند. تنها سرویس `appflowy_web` بازسازی شد.
- آزمون محلی فایل ورودی و سه فایل اصلی JS/CSS، سپس `/app`، همان فایل‌ها و `/api/server-info` عمومی همگی ۲۰۰ بودند. Playwright بدون ورود، صفحهٔ فارسی/RTL را با تنظیم هم‌مبدأ و بدون خطای console، درخواست ناموفق یا درخواست به `test.appflowy.cloud` بار کرد. آزمون‌های کد در بخش بعد ثبت‌اند. build هشدار Browserslist، کلاس Tailwind و اندازهٔ chunk دارد؛ type-check کامل با کد ۱۴۳ و بدون نتیجه متوقف شد.
- آزمون حساب واقعی و ساخت/پیوند ردیف در Cloud انجام نشده است. گام بعد: QA ورود با workspace واقعی، بررسی جدول خالی و پر، تغییر زبانه، ویرایش، قفل و مجوز مقصد، ساخت ردیف و بازگشت پس از به‌روزرسانی صفحه.

## وب — ادغام نمای اصلی برای زیرجدول مرتبط (در حال بررسی، ۲۰۲۶-۱۲-۰۹)

- بخش‌های مرتبط از commit `370e7cfd3eb` شاخهٔ `codex/subtable-row-content` با چیدمان و زبانه‌های فعلی ادغام شدند: `RowRelatedSubtables.tsx` از `Database` و `DatabaseViews` استفاده می‌کند، با شناسه‌های Relation دامنهٔ ردیف‌ها محدود می‌شود و هنگام ساخت ردیف، پیوند از مسیر Relation ثبت می‌شود. بارگذاری گروه‌ها محدود و همگام‌سازی metadata گروه برای زیرجدول خاموش است؛ کنترل مجوز و قفل نمای مقصد، همگام‌سازی سند و بازگرداندن خطای پیوند حفظ شده‌اند. زیرجدول در محتوای ردیف است و برای گروه/زبانهٔ تنظیم‌شده قابل انتخاب است.
- فایل‌های فنی: `application/database-yjs/{context.ts,selector.ts,dispatch/row.ts}`، `components/database/{Database.tsx,components/database-row/RowRelatedSubtables.tsx,grid/GridGroupingContext.tsx,list/ListGroupingContext.tsx}`، `components/editor/components/blocks/database/components/DatabaseContent.tsx` و آزمون‌های `useRowOrdersSelector.progressive.test.tsx` و `RowRelatedSubtables.native.test.tsx`.
- آزمون‌ها: دو مجموعهٔ قبلی ۲۶/۲۶، آزمون مجزای تغییر دامنهٔ والد ۱/۱ و آزمون نمایش Database بدون آکاردئون با mock مرزها ۱/۱. Jest با `--forceExit` پایان یافت. `git diff --check` موفق؛ کنترل متمرکز قواعد hook و فاصله‌گذاری موفق. `tsc --noEmit --project tsconfig.web.json --pretty false` پس از حدود ۱۱ دقیقه با کد ۱۴۳ و بدون نتیجه متوقف شد. build تولیدی در حال اجراست؛ آزمون مرورگر با حساب واردشده هنوز انجام نشده است.
- گام بعد: تأیید build، کنترل فایل و تنظیم دامنه، انتشار سرویس وب و تست عمومی؛ سپس بررسی واقعی workspace، ویرایش سلول و ساخت/پیوند ردیف، تغییر مجوز، نماها و گروه‌ها. تا این بررسی‌ها ادعای parity کامل نشود.

## وب — زیرجدول اصلی و تنظیم زبانه‌های صفحهٔ ردیف (در حال انجام، ۲۰۲۶-۱۲-۰۹)

- به درخواست کاربر نمایش آکاردئونی پذیرفته نشد و انتشار آزمایشی `/srv/hambaft/web-release-row-subtables-20261208-r2` بازگردانده شد؛ نسخهٔ فعال `/srv/hambaft/web-release-grid-freeze-20261208` است. تست مرورگر عمومی انتشار آزمایشی ۲۰۰ و بدون خطای console بود اما با حساب واقعی آزمایش نشد. swap موقت build جمع شد.
- افزودن گروه ویژگی اکنون حالت زبانه‌ای صفحهٔ ردیف را فعال می‌کند؛ `apps/web/src/components/database/components/database-row/RowPageSections.tsx` و آزمون `__tests__/RowPageSections.test.tsx`. آزمون هدفمند Jest برای شش رفتار با موفقیت گذشت؛ Jest با `--forceExit` پایان یافت.
- اتصال واقعی `Database` و `DatabaseViews` برای زیرجدول هنوز انجام نشده است. Grid اصلی باید عضویت ردیف‌های Relation را اعمال کند و ساخت ردیف جدید، رابطهٔ همان ردیف والد را به شکل امن ثبت کند؛ مجوز و قفل دیتابیس مقصد نیز باید کنترل شوند. تا تکمیل این مسیر و آزمون workspace واقعی، زیرجدول و انتشار جدید تأییدشده نیستند. گام بعد: پیاده‌سازی دامنهٔ ردیف‌های مرتبط و ساخت/پیوند اتمی یا با خطای قابل بازیابی برای میزبان Database موجود، سپس QA زبانه‌ها و انتشار.

## صفحهٔ اصلی هم‌بافت — نمایش نمونه‌های کاربرد تیمی (جزئی، ۲۰۲۶-۱۲-۰۸)

- سه کارت راست‌چین برای مدیریت پروژه، برنامه‌ریزی محتوا و فاکتور فروش به خانه اضافه شد؛ هر کارت به راهنمای فارسی همان کاربرد می‌رود. متن‌ها نمونهٔ کاربردند و از لوگو، آمار یا نقل‌قول مشتری استفاده نمی‌کنند. دادهٔ کارت‌ها با صفحهٔ `/use-cases` مشترک است و رنگ و فاصله‌گذاری از توکن‌های موجود سایت می‌آید.
- فایل‌های تغییرکرده در commit `616378eb29dbb75c852ac56b7e6819b0b778e9d1`: `apps/website/app/page.tsx`، `apps/website/app/use-cases/page.tsx`، `apps/website/components/product/hambaft-use-case-showcase.tsx`، `apps/website/lib/hambaft-use-cases.ts`، `apps/website/cypress/e2e/hambaft-homepage-fa.cy.ts`، `apps/website/cypress/e2e/hambaft-site-regressions.cy.ts`، این برنامه و `doc/notion-feature-parity-roadmap.fa.md`.
- بررسی‌های build و پیش از انتشار: lint هدفمند بدون هشدار؛ Prettier و `git diff --check` موفق. `NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/next build --no-lint` با Next.js 14.2.35، type-check و ۲۲۱ مسیر موفق شد. Cypress روی Standalone: خانه در موبایل/دسکتاپ ۲/۲ و regressionهای راهنما/قالب/جست‌وجو/فیلتر ۴/۴؛ CSSهای خانه ۳/۳ پاسخ ۲۰۰. Cypress عمومی پس از فعال‌سازی r5: ۶/۶. هشدار build: `sharp` اختیاری نصب نیست، Browserslist قدیمی است و `/pricing` قدیمی برای قیمت Cloud از fallback استفاده می‌کند.
- انتشار تأیید شد: نشان commit در `/srv/hambaft/website-product-pages-20261208-r5.commit` به `616378eb29dbb75c852ac56b7e6819b0b778e9d1` اشاره می‌کند؛ `hambaft-website.service` از `/srv/hambaft/website-product-pages-20261208-r5` فعال است و r4 برای rollback حفظ شده. هفت مسیر `/`، `/use-cases`، `/plans`، `/product/all-features`، `/updates`، `/help` و `/sitemap.xml` پاسخ ۲۰۰ دادند و `node apps/website/scripts/check-deployed-hambaft-site.js` ممیزی ۳۳ مسیر فارسی sitemap را گذراند. پس از کشف EACCES در cache مربوط به sitemap، مالکیت تمام `.next/cache` به `www-data:www-data` اصلاح و سرویس دوباره راه‌اندازی شد؛ دو درخواست sitemap اندازهٔ یکسان (۲۰۶۸ بایت) و ۳۳ نشانی دادند، cache اکنون متعلق به `www-data` است و لاگ پس از راه‌اندازی خطای تازه‌ای ندارد. DNS و Nginx تغییر نکردند.
- گام بعد فروش: پس از آماده‌شدن پذیرندگی و شناسهٔ زرین‌پال، backend امن برای ایجاد/تأیید پرداخت و فعال‌سازی/لغو اشتراک و مقصد واقعی درخواست فروش سازمانی را تکمیل و QA کنید. کاربر فرمول قیمت را تأیید کرده، اما پرداخت و جمع‌آوری اطلاعات مشتری هنوز فعال نیست.

## سایت هم‌بافت — بازطراحی صفحهٔ اصلی با الگوی معرفی Notion (جزئی، ۲۰۲۶-۱۲-۰۸)

- از ساختار صفحهٔ اصلی رسمی Notion — تیتر مرکزی، نمایش محصول، بخش‌های توضیح قابلیت و دعوت به اقدام — برای چیدمان استفاده شد؛ رنگ، تایپوگرافی و اجزای صفحه با توکن‌های خود هم‌بافت، فارسی و راست‌چین باقی ماندند. [صفحهٔ اصلی Notion](https://www.notion.com/)
- خانه اکنون پیوند فهرست فارسی امکانات، CTA اصلی ورود به نسخهٔ وب و CTA دوم به هاب محصول دارد. پیش‌نمایش پروژه به قاب فضای کار گسترش یافت و سه ردیف آن با «نمونهٔ نمایشی» مشخص است. بخش قابلیت‌ها، فضای فارسی، تعرفه، راهنما و CTA پایانی حفظ شدند. لوگو، آمار مشتری یا قابلیت عامل ابریِ تأییدنشده افزوده نشد.
- فایل‌ها: `apps/website/app/page.tsx`، `components/product/main-download.tsx`، `components/product/hambaft-home-guide.tsx`، `components/shared/hero-desc.tsx`، `styles/product.scss` و آزمون تازهٔ `cypress/e2e/hambaft-homepage-fa.cy.ts`.
- بررسی‌ها: Next.js 14.2.35 با lint و بررسی نوع‌ها موفق و ۲۲۱ مسیر ساخته شد؛ آزمون Node هدفمند ۱۱/۱۱؛ Cypress محلی صفحهٔ خانه ۲/۲، صفحات محصول ۱۷/۱۷ و تعرفه ۳/۳؛ Cypress صفحهٔ خانه روی دامنهٔ عمومی ۲/۲؛ ممیزی sitemap عمومی ۳۳/۳۳. هشت مسیر مهم release و CSS آن نیز با کاربر `www-data` پاسخ ۲۰۰ دادند. قیمت Plus/Business با فرمول تأییدشدهٔ کاربر محاسبه و نشان داده می‌شود، اما پرداخت واقعی هنوز خاموش است.
- انتشار: release `website-product-pages-20261208-r4` اکنون فعال است و r3 برای rollback باقی مانده؛ DNS و Nginx تغییر نکردند. اجرای قبلی `home-fa.cy.ts` پیش از پایان، چهار خطا در راهنمای زیرجدول، جست‌وجوی قالب و فیلتر/جست‌وجوی تازه‌ها نشان داد. بررسی تشخیصی بعدی، بارگیری اسکریپت‌ها و فعال‌بودن ورودی جست‌وجو را بدون خطای جاوااسکریپت یا CSP تأیید کرد؛ آزمون‌های متمرکز همان چهار رفتار پس از روشن‌کردن نشانی مقصد و انتظار مناسب برای ناوبری، روی Standalone به ۴/۴ رسیدند. اجرای کامل فایل قدیمی `home-fa.cy.ts` هنوز باز است.
- گام بعد فروش: پذیرندگی و شناسهٔ پذیرندهٔ زرین‌پال، backend امن برای ایجاد/تأیید پرداخت و فعال‌سازی/لغو اشتراک، و مقصد درخواست سازمانی لازم‌اند. تا آن زمان دکمهٔ خرید و فرم سرنخ فعال نمی‌شوند.

## وب — حذف زیرجدول از فهرست ویژگی‌های ردیف (جزئی، ۲۰۲۶-۱۲-۰۸)

- ویژگی Relation علامت‌خورده به‌عنوان زیرجدول، در صفحهٔ معمولی که نمایش زیرجدول در محتوا ممکن است از ویژگی‌های ردیف حذف می‌شود؛ داده و Relation باقی می‌مانند. فایل `apps/web/src/components/database/components/database-row/DatabaseRowProperties.tsx`. حالت تاریخچه، قالب و محیط‌های فاقد نمایش زیرجدول رفتار قبلی را حفظ می‌کنند.
- `git diff --check` موفق است. آزمون `RowPageSections.test.tsx` پس از انتظار بدون خروجی متوقف شد؛ اجرای آن باید پیش از انتشار تکرار شود. Grid اصلی هنوز به زیرجدول متصل نشده است.

## وب — جابه‌جایی زیرجدول صفحهٔ ردیف (در حال بررسی، ۲۰۲۶-۱۲-۰۸)

- زیرجدول‌های بدون زبانه پس از نظرات و پیش از محتوای سند، باز و با عنوان خود نمایش داده می‌شوند؛ زیرجدول‌های اختصاص‌یافته به زبانه در همان زبانه باقی می‌مانند. فایل‌ها: `RowPageSections.tsx`، `RowRelatedSubtables.tsx` و آزمون `RowPageSections.test.tsx`.
- آزمون `jest src/components/database/components/database-row/__tests__/RowPageSections.test.tsx --runInBand --no-coverage` پس از بیش از دو دقیقه بدون خروجی در محیط با swap پر متوقف شد؛ `git diff --check` موفق است. جدول فعلی همچنان پیاده‌سازی مرتبط موجود است و Grid اصلی نیست؛ جایگزینی امن Grid و بررسی حساب واقعی و انتشار باز است. تنظیم آدرس سرویس در نسخهٔ فعال `/srv/hambaft/web-release-grid-freeze-20261208/index.html` اصلاح و پاسخ عمومی بررسی شد؛ انتشارهای بعدی باید تنظیم runtime را در index تزریق کنند.

## سایت معرفی هم‌بافت — مرزبندی صفحهٔ Sites و انتشار عمومی (جزئی، ۲۰۲۶-۱۲-۰۸)

- [تعرفهٔ رسمی Notion](https://www.notion.com/pricing) قابلیت Sites، تنظیمات SEO و فرم روی سایت را فهرست می‌کند؛ در inventory این checkout، Notion Sites، دامنهٔ اختصاصی و Forms on sites غایب‌اند و لینک عمومی فرم برای پاسخ‌دهندهٔ بدون دسترسی هنوز پشتیبانی نمی‌شود. به همین دلیل صفحهٔ فارسی /product/sites به‌عنوان شرح وضعیت و مرز قابلیت ساخته شد، نه وعدهٔ سایت‌ساز.
- متن صفحه روشن می‌کند hambaft.ir سایت معرفی محصول است و نشانهٔ وجود سایت‌ساز در فضای کار کاربران نیست. تفاوت صفحهٔ عمومی/اشتراک‌گذاری با وب‌سایت کامل، دامنهٔ اختصاصی، تنظیم SEO و فرم قابل‌پاسخ‌گویی بدون دسترسی توضیح داده می‌شود. مسیر به محصول، منوی محصول، پاورقی و sitemap وصل است و در تعرفه زیر گروه ویژگی‌های محدود/وابسته به نسخه قرار دارد.
- فایل‌ها: apps/website/lib/hambaft-product.ts، apps/website/app/plans/page.tsx، apps/website/lib/config/navigation.tsx، apps/website/lib/config/footer.tsx، apps/website/lib/hambaft-site-metadata.ts، آزمون‌های Cypress محصول/تعرفه، آزمون scripts/tests/hambaft-search-policy.test.mjs و همین plan/roadmap.
- صفحه و مسیر sitemap در build تولیدی و ممیزی ۳۳ مسیرهٔ دامنهٔ عمومی بررسی شدند؛ release r4 در بخش بازطراحی صفحهٔ اصلی ثبت شده است. پرداخت واقعی همچنان به پذیرندگی/شناسهٔ زرین‌پال، backend امن سفارش و اعمال اشتراک و مقصد تماس سازمانی نیاز دارد؛ صفحهٔ Sites جایگزین این مسیر فروش نیست.

## سایت معرفی هم‌بافت — معرفی خودکارسازی دیتابیس (جزئی، ۲۰۲۶-۱۲-۰۸)

- صفحهٔ فارسی /product/automations به معرفی محصول، navigation، پاورقی و sitemap افزوده شد. محتوای آن با پیاده‌سازی فعلی منطبق است: قاعدهٔ محلی و یک‌باره با محرک دستی یا تغییر مستقیم چک‌باکس/متن، شرط چک‌باکس/خالی‌بودن متن/مقایسهٔ عددی و اقدام محدود روی همان ردیف برای تنظیم چک‌باکس، متن یا عدد. مجوزهای فضای کار در خود قابلیت حفظ می‌شوند.
- دامنهٔ پشتیبانی شفاف است: این رابط فقط در نسخهٔ نصبی و فضای کار محلی در دسترس است؛ اجرای وب یا Cloud، زمان‌بندی، تحویل پایدار و retry پس از خطا آماده نیستند. در تعرفه نیز زیر گروه قابلیت‌های محدود/وابسته به نسخه قرار دارد و به‌عنوان مزیت تضمین‌شدهٔ پلن پولی فروخته نمی‌شود. قیمت‌های قبلاً تأییدشدهٔ Plus و Business با فرمول یک‌دهم معادل ریالی مرجع ثابت مانده‌اند؛ مبالغ سالانه به‌ازای هر نفر به‌ترتیب ۳۶٬۰۰۰٬۰۰۰ و ۷۲٬۰۰۰٬۰۰۰ ریال است.
- فایل‌های این بخش: apps/website/lib/hambaft-product.ts، apps/website/app/plans/page.tsx، apps/website/lib/config/navigation.tsx، apps/website/lib/config/footer.tsx، apps/website/lib/hambaft-site-metadata.ts، آزمون‌های Cypress محصول و تعرفه در apps/website/cypress/e2e، آزمون سیاست sitemap در apps/website/scripts/tests/hambaft-search-policy.test.mjs و همین plan/roadmap.
- بررسی‌ها: lint و TypeScript با خروجی صفر؛ آزمون Node هدفمند ۱۱/۱۱؛ build تولیدی Next.js 14.2.35 با تولید ۲۲۰ صفحه؛ Cypress برای محصول و تعرفه روی خروجی محلی ۱۹/۱۹ و روی دامنهٔ عمومی ۱۹/۱۹؛ ممیزی sitemap عمومی ۳۲/۳۲ مسیر فارسی؛ git diff --check پاک. در اجرای نخست Cypress محلی، خروجی standalone هنوز فایل‌های .next/static را نداشت و hydration شکست خورد؛ پس از تکمیل staging دارایی‌های static و راه‌اندازی دوبارهٔ همان build، همهٔ آزمون‌ها موفق شدند. هشدارهای قبلی build دربارهٔ دادهٔ Browserslist، اختیاری‌بودن sharp و fallback مسیر قدیمی /pricing برای API قیمت Cloud همچنان باقی‌اند و به تعرفهٔ هم‌بافت /plans مربوط نیستند.
- انتشار تأیید شد: hambaft-website.service از /srv/hambaft/website-product-pages-20261208-r3 سرو می‌کند؛ release پیشین /srv/hambaft/website-product-pages-20261208-r2 محفوظ است. پیش از تغییر سرویس، همین release با کاربر www-data و پاسخ ۲۰۰ صفحه‌های محصول، تعرفه، sitemap و CSS آزمایش شد؛ پس از انتشار نیز /product/automations و sitemap عمومی پاسخ ۲۰۰ دادند و sitemap دارای ۳۲ مسیر است. تنظیم systemd جداگانه اضافه شد؛ DNS و Nginx تغییر نکردند.
- فروش واقعی همچنان فعال نیست: کاربر زرین‌پال را انتخاب کرده اما پذیرندگی/شناسهٔ درگاه، backend امن سفارش و تأیید پرداخت و فعال‌سازی/لغو اشتراک، و مقصد تماس سازمانی هنوز نداریم. دکمهٔ پرداخت و درخواست سازمانی غیرفعال‌اند و اطلاعات مشتری جمع‌آوری نمی‌شود. گام بعد فروش پس از فراهم‌شدن این ورودی‌ها، پیاده‌سازی و QA پرداخت امن زرین‌پال است؛ این صفحه وعدهٔ دریافت وجه یا اشتراک فعال نمی‌دهد.

## سایت معرفی هم‌بافت — صفحه‌های محصول و قابلیت‌های محدود (جزئی، ۲۰۲۶-۱۲-۰۸)

- چهار صفحهٔ فارسی `/product/agents`، `/product/enterprise-search`، `/product/meeting-notes` و `/product/wiki` به الگوی جزئیات محصول افزوده شدند. هر صفحه نمونهٔ نمایشی را از قابلیت زنده جدا می‌کند و دامنهٔ نسخهٔ واقعی را می‌گوید: عامل‌ها در نسخهٔ نصبی محلی و دستی‌اند؛ جست‌وجوی هوشمند کامل یا سازمانی نیست؛ یادداشت جلسه در سرویس وب فعلی غیرفعال است؛ فهرست Wiki محدود به نسخهٔ نصبی محلی است. صفحهٔ محصول، منوی سایت، پاورقی و sitemap این مسیرها را پیوند می‌دهند.
- صفحهٔ تعرفه، هفت قابلیت مرتبط با پلن را از چهار قابلیت محدود/وابسته به نسخه جدا نشان می‌دهد؛ چهار مورد محدود به‌عنوان ویژگی تضمین‌شدهٔ پلن پولی عرضه نمی‌شوند. مبنای قیمت موردتأیید کاربر بدون تغییر است: هر دلار ۳۰۰٬۰۰۰ تومان، یک‌دهم معادل ریالی مرجع و نمایش به ریال؛ Plus ماهانه ۳٬۶۰۰٬۰۰۰ ریال و Business ماهانه ۷٬۲۰۰٬۰۰۰ ریال است. پرداخت همچنان غیرفعال است.
- فایل‌ها: `apps/website/app/plans/page.tsx`، `components/product/product-detail.tsx`، `cypress/e2e/{product-pages.cy.ts,hambaft-pricing-fa.cy.ts}`، `lib/config/{navigation.tsx,footer.tsx}`، `lib/hambaft-product.ts`، `lib/hambaft-site-metadata.ts`، `scripts/tests/hambaft-search-policy.test.mjs` و همین plan/roadmap.
- بررسی‌ها: آزمون مسیر و تعرفه ۱۱/۱۱؛ TypeScript و lint هدفمند موفق؛ Prettier و `git diff --check` موفق. build تولیدی Next.js 14.2.35 با ۲۱۹ صفحه و چهار صفحهٔ جدید موفق شد. Cypress در خروجی محلی و روی `https://hambaft.ir` برای محصول/تعرفه در هرکدام ۱۸/۱۸ گذشت؛ ممیزی sitemap عمومی ۳۱ مسیر فارسی را با ۲۰۰، عنوان، H1، `fa`/RTL، canonical و بدون `noindex` تأیید کرد.
- هشدارهای غیرمسدودکنندهٔ build: بستهٔ اختیاری `sharp` نصب نیست، دادهٔ Browserslist قدیمی است، چند هشدار فاصله‌گذاری در فایل‌های قدیمی وجود دارد و مسیر قدیمی `/pricing` هنگام درخواست قیمت Beta AppFlowy Cloud از fallback استفاده می‌کند. مسیر هم‌بافت `/plans` با تعرفهٔ پیشنهادی خودش جداست. DNS و Nginx تغییر نکردند.
- انتشار تأیید شد: release فعال `hambaft-website.service` در `/srv/hambaft/website-product-pages-20261208-r2` است؛ release قبلی `/srv/hambaft/website-feature-directory-20261208` محفوظ است. هر پنج مسیر محصول جدید، `/plans` و `/sitemap.xml` با Node سرویس روی release smoke شدند؛ سپس ۳۱ مسیر و ۱۸ آزمون مرورگر روی دامنهٔ عمومی گذشتند.
- مانع فروش واقعی: پذیرندگی و شناسهٔ زرین‌پال، backend امن سفارش/تأیید/لغو و اعمال اشتراک و مقصد درخواست سازمانی هنوز فراهم نیستند. هیچ پرداخت یا فرم جمع‌آوری اطلاعات مشتری فعال نشده است. گام بعد: پس از فراهم‌شدن این ورودی‌ها، backend امن و مسیر پرداخت واقعی را جداگانه اضافه و QA کنید.

## سایت معرفی هم‌بافت — فهرست فارسی ۳۲۶ قابلیت (جزئی، ۲۰۲۶-۱۲-۰۸)

- مسیر `/product/all-features` از ۳۲۶ ردیف inventory فنیِ ثبت‌شده در `doc/notion-feature-inventory-326.fa.csv` استفاده می‌کند. عنوان‌های فارسی بازبینی و نام مرجع انگلیسی هم برای جست‌وجو و شناسایی نگه داشته شده است. وضعیت فعلی شاخه: ۶۷ مورد موجود/معادل، ۱۵۱ جزئی یا ناتمام، ۱۰۱ موردِ پیدا‌نشده در این checkout و ۷ مورد بیرون از دامنهٔ مستقیم اپ. صفحه روشن می‌گوید این ممیزی کد است و تضمین سرویس زنده یا ادعای برابری کامل با Notion نیست؛ صفحهٔ راهنما و تازه‌های Notion هم به‌عنوان منبع پیوند دارند.
- جست‌وجوی عنوان فارسی/انگلیسی، فیلتر وضعیت، پرش الفبایی، حالت بدون نتیجه و نمایش موبایل اضافه شدند. مسیر در metadata/canonical و sitemap هم‌بافت است و از نمای محصول، منوی محصول، پاورقی و تعرفه در دسترس است. هوش مصنوعی نیز به هفت قابلیت مرتبط در صفحهٔ تعرفه افزوده شد؛ پرداخت و جمع‌آوری اطلاعات مشتری فعال نشده‌اند.
- فایل‌ها: `apps/website/app/product/all-features/page.tsx`، `components/product/hambaft-feature-directory.tsx`، `data/hambaft-feature-coverage.json`، `lib/hambaft-site-metadata.ts`، `lib/config/navigation.tsx`، `lib/config/footer.tsx`، `app/product/page.tsx`، `components/product/product-overview.tsx`، `app/plans/page.tsx`، `package.json`، `scripts/generate-sitemap.js`، `cypress/e2e/hambaft-feature-directory-fa.cy.ts` و `scripts/tests/hambaft-feature-directory.test.mjs`.
- بررسی‌ها: آزمون داده/ترجمه/مسیر ۳/۳؛ آزمون تعرفه و ممیزی ۶/۶؛ آزمون انتساب مسیر ۳/۳؛ SEO publishing برای ۲۲۳ URL؛ Prettier موفق؛ lint هدفمند exit code صفر با پنج هشدار فاصله‌گذاری در `lib/hambaft-site-metadata.ts`. standalone Next.js 14.2.35 با build ID `tALePA34W5eo_T8_qtNno` مسیر را با ۲۰۰ پاسخ داد و sitemap هم‌بافت URL تازه را دارد. Cypress با ضبط ویدیوی خاموش روی standalone محلی و دامنهٔ عمومی هرکدام ۲/۲ گذشتند؛ ممیزی sitemap عمومی ۲۷/۲۷ است. CSS با ۱۳۵٬۳۳۳ و JavaScript با ۱۷۲٬۸۳۸ بایت پاسخ ۲۰۰ و `Content-Length` برابر داشتند.
- انتشار پیش از push به GitHub انجام شد: `/srv/hambaft/website-feature-directory-20261208` اکنون release فعال `hambaft-website.service` است؛ release قبلی `/srv/hambaft/website-plans-20261208` محفوظ است. تنها systemd به‌روزرسانی شد؛ DNS و Nginx تغییر نکردند.
- **گام فعال بعدی اپ همچنان CAS زیرجدول است:** `app.hambaft.ir` هنوز Cloud نسخهٔ 0.22.2 دارد؛ endpoint `update-extra-if-unchanged` در سرویس زنده ۴۰۴ می‌دهد و فرانت‌اند به fallback قدیمی می‌رسد. آزمون Rust هدفمند با یک job شروع شد اما هنگام کامپایل dependencyها، با ۴۶۶ MiB فضای آزاد و پیش از اجرای تست متوقف شد؛ build یا انتشار Cloud انجام نشده است. پیش از رفتن به مورد ناقص بعدی inventory، سرویس Cloud باید با فضای امن build شود، endpoint فعال گردد و ذخیرهٔ هم‌زمانی/ACL با نشست مجاز QA شود. پرداخت واقعی همچنان جداگانه به پذیرندگی زرین‌پال و backend امن نیاز دارد. این صفحه پایان parity اپ نیست.

## سایت معرفی هم‌بافت — تعرفهٔ سرانه و ممیزی همهٔ مسیرها (جزئی، ۲۰۲۶-۱۲-۰۸)

- صفحهٔ `/plans` الگوی پلن رایگان، Plus، Business و Enterprise و انتخاب دورهٔ ماهانه/سالانه را به فارسی ارائه می‌کند. قیمت‌های مرجع از [صفحهٔ رسمی قیمت Notion](https://www.notion.com/pricing) خوانده شدند: Plus برابر ۱۲ دلار ماهانه یا ۱۰ دلار در ماه با پرداخت سالانه، Business برابر ۲۴ دلار ماهانه یا ۲۰ دلار در ماه با پرداخت سالانه، و Enterprise توافقی است. طبق نرخ موردتأیید کاربر، هر دلار ۳۰۰٬۰۰۰ تومان، هر تومان ۱۰ ریال و یک‌دهم معادل ریالی مرجع اعمال شده است؛ بنابراین Plus ماهانه ۳٬۶۰۰٬۰۰۰ ریال و در پرداخت سالانه ۳٬۰۰۰٬۰۰۰ ریال در ماه (۳۶٬۰۰۰٬۰۰۰ ریال کل سال) و Business ماهانه ۷٬۲۰۰٬۰۰۰ ریال و در پرداخت سالانه ۶٬۰۰۰٬۰۰۰ ریال در ماه (۷۲٬۰۰۰٬۰۰۰ ریال کل سال) به‌ازای هر نفر است. نرخ ارز ورودی کاربر است، نه نرخ زندهٔ خودکار.
- امکانات مستندات، پروژه‌ها، دیتابیس‌ها/نماها، تقویم، جست‌وجو و فرم‌های داخلی به صفحه‌های واقعی جزئیات محصول پیوند دارند. محدودیت‌های پلن و تفاوت امکانات بین پلن‌ها جعل نشده‌اند، چون entitlement سروری برای این پلن‌ها موجود نیست. ثبت‌نام رایگان به اپ وصل است؛ پرداخت Plus/Business و درخواست Enterprise غیرفعال‌اند. کاربر زرین‌پال را انتخاب کرده اما پذیرندگی/شناسهٔ درگاه، مقصد درخواست فروش و backend ثبت سفارش و فعال‌سازی پلن هنوز وجود ندارد؛ هیچ پولی دریافت نمی‌شود و endpoint قدیمی AppFlowy/Slack برای اطلاعات مشتری هم‌بافت استفاده نمی‌شود.
- `apps/website/scripts/check-deployed-hambaft-site.js` و `pnpm check-hambaft:production` ممیزی sitemap عمومی را اضافه کردند: هر ۲۶ مسیر زندهٔ `https://hambaft.ir/sitemap.xml` هنگام بررسی HTTP 200، عنوان و H1، `lang=fa`, `dir=rtl`، canonical هم‌بافت و نبود `noindex` داشتند. این ممیزی جای `check-deployed-templates.js` را نمی‌گیرد؛ آن اسکریپت fixture سایت AppFlowy را می‌سنجد، نه فهرست هم‌بافت.
- فایل‌ها: `apps/website/app/plans/page.tsx`، `components/product/{hambaft-pricing-cards.tsx,hambaft-pricing-notice.tsx}`، `lib/hambaft-pricing.ts`، `scripts/{check-deployed-hambaft-site.js,check-standalone-assets.mjs}`، آزمون‌های `scripts/tests/{hambaft-pricing.test.mjs,hambaft-site-audit.test.mjs,hambaft-route-attribution.test.mjs}`، `cypress/e2e/{hambaft-pricing-fa.cy.ts,home-fa.cy.ts}`، package scripts و این plan/roadmap.
- بررسی نهایی: آزمون‌های Node تعرفه/ممیزی ۶/۶ و انتساب مسیر ۳/۳؛ Cypress تعرفه روی خروجی standalone و روی `https://hambaft.ir` هرکدام ۲/۲؛ ممیزی sitemap عمومی ۲۶/۲۶. prebuild نخست به‌دلیل symlink مفقود `gray-matter` در `node_modules` محلی متوقف شد؛ لینک نسخهٔ `4.0.3` از store بازسازی و prebuild با ۲۲۳ URL موفق شد، بدون تغییر lockfile. خروجی standalone Next.js 14.2.35 با build ID `KLWAoyBhKmHlDPZt_7M7Y` ساخته و با این ID اجرا شد؛ صفحهٔ تعرفه و مسیرهای اصلی ۲۰۰ دادند. هشدارهای `sharp` اختیاری، Browserslist قدیمی و API قیمت Cloud با fallback باقی‌اند. `git diff --check` پاک است؛ full `home-fa.cy.ts` این مرحله اجرا نشد.
- انتشار: `hambaft-website.service` اکنون از `/srv/hambaft/website-plans-20261208` سرو می‌کند و release قبلی `/srv/hambaft/website-legacy-routes-20261208` محفوظ است. ممیزی پس از انتشار روی ۲۶ مسیر عمومی موفق شد. هیچ DNS یا Nginx تغییر نکرد. پرداخت Plus/Business و درخواست سازمانی تا آماده‌شدن پذیرندگی زرین‌پال، backend امن سفارش/تأیید/لغو و مقصد فروش غیرفعال می‌مانند.
- گام بعد: پس از فراهم‌شدن پذیرندگی زرین‌پال، شناسهٔ درگاه، backend امن سفارش/تأیید پرداخت/اعمال و لغو اشتراک و مقصد تماس سازمانی را اضافه کنید. تا آن زمان پرداخت غیرفعال بماند. این بسته پایان تکمیل سایت یا parity محصول نیست.

## وب — ثابت نگه‌داشتن ستون‌های Grid (جزئی، ۲۰۲۶-۱۲-۰۸)

- از منوی هر ستون می‌توان ستون‌های جدول را تا همان ستون ثابت کرد یا تثبیت را برداشت. شناسهٔ مرزی در `layout_settings['0'].frozen_column_id` همان view ذخیره می‌شود؛ تغییر، تنظیم‌های دیگر Grid را حفظ می‌کند و از مسیر history/Yjs می‌گذرد.
- بازهٔ مجازی افقی، ستون‌های ثابت را حتی بیرون viewport نگه می‌دارد و فاصلهٔ میان آن‌ها و پنجرهٔ فعلی را پر می‌کند. سلول‌ها با `position: sticky` و `inset-inline-start` می‌مانند تا در فارسی/RTL سمت راست ثابت بمانند؛ پس‌زمینه و خط جداکننده از tokenهای پوسته استفاده می‌کنند. این گزینه در Grid معمولی فعال است و روی widget داشبورد نشان داده نمی‌شود.
- مبنای رفتار، [راهنمای رسمی Notion برای Freeze column](https://www.notion.com/help/views-filters-and-sorts) است. فایل‌ها: `apps/web/src/application/database-yjs/grid-column-freeze.ts` و تست آن؛ `apps/web/src/application/types.ts`؛ `GridFrozenColumnContext.tsx`، `GridFieldMenu.tsx`، `GridVirtualizer.tsx`، `useGridVirtualizer.ts`، `GridVirtualRow.tsx` و `GridVirtualColumn.tsx`؛ ترجمه‌های `fa.json` و `en.json`.
- Jest هدفمند ۹/۹ تست در دو suite را گذراند و ترجمه‌های فارسی/انگلیسی در bundleهای locale تأیید شدند. lint هدفمند پس از چند دقیقه تحلیل TypeScript بدون خروجی متوقف شد. build نخست Vite با heap پیش‌فرض ۲ گیگابایتی Node به OOM رسید؛ اجرای نهایی با `NODE_OPTIONS=--max-old-space-size=4096 corepack pnpm@10.9.0 run build` موفق شد: ۱۰٬۳۱۳ ماژول در ۹ دقیقه و ۴ ثانیه. هشدارهای Browserslist، utilityهای مبهم Tailwind، import پویا/ایستا و chunk بزرگ باقی‌اند.
- انتشار وب: خروجی `/srv/hambaft/web-release-grid-freeze-20261208` روی `hambaftstage-appflowy_web-1` فعال است؛ mount قبلی `/srv/hambaft/web-release-related-subtable-20261208` محفوظ است و Cloud/پایگاه‌داده بازسازی نشدند. `https://app.hambaft.ir/login` با ۲۰۰، bundleهای JS/CSS با اندازهٔ پاسخ برابر فایل build، و `Peyda-Regular.ttf` با ۲۰۰ و طول ۲۰۲٬۲۶۴ بایت smoke شدند. نشست واردشده در دسترس نبود؛ QA تعاملی با دادهٔ واقعی، چندکلاینت/Cloud، موبایل، تم تیره و runtime native هنوز باز است.
- گام بعد: به handoff ذخیرهٔ زیرجدول برگردید و با نشست مجاز آن را QA کنید؛ سپس CAS اتمیک واقعی Cloud را با build سرویس تأیید کنید و مورد ناقص بعدی inventory را بردارید. freeze columns فقط در وب پیاده شده و parity کل برنامه را کامل نمی‌کند.

## سایت معرفی هم‌بافت — بازگرداندن مسیرهای فارسی و جداسازی دانلود (جزئی، ۲۰۲۶-۱۲-۰۸)

- redirectهای Next که مسیرهای فارسی `/appflowy-blocks`، `/contributors`، `/join`، `/subscribe-newsletter`، `/blog`، `/compare/notion-vs-appflowy` و `/downloaded` را می‌پوشاندند برداشته شدند. در خود سایت، صفحه‌های فارسی با attribution و canonical/noindex مربوط به upstream در همان مسیر می‌مانند؛ `/pricing` همچنان به `/plans` می‌رود تا قیمت Cloud AppFlowy تعرفهٔ هم‌بافت تلقی نشود. `/downloaded` راهنمای فارسیِ بدون شروع خودکار دانلود است و صفحهٔ دانلود هم‌بافت لینک رسمی AppFlowy را از نصب‌کننده‌های منتشرنشدهٔ هم‌بافت جدا می‌کند. مسیر `/guide` روی سایت عمومی طبق تنظیم Nginx کاربر به ریشهٔ `docs.hambaft.ir` هدایت می‌شود.
- فایل‌ها: `apps/website/next.config.mjs`، `app/download{,ed}/page.tsx`، `app/invitation/expired/page.tsx`، `README.md`، `cypress.config.js`، آزمون‌های `cypress/e2e/{legacy-route-attribution-fa.cy.ts,hambaft-mobile-nav-fa.cy.ts}` و `scripts/tests/{hambaft-route-attribution.test.mjs,hambaft-search-policy.test.mjs,hambaft-branding.test.mjs}`.
- build تولیدی Next.js 14.2.35 با خروجی standalone و ۲۱۴/۲۱۴ صفحه موفق شد؛ شناسهٔ build `RXP64teK2-vr8wV9IcGFi` است. خروجی در ۰۸:۱۲ از سورس `28f49cc9ca0` ساخته شد؛ commitهای بعدی در فایل‌های اجرایی سایت تغییری ندادند و فقط آزمون‌ها/مستندات را اصلاح کردند. هشدارها: `sharp` اختیاری نصب نیست، دادهٔ Browserslist قدیمی است، چند قانون فاصله‌گذاری در کد قدیمی هشدار می‌دهند و API قیمت Cloud گاهی fallback می‌دهد.
- Node، آزمون مسیر/sitemap/branding/تعرفه ۱۰/۱۰؛ Cypress مسیرهای standalone محلی ۳/۳ و منوی موبایل محلی ۱/۱ گذشتند. پس از استقرار، Cypress منوی موبایل روی `https://hambaft.ir` نیز ۱/۱ گذشت. smoke عمومی هشت مسیر معرفی را با HTTP 200 و marker متناسب، `/guide` و مقالهٔ راهنما را با redirect موردانتظار به docs، و `https://docs.hambaft.ir/` را با عنوان فارسی و HTTP 200 تأیید کرد. مهلت انتظار آزمون موبایل به ۱۵ ثانیه افزایش یافت تا زمان hydration سایت عمومی را پوشش دهد.
- نسخه پیش از push روی سایت فعال شد: `/srv/hambaft/website-legacy-routes-20261208`؛ سرویس `hambaft-website.service` به آن اشاره می‌کند و release قبلی `/srv/hambaft/website-updates-20261208` حفظ شده است. هیچ پیکربندی DNS/Nginx تغییر نکرد. مسیرهای production و منوی موبایل پس از انتشار بررسی شدند.
- در زمان ثبت این بسته قیمت/دوره، مقصد تماس و provider پرداخت هنوز اعلام نشده بودند؛ این وضعیت با بخش تازهٔ «تعرفهٔ سرانه و ممیزی همهٔ مسیرها» در ابتدای plan supersede شده است. این بستهٔ قبلی شمار موجودی ۳۲۶ قابلیت را عوض نمی‌کرد.

## وب — ذخیرهٔ تنظیمات زیرجدول مرتبط (جزئی، ۲۰۲۶-۱۲-۰۸)

- مرتب‌سازی، بازهٔ عددی، فیلترهای checkbox/date/select و نمایش جمع برای هر Relation و نمای والد در `field_settings` نمای Yjs ذخیره می‌شوند و با بازکردن دوبارهٔ جزئیات بازیابی می‌شوند. جست‌وجو موقت است؛ ترتیب و عضویت رابطه تغییر نمی‌کند و فیلترها فقط ردیف‌های مرتبطِ بارگیری‌شده را می‌بینند.
- ذخیره پس از بارخوانی معتبر metadata نما، workspace و سطح دسترسی، قفل، نمای جاری و marker زیرجدول را دوباره بررسی می‌کند؛ تغییر با history capture در سند منبع ثبت می‌شود. در نبود مجوز یا هنگام قفل، ذخیره غیرفعال است. این کد به‌تنهایی پشتیبانی Cloud یا CAS چندکلاینتی را ثابت نمی‌کند.
- فایل‌ها: `apps/web/src/application/database-yjs/related-subtable-view-settings.ts` و تست آن؛ `apps/web/src/components/database/components/cell/relation/RelationItems.tsx` و `__tests__/RelationItems.loading.test.tsx`؛ ترجمه‌های `apps/web/src/@types/translations/{fa.json,en.json}`؛ نقشه‌های parity و inventory.
- دو suite Jest هدفمند، ۲۸ تست موفق شدند؛ آزمون قفل‌بودن و بازکردن دوبارهٔ نمای ذخیره‌شده را پوشش می‌دهد. Jest در پایان هشدار worker باز داشت. ESLint فایل‌های تازهٔ مدل/تست موفق شد؛ ESLint کامل چهار فایل با ۲۱۸ خطای legacy، عمدتاً قواعد فاصله‌گذاری در فایل‌های قدیمی، موفق نشد. ۷۹ کلید `relatedSubtables` در fa/en برابرند؛ `git diff --check` موفق است.
- بیلد Vite با heap چهارگیگ و ۱۰٬۳۱۱ ماژول در ۱۶ دقیقه و ۴۶ ثانیه موفق شد. هشدار Browserslist قدیمی، کلاس‌های مبهم Tailwind، import پویا/ایستای یک ماژول و chunkهای بزرگ (تا ۲٬۰۵۴ کیلوبایت) ثبت شدند.
- release مستقل `/srv/hambaft/web-release-related-subtable-20261208` نصب شد؛ فقط `appflowy_web` بازآفرینی شد. Compose معتبر بود و API `/api/server-info`، `/login`، JS، CSS و Peyda در `app.hambaft.ir` همگی ۲۰۰ دادند؛ اندازهٔ پاسخ کامل با `Content-Length` برای assetها بررسی شد. سرویس‌های Cloud/DB بازآفرینی نشدند. فضای آزاد ریشه پس از نصب حدود ۲۸۰ MiB است.
- QA با نشست واردشده انجام نشده است. گام بعد: تست ذخیره/بازگشایی با کاربر مجاز و چند کاربر، همگام‌سازی Cloud، موبایل، RTL و تم تیره؛ سپس ادامهٔ شکاف view مستقل linked database، query تمام ردیف‌ها و layoutهای متعدد.

## سایت معرفی هم‌بافت — انتشار تازه‌ها و جداسازی آرشیو AppFlowy (۲۰۲۶-۱۲-۰۸)

- بازهٔ `/updates` تا ۱۷ آذر ۱۴۰۵ است و دو تغییر واقعی سایت را معرفی می‌کند: مرکز امکانات و صفحه‌های جزئیات محصول، و جست‌وجوی محدود عنوان فارسی/عربی. ادعای جست‌وجوی متن کامل اضافه نشده است. `/what-is-new` آرشیو upstream را در مسیر جدا نگه می‌دارد، به صفحهٔ رسمی AppFlowy canonical می‌دهد و به‌جای redirect به تازه‌های هم‌بافت لینک دارد.
- فایل‌ها: `apps/website/app/updates/page.tsx`، `apps/website/next.config.mjs`، آزمون مستقل `apps/website/cypress/e2e/updates-fa.cy.ts` و انتقال رگرسیون از `home-fa.cy.ts`؛ این برنامه و `doc/notion-feature-parity-roadmap.fa.md`.
- `corepack pnpm@10.34.1 run prebuild` موفق شد و ۲۲۳ URL را اعتبارسنجی کرد. build نهایی Next 14.2.35 با خروجی پاک، exit code صفر گرفت و ۲۱۴/۲۱۴ مسیر را ساخت. اجرای نخست به‌دلیل manifest ناقص در `/_document` هنگام جمع‌آوری داده شکست خورد و retry مستقیم با ۱۴۳ متوقف شد؛ پس از کنارگذاشتن خروجی ناقص `.next`، build پاک کامل شد. هشدارهای ESLint فاصله‌گذاری قدیمی، `sharp` اختیاری، Browserslist کهنه و fallback فعلی API قیمت Cloud ثبت شدند.
- Prettier برای صفحه، آزمون و config، `git diff --check` و Cypress تولیدی مستقل `updates-fa.cy.ts` همگی موفق شدند. suite روی release مرحله‌ای و سپس روی دامنهٔ عمومی `https://hambaft.ir`، هر دو تست از دو تست را گذراند؛ آزمون خطای RTL/تاریخ، پیوند تازه‌ها و جدایی canonical آرشیو را می‌سنجد. اجرای اول محلی به پورت سرویس مستندات وصل شد و نتیجه‌اش کنار گذاشته شد؛ آزمون با سرور release روی پورت جدا و سپس دامنهٔ عمومی تکرار شد.
- نسخه پیش از push روی سایت فعال شد؛ release در `/srv/hambaft/website-updates-20261208` نصب و release قبلی حفظ شد. systemd به مسیر تازه اشاره می‌کند. `/`, `/updates` و `/what-is-new` روی `hambaft.ir` همگی ۲۰۰ دادند؛ title تازه‌ها، عنوان آرشیو و canonical رسمی AppFlowy بررسی شدند. suite کامل `home-fa.cy.ts` همچنان باز است: اجرای قبلی با کد ۱۴۳ و ۱۴ مورد fail میانی، بدون گزارش نهایی، متوقف شد.
- این انتشار صفحهٔ معرفی است و تعداد قابلیت‌های ۳۲۶گانه را تغییر نمی‌دهد. گام بعد: سناریوهای خانه را به suiteهای کوتاه تقسیم و لینک‌های فروش را بررسی کنید. قیمت/دورهٔ اشتراک، مقصد درخواست مشتری و provider پرداخت برای checkout واقعی مشخص نشده‌اند؛ خرید یا قیمت ساختگی فعال نشود.

## وب — جابه‌جایی فیلترهای پیشرفته با کشیدن‌ورهاکردن (۲۰۲۶-۱۲-۰۸)

- در پنل ساختار فیلتر، کشیدن از دستگیره و رهاکردن روی لبهٔ ردیف، ترتیب شرط/گروه‌های هم‌والد را تغییر می‌دهد؛ رهاکردن در مرکز گروه، مورد را به انتهای همان گروه می‌برد. انتخاب مقصد و دکمه‌های بالا/پایین برای کنترل دقیق، صفحه‌کلید و صفحهٔ لمسی باقی می‌مانند. تغییر با درخت واقعی Yjs و `executeDatabaseOperations` ثبت می‌شود؛ پیش از نوشتن، ساختار جاری، شناسه، والد، ترتیب، مجوز، عمق مجاز و چرخه دوباره بررسی می‌شود.
- فایل‌ها: `apps/web/src/application/database-yjs/filter.ts`، `advanced-filter-move.ts`، `dispatch/sort-filter.ts` و تست‌های `__tests__/{filter,advanced-filter-move}.test.ts`؛ پنل‌های `apps/web/src/components/database/components/filters/{Filters.tsx,advanced/AdvancedFilterPanel.tsx}`؛ ترجمه‌های `apps/web/src/@types/translations/{fa.json,en.json}`؛ ثبت در `doc/notion-execution-plan.fa.md`، `doc/notion-feature-gap-register.fa.md` و `doc/notion-feature-inventory-326.fa.csv`.
- مبنای مقایسه، [راهنمای رسمی Notion برای نماها و فیلترها](https://www.notion.com/help/views-filters-and-sorts) است؛ فیلترهای پیشرفتهٔ آن گروه‌های AND/OR را تا سه لایه تو در تو پشتیبانی می‌کنند. در وب، عمق تازه‌ساخته‌شده اکنون محدود است؛ Formula بر اساس نوع خروجی و Rollup بر اساس نوع/تجمیع فیلتر می‌شوند. پشتیبانی مسیرهای Cloud و runtime هنوز تأیید نشده است.
- دو suite هدفمند Jest با ۸ تست موفق شدند (مدل Yjs و پنل، دسترسی فقط‌خواندنی، انتقال به گروه، بازچینی با لبه، رد چرخه و جداسازی پنل‌ها). یک هشدار Jest دربارهٔ force-exit worker پس از موفقیت تست باقی ماند. ESLint هدفمند موفق شد؛ کلیدهای تازهٔ fa/en و placeholderهایشان برابرند. بررسی کامل fa/en همچنان به‌علت ناهماهنگی قدیمی و نامرتبط `mcp.setup.chatgpt.step4` (`@Hambaft` در انگلیسی در برابر `@هم‌بافت` در فارسی) شکست می‌خورد.
- بیلد Vite موفق شد: ۱۰٬۳۰۹ ماژول، ۲۲ دقیقه و ۱۲ ثانیه. هشدارهای Browserslist، کلاس‌های مبهم Tailwind، import پویا/ایستای یک ماژول و chunkهای بزرگ (تا ۲٬۰۵۴ کیلوبایت) ثبت شدند. نسخه در `/srv/hambaft/web-release-advanced-filter-depth-20261208` نصب شد؛ release قبلی حفظ شد و فقط سرویس وب بازآفرینی شد. پس از آزادشدن cacheهای pnpm بلااستفاده، PostgreSQL دوباره healthy شد؛ API عمومی `/api/server-info` و `/login` روی `app.hambaft.ir` پاسخ ۲۰۰ دادند. دیسک ریشه همچنان ۹۹٪ پر است (حدود ۷۷۹ MiB آزاد). برای جلوگیری از فایل موقت Nginx هنگام پاسخ فایل‌های وب، `proxy_buffering off` و `proxy_cache off` روی Nginx بیرونی اعمال و `nginx -t`/reload موفق شد؛ این تنظیم سروری در مخزن AppFlowy ثبت نشده است.
- بررسی جدید: دو suite Jest با الگوی محدودیت عمق/جابه‌جایی، ۶ تست موفق؛ ESLint هدفمند پنج فایل runtime موفق؛ JSON هر دو زبان و وجود متن تازه تأیید؛ `git diff --check` موفق. اجرای قبلی drag-and-drop نیز ۸ تست در دو suite گذرانده بود. یک اجرای Jest هشدار worker داشت و اجرای مجدد هدفمند بدون آن هشدار تمام شد.
- این قابلیت هنوز کامل نیست: نشست مجاز و پشتیبانی اجرایی Cloud/runtime، QA موبایل واقعی، RTL و تم تیره بازند. Formula/Rollup فیلتر وب با suiteهای regressions موجود پوشش دارند؛ تعمیم آن به سایر viewها یا موتورهای Rust/Cloud از این تست‌ها نتیجه نمی‌شود. گام صف بعدی «Action item extraction Beta» است که در ممیزی تازه به‌درستی جزئی ثبت شده. این بسته پایان parity Notion نیست.

## وب — افزودن کارهای انتخاب‌شدهٔ جلسه به یادداشت‌ها (۲۰۲۶-۱۲-۰۸)

- از فهرست صریحِ بخش اقدام‌های خلاصه، کاربر چند مورد را انتخاب می‌کند و آن‌ها را به‌صورت Todo واقعی و تیک‌نخورده در بخش Notes همان جلسه می‌افزاید. متن بلندِ کامل ذخیره می‌شود، ترتیب انتخاب حفظ می‌شود، یادداشت موجود دست‌نخورده می‌ماند و هر دسته در یک تراکنش Yjs ثبت می‌شود. در این مسیر از AI یا برآورد معنایی استفاده نمی‌شود.
- فایل‌ها: `apps/web/src/components/editor/components/blocks/ai-meeting/{AIMeetingBlock.tsx,ai-meeting.actions.ts,ai-meeting.references.ts}` و آزمون‌های `__tests__/{AIMeetingBlock.summary.test.tsx,ai-meeting.actions.test.ts}`؛ متن fa/en در `apps/web/src/@types/translations/{fa.json,en.json}`؛ ثبت وضعیت در نقشه‌ها و `doc/notion-feature-inventory-326.fa.csv`.
- مرجع رفتاری تازهٔ Notion در [راهنمای AI Meeting Notes](https://www.notion.com/help/how-to-use-notion-notetaker) مهارت «Create follow-up tasks» را برای بعد از جلسه معرفی می‌کند. API فعلی هم‌بافت `ai_enabled=false` و `enable_meeting=false` گزارش می‌کند؛ بنابراین استخراج معنایی از متن خام و ساخت task در دیتابیس هنوز ارائه نمی‌شود. کار این بسته فقط از اقدام‌هایی استفاده می‌کند که از قبل در خلاصه نوشته شده و با انتخاب کاربر آن‌ها را به چک‌لیست یادداشت جلسه تبدیل می‌کند.
- بررسی: سه suite Jest هدفمند، ۴۶ تست، موفق شدند (`--testTimeout=20000`؛ هشدار force-exit worker در پایان باقی ماند). ESLint فایل‌های جدید `ai-meeting.actions.ts`، `ai-meeting.references.ts` و تست مستقل کارها با `--no-ignore` موفق شد؛ ESLint عمومی `AIMeetingBlock.tsx` و suite قدیمی `AIMeetingBlock.summary.test.tsx` خطاهای قالب‌بندی از قبل موجود دارد و gate کامل lint سبز نیست. JSON ترجمه‌ها و `git diff --check` موفق‌اند.
- build Vite موفق شد: ۱۰٬۳۱۰ ماژول در ۱۰ دقیقه و ۵۵ ثانیه. هشدارهای Browserslist قدیمی، کلاس‌های مبهم Tailwind، import پویا/ایستای `useMentionableUsers` و chunk تا ۲٬۰۵۴ کیلوبایت باقی‌اند. release `/srv/hambaft/web-release-meeting-actions-20261208` نصب شد؛ فقط `appflowy_web` بازآفرینی شد و Compose معتبر بود. API `/api/server-info`، `/login`، bundleهای اصلی/fa/en، CSS و Peyda روی `app.hambaft.ir` همگی کد ۲۰۰ و طول کامل دادند؛ PostgreSQL healthy است. فضای آزاد ریشه پس از build حدود ۷۱۵ MiB است.
- گام بعد: پاسخ کاربر دربارهٔ سرویس AI و اجازهٔ پردازش متن جلسه تعیین می‌کند استخراج معنایی پیاده شود یا صف سراغ قابلیت‌های بدون AI برود؛ API فعلی `ai_enabled=false` و `enable_meeting=false` گزارش می‌کند. این بسته پایان parity Notion نیست.

## وب — ویژگی‌های سنجاق‌شده و پنل جزئیات ردیف (۲۰۲۶-۱۲-۰۸)

- ویرایشگر چیدمان ردیف، سنجاق‌کردن حداکثر ۱۵ ویژگی زیر عنوان و انتقال ویژگی‌ها به پنل جزئیات کنار صفحه را ذخیره می‌کند. یک ویژگی در هر لحظه فقط در یکی از بخش‌های سنجاق‌شده، پنل جزئیات یا گروه قرار می‌گیرد؛ شناسه‌های حذف‌شده هنگام ذخیره کنار گذاشته می‌شوند. نمایش کارت‌مانند از renderer و tokenهای موجود استفاده می‌کند و بازچینی drag برای کارت‌ها خاموش می‌ماند.
- فایل‌ها: `apps/web/src/application/database-yjs/row-page-layout.ts` و `__tests__/row-page-layout.test.ts`؛ `apps/web/src/components/database/DatabaseRow.tsx`، `components/database/components/database-row/{DatabaseRowProperties.tsx,RowPageSections.tsx}` و `__tests__/RowPageSections.test.tsx`؛ ترجمه‌های `apps/web/src/@types/translations/{en.json,fa.json}`.
- دو suite Jest هدفمند و ۱۰ تست گذشتند؛ برابری ۵۸ کلید `grid.rowPage` در fa/en و `git diff --check` تأیید شد. ESLint تغییرها بعد از اصلاح فاصله‌گذاری گذشت؛ هشدار import `EditorSkeleton` از قبل موجود است و فایل تست در اجرای ESLint عمومی نادیده گرفته می‌شود. `tsc --noEmit --project tsconfig.web.json` پس از بیش از ۹ دقیقه بی‌خروجی ماند و دستی متوقف شد؛ نتیجهٔ type-check نامشخص است.
- بیلد Vite با heap چهارگیگ موفق شد: ۱۰٬۳۰۹ ماژول، ۱۲ دقیقه و ۳۷ ثانیه. هشدار Browserslist، کلاس‌های مبهم Tailwind، import پویا/ایستای یک ماژول و chunkهای بزرگ ثبت شدند. release `/srv/hambaft/web-release-rowdetails-20261208` روی `app.hambaft.ir` نصب شد؛ `/login` کد ۲۰۰ داد، JavaScript/CSS/Peyda همگی ۲۰۰ و اندازهٔ پاسخ هر سه برابر `Content-Length` بود. پیکربندی Compose و `nginx -t` موفق‌اند؛ فقط سرویس وب بازآفرینی شد و Cloud دست‌نخورده ماند.
- این تغییر روی سایت نصب و با commit فارسی و push عادی fast-forward منتشر شد؛ `HEAD` و `origin/main` در `41af9bc` برابر شدند. ذخیره با نشست واقعی، Cloud CAS، QA موبایل/RTL/تیره و هم‌ترازی کامل native همچنان بازند؛ این بسته پایان parity Notion نیست.

## وب — زبانه‌های زیرجدول مرتبط در جزئیات ردیف (۲۰۲۶-۱۲-۰۸)

- ویرایشگر چیدمان می‌تواند هر Relation معتبری را که قبلاً به‌عنوان زیرجدول تنظیم شده در زبانهٔ جدا بیاورد؛ انتخاب، چیدمان را به Tabbed می‌برد. تب واقعی فقط ردیف‌های مرتبط با همان ردیف را از `RelationItems` می‌خواند و افزودن ردیف موجود را تنها با مجوز نوشتن فعال می‌کند. در زبانهٔ ویژگی‌ها، زیرجدول‌های انتخاب‌شده تکرار نمی‌شوند؛ حالت ساده همه را همان‌جا نگه می‌دارد. حذف/تغییر مقصد Relation تب فعال را از نما کنار می‌گذارد و هنگام ذخیره شناسه‌های دیگر موجود نیستند حذف می‌شوند. ACL، قفل و مسیر فعلی Relation تغییری نکرده‌اند.
- فایل‌ها: `apps/web/src/application/database-yjs/row-page-layout.ts` و `__tests__/row-page-layout.test.ts`؛ `related-subtables.ts` و `__tests__/related-subtables.test.ts`؛ `apps/web/src/components/database/DatabaseRow.tsx`، `components/database/components/database-row/{DatabaseRowProperties.tsx,RowPageSections.tsx,RowRelatedSubtables.tsx}` و `__tests__/RowPageSections.test.tsx`؛ ترجمه‌های `apps/web/src/@types/translations/{en.json,fa.json}`.
- بررسی: سه suite Jest هدفمند، ۱۱ تست، موفق شدند؛ ESLint هدفمند فایل‌های runtime بدون خطا گذشت (هشدار موجود import نام‌گذاری‌شدهٔ `EditorSkeleton` در `DatabaseRow.tsx` باقی است)؛ ۵۲ کلید `grid.rowPage` در fa/en برابرند؛ `git diff --check` موفق است. اجرای اول Vite با heap پیش‌فرض ۲GiB با OOM در خروج از transform متوقف شد؛ `NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/vite build` موفق شد: ۱۰٬۳۰۹ ماژول، ۷ دقیقه و ۱۸ ثانیه. هشدار Browserslist، کلاس‌های مبهم Tailwind، import پویا/ایستا و chunk بزرگ باقی‌اند. release تازهٔ `/srv/hambaft/web-release-rowtabs-20261208` پیش از push روی `app.hambaft.ir` نصب شد؛ `/login`، bundle ورودی، CSS و فونت Peyda همگی ۲۰۰ و `Content-Length` برابر تعداد بایت دریافتی داشتند؛ Nginx و Compose معتبرند.
- **باز:** رفتار ذخیره و پیوند واقعی با نشست مجاز کاربر از مرورگر انجام نشده؛ QA موبایل، تم تیره، چندکلاینت و ردیف‌های زیاد انجام نشده‌اند. این زبانه‌ها از زیرجدول Relation فعلی استفاده می‌کنند و جایگزین linked view کامل Notion (فیلتر/مرتب‌سازی/نماهای مستقل) نیستند. شکاف read/compare/write Cloud قدیمی اتمیک نیست و مسیر CAS سرور فعال/رقابت REST و realtime باز است.
- گام بعد: چیدمان و افزودن/حذف Relation با نشست مجاز در `app.hambaft.ir` بررسی شود؛ سپس CAS روی Cloud واقعاً فعال و QA RTL/موبایل/تیره انجام شود و بعد از آن به نخستین مورد ناقص بعدی inventory بروید. این بسته فقط به وب اعمال شده و پایان هم‌ترازی Notion نیست.

## وب — ذخیرهٔ چیدمان ردیف روی Cloud فعلی (۲۰۲۶-۱۲-۰۸)

- ذخیرهٔ چیدمان تب‌دار جزئیات ردیف ابتدا مسیر اتمیک `update-extra-if-unchanged` را می‌زند. اگر سرور فقط صریحاً نبودن مسیر را با ۴۰۴/۴۰۵ اعلام کند، وب metadata تازهٔ ردیف را بدون cache می‌خواند، کل `extra` را با نسخهٔ زمان بازشدن مقایسه می‌کند و فقط در صورت برابری از مسیر قدیمی `update-extra` استفاده می‌کند. پاسخ مجوز، تعارض، خطای شبکه و مسیرهای دیگر به fallback نمی‌روند. مسیر قدیمی بازخوانی و نوشتن را در یک تراکنش اتمیک انجام نمی‌دهد؛ فاصلهٔ کوتاه میان این دو همچنان می‌تواند با نوشتن هم‌زمان Cloud/realtime تعارض کند.
- فایل‌ها: `apps/web/src/application/services/js-services/http/page-api.ts` و `apps/web/src/application/services/js-services/http/__tests__/page-api.conditional-extra.test.ts`. چهار تست هدفمند Jest و ESLint فایل API گذشتند. آزمون Rust `cargo test -p appflowy-cloud page_extra_precondition_tests --lib` از `services/cloud-legacy` با کد ۱۴۳ (`SIGTERM`) پیش از نتیجه قطع شد؛ نتیجهٔ سرور هنوز باز است.
- بیلد Vite موفق شد: ۱۰٬۳۰۹ ماژول، ۱۳ دقیقه و ۲۶ ثانیه؛ هشدارهای قبلی Browserslist، کلاس‌های مبهم Tailwind، import پویا/ایستا و chunk بزرگ باقی‌اند. release جداگانهٔ `/srv/hambaft/web-release-rowmeta-compat-20261207` روی `app.hambaft.ir` نصب شد؛ `/login` برابر ۲۰۰، Nginx معتبر، و CSS، JavaScript و فونت Peyda هر سه ۲۰۰ با `Content-Length` برابر تعداد بایت دریافتی بودند. آزمون ذخیره با نشست واقعی کاربر انجام نشده است.
- ممیزی ۳۲۶ قابلیت این checkout: ۶۷ موجود/معادل، ۱۵۰ ناقص/جزئی، ۱۰۲ غایب و ۷ خارج از دامنهٔ مستقیم اپ. مطابق [تازه‌های رسمی Notion](https://www.notion.com/releases)، Notetaker، Agent/MCP و مجوز ستون دیتابیس به سرویس، اتصال و سیاست سازمانی نیاز دارند؛ تا وقتی backend، مجوز و مسیر خطای واقعی ندارند نباید به‌صورت نمایشی عرضه شوند.
- commit این بسته `2e22be0` با push عادی fast-forward به `origin/main` رسید و hash remote تأیید شد. گام بعدِ همان مسیر: ذخیرهٔ چیدمان با نشست مجاز، حل CAS واقعی Cloud و QA موبایل/RTL/حالت تیره.

## سایت هم‌بافت — روشن‌کردن مزیت‌های فارسی‌محور در صفحهٔ اصلی (۲۰۲۶-۱۲-۰۸)

- یک بخش راست‌چین در صفحهٔ اصلی توضیح می‌دهد که رابط وب در مسیرهای فارسی راست‌به‌چپ است، قالب‌بندی تاریخ در مسیرهای پشتیبانی‌شده از locale فارسی استفاده می‌کند و جست‌وجوی عنوان، شکل‌های رایج حروف/ارقام فارسی و عربی را نرمال می‌کند. هر کارت به صفحهٔ واقعی تقویم یا جست‌وجو وصل است؛ هیچ ادعایی دربارهٔ جست‌وجوی متن کامل، تقویم مستقل یا پوشش یکسان همهٔ نماها ندارد.
- فایل‌ها: `apps/website/components/product/hambaft-persian-workspace.tsx`، `apps/website/app/page.tsx` و آزمون `apps/website/cypress/e2e/home-fa.cy.ts`.
- `tsc --noEmit --pretty false` موفق شد؛ ESLint هدفمند صفر خطا داشت و ۲۵ هشدار فاصله‌گذاری قدیمی در `home-fa.cy.ts` ثبت کرد. کامپوننت تازه از Prettier گذشت؛ بررسی کامل سه فایل به‌علت قالب‌بندی قدیمی دو فایل موجود هشدار داد. `git diff --check` موفق است. Cypress به‌دلیل ناتمام‌ماندن کامپایل صفحهٔ اصلی در dev server محلی در ۹۰ ثانیه اجرا/تأیید نشد؛ بیلد تولیدی همچنان باز است.
- گام بعد: در محیط تمیز، build و Cypress صفحهٔ اصلی را اجرا کنید. قیمت/دورهٔ اشتراک، مقصد درخواست مشتری و provider پرداخت برای کامل‌کردن مسیر فروش لازم‌اند.

## سایت هم‌بافت — اصلاح متن مسیر پشتیبانی (۲۰۲۶-۱۲-۰۸)

- برچسب دکمهٔ صفحهٔ امکانات از «پرسش از پشتیبانی» به «خواندن راهنمای پشتیبانی» تغییر کرد و پیوند پابرگ از «راهنما و تماس» به «راهنما و پشتیبانی» اصلاح شد؛ هر دو به `/help/contact` می‌روند، صفحه‌ای که روشن می‌گوید فرم یا نشانی پاسخ‌گویی هنوز فعال نیست. فایل‌ها: `apps/website/components/product/product-overview.tsx`، `apps/website/lib/config/footer.tsx` و رگرسیون `apps/website/cypress/e2e/product-pages.cy.ts`.
- Prettier، ESLint هدفمند و `git diff --check` موفق شدند؛ اعتبارسنجی پیش از ساخت سایت‌مپ ۲۲۳ URL را گذراند. Cypress با Electron نتوانست صفحهٔ محلی را بارگذاری کند؛ تلاش Chrome نیز به‌دلیل نبود Chrome در میزبان شروع نشد. `npm run build` ابتدا با `ENOENT` هنگام پاک‌سازی symlinkهای `.next/standalone` شکست خورد و تلاش بعدی پیش از build به‌علت نبود `gray-matter` متوقف شد. وابستگی‌ها با lockfile ثابت بازیابی شدند؛ build با پوشهٔ خروجی جدا بیش از پنج دقیقه در کامپایل ماند و دستی متوقف شد. build/Cypress تولیدی هنوز تأیید نشده‌اند.
- گام بعد: در محیط تمیز Next build و سناریوی مرورگر اجرا شود. خرید واقعی همچنان به قیمت و دورهٔ اشتراک، مقصد دریافت درخواست مشتری و provider پرداخت نیاز دارد؛ تا تعیین آن‌ها، فرم یا checkout نمایشی اضافه نمی‌شود.

## سایت معرفی و فروش هم‌بافت — مرکز امکانات فارسی (۲۰۲۶-۱۲-۰۸)

- هاب `/product` و پنج صفحهٔ جزئیات برای مستندات، پروژه‌ها، دیتابیس‌ها، فرم‌های داخلی و ابزارهای هوش مصنوعی اضافه شدند. بخش قابلیت‌های صفحهٔ اصلی، منوی محصول و پابرگ به این مسیرها وصل‌اند؛ فراخوان اصلی فارسی به معرفی محصول می‌رسد. زبان و جهت سند ریشهٔ سایت نیز `fa` و `rtl` است.
- صفحه‌ها برای معرفی محصول و هدایت به اپ، قالب‌ها، تعرفه‌های فعلی و پشتیبانی نوشته شده‌اند. وضعیت هر قابلیت صریح است: فرم‌ها داخلی و دیتابیس‌متصل‌اند، دامنهٔ AI تابع نسخه/تنظیم است، و پیش‌نمایش‌های صفحه نمونهٔ نمایشی‌اند. این تغییر وب، فقط قابلیت‌های موجود را معرفی می‌کند و ادعای برابری با ۳۲۶ قابلیت Notion یا فعال‌بودن قابلیت ابری/عمومی نمی‌کند.
- فایل‌ها: `apps/website/app/product/{page.tsx,[slug]/page.tsx}`، اجزای `apps/website/components/product/{product-cards,product-overview,product-detail}.tsx`، دادهٔ `apps/website/lib/hambaft-product.ts`، اتصال‌های صفحهٔ اصلی/منو/پابرگ، `apps/website/app/layout.tsx`، متادیتا و سایت‌مپ؛ آزمون مرورگر `apps/website/cypress/e2e/product-pages.cy.ts` و رگرسیون سایت‌مپ `apps/website/scripts/tests/hambaft-branding.test.mjs`.
- بررسی: `tsc --noEmit` و ESLint هدفمند بدون خطا؛ `npm run build` موفق شد و ۲۱۲ صفحهٔ استاتیک را تولید کرد؛ Cypress روی خروجی تولیدی، هاب و پنج صفحه و canonical/site map را در ۷ آزمون بررسی کرد (۷/۷). اعتبارسنجی پیش از ساخت برای ۲۲۳ URL سایت‌مپ موفق شد. هنگام ساخت، endpoint قیمت Cloud Pro خطای موقتی `no-store` ثبت کرد و مسیر فعلی fallback خودش را نشان می‌دهد. تعرفهٔ قطعی، پرداخت/checkout و ثبت سفارش در این تغییر ساخته نشده‌اند و تا فراهم‌شدن قیمت و backend واقعی نباید سایت را فروشگاه پرداخت‌شونده معرفی کرد.
- گام بعد: تعرفه و شرایط فروش را تأیید کنید، سپس endpoint و provider پرداخت واقعی را به یک مسیر امن سفارش/رسید متصل کنید؛ قبل از انتشار، بازبینی حقوقی ادعاهای قابلیت‌ها، QA دسکتاپ/موبایل و TLS دامنه را انجام دهید. تا آن زمان این کار فقط مرکز معرفی محصول و مسیرهای موجود سایت است، نه پیاده‌سازی همهٔ امکانات Notion یا انتشار نهایی فروش.

## سایت هم‌بافت — اتصال فراخوان‌ها به اپ واقعی (۲۰۲۶-۱۲-۰۸)

- دکمه‌های ورود/شروع در صفحهٔ اصلی، صفحهٔ امکانات، تعرفه‌ها و منو در نبود تنظیم جداگانه به `https://app.hambaft.ir` می‌روند؛ `NEXT_PUBLIC_WEB_APPLICATION_URL` برای محیط جایگزین باقی می‌ماند و مقصدهای AppFlowy برای فراخوان برند هم‌بافت رد می‌شوند. مسیر سروری گالری قالب نیز از همین مقصد به‌عنوان fallback استفاده می‌کند.
- فایل‌ها: `apps/website/lib/web-application.ts`، `apps/website/lib/templateAPI.ts`، `apps/website/app/api/template-center/[...path]/route.ts`، `apps/website/README.md` و آزمون‌های `apps/website/cypress/e2e/{home-fa,product-pages}.cy.ts`.
- بررسی: `tsc --noEmit` و ESLint هدفمند بدون خطا گذشتند؛ فایل `home-fa.cy.ts` در ESLint تعداد ۲۵ هشدار `padding-line-between-statements` دارد. `npm run build` با ۲۱۲ صفحه موفق شد. Cypress روی خروجی تولیدی در آزمون محصول ۸ مورد از ۸ مورد را گذراند و proxy محلی Template Center پاسخ ۲۰۰ با `code=0` داد. endpoint زندهٔ قالب هم پاسخ ۲۰۰ می‌دهد اما فهرست قالب‌ها و گروه‌ها خالی است؛ `/login`، `/sign-up` و `/signup` اپ هم‌بافت هرکدام ۲۰۰ دادند. بیلد هشدار `no-store` در endpoint قیمت Cloud و هشدارهای قبلی وابستگی/ESLint را ثبت کرد.
- محدودیت و گام بعد: سایت زنده در آخرین بررسی `/product` را ۴۰۴ می‌داد؛ تغییرهای این شاخه هنوز منتشر نشده‌اند. خالی بودن کاتالوگ زنده، نبود قیمت قطعی، فرم فروش/پشتیبانی و provider پرداخت اجازهٔ ادعای سفارش یا فروش آنلاین نمی‌دهد. پس از تعیین قیمت، مقصد درخواست مشتری و روش پرداخت، مسیر واقعی سفارش/پیگیری را با مجوز و نگهداری امن اطلاعات اضافه کنید؛ پیش از انتشار سایت، QA نهایی دامنه و مرورگر را انجام دهید.

## سایت هم‌بافت — راه خروج از گالری قالب خالی (۲۰۲۶-۱۲-۰۸)

- وقتی API موفق است اما هیچ قالب منتشرشده‌ای برنمی‌گرداند، صفحهٔ گالری هم‌بافت وضعیت خالی را همراه لینک فایل‌های شروع رایگان نشان می‌دهد. دادهٔ ساختگی یا دکمهٔ تکثیرِ غیرواقعی اضافه نشده است؛ صفحهٔ دارای خطای API هم همان پیام بازیابی قبلی را نگه می‌دارد.
- فایل‌ها: `apps/website/components/template-center/template-home.tsx` و آزمون `apps/website/cypress/e2e/product-pages.cy.ts`؛ عبارت «دیدن فایل‌های شروع» از پیام بازیابی موجود استفاده می‌کند.
- بررسی: `tsc --noEmit`، ESLint هدفمند و Prettier هدفمند موفق شدند؛ `npm run build` با ۲۱۲ صفحه و اعتبارسنجی پیش از ساخت برای ۲۲۳ URL سایت‌مپ موفق شد. Cypress روی build تولیدی ۹/۹ آزمون صفحهٔ محصول را گذراند، از جمله حالت واقعیِ API خالی. هشدارهای شناخته‌شدهٔ `sharp` اختیاری، Browserslist، فاصله‌گذاری lint در فایل‌های قدیمی و خطای `no-store` قیمت Cloud/نمایش fallback باقی‌اند.
- محدودیت و گام بعد: API زنده همچنان ۲۰۰ با آرایه‌های خالی می‌دهد؛ فایل‌های CSV جدول شروع‌اند و فضای کار ازپیش‌ساخته یا template قابل تکثیر نیستند. پس از انتشار قالب‌های تأییدشده در مرکز ابری، گالری را با حساب واقعی، پیش‌نمایش، مجوز و تکثیر به فضای کار QA کنید. قیمت، checkout و انتشار دامنهٔ معرفی هنوز باز هستند.

## سایت هم‌بافت — معرفی جست‌وجو و نمای تقویم (۲۰۲۶-۱۲-۰۸)

- دو صفحهٔ فارسی `/product/search` و `/product/calendar` به هاب، کارت‌های صفحهٔ اصلی، منوی محصول، پابرگ، فراداده و sitemap اضافه شدند. جست‌وجو به عنوان صفحه‌ها و workspaceهای مجاز محدود توضیح داده می‌شود؛ full-text، جست‌وجوی دانش سازمانی یا پاسخ AI وعده داده نمی‌شود. تقویم نمای داخل همان دیتابیس است، نه برنامهٔ مستقل چندمنبعی مانند Notion Calendar؛ نوشتن همچنان به مجوز و قفل دیتابیس وابسته است.
- فایل‌ها: `apps/website/lib/hambaft-product.ts`، `components/product/hambaft-capabilities.tsx`، `lib/config/navigation.tsx`، `lib/config/footer.tsx`، `lib/hambaft-site-metadata.ts`، `app/product/page.tsx`، آزمون `cypress/e2e/product-pages.cy.ts` و سیاست برند `scripts/tests/hambaft-branding.test.mjs`.
- بررسی: Prettier و lint هدفمند (صفر خطا؛ پنج هشدار فاصله‌گذاری در `hambaft-site-metadata.ts`) موفق شدند؛ آزمون هدفمند سیاست هاب ۱/۱ گذشت. `npm run build` با type-check و ۲۱۴ صفحه موفق شد و اعتبارسنجی پیش از ساخت ۲۲۳ URL را گذراند؛ Cypress روی build تولیدی ۱۱/۱۱ مورد را گذراند. اجرای کامل `hambaft-branding.test.mjs` نتیجهٔ ۴/۵ داشت: آزمون ترجمهٔ قدیمی به‌دلیل متن `AppFlowy` در `frontend/appflowy_flutter/assets/translations/am-ET.json` شکست خورد؛ آزمون هاب محصول پاس است. هشدار `sharp` اختیاری، Browserslist و fallback endpoint قیمت Cloud ثبت شدند.
- گام بعد: صفحه‌های تازه تا انتشار عمومی ۴۰۴ هستند؛ پس از تأیید انتشار، وضعیت دامنه و sitemap را live بررسی کنید. تقویم چندمنبعی و جست‌وجوی متن کامل همچنان خارج از محدودهٔ قابلیت‌های فعلی‌اند. برای فعال‌کردن فروش هم قیمت، مقصد درخواست مشتری و provider پرداخت لازم‌اند.

## وب — چیدمان ماندگار جزئیات ردیف دیتابیس (۲۰۲۶-۱۲-۰۸)

- جزئیات همهٔ ردیف‌های دیتابیس، چیدمان را از نمای پیش‌فرض دیتابیس می‌خواند: حالت ساده یا زبانه‌ای، زبانهٔ محتوا و ویژگی‌ها، گروه‌های ویژگی با نام/ترتیب/فیلدهای اختصاصی، نمایش نظرها و عرض کامل. بخش‌های محتوا هنگام جابه‌جایی نصب می‌مانند تا پیش‌نویس ویرایش از بین نرود؛ تغییر زبانه با محافظ خروج RowPeek و صفحه‌کلید RTL هماهنگ است. پنجرهٔ چیدمان برای همهٔ ردیف‌ها اعمال می‌شود.
- ذخیره در metadata همان نمای پیش‌فرض انجام می‌شود و کلیدهای نامرتبط `extra` و فیلدهای native مانند `pinned` و `details` حفظ می‌شوند. مسیر Cloud legacy، ACL مالک/قفل را دوباره بررسی می‌کند؛ قفل advisory در مسیرهای REST مربوط به update-page، extra، نام، آیکون و favorite مشترک است. تغییرات ساختار پوشه و writerهای realtime/WebSocket یا Cloud تجاری فعال ممکن است بیرون این قرارداد باشند؛ اتصال و آزمون سرور فعال هنوز باز است. زبانهٔ linked database، آیکون/جزئیات قابل‌پین و رفتارهای native همهٔ پلتفرم‌ها هنوز تکمیل نشده‌اند.
- فایل‌ها: `apps/web/src/application/database-yjs/row-page-layout.ts` و آزمونش؛ `apps/web/src/application/services/js-services/http/page-api.ts`، `domains/page.ts` و آزمون endpoint؛ `apps/web/src/components/database/DatabaseRow.tsx`، `components/database/components/database-row/{DatabaseRowProperties.tsx,RowPageSections.tsx}` و آزمون `RowPageSections.test.tsx`؛ ترجمه‌های `en.json` و `fa.json`؛ `services/cloud-legacy/libs/shared-entity/src/dto/workspace_dto.rs`، `services/cloud-legacy/src/api/workspace.rs` و `services/cloud-legacy/src/biz/workspace/page_view.rs`.
- بررسی: سه suite Jest هدفمند، ۸ تست شامل ساخت گروه ویژگی و ذخیرهٔ metadata، پس از اجرای جدا از کامپایل Rust موفق شدند؛ ESLint هدفمند صفر خطا داد (فایل‌های test به‌طور پیش‌فرض ignore هستند و هشدار import `EditorSkeleton` از قبل وجود دارد)؛ `rustfmt` و `git diff --check` اجرا شده‌اند. پوشش کامل fa/en به‌دلیل ناسازگاری قبلی متن `mcp.setup.chatgpt.step4` (`@هم‌بافت` در برابر `@Hambaft`) شکست خورد؛ زیرکلیدهای تازهٔ `grid.rowPage` در دو زبان برابرند (۴۸ کلید). type-check کامل وب پس از حدود ۸ دقیقه، بی‌خروجی و بدون تشخیص، دستی متوقف شد. آزمون Rust پس از نصب toolchain در ساخت سرد وابستگی‌ها متوقف شد و خود تست اجرا نشد؛ نتیجهٔ compile/run هنوز باز است. QA مرورگر با Cloud واقعی، موبایل و حالت تیره انجام نشده است.
- گام بعد: اجرای تست Rust پس از گرم‌شدن cache، بررسی endpoint روی Cloud واقعاً متصل به هم‌بافت و رقابت هم‌زمانی میان وب و realtime، سپس تکمیل زبانهٔ linked database و QA دسکتاپ/موبایل و RTL. تا آن زمان این کار تکمیل parity Notion یا استقرار زنده محسوب نمی‌شود.

## جداسازی هویت نمایشی هم‌بافت (۲۰۲۶-۱۲-۰۷)

- نام، لوگو، آیکن، عنوان و فرادادهٔ وب، متن‌های نمایشی وب و Flutter، پیام‌های خطا و سربرگ MCP به هم‌بافت تغییر کردند؛ نسخهٔ فارسی از «هم‌بافت» استفاده می‌کند. مسیر مستندات به `docs.hambaft.ir` اشاره می‌کند و ریشهٔ دامنه برای راهنمای فارسی تنظیم شده است. شناسه‌های نصب Android/iOS/Desktop، شناسهٔ بسته و Bundle، طرح لینک `appflowy-flutter`، مسیر داده و سازگاری deep link دست‌نخورده‌اند، بنا بر درخواست حفظ نصب فعلی. نام‌های داخلی و ارجاع‌های تاریخی/حقوقی upstream که بخشی از قرارداد یا محتوای موروثی‌اند نیز عمداً باقی مانده‌اند.
- فایل‌های تغییرکردهٔ دقیق در `doc/hambaft-branding-files.txt` ثبت شده‌اند؛ کانون‌ها شامل `apps/web/`، `apps/website/`، `frontend/appflowy_flutter/`، `frontend/resources/flowy_icons/` و `frontend/resources/translations/` هستند. آزمون بازگشت `apps/website/scripts/tests/hambaft-branding.test.mjs` حضور نام‌های فارسی/انگلیسی، دامنهٔ docs، متادیتا و نگهداری شناسه‌های نصب را بررسی می‌کند.
- بررسی‌ها: آزمون‌های Node سایت (۶ مورد)، آزمون‌های Jest انتشار (۸۹ مورد) و آزمون‌های Jest پیام خطا و MCP (۱۲۰ مورد) موفق شدند؛ Jest یک worker را به‌دلیل پاک‌نشدن timer با اجبار بست، بدون شکست تست. Node نیز هشدار پیکربندی ESM داد، بدون شکست تست. `git -c core.whitespace=cr-at-eol diff --check` نیز برای حفظ فایل ترجمهٔ CRLF استفاده شد. Flutter/Dart و build کامل سایت در این محیط در دسترس نبودند؛ DNS، TLS، Nginx و انتشار تولیدی از این تغییرات انجام/تأیید نشده‌اند.
- گام بعد: آخرین `main` را fetch کنید، فقط با fast-forward عادی commit را به GitHub برسانید و hash شاخهٔ remote را تأیید کنید؛ سپس در محیط انتشار، build پلتفرم‌ها و smoke test دامنه‌های `docs.hambaft.ir` و `hambaft.ir` را انجام دهید.

## انتقال راهنما به زیردامنهٔ مستندات (۲۰۲۶-۱۲-۰۷، آمادهٔ انتشار)

- روی `docs.hambaft.ir` ریشه به صفحهٔ شروع و مسیرهای تک‌سطحی مقاله به همان مقاله‌های فارسی rewrite می‌شوند؛ sitemap و robots ویژهٔ مستندات، canonicalهای ریشه‌ای، و هدایت دائمی `/guide/...` به دامنهٔ مستندات اضافه شدند. پیوند راهنمای داخل اپ به `https://docs.hambaft.ir` تغییر کرد.
- بررسی زنده: DNS به `62.60.128.130` resolve می‌شود. HTTPS هنوز گواهی `arcpol.com` ارائه می‌کند و بدون اعتبارسنجی TLS رد می‌شود؛ HTTP/HTTPS با نادیده‌گرفتن TLS صفحهٔ ثابت Nginx برمی‌گرداند. SSH به نام میزبان تنظیم‌شدهٔ `arcpol` در این محیط resolve نشد؛ پیکربندی Nginx، گواهی و انتشار زنده تغییر نکردند.
- فایل‌های این بخش: middleware، مسیرهای sitemap/robots و نمونهٔ Nginx در `apps/website/deploy/docs.hambaft.ir.nginx.conf`، canonical و redirect سایت، پیوند راهنمای اپ و آزمون سیاست SEO. آزمون sitemap/robots (۲ مورد)، آزمون مرتبط اپ (۲۴ مورد)، قالب‌بندی و `git diff --check` گذشتند. بیلد Next.js پس از ۱۱ دقیقه، هم‌زمان با بیلد و نصب وابستگی در نشست‌های دیگر، برای آزادکردن منابع متوقف شد و نتیجهٔ بیلد در دست نیست. اتصال SSH به IP با کلید شناخته‌شده رد شد (`Permission denied`)، پس سرور تغییر نکرد.
- گام بعد: گواهی TLS برای `docs.hambaft.ir` صادر و در Nginx سرور `62.60.128.130` نصب شود؛ VirtualHost آن دامنه را به سرویس Next.js سایت روی پورت `30013` بفرستد؛ سپس build/release و بررسی `https://docs.hambaft.ir/`, یک مقاله، sitemap و robots انجام شود. مدیریت CMS در کنسول همچنان به API ماندگار و مجوز سمت سرور نیاز دارد.

## گالری پویای قالب هم‌بافت و کنسول مدیر (۲۰۲۶-۱۲-۰۷)

- شاخهٔ محلی در آغاز روی `555ac3b21c2` بود و در دو نوبت GitHub مجموعاً ۱۲ commit جلوتر رفت. تغییرات محلی ذخیره، `main` فقط با `--ff-only` تا `b279c541a08` جلو برده و همهٔ تغییرات محلی بازگردانده شدند؛ یادداشت‌های upstream در دو نقشهٔ راه نیز حفظ شدند.
- مسیر `/templates` از API واقعی Template Center داده می‌گیرد و برای هم‌بافت عنوان‌ها، مسیرهای جزئیات، پیش‌نمایش، حالت خالی/خطا و CTA فارسی دارد. دکمهٔ CTA به مسیر واقعی `action=duplicate` اپ می‌رود تا ورود، انتخاب فضا و تکثیر مجاز توسط اپ انجام شود. درخواست‌های عمومی مرورگر از مسیر هم‌مبدأ سایت عبور می‌کنند تا به CORS جدا نیاز نباشد. آدرس Cloud در سایت باید با `APPFLOWY_CLOUD_URL` (ترجیحی) یا `NEXT_PUBLIC_HAMBAFT_API_URL` تنظیم شود؛ آدرس اپ از `NEXT_PUBLIC_WEB_APPLICATION_URL` می‌آید.
- کنسول Cloud یک بخش فهرست قالب با پیوند ویرایش به فرم موجود اپ دارد. API سمت سرور نوشتن قالب، دسته، سازنده و تصویر سازنده را به JWT تأییدشده محدود می‌کند؛ برای هم‌بافت، نقش `supabase_admin` و ایمیل `admin@hambaft.ir` لازم است و دسترسی مدیران فعلی `@appflowy.io` حفظ می‌شود. شرط ایمیل در UI به‌تنهایی مجوز نیست. ساخت قالب تازه از صفحهٔ منتشرشده و فرم موجود اپ انجام می‌شود.
- فایل‌های کاتالوگ: `apps/website/app/api/template-center/[...path]/route.ts`، `app/sitemap.ts`، `app/templates/page.tsx`، `app/templates/[slug]/components/category-view.tsx`، `template-view.tsx`، `components/template-center/hambaft-template-start.tsx`، `template-home-search.tsx`، `template-home.tsx`، `template-item.tsx`، `templates-context.tsx`، `template/related-templates.tsx`، `template/template-details.tsx`، `template/template-section.tsx`، `upstream-catalog-notice.tsx`، `lib/interface.ts`، `lib/schema.ts`، `lib/templateAPI.ts` و `lib/hambaft-site-metadata.ts`.
- فایل‌های اپ و مدیر: `apps/web/src/@types/translations/en.json`، `fa.json`، `components/_shared/help/Help.tsx`، `components/app/SideBarBottom.tsx`، `components/app/settings/MembersPanel.tsx`، `MembersPanel.groups.test.tsx`، `components/as-template/AsTemplateButton.tsx`؛ `services/cloud-legacy/admin_frontend/README.md`، `assets/console.css`، `src/error.rs`، `src/templates.rs`، `src/web_app.rs`، `templates/components/admin_sidebar.html`، `admin_templates.html` و `services/cloud-legacy/src/api/template.rs`.
- فایل‌های نگه‌داشته‌شدهٔ راهنما/فاکتور در همین commit: `apps/website/README.md`، `app/docs-robots.txt/route.ts`، `app/docs-sitemap.xml/route.ts`، `app/guide/page.tsx`، `app/guide/[slug]/page.tsx`، `components/guide/guide-search.tsx`، `lib/hambaft-guide.ts`، `middleware.ts`، `next.config.mjs`، `deploy/docs.hambaft.ir.nginx.conf`، `app/starter-kits/page.tsx`، `app/use-cases/page.tsx`، `app/use-cases/sales-invoice/page.tsx`، `public/starter-files/hambaft-invoice-items.csv`، `hambaft-invoices.csv`، `scripts/legacy-seo/sitemap.xml`، `scripts/tests/hambaft-search-policy.test.mjs`، `apps/web/src/components/app/settings/__tests__/MembersPanel.groups.test.tsx`، `doc/notion-execution-plan.fa.md` و `doc/notion-feature-parity-roadmap.fa.md`.
- بررسی‌ها: آزمون‌های Node مربوط به canonical و سیاست جست‌وجو ۲۰/۲۰ و اعتبارسنجی دسته‌بندی/SEO برای ۲۲۳ URL پیش از قالب‌بندی گذشتند. پس از قالب‌بندی، تست سیاست جست‌وجو ۲/۲، پوشش ترجمهٔ فارسی ۱/۱، آزمون هدفمند پیوند راهنمای اپ ۱ مورد (۲۳ مورد دیگر در فایل رد شدند)، `rustfmt --check`، `git diff --check` و `prettier --check` برای فایل‌های اپ، فایل‌های سایت (با حل وابستگی Prettier به `NODE_PATH` اپ)، و فایل‌های کد تازه‌افزوده‌شده گذشتند؛ تنها هشدار Prettier مربوط به گزینهٔ منسوخ `jsxBracketSameLine` است. اجرای دوبارهٔ مجموعهٔ کامل سایت و validatorها به‌دلیل نبود `gray-matter` (و ابتدا `prettier`) در `node_modules` ناقص محیط کامل نشد؛ دو تست مستقل سیاست robots/sitemap جداگانه پاس شدند. `cargo check -p admin_frontend` موفق شد. اجرای نخست `cargo check -p appflowy-cloud` با `protoc` همراه مخزن، پس از حدود ۱۲ دقیقه با کد ۱۴۳/SIGTERM متوقف شد؛ اجرای دوم با cache موفق شد (۹ دقیقه و ۲۷ ثانیه)، تنها با هشدار تابع استفاده‌نشده در `appflowy-collaborate`. build تولیدی Next.js نیز موفق شد: کامپایل و type-check گذشتند و ۲۰۶ صفحه تولید شد. هشدارها: `sharp` اختیاری نصب نیست، دادهٔ Browserslist قدیمی است، چند فاصله‌گذاری ESLint موجود است، و API قیمت Cloud با درخواست `no-store` پیام fallback داد؛ build با exit code صفر پایان یافت. آزمون واحد نقش Cloud برای ساخت test binary وابستگی‌های dev اضافی را می‌سازد و پس از ۲۷ دقیقه با کد ۱۴۳/SIGTERM متوقف شد، پیش از اجرای خود تست؛ بنابراین پوشش runtime این تابع همچنان باز است. `pnpm` در محیط نصب نیست. تنظیم env واقعی، انتشار Cloud/site و آزمون نقش واقعی مدیر هنوز در میزبانی Hambaft تأیید نشده‌اند.
- گام بعد: وابستگی‌های سایت شامل `gray-matter` را در runner کامل فراهم کنید تا آزمون‌های کامل سایت و validatorها دوباره اجرا شوند. در انتشار، `APPFLOWY_CLOUD_URL`، `NEXT_PUBLIC_HAMBAFT_SITE_URL`، `NEXT_PUBLIC_HAMBAFT_API_URL` و `NEXT_PUBLIC_WEB_APPLICATION_URL` را تنظیم کنید، Cloud و سایت را منتشر کنید، و نقش واقعی `admin@hambaft.ir` و یک کاربر معمولی را end-to-end بررسی کنید.

## انتشار راهنمای فارسی هم‌بافت (۲۰۲۶-۱۲-۰۷، محتوای عمومی)

- صفحهٔ `/guide/getting-started-with-appflowy` و ۱۴ مقالهٔ راهنمای فارسی در `apps/website/app/guide` و `apps/website/lib/hambaft-guide.ts` اضافه شدند. موضوع‌ها شامل ساخت صفحه و زیرصفحه، قالب، فضاها و دسترسی، AI، انتقال از Notion، پیمایش، زبانه‌ها، همکاری و دیتابیس است. صفحات راست‌به‌چپ، دارای پیوند میان مقاله‌ها و فرادادهٔ فارسی هستند و به sitemap هم‌بافت اضافه می‌شوند.
- بخش ویرایش از `console.hambaft.ir` تکمیل نشده است: کنسول کنونی فقط مسیرهای مدیریت کاربر و SSO دارد؛ API و ذخیره‌سازی محتوای مستندات و اتصال به ویرایشگر هم‌بافت هنوز وجود ندارد. این پیاده‌سازی نباید با دادهٔ ثابت یا ذخیرهٔ موقت وانمود کند که CMS واقعی است.
- فایل‌های این بخش: `apps/website/app/guide/page.tsx`، `apps/website/app/guide/[slug]/page.tsx`، `apps/website/components/guide/guide-search.tsx`، `apps/website/lib/hambaft-guide.ts` و sitemap/فرادادهٔ سایت. آزمون سیاست sitemap و robots (۲ مورد)، `git diff --check` و قالب‌بندی فایل‌های تازه‌افزوده‌شده گذشتند. بیلد مستقیم Next.js پس از بیش از شش دقیقه و هم‌زمانی چند بیلد در محیط، بدون نتیجهٔ نهایی متوقف شد؛ `pnpm` نصب نیست. بررسی DNS، TLS و انتشار `docs.hambaft.ir` روی محیط میزبانی در این مخزن قابل تأیید نیست.
- گام بعد: پیاده‌سازی مدل و migration ماندگار محتوا در Cloud، API عمومی فقط‌خواندنی برای محتوای منتشرشده، API مدیرمحور برای پیش‌نویس/انتشار با احراز مجوز در سمت سرور، و اتصال آن به ویرایشگر واقعی هم‌بافت در کنسول؛ سپس قراردادن سایت روی دامنهٔ `docs.hambaft.ir` و هدایت پیوندهای راهنما به آن.

## دسترسی به قالب‌های سایت هم‌بافت و نمونهٔ فاکتور (۲۰۲۶-۱۲-۰۷، مرحلهٔ اولیه)

- در مرحلهٔ اولیه، میان‌بر نوار کناری به `/starter-kits` می‌رفت و این صفحه شامل دو فایل CSV نمونهٔ فاکتورها و اقلام بود. پس از پیاده‌سازی گالری بالا، میان‌بر و پیوند راهنمای اپ به `/templates` می‌روند؛ `/starter-kits` همچنان فایل‌های شروع را نگه می‌دارد.
- راهنمای `/use-cases/sales-invoice` مراحل واردکردن دو جدول و پیوند ردیف‌ها با زیرجدول را می‌گوید. فایل‌ها نمونه‌اند و شماره‌گذاری، رابطه یا فرمول را خودکار ایجاد نمی‌کنند.
- در آن مرحله، سایت کاتالوگ قالب‌ها را نشان نمی‌داد و کنسول مدیر یا مجوز سمت سرور برای ویرایش قالب وجود نداشت. این بخش با پیاده‌سازی گالری و کنسول در ابتدای همین برنامه تکمیل شد؛ مجوز انتشار موجود AppFlowy دور زده نشد.
- فایل‌های این بخش: `apps/web/src/components/_shared/help/Help.tsx`، `apps/web/src/components/app/SideBarBottom.tsx`، ترجمه‌های `en.json` و `fa.json`، صفحهٔ قالب شروع، فایل‌های CSV، راهنمای فاکتور، فهرست کاربردها و فرادادهٔ سایت. `git diff --check` و parse دو فایل ترجمه گذشتند. یک build سایت ۱۸۹ صفحه را ساخت؛ پس از تغییرهای هم‌زمان در template center، اجرای تکراری طی بررسی نوع‌ها روی نبود `duplicate_enabled` در `PublishInfo` شکست خورد. همان فایل نوع حین کار تغییر کرد؛ build دیگری روی درخت پایدار انجام نشد. API قیمت Cloud نیز هنگام build قبلی در دسترس نبود و مسیر جایگزین را ثبت کرد. build وب اپ با heap پیش‌فرض Node به سقف حافظه رسید؛ تکرار با `NODE_OPTIONS=--max-old-space-size=4096` موفق شد و ۱۰٬۳۰۸ ماژول را در ۱۲ دقیقه و ۳۰ ثانیه ساخت. هشدارهای chunk بزرگ، import پویای موجود، Tailwind و Browserslist باقی‌اند. تست خودکار، QA مرورگر و استقرار زنده اجرا نشدند؛ Rust و Dart هم اجرا نشدند.
- گام بعد در آن مرحله: پس از فراهم‌شدن backend ماندگار و روش مجوزدهی مدیران، مسیر افزودن/بازبینی/انتشار قالب و کپی مستقیم به فضای کار را وصل کنید؛ این کار اکنون در بخش گالری بالا انجام شده و فقط انتشار/پیکربندی زنده باقی است.

## انتشار نهایی وب هم‌بافت (۲۰۲۶-۱۲-۰۷)

- `main` تا commit عملکردی `65212f93bc1` با GitHub همگام شد. پس از `7df11bf4f09` تغییری در `apps/web` و پس از `6ed83adb675` تغییری در `apps/website` نبود؛ releaseهای زنده با آخرین کد همان بخش‌ها منطبق‌اند.
- بیلد Vite از `apps/web` در `7df11bf4f09` با ۱۰٬۳۰۸ ماژول و زمان ۶ دقیقه و ۵۵ ثانیه موفق شد. آزمون‌های هدفمند فیلتر اسپرینت (۷ تست) و سلول AI (۵ تست) گذشتند. هشدارهای chunk بزرگ، import پویای موجود، Browserslist و Tailwind باقی‌اند.
- بیلد Next.js سایت در `6ed83adb675` با ۱۸۸ صفحه و sitemap دارای ۲۲۱ URL موفق شد. آزمون عمومی خانه، راهنما، قالب‌ها، قیمت، دانلود و مسیرهای اصلی ۲۰۰ داد؛ پیوند خانه به فایل نمونهٔ پروژه کار می‌کند. API قیمت Cloud Pro بالادستی پاسخ نداد و سایت پیام جایگزین نشان می‌دهد.
- `app.hambaft.ir` از release `web-main-7df11bf` و `hambaft.ir` از `website-main-6ed83adb` سرو می‌شوند. مسیرهای ورود و اپ ۲۰۰ هستند و `/console/upgrade-plan` پس از هدایت به ورود، hostname اصلی خود (`console.hambaft.ir` یا `app.hambaft.ir`) را حفظ می‌کند.
- commitهای رابط کنسول Cloud در `services/cloud-legacy` هستند و در سرویس زنده بازسازی/منتشر نشده‌اند؛ به‌روزرسانی آن سرویس به build Rust نیاز دارد. در این نوبت هیچ build مربوط به Rust یا Dart اجرا نشد.

## ادغام جدول مرتبطِ قابل ویرایش در اپ وب (۲۰۲۶-۱۲-۰۷)

- تغییرهای جدول‌های زیرِ Relation در commitهای `32ea3e4c29`، `779393094c` و `d80d20793f` روی `main` ادغام شدند؛ HEAD نهایی در زمان انتشار `1658a02e87b` بود. جدول مرتبط سلول‌های همان دیتابیس را در نمایی محدود و با ترتیب ستون‌های قابل‌مشاهده نشان می‌دهد؛ فیلدهای Relation، Formula و Rollup هم در محدودهٔ پنج ستون پشتیبانی می‌شوند.
- ویرایش فقط وقتی فعال است که هم نمای مبدأ اجازهٔ نوشتن بدهد و هم فرادادهٔ معتبر نمای مقصد دسترسی خواندن/نوشتن و بازنبودن قفل را تأیید کند. زمینهٔ سند، نما و ردیف‌های دیتابیس مقصد جداگانه تنظیم می‌شود؛ در حالت بدون زمینهٔ معتبر، نمایش فقط‌خواندنی قبلی باقی می‌ماند.
- آزمون‌های سه مجموعهٔ زیرجدول و تایم‌لاین (۳۶ تست) و آزمون‌های سلول متن AI (۲ تست) گذشتند؛ Jest هنگام خروج در دو اجرا workerهایی را به‌دلیل timer باز بست. `git diff --check` پاک بود. بیلد Vite از درخت `apps/web` منطبق با `1658a02e87b` موفق شد؛ import دوری نوع فرمول اصلاح شد و فقط هشدارهای chunk بزرگ و import پویای موجود باقی ماند. بیلد Next.js از `1658a02e87b` نیز با ۱۸۸ صفحه و sitemap دارای ۲۲۱ URL موفق شد. هر دو نسخه روی دامنه‌های `hambaft.ir` و `app.hambaft.ir` منتشر شدند؛ مسیرهای اصلی ۲۰۰ دادند و redirect ارتقای طرح روی hostname کنسول ماند. مسیر `/pricing` نیز ۲۰۰ می‌دهد، اما API قیمت‌گذاری Cloud Pro بالادستی timeout می‌شود و متن جایگزین نشان می‌دهد. Type-check کامل پس از ۷ دقیقه نتیجهٔ قابل‌ثبت نداد. کد static کنسول Cloud در commitهای بعدی GitHub به‌روزرسانی شد ولی سرویس Cloud بازسازی/منتشر نشد؛ هیچ build مربوط به Rust یا Dart اجرا نشد. QA چندحسابی و کنترل Cloud زنده انجام نشد. Auto-number تا تخصیص اتمیک امن بیرون از Rust عقب می‌ماند.

## ادغام کتابخانهٔ دیتابیس هم‌بافت (۲۰۲۶-۱۲-۰۶)

- worktree `hambaft-library-work` با main ادغام شد: فهرست دیتابیس‌های قابل‌دسترسی، جست‌وجو، اخیر و علاقه‌مندی، و پنجرهٔ جزئیات بر پایهٔ نمای پوشه اضافه شدند. خواندن دادهٔ ناشناخته fail-closed است و ذخیره پیش از نوشتن حساب، workspace، قفل، مجوز و تغییر هم‌زمان داده را بررسی می‌کند؛ مقایسهٔ قبل از ذخیره تراکنش اتمیک سرور نیست. نسخهٔ جدیدتر محافظ ثبت‌نام حفظ شد. کلیدهای ترجمهٔ پویا به شکل نوع‌دار اصلاح شدند. ۱۴ آزمون کتابخانه و انتخاب نماها گذشتند؛ Jest هنگام خروج یک worker را اجباری بست. `tsc --noEmit --project tsconfig.web.json` پس از ۲۴۰ ثانیه بدون نتیجه متوقف شد؛ QA مرورگر و سرور زنده باز است.


## ادغام ثبت‌نام و راه‌اندازی هم‌بافت (۲۰۲۶-۱۲-۰۶)

- بخش حساب از worktree `hambaft-release` به شاخهٔ جاری منتقل شد: ثبت‌نام نام شخص و فضای کار را می‌گیرد و پس از تأیید، نام‌ها با اقدام صریح کاربر ذخیره می‌شوند. هنگام اختلاف شناسهٔ حساب و اطلاعات فضای کار یا تغییر حساب پس از درخواست اول، نوشتن بعدی متوقف می‌شود. در مجموع ۱۳ آزمون مرتبط در دو مجموعه گذشتند؛ Jest هنگام خروج یک worker را اجباری بست. parse ترجمه‌ها و `git diff --check` انجام شد؛ type-check کامل پس از ۱۸۰ ثانیه بدون نتیجه متوقف شد؛ گردش مرورگر و Cloud در این ادغام دوباره اجرا نشدند. ارتقای وابستگی سایت و سایر تغییرات worktree جداگانه بررسی می‌شوند؛ هیچ استقرار تازه‌ای در این ادغام انجام نشد.


## بازیابی ترجمهٔ خطاهای موتور فرمول (۲۰۲۶-۱۲-۰۶)

- بخشی از تغییرات ثبت‌نشدهٔ `appflowy-p05-title-audit-7f4d0d1` به موتور فرمول منتقل شد: پیام‌های تجزیه و محاسبه از کلیدهای فارسی/انگلیسی استفاده می‌کنند و نام شناسه و تابع در خطاهای مرتبط جای‌گذاری می‌شود. در حل تعارض، اعتبارسنجی لینک و رفتار جدید اعداد و تاریخ فعلی حفظ شدند. پس از ادغام تغییر جدید محاسبهٔ Rollup، ۲۲ آزمون شامل سه آزمون ترجمه، ۱۶ آزمون سازگاری evaluator و سه آزمون عددی Rollup گذشتند؛ آزمون وابسته به dependency plan از مجموعهٔ سازگاری کنار گذاشته شد چون bindingهای محلی قدیمی‌اند. `dart analyze` خطا یا هشدار نداشت و نکات اطلاعاتی قالب‌بندی گزارش کرد. ادغام سایر تغییرات ویرایشگر و worktree هنوز باز است.


## بازیابی ترجمه‌های قدیمی Formula و Rollup (۲۰۲۶-۱۲-۰۶)

- از worktree `appflowy-p05-title-audit-7f4d0d1` سه مجموعهٔ ترجمهٔ `databaseFormulaEditor`، `databaseFormulaError` و `databaseRollup` در فایل‌های منبع و asset فارسی و انگلیسی بازیابی شدند؛ ۲۶۶ کلید در هر زبان، با نام کلید و placeholder برابر، بدون تغییر ترجمه‌های جاری. این commit فقط دادهٔ ترجمه را حفظ می‌کند؛ اتصال مجدد پیام‌ها و ادغام کامل شاخهٔ Formula هنوز انجام نشده است. اعتبارسنجی: parse چهار JSON و مقایسهٔ کلیدها و placeholderهای دو زبان و محتوای موجود.


## ادغام worktree مدل محاسباتی و ویرایش گروهی P05 (۲۰۲۶-۱۲-۰۶)

- شاخهٔ `appflowy-p05` و تغییرات ثبت‌نشدهٔ Rust آن با main مقایسه شدند. مدل typed و مسیرهای محافظت metadata، همراه تست‌های قدیمی، در main موجودند. قرارداد و handler ویرایش گروهی و هر دو تابع Rust نیز در main وجود دارند؛ نسخهٔ جاری علاوه بر آن تغییر نوع فیلد در حین عملیات و decode نوعی changeset را بررسی می‌کند. مسیرهای جدیدتر حفظ و تاریخچهٔ قدیمی به ادغام پیوست شد؛ هیچ کد تازه‌ای در این ادغام اعمال نشد. بررسی: مقایسهٔ diff، امضا و بدنهٔ توابع، قرارداد protobuf و موارد تست metadata؛ تست metadata در محیط موقت ۹ مورد را گذراند و `git diff --check` پاک بود. تست یکپارچهٔ Rust و QA عملیاتی ویرایش گروهی در این نوبت اجرا نشدند.


## ادغام نسخهٔ اولیهٔ پیوست فرم P08 (۲۰۲۶-۱۲-۰۶)

- worktree `appflowy-p08-forms-main-9355f7a` با نسخهٔ بعدی همان پیاده‌سازی در `58d08b605b` مقایسه شد. مسیرهای اصلی بارگذاری bytes و document همان‌اند؛ نسخهٔ منتشرشده مدیریت خطای picker، مقدارهای سازگار native و پاک‌سازی فایل موقت را تکمیل می‌کند. مستندات جاری و ترجمه‌های بعدی حفظ شدند. تاریخچهٔ نسخهٔ اولیه به این ادغام پیوست؛ هیچ کد تازه‌ای در این ادغام اعمال نشد. بررسی: مقایسهٔ diff کد، منابع ترجمه و اسناد و `git diff --check`؛ تست اجرایی تازه برای ادغام مستنداتی اجرا نشد.


## ادغام worktree پیوست فرم P08 (۲۰۲۶-۱۲-۰۶)

- تغییرات `appflowy-p08-forms-main-80dfcbe` با نسخهٔ منتشرشده در `58d08b605b` مقایسه شد: همهٔ فایل‌های کد و تست تغییرکردهٔ آن worktree در آن commit محتوای یکسان دارند و چهار کلید جدید هر یک از دو ترجمه نیز یکسان‌اند. مستندات جاری شرح تکامل‌یافتهٔ قابلیت را حفظ می‌کنند. تاریخچه و تغییرات worktree به‌عنوان parent این ادغام حفظ شدند؛ کد جدیدی اعمال نشد. بررسی: مقایسهٔ blobها، مقادیر کلیدهای ترجمه و اسناد مرتبط و `git diff --check`؛ تست اجرایی تازه برای این ادغام مستنداتی اجرا نشد.


## ادغام ممیزی Location از worktree قدیمی (۲۰۲۶-۱۲-۰۶)

- تغییرات ثبت‌نشدهٔ `appflowy-p07-collab-upgrade-9355` دربارهٔ قرارداد Location و بررسی ارتقای Collab با نسخهٔ بعدی همان ممیزی در `bac02dd63` و وضعیت کنونی Map مقایسه شد. معیارهای قرارداد و سازگاری در سند P07 و رجیستر جاری موجودند؛ ارجاع قدیمی که وضعیت release را با main یکسان می‌دانست با ممیزی دقیق‌تر فعلی جایگزین نشده است. تاریخچهٔ worktree برای بازیابی حفظ شد؛ هیچ کد یا داده‌ای تغییر نکرد. بررسی: مقایسهٔ سند، plan، gap register و CSV و `git diff --check`؛ آزمون اجرایی برای ادغام صرفاً مستنداتی اجرا نشد.


## هم‌بافت میل و دامنهٔ مدیریت (۲۰۲۶-۱۲-۰۶، جزئی)

- رابط فارسی هم‌بافت میل در `apps/mail` با افزونهٔ Roundcube و پوستهٔ Elastic، صندوق واقعی IMAP و ارسال SMTP روی `mail.hambaft.ir` را ارائه می‌کند. صندوق مدیریت برای دریافت محلی و ارسال نسخه‌ای به جیمیل تنظیم شده است؛ امکانات هوش مصنوعی و اتصال جیمیل در این مرحله پیاده‌سازی نشده‌اند.
- ورود و باز کردن فرم نوشتن در مرورگر دسکتاپ و موبایل، تحویل SMTP به صندوق آزمایشی داخلی و وجود امضای DKIM بررسی شدند. تحویل ایمیل به صندوق خارجی هنوز بررسی نشده است. کنسول روی `console.hambaft.ir` با همان مبدأ می‌ماند.


## اپ وب — ایمنی ویرایش Relation بعد از تغییر مقصد (۲۰۲۶-۱۲-۰۶)

- هنگام پیوند دادن ردیف‌ها، شناسهٔ مقصد، نوع Relation، پیوند دوطرفه و محدودیت‌ها در ورود به صف ثابت می‌شوند؛ اگر فیلد مقصد یا تنظیم سمت مقابل حین بارگذاری عوض شود، عملیات به کار قبلی نمی‌نویسد. تاریخچه و نمایش فقط‌خواندنی درخواست نوشتن نمی‌سازند.
- آزمون Yjs درخواست معلق و تغییر مقصد را بازآفرینی می‌کند، و تست‌های دوطرفهٔ قبلی در CI هم اجرا می‌شوند. ساخت مدل جدید، انتقال داده، ACL سرویس یا قابلیت Relation تازه‌ای در List به این بسته اضافه نشده‌اند؛ QA چند حساب واقعی جداست.


## سایت فروش هم‌بافت — قالب پیگیری درخواست مشتری (۲۰۲۶-۱۲-۰۶)

- کارت «پیگیری درخواست‌های مشتری» و CSV فارسی واقعی با پنج ستون و سه ردیف ساختگی به قالب‌های شروع اضافه شدند. فایل تماس، حساب یا دادهٔ مشتری ندارد و پیام، یادآوری یا CRM خودکار فعال نمی‌کند.
- آزمون مرورگر پیوند دانلود و محتوای UTF-8 را می‌سنجد؛ آزمون بستهٔ Next مستقل نیز پاسخ HTTP، MIME و ستون‌های همین فایل را بررسی می‌کند. قیمت، حساب مشتری و انتشار سایت زنده دست‌نخورده‌اند.


## نسخهٔ نصبی — بازهٔ ترکیبی تاریخ بدون ساعت و ساعت‌دار (۲۰۲۶-۱۲-۰۶)

- رفتار وب `64c7fad1` به `dateRange` در Dart منتقل شد: در بازهٔ ترکیبی، سرِ دارای پرچم صریح «بدون ساعت» از نیمه‌شب شروع می‌شود و ساعت سر دیگر حفظ می‌شود. رفتارِ مقدارهای قدیمی یا هم‌نوع و timestamp خام سلول تغییر نکرده است.
- آزمون Dart هر دو سمت بازه، جابه‌جایی ساعتی بعدی، تاریخ خام و ورودی قدیمی را بررسی می‌کند؛ اجرای کامل روی دستگاه و فایل نصب تأیید نشده‌اند.


## اپ وب — مرور موارد پیگیری در خلاصهٔ جلسه (۲۰۲۶-۱۲-۰۶)

- برای گردش پس از جلسهٔ معرفی‌شده در [Notion Notetaker](https://www.notion.com/releases/2026-12-01)، خلاصهٔ موجود می‌تواند فهرست بالادستیِ صریحِ زیر عنوان شناخته‌شدهٔ اقدام‌ها را جداگانه برای مرور نشان دهد. موارد دیگر و متن ارجاع وارد فهرست نمی‌شوند؛ هیچ نفر، موعد، وضعیت یا تسکی حدس یا ساخته نمی‌شود.
- مرور محدود، محلی و فقط‌خواندنی است. آزمون Yjs فهرست، چک‌لیست، ارجاع، جدایی بخش گفت‌وگو و ثابت ماندن محتوا را پوشش می‌دهد. ایجاد واقعی تسک از جلسه هنوز مسیر دیگری است.


## اپ وب — بازهٔ ترکیبی در فرمول تاریخ (۲۰۲۶-۱۲-۰۶)

- در `dateRange` به سبک Notion، بازه‌ای که یک سرِ ساعت‌دار و یک سرِ بدون ساعت دارد، برای سرِ بدون ساعت نیمه‌شب محلی را به کار می‌برد و ساعت واقعیِ سرِ دیگر را نگه می‌دارد. اگر هر دو سر هم‌نوع‌اند یا سرِ دوم خالی است، مسیر قبلی پابرجاست.
- تست با ورودی سلول Yjs به‌علاوهٔ تاریخ فرمولی، هر دو جهت ترکیب، جابه‌جایی ساعتی بعدی و حفظ timestamp خام سلول را بررسی می‌کند. دادهٔ دیتابیس عوض نمی‌شود؛ مرورگر و Cloud جداگانه تأیید نشده‌اند.


## سایت فروش هم‌بافت — صفحهٔ کاربردها و مسیر بالای صفحه (۲۰۲۶-۱۲-۰۶)

- «کاربردهای هم‌بافت» از منوی منابع به صفحهٔ فارسی و راست‌چین `/use-cases` می‌رود و دو مسیر موجود مدیریت پروژه و برنامه‌ریزی محتوا را کنار هم می‌گذارد. مسیر بالای صفحه با پیوند واقعی و نشانگر صفحهٔ جاری به هر دو کاربرد، مقایسه و پشتیبانی اضافه شد.
- سایت‌مپ پیکربندی‌شده فقط مسیر واقعی جدید را اضافه می‌کند. آزمون مرورگر ورود و بازگشت در مسیر فارسی موبایل را می‌پوشاند؛ قیمت، پرداخت یا انتشار سایت زنده تغییر نکردند.


## نسخهٔ نصبی — تایپ تاریخ شمسی برای پرش تایم‌لاین (۲۰۲۶-۱۲-۰۶)

- رفتار وب `1cb7d4d8` در تایم‌لاین Flutter: انتخابگر شمسی علاوه بر شبکهٔ روزها، تاریخ تایپ‌شده با ارقام فارسی/عربی را می‌پذیرد؛ روز ناممکن یا خارج از بازه نمی‌غلتد. فیلد به‌صورت اختیاری فقط برای تایم‌لاین فعال شده؛ مسیر ورود میلادی خود Flutter و دیگر انتخابگرها عوض نشدند.
- تأیید صریح همچنان فقط نمای تایم‌لاین را جابه‌جا می‌کند. آزمون‌ها نگاشت شمسی به روز میلادی، کبیسه، رد تاریخ ناممکن و مرز بازه را بررسی می‌کنند؛ اجرای کل UI دستگاه و فایل نصب جداگانه‌اند.


## اپ وب — بازبینی پیش‌نویس خلاصهٔ جلسه (۲۰۲۶-۱۲-۰۶)

- روی خلاصهٔ موجود، مسیر جداگانهٔ «پیش‌نمایش خلاصهٔ تازه» از همان سرویس موجود و فقط پس از کلیک استفاده می‌کند. تولیدِ پیش‌نویس خلاصه، جایگاه تب یا اطلاعات گوینده را نمی‌نویسد. پیش‌نویس فقط در همان نشست و به صورت متن بی‌تعامل نمایش داده می‌شود.
- اعمال صریح نیازمند همان سند، حساب/فضای کار و خلاصهٔ اولیه است؛ اگر خلاصه یا منبع در این فاصله عوض شده باشد، جایگزینی رد می‌شود. رد پیش‌نویس دست‌نوشتهٔ ذخیره‌شده را حفظ می‌کند. مسیر قبلی بازتولید و اولین خلاصه پابرجاست.
- آزمون Yjs با مدل ساختگی، بازبینی، رد، اعمال صریح و تعارض ویرایش را پوشش می‌دهد؛ آزمون مدل واقعی، ضبط یا تبدیل خودکار اقدام به تسک نیست.


## اپ وب — ورود مستقیم تاریخ برای پرش تایم‌لاین (۲۰۲۶-۱۲-۰۶)

- در کنار انتخاب روز از تقویم، سال/ماه/روز را می‌توان مستقیم وارد کرد. حالت فارسی به‌صراحت شمسی و حالت انگلیسی میلادی است؛ با اعتبارسنجی تقویم مشترک، تاریخ ناممکن جابه‌جا نمی‌شود. انتخاب تاریخ فقط نما را جابه‌جا می‌کند و موعد تسک را نمی‌نویسد.
- تست UI با تاریخ شمسی معتبر، رد آبان/مهر ۳۱ و حفظ فوکوس، و تاریخ میلادی، پرش واقعی در callback موجود را بررسی می‌کند. مرورگر واقعی و Cloud جداگانه تأیید نشده‌اند.


## سایت فروش هم‌بافت — صفحه‌کلید در منوی دسکتاپ (۲۰۲۶-۱۲-۰۶)

- کلید پیکان پایین روی دکمهٔ دارای زیرمنو، پنل را باز و فوکوس را به نخستین پیوند می‌برد. Escape آن را می‌بندد و فوکوس را به دکمه برمی‌گرداند؛ خروج ماوس پنلی را که با صفحه‌کلید باز شده نمی‌بندد. پیوندهای واقعی، بازشدن با ماوس و منوی گوشی مسیر خود را حفظ می‌کنند.
- آزمون مرورگر، مسیر منابع دسکتاپ، فوکوس، بازگشت با Escape و بازکردن صفحهٔ مقصد را بررسی می‌کند. آزمون مستقل صفحه‌خوان و انتشار سایت زنده انجام نشده‌اند.


## برنامهٔ نصبی — شروع پرش از روز قابل مشاهده در تایم‌لاین (۲۰۲۶-۱۲-۰۶)

- تایم‌لاین Flutter از قبل انتخابگر تاریخ محلی داشت. برای رفتار وب `8e9ab1b0`، اکنون انتخابگر روی ماهِ تاریخ قابل مشاهدهٔ نمودار باز می‌شود، نه همیشه ابتدای بازه. پرش از مسیر موجود با بازهٔ محدود انجام می‌شود؛ مقیاس، تاریخ تسک و تنظیم مشترک عوض نمی‌شوند.
- انتخاب پس از عوض شدن حساب/فضای کار/نما یا شروع عملیات ناسازگار اعمال نمی‌شود. تست هندسهٔ Dart اسکرول، تغییر روز مدنی و پرش بیرون بازه را پوشش می‌دهد؛ UI دستگاه و فایل نصبی جداگانه تأیید نشده‌اند.


## اپ وب — بازبینی منبع خلاصهٔ جلسه (۲۰۲۶-۱۲-۰۶)

- در خلاصهٔ موجود، بخش «بازبینی منابع خلاصه» تعداد منابع یکتای پیوندخوردهٔ یادداشت و متن همان جلسه را تفکیک می‌کند؛ ارجاع حذف‌شده یا نامعتبر به‌عنوان در دسترس نبودن نشان داده می‌شود. ارجاع‌های دقیق در متن خلاصه از مسیر قبلی باز می‌شوند.
- حرکت به تب منبع فقط در همان نمایش و با انتقال فوکوس است؛ نه API، نه نوشتن در سند و نه ارسال یا کپی مطالب. آزمون Yjs شمارش تکرار، حذف منبع، فوکوس و عدم تغییر داده را بررسی می‌کند؛ مدل زنده یا وضعیت واقعی Cloud آزموده نشده.


## اپ وب — پرش به تاریخ در تایم‌لاین پروژه (۲۰۲۶-۱۲-۰۶)

- کنار رفتار «امروز» به سبک [تایم‌لاین Notion](https://www.notion.com/help/timelines)، دکمهٔ «رفتن به تاریخ» با تقویم مشترک فارسی/جلالی وب اضافه شد. انتخابگر از ماهِ قابل مشاهده شروع می‌کند و به تاریخ انتخاب‌شده می‌رود؛ موعد تسک، سطح بزرگ‌نمایی و تنظیم مشترک دست نخورده‌اند.
- پرش دور تایم‌لاین را نزدیک مقصد بازسازی می‌کند تا هزاران ستون ساعتی بین دو تاریخ گسترش نیابد. آزمون‌ها انتخاب در تقویم جلالی، حالت غیرفعال و اندازهٔ بازه در پرش چند ساله را بررسی می‌کنند. مرورگر واقعی و Cloud جداگانه تأیید نشده‌اند.


## سایت فروش هم‌بافت — عبور از منوی تکراری با صفحه‌کلید (۲۰۲۶-۱۲-۰۶)

- در پوستهٔ دارای منو، اولین پیوند فارسی «رفتن به محتوای اصلی» است و هنگام دریافت فوکوس دیده می‌شود؛ پیوند فرگمنت و main قابل فوکوس بدون اتکا به کد ناوبری محتوا را هدف می‌گیرند. پاورقی نشانهٔ معنایی خود را حفظ می‌کند. صفحهٔ دعوت بدون منوی تکراری دست‌نخورده است.
- [روش G1 دسترس‌پذیری](https://www.w3.org/WAI/WCAG22/Techniques/general/G1) مبناست. Cypress ترتیب پیوند، نمایش در فوکوس، فعال‌شدن پیوند و انتقال فوکوس به main را روی خانه و تعرفه بررسی می‌کند. آزمون مستقل صفحه‌خوان یا سایت زنده انجام نشده است.


## برنامهٔ نصبی — تاریخ ISO با ارقام فارسی (۲۰۲۶-۱۲-۰۶)

- رفتار وب `6a6d7470` به `parseDate` در Dart منتقل شد: ارقام فارسی و عربی در تاریخ ISO میلادی پذیرفته می‌شوند، بدون تغییر تقویم، حدس جداکننده یا اصلاح تاریخ ناممکن. ورودی بلند پیش از نرمال‌سازی رد می‌شود. مسیر نرمال‌سازی عدد با همان قواعد قبلی از نگاشت مشترک ارقام استفاده می‌کند.
- آزمون مستقیم Dart ورودی متنی، آفست، تاریخ نامعتبر، مرز اندازه و رفتار قبلی عدد را پوشش می‌دهد؛ بیلد نصب و اجرای کل برنامه جداگانه‌اند.


## اپ وب — زبان فارسی خلاصهٔ جلسه (۲۰۲۶-۱۲-۰۶)

- انتخاب فارسی برای خلاصه در منوی موجود اضافه شد. فارسی از طریق متن دستور در همان `WriterRequest` و CustomPrompt موجود درخواست می‌شود، نه با پارامتر locale تازه یا اتصال سرویس تازه. با قالب ثابتِ برگشتی از سرویس نیز دستور فارسی صریح است.
- انتخاب زبان به‌تنهایی خلاصه ارسال یا جایگزین نمی‌کند؛ کاربر جداگانه تولید یا بازتولید را می‌زند. تست Yjs و منوی حقیقی با سرویس ساختگی، ذخیرهٔ انتخاب، صفر فراخوان پیش از کلیک و حفظ ارجاع به متن را پوشش می‌دهد. مدل زنده، ترجمهٔ خودکار متن جلسه و ضبط جدید آزموده نشده‌اند.


## اپ وب — تاریخ ISO با ارقام فارسی و عربی (۲۰۲۶-۱۲-۰۶)

- در `parseDate` سازگار با ISO میلادی، ارقام فارسی و عربیِ متن ورودی به ارقام لاتین نگاشت می‌شوند. ساعت، offset و اعتبارسنجی سخت‌گیرانه حفظ شده‌اند؛ تاریخ شمسی تبدیل نمی‌شود و جداکننده‌های نامعتبر یا تاریخ ناممکن پذیرفته نمی‌شوند. متن اصلی دیتابیس ثابت می‌ماند.
- نرمال‌سازیِ صرفاً ارقام از مسیر عدد جداست و هزینهٔ خواندن متن از بودجهٔ همان فراخوانی کم می‌شود. آزمون زبان فرمول روی خاصیت متنی، آفست، سال کبیسه و رد نشانهٔ غیر ISO اجرا می‌شود؛ مرورگر یا Cloud جداگانه آزموده نشده‌اند.


## سایت فروش هم‌بافت — چک‌لیست انتقال آزمایشی از Notion (۲۰۲۶-۱۲-۰۶)

- در صفحهٔ مقایسه و راهنمای CSV، چهار گام انتقال آزمایشی یک دیتابیس کوچک اضافه شد: نمونهٔ غیرحساس، مقایسهٔ ردیف و موعد، آزمون جداگانهٔ فرمول/رابطه/نما و اجرای یک کار واقعی پیش از جابه‌جایی تیم. صفحه فایل نمی‌گیرد یا انتقال کامل انجام نمی‌دهد.
- راهنمای خروجی Notion و راهنمای ورود موجود هم‌بافت پیوند داده شده‌اند. Cypress مسیر مستقیم RTL، چهار گام و نبود فرم را تمرین می‌کند؛ حساب واقعی یا سایت زنده آزموده نشده‌اند.


## برنامهٔ نصبی — نمایش موعد بدون ساعت در فرمول (۲۰۲۶-۱۲-۰۶)

- رفتار وب `a96babec` در Dart: `formatDate` و استخراج ساعت/دقیقه (و ثانیهٔ موجود در نسخهٔ نصب‌شده) ساعت پنهان تاریخ با `includeTime=false` را نشان نمی‌دهند. مقدار دارای ساعت یا metadata قدیمی نامشخص همان خروجی قبل را دارد؛ روز انتهای بازه و timestamp خام حفظ می‌شود.
- آزمون مستقل Dart موعد، استخراج جزء ساعت، انتهای بازه و حفظ مقدار خام را پوشش می‌دهد؛ بیلد نصب، Cloud، فرمت تقویم و محاسبهٔ فاصلهٔ روزها موضوع این تغییر نیستند.


## اپ وب — مسیر مستقل قابلیت‌های تازهٔ Notion AI (۲۰۲۶-۱۲-۰۶)

- [نقشهٔ قابلیت‌ها و منابع رسمی](hambaft-web-notion-ai-launch-matrix.fa.md) جلسه، عامل، مهارت، جست‌وجو، Autofill و کنترل‌های تیمی را در سطح وب از رفتارهای صرفاً نصبی جدا می‌کند. این ثبت، تغییر runtime یا تأیید Cloud نیست.
- اولویت نخست: ممیزی قرارداد فارسی و گردش بازبینی خلاصهٔ جلسه در سطح وب، بدون ضبط، اقدام بیرونی یا ایجاد خودکار کار و بدون موازی‌کاری با مسیر عمومی وب.


## وب — نمایش ساعت موعد در فرمول (۲۰۲۶-۱۲-۰۶)

- `formatDate` و استخراج ساعت/دقیقه برای موعدی که زمان آن خاموش است از نیمه‌شب محلی استفاده می‌کنند، نه ساعت پنهان ذخیره‌شده. موعد زمان‌دار، روز انتهای بازه و `timestamp` ذخیره‌شده حفظ می‌شوند. فرمت تقویم یا منطق بازهٔ ترکیبی عوض نشد.
- آزمون رگرسیون `date-between.test.ts` با سلول واقعی Yjs مسیر موعد، ساعت/دقیقه، انتهای بازه و timestamp را می‌پوشاند. این تغییر فقط سمت وب است. اجرای جداگانه در مرورگر و Cloud تأیید نشده‌اند.


## سایت فروش هم‌بافت — الگوی برنامه‌ریزی محتوا (۲۰۲۶-۱۲-۰۶)

- `/use-cases/content-planning` برای تیم محتوا و فروشگاه، مراحل ثبت ایده، بازبینی، موعد و انتشار را با نمونهٔ جدول خوانا و راست‌چین توضیح می‌دهد. نمونه دادهٔ واقعی نیست؛ همین صفحه به فایل CSV فارسی موجود و راهنمای واردکردن پیوند می‌دهد و انتشار خودکار یا اتصال اجتماعی وعده نمی‌دهد.
- صفحه از منوی «منابع» و کارت مرتبط قالب‌های شروع در دسترس است؛ canonical و sitemap طبق تنظیم دامنهٔ معتبر. آزمون Cypress ناوبری موبایل، دسترسی جدول و دریافت فایل را بررسی می‌کند؛ سایت زنده و حساب مشتری آزموده نشده‌اند.


## برنامهٔ نصبی — میان‌بر منوی تب دیتابیس (۲۰۲۶-۱۲-۰۶)

- مانند وب `282872b4`، با تمرکز روی تب مستقل دسکتاپ، Shift+F10 یا کلید منوی زمینه همان منوی موجود را باز می‌کند. فشار طولانی منو را تکرار نمی‌کند؛ در تب تعبیه‌شده یا بدون دامنهٔ معتبر میان‌بری اضافه نشده و Enter یا رفتار کلیک دست‌نخورده است.
- آزمون ویجت دو تب در RTL، تمرکز، F10 بدون Shift، هر دو میان‌بر و Enter را بررسی می‌کند. CI ویجت جای اجرای کل برنامه روی دستگاه را نمی‌گیرد. Rust، ذخیره و عملیات مشترک تغییری نکردند.


## وب — منوی نمای فعال با کلیک عادی (۲۰۲۶-۱۲-۰۶)

- در دیتابیس صفحه‌ای دسکتاپ، کلیک عادی روی نمایی که از قبل فعال بوده منوی همان نما را باز می‌کند. کلیک نخست روی تب دیگر فقط انتخاب را عوض می‌کند؛ کلیک تغییریافته، کشیدن و تب تعبیه‌شده رفتار قبلی را حفظ می‌کنند. کلیک راست و Shift+F10 برقرارند.
- وضعیت منو برای صفحه‌خوان روی خود تب اعلام می‌شود. اقدام‌های مجوزدار و داده‌ها تغییر نکردند؛ آزمایش تعامل React/Radix تغییر تب، کلیک بعدی و عدم بازشدن بعد از کشیدن را بررسی می‌کند. مرورگر واقعی و Cloud جداگانه تأیید نشده‌اند.


## سایت فروش هم‌بافت — راهنما و پشتیبانی مستقل (۲۰۲۶-۱۲-۰۶)

- دکمهٔ سربرگ دسکتاپ، منوی موبایل، پیوند پایین صفحه و صفحهٔ راهنما به `/help/contact` فارسی و راست‌چین می‌روند. این مسیر دربارهٔ دسترسی، تعرفه‌ها و یادداشت امن گزارش راهنما می‌دهد؛ فرم، نشانی پشتیبانی و فروش فعال معرفی نمی‌کند.
- فرم قدیمی `/contact` و راه‌های رسمی AppFlowy تغییر کاربری نداده‌اند؛ روی فرم قدیمی اخطار روشن و مسیر بازگشت افزوده شد. نشانی مستقل راهنما فقط در سایت‌مپ پیکربندی‌شدهٔ هم‌بافت منتشر می‌شود.
- Cypress مسیرهای دسکتاپ و گوشی، نبود فرم و جدایی مسیر قدیمی را تمرین می‌کند. اجرای CI را روی SHA همین تغییر بررسی کنید؛ هیچ فرم یا اطلاعات مشتری ارسال نشده و سایت زنده تأیید نشده است.


## برنامهٔ نصبی — ظاهر شخصی هر تب دیتابیس دسکتاپ (۲۰۲۶-۱۲-۰۶)

- رفتار وب `ad75e303` در منوی موجود تب دیتابیس مستقل به Flutter منتقل شد: «نحوهٔ نمایش این تب» با هر دو، فقط نام یا فقط آیکن. نام برای صفحه‌خوان و نشانگر در حالت فقط آیکن حفظ می‌شود.
- ذخیرهٔ دستگاهی برای هر کاربر، فضای کاری، دیتابیس و تب مستقل است. انتخاب قدیمی بعد از تغییر دامنه رد می‌شود و نوشتن‌های یک کلید با ترتیب ثبت می‌شوند. تنظیم موبایل، تب‌های تعبیه‌شده، Rust، داده‌های اشتراکی و اقدام‌های مجوزدار موجود عوض نشدند.
- آزمون ویجت در `mobile_view_appearance_test.dart` بازگشایی، جدایی تب/حساب، فراخوان دیررس و دامنهٔ نامعتبر را بررسی می‌کند. وضعیت CI را روی SHA همین تغییر بررسی کنید؛ اجرای برنامه روی دستگاه و خروجی نصب تأیید نشده‌اند.


## وب — ظاهر شخصی تب‌های دیتابیس دسکتاپ (۲۰۲۶-۱۲-۰۶)

- منوی تب‌های دیتابیس صفحه‌ای در دسکتاپ گزینهٔ «نحوهٔ نمایش» برای آیکن و نام، فقط آیکن یا فقط نام را ارائه می‌دهد؛ کلیک راست و کلید منوی زمینه یا Shift+F10 قابل استفاده‌اند. در وضعیت فقط آیکن عنوان برای صفحه‌خوان و نشانگر حفظ می‌شود.
- تنظیم بصری برای هر تب، حساب، فضای کاری و دیتابیس در همین مرورگر ذخیره می‌شود؛ هیچ داده یا مجوز اشتراکی تغییر نمی‌کند. عضو با دسترسی فقط خواندن فقط این گزینهٔ شخصی را دارد. نمای منتشرشده، تاریخچه، دیتابیس تعبیه‌شده، داشبورد و ویرایش قالب وارد این تنظیم نمی‌شوند؛ ظاهر انتخابگر موبایل مستقل است.
- رگرسیون در `DatabaseTabItem.test.tsx` منوی واقعی، حالت فقط خواندن، حفظ نام برای صفحه‌خوان، ماندگاری و جدایی حساب‌ها را می‌پوشاند. وضعیت CI باید روی SHA همین تغییر تأیید شود؛ مرورگر واقعی و همگام‌سازی بین دستگاه‌ها تأیید نشده‌اند.


## سایت فروش هم‌بافت — تصویر پیش‌نمایش پیوند (۲۰۲۶-۱۲-۰۶)

- مسیر `/hambaft-share` تصویر اصلی PNG ۱۲۰۰×۶۳۰ با نشان هم‌بافت می‌سازد؛ اسکرین‌شات یا تصویر AppFlowy استفاده نشده است. روی صفحات برند، نشانی مطلق تصویر فقط با تنظیم دامنهٔ معتبر HTTPS هم‌بافت به Open Graph و Twitter می‌رسد. متن جایگزین فارسی است و مسیرهای قدیمی تغییر نکردند.
- آزمون مرورگر تنظیم‌های دارای دامنه/بدون دامنه را می‌سنجد؛ آزمون تولیدی MIME، امضا و ابعاد PNG را از بستهٔ standalone بررسی می‌کند. نمایش کارت در پیام‌رسان روی دامنهٔ واقعی هنوز آزموده نشده و این کار علت تصاویر بدنهٔ صفحهٔ گزارش‌شده نیست.


## نسخهٔ نصبی — ظاهر انتخابگر نمای موبایل (۲۰۲۶-۱۲-۰۶، جزئی)

- حالت‌های وب (`ee742312`) در انتخابگر موبایل Flutter هم در دسترس‌اند: نام و آیکن، فقط آیکن یا فقط نام. ذخیرهٔ محلی با کلید حساب/فضای کاری/دیتابیس است؛ گزینش برای هم‌تیمی عوض نمی‌شود و نماهای توکار این کنترل را ندارند. آیکن‌تنها همچنان نام نما برای خوانش صفحه دارد.
- Installed UI Checks انتخابگر واقعی RTL و کلیدهای بدون تداخل را می‌آزماید؛ ترجیح بین وب و اپ همگام نمی‌شود و دستگاه واقعی/فایل نصب جداگانه‌اند.


## وب — ظاهر انتخابگر نما در موبایل (۲۰۲۶-۱۲-۰۵، جزئی)

- انتخاب «نام و آیکن / فقط آیکن / فقط نام» از [ظاهر تب‌های Notion](https://www.notion.com/help/views-filters-and-sorts) الهام گرفته و در انتخابگر دیتابیس مستقل وب موبایل ارائه شده است. این ترجیح شخصی فقط در همان مرورگر و به تفکیک حساب/فضای کار/دیتابیس می‌ماند؛ تنظیم مشترک همگام‌شونده نیست. نام قابل‌دسترسی برای صفحه‌خوان در حالت فقط آیکن باقی می‌ماند و نمای عمومی/توکار/تاریخچه تنظیم دریافت نمی‌کند.
- Web Native Parity تغییر ظاهر واقعی، بازخوانی ترجیح و جداسازی حساب را می‌سنجد. مرورگر گوشی و نسخهٔ نصبی جداگانه‌اند.


## سایت فروش هم‌بافت — آزمون بستهٔ تولیدی تصاویر (۲۰۲۶-۱۲-۰۵)

- جدا از Cypress توسعه، گردش‌کار جدید بیلد عادی Next را اجرا می‌کند، بستهٔ standalone را مانند Docker با `public` و `.next/static` آماده می‌کند و فقط روی loopback، پاسخ واقعی CSS، جاوااسکریپت و تصاویر برند را بررسی می‌کند. نشانی و CDN پرترافیک و اطلاعات محرمانه وارد این پیش‌نمایش نمی‌شوند.
- این آزمون بررسی انتشار یا علت تصویر گمشدهٔ کاربر روی سایت زنده نیست. فعال‌سازی فونت پیدا همچنان فقط با فایل وب دارای مجوز ممکن است.


## نسخهٔ نصبی — موعد تکی بدون ساعت در فرمول (۲۰۲۶-۱۲-۰۵، جزئی)

- دقت صریح سلول تاریخ از protobuf به نتیجهٔ محاسبات بومی می‌رسد، بدون تغییر زمان خام. مانند وب، افزودن یا کم‌کردن ساعت از تاریخ بدون ساعت با نیمه‌شب محلی شروع می‌شود و جابه‌جایی روزانه ساعت پنهان را وارد نتیجه نمی‌کند. تاریخ دارای ساعت یا ورودی قدیمیِ بدون نشانگر حدس زده نمی‌شود. `timestamp()`، برابری زمانی و تعداد مقادیر متمایز Rollup رفتار پیشین را حفظ می‌کنند؛ نشانگر دقت در کلید حافظهٔ محاسبات لحاظ شده است.
- Installed Formula Parity مسیر خروجی تکی، نگه‌داشتن دقت در جابه‌جایی روز و ساعت و رفتار مقایسه را روی مدل واقعی Dart می‌سنجد. فایل نصب و کلاد جداگانه‌اند.


## وب — تکثیر نمای فعلی در موبایل (۲۰۲۶-۱۲-۰۵، جزئی)

- مطابق [عملیات نمای Notion](https://www.notion.com/help/views-filters-and-sorts)، فهرست نماهای وب موبایل «تکثیر این نما» دارد. برای نماهای معمول دیتابیس مستقل و قابل‌ویرایش از عملیات واقعی تکثیر دسکتاپ استفاده می‌شود؛ تنظیمات نما کپی می‌شوند، نه ردیف‌ها. داشبورد، فرم، حالت توکار، عمومی و فقط‌خواندنی از این مسیر خارج هستند. منبع قفل‌شده یا تغییر تب هنگام خواندن معتبر، اجازهٔ شروع نمی‌دهد.
- آزمون sheet و مسیر اتصال DatabaseTabs به API، باز شدن کپی و رد نمای قفل‌شده را پوشش می‌دهد؛ کلاد و مرورگر موبایل واقعی جداگانه‌اند.


## سایت فروش هم‌بافت — معرفی و انتساب پروژه (۲۰۲۶-۱۲-۰۵)

- `/about` معرفی فارسی هم‌بافت را جایگزین نمایش تیم و سرمایه‌گذاران AppFlowy می‌کند. منشأ AppFlowy و پیوند رسمی پروژه حفظ شده است. پیوندهای انتشار نسخه، وبلاگ و استخدام بالادست نیز در منو یا پایین صفحه با نام AppFlowy مشخص‌اند؛ هیچ ادعای تازه‌ای دربارهٔ سرمایه‌گذار، گواهی یا خدمات اضافه نشد.
- Website Persian Smoke مسیر از پایین صفحه، پیوند رسمی، برچسب فارسی و نقشهٔ سایت را می‌سنجد. انتشار روی سایت زنده انجام نشده است.


## نسخهٔ نصبی — نگه‌داشتن دو سر بازه در فرمول تاریخ (۲۰۲۶-۱۲-۰۵، جزئی)

- رفتار بازهٔ وب (`75d9c09`) به Dart منتقل شد. قبلاً جابه‌جایی، انتهای بازه را حذف می‌کرد؛ حالا هر دو سر حفظ و جابه‌جا می‌شوند. بازهٔ ذخیره‌شده با نشانگر صریحِ بدون ساعت از نیمه‌شب محاسبه می‌شود و موعد ساعتی یا legacy بدون نشانگر حدس زده نمی‌شود. خروجی خارج از محدوده خالی است. برای تاریخ تکیِ ذخیره‌شده، نگه‌داشتن نشانگر دقت در کل مسیر محاسبه هنوز لازم است.
- Installed Formula Parity نمونهٔ بازهٔ دارای ساعت، بازهٔ با ساعت پنهان، عبور از نیمه‌شب و نتیجهٔ خارج از محدوده را بررسی می‌کند. تغییر دادهٔ ذخیره‌شده و فایل نصب نداریم.


## وب — جابه‌جایی موعدهای بدون ساعت در فرمول (۲۰۲۶-۱۲-۰۵، جزئی)

- `dateAdd` و `dateSubtract`، مطابق [راهنمای عملیات تاریخ Notion](https://www.notion.com/help/formula-syntax)، موعد را جابه‌جا می‌کنند. در هم‌بافت، مبدأ تاریخِ بدون ساعت همان نیمه‌شب محلی است و ساعت پنهانِ دادهٔ ذخیره‌شده به نتیجه نمی‌ریزد. ساعت‌های صریح و حالت بازه حفظ‌اند؛ جابه‌جایی خارج از محدوده خروجی خالی می‌دهد.
- Web Native Parity آزمون ورودی Yjs، دو سر بازه، عبور از نیمه‌شب و موعد دارای ساعت را اجرا می‌کند. محاسبه است، نه تغییر تاریخ ذخیره‌شده؛ آزمون سرور و مرورگر جداگانه‌اند.


## سایت فروش هم‌بافت — تصاویر منوی منابع (۲۰۲۶-۱۲-۰۵)

- تصویر دکوری منابع در منوی دسکتاپ و موبایل از فایل محلی خوانده می‌شود. در خطای تصویر، پس‌زمینهٔ تیره و عنوان فارسی و پیوند منبع بالادست باقی می‌مانند؛ فایل‌های اصلی و مقصدهای AppFlowy جایگزین نشدند.
- Website Persian Smoke پاسخ سه فایل WebP، نمایش واقعی تصویر موبایل و حالت ۴۰۴ آزمایشی را بررسی می‌کند. این مشاهده از پیش‌نمایش کد است، نه تشخیص خرابی تصاویر صفحهٔ زندهٔ گزارش‌شده.


## نسخهٔ نصبی — تغییر نام نمای فعال در موبایل (۲۰۲۶-۱۲-۰۵، جزئی)

- طبق رفتار وب (`e02c0ee3` و `b6ae70c7`)، فهرست نماهای موبایل اکنون برای نمای فرزندِ فعال و قابل‌ویرایش گزینهٔ «تغییر نام این نما» دارد. والد دیتابیس، نمای قفل‌شده و نسخهٔ توکار از مسیر جدید خارج‌اند. نام از فرادادهٔ واقعی پوشه می‌آید؛ پیش از نمایش و پیش از ذخیره، حساب، فضای کار، نما، قفل و مجوز دوباره بررسی می‌شوند. تغییر هم‌زمان نام به‌جای بازنویسی خطا می‌دهد. هیچ نوشتن جداگانهٔ Yjs یا تغییر قرارداد Rust انجام نمی‌شود.
- Installed Formula Parity کنترل سیاست ذخیره، دیررس‌بودن پاسخ، قفل و نام هم‌زمان را با دادهٔ آزمون می‌سنجد؛ اجرای مسیر کامل روی دستگاه و سرور هنوز باز است.


## وب — تغییر نام نمای موبایل هنگام تعویض تب (۲۰۲۶-۱۲-۰۵، جزئی)

- نمای مستقل مثل قبل فقط با دسترسی واقعی و خواندن نام معتبر پوشه تغییر نام می‌دهد. اجرای دوبارهٔ effect در React دیگر دکمه را از کار نمی‌اندازد. پاسخ دیرهنگام تب قبلی مانع تغییر نام تب فعلی نمی‌شود و پنجرهٔ جدید را هم تغییر نمی‌دهد. پاسخ نام جدید هم‌تیمی به‌جای بازنویسی، ذخیره را متوقف می‌کند.
- آزمون رندر DatabaseTabs و پنجرهٔ واقعی تغییر نام، با Context و API شبیه‌سازی‌شده، خواندن دوباره، تعویض فعال و نبود نوشتن اضافی Yjs را می‌سنجد. مرورگر دستگاه و سرور کلاد در این تست جداگانه نیستند.


## سایت فروش هم‌بافت — کاربرد مدیریت پروژه (۲۰۲۶-۱۲-۰۵)

- مسیر فارسی و راست‌چین `/use-cases/project-management` نمونهٔ تحویل فروشگاه را با مراحل ثبت کار، مرور وضعیت و تحویل معرفی می‌کند. مثال برچسب نمایشی دارد، به قالب‌های واقعی و راهنما می‌رسد و ورود را فقط در حضور نشانی پیکربندی‌شده نشان می‌دهد. راهنمای [پروژه‌های Notion](https://www.notion.com/help/guides/getting-started-with-projects-and-tasks) مرجع ساختار است، نه ادعای یکسان‌بودن امکانات.
- لینک از خانه، فراداده و نقشهٔ سایت برند اضافه شدند. CI مسیر موبایل و مقصد قالب را بررسی می‌کند؛ انتشار و نشانی عمومی هنوز تأیید نشده‌اند.


## نسخهٔ نصبی — حذف تکراری‌های فهرست‌های بلند (۲۰۲۶-۱۲-۰۵، جزئی)

- بهبود وب (`ff1b2121`) به تابع موجود `unique()` در Dart منتقل شد: متن ساده یا قالب‌دار، عدد، چک‌باکس و مقدار خالی با یک گذر بررسی می‌شوند. ترتیب و سبک/پیوند اولین برچسب می‌مانند. برابری قدیمی بومی و مسیر فهرست تودرتو، زمان و شناسهٔ صفحه حفظ شده‌اند. دادهٔ ذخیره‌شده و Rust تغییری نکرده‌اند.
- Installed Formula Parity دادهٔ ۱۰٬۰۰۰ عنوان فارسی و موارد تکراری، برچسب قالب‌دار، ساختار تودرتو، تاریخ و صفحهٔ مرتبط را بررسی می‌کند. خروجی دستگاه و مدت واقعی در محیط کاربر اندازه‌گیری نشده‌اند.


## وب — حذف تکراری‌های فهرست‌های بزرگ در فرمول (۲۰۲۶-۱۲-۰۵، جزئی)

- برای `unique()` در [راهنمای Notion](https://www.notion.com/help/formula-syntax)، فهرست‌های متن، عدد و چک‌باکس با یک گذر از تکراری‌ها پاک می‌شوند. ترتیب و اولین مقدار، شامل سبک و پیوند آن، حفظ می‌شود. مقایسهٔ فهرست تودرتو، تاریخ یا مقادیر خالی از مسیر سازگار پیشین می‌گذرد و سقف کار فرمول برداشته نشده است.
- آزمون زبان فرمول با ۷۲۰ عنوان فارسی یکتا، تکراری‌ها، پیوند و سبک اولین نمونه و مقایسهٔ نوع‌دار اجرا می‌شود. اجرای مرورگر/کلاد و انتقال به نسخهٔ نصبی جداگانه‌اند.


## سایت فروش هم‌بافت — بازیابی پس از خطای بارگذاری (۲۰۲۶-۱۲-۰۵)

- اگر بخش‌های اسکریپت یا استایل صفحه لود نشوند، پس از یک تلاش خودکار در هر پنج دقیقه و هر زبانه، راه بازیابی فارسی و راست‌چین باقی می‌ماند. اگر مرورگر امکان ذخیرهٔ نشانگر تلاش را ندهد، فقط بارگذاری دستی و خانه ارائه می‌شوند. خطاهای عادی به مسیر قبلی Next می‌روند و متن فنی خطا به بازدیدکننده نشان داده نمی‌شود.
- Website Persian Smoke سیاست تلاش دوباره و نمایش مرورگر را با خطای آزمایشی می‌سنجد؛ مسیر آزمایشی فقط در محیط تست ساخته می‌شود. این تغییر تشخیص علت عکس‌های سایت زنده یا تأیید انتشار نیست.


## نسخهٔ نصبی — رفتار پیوند فرمول مثل وب (۲۰۲۶-۱۲-۰۵، جزئی)

- `link` پیش از این در Flutter وجود داشت. اعتبارسنجی نتیجه و بازکردن آن هم‌اکنون از یک قاعده استفاده می‌کنند: فقط HTTP/HTTPS کامل، بدون اطلاعات ورود و با طول محدود، باز می‌شود. نشانی خالی، نسبی و طرح‌هایی مثل تلفن و ایمیل در **نتیجهٔ فرمول** فقط برچسب نشان می‌دهند؛ لینک‌های سایر بخش‌ها تغییر نکردند. مقایسهٔ متن و سبک نتیجهٔ معتبر سر جای خود هستند.
- Installed Formula Parity برچسب فارسی، نتیجهٔ متنی ورودی نامعتبر و جدایی مقصدها را بررسی می‌کند. سه lint قالب‌بندی از فهرست وابستگی تایم‌لاین نیز اصلاح شدند. اجرای مرورگر خارجی روی دستگاه، بستهٔ نصب و رفع هشدارهای قدیمی بیلد جداگانه‌اند.


## وب — پیوند در نتیجهٔ فرمول (۲۰۲۶-۱۲-۰۵، جزئی)

- تابع `link(label, url)` مطابق [راهنمای فرمول Notion](https://www.notion.com/help/formula-syntax) برچسب متنی را به پیوند تبدیل می‌کند. فقط نشانی کامل HTTP/HTTPS بدون نام کاربری یا رمز پذیرفته می‌شود؛ ورودی نامعتبر متن عادی است. سلول غیرکارتی در حالت مشاهده پیوند را در زبانهٔ جدا باز می‌کند؛ پیش‌نمایش و کارت فقط متن را نشان می‌دهند.
- مقدار ساده برای مقایسه و خروجی‌گرفتن همان برچسب می‌ماند. سبک‌ها، جداسازی مقصدهای مختلف، محدودیت کار و کپی نتیجهٔ کش‌شده حفظ شده‌اند. آزمون زبان فرمول و رندر سلول در Web Native Parity CI پوشش داده شده؛ رفتار مرورگر واقعی و نسخهٔ نصبی جداگانه‌اند.


## سایت فروش هم‌بافت — مسیر ناموجود (۲۰۲۶-۱۲-۰۵)

- مسیر ناشناخته با `app/not-found.tsx` و پاسخ ۴۰۴ به‌جای صفحهٔ انگلیسی پیش‌فرض، راهنمای فارسی و راست‌چین نشان می‌دهد. دو پیوند مستقیم بدون نیاز به اسکریپت، خانه و مرکز راهنما را باز می‌کنند. صفحهٔ خطا وارد نقشهٔ سایت نمی‌شود و برای نمایه‌سازی علامت‌گذاری نشده است؛ پیوندهای قدیمی معتبر و فایل‌ها تغییر نکردند.
- Website Persian Smoke پاسخ ۴۰۴ و بازیابی مسیر واقعی در مرورگر موبایل و دسکتاپ را می‌سنجد. نشانی عمومی و تصاویر گزارش‌شدهٔ سایت زنده هنوز در دسترس این بررسی نیستند.


## نسخهٔ نصبی — فهرست وابستگی‌های تایم‌لاین (۲۰۲۶-۱۲-۰۵، جزئی)

- فهرست فقط‌خواندنی وب (`3a945e80`) برای تایم‌لاین مستقل به Flutter رسید. فقط رابطه‌های پایان‌به‌شروعِ مدل بومی میان دو ردیف تاریخ‌دارِ قابل‌نمایش پس از فیلتر، گروه و سقف نمایش دیده می‌شوند. جست‌وجوی نام هر دو سر، رقم فارسی و نیم‌فاصله را می‌شناسد. موارد در دسته‌های ۲۰تایی و تا سقف اعلام‌شدهٔ ۲۰۰ رابطه دیده می‌شوند.
- هم‌پوشانی نشانه‌گذاری می‌شود؛ کلیک فقط با بازبینی مجوز و نما، جزئیات ردیف را باز می‌کند. تاریخ‌ها و رابطه‌ها تغییر نمی‌کنند. اجرای `flutter test test/unit_test/timeline_dependency_list_test.dart` در Installed UI Checks پوشش projection و جست‌وجوی RTL را می‌سنجد؛ بیلد/دستگاه و دادهٔ واقعی کلاد جداگانه‌اند.


## وب — تغییر نام نما در موبایل (۲۰۲۶-۱۲-۰۵، جزئی)

- گزینهٔ «تغییر نام این نما» برای تب فعال دیتابیس مستقل و قابل‌ویرایش به منوی وب موبایل اضافه شده است؛ تنظیم نام نما بخشی از تجربهٔ [نماهای Notion](https://www.notion.com/help/views-filters-and-sorts) است. از پنجرهٔ مشترک تغییر نام با عنوان فارسی استفاده می‌شود. نام خود دیتابیس/پوشه، ترتیب نماها و دادهٔ ردیف‌ها عوض نمی‌شوند.
- در بازکردن و ذخیره، نمای فعال، نشست، فضای کار، مجوز و قفل دوباره بررسی می‌شوند. پاسخ دیررس، نامِ تغییرکردهٔ بیرونی، سند container و نماهای تاریخچه، عمومی یا توکار مجاز نیستند. ذخیره از همان مسیر موجود updatePage انجام می‌شود و نام از فرادادهٔ پوشه می‌آید، نه از یک نوشتن جداگانهٔ Yjs. آزمون‌های `MobileDatabaseViewPill.test.tsx` و `mobile-view-rename-policy.test.ts` انتخاب نما، فقط‌خواندنی، پاسخ دیررس و حفاظت از container را می‌آزمایند؛ مرورگر واقعی موبایل و Cloud بازند.

## سایت هم‌بافت — مسیر تصویر و آماده‌سازی وب‌فونت پیدا (۲۰۲۶-۱۲-۰۵)

- `.next/static` در حالت پیش‌فرض از همان دامنهٔ سایت می‌آید. `NEXT_PUBLIC_SITE_BASE_URL` دیگر بدون قصد، مسیر فایل‌های ثابت را به میزبان دیگری نمی‌فرستد. CDN فقط با `NEXT_PUBLIC_WEBSITE_ASSET_PREFIX` صریح و معتبر فعال می‌شود و مسیرهای عمومی تغییر نمی‌کنند. نشان واقعی هم‌بافت از `/hambaft-mark.svg` محلی بارگیری می‌شود. نمونهٔ پروژهٔ خانه HTML است، نه درخواست تصویری که خطا دهد. منشأ تصاویر گزارش‌شدهٔ نسخهٔ عمومی تا دریافت نشانی/مسیر دقیق تأیید نشده است.
- مسیر اختیاری فونت WOFF2 وب پیدا برای متن فارسی سایت آماده است: `/fonts/hambaft/peyda-variable.woff2` و `HAMBAFT_PEYDA_WEBFONT=1`. فایل TTF برنامه به سایت عمومی منتقل نشده، مجوز وب و فایل اصلی تأیید نشده‌اند و نبود فایل نباید نمایش متن را متوقف کند. آزمون مرورگر نمایش نشان، انتخاب فونت و fallback کنترل‌شده را بررسی می‌کند، نه رندر خودِ فایل تجاری پیدا. آزمون Node جدایی مسیر ثابت از میزبان بازاریابی را بررسی می‌کند. استقرار عمومی انجام نشده است.

## نصبی — تبدیل متن عددی فارسی در فرمول (۲۰۲۶-۱۲-۰۵)

- `toNumber()` طبق رفتار آزموده‌شدهٔ وب در `9792c1b1`، در مفسر Dart نیز رقم فارسی، عربی و لاتین، منفی یونیکد، اعشار و گروه‌بندی درست را به عدد تبدیل می‌کند. مقدار خالی، جداکنندهٔ اشتباه و خروجی غیرمتناهی دیگر حدس زده نمی‌شوند و مقدار خالی می‌دهند. تاریخ، شروع بازهٔ تاریخ، بولی و متن قالب‌بندی‌شده با همان قرارداد خروجی وب‌اند؛ هگز/باینری/هشت‌هشتی لاتین نیز مانند وب جداگانه خوانده می‌شوند. مسیر تبدیل عمومی عملگرهای قدیمی، داده و ساختار فیلد تغییر نکرده‌اند.
- آزمون `tool/check_formula_timestamp_parity.dart` روی همان مفسر Dart، ورودی‌های مشترک وب، محاسبه با ستون متن، حفظ تبدیل عمومی و خالی‌ماندن مقدار نامعتبر را بررسی می‌کند. دستگاه، ارزیابی سمت Rust و Cloud در این تغییر تأیید نشده‌اند.
- نتیجهٔ بیلد قبلی لینوکس `47549747340`: هدر، RocksDB، ساخت Rust و تولید کد تمام شدند؛ خطای C++ قبلی تکرار نشد. گردش کار کامل هنوز در تحلیلگر Flutter روی ۲۸۴۲ مورد lint متوقف می‌شود و خروجی نصب تأیید نشده است.

## وب — تبدیل متن عددی فارسی در فرمول (۲۰۲۶-۱۲-۰۵)

- `toNumber()` طبق [مرجع توابع Notion](https://www.notion.com/help/formula-syntax) متنِ قابل‌خواندن را به عدد تبدیل می‌کند. در وب هم‌بافت، متن‌های فارسی و عربی شامل رقم، علامت منفی یونیکد، اعشار و گروه‌بندی درست هزارگان نیز خوانده می‌شوند؛ برای نمونه `toNumber("۱٬۲۵۰٫۵")` یک عدد قابل‌استفاده در فرمول است، نه متن. مقدار منبع و نوع ستون عوض نمی‌شوند.
- جداکنندهٔ اشتباه بدون حدس یا حذف خام برمی‌گردد؛ نمونهٔ `"۱٬۲"` و `"12,34"` خروجی خالی دارند. رشتهٔ لاتین بدون گروه‌بندی، تاریخ و بولی رفتار قبلی را حفظ می‌کنند. پیمایش ورودی به بودجهٔ موجود فرمول محاسبه می‌شود. `language.test.ts` تبدیل و محاسبه با ستون متن فارسی، ورودی نامعتبر، بودجه و حالت‌های سازگاری را بررسی می‌کند. ورودی عددی نسخهٔ نصبی، Cloud و بازکردن مرورگر واقعی در این مرحله تغییر نکرده‌اند.

## سایت هم‌بافت — جداسازی اسناد بالادست از شرایط فروش (۲۰۲۶-۱۲-۰۵)

- `/privacy` و `/terms` همچنان فایل‌های اصلی AppFlowy و هویت و نشانی خود را دارند؛ سربرگ فارسی و پیوندهای پاورقی روشن می‌کنند که سند هم‌بافت نیستند. پیوند دانلود مستقیم فایل اصلی همیشه موجود است و خرابی در دریافت یا رندر پیش‌نمایش پیام فارسی قابل‌فهم دارد. فایل DOCX و متن حقوقی آن تغییر نکرده‌اند.
- وضعیت خرید در `/plans` می‌گوید شرایط اشتراک هم‌بافت هنوز منتشر نشده و اسناد AppFlowy جای آن نیستند. این اطلاع‌رسانی تعهد، قیمت، سیاست لغو یا پذیرش قرارداد ایجاد نمی‌کند. الگوی جداسازی شرایط و حریم خصوصی در [مرکز اسناد Notion](https://app.notion.com/terms) صرفاً مرجع ساختار است. Cypress در موبایل برچسب، دانلود، رندر موفق فایل شرایط و پیام خطای کنترل‌شدهٔ پیش‌نمایش را می‌آزماید؛ انتشار عمومی و شرایط واقعی فروش تأیید نشده‌اند.

## نصبی — سازگاری RocksDB با کامپایلر لینوکس (۲۰۲۶-۱۲-۰۵)

- اجرای شاخهٔ اصلی `47547020497` روی تصویر Ubuntu 26.04.1 پیش از ساخت Flutter در RocksDB قفل‌شدهٔ `librocksdb-sys 0.17.0+9.0.0` شکست خورد: `blob_file_meta.h` از `uint64_t` بدون واردکردن `<cstdint>` استفاده می‌کند. [گزارش رسمی RocksDB](https://github.com/meta/rocksdb/issues/13365) همین نشانه را روی GCC جدید نشان می‌دهد.
- به‌عنوان راه‌حل سازگاری موقت برای هدف `x86_64-unknown-linux-gnu` در `.github/workflows/flutter_ci.yaml` کامپایل C++ با `-include cstdint` انجام می‌شود و یک بررسی واقعی نحوی حضور نوع را با همان پرچم‌ها امتحان می‌کند. نسخهٔ وابستگی، داده، Rust/Flutter، تنظیمات macOS/Windows و سیاست خطاها دست‌نخورده‌اند. قبول بررسی هدر به معنی قبول ساخت کامل یا تولید خروجی نیست؛ مرحلهٔ ساخت اصلی و آزمون‌های بعدی همچنان اجرا می‌شوند. بعد از ارتقای امن RocksDB این پرچم حذف شود.
- مستقل از لینوکس، اجرای iOS `47544036203` و سپس `47547020462` ساخت SDK شبیه‌ساز ARM64 و تولید کد را با موفقیت تمام کردند. اجرای اپ روی شبیه‌ساز، بستهٔ IPA و دستگاه واقعی در این گردش کار بررسی نشده‌اند.

## وب — فهرست وابستگی‌های تایم‌لاین (۲۰۲۶-۱۲-۰۵، جزئی)

- با الهام از پیوندهای کار در [راهنمای Notion](https://www.notion.com/help/tasks-and-dependencies)، دکمهٔ «فهرست وابستگی‌ها» مسیر مستقلی از فلش‌کشیدن برای خواندن روابط و بازکردن کار قبلی/بعدی اضافه می‌کند. فقط دو سر زمان‌دارِ موجود در نتیجهٔ قابل‌نمایش (پس از فیلتر، گروه و سقف) پذیرفته می‌شوند؛ تکرار گروه و همپوشانی خط وب و نصبی یک ورودی است. منشأ نصبی و تداخل زمان‌بندی با برچسب جدا دیده می‌شود. هیچ مسیر ثبت، حذف یا تغییر مجوز اضافه نشده است.
- پنجرهٔ مشترک دسترس‌پذیر RTL، جست‌وجوی عنوان فارسی با تطبیق ک و ی عربی، شمارش و بارگذاری مرحله‌ای بیست رابطه دارد. بازکردن کار به مسیر مجاز فعلی متکی است. اعلان تداخل قبلی مجزا حفظ شده است. آزمون `TimelineDependencyList.test.tsx` دادهٔ فیلترشده، حذف تکرار، فوکوس پنجره، جست‌وجو، بازکردن کار و صفحه‌بندی را بررسی می‌کند. مرورگر واقعی و Cloud بازند.

## سایت هم‌بافت — مقایسهٔ کاربردی با Notion (۲۰۲۶-۱۲-۰۵)

- `apps/website/app/compare/hambaft-vs-notion/page.tsx` یک مقایسهٔ فارسی RTL در سه سناریوی واقعی ارائه می‌کند: برد و وضعیت، موعد و وابستگی، و شروع با دادهٔ CSV. ادعاهای Notion به مستندات رسمی مربوط پیوند دارند؛ قابلیت‌های هم‌بافت بر اساس مسیرهای موجود Web، تقویم فارسی و قالب‌های واقعی توصیف شده‌اند، نه ادعای برابری کامل، انتقال کامل یا قیمت. پیوند به محیط وب، مثل سایر صفحات، فقط با نشانی صریح فعال است.
- خانه و پاورقی مسیر مقایسهٔ هم‌بافت را جدا نشان می‌دهند. مقایسهٔ قدیمی AppFlowy در همان نشانی با اعلان فارسی واضح باقی مانده و در SEO هم‌بافت جایگزین نشده است. آزمون مرورگر دسترسی موبایل، پیوندهای مرجع، جدایی دو صفحه، CTA و SEO را در سه حالت پیکربندی پوشش می‌دهد؛ انتشار عمومی یا مقایسهٔ قیمت/عملکرد تأیید نشده است.

## نصبی — سقف نمایش تایم‌لاین (۲۰۲۶-۱۲-۰۵، جزئی)

- رفتار بر اساس وبِ آزموده‌شده در `fdd3e040`: گزینه‌های همه/۱۰/۲۵/۵۰/۱۰۰ در تایم‌لاین مستقل Flutter با ارقام فارسی. سقف بعد از جست‌وجو، فیلتر و بازوبسته‌بودن گروه/زیرتسک و فقط برای کارهای زمان‌دارِ بارگذاری‌شده است؛ ردیف تکراری یک سهم می‌گیرد و گروه بسته می‌ماند تا بتوان دوباره بازش کرد. انتخاب به حساب، فضای کار و نما محدود است؛ ذخیره یا همگام نمی‌شود و بارگیری را تغییر نمی‌دهد.
- تفاوت محافظه‌کارانهٔ نسخهٔ نصبی: هر سقف عددی حالت مرور است، حتی اگر کمتر از سقف کار باشد. افزودن، انتخاب گروهی، اتصال و تغییر تاریخ از تایم‌لاین در این حالت غیرفعال‌اند، اما بازکردن صفحهٔ کار ممکن است. همهٔ کارها وضعیت عادی را برمی‌گرداند. آزمون `timeline_display_window_test.dart` سقف، شمارش و منوی RTL را در `installed_ui_checks.yaml` می‌آزماید؛ آزمون دستگاه و اتصال Cloud جداست.
- ساخت iOS شاخهٔ اصلی هنگام پوش جدیدِ نسخهٔ نصبی قطع نمی‌شود؛ گردش کار فعلی کامل می‌شود و فقط آخرین اجرای منتظر می‌ماند. اجرای PR هنوز می‌تواند نسخهٔ قدیمی خودش را لغو کند. این تنظیم هیچ مرحلهٔ ساخت یا آزمونی را حذف نمی‌کند.

## وب — ویرایش فاصلهٔ زمانی وابستگی (۲۰۲۶-۱۲-۰۵، جزئی)

- ویرایشگر خط‌های وابستگی وب، نوع رابطه و تأخیر/تقدم را با «اعمال تغییرات» یک‌جا اعمال می‌کند؛ ترک ورودی، مقدار خالی، اعشاری یا نامعتبر دیگر چیزی ثبت نمی‌کند. ارقام فارسی، عربی و لاتین با علامت پشتیبانی می‌شوند. تغییر مقدار به بازهٔ ±۳۶٬۵۰۰ روز محدود است؛ مقادیر قدیمی تا جایگزینی عمدی دست‌نخورده می‌مانند. نوع رابطه از radio واقعی با فوکوس و نام دسترس‌پذیر استفاده می‌کند. حذف رابطه از راه جدید گسترش نیافته است.
- حذف خط یا از دست‌دادن قابلیت ویرایش جلوی ثبت دوبارهٔ پیش‌نویس را می‌گیرد؛ تغییر خارجیِ همان رابطه، پیش‌نویس را با مقدار جدید جایگزین می‌کند. مدل داده، زمان‌بندی خودکار، خط‌های فقط‌خواندنی نسخهٔ نصبی و سیاست‌های [مستند Notion](https://www.notion.com/help/tasks-and-dependencies) تغییر نکرده‌اند. آزمون `TimelineLinkEditor.test.tsx` ثبت، اعتبارسنجی، حقوق و تغییر خارجی را در مؤلفه بررسی می‌کند. سناریوی Playwright تغییر کرد تا رفتار ثبت صریح را انتظار بکشد؛ مرورگر واقعی و Cloud جداگانه باید آزموده شوند.

## سایت هم‌بافت — راهنمای شروع و رفع مشکل (۲۰۲۶-۱۲-۰۵)

- `apps/website/app/help/page.tsx` یک راهنمای فارسی و راست‌چین با چهار مسیر ورود و دسترسی، اولین پروژه، خطاهای رایج فایل CSV، و وضعیت نصب و تعرفه‌ها اضافه می‌کند. دسته‌بندی موضوعی از [الگوی مرکز راهنمای Notion](https://www.notion.com/help) الهام گرفته و متن و فرایندها برای هم‌بافت نوشته شده‌اند. نشانی وب فقط از تنظیم موجود خوانده می‌شود؛ راهنمای رفع مشکل فرم یا مقصد تماس ساختگی ندارد. پیوندها به منابع محلی می‌روند و کانال‌های AppFlowy به‌عنوان پشتیبانی هم‌بافت معرفی نشده‌اند.
- راهنما از خانه، فهرست منابع دسکتاپ/موبایل و پاورقی در دسترس است و به فهرست مسیرهای SEO هم‌بافت اضافه شده است. آزمون `cypress/e2e/home-fa.cy.ts` مسیر موبایل، پهنای محتوا، لنگرهای صفحه، حالت دارای نشانی/بدون نشانی و هویت SEO مستقل را بررسی می‌کند. دامنهٔ عمومی، انتشار و راه تماس هم‌بافت هنوز تأیید نشده‌اند.

## نصبی — پیش‌نیاز ساخت شبیه‌ساز iOS (۲۰۲۶-۱۲-۰۵)

- اجرای iOS CI در `47541229412` پیش از ساخت SDK متوقف شد: نصب بدون lockfileِ `cargo-lipo 3.3.1` وابستگی‌های `backtrace`، `addr2line` و `gimli` نیازمند Rust 1.88 را با Rust 1.85.1 انتخاب می‌کرد. همین ابزار در `frontend/scripts/makefile/mobile.toml` برای ساخت `dart-ffi` لازم است.
- در `.github/workflows/ios_ci.yaml` نسخهٔ همان ابزار روی `3.3.1` ثابت شد و نصب با `--locked` از [فهرست وابستگی نسخهٔ منتشرشده](https://github.com/TimNN/cargo-lipo/blob/341cee9e0bed20a3f2ce039c6c526065cb7f759a/Cargo.lock) استفاده می‌کند. خود گردش‌کار با تغییر فایلش اجرا می‌شود و نصب ابزار با `cargo lipo --version` مرحلهٔ جداگانه دارد. نسخهٔ Rust/Flutter و تنظیمات ساخت تغییر نکردند. تأیید نصب ابزار با موفقیت ساخت SDK، اجرای شبیه‌ساز یا خروجی نصبی یکی نیست؛ نتیجهٔ هر مرحله در اجرای دقیق Actions جدا بررسی می‌شود.


## وب — والد و زیرتسک در نمای فهرست (۲۰۲۶-۱۲-۰۵، جزئی)

- نمای فهرست مستقلِ قابل ویرایش که زیرتسک دارد، مطابق گزینه‌های نمایش تخت [راهنمای Notion](https://www.notion.com/help/tasks-and-dependencies)، می‌تواند ردیف‌های والد، زیرتسک یا هر دو را نشان دهد. از فرادادهٔ نسخه‌بندی‌شدهٔ موجود به‌صورت فقط خواندنی استفاده می‌شود. انتخاب محلی و محدود به حساب، فضای کار، نمای جاری و گروه‌بندی است؛ فیلتر پس از فیلترهای موجود و پیش از محدودیت تعداد ردیف اعمال می‌شود. تعداد روی هر والد فقط زیرتسک‌های مستقیمِ مطابق فیلتر در همان گروه را می‌شمارد. گزینه در تاریخچه، انتشار، نماهای توکار، بدون دسترسی و با زیرگروه فعال نمایش داده نمی‌شود.
- در حالت محدود، دستگیره و منوی عملیات ردیف و دکمهٔ افزودن پنهان می‌شوند، اما بازکردن صفحه و ویرایش ویژگی‌های مجاز با همان مسیر قبلی حفظ شده است. نوع ردیف تغییری در داده، ترتیب ذخیره‌شده یا مجوز نمی‌دهد. آزمون‌های `List.test.tsx` و `ListRow.test.tsx` داخل `web_native_parity_ci.yaml` انتخاب، ترتیب صفحه‌بندی، شمارش گروهی، جداسازی حساب، مسیردهی و برچسب فارسی را بررسی می‌کنند. آزمون مرورگر واقعی/Cloud، نمایش تودرتو، پشتیبانی از زیرگروه و ذخیرهٔ ترجیح جداگانه باقی‌اند.

## وب — خطای مسیر صفحه و بارگذاری تایم‌لاین (۲۰۲۶-۱۲-۰۵)

- `withAppBreadcrumb.tsx` دیگر برای فهرست مسیر خالی به `view_id` دسترسی یا درخواست اشتراک نمی‌زند؛ نتیجهٔ درخواست قبلی بعد از تغییر مسیر یا خالی‌شدن مسیر اعمال نمی‌شود. آزمون پوشش خالی‌بودن و race پاسخ دارد.
- `TimelineDisplayLimit.tsx` به `TimelineDisplayLimitControl.tsx` تغییر نام داد و importها اصلاح شدند؛ نام قبلی با `timelineDisplayLimit.ts` در سیستم فایل بدون حساسیت به بزرگی حروف برخورد می‌کرد و Vite فایل فاقد export کنترل را بار می‌کرد. آزمون resolver واقعی Vite و واکشی خروجی سرور توسعه دو مسیر متمایز `.tsx` و `.ts` را تأیید می‌کنند.
- `vite.dependencies.ts` کشوی MUI را از ابتدا prebundle می‌کند و دو آزمون باز/بسته/بازشدن کشوی واقعی با jsdom اضافه شد. گزارش اولیهٔ کشو فقط component stack بود و پیام اصلی خطای آن مشخص نشد؛ این آزمایش علت آن خطای قدیمی را ثابت نمی‌کند. برای WebSocket، بسته‌شدن تمیز از قطع غیرتمیز در log متمایز است؛ سیاست retry و رسیدگی به خطا تغییر نکرده و کد ۱۰۰۵ به‌تنهایی اثبات سلامت یا خرابی ارتباط نیست.
- بررسی: پنج suite و ۲۹ آزمون، build وب، `git diff --check`، و ESLint هدفمند بدون خطا با ۱۴ هشدار import قبلی؛ type-check وب به خطاهای قبلی مانند `list-view-settings.ts` و template رسید و در فایل‌های اجرایی این تغییر خطایی نداشت. Chrome for Testing در این محیط در دسترس نبود؛ نمای واقعی کاربر و پایداری اتصال Cloud در مرورگر آزموده نشده‌اند. برای بررسی خطای تکرارشوندهٔ کشو باید خط exception همان خطا و بازتولید مستقل بررسی شود.


## وب — ویرایش ویژگی‌ها در نمای فهرست (۲۰۲۶-۱۲-۰۵، جزئی)

- نمای فهرست موجود، با الهام از [راهنمای List در Notion](https://www.notion.com/help/lists)، ویرایش مستقیم ویژگی‌های متن، عدد، تاریخ، انتخاب، چندانتخابی، نشانی و شخص را از همان ردیف به ویرایشگر مشترک وصل می‌کند. کلیک منوی انتقال‌یافته به portal صفحهٔ ردیف را باز نمی‌کند؛ صفحه‌کلید پشتیبانی می‌شود. در حالت بدون مجوز، تاریخچه یا ردیف بارگذاری‌نشده ویرایشگر و checkbox فعال نمی‌شوند و با تغییر دسترسی ویرایشگر بسته می‌شود. checkbox از مسیر به‌روزرسانی مشترک موجود استفاده می‌کند.
- خطای نبود import کاور در `ListRow.tsx` اصلاح شد، برچسب ویژگی بدون نام در `ListLayoutSettings.tsx` ترجمهٔ معتبر دارد، و نوع `block_external_type` و guard تصویر گالری در پیش‌نمایش با مدل Yjs همخوان شدند. ترجمه‌های fa/en و آزمون‌های List و settings به‌روزرسانی شدند؛ چند انتظار قدیمی آزمون برای حالت نمایش و side peek به رفتار فعلی تصحیح شد.
- بررسی: ۱۲ suite و ۱۳۰ آزمون List و editor عدد، دو suite و ۵ آزمون GalleryPreview، کنترل ترجمهٔ فارسی، ESLint هدفمند و build وب موفق؛ تست مؤلفه، dispatch و مرزهای سرویس را در قسمت‌هایی mock می‌کند. type-check وب به خطاهای قبلی دیگر از جمله `list-view-settings.ts` می‌رسد؛ در فایل‌های اجرایی اصلاح‌شده خطایی گزارش نشده است. مرورگر اختصاصی Chrome for Testing در این محیط در دسترس نبود؛ تأیید تعاملی با حساب و ذخیرهٔ هم‌زمان Cloud انجام نشده است.
- **باقی:** انتخاب و ویرایش گروهی ردیف‌های List، ویرایش درجا برای سایر نوع‌ها مانند فایل، checklist و relation، پوشش کامل ورودی‌ها و مجوزهای server-side و برابری واقعی تنظیمات List بین وب/نسخهٔ نصبی. ذخیرهٔ metadata تنظیمات List همچنان قرارداد CAS و ACL سروری اثبات‌شده ندارد؛ هیچ endpoint جدیدی به آن متصل نشده است. این مرحله پیاده‌سازی همهٔ امکانات Notion نیست.

## وب — جهت عرض ستون و بارگذاری فرم (۲۰۲۶-۱۲-۰۵)

- جهت تغییر عرض Grid از عنصر اسکرول همان جدول خوانده می‌شود تا متن یا عنصر داخلی هدر جهت واقعی جدول را عوض نکند؛ هدر چسبان هم به همان جدول متصل است. آزمون جهت‌های متضاد هدر/جدول و نوشتن عرض در تنظیمات واقعی Yjs اضافه شد. لغو با Escape، blur، خروج و از دست‌دادن مجوز حفظ شد.
- کش dependencyهای Vite برای هر مسیر واقعی پروژه جدا شد و React JSX runtime و React DOM client همراه وابستگی فرم پیش‌بارگذاری می‌شوند. فایل‌های شاخه‌های مختلف که `node_modules` مشترک دارند دیگر عمداً از یک کش استفاده نمی‌کنند. فایل‌ها: `vite.cache.ts`, `vite.config.ts`, `vite.dependencies.ts`, `src/config/vite-dependencies.test.ts` و `grid-column/useColumnResize.ts`, `grid-table/GridVirtualizer.tsx` و آزمون‌های مجاور.
- بررسی: پنج suite و ۲۴ تست Jest شامل Yjs واقعی، فرم با drag-and-drop mock شده و تنظیمات Vite، همراه ESLint هدفمند و build موفق شدند. type-check کامل پروژه به خطاهای متعدد موجود، از جمله نبود انواع Jest برای فایل‌های تست، رسید؛ در فایل‌های اجرایی تغییرکردهٔ این مورد خطایی گزارش نشد. در نمونهٔ مجزای توسعه، واکشی ماژول نشان داد Form DnD و React DOM به یک ماژول React ارجاع می‌دهند؛ این آزمون اتصال واقعی فرم، حساب واردشده یا ذخیرهٔ Cloud نیست. مرورگر Chrome for Testing در مسیر قبلی وجود نداشت و دانلود آن با HTTP 403 رد شد؛ آزمون مرورگر اختصاصی و QA تعاملی کاربر باز است. تغییر برای سرور محلی فقط پس از اعمال تنظیم همان پیش‌نمایش و راه‌اندازی دوباره قابل مشاهده است.

## ورود Notion — پیوند مستقیم CSV کامل (۲۰۲۶-۱۲-۰۵، جزئی)

- `services/collab/collab/src/importer/notion/walk_dir.rs` پسوند `_all.csv` پس از شناسه را تشخیص می‌دهد و دیتابیس CSV مستقل را با مسیرش ثبت می‌کند. در `importer.rs` فایل کامل برای یافتن هدف پیوند ثبت می‌شود و نام‌های تکراری CSV برای انتخاب بر اساس ترتیب پیمایش کنار گذاشته می‌شوند. آزمون دادهٔ ساختگی تبدیل پیوند هم‌نام به mention دیتابیس و جلوگیری از انتخاب نام مبهم را بررسی می‌کند.
- بررسی: در `services/collab`، دستور `CARGO_TARGET_DIR=/private/tmp/appflowy-notion-rust-target CARGO_PROFILE_TEST_DEBUG=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_INCREMENTAL=0 CARGO_BUILD_JOBS=3 cargo test --offline -p collab --lib importer::notion::` با ۲۹ آزمون موفق شد؛ با همین تنظیمات، `cargo test --offline -p collab --test importer notion_test::import_test::` نیز ۱۴ موفق و دو آزمون از پیش نادیده‌گرفته‌شده داشت. فایل‌های Rust اصلاح‌شده با rustfmt قالب‌بندی شدند.
- محدودیت مهم: این تغییر به واردکنندهٔ موجود در همین مخزن مربوط است. worker محلی ۰.۲۲.۳ از کد دیگری ساخته شده و با این تغییر بازسازی یا نصب نشده است؛ واردکردن مجدد و انتقال کامل فضای واقعی تأیید نشده است. در کد حاضر پیوندی که عنوان نمایشی آن با نام دیتابیس فرق کند هنوز به mention تبدیل نمی‌شود؛ نمونهٔ موردنظر کاربر چنین نامی دارد. تطبیق امن صفحه‌های ردیف با CSV، ساختار ویکی/ویژگی صفحه و تشخیص نسخه‌های واقعاً تکراری نیز باقی است. CSV همهٔ اطلاعات Notion را شامل نمی‌شود و برخی ویژگی‌ها در خروجی نمونه خالی‌اند؛ از ساختن مقادیر یا حذف موارد هم‌نام باید پرهیز شود.
- گام بعد: تعیین مسیر build و استقرار worker سازگار با محیط محلی، سپس بازنویسی و آزمون پیوندهای دارای عنوان متفاوت و مدل ردیف/صفحه با fixture شامل نام‌های تکراری و CSV کامل، قبل از هر ورود آزمایشی در فضای مجزا. فضای کاری فعلی کاربر نباید تغییر کند.

> نصبی ← وب: «کپی پیوند این نما» از وب (`fe012ab9`) به منوی تب دسکتاپ و انتخاب‌گر موبایل منتقل شد. از نشانی موجود ShareConstants و شناسهٔ تب استفاده می‌کند؛ فقط فضای کار آنلاینِ فعلی، نمای مستقل و دسترسی کاملِ بازبینی‌شده پذیرفته می‌شوند. کپی به‌معنی انتشار یا تغییر مجوز نیست؛ شکست Clipboard هم گزارش می‌شود. CI مستقل Dart شکل مسیر را آزمایش می‌کند؛ UI Flutter و Clipboard پلتفرم هنوز اجرای جدا می‌خواهند.

> وب: «کپی پیوند این نما» در منوی تب و صفحهٔ انتخاب نما در موبایل اضافه شد. پیوند به شناسهٔ همان نمای موجود در دیتابیس می‌رود، نه صفحهٔ مادر یا تب قبلی و انتشار یا مجوز تازه ایجاد نمی‌کند. برای صفحهٔ عمومی، تاریخچه، دیتابیس توکار/ویجت و نمای بدون مجوز اشتراک گزینه دیده نمی‌شود. مرجع رفتار: [تنظیمات نمای Notion](https://www.notion.com/help/views-filters-and-sorts). آزمون: `useCopyDatabaseViewLink.test.tsx`؛ Clipboard واقعی مرورگر و Cloud نیازمند آزمون جدا هستند.

> سایت هم‌بافت: دکمهٔ ورود در خانه، سربرگ، کشوی موبایل و پاورقی فقط از نشانی HTTPS صریح `NEXT_PUBLIC_WEB_APPLICATION_URL` استفاده می‌کند و AppFlowy بالادست دیگر مسیر پشتیبان ورود با نام هم‌بافت نیست. تا قبل از تنظیم، مسیر معرفی قابلیت‌ها و قالب‌ها ارائه می‌شود. دعوت پایانی خانه فارسی و بدون ادعای اشتراک رایگان یا مقصد فروش تأییدنشده است. CI مرورگر حالت بدون نشانی و با نشانی نمونه را جدا می‌سنجد؛ استقرار، قیمت و مسیرهای قدیمی دست‌نخورده‌اند.

> نصبی ← وب: فهرست تداخل زمان‌بندی از تایم‌لاین وب (`e6efc811`) به اپ منتقل شد. هشدار جدید فقط پیش‌نیازهای Finish-to-Start موجود در مدل نصبی را برای کارهای تاریخ‌دار و قابل‌نمایش (پس از جست‌وجو/جمع‌شدن گروه) نشان می‌دهد. کلیک روی دو طرف، با بازبینی مجوز، همان صفحهٔ کار را باز می‌کند؛ تاریخ و وابستگی تغییر نمی‌کنند. چهار نوع و lag وب به مدل نصبی منتقل نشده‌اند. آزمون مستقل Dart منطق برخورد و محدوده را می‌سنجد؛ رابط Flutter، build کامل و Cloud جداگانه‌اند.

> وب، زمان‌بندی وابستگی‌ها: تایم‌لاین مستقل، تداخل وابستگی‌های ساخته‌شده در وب را با همان چهار نوع اتصال و فاصلهٔ زمانیِ کنترل جابه‌جایی تشخیص می‌دهد. رنگ هشدار روی خط و فهرست مشترک هشدار فقط برای ردیف‌های قابل‌مشاهده نمایش داده می‌شود. هیچ تاریخی خودکار تغییر نمی‌کند، نقطهٔ زمانیِ بدون پایان مدت فرضی نمی‌گیرد و خط قابل‌ویرایش همچنان قابل‌ویرایش است. زمینه: [وابستگی‌های Notion](https://www.notion.com/help/tasks-and-dependencies)؛ خود فهرست هشدار ادعای کپی عینی Notion نیست. آزمون `nativeDependencyOverlay.test.tsx`؛ Cloud/مرورگر واقعی باز است.

> سایت فروش هم‌بافت: بخش معرفی قابلیت‌ها در خانه با سه کاربرد واقعی پروژه، دیتابیس و صفحهٔ کار جایگزین شد. مثال‌های فارسی و RTL برچسب نمایشی دارند، بدون تصویر محصول بالادست یا ادعای جلسات/هوش مصنوعی در این بخش. محتوا از قابلیت‌های تأییدشدهٔ وب و الگوی نمایش کاربردها در [Notion Projects](https://www.notion.com/product/projects) الهام می‌گیرد. مسیر `hambaft-capabilities.tsx` و سناریوی موبایل در `home-fa.cy.ts`. قیمت، بخش‌های دیگر خانه و استقرار زنده دست‌نخورده‌اند.

> نصبی ← وب: رفتار `parseDate` از نسخهٔ وب (`53598fa1`) به ارزیاب Flutter منتقل شد. ورودی‌های استاندارد ISO با offset و بدون ساعت به همان شکل تفسیر می‌شوند؛ تاریخ‌هایی مثل ۳۱ آوریل دیگر به روز دیگری تبدیل نمی‌شوند. سایر مسیرهای تبدیل تاریخ و دادهٔ ذخیره‌شده تغییر نکردند. سناریوی مشترک در `check_formula_timestamp_parity.dart` و `language.test.ts`؛ Flutter/Rust کامل، مرورگر و Cloud با این تغییر آزموده نمی‌شوند.

> وب، اعتبار موعد در فرمول: `parseDate` تاریخ تقویمی و ساعت استاندارد ISO را پیش از تبدیل بررسی می‌کند. نمونه‌هایی مثل ۳۱ آوریل، ۲۹ فوریهٔ سال غیرکبیسه و اختلاف ساعت نامعتبر دیگر به تاریخ دیگری تبدیل نمی‌شوند. تاریخ بدون ساعت همچنان محلی است و offset معتبر حفظ می‌شود. فرمت غیراستاندارد مانند `04/30/2024` دیگر به‌عنوان تاریخ تفسیر نمی‌شود؛ دادهٔ ذخیره‌شده بازنویسی نشده است. منبع: [دستور فرمول Notion](https://www.notion.com/help/formula-syntax). آزمون: `language.test.ts`؛ پوشش مربوط به وب است.

> سایت فروش هم‌بافت: سربرگ، کشوی موبایل، منوی منابع و پاورقی فارسی و RTL شدند؛ نشان نوشتاری هم‌بافت مستقل از نشان پروژهٔ بالادست است و نام AppFlowy کنار مقصدهای خارجی و اعلان اصلی حق نشر حفظ می‌شود. هیچ مسیر لینک یا قیمت/درگاه تغییر نکرد. آزمون مسیر و RTL در `home-fa.cy.ts`؛ پوشش CI جداگانهٔ سایت، بدون ادعای استقرار. قیمت و دکمهٔ خرید هنوز پروژه‌ای جدا هستند.

> نصبی ← وب: `fromTimestamp` در اپ از قبل دقیقه‌ای بود؛ اکنون ورودی خالی/نامعتبر مانند وب خالی می‌ماند و تبدیل، زمان واقعی را در ساعت تکراری تغییر فصل جابه‌جا نمی‌کند. ماتریس آغاز: وب و نصبی اکنون مسیر دقیقه/تاریخ پیش از ۱۹۷۰ و دادهٔ خالی را پوشش می‌دهند؛ UI/GPU، همگام‌سازی و بستهٔ نصبی از این نتیجه استنباط نمی‌شوند. مسیر: `formula_expression.dart`، آزمون `check_formula_timestamp_parity.dart` و CI مستقل Dart. گام بعد: سنجش رفتارهای موجود وب مانند نمایش برخورد وابستگی در Timeline قبل از ادعای نیاز به مهاجرت.

> وب، برابری فرمول با Notion: `fromTimestamp` ثانیه و میلی‌ثانیه را از تاریخ خروجی حذف می‌کند. رشته یا دادهٔ ذخیره‌شده بازنویسی نشده، ولی `timestamp(fromTimestamp(x))` برای مقدار بین دو دقیقه عدد ابتدای آن دقیقه را برمی‌گرداند. آزمون زبان فرمول برای عدد پیش از ۱۹۷۰ و ورودی خارج از بازه به CI اضافه شد. منبع: [راهنمای Notion](https://www.notion.com/help/formula-syntax). نسخهٔ نصبی و Cloud در این تغییر بررسی نشده‌اند.

## وب — سایدبار فضای کاری بزرگ و ورود Notion (۲۰۲۶-۱۲-۰۵)

- `apps/web/src/components/app/outline/AnimatedCollapse.tsx` زیرشاخهٔ بسته را تا بازشدن نصب نمی‌کند و بعد از انیمیشن بسته‌شدن آزاد می‌کند؛ بازشدن مجدد هنگام انیمیشن و بسته‌شدن پیش از فریم اول نیز پشتیبانی می‌شوند. دادهٔ درخت و قرارداد دریافت عمق شش تغییر نکرده‌اند. آزمون `AnimatedCollapse.largeTree.test.tsx` و چهار suite سایدبار: ۱۶ تست موفق؛ ESLint هدفمند و build وب موفق. در Chrome for Testing ایزوله، fixture پنج‌هزار ردیفی در حالت بسته صفر ردیف DOM، پس از بازکردن ۵۰۰۰، بعد از بستن صفر و در بازکردن دوباره ۵۰۰۰ داشت؛ فضای واقعی حساب و زمان پاسخ API در مرورگر سنجیده نشدند.
- در `Outline.navigationContext.test.tsx` انتظار قدیمی کلید `outline_expanded` به کلید account/workspace فعلی اصلاح شد؛ این suite خود `AnimatedCollapse` را mock می‌کند و پوشش رفتار انیمیشن و چرخهٔ نصب در آزمون جداگانه است.
- ورود Notion در Cloud محلی پس از افزایش محدودیت ZIP و ظرفیت قفل PostgreSQL به وضعیت موفق رسید. نمونهٔ بررسی‌شده دارای CSV با ۱۳۴۳ ردیف است و برای دیتابیس هم ۱۳۴۳ ردیف ثبت شده؛ اما پیوند Markdown همچنان به CSV اشاره می‌کند و رکورد والد پوشه در projection خودارجاع است. تطبیق سراسری فقط با نام و تعداد امن نیست: در حساب نمونه موارد مشابه متعددند. CSV قالب/رابطه/فرمول و همهٔ رفتارهای Notion را تضمین نمی‌کند. داده‌های واردشده و سندهای فعلی بازنویسی نشده‌اند.
- باز: اندازه‌گیری فضای واقعی و API depth=6، بررسی نمایش جدول نمونه با حساب، شناسایی قطعی تطبیق CSV به نمای دیتابیس، اصلاح ایمن لینک و سلسله‌مراتب با ACL/همگام‌سازی و گزارش برخورد، و QA ناوبری واقعی. ورود دوباره یا repair انبوه بدون تطبیق یکتا و آزمایش روی دادهٔ جداگانه انجام نشود.

## وب — اسکرول افقی جدول و لغو تغییر عرض (۲۰۲۶-۱۲-۰۵)

- Grid جهت واقعی عنصر اسکرول را به محاسبه‌گر ستون‌های مجازی می‌دهد تا مختصات منفی `scrollLeft` در RTL درست محاسبه شود؛ ردیف‌های مطلق از لبهٔ آغاز منطقی شروع می‌شوند و جهت نوار و سرستون چسبان با خود جدول هماهنگ است. نوار پایین جدول رویدادهای اسکرول غیرماوسی را هم منتقل می‌کند و بازنویسی تکراری موقعیت حذف شد. رفتار پیشین برد با گزینهٔ جدا حفظ شد.
- کشیدن عرض با Escape، خروج فوکوس پنجره، حذف جدول یا سلب مجوز لغو و پیش‌نمایش موقت جمع می‌شود؛ رویدادها و نشانگر رها و از ثبت عرض پس از سلب دسترسی جلوگیری می‌شود. در تغییر عرض موفق، مسیر ذخیرهٔ قبلی حفظ شده است.
- فایل‌ها: `apps/web/src/components/database/components/grid/grid-table/{useGridVirtualizer.ts,GridVirtualizer.tsx,__tests__/GridVirtualizer.newPropertyFill.test.tsx}`، `grid/grid-column/{useColumnResize.ts,__tests__/ColumnResize.rtl.test.tsx}` و `sticky-overlay/DatabaseStickyHorizontalScrollbar.tsx`. پنج suite و ۳۱ تست Jest، ESLint هدفمند و build وب موفق؛ در Chrome for Testing ایزوله روی fixture واقعی React/Yjs با ۴۰ ستون، حرکت RTL/LTR، همگام‌سازی نوار پایین و حرکت افقی ماوس در عرض ۳۹۰ بررسی شد. fixture فاقد اتصال به حساب و Cloud است و هشدار i18n و favicon آزمایشی دارد. type-check کل همچنان در `list-view-settings.ts` و فایل‌های template و موارد قبلی دیگر خطا دارد؛ در فایل‌های اصلاح‌شده خطایی گزارش نشد.
- باز: آزمون تعاملی با دادهٔ واقعی و همگام‌سازی Cloud، محور RTL تایم‌لاین، اتوماسیون پایدار سرور، نوع‌های جدید، قابلیت‌های پیشرفتهٔ Relation/Rollup/Formula و تب‌های قابل ذخیره و قرارداد ACL/CAS. گام بعد: قرارداد اتمیک و مجوز سرور و آزمون هم‌زمانی برای چیدمان و اتوماسیون؛ سپس پیاده‌سازی سازگار چندکلاینتی. تصویری که کاربر پیوست کرد در دسترس نبود؛ خود کاربر بخش را جدول دیتابیس مشخص کرد.

## وب — اعداد فارسی، تاریخچه، آیکون و نظرات (۲۰۲۶-۱۲-۰۵)

- سلول عدد دیتابیس ارقام فارسی و عربی، جداکنندهٔ هزارگان و ممیز فارسی را قبل از ذخیره به رشتهٔ عددی سازگار تبدیل می‌کند؛ برای زبان فارسی رقم نمایش بدون تبدیل شناور فارسی می‌شود. رنگ فوکوس ویرایشگر عدد با پس‌زمینه مشخص است و حلقهٔ رنگی حذف شد. نام پیش‌فرض ویژگی تازه در Grid و جزئیات فارسی است؛ تغییر نوع نام پیش‌فرض تازه را محلی می‌کند و نام سفارشی را حفظ می‌کند. عنوان و راهنمای Rollup فارسی افزوده شد؛ داده و نام ستون‌های موجود ترجمه یا بازنویسی نمی‌شوند.
- پنجرهٔ تاریخچه از لبه و فاصلهٔ منطقی برای نشانگرها استفاده می‌کند و در RTL فهرست سمت راست است. پنل نظرات RTL سمت چپ قرار می‌گیرد و محدودهٔ RowPeek و صفحهٔ شناور با آن هماهنگ شده است. انتخابگر رنگ آیکون شکل خود آیکون را با هر رنگ نمایش می‌دهد؛ نتیجهٔ بارگیری قدیمی نمی‌تواند رنگ انتخاب تازه را جایگزین کند.
- فایل‌های اصلی: `utils/persian-number.ts`، `NumberCell.tsx`، `NumberCellEditing.tsx`، `database-yjs/dispatch.ts`، `RowNewProperty.tsx`، `GridNewProperty.tsx`، `GridFieldMenu.tsx`، `PropertySelectTrigger.tsx`، `version-history/index.tsx`، `MainLayout.tsx`، `ViewModal.tsx`، `InlineCommentSidebar.tsx`، `IconItem.tsx` و `PageIcon.tsx`، ترجمه‌های fa/en و آزمون‌های مرتبط. ۱۱ suite و ۸۴ تست Jest، آزمون پوشش فارسی، ESLint هدفمند و build وب موفق؛ تست عدد ورودی دادهٔ واقعی Yjs را در حافظه بررسی می‌کند. نمونهٔ تاریخچهٔ RTL در Chrome for Testing ایزوله موقعیت فهرست و نشانگرها را تأیید کرد. workspace زنده، نمایش تیره، موبایل، ذخیرهٔ Cloud و صفحهٔ نظرات همراه با همهٔ drawerها در مرورگر بررسی نشده‌اند؛ type-check کل همچنان خطاهای قبلی فایل‌های دیگر دارد.
- باز: Timeline هنوز محور LTR دارد؛ چیدمان کامل و پایدار ردیف، تب‌های دلخواه و اتوماسیون امن سرور و نوع‌های جدید و بخش‌های پیشرفته Relation/Rollup/Formula در این بسته پیاده نشده‌اند. همهٔ ورودی‌های عددی تنظیمات نمودار و فیلتر نیز هنوز برای رقم فارسی بررسی نشده‌اند. گام بعد: اصلاح محور Timeline با آزمون هندسه و کشیدن در RTL و ادامهٔ قراردادهای ذخیره و سرور.


> سایت فروش هم‌بافت (`apps/website`): عنوان و توضیح صفحهٔ نخست، بخش معرفی و پیوندهای آن فارسی و RTL شدند؛ آزمون Cypress برای عرض‌های ۳۹۰/۱۲۸۰ اضافه شد. این مرحله تغییر نشانی برنامه، قیمت/پرداخت، یا استقرار مستقل نیست. بنرها و بخش‌های بعدی خانه، سربرگ/پاورقی، قیمت و دانلود، تصاویر، و تطبیق مقصدهای AppFlowy بالادست در صف‌اند.

## وب — جهت تغییر عرض ستون در RTL (۲۰۲۶-۱۲-۰۵)

- دستگیرهٔ سرستون Grid در لبهٔ پایان منطقی ستون قرار می‌گیرد؛ در راست‌به‌چپ روی لبهٔ چپ و در چپ‌به‌راست روی لبهٔ راست. جهت حرکت از جهت محاسبه‌شدهٔ خود دستگیره در آغاز هر کشیدن گرفته می‌شود، پس Grid توکار LTR داخل محیط RTL نیز درست است. کشیدن به بیرون ستون آن را بزرگ و کشیدن به داخل کوچک می‌کند؛ حداقل عرض و مجوز خواندنی حفظ می‌شوند و دکمهٔ غیر اصلی ماوس تغییر ایجاد نمی‌کند. Timeline به‌دلیل محور صریح LTR تغییر نکرد.
- فایل‌ها: `apps/web/src/components/database/components/grid/grid-column/ResizeHandle.tsx` و `useColumnResize.ts`، آزمون `__tests__/ColumnResize.rtl.test.tsx`. بررسی: ۱۶ تست Jest در دو suite جهت Grid و دستهٔ Timeline و هفت تست GridVirtualizer (با NODE_PATH به پکیج‌های موجود)، ESLint هدفمند و build وب موفق؛ در Chrome for Testing ایزوله، روی fixture واقعی React/Yjs کشیدن RTL به چپ عرض ۱۶۰ را به ۲۱۵ و کشیدن LTR به راست عرض ۱۶۰ را به ۲۰۰ رساند و هر دو در Yjs ثبت شدند. سرصفحه چسبان در همان مسیر مشترک است؛ workspace واقعی، ذخیرهٔ Cloud و تأثیر تغییر مجوز هنگام کشیدن هنوز جداگانه تست نشده‌اند. type-check کل همچنان خطاهای قبلی فایل‌های دیگر دارد.
- گام بعد: QA تعاملی با دادهٔ آزمایشی، لغو امن در زمان تغییر مجوز/Unmount و ادامهٔ موارد باز اتوماسیون، نوع‌های جدید و چیدمان ذخیره‌شوندهٔ ردیف؛ آن قابلیت‌ها در این اصلاح تکمیل نشده‌اند.


## وب — زبانه‌های موقت صفحهٔ ردیف (۲۰۲۶-۱۲-۰۵)

- در جزئیات ردیف، «نمای زبانه‌ای (موقت)» صفحه را به دو زبانهٔ محتوا و ویژگی‌ها تقسیم می‌کند؛ با بازگشت به نمای ساده، هر دو بخش نمایش داده می‌شوند. تغییر حالت محلی است و صریحاً ذخیره‌نشدن آن به کاربر گفته می‌شود. در RowPeek پیش از جابه‌جایی guardهای ویرایش فراخوانی می‌شوند؛ در صورت شکست، نمایش تغییر نمی‌کند. خود بخش‌ها برای نگهداری پیش‌نویس نصب می‌مانند. جهت فارسی و کنترل کیبورد در نظر گرفته شده‌اند.
- فایل‌ها: `apps/web/src/components/database/DatabaseRow.tsx`، `components/database-row/RowPageSections.tsx`، آزمون `RowPageSections.test.tsx` و ترجمه‌های `en.json`/`fa.json`. بررسی: ۴ suite و ۵۷ تست Jest (مرزهای ویرایشگر در آزمون‌های RowPeek mock شده‌اند)، ESLint هدفمند و آزمون پوشش فارسی و build وب موفق؛ در مرورگر ایزوله یک fixture فارسی، متن آمیخته را پس از جابه‌جایی زبانه‌ها نگه داشت. صفحهٔ واقعی با حساب واردشده، ذخیرهٔ هم‌زمان و موبایل بررسی نشده‌اند. type-check کل همچنان خطاهای قبلی فایل‌های دیگر دارد.
- **باز و پیاده‌نشده:** ساخت، تغییرنام، ترتیب و ذخیرهٔ تب‌های دلخواه و اعمال چیدمان به همهٔ ردیف‌ها. مدل native کلید `appflowy_row_page_layout_v1` را در extra نمای پیش‌فرض نگه می‌دارد؛ نوشتن امن وب به تعیین مالک اصلی، مجوز هر دو نما و CAS واقعی نیاز دارد و endpoint بررسی‌شده CAS را اعمال نمی‌کند. اتوماسیون پایدار سرور و همهٔ نوع‌های Status، Phone، Email، Button، ID، Place و قابلیت‌های پیشرفتهٔ Relation/Rollup/Formula نیز در این بسته پیاده نشده‌اند. گام بعد: قرارداد اتمیک و ACL سرور و آزمون هم‌زمانی، سپس ویرایشگر چیدمان ذخیره‌شونده و تکمیل هر نوع با سازگاری چندکلاینتی.


## وب — شروع هفتهٔ فارسی و بازبینی ردیف (۲۰۲۶-۱۲-۰۵)

- پیش‌فرض شروع هفته برای locale فارسی در تقویم، Timeline و انتخابگرهای تاریخ شنبه است؛ انتخاب معتبر ثبت‌شدهٔ حساب یا نمای دیتابیس مقدم می‌ماند و هیچ تنظیمی خودکار در داده ذخیره نمی‌شود. منوی نمای تقویم و حساب اکنون هر هفت روز را ارائه می‌کنند؛ تقویم‌هایی که قبلاً یکشنبه ذخیره کرده‌اند باید از تنظیمات همان نما به شنبه تغییر کنند.
- فایل‌ها: `apps/web/src/utils/week-start.ts`، `apps/web/src/i18n/useWeekStart.ts`، انتخابگرهای `database-yjs/context.ts` و `selector.ts`، `AccountAppPanel.tsx`، `CalendarLayoutSettings.tsx`، انتخابگر سلول تاریخ، فیلترهای تاریخ و فیلتر داشبورد. رگرسیون‌ها در `week-start.test.ts`، `useCalendarSharedLayout.test.tsx`، `CalendarLayoutSettings.weekStart.test.tsx` و `AccountAppPanel.password.test.tsx` هستند.
- بررسی: ۱۰ مجموعه و ۹۸ تست Jest مربوط به شروع هفته، نمای تقویم و RowPeek موفق؛ build وب و ESLint هدفمند موفق. type-check کامل به خطاهای قبلی List، template و Outline می‌رسد و در فایل‌های اصلاح‌شده خطایی گزارش نکرد. در RowPeek مجموعه‌های موجود shell، تغییر حالت، draft و جهت بررسی شدند؛ آزمون‌ها مرز ویرایشگر را mock می‌کنند و workspace واقعی یا همگام‌سازی سرور در این نوبت بررسی نشدند.
- وب‌سایت لوکال در ۸۰۰۴ از نسخهٔ `origin/main` در یک مسیر موقت اجرا شد؛ صفحهٔ اصلی، فهرست قالب‌ها و جزئیات Bug Tracker پاسخ ۲۰۰ دادند. فهرست از API عمومی AppFlowy تغذیه می‌شود و دکمهٔ استفاده از قالب به سایت اصلی AppFlowy اشاره می‌کند؛ کپی قالب به workspace لوکال اثبات نشده است. گام بعد: QA تعاملی با دادهٔ آزمایشی واقعی، آزمون انتخاب تاریخ/ذخیره و تصمیم‌گیری برای اتصال امن قالب‌ها به سرور محلی.


## وب — صندوق ورودی و تازه‌های نسخه (۲۰۲۶-۱۲-۰۵)

- ورودی اعلان بالای سایدبار با آیکون Inbox و پنل سمت محتوای صفحه در RTL/LTR به فهرست واقعی اعلان workspace متصل است. برگه‌های ورودی، خوانده‌نشده و بایگانی، بستن، بارگذاری مجدد و خطای شبکه حفظ شده‌اند. تغییر وضعیت و بایگانی فقط پس از موفقیت سرور تأیید می‌شوند؛ خطای خواندن با پیام و دکمهٔ تلاش دوباره نمایش داده می‌شود. نام نوع اعلان و تاریخ اعلان فارسی/جلالی هستند.
- دکمهٔ «تازه‌ترین‌ها» در پایین سایدبار، برای مهمان هم بدون فعال‌کردن عملیات workspace، سه تغییر واقعی همین نسخه را نشان می‌دهد. این فهرست دستی و بسته‌بندی‌شده با نسخه است؛ پنل انتشار/فید پویا و انتشار خودکار اطلاعیه برای کاربران ساخته نشده است.
- فایل‌ها: `apps/web/src/components/app/SidebarUpdates.tsx`، `SideBar.tsx`، `SideBarBottom.tsx`، `apps/web/src/components/notifications/NotificationBell.tsx`، `NotificationPanel.tsx`، `NotificationTab.tsx`، `NotificationItem.tsx`، `helpers.ts`، `useNotifications.ts`، ترجمه‌های `en.json` و `fa.json` و آزمون‌های `SidebarUpdates.test.tsx`، `NotificationBell.test.tsx`، `NotificationPanel.test.tsx`، `notificationLocale.test.ts` و `useNotifications.test.ts`.
- بررسی: ۷ suite و ۲۵ تست هدفمند؛ آزمون پوشش فارسی؛ ESLint هدفمند و build وب. مرورگر Chrome for Testing ایزوله روی fixture با اعلان ساختگی، عنوان فارسی و تاریخ جلالی را دید و عرض ۳۹۰ را بدون overflow افقی اندازه گرفت؛ سرویس واقعی، وضعیت خوانده/بایگانی در Cloud و حساب واردشده در این نوبت بررسی نشدند. بررسی type-check کل همچنان به خطاهای قبلی فایل‌های دیگر می‌رسد.
- **باز:** اتوماسیون کامل دیتابیس در وب پیاده نشده است؛ موتور native فعلی محلی و محدود است و API مجاز، ثبت اجرای پایدار، زمان‌بندی، مجوز، تکرار امن، audit و اتصال وب لازم‌اند. همهٔ انواع و قابلیت‌های Notion نیز پیاده نشده‌اند؛ نوع‌هایی مانند Status مستقل، Phone، Email، Button، ID و Place نیازمند طراحی مدل مشترک و سازگاری native/Cloud هستند. برای Relation، Rollup و Formula هم باید قابلیت‌ها و آزمون‌های واقعی جداگانه تکمیل شوند. گام بعد: قرارداد مجوز و اجرای سرور برای automation و فهرست دقیق قابلیت‌های هر نوع داده، بدون ارائهٔ رابط ساختگی.


> W01.08: اندازهٔ کوچک/متوسط/بزرگ در گالری مستقل وب و منوی آن، در نبود انتخاب معتبر وب، از `card_size` همان نمای نصبی خوانده می‌شود. انتخاب صریح «متوسط» هم بر تنظیم نصبی مقدم است؛ مقدار نامعتبر انتخاب وب محسوب نمی‌شود و چیزی خودکار ذخیره نمی‌شود. کاور، پیش‌نمایش و سایر نماها دست‌نخورده‌اند. آزمون در `Gallery.test.tsx`، `gallery-selector.test.tsx` و `GalleryLayoutSettings.test.tsx`؛ مرورگر و Cloud بازند.

> W01.08: بازکردن کارت گالری مستقل وب حالت کنار/وسط/تمام‌صفحهٔ ذخیره‌شده در نسخهٔ نصبی همان نما را می‌خواند؛ `side_peek` قدیمی هم پذیرفته می‌شود. تنظیم معتبر وب و مسیرهای فقط‌خواندنی/عمومی دست‌نخورده‌اند. تنظیم با این مسیر تغییر نمی‌کند. مسیر `Gallery` و `open-pages-in`؛ آزمون `Gallery.test.tsx` و `open-pages-in.test.ts`. بررسی Cloud و مرورگر واقعی باز است.

> W01.08: گالری مستقل وب فهرست فیلدهای قابل‌نمایش کارت را از metadata معتبر همان نمای نصبی می‌خواند. عنوان حفظ می‌شود و metadata نمی‌تواند فیلد پنهان یا فیلد گروه را آشکار کند. جست‌وجو، ترتیب بازکردن ردیف، پیش‌نمایش و کاور دست‌نخورده‌اند. انتشار عمومی، embed، داشبورد و تاریخچه از تنظیم native استفاده نمی‌کنند. مسیر: `Gallery` و `native-board-properties`؛ آزمون: `Gallery.test.tsx`. نوشتن تنظیم و آزمون Cloud/مرورگر واقعی بازند.

> W01.01/W01.06: برد زیرگروهیِ مستقل وب هم از همان مسیر ویرایش گروهی استفاده می‌کند. فقط کارت‌های واقعاً بارگذاری‌شده در گروه‌های باز قابل انتخاب‌اند؛ نسخه‌های تکراری یک ردیف، یک‌بار شمرده می‌شوند. بستن گروه، عوض‌کردن حالت برد، تغییر نما و پس‌گرفتن دسترسی، انتخاب نامعتبر را کنار می‌گذارد. بازکردن صفحه در حالت انتخاب موقتاً متوقف است؛ ویرایش تکی داخل کارت، جابه‌جایی، حذف گروهی و تست Cloud اضافه نشده‌اند. مسیر: `BoardSubgroupLayout`، `BoardBulkSelection`؛ رگرسیون: `BoardSubgroupLayout.test.tsx`.

> W01.01/W01.06: انتخاب چند کارت و ویرایش گروهی از مسیر موجود در برد معمولیِ مستقل وب. فقط ردیف‌های ستون‌های نمایش‌داده‌شده مجازند، کارت تکراری یک‌بار شمرده می‌شود و تغییر نما، گروه‌بندی و مجوز انتخاب قبلی را باطل می‌کند. در حالت انتخاب بخش کارت‌ها فقط خواندنی است تا کشیدن، ساختن و میان‌برهای تغییردهنده تداخل نکنند. برد زیرگروهی، حذف گروهی و آزمون Cloud بازند. مسیر: `Group`، `BoardBulkSelection` و `CardPrimitive`؛ رگرسیون در `Group.loading.test.tsx`.

> W01.01/W01.11: انتخاب چند تسک در Timeline مستقل وب، با ویرایش فیلدهای پشتیبانی‌شدهٔ Grid تا ۱۰۰۰ ردیف. شناسهٔ ردیف‌های تکراری بین گروه‌ها یکی حساب می‌شود و هدف‌های خارج از نمای فعلی، با جابه‌جایی نما یا پس‌گرفتن مجوز حذف می‌شوند. هنگام انتخاب، حرکت نوار، درج ردیف و اتصال وابستگی از ردیف متوقف‌اند. حذف گروهی و آزمون Cloud/مرورگر واقعی بازند. مسیر: `TimelineView`/`TimelineRow` و `DatabaseBulkSelection`؛ آزمون رگرسیون انتخاب/تغییر نما در `TimelineColumnResizeRendering.test.tsx`.

> W01.11: Timeline وب حالت بازشدن ردیف و فهرست فیلدهای نوار را از metadata معتبر همان نمای نسخهٔ نصبی می‌خواند. تنظیم وب و درخواست صریح در بازشدن مقدم‌اند؛ فهرست native فیلد پنهان را آشکار نمی‌کند و جدول کناری تغییر نکرده. مسیر ذخیره، نمای عمومی/تاریخچه/داشبورد و آزمون Cloud باز یا دست‌نخورده‌اند.

> W01.01/W01.10: تقویم مستقل دیتابیس در وب حالت انتخاب چند رویداد و ویرایش گروهی ستون‌ها دارد؛ بخش‌های رویداد چندروزه یک ردیف حساب می‌شوند. انتخاب با عوض‌شدن بازه یا نما، یا قطع مجوز پاک می‌شود. فقط مسیر و سقف ویرایش گروهی موجود استفاده شده؛ حذف گروهی، رویداد بدون تاریخ و آزمون هم‌زمانی Cloud بازند.

> W01.10: در نمای هفته/روز تقویم وب، رویداد ساعتی حداقل یک‌ساعته می‌تواند دو فیلد منتخب نسخهٔ نصبی (عدد، انتخاب‌ها یا تیک) را فقط برای خواندن نمایش دهد. عنوان و ساعت حفظ می‌شوند؛ فیلد پنهان، رویداد کوتاه/تمام‌روز و نمای ماه تغییری ندارند. ویرایش تنظیم و نمایش سایر نوع‌ها بازند.

> W01.10: تقویم مستقل دیتابیس در وب هنگام بازکردن صفحهٔ رویداد، حالت کنار/وسط/تمام‌صفحهٔ ذخیره‌شدهٔ نسخهٔ نصبی همان نما را می‌خواند. پیش‌نمایش و ویرایش معمول رویداد تغییری نکردند؛ وب و درخواست صریح مقدم‌اند و حالت عمومی، embed، تاریخچه، موبایل و داشبورد دست‌نخورده‌اند. نوشتن تنظیم و آزمون Cloud بازند.

> W01.06: نمای وب برد فهرست فیلدهای کارت نسخهٔ نصبی را فقط برای محدودکردن فیلدهای قابل‌نمایش همان نما می‌خواند. عنوان همیشه حفظ می‌شود؛ فهرست خالی فقط عنوان را باقی می‌گذارد و فیلد پنهان با metadata آشکار نمی‌شود. اندازهٔ کارت نیز از همان فهرست استفاده می‌کند. ویرایش و آزمون Cloud بازند.

> W01.06: وب حالت بازشدن کارت Board را از metadata معتبر نسخهٔ نصبی همان نما می‌خواند، چه برد معمولی و چه زیرگروه. تنظیم معتبر وب و درخواست صریح همچنان مقدم‌اند؛ تاریخچه، داشبورد و embed تغییر نکردند. هیچ تنظیمی روی سرور نوشته نمی‌شود؛ آزمون مرورگر و انتقال دوطرفه بازند.

> W01.06: در Grid مستقل وب، حالت ذخیره‌شدهٔ نسخهٔ نصبی برای بازشدن ردیف (کنار، وسط، تمام‌صفحه) از metadata نمای فعلی خوانده می‌شود. تنظیم معتبر وب و درخواست صریح مقدم‌اند؛ نمای دیگر، داشبورد، embed و تاریخچه تغییری ندارند. هیچ تنظیمی بازنویسی نمی‌شود. آزمون مرورگر و انتقال دوطرفه هنوز تأیید نشده‌اند.

> W01.01: دکمهٔ انتخاب همهٔ ردیف‌های نمایان Grid وب پیش از انتخاب دستی هم در دسترس است. مانند نسخهٔ نصبی، ویرایش گروهی ستون‌ها بالای ۱۰۰۰ ردیف اجرا نمی‌شود؛ هیچ انتخابی حذف نمی‌شود و سقف در مسیر نوشتن هم کنترل می‌شود. حذف گروهی تغییری نکرد؛ هم‌زمانی Cloud و Board بازند.

> W01.01: ویرایش گروهی لینک در جدول وب، نشانی کامل HTTP/HTTPS بدون اطلاعات ورود را می‌پذیرد؛ لینک نامعتبر چیزی را پاک نمی‌کند و پاک‌کردن صریح است. هیچ پیوندی باز نمی‌شود. ویرایش گروهی متن و Board و آزمون هم‌زمانی Cloud بازند.

> W01.01: ویرایش گروهی ستون عددی Grid وب اضافه شد: ارقام فارسی/عربی و ممیز فارسی به مقدار عددی تبدیل می‌شوند؛ رشتهٔ نامعتبر یا خارج از دامنه نوشته نمی‌شود و پاک‌کردن باید صریح باشد. آزمون عدد و دو ردیف به Web Native Parity CI اضافه شدند. URL/متن، هم‌زمانی Cloud و تعمیم به برد بازند.

> W01.01: در ویرایش گروهی جدول وب، افزودن یا برداشتن گزینه‌های Multi-select هم اضافه شد. ترکیب با مقدار همان سلول در تراکنش نوشتن انجام می‌شود، نه روی نسخه‌ای که هنگام بازکردن فرم دیده شده؛ گزینه‌های دیگر حفظ می‌شوند و برداشتن گزینهٔ غایب چیزی نمی‌نویسد. آزمون واقعی Yjs و رابط به CI اضافه شد. تضمین هم‌زمانی بین دستگاه‌ها/Cloud، سایر انواع فیلد و تعمیم به Board بازند.

> W01.01: برای Grid وب، عملیات جایگزینی چند گزینه یا پاک‌کردن صریح مقدار Multi-select در ردیف‌های انتخاب‌شده اضافه شد. از مسیر موجود سلول و گروه Undo استفاده می‌کند. انتخاب، نمای فعال، دسترسی جاری و معتبر بودن گزینه‌ها پیش از نوشتن هر سلول و پس از آماده‌شدن سند آن دوباره بررسی می‌شوند. افزودن/برداشتن گزینه بدون جایگزینی، سایر انواع فیلد، تعمیم به Board و بررسی چندکاربره/Cloud بازند.

> W01.03: کارت برد زیرگروه‌بندی‌شده کاور داخلی Asset و رنگ/گرادیانِ تعریف‌شده در تم را از metadata همان ردیف نمایش می‌دهد. کاور بیرونی/بارگذاری‌شده در این نما درخواستی ایجاد نمی‌کند. آزمون رندر کارت، کاور داخلی و نبود درخواست تصویر بیرونی را از طریق DOM بررسی می‌کند؛ QA مرورگر/Cloud هنوز باز است.

> W01.03: کارت زیرگروه Board وب ویژگی‌های قابل‌نمایش همان برد (مثل موعد و مسئول) را با renderer موجود نشان می‌دهد؛ عنوان تکرار نمی‌شود، گروه اصلی و فیلدهای پنهان حذف می‌شوند و دسترسی AI حفظ می‌شود. چک‌باکس در کارت زیرگروه فقط‌خواندنی می‌ماند. آزمون رندر و عدم ارسال تغییر به CI افزوده شد؛ کاور و QA مرورگر هنوز بازند.

> W01.03: نمای مستقل Board وب زیرگروه‌های افقی نسخهٔ نصبی را از ستون‌های مجاز فعلی نمایش می‌دهد؛ شمار هر ردیف افقی از کارت‌های یکتا است، کارت نامشخص جدا می‌ماند، بازکردن تسک از مسیر عادی انجام می‌شود و گذار محلی به برد معمولی برای ویرایش وجود دارد. بار اول حداکثر ۵۰ کارت نمایش داده می‌شود. تاریخچه و Dashboard بدون تغییرند. آزمون رندر با Yjs، شمار، جابه‌جایی زنده و صفحه‌بندی به CI اضافه شد. نوشتن تنظیمات، کشیدن در زیرگروه و QA مرورگر/Cloud بازند.

> W01.03: مدل نمای Board وب در `native-subgroups.ts` ردیف‌های ستون‌های قابل‌نمایش را به زیرگروه‌های افقی مشترک تقسیم می‌کند و کارت مشترک را در شمار هر زیرگروه یک بار می‌شمارد. آزمون `native-subgroups.test.ts` ترتیب و ستون پنهان، Multi-select و گروه‌های خالی/نامشخص را پوشش می‌دهد. این مرحله به رابط Board وصل نشده؛ گام بعد اتصال خواندنی بدون تغییر رفتار دسترسی یا کشیدن دوویژگی است.

> W01.03: زیرگروه‌های نمای فهرست و گالری وب به‌طور پیش‌فرض بازند و با دکمهٔ قابل استفاده از صفحه‌کلید، مستقل از زیرگروه‌های دیگر جمع و باز می‌شوند. وضعیت محلی است و در metadata ذخیره نمی‌شود؛ آزمون‌های List و Gallery جابه‌جایی زندهٔ ردیف و استقلال زیرگروه را می‌سنجند. تنظیم از وب، انتقال Board و آزمون مرورگر/Cloud بازند.

## همگام‌سازی تغییرات محلی native با main گیت‌هاب (۲۰۲۶-۱۲-۰۵)

- تغییرات ثبت‌نشدهٔ فیلتر تاریخ Formula و ثبت اتمیک ردیف‌های نیازمند sync در شاخهٔ مستقل ثبت و با main ادغام شد؛ سندهای دو سمت حفظ شدند. `flutter test --no-pub test/bloc_test/grid_test/filter/filter_entities_test.dart` با ۸ تست و `cargo test --locked -p collab-integrate --lib --features flowy-error/impl_from_tantivy,flowy-error/impl_from_collab_document,flowy-error/impl_from_collab_persistence,flowy-error/impl_from_collab_database pending_row_sync::tests -- --nocapture` با ۴ تست موفق (۱ تست fixture غیرفعال) اجرا شدند. `git diff --check` موفق.
- تست یکپارچهٔ ویرایشگر و آزمایش Cloud در این نوبت اجرا نشدند؛ کتابخانهٔ `.sandbox/libdart_ffi.dylib` موجود نیست. بازپخش و پاک‌کردن marker با ACK، worker، مجوز و بازیابی crash همچنان بازند؛ این ثبت به معنی آمادگی کامل sync نیست.


## P05.06/09 — ثبت اتمیک ردیف‌های نیازمند sync (۲۰۲۶-۱۲-۰۴)

- `collab-integrate/src/pending_row_sync.rs` و اتصال آن در `collab_builder.rs` برای Collab نوع `DatabaseRow` با provider ابری، update محلی و marker شامل user/workspace/row و نسل تصادفی تازه را در یک تراکنش RocksDB ثبت می‌کند. update با origin غیرمحلی مسیر قبلی disk plugin را می‌پیماید و marker جدید نمی‌سازد. markerها فعلاً حذف نمی‌شوند؛ `list_pending_rows` فقط فهرست محدود یک user/workspace را عرضه می‌کند و هنوز worker ندارد.
- چهار تست واقعی RocksDB در `pending_row_sync::tests` موفق‌اند: ماندگاری marker و update پس از reopen، جداسازی user/workspace و عدم علامت‌گذاری update غیرمحلی، rollback هر دو بخش در خطای تراکنش، خطای نوشتن بدون marker، و کران فهرست/UUID انتهایی. دستور: `cargo test --locked -p collab-integrate --lib --features flowy-error/impl_from_tantivy,flowy-error/impl_from_collab_document,flowy-error/impl_from_collab_persistence,flowy-error/impl_from_collab_database pending_row_sync::tests -- --nocapture`. تست پنجم opt-in `inspect_disposable_native_fixture` بعد از خروج تست نویسنده، marker ردیف همان fixture را در RocksDB واقعی خواند و موفق شد؛ متغیرهای آن `APPFLOWY_PENDING_FIXTURE=<fixture> APPFLOWY_PENDING_SESSION=<session> APPFLOWY_PENDING_UID=<uid>` و دستور بالا با فیلتر `inspect_disposable_native_fixture -- --ignored --nocapture` است. فقط fixture با حساب `example.invalid` و session فرزند مجاز است.
- `cargo build --locked -p dart-ffi` با هشدارهای قبلی موفق، dylib debug با ۴۰۲ هشدار linker به‌صورت دستی ساخته شد؛ تست زندهٔ `native_cloud_view_sync_test.dart` با `initRow` (`01:28 +1`) و reader مستقل (`00:01 +1`) موفق شدند. `rustfmt --check` فایل‌های جدید/تغییریافته و `git diff --check` موفق. build رسمی macOS یا آزمون قطع برق نیست.
- **محدودیت مهم:** این ثبت فقط updateهایی را پوشش می‌دهد که از plugin جدید برای ردیف ابری با origin محلی عبور کنند؛ ردیف‌های قبلاً تغییرکرده، بعضی مسیرهای ساخت/flush و انتقال local به Cloud نیازمند ممیزی/backfill هستند. API پلاگین خطای نوشتن را به فراخواننده برنمی‌گرداند؛ همانند مسیر قبلی خطا log می‌شود. در iterator وابستگی، خطای RocksDB ممکن است پایان فهرست تلقی شود؛ `has_more=false` اثبات کامل بودن نیست. بازپخش، pagination قابل ادامه، ACL/revoke، هم‌زمانی و حذف marker با ACK هم‌نسخه و بازیابی پس از crash هنوز پیاده نشده‌اند؛ markerها ممکن است حتی پس از sync موفق باقی بمانند. گام بعد: worker محدود و قابل‌تکرار با کنترل هویت/مجوز و بدون پاک‌کردن زودهنگام، سپس آزمون دو نشست بدون `initRow` و restart. P05 و سرویس تجاری بازند.

> پیشرفت انتقال native به وب (W01.03): در List وب، زیرگروه‌های نسخهٔ نصبی برای ردیف‌های صفحهٔ فعلی هر گروه قابل‌نمایش خوانده می‌شوند. وضعیت نامشخص جدا است، گروه خالی پیش از آخرین صفحه حذف نمی‌شود و تغییر سلول از Yjs به‌روز می‌شود. نمایش تاریخچه از تنظیم زنده استفاده نمی‌کند. تنظیم و جمع‌کردن مستقل زیرگروه در List، Board وب و آزمون مرورگر/Cloud بازند. آزمون List.test.tsx در Web Native Parity CI گنجانده شد.

## ادغام شاخهٔ ترجمهٔ فارسی (۲۰۲۶-۱۲-۰۴)

- شاخهٔ `codex/fa-json-localization` با main ادغام شد؛ تغییرات هم‌زمان گالری، تقویم و تایم‌لاین main حفظ و کلیدهای تکراری JSON حذف شدند. آزمون پوشش فارسی و متغیرها، ۴۱ تست تقویم و build وب پس از ادغام موفق‌اند. بررسی type-check کامل به خطاهای قبلی List و template می‌رسد و در فایل‌های تغییرکردهٔ تقویم خطایی نداشت. متن‌های افزوده‌شده عمدتاً ترجمهٔ ماشینی اولیه‌اند و بازبینی زبانی، متن‌های ثابت خارج از locale و QA واردشده باز هستند.
- فایل‌های ادغام: `apps/web/src/@types/translations/fa.json`، `apps/web/scripts/i18n/fa-translation-coverage.test.mjs`، `apps/web/package.json` و سندهای roadmap. کلید فقط‌فارسی `calendar.day` که در main وجود داشت به فهرست کلیدهای حفظ‌شدهٔ آزمون اضافه شد.


## وب — جاگیری ماه کامل تقویم (۲۰۲۶-۱۲-۰۴)

- ارتفاع هفته بر مبنای فضای واقعی قاب و تعداد ردیف‌های ماه تنظیم می‌شود؛ در سند بدون قاب ثابت ارتفاع هفته محدود است و دیگر با مانیتور بلند بزرگ نمی‌شود. کمینهٔ خوانایی و اسکرول برای قاب خیلی کوتاه حفظ شده و تعداد رویدادهای نمایان با ارتفاع تنظیم می‌شود. در تغییر ماه، تغییر اندازه و حالت هفته بازسنجی/پاک‌سازی انجام می‌شود.
- فایل‌ها: `apps/web/src/components/database/fullcalendar/CalendarContent.tsx`، `FullCalendar.styles.scss`، `hooks/useDynamicDayMaxEventRows.ts` و `hooks/__tests__/calendarMonthSizing.test.tsx`.
- بررسی: چهار suite و ۴۱ تست Jest؛ ESLint هدفمند و آزمون مرورگر ایزوله با FullCalendar واقعی و قاب ساختگی ۴۶۰ پیکسل: پنج هفته با ارتفاع ۷۲ و شش هفته با ارتفاع ۶۰، پایین آخرین خانه داخل قاب. فضاهای کاری واقعی، رویدادهای زیاد، drag، sticky toolbar و صفحه‌های بسیار کوتاه هنوز نیازمند QA تعاملی‌اند.


## وب — قابل‌دسترسی‌کردن ماه کامل در قاب محدود (۲۰۲۶-۱۲-۰۴)

- قاب تقویم در نمای تمام‌صفحه و قاب با ارتفاع ثابت قبلاً محتوای بلندتر را بدون اسکرول می‌برید؛ اکنون اسکرول عمودی همان قاب را ممکن می‌کند. در سند بدون ارتفاع ثابت و صفحهٔ منتشرشده، اسکرول بیرونی قبلی حفظ می‌شود. تشخیص اسکرول توسط hookهای تقویم به قاب جدید وصل است.
- فایل‌ها: `apps/web/src/components/database/fullcalendar/FullCalendar.tsx`، `__tests__/FullCalendar.focus.test.tsx` و `__tests__/calendar-custom-ranges.test.tsx`.
- بررسی: ۳۵ تست در دو suite، شامل تمام روزهای ۱۲ ماه سال ۱۴۰۵ و چهار نوع قاب؛ ESLint هدفمند، `git diff --check` و `vite build` موفق؛ build هشدارهای قبلی اندازهٔ chunk و Tailwind را دارد. Chrome for Testing ایزوله با FullCalendar واقعی و قاب ساختگی ۴۵۰ پیکسلی: ماه شش‌هفته‌ای ۴۲ خانه داشت؛ پیش از تغییر پایین آخرین خانه در ۶۲۲ و پایین قاب در ۴۵۰ بود، پس از اسکرول پایین خانه به ۴۲۹ رسید. این fixture فضای کاری واقعی و تعامل رویداد/drag را اثبات نمی‌کند؛ QA واردشده و بررسی sticky toolbar و اسکرول در سند، widget و هفته باز است.


## وب — صفحه‌های اخیر و ویرایش گروهی محدود (۲۰۲۶-۱۲-۰۴)

- سایدبار جست‌وجوی کادردار و فهرست حداکثر هشت صفحهٔ اخیر با دادهٔ واقعی workspace، آیکون صفحه، عنوان دوجهته و انتخاب صفحهٔ جاری دارد. بخش‌های موجود، مجوزها و درخت صفحات حفظ شده‌اند. این هنوز بازطراحی کامل مطابق تصویر Notion نیست؛ Home، رویدادها، Agents و جابه‌جایی workspace به پایین به‌عنوان قابلیت ساختگی اضافه نشده‌اند.
- نوار انتخاب Grid ویرایش گروهی فیلد تک‌انتخابی و checkbox، پاک‌کردن مقدار تک‌انتخابی، گروه مشترک history و گزارش شمار ردیف‌های ناموفق را ارائه می‌کند. نوشتن با dispatch واقعی، فقط در نمای قابل‌نوشتن و با بررسی نوع و گزینهٔ زنده انجام می‌شود؛ انتخاب پس از ویرایش حفظ می‌شود. در حال پردازش، عمل‌های نوار غیرفعال می‌شوند. نوشتن محلی چند ردیف اتمیک نیست و تأیید همگام‌سازی سرور جداگانه بررسی نشده است.
- فایل‌ها: `apps/web/src/components/app/SideBar.tsx`، `SidebarRecents.tsx`، `search/Search.tsx`، `apps/web/src/components/database/grid/GridBulkFields.tsx`، `GridRowSelection.tsx`، تست‌های `SidebarRecents.test.tsx`، `GridBulkFields.test.tsx`، `GridRowSelection.test.tsx` و ترجمه‌های `en.json` و `fa.json`.
- بررسی: سه suite و هشت تست Jest با شبیه‌سازی dispatch موفق، ESLint هدفمند و `git diff --check` موفق؛ `vite build` موفق با هشدارهای قبلی اندازهٔ chunk و Tailwind. `tsc --noEmit --project tsconfig.web.json` با خطاهای پیشین در List، template، Outline و SearchFilterControls ناموفق است و در فایل‌های تغییرکردهٔ این بسته خطایی گزارش نکرد. آزمون مرورگر واردشده، ذخیره و undo چند ردیف روی سرور و چندکاربره انجام نشده است. گام بعد: QA در workspace آزمایشی، پشتیبانی امن از تاریخ جلالی، متن، چندانتخابی، رابطه و فیلدهای دیگر و بازطراحی بقیهٔ سایدبار بر پایهٔ مسیرهای واقعاً موجود.


## ادغام نسخهٔ فارسی وب با main (۲۰۲۶-۱۲-۰۴)

- شاخهٔ `codex/web-fa-rtl` با main ادغام شد: تنظیم RTL، انتخاب ردیف، رنگ آیکون، تقویم و Full Width همراه با قابلیت‌های تازهٔ وابستگی تایم‌لاین، اسپرینت و تاریخ جلالی main نگه داشته شدند. رابط header و tooltip تایم‌لاین ترجمهٔ فارسی و ساعت ۱۲/۲۴ شاخهٔ main را حفظ می‌کند؛ geometry هر دو قرارداد locale و پارامتر قدیمی boolean را می‌پذیرد. جمعه و شنبه برای تقویم فارسی به‌عنوان روزهای آخر هفته در نظر گرفته شدند و تست متعارض قبلی متناسب با رفتار نسخهٔ وب به‌روز شد.
- تعارض‌ها: `apps/web/src/components/database/fullcalendar/CalendarContent.tsx`، `CustomToolbar.tsx`، `FullCalendar.tsx`، `StickyWeekHeader.tsx`، `hooks/useCalendarStickyWeekHeader.ts`، `apps/web/src/components/database/grid/Grid.tsx`، `apps/web/src/components/database/timeline/TimelineBar.tsx`، `TimelineView.tsx` و `scale/geometry.ts`. علاوه بر آن `timeline/scale/presets.ts`، `timeline/__tests__/geometry.test.ts`، `fullcalendar/utils/persianTimeGrid.ts` و `fullcalendar/__tests__/CustomToolbar.test.tsx` برای سازگاری اصلاح شدند.
- بررسی: ۱۰ مجموعه و ۸۴ تست از هر دو شاخه، سپس ۷ مجموعه و ۶۸ تست مجدد و دو مجموعه و ۳۱ تست پس از یکسان‌سازی آخر هفته موفق؛ ESLint هدفمند فایل‌های تعارض موفق. build موفق با هشدارهای chunk و Tailwind بود؛ آخرین اصلاح کمکی آخر هفته هنگام build انجام شد و پس از آن با Jest بازآزمایی شد. type-check کامل به خطاهای قبلی List/template/search/Outline می‌رسد و در فایل‌های تعارض خطایی نداشت. اتصال workspace و حذف گروهی از طریق سرور در این ادغام بررسی نشده؛ محدودیت‌های مستند بسته‌های قبلی برقرار است. گام بعد: QA تعاملی با دادهٔ آزمایشی و تکمیل ترجمه در شاخهٔ مستقل.

## وب — پیش‌فرض فارسی، RTL و هویت بصری دسکتاپ (۲۰۲۶-۱۲-۰۴)

### تقویم و تایم‌لاین فارسی و عملیات انتخاب ردیف (۲۰۲۶-۱۲-۰۴)

- جهت FullCalendar با جهت زبان یکی شد؛ جدول سرستون نیز همان جهت را می‌گیرد و اسکرول منفی RTL به transform معتبر تبدیل می‌شود. در تقویم فارسی جمعه و شنبه به‌عنوان تعطیل رنگ می‌گیرند. کلیدهای ماه و هفته و مقیاس تایم‌لاین فارسی شدند.
- موتور مختصات تایم‌لاین بر اسکرول مثبت و محور چپ‌به‌راست بنا شده بود و در ظرف RTL به سال‌های اشتباه یا محور خالی می‌رسید؛ ظرف محور اکنون به صراحت LTR است و عنوان ردیف جهت متن خودش را دارد. محور زمانی هنوز به‌طور کامل آینه‌ای RTL نشده است.
- انتخاب ردیف‌های نمایان و حذف گروهی با تأیید به انتخاب قبلی Grid اضافه شد؛ حذف فقط برای نماهای قابل‌نوشتن فعال است و خطای مستقیم dispatch نشان داده می‌شود. سرویس حذف موجود انتقال برخی سندهای ردیف به trash را ناهم‌زمان انجام می‌دهد و خطای سرور آن مسیر را فقط log می‌کند، بنابراین موفقیت کامل سرور اثبات نشده است. انتخاب بازه، ویرایش یا کپی گروهی هنوز باز است.
- فایل‌ها: `apps/web/src/@types/translations/en.json`، `apps/web/src/@types/translations/fa.json`، `apps/web/src/components/database/fullcalendar/CalendarContent.tsx`، `apps/web/src/components/database/fullcalendar/FullCalendar.styles.scss`، `apps/web/src/components/database/fullcalendar/StickyWeekHeader.tsx`، `apps/web/src/components/database/fullcalendar/__tests__/calendar-custom-ranges.test.tsx`، `apps/web/src/components/database/grid/GridRowSelection.tsx`، `apps/web/src/components/database/grid/__tests__/GridRowSelection.test.tsx`، `apps/web/src/components/database/timeline/TimelineSidebarRow.tsx`، `apps/web/src/components/database/timeline/TimelineView.tsx`، `doc/notion-execution-plan.fa.md`، `doc/notion-feature-parity-roadmap.fa.md`.
- بررسی: ۱۲ suite و ۸۴ تست، چهار suite دیگر و ۲۵ تست موفق؛ بازآزمایی سرستون و انتخاب گروهی موفق؛ ESLint هدفمند، `git diff --check` و `pnpm build` موفق (با هشدارهای قبلی اندازهٔ chunk و Tailwind). Chrome for Testing ایزوله، ستون‌های واقعی FullCalendar و سرستون RTL را هم‌تراز دید؛ آزمایش جداگانه اسکرول مثبت محور را در سند RTL تأیید کرد. type-check کامل به خطاهای قبلی List/template/search/Outline می‌رسد و در فایل‌های این اصلاح خطایی ندارد. workspace واقعی واردشده، دادهٔ سرور، drag رویداد و عملیات گروهی چندکاربره در مرورگر بررسی نشده‌اند؛ گام بعد QA واقعی و طراحی محور کاملاً RTL و عملیات گروهی بیشتر است.

### حفظ موقعیت دیتابیس هنگام تغییر عرض سند (۲۰۲۶-۱۲-۰۴)

- ناظر اندازه علاوه بر scroller، خود بلوک دیتابیس را نیز زیر نظر می‌گیرد؛ تغییر عرض بلوک هنگام روشن یا خاموش‌کردن Full Width فاصله‌های دو طرف را دوباره می‌سنجد، حتی اگر قاب بیرونی ثابت باشد.
- فایل‌ها: `apps/web/src/components/editor/components/blocks/database/hooks/useResizePositioning.ts`، `apps/web/src/components/editor/components/blocks/database/hooks/__tests__/useResizePositioning.test.tsx`، `doc/notion-execution-plan.fa.md`، `doc/notion-feature-parity-roadmap.fa.md`.
- بررسی: سه suite و ۱۴ تست Jest، ESLint هدفمند و `git diff --check` موفق. Chrome for Testing با پروفایل موقت هندسهٔ یک نمونهٔ مستقل را در هر دو جهت هنگام تغییر عرض ۵۰۰ به ۷۵۰ و بازگشت تأیید کرد؛ خود سند واردشده در workspace در مرورگر آزمایشی بررسی نشد. گام بعد: QA تعاملی در سند واقعی هنگام باز و بسته‌بودن سایدبار.

### رنگ آیکون، نمای کناری RTL و انتخاب ردیف (۲۰۲۶-۱۲-۰۴)

- انتخاب رنگ آیکون از قبل در یک پنجرهٔ ثانویه موجود بود؛ راهنمای فارسی/انگلیسی به انتخابگر اضافه شد و هر رنگ و گزینهٔ رنگ پیش‌فرض نام قابل‌دسترسی دارند. قالب ذخیرهٔ رنگ همان قالب قبلی است. نمای کناری ردیف در RTL از چپ ظاهر می‌شود، اندازه‌اش از لبهٔ مقابل با ماوس و صفحه‌کلید تغییر می‌کند و فضای سایدبار به سمت درست تخصیص می‌یابد.
- انتخاب چند ردیف با چک‌باکس در نمای Grid به همراه تعداد و لغو انتخاب افزوده شد؛ انتخاب محلی و موقت است، در widget نمایش داده نمی‌شود و پس از حذف یا خروج ردیف از projection پاک می‌شود. عملیات گروهی، انتخاب همه و انتخاب بازه هنوز پیاده نشده‌اند و این قابلیت معادل کامل Notion نیست.
- فایل‌ها: `apps/web/src/@types/translations/en.json`، `apps/web/src/@types/translations/fa.json`، `apps/web/src/components/_shared/icon-picker/IconItem.tsx`، `apps/web/src/components/_shared/icon-picker/IconPicker.tsx`، `apps/web/src/components/_shared/icon-picker/__tests__/IconItem.color.test.tsx`، `apps/web/src/components/app/MainLayout.tsx`، `apps/web/src/components/database/components/grid/grid-row/GridVirtualRow.tsx`، `apps/web/src/components/database/components/grid/grid-table/__tests__/GridVirtualizer.rerenders.test.tsx`، `apps/web/src/components/database/grid/Grid.tsx`، `apps/web/src/components/database/grid/GridProvider.tsx`، `apps/web/src/components/database/grid/GridRowSelection.tsx`، `apps/web/src/components/database/grid/__tests__/GridRowSelection.test.tsx`، `apps/web/src/components/database/row-peek/RowPeekLayout.tsx`، `apps/web/src/components/database/row-peek/row-peek.css`، `apps/web/src/components/database/row-peek/__tests__/RowPeek.test.tsx`، `doc/notion-execution-plan.fa.md`، `doc/notion-feature-parity-roadmap.fa.md`.
- بررسی: پنج suite و ۷۴ تست موفق، ESLint هدفمند بدون خطا. type-check کامل همچنان در فایل‌های قدیمی List/template/search/Outline خطا دارد؛ فایل‌های این اصلاح در خروجی خطا نداشتند. workspace واقعی با نشست واردشده و ذخیره/بازگشایی آیکون روی سرور بررسی نشده؛ گام بعد QA واقعی و طراحی عملیات گروهی با مجوز و تأیید مناسب است.

### اصلاح دکمهٔ «جدید» در RTL (۲۰۲۶-۱۲-۰۴)

- گوشه‌های دکمهٔ ساخت و منوی قالب به قاب مشترک منتقل شد و جداکننده از سمت شروع منطقی منو قرار می‌گیرد؛ در هر دو جهت دو عمل جدا و حالت فوکوس حفظ می‌شوند.
- فایل‌ها: `apps/web/src/components/database/components/template/DatabaseTemplateButton.tsx`، `apps/web/src/components/database/components/template/__tests__/DatabaseTemplateButton.variant.test.tsx`، `doc/notion-execution-plan.fa.md`، `doc/notion-feature-parity-roadmap.fa.md`.
- بررسی: دو مجموعه و ۳۶ تست Jest موفق؛ ESLint همان فایل ۱۰ خطای فاصله‌گذاری در خط‌های نامرتبط ۳۷۷ تا ۸۶۸ گزارش داد که پیش از این تغییر وجود داشتند. باز: مشاهدهٔ دکمه در workspace واردشده و تم‌های روشن و تیره.

### رفع خروج دیتابیس توکار از قاب در RTL (۲۰۲۶-۱۲-۰۴)

- تصویر کاربر نشان داد جدول توکار و نوار آن از سمت چپ صفحه بریده می‌شوند. قاب دیتابیس با عرض scroller در RTL از لبهٔ راست بلوک شروع می‌شود، اما جابه‌جایی قبلی بر پایهٔ لبهٔ چپ بود؛ اکنون از فاصلهٔ راست استفاده می‌شود و در LTR فاصلهٔ چپ حفظ شده است. سطح قدیمی و آبی‌رنگ سایدبار به توکن خنثی مشترک تم روشن/تیره وصل شد. این تغییر تطابق کامل رنگ‌های همهٔ حالت‌های Notion را اثبات نمی‌کند.
- فایل‌ها: `apps/web/src/components/editor/components/blocks/database/components/DatabaseContent.tsx`، `apps/web/src/components/editor/components/blocks/database/components/__tests__/DatabaseContent.test.tsx`، `apps/web/src/styles/global.css`، `doc/notion-execution-plan.fa.md`، `doc/notion-feature-parity-roadmap.fa.md`.
- بررسی‌ها: دو suite و ۶ تست Jest، ESLint هدفمند و `git diff --check` موفق. Chrome for Testing با پروفایل موقت هندسهٔ نمونهٔ مستقل با فاصله‌های نامتقارن را در هر دو جهت و عرض ۸۰۰ و ۵۰۰ پیکسل هم‌تراز نشان داد. این نمونه workspace زنده نیست؛ بررسی تعاملی با دادهٔ واقعی و ممیزی کامل رنگ‌های روشن/تیره باز است. فارسی‌سازی گسترده در چت جداگانه پیگیری می‌شود.

- وب اکنون با فارسی بالا می‌آید؛ `html lang/dir` با تغییر زبان هماهنگ می‌شود، چیدمان MUI جهت درست می‌گیرد و زبان ذخیره‌شدهٔ حساب همچنان بر پیش‌فرض اولویت دارد. فونت‌های Peyda نسخهٔ دسکتاپ در چهار وزن به وب اضافه شدند. رنگ‌های معنایی حالت روشن/تاریک از tokenهای دسکتاپ تولید می‌شوند و با متغیرهای قدیمی وب هم‌راستا هستند.
- بازبینی زندهٔ workspace در ۸۰۰۳ نشان داد transform بازشدن سایدبار در RTL هنوز مثبت بود: در viewport با عرض ۱۲۸۰، پوسته از x=۵۳۶ تا ۱۵۴۸ بیرون قاب می‌رفت و با سایدبار هم‌پوشانی داشت. تابع جهت‌محور در `MainLayout` و `PublishLayout` اکنون در RTL محتوا را به چپ و در LTR به راست می‌برد. پس از اصلاح، محتوای RTL در x=۰..۱۰۱۲ و سایدبار در x=۱۰۱۲..۱۲۸۰ نشست؛ عرض سند ۱۲۸۰ ماند و صفحه بریده نشد. در عرض ۳۹۰ نیز عرض سند و main هر دو ۳۹۰ ماندند. مرورگر `lang=fa`، `dir=rtl` و بارگذاری Peyda را تأیید کرد.
- فایل‌های اصلاح اخیر: `apps/web/src/components/app/MainLayout.tsx`، `apps/web/src/components/app/layout-direction.ts`، `apps/web/src/components/app/__tests__/layout-direction.test.ts`، `apps/web/src/components/app/__tests__/MainLayout.errorRecovery.test.tsx` و `apps/web/src/components/publish/PublishLayout.tsx`.
- بررسی‌ها: `pnpm exec jest src/components/app/__tests__/layout-direction.test.ts src/components/app/__tests__/MainLayout.errorRecovery.test.tsx --no-coverage --runInBand` (۵ تست موفق)، `pnpm build` (موفق)، ESLint هدفمند فایل‌های اجرایی (بدون خطا)، `git diff --check` و بازبینی مرورگر در `http://127.0.0.1:8003` موفق. `pnpm type-check` همچنان به خطاهای قبلی در `list-view-settings.ts`، `portable-markdown-export.ts`، `template/store.ts`، `OutlineItem.tsx`، `SearchFilterControls.tsx` و فایل‌های List می‌رسد؛ در فایل‌های این اصلاح خطای تازه‌ای گزارش نشد. گام بعد: بازبینی UX workspace در اندازه‌های مختلف و تکمیل locale فارسی.
- فایل‌های اصلی: `apps/web/index.html`، `src/i18n/config.ts`، `src/i18n/document-locale.ts`، `src/components/main/AppTheme.tsx`، `src/components/main/useAppLanguage.ts`، `src/components/login/Login.tsx`، ترجمه‌های `src/@types/translations/fa.json` و `en.json`، `src/styles/global.css`، tokenهای تولیدشدهٔ `src/styles/variables/desktop-parity.*.css`، فونت‌های `public/fonts/`، مولد `scripts/system-token/sync-desktop-theme.cjs` و تست‌های زبان/ورود.
- بررسی: سه suite هدفمند، ۲۷ تست موفق؛ `pnpm build` موفق؛ `pnpm theme:sync-desktop` موفق و ۲۲۹ token رنگی مشترک در هر حالت تولید کرد؛ `git diff --check` و ESLint بخش‌های اجرایی تغییرکرده موفق‌اند. ورود حساب آزمایشی موجود در preview با موفقیت به workspace رسید. مرورگر `lang=fa`، `dir=rtl` و فونت بارگذاری‌شدهٔ Peyda را تأیید کرد؛ حالت تیره هم RTL ماند و عرض ۳۹۰ پیکسل اسکرول افقی نداشت. در checkout جداگانهٔ preview، پراکسی محلی با `APPFLOWY_DEV_GOTRUE_PROXY_TARGET=http://127.0.0.1:18086` و `APPFLOWY_DEV_GOTRUE_PROXY_PREFIX=/gotrue` به backend موجود وصل شد؛ داده یا تنظیم backend تغییر نکرد و لینک وب‌سایت به پورت ۸۰۰۴ می‌رود. فایل مولد CJS در TSConfig lint پروژه نیست و تست locale با قاعدهٔ ignore همان پروژه نادیده گرفته می‌شود. `pnpm type-check` همچنان به خطاهای موجود در فایل‌های دیگر (از جمله list view، template/store و search/list labels) می‌رسد؛ پس type-check کامل سبز نیست.
- همهٔ ۴٬۹۳۵ برگ انگلیسی در `fa.json` مقدار فارسی دارند؛ ۱۲ برگ قدیمیِ فقط‌فارسی نگه داشته شد و در کد فعلی مصرفی برایشان پیدا نشد. ۳٬۸۵۴ رشتهٔ خالیِ قبلی ترجمهٔ ماشینی اولیه گرفتند و موارد حساس/جمع‌ها دستی اصلاح شدند. آزمون `node --test scripts/i18n/fa-translation-coverage.test.mjs` در `apps/web` پوشش کلیدها، ۱۲ کلید قدیمی، متغیرها، تگ‌های درون‌خطی و شکست‌خط‌ها را بررسی می‌کند و یک مورد موفق است؛ `git diff --check` نیز پاک است.
- **باز:** بازبینی زبانی کامل باقی است. اسکن منبع، رشته‌های انگلیسیِ hardcoded فراوانی در ماژول ارائه یافت؛ از جمله `PresentationStudio.tsx`، `SlideGenerationSetup.tsx`، `SlidesWorkflow.tsx`، `MindMapViewer.tsx` و `StyleSettings.tsx`، به‌علاوهٔ پیام خالی `FormSelectInput.tsx`. پیش‌نمایش ۸۰۰۳ دست‌نخورده ماند و QA بصری انجام نشد. گام بعد: انتقال این رشته‌ها به کلیدهای فارسی/انگلیسی و سپس QA فارسی/RTL و انگلیسی/LTR در پیش‌نمایش جداگانه.

### اصلاح نوشتن انگلیسی و نمایش جلالی (۲۰۲۶-۱۲-۰۴)

- بلوک متنی غیرخالی `dir=auto` می‌گیرد تا متن انگلیسی و آمیخته با فارسی ترتیب خواندن خودش را حفظ کند؛ پاراگراف خالی همچنان جهت ادیتور را به ارث می‌برد. تاریخ‌های نمایشی UI با locale فعال قالب‌بندی می‌شوند. تقویم ماه FullCalendar برای فارسی از view مستقل با بازهٔ واقعی ماه جلالی و شروع هفتهٔ تنظیم‌شده استفاده می‌کند؛ رفت‌وبرگشت ماه، timeline و عنوان گروه‌های تاریخ هم جلالی‌اند. تاریخ‌های ذخیره‌شده همچنان timestamp/Gregorian می‌مانند و معنای فرمول‌های تاریخ تغییر نکرده است.
- فایل‌های دقیق: `apps/web/src/@types/translations/en.json`, `apps/web/src/application/database-yjs/__tests__/group.test.ts`, `apps/web/src/application/database-yjs/cell.parse.ts`, `apps/web/src/application/database-yjs/chart-config/__tests__/date-labels.test.ts`, `apps/web/src/application/database-yjs/fields/date/utils.ts`, `apps/web/src/application/database-yjs/fields/text/rich-text.ts`, `apps/web/src/application/database-yjs/group.ts`, `apps/web/src/application/database-yjs/selector.ts`, `apps/web/src/application/slate-yjs/command/index.ts`, `apps/web/src/components/_shared/mobile-outline/MobileOutlineWithCover.tsx`, `apps/web/src/components/app/header/DocumentInfo.tsx`, `apps/web/src/components/app/publish-manage/PublishedPageItem.tsx`, `apps/web/src/components/app/search/RecentOverviews.tsx`, `apps/web/src/components/app/settings/AccountAppPanel.tsx`, `apps/web/src/components/app/settings/MembersPanel.tsx`, `apps/web/src/components/app/settings/billing/labels.ts`, `apps/web/src/components/app/settings/mcp/McpPanelParts.tsx`, `apps/web/src/components/app/settings/mcp/format.ts`, `apps/web/src/components/database/components/cell/date/DateTimeInput.tsx`, `apps/web/src/components/database/components/cell/date/__tests__/DateTimeInput.test.tsx`, `apps/web/src/components/database/components/database-row/comment/RowCommentItem.tsx`, `apps/web/src/components/database/components/filters/filter-menu/DateFilterValuePicker.tsx`, `apps/web/src/components/database/components/filters/overview/useFilterChipLabel.ts`, `apps/web/src/components/database/components/settings/CalendarLayoutSettings.tsx`, `apps/web/src/components/database/components/settings/TimelineLayoutSettings.tsx`, `apps/web/src/components/database/dashboard/global-filters/GlobalFilterContent.tsx`, `apps/web/src/components/database/dashboard/global-filters/global-filter.conditions.ts`, `apps/web/src/components/database/dashboard/global-filters/useGlobalFilterLabel.ts`, `apps/web/src/components/database/feed/FeedCard.tsx`, `apps/web/src/components/database/feed/FeedCommentSection.tsx`, `apps/web/src/components/database/feed/feed.utils.ts`, `apps/web/src/components/database/fullcalendar/AddButton.tsx`, `apps/web/src/components/database/fullcalendar/CalendarContent.tsx`, `apps/web/src/components/database/fullcalendar/CustomToolbar.tsx`, `apps/web/src/components/database/fullcalendar/FullCalendar.hooks.ts`, `apps/web/src/components/database/fullcalendar/FullCalendar.tsx`, `apps/web/src/components/database/fullcalendar/StickyWeekHeader.tsx`, `apps/web/src/components/database/fullcalendar/__tests__/calendar-custom-ranges.test.tsx`, `apps/web/src/components/database/fullcalendar/calendarNavigation.ts`, `apps/web/src/components/database/fullcalendar/event/MoreLinkPopoverContent.tsx`, `apps/web/src/components/database/fullcalendar/hooks/useCalendarHandlers.ts`, `apps/web/src/components/database/fullcalendar/hooks/useCalendarStickyWeekHeader.ts`, `apps/web/src/components/database/fullcalendar/hooks/useScrollNavigation.ts`, `apps/web/src/components/database/fullcalendar/utils/dayCellContent.tsx`, `apps/web/src/components/database/history/DatabaseHistoryModal.tsx`, `apps/web/src/components/database/history/__tests__/DatabaseHistoryModal.test.tsx`, `apps/web/src/components/database/timeline/TimelineBar.tsx`, `apps/web/src/components/database/timeline/TimelineView.tsx`, `apps/web/src/components/database/timeline/__tests__/geometry.test.ts`, `apps/web/src/components/database/timeline/scale/geometry.ts`, `apps/web/src/components/database/timeline/scale/presets.ts`, `apps/web/src/components/document/history/DocumentHistoryModal.tsx`, `apps/web/src/components/document/history/DocumentHistoryVersionList.tsx`, `apps/web/src/components/document/history/__tests__/DocumentHistoryVersionList.test.tsx`, `apps/web/src/components/editor/components/blocks/text/Text.tsx`, `apps/web/src/components/editor/components/blocks/text/__tests__/Text.direction.test.tsx`, `apps/web/src/components/editor/components/leaf/mention/MentionDate.tsx`, `apps/web/src/components/form/inputs/FormDateInput.tsx`, `apps/web/src/components/global-comment/GlobalComment.hooks.tsx`, `apps/web/src/components/inline-comment/InlineCommentSidebar.tsx`, `apps/web/src/components/notifications/NotificationItem.tsx`, `apps/web/src/components/presentation/AISlidesSharePanel.tsx`, `apps/web/src/components/quick-note/Note.tsx`, `apps/web/src/components/quick-note/NoteList.tsx`, `apps/web/src/components/quick-note/utils.ts`, `apps/web/src/components/ui/__tests__/calendar.jalali.test.tsx`, `apps/web/src/components/ui/__tests__/jalali-calendar.test.ts`, `apps/web/src/components/ui/calendar.tsx`, `apps/web/src/components/ui/jalali-calendar.ts`, `apps/web/src/i18n/__tests__/useAppLocale.test.tsx`, `apps/web/src/i18n/intl-locale.ts`, `apps/web/src/pages/TrashPage.tsx`, `apps/web/src/utils/__tests__/date-locale.test.ts`, `apps/web/src/utils/time.ts`, `doc/notion-execution-plan.fa.md`, `doc/notion-feature-parity-roadmap.fa.md`.
- بررسی‌ها: ۱۷ suite، ۳۵۳ آزمون موفق؛ ESLint هدفمند فایل‌های تغییرکرده، `pnpm error-catalog:check` و `pnpm build` موفق‌اند. build هشدارهای قبلی Tailwind/Browserslist/chunk و چرخهٔ import را دارد. `pnpm run type-check` همچنان به خطاهای از پیش موجود در `list-view-settings.ts`، `portable-markdown-export.ts`، `template/store.ts`، `OutlineItem.tsx`، `SearchFilterControls.tsx`، `ListLayoutSettings.tsx`، `ListRow.tsx` و `ListRowPreview.tsx` می‌رسد؛ پس type-check کامل سبز نیست و خطایی از فایل‌های این اصلاح باقی نمانده است. checkout پیش‌نمایش ۸۰۰۳ به نسخهٔ فعلی شاخه به‌روز شد و تغییر محلی `vite.config.ts` و فایل‌های `.playwright-cli` حفظ شدند. Chrome for Testing با پروفایل موقت جدا، مسیر workspace را با HTTP 200 تا صفحهٔ ورود فارسی دنبال کرد؛ `lang=fa`، `dir=rtl`، فونت Peyda، نبود overflow و نبود خطای صفحه تأیید شدند. workspace در این نشست وارد حساب نشد، پس تایپ و تقویم در مرورگر به‌صورت تعاملی مشاهده نشدند. گام بعد: QA تعاملی editor/calendar در نشست آزمایشی واردشده.

## P05.06/09 — تشخیص provider ابری بدون پلاگین ردیف (۲۰۲۶-۱۲-۰۴)

- `AppFlowyCollabBuilder::expects_cloud_plugin` نوع provider را مشخص می‌کند. در `DatabaseEditor::init_database_row` پس از finalize، اگر provider ابری باشد و CloudStorage plugin وجود نداشته باشد، ردیف به‌عنوان آماده cache نمی‌شود؛ نوشتن محلی اجازه دارد و مراجعهٔ بعدی دوباره برای اتصال تلاش می‌کند. provider محلی بدون plugin همچنان معتبر است. اگر قفل خواندن ردیف موقتاً گرفته نشود، حالت نامطمئن نیز cache نمی‌شود.
- تست‌های `row_initialization_tests` اکنون سه سناریوی خطا/retry، provider بدون plugin با اجازهٔ عملیات محلی و درخواست هم‌زمان/instance جایگزین را با callback کنترل‌شده می‌سنجند: `cargo test --locked -p flowy-database2 --lib --features flowy-error/impl_from_tantivy,flowy-error/impl_from_collab_document,flowy-error/impl_from_collab_persistence,flowy-error/impl_from_collab_database row_initialization_tests -- --nocapture`: سه موفق. تست callback کنترل‌شده به‌تنهایی provider واقعی بدون plugin یا retry پس از قطعی را اثبات نمی‌کند.
- `cargo build --locked -p dart-ffi` با هشدارهای قبلی موفق و dylib debug به‌صورت دستی با ۴۰۲ هشدار linker ساخته شد؛ تست زندهٔ سلول آفلاین با `initRow` (`01:27 +1`) و نشست reader مستقل (`00:01 +1`) موفق شدند. `git diff --check` موفق؛ build رسمی مک، خطای واقعی provider و restore/restart آزمایش نشدند.
- **باز:** این فقط مانع cacheشدن اتصال خالی است؛ بدون مراجعهٔ دوباره به ردیف، retry خودکار ندارد. صف پایدار ردیف بازنشده، ACK با نسخه، revoke/ACL، هم‌زمانی eviction و اثر تکرار `initialize` پس از provider خالی نیاز به طراحی و آزمون دارند. گام بعد: ذخیرهٔ اتمیک marker با update ردیف، بازیابی با هویت workspace و نگه‌داشتن marker تا تأیید هم‌نسخه؛ سپس آزمون بدون `initRow` و قطع طولانی. P05 و سرویس تجاری بازند.

## P05.06/09 — جلوگیری از ثبت آماده‌سازی ناموفق ردیف (۲۰۲۶-۱۲-۰۴)

- `DatabaseEditor::init_database_row` خطای `collab_builder.finalize` را پیش‌تر فقط log می‌کرد و همان ردیف را در cache آماده‌ها می‌گذاشت؛ اکنون خطا برمی‌گردد و نتیجهٔ ناموفق cache نمی‌شود تا تلاش بعدی ممکن باشد. آماده‌سازی هم‌زمان زیر mutex سری و reference cache فقط وقتی معتبر است که به همان instance ردیف اشاره کند. `update_row` پیش از نوشتن، آماده‌سازی را دوباره بررسی می‌کند.
- دو تست `row_initialization_tests` در `database_editor.rs` برای شکست و retry، تماس هم‌زمان و instance جایگزین موفق شدند: `cargo test --locked -p flowy-database2 --lib --features flowy-error/impl_from_tantivy,flowy-error/impl_from_collab_document,flowy-error/impl_from_collab_persistence,flowy-error/impl_from_collab_database row_initialization_tests -- --nocapture`. این تست‌ها callback کنترل‌شده دارند و شکست واقعی اتصال سرور را بازتولید نمی‌کنند.
- `cargo build --locked -p dart-ffi` موفق با هشدارهای قبلی؛ staticlib debug به dylib آزمایشی به‌صورت دستی لینک شد، با ۴۰۲ هشدار linker. تست واقعی `native_cloud_view_sync_test.dart` با dylib تازه، ردیف مقداردهی‌شده و سرور آزمایشی موفق (`01:27 +1`)؛ reader مستقل نیز موفق (`00:01 +1`). این build رسمی مک نیست. `git diff --check` موفق؛ `rustfmt --check` کل فایل به‌سبب قالب‌بندی موجود در بخش‌های دیگر شکست می‌خورد و تغییر قالب گسترده اعمال نشد.
- **باز:** این اصلاح صف پایدار ردیف‌های بازنشده را ایجاد نمی‌کند و آزمایش بدون `initRow` همچنان شاهد شکست قبلی است. `get_plugins` ممکن است بدون plugin خروجی خالی دهد ولی `finalize` موفق برگردد؛ تشخیص این حالت، race حذف plugin هنگام eviction، هزینهٔ قفل، کنترل مجوز و ACK هنوز بررسی نشده‌اند. قدم بعد: طراحی و آزمون صف پایدار برای همهٔ ردیف‌های تغییرکرده و retry با مجوز و اثبات ACK، سپس تست مثبت بدون `initRow`، restart و چند دیتابیس. P05 و آمادگی سرویس پولی بازند.

## P05.06/09 — آزمایش سلول دیتابیس آفلاین (۲۰۲۶-۱۲-۰۴)

- `native_cloud_view_sync_test.dart` در fixture ساختگی Grid، ستون متن و ردیف تازه می‌سازد، WebSocket را قطع و مقدار سلول را ویرایش می‌کند؛ مقدار پس از خروج و ورود مجدد محلی خوانده شد. پس از فراخوانی `initRow` برای ردیف نویسنده و بازماندن جدول برای ۳۰ ثانیه، `native_cloud_grid_reader_test.dart` در session و data directory مستقل با `initRow` همان ردیف، مقدار را از سرور آزمایشی 0.9.64 دریافت کرد. هر دو تست نهایی موفق (`01:29 +1` و `00:01 +1`) و `dart analyze` بدون مورد بود. dylib آزمایشی از build debug پیش از اصلاح سند commit `7ead74be7` است؛ build رسمی مک نیست.
- در دو اجرای کنترل‌شده که نویسنده پس از ورود، ردیف را `initRow` نکرد، مقدار محلی باقی ماند ولی نشست مستقل حتی پس از بازکردن جدول/ردیف و انتظار، سلول خالی خواند؛ ستون و ردیف در فهرست دیده می‌شدند. پس وابستگی ارسال ردیف بازنشده یک شکاف باز است. `DatabaseEditor::init_database_row` پلاگین sync ردیف را متصل می‌کند؛ تست علت دقیق یا تضمین ACK را ثابت نمی‌کند. برای تکرار حالت ردیف مقداردهی‌نشده، علاوه بر تنظیمات بخش قبل `APPFLOWY_NATIVE_CLOUD_SKIP_GRID_ROW_INIT=yes` بده؛ reader باید همچنان مقدار مورد انتظار را بررسی کند و در وضعیت فعلی ممکن است شکست بخورد.
- پس از تست نویسنده، مسیر `Grid probe` از خروجی را به `APPFLOWY_NATIVE_CLOUD_GRID_PROBE` بده و با بقیهٔ تنظیمات بخش قبل `flutter test --no-pub --concurrency=1 test/manual/native_cloud_grid_reader_test.dart --reporter expanded` را در checkout دارای binding اجرا کن. فقط حساب `example.invalid`، fixture دارای marker و سرور loopback مجازند؛ هیچ دادهٔ اصلی پاک نشد.
- قدم بعد: طراحی صف پایدار ردیف‌های تغییرکرده و ارسال آن‌ها بعد از ورود/اتصال بدون نیاز به بازشدن UI، حفظ مجوز و workspace و ACK، سپس تست مثبت دو نشست برای ردیف بازنشده، قطع طولانی، restart و چند ردیف/دیتابیس. P05، سازگاری سرور وب/مک و محصول تجاری بازند.

## P05.06/09 — حفظ سند محلی هنگام شکست بازکردن (۲۰۲۶-۱۲-۰۴)

- `flowy-document/src/manager.rs` دیگر در شاخهٔ خطای بازکردن سند، در پاسخ به `invalid_data` سند محلی را حذف نمی‌کند؛ خطا به فراخواننده برمی‌گردد تا دادهٔ قابل‌بازیابی یا ارسال‌نشده در storage باقی بماند. این تغییر ابزار تعمیر یا بازکردن خودکار سند خراب اضافه نمی‌کند.
- تست `invalid_local_document_is_preserved_when_open_fails` در `flowy-document/tests/document/document_test.rs` یک CRDT ساختگی دارای marker ولی فاقد ساختار لازم در RocksDB جدا ذخیره و تلاش بازکردن می‌کند؛ پس از خطا، وجود سند و خواندن marker از disk را تأیید می‌کند. در کد قبل نیز همین نمونه حفظ شد: خطای `NoRequiredData` در مسیر builder از `anyhow` به خطای داخلی تبدیل می‌شود، پس شرط حذف `invalid_data` را فعال نکرد. بنابراین آزمون، حذف پیشین را بازتولید نکرده و تضمین همهٔ خطاهای storage نیست.
- دستور `cargo test --locked -p flowy-document --test main --features flowy-error/impl_from_tantivy,flowy-error/impl_from_collab_document,flowy-error/impl_from_collab_persistence,flowy-error/impl_from_collab_database document::document_test:: -- --nocapture`: پنج تست موفق. `rustfmt --check` فایل تست و `git diff --check` موفق؛ build رسمی مک، احیای دادهٔ خراب و sync بعد از بازیابی اجرا نشده‌اند. قدم بعد: تست Database Collab آفلاین با دو نشست مستقل و بررسی بازیابی/خطای storage؛ P05 و سرویس تجاری بازند.

## P05.06/09 — آزمون محتوای سند آفلاین (۲۰۲۶-۱۲-۰۴)

- `native_cloud_view_sync_test.dart` در حساب ساختگی یک Document تازه می‌سازد، WebSocket proxy اختصاصی را قطع می‌کند و متن یک بلوک را ویرایش می‌کند. پس از خروج و ورود مجدد متن از همان data directory خوانده شد. آزمون `native_cloud_document_reader_test.dart` با session و data directory تازه و همان حساب، سند و متن را از Cloud آزمایشی خواند. هر دو اجرا موفق بودند؛ این اثبات یک ویرایش متن سند و یک نشست مستقل است، نه همهٔ عملیات و داده‌ها.
- تست اول با setup و دستور ثبت‌شده در بخش بعد اجرا شد (`00:58 +1: All tests passed`) و مسیر فایل `Document probe` را در خروجی می‌دهد. سپس با همان متغیرهای محیطی و با افزودن `APPFLOWY_NATIVE_CLOUD_DOCUMENT_PROBE=<مسیر خروجی Document probe>`، دستور `flutter test --no-pub --concurrency=1 test/manual/native_cloud_document_reader_test.dart --reporter expanded` در checkout جدا اجرا شد (`00:00 +1: All tests passed`). `dart analyze` هر دو فایل بدون مورد بود. dylib همان build debug پیشین است؛ بیلد رسمی macOS اجرا نشد.
- باز: آزمون محتوای Database و وضعیت ACK/قطع برق، conflict و مجوز؛ همچنین مسیر `DocumentManager::create_document_instance` در خطای `invalid_data` سند محلی را حذف می‌کند و پیش از اصلاح باید سناریوی خطا، بازیابی و سازگاری آن با sync بررسی شود. گام بعد: بازتولید ایمن این حذف روی دادهٔ ساختگی و جلوگیری از ازبین‌رفتن دادهٔ ارسال‌نشده، سپس تست Database با دو نشست مستقل. سرویس تجاری و P05 باز هستند.

## P05.06/09 — حفظ و همگام‌سازی ویرایش آفلاین پس از خروج (۲۰۲۶-۱۲-۰۴)

- آزمون پیش از اصلاح یک تغییر نام محلی را هنگام قطع WebSocket نشان می‌داد، اما پس از خروج و ورود دوباره مقدار قدیمی Cloud جای آن را می‌گرفت. علت این بود که ورود با وجود وجود Folder محلی، ساختار را فقط از snapshot سرور می‌ساخت.
- در `FolderInitDataSource::Cloud` اکنون اگر Folder محلی وجود داشته باشد، از RocksDB محلی باز می‌شود تا sync plugin تغییرهای محلی و Cloud را ادغام کند. اگر بازکردن دادهٔ محلی شکست بخورد، نشست از snapshot سرور بالا می‌آید اما رکورد محلی خودکار حذف نمی‌شود. آزمون واقعی با WebSocket مسدودشده، HTTP باز، تغییر نام ساختگی، خروج، ورود دوباره، بازیابی مقدار محلی و رسیدن همان مقدار به Cloud موفق شد.
- آزمون opt-in `frontend/appflowy_flutter/test/manual/native_cloud_view_sync_test.dart` با endpoint کنترل‌شدهٔ loopback در `native_cloud_socket_probe.cjs` این مسیر را پوشش می‌دهد. کلید کنترل ۲۵۶ بیتی در fixture خصوصی خارج از مخزن است؛ proxy فقط روی loopback و `/ws/v1` عمل می‌کند و headerها یا tokenها را log نمی‌کند. راه‌اندازیِ محیط جدا: فایل `.proxy-control-token` را در fixture با `install -m 600 /dev/null <fixture>/.proxy-control-token` بساز و با `openssl rand -hex 32 > <fixture>/.proxy-control-token` پر کن؛ سپس proxy را با `APPFLOWY_ALLOW_LOCAL_PROXY_TEST=yes APPFLOWY_ALLOW_LOCAL_PROXY_TEST_CONTROL=yes APPFLOWY_LOCAL_PROXY_TEST_CONTROL_FILE=<fixture>/.proxy-control-token node frontend/appflowy_flutter/test/manual/native_cloud_socket_probe.cjs 18084 http://127.0.0.1:18082` اجرا کن.
- بررسی‌ها: `cargo build --locked -p dart-ffi` موفق؛ staticlib debug با clang به dylib آزمایشی لینک شد (۴۰۲ هشدار linker دربارهٔ deployment target/unwind باقی بود؛ این build رسمی macOS نیست). `dart analyze test/manual/native_cloud_view_sync_test.dart`، `rustfmt --check flowy-folder/src/manager_init.rs`، `node --check frontend/appflowy_flutter/test/manual/native_cloud_socket_probe.cjs` و `git diff --check` موفق. Flutter integration در checkout جدا با `APPFLOWY_ALLOW_NATIVE_CLOUD_TEST=yes APPFLOWY_NATIVE_CLOUD_TEST_LOGOUT=yes APPFLOWY_NATIVE_CLOUD_URL=http://127.0.0.1:18084 APPFLOWY_NATIVE_CLOUD_FIXTURE=<fixture> APPFLOWY_NATIVE_CLOUD_LIBRARY=<debug-dylib> flutter test --no-pub --concurrency=1 test/manual/native_cloud_view_sync_test.dart --reporter expanded`، `00:39 +1: All tests passed`؛ اجرای پیش از اصلاح شکست رگرسیون را با برگشت مقدار Cloud بازتولید کرد. `rustfmt --check` کل `manager.rs` بخش‌های قالب‌بندی‌نشدهٔ خارج از این تغییر را نیز گزارش می‌کند؛ فایل به‌صورت گسترده format نشد.
- دامنهٔ اثبات فقط metadata نام یک Folder ساختگی روی Cloud آزمایشی 0.9.64 است؛ محتویات page/database، همهٔ Collabها، refresh هم‌زمان، خطای حذف token، ACL/CAS سرور و build رسمی/QA رابط مک پوشش داده نشدند. گام بعد: همین آزمون قطع/وصل و خروج را برای محتوای Page و Database Collab و ACK تغییرها اضافه کن؛ سپس مسیر Cloud سازگار با وب و مک را تعیین کن. P05 و آمادگی محصول پولی باز می‌مانند.

## P05.06/09 — بستن اتصال محلی هنگام خروج (۲۰۲۶-۱۲-۰۴)

- پیش از اصلاح، با حساب `example.invalid` و dylib debug قبلی، تست پس از موفقیت sync نام نما، `UserBackendService.signOut` را اجرا کرد؛ اتصال v1 تا پایان ۱۰ ثانیه باز ماند و آزمون شکست خورد. شمارش از طریق proxy مستقل فقط loopback روی 18083 انجام شد، بدون ثبت header یا token.
- `UserCloudServiceProvider.close_local_session` پس از خروج محلی provider فعلی را از cache کنار می‌گذارد و `AppFlowyCloudServer.close_local_session` تلاش‌های اتصال را لغو و WebSocket را می‌بندد. coordinator حالت بستهٔ دائمی دارد تا refresh دیرهنگام همان instance را زنده نکند؛ watcher اتصال دیگر Arc قوی را در سراسر انتظار نگه نمی‌دارد. ورود بعدی provider تازه می‌سازد. روی session سرور درخواست logout سراسری ارسال نمی‌شود تا بقیهٔ دستگاه‌ها خارج نشوند.
- پنج تست `af_cloud::reconnect::tests` با همان دستور featureهای ثبت‌شده در بخش بعد موفق شدند؛ از جمله close در میانهٔ اتصال و رد refresh دیرهنگام. `cargo build --locked -p dart-ffi` پس از رفع خطای اولیهٔ دسترسی به فیلد private موفق شد؛ لینک دستی dylib debug با ۴۰۲ هشدار deployment target/unwind موفق بود. `dart analyze`، `node --check`، Prettier، ESLint محدود و `git diff --check` موفق‌اند. Flutter test در checkout مجزا با dylib تازه و server جدا موفق شد: پس از sync، socket بسته و ۱۲ ثانیه بسته ماند؛ ورود مجدد socket تازه را باز کرد. پیش از اصلاح همین آزمون به‌دلیل socket باز شکست می‌خورد. یک socket v2 مستقلِ همان حساب در اجرای دیگر پس از خروج محلی همچنان باز بود و token نشست جدا در HTTP پاسخ 200/code 0 گرفت؛ این آزمون پوشش همهٔ دستگاه‌ها نیست.
- تست opt-in `frontend/appflowy_flutter/test/manual/native_cloud_view_sync_test.dart` با `APPFLOWY_NATIVE_CLOUD_TEST_LOGOUT=yes` این مراحل را انجام می‌دهد؛ `native_cloud_socket_probe.cjs` تنها با opt-in، آدرس 127.0.0.1 و پورت مجزا اجرا می‌شود. در ریشه: `APPFLOWY_ALLOW_LOCAL_PROXY_TEST=yes node frontend/appflowy_flutter/test/manual/native_cloud_socket_probe.cjs 18083 http://127.0.0.1:18082`؛ سپس در checkout دارای binding تولیدشده: `APPFLOWY_ALLOW_NATIVE_CLOUD_TEST=yes APPFLOWY_NATIVE_CLOUD_TEST_LOGOUT=yes APPFLOWY_NATIVE_CLOUD_URL=http://127.0.0.1:18083 APPFLOWY_NATIVE_CLOUD_FIXTURE=/Users/sepehr/Downloads/AppFlowy-test-cloud/legacy-isolated-633itw_n/second-fixture-9dp6saf6 APPFLOWY_NATIVE_CLOUD_LIBRARY=/tmp/appflowy-p05-logout-final-Rtog8W/libdart_ffi.dylib flutter test --no-pub --concurrency=1 test/manual/native_cloud_view_sync_test.dart --reporter expanded`. بدون opt-in و با مقصد غیرمحلی proxy رد شد.
- محدودیت‌ها: این فقط بستن connection محلی است؛ ابطال توکن در سرور، حذف قطعی token از حافظهٔ تمام referenceها، لغو HTTP در حال اجرا، خطای حذف token محلی، خروج هم‌زمان با ورود و تضمین ارسال تغییرات در صف پیش از خروج بررسی/رفع نشده‌اند. تست روی نام نمای همگام‌شده است، نه تغییر آفلاین یا همهٔ داده‌ها. build رسمی macOS، سرور سازگار با وب و مک، CAS/ACL و محصول پولی همچنان بازند؛ قدم بعد آزمون و طراحی حفظ تغییرات ارسال‌نشده هنگام خروج و refresh هم‌زمان، سپس حل سازگاری سرور است.

## P05.06/09 — لغو تلاش اتصال پس از نامعتبرشدن اعتبار (۲۰۲۶-۱۲-۰۴)

- کد قبلی هنگام `TokenState::Invalid` فقط `disconnect` می‌کرد، در حالی که این عملیات رویداد `Lost` می‌فرستد و مسیر قبلی می‌توانست تلاش تازه‌ای زمان‌بندی کند؛ زمان‌بندی منتظر یا `connect` در حال اجرا نیز با invalidation متوقف نمی‌شد. `af_cloud/reconnect.rs` وضعیت اعتبار و نسل تلاش را زیر mutex نگه می‌دارد، تلاش قبلی را لغو و تغییر اتصال را با disconnect سری می‌کند. مسیر `Lost` به وجود token و فعال‌بودن sync نیاز دارد و درخواست تازه بعد از invalidation رد می‌شود. refresh معتبر اجازهٔ اتصال دوباره می‌دهد. این اصلاح به رویداد invalidation مربوط است؛ `AFCloudUserAuthServiceImpl.sign_out` فعلاً عمداً no-op است، بنابراین خروج عادی، ابطال session سمت سرور و refresh در حال اجرای SDK هنوز تأیید یا اصلاح نشده‌اند.
- آزمون `cargo test --locked -p flowy-server --lib --features flowy-error/impl_from_tantivy,flowy-error/impl_from_collab_document,flowy-error/impl_from_collab_persistence,flowy-error/impl_from_collab_database af_cloud::reconnect::tests:: -- --nocapture`: سه تست موفق برای لغو timer، رد تلاش بعد از invalidation، امکان اتصال پس از اعتبار جدید، لغو connection در حال انتظار پیش از disconnect و جایگزینی تلاش قدیمی. اجرای بدون featureهای فوق در این package به‌تنهایی به‌دلیل featureهای موجود `flowy-error` ابتدا با خطای conversion در `flowy-search-pub` و سپس انواع document/persistence/database شکست خورد. `rustfmt --check` و `git diff --check` موفق‌اند. این تست‌ها coordinator واقعی را با عملیات اتصال کنترل‌شده می‌سنجند؛ invalidation واقعی روی Cloud، sign-out و قطع شبکه را به‌تنهایی ثابت نمی‌کنند.
- بررسی زمان‌دار روی artifact قبلی: در یک اجرای ناموفق ۲۰ ثانیه‌ای، وضعیت پوشه تا پایان `syncing=true` بود؛ در اجراهای موفق اتصال پس از تأخیر و اتمام sync پس از حدود ۷ تا ۱۸ ثانیه رخ داد. دو اجرای دیگر با مهلت ۹۰ ثانیه موفق شدند؛ علت قطعی شکست‌های کوتاه و دوام واقعی پس از قطعی روشن نیست. تست دستی markerدار اکنون وضعیت sync و زمان را ثبت می‌کند و برای هر جهت ۹۰ ثانیه مهلت دارد؛ دریافت دیرهنگام نباید تأیید سرعت تلقی شود.
- `cargo build --locked -p dart-ffi` با هشدارهای قبلی unused/dead code موفق شد و staticlib debug تازه ساخت. این archive با `clang -dynamiclib -Wl,-force_load` و کتابخانه‌های macOS به dylib آزمایشی تبدیل شد؛ لینک ابتدا به‌دلیل نبود `-llzma` شکست خورد و با آن موفق شد، با ۴۰۲ هشدار از جمله deployment target متفاوت و unwind table. Flutter test در checkout مجزا با همین dylib جدید و سرور قدیمی 18082 موفق شد؛ نام نما از هسته به HTTP و برعکس رسید. این build اپ رسمی مک یا QA رابط نیست و test از fixture ساختگی استفاده کرد.
- فایل‌های این بسته: `frontend/rust-lib/flowy-server/src/af_cloud/reconnect.rs`، `server.rs`، `mod.rs`، `frontend/appflowy_flutter/test/manual/native_cloud_view_sync_test.dart` و اسناد P05. P05.06/09، CAS اتمیک و ACL چندکاربر، همگام‌سازی محتوای پایگاه داده، پایداری قطع/وصل، API وب و مجوز سرویس تجاری بازند. گام بعد: آزمون زندهٔ invalidation/refresh و خروج عادی با حساب ساختگی، مقایسه ACK و اتصال در شرایط قطعی، سپس رفع سازگاری سرور با وب و دسکتاپ.

## P05.06/09 — آزمون هستهٔ مک با سرور قدیمی جدا (۲۰۲۶-۱۲-۰۴)

- Docker project مستقل `appflowylegacytrial` با imageهای `appflowyinc/appflowy_cloud:0.9.64` و `appflowyinc/gotrue:0.9.64`، volumeهای جدید، شبکهٔ داخلی و درگاه loopback `127.0.0.1:18082` ساخته شد. خروجی به شبکهٔ خارجی از شبکهٔ سرویس بسته است؛ دو حساب ساختگی `example.invalid` استفاده شدند. سرویس‌ها/داده‌های قبلی تغییر نکردند. تطابق دقیق image با سورس آرشیوی بررسی نشده و این محیط صرفاً آزمایش است.
- هر دو handshake قدیمی `/ws/v1` و وب `/ws/v2/{workspace}/` پاسخ 101 با accept معتبر دادند. کتابخانهٔ Rust دسکتاپ که قبلاً از آرشیو release دستی لینک شده بود، وارد حساب شد و Grid آزمایشی را خواند. یک آزمون اولیه و سه اجرای آزمون ثبت‌شده، انتقال نام نما از هسته به خواندن HTTP و انتقال تغییر نام از HTTP به هسته را تأیید کردند؛ یکی از اجراهای موفق هنگام بازبودن socket وب v2 بود. دو اجرای دیگر پس از ۲۰ ثانیه نتوانستند تغییر نام هسته را در خواندن HTTP ببینند. پایداری، علت شکست، قطع/وصل، چند حساب هم‌زمان و همگام‌سازی محتوای پایگاه داده ثابت نشده‌اند؛ حدس تعارض دو پروتکل اثبات نشده است.
- تست opt-in `frontend/appflowy_flutter/test/manual/native_cloud_view_sync_test.dart` فقط URL با IP loopback، حساب `example.invalid`، fixture دارای شناسه و marker تصادفی و dylib صریح می‌پذیرد، marker را پیش از تغییر بررسی و data directory مجزا ایجاد می‌کند. بدون opt-in skip شد؛ marker نامعتبر قبل از تغییر نام رد شد. `dart analyze` بدون مورد بود. دستور آزمون: از `frontend/appflowy_flutter` و checkout دارای binding تولیدشده، `APPFLOWY_ALLOW_NATIVE_CLOUD_TEST=yes APPFLOWY_NATIVE_CLOUD_URL=http://127.0.0.1:18082 APPFLOWY_NATIVE_CLOUD_FIXTURE=/Users/sepehr/Downloads/AppFlowy-test-cloud/legacy-isolated-633itw_n/second-fixture-9dp6saf6 APPFLOWY_NATIVE_CLOUD_LIBRARY=/tmp/appflowy-ffi-link-rpR2rRrf/libdart_ffi.dylib flutter test --no-pub --concurrency=1 test/manual/native_cloud_view_sync_test.dart --reporter expanded`. یکی از اجراها با خطای `cloud receives native rename` شکست خورد؛ اجرای نهایی پس از افزودن نام تصادفی مستقل برای هر اجرا موفق شد. آزمون شکست متناوب را نمی‌پوشاند. کتابخانهٔ دستی build رسمی جدید نیست.
- وب فعلی در محیط آزمایشی موقت وارد شد ولی مسیرهای `/api/workspace/{workspace}/view/{view}` و `/api/sharing/...` در سرور قدیمی 404 دادند و صفحات sidebar بارگذاری نشدند. تنظیم CORS محدود به origin آزمایشی فقط در proxy همان محیط اصلاح شد؛ خود image قدیمی هنوز endpointها را ندارد. سیاست نسخهٔ وب در این checkout حداقل Cloud 0.18.10 را برای نسخهٔ 0.18.6 مشخص می‌کند. وب 8003 و سرویس‌های قبلی حفظ شدند؛ frontend موقت 8005 پس از آزمون بسته شد.
- گام بعد: تشخیص علت nondeterminism با رهگیری امن وضعیت socket/ACK و شناسهٔ دستگاه تست، آزمون پایدار با backend قابل تغییر و سازگار با هر دو کلاینت و ACL/CAS؛ سپس build رسمی و QA واقعی. سرور آرشیوی بدون پشتیبانی و مجوز imageها برای سرویس پولی تأیید نشده‌اند؛ P05.06/09 باز است.

## P05.06/09 — ناسازگاری اتصال دسکتاپ با Cloud آزمایشی (۲۰۲۶-۱۲-۰۴)

- در checkout موقت جدا، Flutter test با کتابخانهٔ Rust دستی لینک‌شده از آرشیو release قبلی و حساب مالک آزمایشی وارد شد و session محلی ساخت، اما نمای Grid در هسته پیدا نشد و آزمون پس از ۲۰ ثانیه شکست خورد. این آزمون، build رسمی یا اثبات عملکرد کل برنامهٔ مک نیست. گزارش هسته خطای احراز هویت WebSocket می‌داد؛ وابستگی `client-api` نسخهٔ `592f644` هر دو HTTP 401 و 404 را به همان پیام تبدیل می‌کند.
- آزمون مستقل روی Cloud تجاری آزمایشی `127.0.0.1:18081` با حساب و workspace ساختگی: handshake مطابق مسیر دسکتاپ `/ws/v1` پاسخ HTTP 404 داد؛ handshake وب `/ws/v2/{workspace}/` پاسخ HTTP 101 و accept معتبر داد. کد SDK پین‌شده پیام realtime را با bincode و وب با protobuf پردازش می‌کنند؛ تغییر رشتهٔ آدرس به‌تنهایی رفع سازگاری و sync نیست. نتیجه فقط دربارهٔ artifact و سرور آزمایش‌شده است.
- ابزار `apps/web/scripts/check-cloud-desktop-ws.mjs` تنها با opt-in، آدرس IP loopback و fixture نشانه‌گذاری‌شده اجرا می‌شود و بدون چاپ رمز یا token وضعیت دو handshake را گزارش می‌کند. دستور: `APPFLOWY_ALLOW_LOCAL_WS_TEST=yes node apps/web/scripts/check-cloud-desktop-ws.mjs http://127.0.0.1:18081 /Users/sepehr/Downloads/AppFlowy-test-cloud/guest-isolated-6elsa4p9`؛ نتیجهٔ فعلی exit 1 با 404/101 است. آزمون `node --test apps/web/scripts/check-cloud-desktop-ws.test.mjs` چهار مورد موفق برای opt-in/loopback، handshake معتبر، پاسخ 404 و رد marker متفاوت داشت و نبود token در خروجی بررسی شد؛ `node --check`، Prettier و ESLint محدود نیز موفق بودند. این ابزار فقط handshake را می‌سنجد؛ token در query پروتکل وب ممکن است در log سرور آزمایشی ثبت شود، پس نباید با حساب واقعی اجرا شود.
- گام بعد: انتخاب و بررسی نسخهٔ سازگار SDK دسکتاپ و Cloud با حفظ مدل داده و سازگاری نسخه‌ها، سپس اجرای همگام‌سازی واقعی دو کلاینت، قطع/وصل و revoke. CAS سمت سرور و مجوز تجاری نیز همچنان بازند؛ تا رفع و تأیید این موانع استفاده برای دادهٔ کاربران یا انتشار سرویس پولی تأیید نمی‌شود. P05.06/09 بسته نشده و build تازه انجام نشده است.

## P05.06/09 — مهمان واقعی و بازتولید حذف metadata در Cloud آزمایشی (۲۰۲۶-۱۲-۰۴)

- یک پروژهٔ Docker مستقل `appflowyguesttrial6el` روی localhost:18081 با volumeهای مستقل و شبکهٔ داخلی ساخته شد؛ صندوق SMTP محلی فقط گیرندهٔ `example.invalid` را می‌پذیرد و پیام‌ها را به بیرون ارسال نمی‌کند. سرویس آزمایشی قبلی و داده‌های آن دست‌نخورده‌اند. یک مالک و مهمان واقعی ساخته شدند و دعوت از طریق صندوق محلی پذیرفته شد.
- روی یک سند آزمایشی، مهمان read-only توانست سند را بخواند ولی نوشتن با کد `1012` رد شد؛ پس از ارتقا به editor، تغییر Yjs آزمایشی مهمان در خواندن بعدی مالک و تغییر مالک در خواندن بعدی مهمان دیده شد. پس از revoke، permission، خواندن و نوشتن تازهٔ مهمان با کد `1012` رد شدند. این آزمون HTTP و دو حساب است؛ WebSocket، UI، کلاینت مک، محاسبهٔ Formula/Rollup و داده‌های آفلاین را تأیید نمی‌کند.
- در Grid آزمایشی دوم، Formula metadata نوشته‌شده توسط مالک از مسیر shared view برای مهمان قابل خواندن بود. مهمان با نسخهٔ قدیمی `extra` نوشت؛ endpoint `PATCH /api/workspace/{workspace}/page-view/{view}` با وجود `If-Match` عمداً نامعتبر و `expected_extra`، پاسخ HTTP 200/code 0 داد و query تازهٔ مالک را حذف کرد. این بازتولید فقدان تضمین موردنیاز در endpoint آزمایش‌شده است؛ رفتار تمام مسیرهای دسکتاپ یا هر سرور دیگر را به‌تنهایی اثبات نمی‌کند.
- ابزار opt-in `apps/web/scripts/check-cloud-view-extra-cas.mjs` این وضعیت را فقط روی سرور loopback و view آزمایشی با نام و نشان تصادفی تأییدشده بررسی می‌کند. دستور اجرا از ریشه: `APPFLOWY_ALLOW_LOCAL_CAS_TEST=yes node apps/web/scripts/check-cloud-view-extra-cas.mjs http://127.0.0.1:18081 /Users/sepehr/Downloads/AppFlowy-test-cloud/guest-isolated-6elsa4p9`؛ عمداً با exit 1 پایان یافت: `owner query preserved: false; guest grouping applied: true`. `node --check`، Prettier و ESLint محدود `no-undef/no-unused-vars` موفق شدند؛ ESLint تنظیم‌شدهٔ پروژه فایل `.mjs` را در tsconfig نمی‌پذیرد و خطای parser داد. بدون opt-in، URL غیرمحلی و نشان نادرست، ابزار قبل از تغییر رد شد.
- CAS و ACL اتمیک برای metadata نما باید در backend مناسب و با قرارداد نسخه‌دار اجرا و با دو writer/revoke و کلاینت واقعی تأیید شود. کد backend تجاری فعال در این checkout در دسترس نیست؛ نتیجهٔ این نوبت رفع مشکل یا آماده‌بودن سرویس پولی نیست. P05.06 و P05.09 باز می‌مانند.

## P05.09 — اصلاح نمایش فیلتر تاریخ و محدودیت آزمون چندکاربره (۲۰۲۶-۱۲-۰۴)

- `grid/presentation/widgets/filter/choicechip/date.dart` برای نمایش ورودی تاریخ از `DateTimeFilter.canAttachContent` استفاده می‌کند. پیش‌تر شرط `DateEndIsNotEmpty` به‌اشتباه انتخاب‌گر تاریخ نشان می‌داد. `test/widget_test/date_filter_editor_content_test.dart` چهار شرط خالی/غیرخالی و دو شرط تاریخ‌دار را روی ویجت بررسی می‌کند: آزمون ابتدا خطای `DateEndIsNotEmpty` را بازتولید کرد و پس از اصلاح هر ۶ مورد موفق شد. `dart analyze` روی ویجت و تست بدون مورد بود. در checkout مجزا، همین شش تست به‌علاوهٔ تست موقت انتخاب ابتدا/انتها با کپی تغییرات محلی ثبت‌نشدهٔ کاربر ۷ مورد موفق بودند؛ تغییرات محلی و تست موقت وارد commit نشدند.
- آزمون ایجاد کاربر دوم در Cloud آزمایشی محلی: signup در GoTrue با auto-confirm انجام شد، ولی verify سرور با HTTP 200 و کد `1120` (`LicenseLimitHit`) و پیام محدودیت یک جایگاه کاربر رد شد؛ سرویس گزارش rollback داد. این فقط رد ایجاد کاربر مستقل دوم است، نه آزمون ACL یا sync مهمان. README توزیع محلی تا سه guest editor را ذکر می‌کند، ولی دعوت مهمان و تحویل ایمیل آزمایش نشدند. هیچ سرویس موجودی متوقف یا سهمیه دور زده نشد.
- فایل `SELF_HOST_LICENSE_AGREEMENT.md` توزیع تجاری محلی عبارت «Reselling license and custom client are not allowed» را دارد؛ کاربرد دقیق آن برای محصول تجاری و مجوز توزیع باید با صاحب مجوز بررسی شود. سرور فعلی صرفاً محیط آزمایشی است. P05.09 و CAS/ACL چنددستگاهی باز می‌مانند؛ گام بعد فراهم‌کردن مسیر مجاز مهمان آزمایشی یا backend مناسب و سپس آزمون revoke/sync است.

## P05.09 — بررسی مجوز نوشتن query و قفل نما (۲۰۲۶-۱۲-۰۴)

- `database_controller.dart` پیش از ذخیره/حذف فیلتر و مرتب‌سازی و تنظیم/بازوبسته‌کردن گروه محاسباتی، مجوز و قفل نمای واقعی را با `canWriteView` بازبینی می‌کند. callback مجوز جدید `ViewBackendService.updateViewExtra` پس از رسیدن عملیات به ابتدای صف همان view اجرا می‌شود تا تصمیم پیش از انتظار در صف گرفته نشود. عدم مجوز یا خطای بررسی، تغییر را متوقف می‌کند؛ پیام فارسی/انگلیسی در فایل‌های locale منبع و assets ثبت شد. کل گروه ترجمهٔ گروه‌بندی در منبع نیز ثبت شد تا با تولید دوبارهٔ فایل‌های زبان این برچسب‌ها از بین نروند. خطای ذخیرهٔ گروه در `grid_page.dart` به کاربر نمایش داده می‌شود.
- `computed_query_access_integration_test.dart` با backend Rust محلی، رد تغییرات query در نمای قفل‌شده و حفظ metadata، بازگشت توانایی ذخیره پس از بازکردن قفل و رقابت دو update با snapshot مشترک را بررسی می‌کند؛ فقط یک writer موفق و دیگری با `Conflict` رد شد. همچنین یک callback آزمایشی نشان می‌دهد مجوز عملیات صف‌شده پس از پایان عملیات پیشین بررسی می‌شود؛ این سناریوی شبیه‌سازی‌شده اثبات revoke واقعی Cloud نیست. اجرای سریالی این تست و سه تست controller قبلی: ۶ تست موفق؛ خطای `Conflict` مورد انتظار در log ظاهر شد.
- `dart analyze` روی view service، controller و تست بدون خطا/هشدار و با سه lint موجود info بود. تحلیل همراه `grid_page.dart` سه هشدار import بلااستفادهٔ قبلی و lintهای info موجود گزارش کرد؛ JSON هر دو locale در منبع و assets معتبر و پیام‌های جدید یکسان‌اند. backend تست از آرشیو release قبلی لینک شده و بیلد رسمی/QA بصری اجرا نشد. بررسی مجوز محلی و CAS هسته جای authorization اتمیک سرور، revoke واقعی یا sync دو دستگاه را نمی‌گیرد؛ P05.09 باز است و این موارد همچنان گام بعد هستند.

## P05.09 — جلوگیری از حذف تنظیمات در ذخیرهٔ هم‌زمان (۲۰۲۶-۱۲-۰۴)

- ذخیرهٔ هم‌زمان چند فیلتر یا sort قبلاً هر بار از فهرست محلی قدیمی استفاده می‌کرد؛ آزمون backend نشان داد فیلتر عددی هنگام ثبت هم‌زمان فیلتر تاریخ و sort از بین می‌رود. `database_controller.dart` اکنون تغییر را داخل قفل موجود `ViewBackendService.updateViewExtra` روی آخرین metadata ذخیره‌شده اعمال می‌کند و نتیجهٔ ذخیره‌شده را به controller برمی‌گرداند. ترتیب مجدد sort، مقدارهای جدید و sort تازه را حفظ می‌کند و sort حذف‌شده را با فهرست قدیمی برنمی‌گرداند. `computed_query_metadata.dart` خواندن همان metadata از map را اضافه می‌کند؛ قرارداد JSON تغییر نکرده است.
- تست `computed_filter_controller_integration_test.dart` ابتدا این race را بازتولید کرد و پس از اصلاح، ذخیرهٔ هم‌زمان، تغییر و بازچینی sort، افزودن/حذف هم‌زمان و بازگشایی نما را تأیید کرد. تست تازهٔ `computed_date_range_controller_integration_test.dart` شرط ابتدا/انتهای بازه، ذخیره و بازگشایی و تغییر ردیف وابسته را با backend محلی بررسی می‌کند. اجرای سریالی این دو تست، تست گروه‌بندی و دو فایل unit مربوط در مجموع ۱۴ تست موفق داشت؛ پس از افزودن سناریوی sort تازه، تست فیلتر جداگانه دوباره موفق شد. `dart analyze` روی چهار فایل بدون خطا/هشدار بود و شش lint موجود از نوع info در فایل‌های قدیمی گزارش کرد؛ `git diff --check` پاک است.
- backend آزمون از همان dylib لینک‌شده از آرشیو release موجود در checkout جدا استفاده کرد؛ بیلد رسمی جدید و sync بین دستگاه‌ها اجرا نشد. قفل و ترتیب این اصلاح در یک Dart isolate است؛ سازگاری چند client و CAS سمت سرور و مجوزها همچنان نیازمند آزمون‌اند. تغییرات محلی جداگانهٔ FilterEditor دست‌نخورده‌اند و وارد commit نشدند. P05.09 باز است؛ گام بعد آزمون مجوز و sync چندنشستی و سپس QA دسکتاپ با بیلد رسمی است.

## P05.09 — نتیجهٔ واقعی فیلترهای عدد و تاریخ Formula (۲۰۲۶-۱۲-۰۴)

- `test/bloc_test/grid_test/computed_filter_controller_integration_test.dart` با backend محلی و checkout مستقل، Formula عدد و تاریخ وابسته به Checkbox و دو ردیف متفاوت می‌سازد. فیلتر عددی، ترکیب AND با فیلتر تاریخی متناقض و سپس منطبق، ذخیره و بازگشایی نما، تغییر سلول وابسته، حذف فیلتر و بازگشت ردیف‌ها بررسی می‌شوند؛ این آزمون به تغییرات ثبت‌نشدهٔ FilterEditor وابسته نیست.
- `flutter test --no-pub --concurrency=1 test/bloc_test/grid_test/computed_filter_controller_integration_test.dart test/bloc_test/grid_test/computed_group_controller_integration_test.dart --reporter expanded`: هر دو تست موفق، بدون خطای lock در خروجی. `dart analyze` روی تست تازه بدون مورد بود. در اجرای اولیهٔ هم‌زمان هر دو تست با وجود خروجی موفق، خطای `RocksdbIOError ... LOCK: Resource temporarily unavailable` در `.sandbox` مشترک ثبت شد؛ از آن اجرا به‌عنوان تأیید استفاده نمی‌شود و تست‌های backend باید سریالی یا با data directory مستقل اجرا شوند.
- مانند گزارش بعدی، این آزمون از dylib ساخته‌شده با لینک آرشیو release موجود Rust در محیط جدا استفاده کرد، نه بیلد رسمی تازه. Date range/endpoints در Controller، UX و locale در UI، ACL و sync چندنشستی هنوز بازند؛ P05.09 کامل اعلام نمی‌شود. گام بعد آزمون Date range/endpoints روی دادهٔ واقعی و ارزیابی امن مجوز و sync است.

## P05.09 — آزمون یکپارچهٔ گروه‌بندی Formula در Grid (۲۰۲۶-۱۲-۰۴)

- `test/bloc_test/grid_test/computed_group_controller_integration_test.dart` با workspace و دیتابیس تست مستقل، سلول Checkbox، Formula وابسته به آن، مرتب‌سازی نزولی و دو گروه واقعی را می‌سازد. پس از ذخیره و بازکردن دوبارهٔ view، ترتیب، عضویت ردیف‌ها، شناسه و حالت بستهٔ گروه را بررسی می‌کند؛ سپس با تغییر سلول وابسته، انتقال ردیف و باقی‌ماندن حالت بسته را می‌سنجد. آزمون در checkout جدا با نسخهٔ ثبت‌شدهٔ کد موفق شد؛ `dart analyze` روی فایل جدید بدون مورد بود.
- تست موجودِ ثبت‌نشدهٔ `computed_filter_editor_integration_test.dart` نیز در همان محیط با کپی تغییرات محلی ثبت‌نشده موفق شد و ذخیره و بازگشایی metadata فیلترهای عدد/تاریخ و sort را پوشش داد. این تست و تغییرات همراه آن متعلق به checkout محلی‌اند و وارد این commit نشدند؛ نتیجه را نباید به کد ثبت‌شدهٔ بدون آن تغییرات تعمیم داد.
- برای تست‌ها `libdart_ffi.a` نسخهٔ release موجود با `clang -dynamiclib -Wl,-force_load` و کتابخانه‌های macOS به dylib جدا تبدیل شد؛ ساخت مرسوم `cargo make --profile test-macos-arm64 inner_build_test_backend` اجرا نشد و هسته از سورس مجدداً ساخته نشد. خروجی لینک دربارهٔ تفاوت deployment target برخی objectها هشدار داد، اما هر دو تست واقعاً با همان dylib و backend محلی اجرا شدند. داده و cache پروژهٔ اصلی تغییر نکردند. این شواهد sync چند کاربر، مجوز، همهٔ شرط‌های فیلتر یا UI واقعی را اثبات نمی‌کنند. P05.09 باز است؛ گام بعد آزمون نتیجهٔ فیلترهای عدد/تاریخ و خطاهای ACL و sync چندنشستی، سپس QA دسکتاپ با بیلد رسمی است.

## P05.09 — حفظ دقت گروه‌بندی عدد صحیح (۲۰۲۶-۱۲-۰۴)

- `computed_query_service.dart` دیگر عدد صحیحی را که در double دقیق نمایش داده نمی‌شود به double تبدیل نمی‌کند؛ قبلاً دو عدد متفاوت بزرگ ممکن بود به یک گروه ادغام شوند. برای اعداد قابل‌نمایش دقیق، شناسهٔ قبلی گروه حفظ شده است؛ گروهی که قبلاً بر اثر کاهش دقت ادغام شده بود ممکن است شناسهٔ تازه بگیرد.
- `computed_query_sort_group_regression_test.dart` ابتدا ادغام اشتباه را بازتولید کرد و پس از اصلاح، تفکیک عددهای بزرگ، یکسان‌بودن گروه ۲ و ۲٫۰ و حفظ دو شناسهٔ موجود را بررسی می‌کند. اجرای `flutter test --no-pub test/unit_test/computed_query_sort_group_regression_test.dart test/unit_test/computed_query_projection_test.dart --reporter expanded`: هر ۱۱ تست موفق؛ هشدار localization تست‌های موجود همچنان دیده شد. تحلیل Dart بدون خطا/هشدار بود و ۱۵ lint از نوع info در سرویس موجود است. بیلد اجرا نشد.
- اجرای تست یکپارچهٔ واقعی controller و بازگشایی view همچنان باز است. دستور تست مخزن در macOS به ساخت `libdart_ffi.dylib` با profile تست نیاز دارد؛ خروجی موجود `libdart_ffi.a` است و طبق `frontend/scripts/makefile/tests.toml` برای این تست قابل استفاده نیست. هنگام بررسی حدود ۵٫۴ GiB فضا باقی بود؛ ساخت debug پرحجم یا حذف cache بدون ارزیابی فضای کافی انجام نشد. قدم بعد فراهم‌کردن فضای کافی و اجرای تست‌های یکپارچه در محیط دادهٔ جدا، سپس بررسی sync و مجوز است.

## P05.09 — مرتب‌سازی پایدار Formula با خروجی ترکیبی (۲۰۲۶-۱۲-۰۴)

- یک Formula می‌تواند در ردیف‌های متفاوت عدد و متن برگرداند. مقایسهٔ قبلی با ترتیب عددی برای دو عدد و ترتیب متنی برای عدد/متن، چرخه‌ای مثل `2 < 10 < "11" < 2` می‌ساخت؛ در نتیجه مرتب‌سازی و ترتیب گروه‌ها به ترتیب اولیهٔ ردیف‌ها وابسته می‌شد. `computed_query_service.dart` اکنون ابتدا نوع مقدار را به‌ترتیب null، عدد، تاریخ، مقدار منطقی و سایر خروجی‌ها مرتب و سپس مقدارهای هم‌نوع را مقایسه می‌کند.
- `computed_query_sort_group_regression_test.dart` خروجی واقعی Formula با نوع ترکیبی را در هر شش ترتیب ورودی و دو جهت sort/group بررسی می‌کند؛ سناریوی مقدار خالی، عدد هم‌ارز، تاریخ/بازه و boolean نیز اضافه شد. پیش از اصلاح آزمون شکست می‌خورد؛ پس از اصلاح، این دو تست و هشت تست موجود projection موفق شدند. `dart analyze` روی سرویس و تست بدون خطا/هشدار بود و ۱۵ مورد info موجود در سرویس گزارش کرد؛ تحلیل تست به‌تنهایی پاک بود. بیلد برنامه اجرا نشد.
- این ترتیب صریح و پایدار برای Grid محلی است و مقایسهٔ دقیق آن با رفتار Notion، بازگشایی واقعی view با sort/group، سایر نماها و sync/Cloud را ثابت نمی‌کند. تغییرات ثبت‌نشدهٔ جداگانهٔ FilterEditor در checkout حفظ شدند و جزو این commit نیستند. P05.09 باز است؛ قدم بعد تکمیل و اجرای آزمون یکپارچهٔ FilterEditor/Controller، بازگشایی view و سنجش sort/group همراه داده و مجوز واقعی است.

## اجرای آزمایشی وب، وب‌سایت و Rollup (۲۰۲۶-۱۲-۰۴)

- نمونهٔ جداگانهٔ AppFlowy SelfHost Commercial با project و volume مستقل و اتصال محدود به localhost راه‌اندازی شد؛ وب مخزن روی ۸۰۰۳ و وب‌سایت مخزن روی ۸۰۰۴ اجرا می‌شوند. حساب آزمایشی محلی ساخته شد و زبان حساب روی فارسی تنظیم شد. فایل تنظیمات و اطلاعات ورود خارج از مخزن و با مجوز محدود نگهداری می‌شوند؛ هیچ دادهٔ اصلی یا سرویس موجودی بازنویسی نشده است.
- `Login.tsx` و `runtime-config-value.ts` برای لینک قابل‌تنظیم وب‌سایت و `apps/website/lib/web-application.ts` برای لینک قابل‌تنظیم برنامه تغییر کردند؛ مقدارهای پیش‌فرض انتشار قبلی حفظ شده‌اند. فرم ثبت‌نام، لینک ۸۰۰۳ به ۸۰۰۴ و دکمهٔ شروع ۸۰۰۴ به ۸۰۰۳ در مرورگر آزمایشی مجزا بررسی شدند.
- ورود با رمز و ساخت یک صفحهٔ فارسی از طریق رابط واقعی موفق بود. مرورگر مجزای دوم پس از ورود همان عنوان و متن را دریافت کرد. در Grid آزمایشی، Relation به دو ردیف وصل شد و Rollup از نوع Count all مقدار ۲ نشان داد؛ نشست مستقل دیگر نیز مقدار ۲ و دو رابطه را دریافت کرد. این فقط یک سناریوی وب است و تأیید Rollup دسکتاپ، همهٔ محاسبه‌ها، فیلترها یا همگام‌سازی چند دستگاه واقعی نیست.
- `Login.test.tsx`: دو تست موفق؛ ESLint سه فایل وب و typecheck وب‌سایت بدون خطا. typecheck کامل وب با خطاهای موجود در فایل‌های خارج از این تغییر، از جمله `list-view-settings.ts`، `OutlineItem.tsx` و `ListRow.tsx`، ناموفق بود. نسخهٔ وب هنوز ترجمه‌های ناقص و هشدارهای UI دارد. سرور فقط محلی است؛ دسترسی اینترنتی، بهره‌برداری تجاری، پشتیبان‌گیری و تمام معیارهای phase تأیید نشده‌اند. اشاره‌گر P05.09 همچنان باز است.

## بازبینی اولیهٔ رابط و اجرای وب — شاخهٔ Preview (۲۰۲۶-۱۲-۰۳)

- کارت به‌روزرسانی سایدبار به‌روزرسانی شد: رنگ از theme، عرض منعطف، دکمهٔ صفحه‌کلیدی و tooltip برای بستن اعلان. کلیدهای فارسی/انگلیسی قالب، محاسبه و اعلان به‌روزرسانی اضافه شدند. چهار تست ویجت در این نشست موفق شد؛ `dart analyze` روی ویجت و تست بدون مورد پایان یافت. بیلد برنامه اجرا نشد.
- تغییر `anchorParent` در `apps/web/src/components/editor/utils/insert-blocks-at-caret.ts` تعارض نام متغیر را برطرف می‌کند. یادداشت شاخه می‌گوید frontend وب روی پورت ۸۰۰۳ و صفحهٔ ورود مشاهده شده، اما backend/Cloud فعال نبوده؛ ورود، داده، workspace و Rollup وب تأییدشده نیستند.
- همان گزارش شاخه چهار شکست در `withPasted.test.ts` دارد؛ fixture به Yjs متصل نیست و guard paste آن را رد می‌کند. این تست‌ها برای ادامه با fixture متصل باز هستند. کارهای محلی Preview در `cloud_env.dart`، `main.dart` و تنظیمات macOS جدا هستند و در این ادغام وارد `main` نمی‌شوند.

## P05.08 — تشخیص محافظه‌کارانهٔ نوع Formula در Grid (۲۰۲۶-۱۲-۰۳)

- `FormulaExpressionEvaluator.inferType` نوع نتیجه را برای عملگرها، literalها، property reference، شاخه‌های `if/ifs` و توابع عددی/تاریخی شناخته‌شده تحلیل می‌کند. `FormulaQueryTypeResolver` وابستگی‌های Formula/Rollup را بازگشتی حل می‌کند؛ چرخه، property مفقود، نوع مبهم و نتیجهٔ غیر scalar را رد می‌کند. فقط Number و DateTime به Filter محلی Grid عرضه می‌شوند؛ سایر نماها و مدل Rust/Collab/web تغییر نکردند.
- فیلترهای Date Formula اکنون endpoint درست `FormulaDateRangeValue` را برای شرط‌های Starts/Ends می‌خوانند و خالی‌بودن end را از تاریخ تک‌نقطه‌ای تفکیک می‌کنند. metadata ذخیره‌شده و قرارداد wire تغییر نکردند.
- تست‌های `formula_query_type_resolver_test.dart` و `computed_query_projection_test.dart` اجرا شدند: ۱۲ تست موفق. در تست‌های projection هشدار موجود localization برای `databaseFormulaGraph.relatedSchemaChanged` دیده شد. `dart analyze` روی شش فایل بدون خطا/هشدار بود و ۳۵ مورد info (lintهای فایل‌های موجود) گزارش کرد. بیلد برنامه اجرا نشد.
- محدودیت: inference عمدی fail-closed است و syntax یا function پشتیبانی‌نشده را قابل فیلتر اعلام نمی‌کند. این برابری Formula 2.0، query وب/Rust/Cloud یا دیگر نماها را ثابت نمی‌کند؛ CAS چنددستگاهی Cloud نیز همچنان به backend فعال دسترس‌ناپذیر وابسته است. P05 و inventory ۳۲۶تایی کامل نیستند.
- قدم بعد P05.09: آزمون یکپارچهٔ مسیر FilterEditor/Controller برای Formula عددی و تاریخی، بازگشایی View و حفظ Filter؛ سپس بررسی Formula sort/group در Grid و ثبت محدودیت‌های باقی‌مانده.

## P05.07 — فیلتر عددی Rollup درصدی در Grid (۲۰۲۶-۱۲-۰۳)

- `DatabaseController.computedScalarQueryType` اکنون Rollup درصدی را عددی می‌شناسد؛ مسیر موجود ساخت Filter، `NumberFilter` می‌سازد. در query محلی، مقدار داخلی fraction حفظ می‌شود اما مقدار فیلتر با مقیاس نمایشی درصد تفسیر می‌شود؛ مثلاً ۵۰ معادل ۰٫۵ است. عنوان گروه نیز ۵۰٪ را نشان می‌دهد و sort همچنان بر ترتیب fraction کار می‌کند.
- تست `computed_query_projection_test.dart` مرز ۵۰٪ با ارقام فارسی، مقدارهای ۵۰/۷۵٪، گروه‌بندی درصدی و حذف مقدار خالی را پوشش می‌دهد. `flutter test --no-pub test/unit_test/computed_query_projection_test.dart`: هفت تست موفق؛ هشدار localization برای کلید `databaseFormulaGraph.relatedSchemaChanged` در سناریوهای موجودِ خطا ظاهر شد. `dart analyze` روی سه فایل خطای analyzer نداشت و ۳۰ lint از نوع info گزارش کرد؛ `git diff --check` پاک است. بیلد برنامه اجرا نشد.
- این تغییر فقط query محلی Grid است؛ Formula عددی/تاریخی همچنان type inference ندارد و Formula/ درصد در Collab/Rust یا سایر نماها native نشده‌اند. قدم بعد P05.08: بررسی و پیاده‌سازی inference محدود و fail-closed برای Formula عددی/تاریخی در query Grid؛ CAS سرور فعال همچنان به backend قابل‌دسترسی نیاز دارد.

## P05.06 — ممیزی امکان CAS در Cloud فعال (۲۰۲۶-۱۲-۰۳)

- مسیر sync کلاینت از `client-api` و `client-api-entity` در revision `592f644` مخزن `AppFlowy-Cloud` استفاده می‌کند (`frontend/rust-lib/Cargo.toml` و `flowy-server/src/af_cloud/server.rs`). پوشهٔ `services/cloud-legacy` در README خودش صریحاً آرشیوشده و خارج از مسیر ساخت/توزیع Cloud فعلی معرفی شده؛ README می‌گوید SaaS و self-host فعلی از کد تجاری بسته استفاده می‌کنند. بنابراین افزودن CAS به این پوشه، CAS سرور فعال را پیاده نمی‌کند.
- CAS موجود و چهار آزمون P05.05 فقط قفل محلی `FolderManager` را پوشش می‌دهند. در این مخزن endpoint یا کد قابل‌تغییر برای نوشتن اتمیک metadata در سرور فعال پیدا نشد؛ تست دو دستگاه/replica و رقابت ACL نیز قابل اجرا نیست. هیچ تغییر در مسیر Cloud legacy انجام نشد تا قابلیت ظاهری یا تضمین نادرست ساخته نشود.
- P05 همچنان باز و بدون ادعای parity سروری است. ادامهٔ CAS چنددستگاهی به مخزن/قرارداد API سرور فعال و محیط اجرای آن نیاز دارد؛ تا آن زمان این مورد یک محدودیت ثبت‌شده است و تست محلی مدرک atomicity Cloud محسوب نمی‌شود.

## P05.05 — آزمون رویداد CAS در backend محلی (۲۰۲۶-۱۲-۰۳)

- چهار آزمون یکپارچه در `frontend/rust-lib/event-integration-test/tests/folder/local_test/test.rs` از رویداد واقعی `UpdateViewExtraIfUnchanged` استفاده می‌کنند: snapshot برابر پذیرفته می‌شود، snapshot کهنه با `Conflict` رد می‌شود، در دو درخواست هم‌زمان دقیقاً یک درخواست برنده می‌شود و مقدار برنده حفظ می‌گردد؛ رویداد عادی `UpdateView` نیز precondition را نادیده نمی‌گیرد و رد می‌شود.
- موانع کامپایل مسیر تست در `flowy-storage/src/manager.rs`، `flowy-database2/src/entities/row_entities.rs`، `flowy-database2/src/services/database/database_editor.rs` و `flowy-folder/src/manager.rs` اصلاح شدند: import ماکرو/سلول، مقدار wire type، مصرف builder سلول‌ها و تبدیل شناسهٔ workspace. فرمان `cargo test -p event-integration-test --test main folder::local_test::test:: -- --nocapture` اجرا شد: ۱۷ موفق، صفر شکست. هشدارهای قبلی unused import و dead code باقی‌اند؛ `git diff --check` پاک است.
- این تست مسیر event و قفل محلی `FolderManager` را تأیید می‌کند، نه CAS میان دستگاه‌ها یا چند replica Cloud؛ کامنت backend هم این مرز را تصریح می‌کند. بیلد برنامه اجرا نشد و P05 باز است. ممیزی P05.06 تأیید کرد کد Cloud موجود در مخزن آرشیوی و خارج از مسیر استقرار فعلی است؛ CAS واقعی Cloud تا دسترسی به backend فعال و محیط چند replica باز می‌ماند.

## P05.04 — آزمون مسیر واقعی ذخیرهٔ Formula و Rollup (۲۰۲۶-۱۲-۰۳)

- ترتیب ذخیرهٔ محاسباتی در `ComputedDefinitionWriteCoordinator` از transport جدا شد و `RollupFieldService.writeComputedDefinition` همان مسیر تولید را با مجوزهای فعلی، صف نوشتن هر دیتابیس و CAS موجود `ViewBackendService.updateViewExtra` فراخوانی می‌کند. قرارداد metadata، شناسهٔ فیلدها و مدل ذخیره تغییر نکردند.
- شش تست از مسیر coordinator اضافه شد: ذخیره و نگه‌داری metadata نامرتبط، تغییر Relation پیش از CAS، لغو مجوز، تعارض نمای مرتبط، تغییر metadata هنگام بازاعتبارسنجی و تعارض دیرهنگام CAS بدون اعلام ذخیرهٔ موفق.
- مجموعهٔ هدفمند P05 با فایل‌های `computed_definition_write_coordinator_test.dart`، `related_computed_schema_test.dart`، `computed_dependency_integrity_test.dart`، `computed_relation_schema_test.dart`، `nested_rollup_read_test.dart` و `formula_editor_dialog_save_test.dart` موفق شد؛ پس از اصلاح قالب‌بندی نیز هر شش تست coordinator جداگانه موفق شدند. `dart analyze` روی coordinator، سرویس و تست بدون خطای analyzer پایان یافت؛ هشت مورد info قالب‌بندی در بخش‌های موجود `rollup_field_service.dart` باقی ماند. `git diff --check` موفق شد.
- فایل‌های کد: `frontend/appflowy_flutter/lib/plugins/database/application/formula/computed_definition_write_coordinator.dart`، `frontend/appflowy_flutter/lib/plugins/database/application/formula/rollup_field_service.dart` و `frontend/appflowy_flutter/test/unit_test/computed_definition_write_coordinator_test.dart`. هیچ بیلد برنامه‌ای انجام نشد. تست‌ها orchestration کلاینت و adapter CAS موجود را می‌پوشانند، نه atomicity بین Cloud/چند کاربر یا رقابت بین دستگاه‌ها؛ P05 همچنان باز است. قدم بعد: آزمون integration روی backend واقعی برای ACL و CAS هم‌زمان، سپس QA روی workspace چنددیتابیسی.

## P05 — بازاعتبارسنجی مقصد Rollup پیش از ذخیره

- مسیر خواندن مقصد فیزیکی در `RollupFieldService.loadRelatedPages` مقدار هر فیلد را بار دوم می‌خواند و نوع/مقدار و ترتیب آن را با خواندن نخست مقایسه می‌کند؛ سپس membership، دسترسی و schema دوباره بررسی می‌شوند. تغییر یا پاسخ ناقص نتیجه را رد می‌کند؛ این روش optimistic است و snapshot اتمیک یا تضمین بین دستگاه‌ها ایجاد نمی‌کند و هزینهٔ خواندن را بالا می‌برد. آزمون مقایسهٔ مقدار، فهرست و بازهٔ تاریخ در `computed_relation_schema_test.dart` افزوده شد؛ تست اجرایی مسیر کامل و عملکرد دیتابیس بزرگ باز است.
- `rollup_field_service.dart` پس از بازخوانی schema نماهای مرتبط و فیلد مبدأ، اعتبار Relation و مقصد Rollup را بار دیگر بررسی می‌کند؛ خطا مانع نوشتن می‌شود. این بررسی اتمیک با ذخیره نیست و تغییر پس از آن همچنان ممکن است؛ پشتیبانی سرور و تست هم‌زمانی باز است.
- دو آزمون در `nested_rollup_read_test.dart` برای لغو مجوز هنگام خواندن و هنگام تأیید نتیجه اضافه شد. اجرای قبلی با SDK موقت به دلیل منع ساخت socket روی 127.0.0.1 شکست خورد؛ اجرای مجدد با Flutter محلی موفق شد: `flutter test --no-pub test/unit_test/related_computed_schema_test.dart test/unit_test/computed_dependency_integrity_test.dart test/unit_test/computed_relation_schema_test.dart test/unit_test/nested_rollup_read_test.dart` — ۸۳ تست موفق. `dart analyze` روی `rollup_field_service.dart` و دو فایل تست، بدون خطای analyzer و با ۴۲ مورد info پایان یافت؛ `git diff --check` موفق است. فایل‌های این بسته: `frontend/appflowy_flutter/lib/plugins/database/application/formula/rollup_field_service.dart`، `frontend/appflowy_flutter/test/unit_test/computed_relation_schema_test.dart`، `frontend/appflowy_flutter/test/unit_test/nested_rollup_read_test.dart` و همین دو سند. تست اختصاصی write/CAS و QA چندکاربره هنوز لازم است؛ P05 تکمیل نشده است.

## P05.02/03 — رفع موانع بررسی و تأیید تست‌های هدفمند (۲۰۲۶-۱۲-۰۳)

- موانع کامپایل سراسری که مانع اجرای تست‌های P05 بودند اصلاح شدند: importها و انواع ناسازگار، سازنده‌ها و APIهای بسته‌های فعلی، و مسیرهای Flutter در چند بخش برنامه. رفتار حفظ دید تقویم نیز با قرارداد واقعی `InsertedRowPB.isHiddenInView` هماهنگ شد؛ ردیف مخفی از رویدادهای تقویم حذف می‌شود و خطای واکشی باعث حذف دادهٔ قبلی نمی‌شود. تست تلاش دوبارهٔ ذخیرهٔ Formula/Rollup همچنان پیش‌نویس را پس از خطا نگه می‌دارد.
- تست‌های اجراشده و نتیجه: `flutter test --no-pub test/widget_test/formula_editor_dialog_save_test.dart` (۱ تست موفق)، `flutter test --no-pub test/unit_test/computed_dependency_integrity_test.dart test/unit_test/nested_rollup_read_test.dart` (۳۷ تست موفق)، و `flutter test --no-pub test/unit_test/database/calendar_regression_test.dart` (۷ تست موفق). `dart analyze` روی ۴۹ فایل Dart: صفر خطای analyzer، ۲۳ warning و باقی موارد info (۴۶۳ مورد در مجموع). analyzer به‌خاطر warning/info با کد خروج غیرصفر تمام می‌شود. `git diff --check` موفق است.
- فایل‌های این بسته: `frontend/appflowy_flutter/lib/mobile/presentation/bottom_sheet/bottom_sheet_edit_link_widget.dart`، `frontend/appflowy_flutter/lib/mobile/presentation/notifications/widgets/slide_actions.dart`، `frontend/appflowy_flutter/lib/mobile/presentation/setting/self_host/self_host_bottom_sheet.dart`، `frontend/appflowy_flutter/lib/mobile/presentation/setting/self_host_setting_group.dart`، `frontend/appflowy_flutter/lib/mobile/presentation/setting/workspace/member_list.dart`، `frontend/appflowy_flutter/lib/plugins/ai_chat/application/local_agent_edit_target.dart`، `frontend/appflowy_flutter/lib/plugins/ai_chat/presentation/local_agent_runner_dialog.dart`، `frontend/appflowy_flutter/lib/plugins/database/calendar/application/calendar_bloc.dart`، `frontend/appflowy_flutter/lib/plugins/database/forms/presentation/database_form_dialog.dart`، `frontend/appflowy_flutter/lib/plugins/database/grid/application/filter/filter_editor_bloc.dart`، `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/chart_page.dart`، `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/gallery_page.dart`، `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/grid_page.dart`، `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/map_page.dart`، `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/timeline_page.dart`، `frontend/appflowy_flutter/lib/plugins/document/application/document_comment_repository.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/document_discussion_markers.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/actions/option/color_option_action.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/actions/option/turn_into_option_action.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/copy_and_paste/paste_from_block_link.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/desktop_toolbar/link/link_hover_menu.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/desktop_toolbar/link/link_replace_menu.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/file/file_block_component.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/image/multi_image_block_component/multi_image_menu.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/link_embed/link_embed_menu.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/link_preview/link_preview_menu.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/mention/mention_link_error_preview.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/mention/mention_link_preview.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/mermaid/mermaid_block_component.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/mobile_toolbar_v3/util.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/simple_table/simple_table_widgets/simple_table_background_menu.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/synced_block/synced_block_source_snapshot.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/template_button/template_button_block_component.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/toolbar_item/custom_text_align_toolbar_item.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/toolbar_item/custom_text_color_toolbar_item.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/toolbar_item/text_suggestions_toolbar_item.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/command_palette/command_palette.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/pages/settings_plan_comparison_dialog.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/pages/sites/domain/domain_settings_dialog.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/pages/sites/published_page/published_view_settings_dialog.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/settings_dialog.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/shared/document_color_setting_button.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/widgets/members/invitation/invite_member_by_email.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/widgets/members/invitation/m_invite_member_by_email.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/widgets/setting_appflowy_cloud.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/widgets/setting_cloud.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/settings/widgets/settings_menu.dart`، `frontend/appflowy_flutter/pubspec.lock`، `frontend/appflowy_flutter/test/unit_test/database/calendar_regression_test.dart` و `frontend/appflowy_flutter/test/widget_test/formula_editor_dialog_save_test.dart`.
- محدودیت و گام بعد: هیچ بیلد برنامه‌ای اجرا نشد؛ فضای خالی دستگاه حدود ۱ گیگابایت است. تست‌ها پوشش هدفمند محلی‌اند و رفتار واقعی هم‌زمانی Relation/ACL، workspace ابری، همگام‌سازی و اجرای UI روی پلتفرم‌ها را ثابت نمی‌کنند. P05 باز می‌ماند. گام بعد، آزمون مسیر write در linked views و تغییر هم‌زمان Relation/مجوز با fixtureهای سرویس، سپس QA محلی و Cloud در محیط دارای backend است.

## P05.02/03 — بازاعتبارسنجی ورودی مبدأ و ویرایشگر (ایجنت ۵، نوبت ششم، بستهٔ پنجم)

- Formula/Rollup cell پس از خواندن وابستگی‌ها Relation مبدأ را مجدداً می‌خواند و ترتیب/عضویت را مقایسه می‌کند؛ computed Query بعد از Relation read با revision و row identities snapshot تازهٔ Rust بررسی می‌شود. این خواندن اضافه هزینه دارد و snapshot اتمیک چنددیتابیس نیست. `NestedRollupRead` خطای ساختاری type option و بودجه را تفکیک می‌کند؛ picker از یک session محدود برای schemaهای مشترک استفاده می‌کند.
- ویرایشگر Rollup مقصد/Relation حذف‌شده یا aggregation نامعتبر را بی‌صدا جایگزین نمی‌کند؛ تغییر نام بعد از save موفق تعریف انجام می‌شود و خطای rename مستقل نمایش داده می‌شود. Formula picker نیز مقصد Rollup را با برچسب fa/en نمایش می‌دهد.
- ۵ تست جدید برای source revision/row identity، Relation order، type option، پاسخ ناقص و نوع خروجی؛ fixture قبلی projection با قرارداد تعداد مقدار/ردیف اصلاح شد. JSON/diff بررسی شدند؛ codegen/test/analyze/build اجرا نشده‌اند. مدل داده و CSV حفظ شدند. QA بعدی: UI واقعی سه دیتابیس محلی، تغییر هم‌زمان Relation/permissions، هزینهٔ re-read، Formula مقصد و snapshot/ACL سرور.

## P05.02/03 — جلوگیری از تعارض تعریف هنگام ذخیره (ایجنت ۵، نوبت ششم، بستهٔ چهارم)

- مسیر مشترک `RollupFieldService.writeComputedDefinition` برای Formula/Rollup، مجوز read/write، backing RichText غیر primary، تازگی تعریف مبدأ و همهٔ نماهای ثبت‌شده را قبل از تغییر بررسی می‌کند. `RelatedComputedSchema.applyViewUpdate` روی کپی عمیق draft تعارض بین نماها را پیش از CAS رد می‌کند؛ metadata نامرتبط حفظ می‌شود. `ComputedDefinitionWriteQueue` عملیات یک دیتابیس را در یک isolate سری می‌کند. CAS موجود `ViewBackendService.updateViewExtra` حفظ شده؛ بین دستگاه‌ها/دیتابیس‌ها تراکنش اتمیک نیست. اگر یکی از نماهای مبدأ قابل خواندن نباشد، save محافظه‌کارانه رد می‌شود.
- ۶ تست جدید برای حفظ metadata، رد draft متعارض/قدیمی/ناخوانا، serialization و آزادسازی queue پس از خطا نوشته شدند؛ test/analyze/build اجرا نشده‌اند. مدل داده و CSV تغییر نکرده‌اند. گام بعد: QA نوشتن در linked views و هم‌زمانی Cloud؛ نمایش خطای ذخیره و کنترل ورودی Relation مبدأ.

## P05.02/03 — اتصال رول‌آپ تودرتو به مسیر واقعی محلی (ایجنت ۵، نوبت ششم، بستهٔ سوم)

- `RollupFieldService` ارزیاب بازگشتی را به `loadRelatedPages` وصل می‌کند؛ Rollup cell، Formula Relation و computed Grid Query از همین مسیر مصرف می‌کنند. Property picker نوع منطقی را جدا از FieldPB نشان می‌دهد، مقصد Rollup معتبر را برچسب می‌زند و aggregation نامتناسب/چرخهٔ draft را هنگام انتخاب و save رد می‌کند. کنترل write guard قبل/بعد validation اضافه شد؛ فرمت ذخیره‌سازی و CSV حفظ شدند.
- ارزیاب تودرتو تنها با workspace type محلیِ user و workspace و شناسهٔ یکسان کاربر/فضای کاری فعال است؛ هر خواندن schema و سلول permission/identity را بررسی می‌کند. همهٔ وابستگی‌ها watch می‌شوند و re-read انجام می‌شود. Cloud تودرتو با خطای fa/en متوقف می‌شود؛ Formula به‌عنوان مقصد هنوز پشتیبانی نمی‌شود. سقف‌ها و تعارض metadata عمداً fail-closed هستند. این revalidation خوش‌بینانه است، نه snapshot اتمیک؛ Relation مبدأ از caller می‌آید و race هم‌زمان در چند دیتابیس هنوز تضمین سروری ندارد.
- بررسی ایستای diff، JSON و مسیر مصرف انجام شد؛ تولید binding event ۱۸۰، test/analyze/build و QA وب/موبایل/Cloud انجام نشده‌اند. برای QA: Flutter unit test فایل `nested_rollup_read_test.dart` و `computed_dependency_integrity_test.dart`، codegen معمول پروژه و سناریوی سه دیتابیس در workspace محلی؛ وضعیت P05 و CSV بدون تغییر.

## P05.02/03 — ارزیاب محدود رول‌آپ چنددیتابیس (ایجنت ۵، نوبت ششم، بستهٔ دوم)

- `NestedRollupRead` برنامهٔ read-only مبتنی بر (databaseId, fieldId) می‌سازد؛ چرخه حتی بدون ردیف، عمق ۱۲، سقف ۱۶ دیتابیس/۲۵۶ plan و ۴۰۹۶ سلول کنترل می‌شوند. نوع منطقی از aggregation می‌آید؛ Formula مقصد، Relation محاسباتی و backing ناسازگار رد می‌شوند. خواندن گروهی child IDs مشترک، aggregation مستقل هر parent و بررسی دوبارهٔ همهٔ سلول‌ها/تعریف‌ها در پایان پیاده شده است.
- ۱۲ تست روی ارزیاب و revalidation نوشته شد؛ این بسته هنوز به سرویس UI وصل نشده و به‌تنهایی قابلیت قابل‌استفاده اعلام نمی‌شود. build/test/analyze اجرا نشده‌اند؛ گام بعد: اتصال guarded محلی به `RollupFieldService` و selector، اعتبارسنجی draft cycle، حفظ مسیر Cloud قبلی. CSV و دادهٔ ذخیره‌شده بدون تغییر.

## P05.02/03 — قرارداد نوع خروجی محاسبه (ایجنت ۵، نوبت ششم، بستهٔ اول)

- `RollupAggregation.resultKind` نوع منطقی عدد، درصد، تاریخ، بازه و لیست را از backing RichText مستقل می‌کند؛ Query نوع scalar قبلی را از همین قرارداد می‌گیرد و رفتار درصد/لیست/بازه حفظ می‌شود. در numeric/date aggregation فقط null صریح خالی است؛ رشته/لیست خالیِ ناسازگار نیز خطا است. `RelatedComputedSchema` تعریف‌های immutable و conflict-checked همهٔ نماها را برای ارزیابی بعدی عرضه می‌کند.
- ۲ تست جدید و یک assertion برای immutable metadata افزوده شدند؛ test/analyze/build اجرا نشده‌اند. مدل ذخیره و CSV بدون تغییر. گام بعد: graph چنددیتابیس با type/permission/cycle و اتصال به خواندن واقعی محلی.

## P05.02/03 — مالکیت تعریف محاسباتی میان نماها (ایجنت ۵، نوبت پنجم)

- Rust `DatabaseEvent::GetDatabaseViewIds` با شمارهٔ آزاد ۱۸۰ و protobuf موجود `RepeatedDatabaseDescriptionPB`، شناسهٔ همهٔ نماهای ثبت‌شدهٔ دیتابیس را از workspace index می‌خواند؛ manager تعلق دوطرفه، وجود نمای ورودی، ID نامعتبر/تکراری و سقف ۶۴ را زیر یک read lock بررسی می‌کند. event قدیمی و schema داده تغییر نکرده‌اند. Dart dispatch طبق فرایند معمول پروژه باید از event map تولید شود؛ فایل تولیدشده commit نشده است.
- `RelatedComputedSchema` در مسیر واقعی `RollupFieldService.targetFieldsForRelation` و `loadRelatedPages` از تحلیل‌گر migration موجود برای بررسی پوشش کامل ثبت محلی، تعارض Formula/Rollup و union شناسه‌های computed استفاده می‌کند. backing RichText تعریف‌شده در نمای دیگر از مقصدهای فیزیکی حذف می‌شود. مجوز هر نما پیش از خواندن metadata و مجدداً پس از read کنترل می‌شود؛ metadata همهٔ نماها و schema مقصد قبل/بعد مقایسه و تمام نماهای ثبت‌شده watch می‌شوند. خطاهای fa/en برای index نامعتبر و تعارض تعریف افزوده شدند؛ هیچ تعریف/داده‌ای بازنویسی نشده است.
- این قرارداد محلی است؛ registry ممکن است در Cloud قدیمی یا ناقص باشد و ACL/snapshot اتمیک سرور نیست. همهٔ نماها باید قابل خواندن باشند؛ تعارض حتی در تعریف نامرتبط، تغییر metadata غیرمحاسباتی و مجموعهٔ بزرگ fail-closed هستند و هزینهٔ خواندن نیازمند QA است. Rollup تودرتو عمداً هنوز فعال نیست؛ پس از تثبیت قرارداد مالکیت و مجوز، ارزیاب بازگشتی محدود و snapshot مشترک لازم است.
- ۳ تست Rust و ۱۴ تست Dart نوشته شد؛ شش تست از مسیر واقعی خواندن metadata برای مجوز قبل/بعد، watch، تغییر index، پاسخ دیررس و هویت ناسازگار استفاده می‌کنند. بررسی ایستای diff و JSON انجام شد. codegen، test، analyze و build اجرا نشده‌اند؛ خروجی آمادهٔ اجرا یا parity وب/Cloud ادعا نمی‌شود. CSV ۳۲۶ قابلیت حفظ شده؛ وابستگی P04: شمارهٔ event و قرارداد snapshot/Query پیش از ادغام بررسی شوند.

## P05.02/03 — یکپارچگی مقدارهای نوع‌دار و snapshot محاسباتی (ایجنت ۵، نوبت چهارم)

- مسیر واقعی `rollup_field_service.dart` تعداد مقدارها را با تعداد ردیف‌های مرتبط تطبیق می‌دهد؛ عدد نامعتبر، مقدار غیرمتناهی، نوع ناسازگار و تاریخ نامعتبر به خطای ترجمه‌شده تبدیل می‌شوند نه نتیجهٔ ناقص. timestamp بومی Rust پیش از متن نمایش استفاده می‌شود تا زمان در صورت قالب date-only از بین نرود؛ ISO قدیمی قابل خواندن است.
- `editable_formula_cell.dart` از همان decoder عدد/تاریخ استفاده و خطای تبدیل را در سلول نشان می‌دهد. `formula_dependency_plan.dart` کلید غایب وابستگی را از null صریح جدا می‌کند؛ `computed_query_service.dart` فقط برای سلول غایب در ردیف کامل و schema شناخته‌شده مقدار خالی صریح می‌سازد. کلیدهای fa/en-US اضافه شدند.
- ۷ تست رگرسیون در `computed_dependency_integrity_test.dart` اضافه شد. بررسی ایستای anchor و JSON انجام شد؛ checkout محلی/Dart/Flutter در دسترس نیستند و test/analyze/build اجرا نشده‌اند. مدل metadata، دادهٔ سلول و CSV بدون تغییر؛ وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. Rollup تودرتوی بین دیتابیس‌ها همچنان رد می‌شود، زیرا تعریف canonical بین viewها و ACL/snapshot اتمیک فراهم نیست. قدم بعد: بررسی native view ownership و API خواندن snapshot مشترک، سپس QA روی Flutter. تغییر نوع/مجوز هم‌زمان در سرور همچنان نیازمند بررسی است.

## P05.02/03 — یکپارچگی projection و زمینهٔ خواندن Query (ایجنت ۵)

- `DatabaseController.requireCurrentComputedReadContext` دسترسی مبدأ، وجود view و metadata تازه را با تعریف‌های محاسباتی controller مقایسه می‌کند؛ تعریف stale/ناخوانا fail-closed است. مسیر Grid observed query قبل/بعد raw snapshot و محاسبه و مسیر loadRelatedPages قبل/بعد خواندن از آن استفاده می‌کنند. تغییر خارجی تعریف فعلاً نیاز به بازکردن مجدد view دارد؛ sync تعریف source/metadata و ACL اتمیک سرور باز است.
- `ComputedQueryService.indexRawRows` قبل از خواندن Relation عضویت و یکتایی candidate و row/cell را بررسی می‌کند. `projectRows` همان مسیر واقعی Filter/Sort/Group است و وجود تمام کلیدهای محاسباتی را حتی قبل از filter بررسی می‌کند؛ null صریح معتبر و نبود key خطاست. تعریف Rollup هنگام plan ثابت می‌شود، محاسبه sync شده و هر ۱۲۸ ردیف به event loop فرصت invalidation می‌دهد. ترتیب tie و شناسهٔ گروه قبلی حفظ شده. هیچ محاسبهٔ سروری ادعا نشده است.
- ۵ تست در `test/unit_test/computed_query_projection_test.dart` روی projection واقعی، شامل ۲۰۰۰ raw row / ۱۰۰۰ native candidate، فرمول عددی، فیلتر فارسی، ترتیب پایدار و گروه‌بندی، دادهٔ ناقص و duplicate نوشته شد؛ بدون محیط Flutter اجرا نشده و بنچمارک یا end-to-end اعلام نمی‌شود. تست‌های watcher نوبت سوم نیز اجرا نشده‌اند. CSV و نسخهٔ metadata بدون تغییر؛ وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. گام بعد: QA اجرا روی لپ‌تاپ/CI، کاهش هزینهٔ read و قرارداد وابستگی چند دیتابیس با مرجع canonical، ACL و snapshot مستقل.


## P05.02/03 — اشتراک اعلان و بازاعتبارسنجی محلی (ایجنت ۵، نوبت سوم)

- `RelatedNotificationHub` روی RustStreamReceiver یک اشتراک برای همهٔ watcherهای فعال همین isolate دارد؛ index رویداد/شناسه تنها خوانندهٔ مرتبط را نامعتبر می‌کند، اعلان‌های sharing/section/workspace/auth به شکل محافظه‌کارانه همه را نامعتبر می‌کنند. نسل stream، dispose و invalidation یک‌باره مانع فراخوانی stale و رشد اشتراک‌ها می‌شوند. داده/نتیجه/مجوز cache نمی‌شود. سقف‌های قبلی هر watcher حفظ و سقف row نیز اضافه شده است.
- Formula/Rollup به view مبدأ و cell/field و ردیف مرتبط subscribe می‌شوند؛ Grid پیش از raw snapshot مبدأ را زیر نظر می‌گیرد. بعد از هر read موفق یا ناموفق، fallback زمان‌بندی‌شدهٔ ۶۰ تا ۹۰ ثانیه و هنگام resume بازاعتبارسنجی می‌کند تا دیتابیس بسته و اعلان ازدست‌رفته برای همیشه نتیجهٔ قدیمی نسازند. نتیجه هنگام refresh پنهان می‌شود و read موجود دوباره schema/ACL را بررسی می‌کند. این بازه SLA امنیتی نیست؛ مجوز اتمیک سرور و قطع فوری دسترسی بدون اعلان تضمین نشده و خواندن درحال‌اجرا ممکن است طولانی شود. هزینهٔ polling و محرومیت محافظه‌کارانهٔ public/inherited Cloud باید QA شود.
- ۷ تست جدید برای routing، ۱۰۰۰ watcher مشترک، تغییر share/workspace/auth، حذف view/fetch row، dispose و timer اضافه شد. تست‌ها اجرا نشده‌اند؛ بررسی ایستای کد و anchor انجام شد. بدون Build/Analyze؛ مدل metadata و CSV بدون تغییر. وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. گام بعد: آزمون projection محلی Grid و قرارداد graph چند دیتابیس. CI قبلی Flutter/Docker skipped، commitlint/Rust/iOS failure؛ نسبت دادن iOS به Formula بدون لاگ مجاز نیست.


## P05.02/03 — رد پاسخ قدیمی و schema ناقص در بازبینی (ایجنت ۵)

- `checkedCellValue` در snapshot کامل فقط payload دارای نوع را می‌پذیرد؛ پاسخ خالی بدون نوع فقط در مسیر GetCell که عضویت ردیف جداگانه بررسی شده مجاز است. شناسهٔ تکراری ردیف/سلول و شناسهٔ ناسازگار در Query رد می‌شود. schema Relation مبدأ از backend قبل و بعد خواندن با controller مقایسه می‌شود. تغییر/حذف property مقصد و خطای دسترسی به مسیر خطای ترجمه‌شده می‌روند؛ Formula مستقیم وجود key ارجاع‌شده را نیز بررسی می‌کند. null ثبت‌شده با key حذف‌شده متفاوت است.
- انتشار نتیجهٔ سلول و Query علاوه بر epoch از وضعیت `RelatedDataWatch.canPublish` استفاده می‌کند. خطاهای async Query در Grid به حالت خطا/تلاش دوباره می‌رسند، تعریف stale در widget بدون تعریف controller به عنوان معتبر استفاده نمی‌شود. تست‌های جدید پاسخ دیررس، ردیف حذف‌شده، property حذف‌شده و payload بدون نوع را اضافه می‌کنند؛ تست واقعی integration/ACL و اعلان دیتابیس بسته هنوز اجرا نشده‌اند.
- لاگ CI کامیت `082b853f`: job commitlint خطای body-max-line-length (۲۰۰ نویسه)، job Rust-CI مرحله Ensure AppFlowy-Cloud is Running with Correct Version خطای pull access denied برای minio/minio دارد. تاریخچه بازنویسی نشده است؛ پیام کامیت‌های جدید کوتاه‌اند. Dart/Flutter در محیط PATH نیستند؛ بررسی ایستا/JSON انجام شد، test/analyze/build اجرا نشد. CSV، metadata و دادهٔ سلول بدون تغییر؛ parity وب، مدل بومی Rust/Collab، nested Rollup و QA همچنان بازند.


## P05.02/03 — اعلان تغییر مقصد و بازخوانی محلی (ایجنت ۵)

- پس از `e00ea7a2`، `RelatedDataWatch` رویدادهای موجود cell، field، view row و folder را قبل از خواندن ثبت می‌کند. Formula و Rollup از خواندن مستقیم Relation با بررسی ردیف استفاده می‌کنند و نتیجهٔ قبلی هنگام refresh پنهان می‌شود؛ epoch درخواست دیررس را رد می‌کند. هر بار خواندن watcher مستقل دارد و watcher قدیمی dispose می‌شود. در Rollup بررسی aggregation مقصد هنگام خواندن اعمال و مجوز نوشتن editor پیش/پس از dialog کنترل می‌شود.
- Grid computed query هم روی تغییر مقصد requery می‌شود؛ epoch و invalidation مانع انتشار پاسخ مشاهده‌شدهٔ قدیمی می‌شوند. loading و خطا/تلاش دوباره در Grid دسکتاپ نشان داده می‌شود. سقف هر watcher ۶۴ view، ۲۵۶ field و ۴۰۹۶ cell است. نبود اعلان برای دیتابیس بسته/تغییر ACL، رقابت همگام‌سازی، هزینهٔ watcher برای دیتابیس بزرگ و رویدادهای runtime نیازمند QA است. موبایل Query UI و سایر نماها هنوز بررسی/اتصال نشده‌اند.
- فایل‌های `related_data_watch.dart`، `rollup_field_service.dart`، `computed_query_service.dart`، سلول‌های Formula/Rollup، `database_controller.dart`، `grid_page.dart` و تست `computed_relation_schema_test.dart`. متن‌های ترجمه‌شده در بستهٔ قبلی استفاده شدند. وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. CSV حفظ شده است. بررسی ایستا انجام شد؛ تست، analyze و build اجرا نشده‌اند. گام بعد: QA اعلان دیتابیس بسته و ACL، آزمون end-to-end Grid، سپس قرارداد بومی گراف بین دیتابیس‌ها.


## P05.02/03 — اعتبارسنجی Relation و schema مقصد (ایجنت ۵، نوبت دوم)

- پس از `082b853f`: منبع Rust `RelationCellDataPB.row_ids: Vec<String>` است؛ `get_all_raw_rows` برای snapshot کامل ردیف‌های view در صورت خطا/کمبود ردیف fail می‌شود و نبود سلول در ردیف کامل را از payload نامعتبر جدا می‌کنیم. `CellPB::empty` در GetCell به‌تنهایی اثبات وجود ردیف نیست. resolver سخت‌گیر Dart فقط List شناسه‌های غیرخالی را می‌پذیرد، ترتیب و حذف تکراری حفظ می‌شود. `checkedCellValue` شناسه و نوع payload را بررسی می‌کند.
- مسیر مشترک `RollupFieldService` قبل/بعد خواندن ردیف مقصد از GetRowMeta، خواندن schema و metadata نسخه‌دار و `canReadPage` موجود استفاده می‌کند؛ aggregation عدد/تاریخ در Query با نوع فعلی مقصد تطبیق داده می‌شود. برای Formula مستقیم نوع مقصد در metadata قدیمی ثبت نشده و type inference کامل نیست. محافظ دسترسی محافظه‌کارانه است و ممکن است صفحات public/inherited Cloud را رد کند؛ ACL و snapshot اتمیک سرور نیست. Rollup تودرتو همچنان مسدود است: قرارداد per-view metadata و دسترسی/گراف بین دیتابیس‌ها نیازمند تعریف بومی است.
- ترجمهٔ fa/en-US در کلیدهای databaseFormulaGraph، بدون تغییر marker metadata یا دادهٔ سلول. CSV حفظ شده است. فایل‌ها: `rollup_field_service.dart`، `computed_query_service.dart`، `formula_dependency_plan.dart` و `test/unit_test/computed_relation_schema_test.dart`. وب/Rust/Cloud و Feed/Chart/Dashboard تغییری نکرده‌اند. آزمون Flutter/analyze/build اجرا نشده؛ بررسی ایستای anchor و JSON انجام شده. CI قبلی commitlint و مرحلهٔ آماده‌سازی Cloud در Rust-CI شکست خورده‌اند؛ تاریخچه بازنویسی نشده است. گام بعد: اتصال خواندن مستقیم Relation و invalidation مقصد به widget و Grid Query، QA اعلان و ACL.


## P05.02 — یکپارچگی وابستگی Formula و مقدار یکتای Rollup (ایجنت ۵)

- مبنا: `18ffb3d901e117c66fb5314b323e628467846e20`، شاخهٔ مستقل `codex/notion-formula-rollup`. نمودار وابستگی Formula در Flutter ارتفاع زیرگراف مشترک را نگه می‌دارد؛ مسیر طولانی‌تر نمی‌تواند با استفاده از گرهٔ قبلاً دیده‌شده محدودیت عمق ۳۲ را دور بزند. چرخه همچنان رد می‌شود. دادهٔ Relation که هنوز خوانده نشده با Relation خالی یکسان نیست.
- `RollupFieldService` اکنون شمارش/نمایش یکتا را با کلیدهای نوع‌دار و ساختاری انجام می‌دهد، نه رشتهٔ نمایش locale؛ تاریخ با زمان دقیق، بازه با هر دو endpoint، لیست با مقایسهٔ عناصر و عدد با برابری عددی مقایسه می‌شود. اولین وقوع حفظ می‌شود. شمارش و سایر aggregationها تغییری در قرارداد metadata ندارند. برای Relation خالی نیز schema مقصد بررسی می‌شود؛ بدون property قابل خواندن، هویت صفحه ساخته نمی‌شود.
- `ComputedQueryService` و `EditableFormulaCell` از resolver مشترک استفاده می‌کنند: ترتیب Relation حفظ، ID تکراری حذف و پاسخ ناقص یا ID ناسازگار رد می‌شود؛ Rollup در Query دیگر تعداد صفحات را با فهرست ناقص مقدارها مخلوط نمی‌کند. خواندن همچنان از API موجود است؛ وجود قطعی ردیف حذف‌شده در صورتی که backend سلول خالی برگرداند و سازگاری snapshot چنددستگاهی تضمین نشده است.
- فایل‌های اصلی: `formula_dependency_plan.dart`، `rollup_field_service.dart`، `computed_query_service.dart`، `editable_formula_cell.dart`؛ تست رگرسیون جدید `test/unit_test/computed_dependency_integrity_test.dart`. متن خطای موجود ترجمه‌شده استفاده شد؛ schema، ID، دادهٔ سلول، marker نسخه ۰/۱ و query v1/v2 تغییر نکرده‌اند. هیچ migration یا مسیر جدید نوشتن داده/مجوز اضافه نشده است.
- وب (موتور TypeScript/Yjs مستقل)، Feed، Chart، Dashboard، Collab/Rust و فیلتر سروری تغییری نکرده‌اند؛ parity و QA بین‌پلتفرمی، Rollup تودرتو، اعتبارسنجی نوع در زمان تغییر schema مقصد، invalidation زندهٔ schema/Relation و مجوز اتمیک سرور همچنان بازند. این بسته تأیید کامل P05.02 یا P05.03 نیست؛ CSV بدون تغییر می‌ماند.
- بررسی: تطبیق ایستای anchorهای تغییر، بررسی فاصلهٔ انتهای خطوط افزوده، مقایسهٔ شاخه با مبنا از طریق GitHub؛ تست Flutter/analyze/build اجرا نشده‌اند (بدون checkout و toolchain محلی و طبق دستور عدم بیلد). گام بعد: ممیزی schema/ACL و invalidation تغییر مقصد Relation در widget و Query، سپس آزمون parity وب/Flutter و اتصال typed query به نماهای دیگر.


## P04.01 — اتصال append به نسل enroll‌شدهٔ فضای کاری

- هر دو مسیر واقعی `CollabManager::publish_update` و `CollabPersister::send_update` در حالت آزمایشی anchor تازهٔ PostgreSQL را می‌گیرند و به script تک‌کلیدی Redis می‌دهند. script نبود جریان، first متفاوت، نبود high-water دقیق، tag متفاوت در first/last/boundary، تاریخ trim شده و tail نامعتبر را قبل از XADD رد می‌کند؛ ایجاد نسل جدید یا adoption خودکار و append بدون anchor دیگر ممکن نیست. مسیر legacy بدون flag همان XADD است. sequence tail اشباع به‌صورت محافظه‌کارانه رد می‌شود.
- بررسی first/last/boundary اثبات همهٔ entryهای میانی نیست؛ replay کامل آن‌ها را بررسی می‌کند. کنترل PostgreSQL تا Redis یک تراکنش نیست؛ re-enrollment/restore باید با توقف همهٔ writerها انجام شود و Redis failover/تاریخ legacy و writer قدیمی هنوز نیازمند ممیزی‌اند. bootstrap generation و baseline عملیاتی همچنان دستی و اجرا نشده‌اند؛ flag خاموش بماند. هیچ پیام Redis پاک نشده است.
- فایل‌های `collab-stream/src/model.rs` و `collab_update_sink.rs`، trait `collab_storage.rs`، cache/store/manager و `group_init.rs` تغییر کردند. آزمون واقعی Redis با کلید تست یکتا برای missing/mismatch/trim و append معتبر اضافه شد، اجرا نشد. بررسی ایستا و شمار CSV انجام شد؛ checkout، rustfmt، build و آزمون‌ها اجرا نشدند. دستور بعدی: `cargo test -p collab-stream anchored_append` در Cloud legacy با Redis محلی.
- قدم بعد: تمرین bootstrap/restore و قرارداد writerهای قدیمی، recovery برای snapshot و cache/import، retention و GC و ACL سطح صفحه و endpoint List. مرحله ناقص است.

## P04.01 — حفاظت payload دارای replay coverage در برابر writer عادی

- migration `20261203000500_collab_replay_protection.sql` علامت replay_protected و constraint trigger مؤخر تا commit می‌افزاید. ثبت coverage در همان transaction علامت را فعال می‌کند؛ پاک‌کردن علامت رد می‌شود. در ردیف زندهٔ protected، تغییر SQL قدیمی که revision تازه بدون coverage هم‌نسخه ایجاد کند هنگام commit رد می‌شود. ردیف‌های دارای coverage از قبل علامت می‌گیرند؛ migration دادهٔ ناسازگار را تعمیر نمی‌کند. حذف فیزیکی و دستکاری مدیریتی DB و writerهای S3 قدیمی همچنان خارج از تضمین‌اند.
- نوشتن عادی single/bulk/import و CAS بدون claim روی payload protected با predicate SQL رد می‌شود؛ پیش از upload تک‌موردی نیز کنترل انجام می‌شود. مسیر snapshot واقعی فقط با claim معتبر از helper مخصوص عبور می‌کند؛ پس از CAS claim دوباره بررسی و coverage/anchor در همان transaction ثبت می‌شود. خواننده protected بدون coverage یا coverage نامعتبر را legacy تلقی نمی‌کند. bulk تکرار OID و طول خارج از محدودهٔ i32 را رد می‌کند. مسیر import هنوز قادر به ادغام امن تغییر با snapshot دارای coverage نیست؛ به‌جای overwrite خطا می‌گیرد. flag آزمایشی خاموش بماند.
- فایل‌های `collab_db_ops.rs` و `disk_cache.rs` و migration؛ آزمون SQL قبلی با بررسی شکست commit SQL قدیمی و موفقیت مسیر claim توسعه یافت و یک آزمون جدید برای bulk/unclaimed و پاک‌کردن marker اضافه شد. هیچ آزمون یا migration اجرا نشده؛ بررسی ایستای مصرف و شمار CSV انجام شد. دستور بعدی `cargo test versioned_collab_` (نیازمند DB/کامپایل؛ اجرا نشد). checkout/rustfmt و build در دسترس نبودند.
- قدم بعد: append generation-aware، rollout و recovery واقعی و ادغام import، GC/retention و ACL سطح صفحه. List ناقص است.

## P04.01 — حفاظت خواندن گروهی و دامنهٔ snapshot

- مسیر واقعی `CollabStoreImpl::batch_get_collab` قبلاً uid را نادیده می‌گرفت؛ اکنون عضویت و Action::Read و دامنهٔ object را قبل از خواندن و مجدداً پیش از بازگرداندن دادهٔ موفق بررسی می‌کند. خطا به نتیجهٔ همان object تبدیل می‌شود؛ نوع‌های متعارض برای یک OID و پاسخ ناقص batch رد می‌شوند. همین بررسی در خواندن تک‌موردی user انجام می‌شود، حتی برای object تازه که هنوز snapshot ندارد. مسیر realtime manager نیز برای object بدون ردیف دیگر اجازهٔ پیش‌فرض Read/Write نمی‌دهد. بررسی مجدد revoke یک fence اتمیک نیست و Casbin فعلی فقط workspace را بررسی می‌کند؛ ACL سطح صفحه و قفل List بازند.
- cache قدیمی Redis فقط OID دارد و revision/workspace/type/deletion را اثبات نمی‌کند؛ خواندن snapshot تک‌موردی و گروهی به selector مشترک disk منتقل شد (batch با ۱۶ I/O هم‌زمان). دادهٔ cache همچنان در مسیرهای قدیمی نوشته می‌شود ولی این خوانندگان از آن استفاده نمی‌کنند. هزینهٔ DB/S3 ممکن است بیشتر شود؛ cache revision-aware و اندازه‌گیری performance بازند. scoped miss از نوع اشتباه یا object متعلق به workspace دیگر به‌عنوان object تازه برای replay پذیرفته نمی‌شود.
- فایل‌های `collab_cache.rs`، `disk_cache.rs`، `collab_store.rs` و `collab_manager.rs` و دو آزمون واقعی API در `tests/collab/storage_test.rs` تغییر کردند. آزمون‌های cross-workspace/nonmember و type conflict افزوده شدند؛ اجرا نشده‌اند. بررسی ایستا، شمار CSV و اتصال به endpoint موجود انجام شد. تست/بیلد، rustfmt، checkout محلی و سرور در دسترس نبودند؛ دستور بعدی: `cargo test batch_read_rejects_` در Cloud legacy.
- قدم بعد: ACL سطح صفحه، append با anchor معتبر، recovery و import revision-aware و retention؛ flag آزمایشی خاموش و List ناقص بماند.

## P04.01 — اتصال نسل به enrollment صریح Workspace

- migration `20261203000400_workspace_replay_anchor.sql` جدول generation، first cursor، high-water کامل و baseline_reference در سطح workspace می‌سازد. هیچ backfill یا enrollment خودکار وجود ندارد؛ مسیر آزمایشی full read و saver بدون ردیف تأییدشده رد می‌شوند. حتی object بدون coverage قبلی باید با generation، first و high-water فضای کاری تطبیق داشته باشد. snapshot CAS، افزایش high-water و object coverage در همان transaction هستند؛ تغییر نسل، first یا عقب‌رفت مرز workspace حتی در رقابت objectهای متفاوت رد می‌شود.
- این migration ثبت baseline را خودکار یا امن نمی‌کند: فقط در محیط نگهداری پس از توقف writer/cleanup، backup سازگار PG/S3/Redis، بررسی تاریخ و بازسازی قابل‌اثبات، ثبت دستی مجاز است. هیچ workspace در این نوبت enroll نشده، هیچ داده‌ای migrate نشده و flag عملیاتی خاموش است. Redis append هنوز به جدول anchor متصل نیست؛ نسل recreate ممکن است پیام بپذیرد ولی reader/saver آزمایشی آن را رد می‌کند. failover با بازگردانی هم‌زمان PG/Redis و retention/GC و recovery واقعی همچنان بازند.
- فایل‌های `collab_storage.rs`، `collab_db_ops.rs`، `disk_cache.rs`، `collab_cache.rs`، migration و آزمون SQL تغییر کردند. یک آزمون مدل و یک آزمون SQL برای فقدان enrollment، rollback، sequence عقب‌تر و نسل/first نامعتبر اضافه شدند. بررسی ایستا و شمار CSV انجام شد؛ checkout، rustfmt، test، migration، Redis/S3 و build اجرا نشدند. دستور بعدی: `cargo test versioned_collab_workspace_anchor`.
- قدم بعد: قرارداد append و baseline migration/restore هماهنگ، حفاظت writerهای عمومی و import، سپس retention و ACL. List همچنان ناقص است.

## P04.01 — بازپخش صفحه‌بندی‌شدهٔ تاریخ جریان

- مسیر واقعی `get_tagged_history` اکنون صفحه‌های exclusive با حداکثر ۱۲۸ پیام و ۸ MiB دادهٔ خام در هر درخواست می‌خواند؛ مجموع ۸۱۹۲ پیام/۳۲ MiB payload و ۶۴ درخواست محدود است. هر صفحه witness اتمیک همان عملیات Redis را دارد. collector ترتیب سخت‌گیرانه، نسل مشترک، شمار کل، first/last و حذف‌نشدن تاریخ را کنترل می‌کند؛ هر تغییر witness حتی append هم‌زمان موجب خطا و تلاش مجدد از ابتداست. cursor فقط بعد از دریافت کل تاریخ برگردانده می‌شود. هیچ حذف یا پرش بر اساس cursor فعال نشده است.
- مسیر مشترک snapshot و full read به‌طور مستقیم این API را مصرف می‌کند. هزینهٔ نگه‌داری کل تاریخ و starvation در جریان پرترافیک هنوز باز است؛ این bounded pagination جایگزین retention یا اثبات تاریخ legacy نیست. flag آزمایشی خاموش بماند.
- فایل‌های `collab-stream/src/model.rs` و `collab/cache/mem_cache.rs`، سه آزمون collector برای مرز exclusive، تکرار/اختلاف نسل/trim و رد تاریخ ناقص اضافه شدند. بررسی ایستای anchor و مسیر مصرف انجام شد؛ آزمون Rust، Redis، migration، rustfmt و build اجرا نشده‌اند (checkout محلی در دسترس نبود). دستور بعدی: `cargo test -p collab-stream tagged_pages` در Cloud legacy.
- قدم بعد: binding صریح generation در workspace از baseline تأییدشده، کنترل همهٔ نویسنده‌ها، مسیر بازیابی legacy و پاک‌سازی مشروط؛ List ناقص است.

## P04.01 — ثبت مرز مشاهده‌شدهٔ replay همراه snapshot

- migration `20261203000300_collab_replay_coverage.sql` جدول coverage با workspace/object، storage_revision، generation و هر دو جزء Rid اضافه می‌کند. مسیر ثبت آزمایشی فقط Covered claim می‌پذیرد و پس از CAS همان transaction، مرز replay را ثبت می‌کند. rollback هر دو را برمی‌گرداند؛ generation متفاوت و cursor عقب‌تر رد می‌شوند. نوشتن عادی revision را تغییر می‌دهد و certificate قبلی عمداً invalid باقی می‌ماند تا به‌عنوان legacy بدون certificate تفسیر نشود. محدوده sequence مطابق پروتکل فعلی u16 است و ID خارج از آن رد می‌شود.
- مسیر واقعی group و workspace برای حالت آزمایشی از `save_generation_snapshot` مشترک استفاده می‌کند. claim قبل از خواندن، snapshot ثبت‌شده، witness و کل تاریخ retained در یک Redis script محدود (۵۱۲ پیام/۸ MiB)، کنترل generation و وجود boundary قبلی، کنترل revision پس از خواندن و replay با رد pending Yjs انجام می‌شوند. خواندن full و batch full نیز همین قرارداد را مصرف می‌کنند؛ generation/cursor ناسازگار، stream گم‌شده/trim شده/بیش از حد یا certificate invalid نتیجهٔ خطا دارند. مسیر workspace از watermark زمان‌بندی برای کشف object استفاده می‌کند و بازهٔ واقعی جدیدتر را می‌خواند. در flag آزمایشی مسیر indexing سابق در snapshot مشترک اجرا نمی‌شود و باید تکمیل شود.
- این coverage فقط مرز **مشاهده‌شده** را ثبت می‌کند؛ برای ردیف legacy بدون certificate بازپخش تاریخ کامل فعلی روی snapshot موجود ممکن است، ولی تاریخ قبل از ایجاد generation یا پیام از دست‌رفته قبل از اولین binding اثبات نمی‌شود. هیچ XDEL/XTRIM جدید یا پرش از پیام‌های قبل از cursor فعال نشده است. بازیابی legacy، ثبت نسل workspace در زمان ایجاد، حفظ identity در restore/failover، bounded pagination، retention و سازگاری writerهای عمومی بازند. flag عملیاتی خاموش بماند.
- فایل‌های اصلی `collab_db_ops.rs`، `collab_storage.rs`، `collab-stream/src/model.rs`، `mem_cache.rs`، `disk_cache.rs`، `collab_cache.rs`، `collab_store.rs`، `collab_manager.rs`، `group_init.rs` و migration؛ آزمون SQL rollback/monotonic cursor/generation/revision اضافه شد. دستور بعدی در Cloud legacy: `cargo test versioned_collab_replay_coverage`؛ نیازمند DB و کامپایل است و اجرا نشده. بررسی ایستای anchor و مسیر مصرف و شمار CSV انجام شد؛ checkout محلی، rustfmt، test، build، migration، Redis/S3 و QA اجرا نشدند.
- بازبینی نهایی: parser tagged از flag محیط برای آزمون مستقل شد و مسیر واقعی mem-cache از API صریح tagged استفاده می‌کند. سه آزمون parser برای sequence هم‌میلی‌ثانیه، tag گم‌شده/mixed، trim و پاسخ ناقص و یک آزمون مدل برای regression cursor/generation افزوده شدند؛ اجرا نشده‌اند. تابع can_advance_to در مسیر replay واقعی مصرف می‌شود. هیچ تغییر به Web/Flutter یا ۳۲۶ status داده نشده است.

- قدم بعد: تعریف enrollment و migration صریح نسل workspace از baseline تأییدشده، reader/writer عمومی و import با قرارداد revision و pagination، سپس پاک‌سازی مشروط دقیق بر اساس اثبات پوشش و ACL endpoint List. List ناقص است.


## P04.01 — بازبینی claim و شروع قرارداد generation در مسیرهای واقعی

- پس از CAS نیز انقضای claim در همان transaction دوباره کنترل می‌شود؛ اگر CAS پشت row lock منتظر مانده و زمان پایان یافته باشد، نتیجه rollback می‌شود. commit بعد از اعتبارسنجی ممکن است زمان ببرد؛ ادعای deadline مطلق یا fencing مشترک Redis نداریم. workspace snapshot از disk ثبت‌شده شروع می‌کند، خطای یک object مانع تلاش برای سایر objectها نمی‌شود و lease هر object صریح آزاد می‌شود؛ در انتها شکست جزئی گزارش می‌شود.
- در flag آزمایشی، دو مسیر واقعی append که از `UpdateStreamMessage::prepare_command` استفاده می‌کنند، به script تک‌کلیدی generation متصل‌اند؛ در ایجاد stream UUID تازه و در append بعدی generation tail واقعی استفاده می‌شود. stream موجود بدون tail معتبر/بدون tag رد می‌شود، نه اینکه migration حدسی انجام شود. خواندن workspace XRANGE و group XREAD پیش از فیلتر object، نبود/mixed/nil generation را رد می‌کنند. guarded append قدیمی بدون قرارداد نسل در این mode به conflict تبدیل می‌شود. برچسب هر entry اثبات اتصال snapshot ثبت‌شده به generation یا تاریخ پیش از ایجاد stream نیست؛ XDEL/XTRIM ایمن، ذخیرهٔ cursor کامل و بازیابی legacy همچنان بازند. flag عملیاتی خاموش بماند.
- آزمون‌های مدل برای mixed/legacy/nil generation اضافه شدند؛ اجرا نشده‌اند. ممیزی static مسیر prepare_command و دو خواننده و بررسی invariant CSV انجام شد؛ Redis واقعی، SQL، rustfmt و build اجرا نشده‌اند. فایل‌های `collab-stream/src/model.rs` و `client.rs`، `mem_cache.rs`، `disk_cache.rs`، `collab_cache.rs` و `collab_manager.rs` تغییر کردند.
- قدم بعد: تعریف migration صریح برای streamهای legacy و ثبت جفت generation/full cursor در همان commit snapshot، رد mismatch در خواندن و recovery و پاک‌سازی محدود بر اساس پوشش اثبات‌شده؛ قبل از این کار فعال‌سازی یا اتصال List endpoint ناامن است.


## P04.01 — claim پایگاه داده و حفاظت مسیر snapshot فضای کاری

- مسیر واقعی workspace snapshot قبلاً خطاهای replay و bulk را نادیده می‌گرفت و سپس XTRIM سراسری انجام می‌داد. اکنون خواندن پس از lease فضای کاری، پردازش تک‌موردی زیر همان lease per-object مورد استفادهٔ group، شرط نسخه پیش از replay، رد mixed type/pending Yjs و انتشار indexing فقط پس از commit انجام می‌شوند. خطا به caller می‌رسد و actor حتی پس از شکست زمان‌بندی بعدی را ثبت می‌کند. XTRIM سراسری update حذف شد (در legacy نیز)، و helper بدون مصرف‌کننده حذف شد؛ awareness trim مستقل باقی است. این تصمیم مصرف Redis را افزایش می‌دهد و نیاز به retention/capacity عملیاتی دارد؛ جایگزین GC امن نیست. XDEL group legacy همچنان باز و وابسته به lease غیراتمیک با پایگاه داده است.
- migration `20261203000200_collab_snapshot_claim.sql` claim مستقل PostgreSQL با token UUID و expiry ۶۰ ثانیه می‌افزاید. در mode آزمایشی، claim پیش از replay گرفته می‌شود؛ claim جدید قبلی را حتی بدون commit snapshot منسوخ می‌کند. بعد از upload، پیش از CAS، ردیف claim قفل و مالکیت و زمان DB بررسی می‌شود؛ commit/rollback قفل را آزاد می‌کند. این ترتیب writer منسوخ یا منقضی در زمان اعتبارسنجی را رد می‌کند؛ claim DB و lease Redis یک اتم نیستند و expiry در فاصله تا commit، failover، نسل stream، writerهای عمومی/قدیمی و ACL هنوز تضمین نشده‌اند. flag خاموش بماند.
- خواندن full در حالت آزمایشی دیگر به dirty timestamp یا timestamp ردیف به‌عنوان cursor اعتماد نمی‌کند: همهٔ updateهای باقی‌مانده replay و pending رد می‌شوند؛ batch full مسیر replay را برای همهٔ objectها انتخاب می‌کند. Rid inline آزمایشی صفر است تا cursor جعلی تولید نشود. parser Rid جزء اضافه/overflow را رد می‌کند و ترتیب sequence در یک میلی‌ثانیه حفظ می‌شود. هیچ نسل یا cursor پایدار معتبر ساخته نشده است؛ خواندن stream کامل ممکن است سنگین شود و تاریخ حذف‌شدهٔ قبلی را بازیابی نمی‌کند.
- فایل‌های اصلی: `collab_manager.rs`، `collab_cache.rs`، `disk_cache.rs`، `collab_db_ops.rs`، `collab_storage.rs`، `workspace.rs`، `collab-stream/src/client.rs`، `appflowy-proto/src/shared.rs` و migration. آزمون SQL claim supersession/expiry، آزمون snapshot نامعتبر و دو آزمون Rid اضافه شدند؛ اجرا نشده‌اند. دستور بعدی `cargo test versioned_collab_snapshot_claim` و تست‌های crateهای appflowy-proto/appflowy-collaborate؛ build، cargo/rustfmt و Redis/PG/S3/QA در این نوبت اجرا نشدند. بررسی anchorها، مسیر مصرف و شمار ۳۲۶ CSV در GitHub انجام شد.
- قدم بعد: generation صریح در append تمام writerها، اتصال شناسهٔ نسل به snapshot و cursor کامل ثبت‌شده، validation در replay و پاک‌سازی فقط با اثبات پوشش؛ سپس retention، import/cache، ACL و endpoint. List هنوز ناقص و حالت versioned غیرعملیاتی است.


## P04.01 — بازبینی نهایی قرارداد نسخه و سازگاری بازکردن List

- revision از sequence سراسری PostgreSQL تخصیص می‌یابد؛ ردیف‌های موجود بدون بازنویسی محتوا revision صفر دارند، ولی درج و تغییر بعدی مقدار یکتا می‌گیرد و بازساخت ردیف با همان OID به revision قبلی برنمی‌گردد. sequence در rollback ممکن است gap داشته باشد و cursor Redis نیست. قبل از upload نسخه‌دار payload بزرگ decode می‌شود و payload تهی رد می‌شود.
- نگاشت open_mode/side_peek در helper خالص مصرف‌شده توسط List وب جدا شد و آزمون Jest برای مقدارهای صریح، legacy true/false، مقدار ناشناخته و نبود تنظیم اضافه شد. دستور بعدی از apps/web: `pnpm test:unit -- list-open-mode`؛ اجرا نشد. آزمون SQL نیز اضافه شده ولی اجرا نشده است. flag آزمایشی خاموش بماند.
- عبارت قدیمی «بازساخت ردیف با همان revision» در گزارش‌های میانی با sequence اصلاح شده است؛ نسل Redis، انقضای lease و نویسنده‌های قدیمی همچنان بازند. هیچ commit میانی مستقل منتشر نمی‌شود؛ مجموعهٔ نهایی یک fast-forward است.


## P04.01 — شرط نسخه از پیش از بازپخش و دامنهٔ هویت

- در مسیر versioned آزمایشی، snapshot پس از اخذ lease و پیش از بازپخش Redis، شرط Missing یا Revision را از PostgreSQL می‌گیرد؛ `CollabStore::upsert_snapshot` همان شرط را تا SQL CAS حمل می‌کند. تغییر مشاهده‌شده پیش از upload زود رد می‌شود و CAS تغییر هنگام upload تا ثبت را رد می‌کند. حالت legacy همان مسیر قبلی است. در حالت آزمایشی، XDEL این مسیر پس از commit عمداً انجام نمی‌شود، زیرا lease و نسل/cursor Redis با commit اتمیک نیستند؛ مسیر XTRIM جداگانه همچنان باز و مانع rollout است. این کار fencing کامل نیست؛ lease منقضی بدون writer تازه، بازساخت ردیف با همان revision، writer قدیمی و cache/ACL همچنان ریسک‌اند.
- بررسی وجود collab برای مجوز از PostgreSQL انجام می‌شود؛ orphan S3 یا cache بدون ردیف، هویت ایجاد نمی‌کند و workspace دیگر رد می‌شود. tombstone همچنان هویت موجود است و مسیر نوشتن آن را رد می‌کند. حذف به workspace مقید شد؛ versioned/حالت آزمایشی فقط tombstone را ثبت می‌کند و GC/حذف فیزیکی فایل‌ها باز است. legacy delete هنوز کلید mutable را حذف می‌کند و race آن باید جداگانه حل شود.
- سه آزمون SQL در `tests/sql_test/versioned_collab_storage_test.rs` برای CAS دو transaction، rollback pointer، نوشتن SQL قدیمی، گذار inline، رقابت ایجاد، tombstone و rollback bulk اضافه شدند؛ هیچ S3 یا Redis واقعی در این آزمون‌ها شبیه‌سازی یا اجرا نشده است. چهار آزمون کوچک مدل revision/reference/key نیز موجودند. دستور بعدی در Cloud legacy: `cargo test versioned_collab_` (نیازمند DATABASE_URL آزمون، وابستگی‌ها و کامپایل؛ این نوبت اجرا نشد). بررسی anchor/مسیر مصرف و CSV ایستا انجام شد؛ rustfmt/compile/build/QA و migration اجرا نشدند.
- قدم بعد: تکمیل نسل stream و cursor کامل، fencing مستقل PostgreSQL/Redis، ممیزی XTRIM، مسیر versioned import writer و cacheهای جانبی؛ بازگردانی inline در محیط نگهداری پس از خواندن/اعتبارسنجی فایل معتبر و رفع legacy key کهنه، بدون حذف حدسی داده، باید در محیط آزمایش تمرین شود. سپس مجوز صفحه و endpoint List. flag production خاموش بماند.


## P04.01 — مرجع نسخه‌دار snapshot و جلوگیری از انتشار دادهٔ ثبت‌نشده

- migration افزایشی `20261203000100_collab_storage_revision.sql` به af_collab مرجع UUID فایل و revision شمارنده می‌افزاید؛ ردیف‌های قبلی بدون تغییر محتوا باقی می‌مانند. trigger تغییرهای محتوایی/حذف را شماره‌گذاری و نوشتن legacy روی ردیف دارای مرجع را رد می‌کند. خوانندهٔ قدیمی همچنان می‌تواند کلید mutable قدیمی را بخواند؛ نصب مختلط ایمن نیست.
- مسیر واقعی تک‌موردی، bulk و batch سرور به مسیر نسخه‌دار مشروط متصل‌اند. UUID مستقل برای هر upload و کلید جداگانه، فشرده‌سازی تمام EncodedCollab و انتظار برای آپلود، سپس INSERT مشروط یا UPDATE با revision مشاهده‌شده پیش از upload؛ شکست یا timeout در commit فایل بدون مرجع را حذف نمی‌کند. شرط از رقابت در بازهٔ upload تا ثبت حفاظت می‌کند، نه از candidate ساخته‌شده پیش از خواندن revision یا انقضای lease؛ CAS کامل CRDT، fencing و cursor/نسل هنوز بازند. flag `APPFLOWY_EXPERIMENTAL_VERSIONED_COLLAB_STORAGE=true` صرفاً برای آزمون کنترل‌شده تعریف شده و پیش‌فرض خاموش است؛ در محیط واقعی فعال نشود تا ممیزی writerها، readerها، ACL، ارتقا/بازگشت و آزمون شکست کامل شوند. با خاموش‌کردن flag پس از ثبت مرجع، بازگشت به reader قدیمی مجاز نیست.
- مسیر disk و import worker همیشه مرجع ثبت‌شده یا inline را می‌خوانند؛ برای فایل بیرونی revision و مرجع بعد از خواندن دوباره کنترل می‌شود و inline تازه اولویت دارد. در حالت نسخه‌دار مسیر snapshot cache تک‌موردی/گروهی از disk استفاده می‌کند و cache قدیمی منتشر نمی‌شود؛ این ممیزی همهٔ cacheهای جانبی نیست. legacy bulk همچنان ترتیب commit سپس upload دارد؛ تغییر آن بدون کلید immutable ممکن است فایل معتبر قبلی را بازنویسی کند. delete/GC نسخه‌دار و حذف workspace باید جداگانه طراحی شوند؛ فایل‌های نسخه‌دار بدون اثبات بی‌خطر بودن حذف نمی‌شوند.
- مستقل از flag، SQL تک و bulk رد شدن scope/type/deletion/reference را به خطا تبدیل می‌کنند؛ در مسیر bulk شناسهٔ تکراری رد می‌شود. batch فقط indexهای savepoint موفق پس از commit را به cache می‌دهد، خطای جزئی گزارش می‌شود؛ صف حافظه‌ای هنوز durable/retry-safe نیست. cache بیرون transaction قبل از commit منتشر نمی‌شود؛ import worker نیز cache پوشه و workspace database را تنها پس از commit invalidate می‌کند. خطای ارسال به صف به caller برمی‌گردد؛ cache قدیمی و رقابت invalidation همچنان نیازمند قرارداد revision هستند.
- وب: مقدار ناشناختهٔ صریح open_mode مانند Flutter به center برمی‌گردد؛ side_peek=false نیز center است، نبود metadata همچنان پیش‌فرض بومی وب را نگه می‌دارد. مسیر ذخیرهٔ تنظیمات cache همان dataSource را هدف می‌گیرد و پس از PATCH به‌جای انتشار خوش‌بینانه metadata مرجع را می‌خواند. PATCH هنوز CAS نیست؛ موفقیت PATCH همراه شکست readback وضعیت نامعلوم دارد. Flutter بدون تغییر است. endpoint جدید به‌دلیل ACL صفحه، قفل و قرارداد stream/snapshot باز متصل نشد.
- فایل‌های اصلی: migration، `collab_db_ops.rs`، `disk_cache.rs`، `collab_cache.rs`، `collab_store.rs`، `import_worker/worker.rs` و `apps/web/src/application/database-yjs/list-view-settings.ts`. سه آزمون Rust مدل reference/revision/key جایگزین آزمون‌های timestamp-only قبلی شده‌اند؛ اجرا نشده‌اند. anchorها، مسیرهای مصرف و شمار CSV با GitHub بررسی شدند. checkout محلی، rustfmt، test، build، PostgreSQL/S3/Redis و QA واقعی در دسترس نبودند.
- قدم بعد: تمرین migration و rollout با همهٔ سرویس‌ها خاموش، آزمون CAS دو transaction و شکست upload/commit و legacy writer، سپس انتقال revision از خواندن snapshot واقعی تا commit و پاک‌سازی Redis با نسل/cursor و مجوز؛ طراحی rollback و GC قبل از فعال‌سازی. List ناقص است.


## P04.01 — انتخاب منبع ذخیرهٔ ثبت‌شده و جلوگیری از حذف دیرهنگام فایل

- در خواندن تک‌موردی Cloud legacy، ردیف PostgreSQL با workspace، object و partition معتبر خوانده می‌شود؛ ردیف inline غیرتهی منبع اصلی است و فقط placeholder خالی و حذف‌نشده اجازهٔ خواندن کلید قدیمی S3 می‌دهد. بعد از دریافت S3 حتی در صورت خطای دریافت، ردیف دوباره بررسی می‌شود؛ inline تازه اولویت دارد، حذف/نبود ردیف رد می‌شود و تغییر timestamp در placeholder خطا می‌دهد. timestamp یکسان اثبات نسل یا نسخهٔ S3 نیست. cursor قدیمی S3 عمداً ساخته نمی‌شود.
- مسیر batch disk همین خواندن را با حداکثر ۱۶ درخواست هم‌زمان استفاده می‌کند و خطای هر object را برمی‌گرداند. مسیر created-since نیز فقط برای placeholderهای واقعی از همان خواندن استفاده می‌کند؛ مقدار زمان ردیف برای S3 بدون cursor حفظ می‌شود. batch به جای query گروهی از queryهای تک‌موردی استفاده می‌کند و هزینهٔ آن باید اندازه‌گیری شود.
- حذف async کلید mutable S3 پس از انتقال bulk به inline حذف شد؛ ممکن بود writer تازه از همان کلید استفاده کند. فایل قدیمی عمداً باقی می‌ماند؛ GC نسخه‌دار، هزینهٔ نگهداری و مسیرهای حذف/retention نیازمند بررسی‌اند. استقرار مختلط reader قدیمی S3-first و reader تازه ایمن نیست. ترتیب bulk upload/commit، overwrite کلید mutable، cache، fencing و ACL صفحه هنوز بازند. این تغییر اتصال endpoint List یا برابری وب/Flutter نیست.
- فایل‌های اصلی `services/cloud-legacy/libs/database/src/collab/collab_db_ops.rs` و `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/disk_cache.rs` هستند. سه آزمون Rust برای تصمیم پس از خواندن S3 افزوده شد؛ اجرا نشده‌اند. بررسی ایستای anchorها، مسیرهای خواندن، محدودیت concurrency و شمار CSV با GitHub انجام شد؛ checkout محلی، cargo/rustfmt، PostgreSQL/S3/Redis، build و QA در دسترس نبودند و اجرا نشدند.
- قدم بعد: طراحی storage reference نسخه‌دار با کلید immutable S3 و ثبت pointer در همان transaction PostgreSQL، بررسی تمام writerها و readerها (از جمله bulk، delete، cache و migration دادهٔ legacy)، fencing و cursor/نسل؛ سپس ACL و endpoint مشروط. تا تأیید چنددستگاهی List ناقص است.


## P04.01 — انتظار برای ذخیرهٔ فایل بزرگ snapshot

- مسیر تک‌موردی `CollabDiskCache::upsert_collab_with_transaction` برای snapshotهای بزرگ اکنون منتظر پایان بارگذاری S3 می‌ماند و خطای نهایی را برمی‌گرداند؛ پیش‌تر بارگذاری جداگانه شروع می‌شد و helper پس از برخی خطاها نیز موفقیت گزارش می‌کرد. در مسیر snapshot، خطای بارگذاری مانع ادامهٔ پاک‌سازی پیام‌های Redis می‌شود. بارگذاری موفق هنوز با commit PostgreSQL اتمیک نیست و اگر commit بعدی شکست بخورد ممکن است فایل S3 تغییر کرده باشد.
- بررسی نشان داد خواندن تک‌موردی ابتدا S3 را می‌خواند، در حالی که مسیر نوشتن تک‌موردی فایل S3 قدیمی را در انتقال به PostgreSQL حذف نمی‌کند؛ بازخوانی نسخهٔ قدیمی در این گذار نیازمند اصلاح و بررسی است. مسیر batch نیز چرخهٔ جداگانه دارد. fencing ذخیرهٔ خارجی، نسخه‌گذاری snapshot/cursor، Redis Cluster، writer قدیمی و ACL صفحه همچنان بازند؛ endpoint List متصل نشده است.
- فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/disk_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، S3/Redis و QA اجرا نشده‌اند. گام بعد: اصلاح انتخاب منبع در گذار S3/PostgreSQL همراه قرارداد اتمیک نسخهٔ snapshot و سپس fencing و ACL.


## P04.01 — کنترل مالکیت lease هنگام پاک‌سازی snapshot

- شناسهٔ lease به UUID تصادفی تغییر کرد تا دو دریافت پشت‌سرهم در یک میلی‌ثانیه از token یکسان استفاده نکنند. ذخیرهٔ snapshot پیش از نوشتن، مالکیت lease را بررسی می‌کند؛ پاک‌سازی پیام‌ها نیز در دسته‌های حداکثر ۵۱۲تایی با مقایسهٔ token و XDEL در یک script Redis انجام می‌شود. از دست رفتن lease یا خطا جلوی حذف‌های بعدی را می‌گیرد و خطا گزارش می‌شود؛ دسته‌های قبلی ممکن است قبلاً حذف شده باشند.
- بررسی پیش از نوشتن اتمیک با PostgreSQL/S3 نیست و fencing واقعیِ ذخیره ایجاد نمی‌کند؛ انقضای lease میان بررسی و نوشتن، writer قدیمی، بازساخت stream، XTRIM و مجوز صفحه همچنان بازند. script دارای دو کلید است و سازگاری آن با Redis Cluster و استقرار واقعی بررسی نشده است. شرط جریان کامل candidate پس از پاک‌سازی معمول همچنان کافی نیست و endpoint جدیدی متصل نشده است.
- فایل‌های `services/cloud-legacy/libs/collab-stream/src/lease.rs` و `services/cloud-legacy/services/appflowy-collaborate/src/group/group_init.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: fencing واقعی ذخیرهٔ snapshot و قرارداد cursor/نسل در همهٔ writerها و پاک‌سازی، سپس ACL صفحه و اتصال مشروط.


## P04.01 — محافظت ذخیرهٔ واقعی snapshot در Cloud legacy

- در `group_init.rs` ذخیرهٔ snapshot در صورت وجود update یا delete وابسته و ناتمام Yjs با خطا متوقف می‌شود؛ چون `encode_diff` آن داده‌ها را در خروجی نمی‌گذارد، در این حالت پیام‌های مربوط در Redis حذف نمی‌شوند تا در نوبت بعد امکان بازپخش پس از دریافت وابستگی‌ها وجود داشته باشد. داده‌ای که پیش از این تغییر از دست رفته باشد با این اصلاح بازیابی نمی‌شود.
- lease هر collab پیش از خواندن snapshot و updateها گرفته می‌شود تا رقابت نسخهٔ قدیمی میان writerهای به‌روز کمتر شود. lease کنونی ۶۰ ثانیه است و fencing یا تمدید ندارد؛ انقضا، writer قدیمی، مسیرهای دیگر، منشأ snapshot، ACL صفحه و commit اتمیک همچنان نیازمند راهکار و بررسی اجرایی‌اند. شرط جریان کامل candidate پس از پاک‌سازی معمول همچنان برقرار نیست و endpoint جدیدی متصل نشده است.
- فایل `services/cloud-legacy/services/appflowy-collaborate/src/group/group_init.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: fencing و قرارداد snapshot/cursor/نسل stream در همهٔ writerها و پاک‌سازی، سپس ACL صفحه و اتصال مشروط.


## P04.01 — وضعیت ویرایش تنظیمات List وب و محدودیت جریان سرور

- گزینه‌های تراکم، پیش‌نمایش، رنگ، ویژگی‌های کارت و روش بازکردن List وب تا خواندن metadata معتبر و فراهم‌بودن مسیر ذخیره غیرفعال می‌مانند. صفحهٔ قفل‌شده، حالت فقط‌خواندنی، history و نبود مجوز ویرایش نیز کنترل‌ها را غیرفعال می‌کنند؛ تغییر مجوز هنگام بازبودن منوی ویژگی‌ها گزینه‌های آن را هم غیرفعال می‌کند. خواندن دادهٔ خراب بخش Gallery مانع ویرایش تنظیمات مستقل List نمی‌شود. مجوز و قفل دوباره هنگام ذخیره نیز بررسی می‌شوند؛ این بررسی جایگزین CAS سروری نیست.
- بررسی Cloud legacy نشان داد `group_init.rs::save_attempt` پس از ذخیرهٔ snapshot، entryهای اعمال‌شده را با XDEL پاک می‌کند و `collab_manager.rs::prune_updates` نیز XTRIM دارد؛ بنابراین شرط تاریخچهٔ کامل candidate آزمایشی برای جریان‌های پاک‌سازی‌شده معمولاً برقرار نیست. زمان cache هم cursor کامل نیست. پیش از اتصال واقعی باید نگهداری snapshot و cursor/نسل معتبر و هماهنگی با حذف entryها و همهٔ نویسنده‌ها طراحی و پیاده‌سازی شود؛ ACL صفحه و بررسی اتمیک مجوز/قفل همچنان بازند.
- فایل‌های `apps/web/src/application/database-yjs/list-view-settings.ts` و `apps/web/src/components/database/components/settings/ListLayoutSettings.tsx` و اسناد P04 تغییر کردند. `git diff --check` و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build و QA اجرا نشده‌اند. گام بعد: قرارداد snapshot/cursor و نسل stream همراه با هماهنگی ذخیره، پاک‌سازی و ACL صفحه پیش از endpoint.


## P04.01 — دریافت آزمایشی snapshot و جریان از سرور

- تابع `prepare_cached_unverified_list_settings_draft` پس از بررسی نقش workspace و قالب درخواست، snapshot پوشه را از cache سرور و جریان کامل را با خواندن محدود Redis دریافت و به بازپخش آزمایشی متصل می‌کند. اندازهٔ snapshot و جریان هرکدام حداکثر ۸ مگابایت و تعداد entryهای جریان حداکثر ۵۱۲ است؛ خطا یا عبور از سقف بدون fallback رد می‌شود. نقش دوباره در مسیر آماده‌سازی کنترل می‌شود.
- زمان snapshot موجود ممکن است از PostgreSQL آمده باشد یا شمارهٔ sequence جریان را حفظ نکند؛ این دریافت اثبات منشأ یا نسل مشترک stream نیست. احراز هویت caller، ACL صفحه، بررسی اتمیک مجوز/قفل و commit هنوز بازند و تابع به endpoint یا ذخیره متصل نیست. فایل `services/cloud-legacy/src/biz/workspace/list_settings_draft.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد نسل stream و ACL صفحه پیش از هر اتصال واقعی.


## P04.01 — مقایسهٔ ساختاری نتیجهٔ بازپخش

- مقایسهٔ byte به byte نسخهٔ ترکیبی با جریان مستقل به مقایسهٔ `StateVector` و `Update` بازخوانی‌شدهٔ Yrs تغییر کرد. ترتیب متفاوت نگهداری clientها در encoding دیگر به‌تنهایی سبب رد نمی‌شود؛ اختلاف محتوای بلوک‌ها یا مجموعهٔ حذف‌ها همچنان رد می‌شود. تفاوت شکل بلوک‌های معادل ممکن است همچنان رد محافظه‌کارانه بدهد.
- این مقایسه اثبات منشأ snapshot، نسل stream، ACL صفحه یا هم‌زمانی commit نیست و هیچ endpoint یا مسیر ذخیره‌ای به آن متصل نشده است. فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد منشأ و نسل stream، ACL صفحه و بررسی اتمیک پیش از commit.


## P04.01 — رد تفاوت محتوای snapshot و بازپخش مستقل

- ساعت درج و بازه‌های حذف به‌تنهایی یکسان‌بودن محتوای شناسه‌های مشترک را اثبات نمی‌کنند. بازپخش آزمایشی اکنون پس از ترکیب snapshot با جریان، state vector و bytes نتیجه را با بازپخش مستقل جریان مقایسه و تفاوت را رد می‌کند؛ خروجی پذیرفته‌شده خود بازپخش مستقل جریان است. تفاوت نحوهٔ encode ممکن است دادهٔ معادل و سالم را نیز محافظه‌کارانه رد کند.
- این شرط منشأ snapshot، حذف و ساخت مجدد stream، ACL صفحه یا هم‌زمانی commit را اثبات نمی‌کند؛ هیچ endpoint یا مسیر ذخیره‌ای به آن متصل نیست. فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد منشأ و نسل stream، ACL صفحه و بررسی اتمیک پیش از commit.


## P04.01 — مقایسهٔ حذف‌های snapshot و جریان

- بازپخش آزمایشی Cloud legacy علاوه بر ساعت‌های درج، مجموعهٔ بازه‌های حذف‌شدهٔ snapshot و جریان مستقل را از دادهٔ بازسازی‌شده به دست می‌آورد؛ اگر جریان همهٔ حذف‌های مشاهده‌شده در snapshot را پوشش ندهد candidate رد می‌شود. دادهٔ Yjs در انتظار هنگام بازسازی رد می‌شود؛ این شرط محافظه‌کارانه می‌تواند برخی داده‌های سالم را نیز رد کند.
- این مقایسه منشأ snapshot، حذف و ساخت مجدد stream، ACL صفحه یا هم‌زمانی commit را اثبات نمی‌کند؛ هیچ endpoint یا مسیر ذخیره‌ای به آن متصل نیست. فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد منشأ و نسل stream، ACL صفحه و بررسی اتمیک پیش از commit.


## P04.01 — مقایسهٔ ساعت‌های درج snapshot و جریان

- بازپخش آزمایشی Cloud legacy نسخهٔ snapshot را از bytes واقعی بازسازی و جریان کامل گزارش‌شده را مستقل از آن بازپخش می‌کند؛ اگر ساعت درج هر client در جریان، snapshot را پوشش ندهد candidate رد می‌شود. در هر دو بازپخش update/delete ناتمام رد می‌شود؛ state vector ذخیره‌شدهٔ جداگانه به‌عنوان منبع حقیقت فرض نمی‌شود. این شرط محافظه‌کارانه ممکن است جریان‌های سالمی را که تاریخچهٔ اولیه در stream ندارند رد کند.
- state vector حذف‌ها را اثبات نمی‌کند و این مقایسه منشأ snapshot، حذف و ساخت مجدد stream، ACL صفحه یا هم‌زمانی commit را تضمین نمی‌کند. مسیر هنوز آزمایشی و بدون endpoint است. فایل‌های `services/cloud-legacy/libs/collab-stream/src/model.rs` و `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد منشأ و نسل stream، ACL و revalidation پیش از commit.


## P04.01 — ترکیب آزمایشی درخواست و بازپخش List

- `prepare_unverified_list_settings_draft` parser درخواست، بازپخش bounded جریان کامل، ساخت update روی کپی پوشه و بررسی نقش strong workspace را به یک مسیر آزمایشی متصل می‌کند؛ پردازش Yjs در worker انجام و نقش پس از آن دوباره بررسی می‌شود. در خطا یا بازپخش ناقص هیچ fallback به نوشتن بدون شرط انجام نمی‌شود.
- این تابع نه route است و نه مجوز یا commit: uid، snapshot و stream را caller عرضه می‌کند و اصالت آن‌ها، نسل stream، ACL صفحه و کنترل اتمیک مجوز/قفل هنوز اثبات نشده‌اند؛ خروجی نباید منتشر شود. List بومی وب و اتصال کلاینت‌ها نیز بازند. فایل‌های `services/cloud-legacy/src/biz/workspace/list_settings_draft.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: تأمین snapshot/witness معتبر و ACL صفحه پیش از هر endpoint یا commit.


## P04.01 — پیش‌بررسی نقش workspace برای candidate

- `preflight_unverified_list_settings` فقط وقتی کنترل دسترسی workspace در تنظیمات فعال است، نقش Member را با مسیر strong پیش و پس از آماده‌سازی candidate بررسی می‌کند. شناسهٔ نامعتبر، policy ناموفق و پیکربندی غیرفعال رد می‌شوند. هویت uid باید از احراز هویت caller بیاید و خود این تابع هویت را تأیید نمی‌کند.
- این پیش‌بررسی مجوز صفحه یا اجازهٔ commit نیست: provider قدیمی collab فقط نقش workspace را می‌سنجد؛ ACL صفحه، snapshot معتبر، نسل stream و تغییر هم‌زمان policy/قفل هنوز بازند. route متصل نشده و هیچ داده‌ای ذخیره نمی‌شود. فایل‌های `services/cloud-legacy/src/biz/workspace/list_settings_preflight.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد ACL صفحه و تضمین snapshot/نسل و revalidation اتمیک پیش از endpoint.


## P04.01 — قرارداد درخواست تغییر تنظیمات List

- parser مستقل درخواست سرور برای یک تغییر نوع‌دار List اضافه شد: `expected_extra` حتی در حالت null باید صریح باشد، نوع و مقدار تغییر الزامی‌اند و فیلد ناشناخته، کلید تکراری، شناسهٔ نامعتبر/تکراری و اندازهٔ بیش از حد رد می‌شوند. محدودیت‌های شناسه و metadata با patch مشترک‌اند؛ درخواست چند تغییر هم‌زمان یا مقدار بدون نوع پذیرفته نمی‌شود.
- این فقط قرارداد داخلی است؛ route، ACL صفحه، snapshot معتبر، نسل stream و CAS به آن متصل نشده‌اند و تغییر کاربر ذخیره نمی‌شود. فایل‌های `services/cloud-legacy/src/biz/workspace/list_settings_request.rs`، `list_extra_change.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد ACL صفحه و snapshot قابل اعتماد، اتصال fail-closed endpoint و کلاینت‌ها پس از تأیید هم‌زمانی.


## P04.01 — ساخت آزمایشی update تنظیمات روی کپی پوشه

- `build_unverified_list_settings_update` یک پوشهٔ جداگانه از snapshot عرضه‌شده می‌سازد، دادهٔ Yjs در انتظار را رد و بررسی مسیر و patch محدود List را اجرا می‌کند؛ سپس update نسخهٔ ۱ می‌سازد و مقدار حاصل را دوباره می‌خواند. کپی عرضه‌شده و وضعیت زنده تغییر داده نمی‌شوند. این خروجی candidate تأییدنشده است و هیچ endpoint آن را منتشر نمی‌کند.
- منشأ snapshot، نسل stream، ACL صفحه، تغییر هم‌زمان مجوز/قفل و append اتمیک هنوز بازند؛ List بومی وب نیز با این قالب پذیرفته نمی‌شود. فایل `services/cloud-legacy/src/biz/workspace/list_settings_candidate.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: snapshot معتبر، ACL صفحه و revalidation هم‌زمان پیش از اتصال endpoint.


## P04.01 — اتصال بررسی مسیر و candidate تنظیمات List

- ماژول `list_settings_candidate` بررسی ساختاری مسیر صفحه را به تولید تغییر محدود metadata متصل می‌کند؛ فقط نمای Grid با نشانگر صریح `appflowy_database_view_kind=list` پذیرفته می‌شود و مقدار قبلی دقیقاً بررسی می‌شود. نتیجه شامل workspace، view، space و مقدار قبلی/پیشنهادی است تا در مرحلهٔ بعد دوباره بررسی شود. List بومی وب با قالب متفاوت هنوز از این مسیر پذیرفته نمی‌شود.
- این candidate مجوز یا CAS نیست و هیچ endpoint آن را مصرف نمی‌کند؛ ACL واقعی صفحه، snapshot معتبر، نسل stream و revalidation هم‌زمان هنوز بازند. فایل‌های `services/cloud-legacy/src/biz/workspace/list_settings_candidate.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد ACL صفحه و snapshot قابل اعتماد، سپس endpoint مشروط با سازگاری وب و Flutter.


## P04.01 — بررسی ساختاری مسیر صفحه برای تنظیمات List

- ماژول `list_view_path` در Cloud legacy زنجیرهٔ والد/فرزند را تا workspace با سقف عمق و کنترل چرخه بررسی می‌کند؛ صفحه یا والد حذف‌شده، قفل ثبت‌شده، marker خصوصی ناسازگار، فضای خصوصی متعلق به دیگری و metadata ناسالم رد می‌شوند. فضای خصوصی فقط با تطابق marker شخصی و سازنده پذیرفته می‌شود؛ ساختارهای قدیمی یا مبهم ممکن است محافظه‌کارانه رد شوند.
- این صرفاً بررسی ساختاری snapshot عرضه‌شده است، مجوز نهایی نیست: نقش workspace، ACL صفحه، صحت snapshot، تغییر هم‌زمان مجوز/قفل و نسل stream هنوز کنترل نشده‌اند. متد به endpoint وصل نیست و هیچ grant یا ذخیره‌ای انجام نمی‌دهد. فایل‌های `services/cloud-legacy/src/biz/workspace/list_view_path.rs`، `list_extra_change.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد ACL واقعی صفحه، اتصال به snapshot معتبر و کنترل هم‌زمانی پیش از endpoint.


## P04.01 — جلوگیری از تخریب metadata ناشناس

- تغییر تنظیمات List در Cloud legacy با parser مبتنی بر RawValue کلید تکراری را در تمام objectهای تودرتو رد می‌کند و نمایش خام مقدار عضوهای دیگر، از جمله عددهای دقیق، را حفظ می‌کند؛ عمق و اندازهٔ metadata محدود است. ترتیب کلیدهای object ممکن است تغییر کند. feature موجود `raw_value` برای serde_json فعال شد؛ وابستگی با نسخهٔ جدید اضافه نشده است.
- این فقط candidate است و به endpoint وصل نیست؛ CAS، منشأ snapshot، نسل stream، قفل و مجوز صفحه بازند. فایل‌های `services/cloud-legacy/src/biz/workspace/list_extra_change.rs` و `services/cloud-legacy/Cargo.toml` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد مجوز صفحه و اتصال مشروط ایمن همراه بررسی اجرایی.


## P04.01 — آماده‌سازی تغییر محدود تنظیمات List در سرور

- ماژول `list_extra_change` در Cloud legacy برای تراکم، پیش‌نمایش، رنگ، ویژگی‌های کارت و روش بازکردن صفحه عملیات نوع‌دار دارد؛ مقدار قبلی را دقیق مقایسه، طول metadata و شناسه‌ها و تعداد/تکرار ویژگی‌ها را محدود و عضوهای دیگر JSON را حفظ می‌کند. metadata ناسالم و مقدار نامعتبر رد می‌شود. JSON بازنویسی می‌شود و parser فعلی کلید تکراری JSON را تشخیص نمی‌دهد؛ قبل از استفادهٔ واقعی باید این مورد نیز مسدود شود.
- این فقط تولید candidate است، نه CAS یا بررسی مجوز. ممیزی نشان داد `CollabAccessControlImpl::enforce_action` شناسهٔ object را نادیده می‌گیرد و صرفاً نقش workspace را بررسی می‌کند؛ برای صفحهٔ خصوصی کافی نیست. ماژول به endpoint وصل نیست و قفل، دسترسی صفحه، منشأ snapshot و نسل stream هنوز باید تأیید شوند. فایل‌های `services/cloud-legacy/src/biz/workspace/list_extra_change.rs` و `mod.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: تشخیص JSON تکراری و قرارداد مجوز صفحه و اتصال مشروط ایمن.


## P04.01 — رد وابستگی‌های ناتمام بازپخش پوشه

- بازسازی آزمایشی پوشه پیش از encode، `pending_update` و `pending_ds` را در تراکنش Yjs بررسی می‌کند و در صورت وابستگی یا حذف ناتمام با خطا متوقف می‌شود؛ `encode_diff` به‌تنهایی دادهٔ pending را حفظ نمی‌کند. سیاست سخت‌گیر فقط روی candidate جدید اعمال می‌شود و مسیرهای بازپخش موجود بدون تغییر رفتار باقی می‌مانند.
- منشأ snapshot، حذف/ساخت مجدد stream و مجوز صفحه هنوز تأیید نشده‌اند؛ مسیر candidate به endpoint یا ذخیرهٔ واقعی وصل نیست. فایل `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد نسل stream و منشأ snapshot، بررسی مجوز و endpoint مشروط پیش از اتصال کلاینت‌ها.


## P04.01 — بازپخش آزمایشی جریان کامل پوشه

- `CollabCache::replay_unverified_folder_candidate` در Cloud legacy فقط وقتی parser بازهٔ کامل incarnation فعلی را گزارش کند، updateهای پوشهٔ workspace را روی snapshot عرضه‌شده بازپخش و ساختار حاصل را با سازندهٔ Folder بررسی می‌کند؛ type ناسازگار برای خود workspace رد می‌شود. نتیجه صراحتاً candidate تأییدنشده است و هیچ endpoint آن را مصرف نمی‌کند. فیلدهای بازه خصوصی شدند تا ساخت آن از بیرون مسیر parser اعتبارسنجی‌شده دور زده نشود.
- این کد منشأ snapshot، حذف و ساخت مجدد stream، وابستگی‌های Yjs در انتظار یا مجوز صفحه را تأیید نمی‌کند؛ بازپخش موفق به معنی CAS یا sync امن نیست. فایل‌های `services/cloud-legacy/libs/collab-stream/src/model.rs` و `services/cloud-legacy/services/appflowy-collaborate/src/collab/cache/collab_cache.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: تأیید provenance/generation و Yjs pending، سپس کنترل مجوز و endpoint مشروط.


## P04.01 — تشخیص محافظه‌کارانهٔ تاریخچهٔ کامل جریان

- witness جریان اکنون تعداد entryهای موجود Redis را نیز نگه می‌دارد و ثبت مشروط همهٔ پنج فیلد را بررسی می‌کند. پاسخ ناسازگار از نظر تعداد، اولین entry یا شناسهٔ حذف‌شده رد می‌شود. توابع جداگانه بررسی می‌کنند آیا Redis برای incarnation فعلی نبود حذف گزارش می‌کند و آیا پاسخ محدود تمام entryهای آن جریان را دربر دارد.
- این بررسی‌ها حذف و ساخت مجدد stream، دست‌کاری مدیریتی شمارنده، تعلق snapshot به همان نسل، کامل‌بودن snapshot یا مجوز صفحه را اثبات نمی‌کنند. هیچ endpoint یا کلاینتی به این کد متصل نیست؛ CAS و sync امن هنوز کامل نشده‌اند. فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد نسل stream و منشأ snapshot، سپس کنترل مجوز و اتصال fail-closed endpoint.


## P04.01 — اعتبارسنجی پاسخ بازهٔ جریان

- parser پاسخ Redis برای بازهٔ محدود اضافه شد: ساختار آرایه، witness، مرز snapshot و ترتیب شناسه‌ها و نبود فیلد تکراری را بررسی می‌کند؛ نوع collab و پرچم ناشناخته یا نامعتبر و پاسخ ناقص رد می‌شوند. پاسخ خالی Redis به‌عنوان وضعیت محافظه‌کارانه برگردانده می‌شود و به نوشتن بدون شرط تبدیل نمی‌شود.
- این parser کامل‌بودن updateهای حذف‌شده، منشأ snapshot، نسل stream یا دسترسی صفحه را اثبات نمی‌کند و هنوز به endpoint یا کلاینت وصل نیست. فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: قرارداد پوشش snapshot و بازه، حفظ نسل stream و کنترل مجوز پیش از اتصال endpoint.


## P04.01 — خواندن محدود تغییرات همراه وضعیت جریان

- `UpdateStreamMessage::prepare_bounded_stream_read` برای Cloud legacy یک دستور Redis می‌سازد که witness و بازهٔ تغییرات workspace را در یک script می‌خواند. مرز snapshot در بازه لحاظ می‌شود تا update هم‌زمان در همان میلی‌ثانیه از قلم نیفتد؛ سقف درخواست ۵۱۲ update و ۸ مگابایت است و در تجاوز، نبود stream یا نبود فیلد لازم پاسخ خالی می‌دهد. محدودیت اندازه پس از دریافت بازه در script بررسی می‌شود و محدودیت حافظهٔ اولیهٔ Redis را تضمین نمی‌کند.
- این جزء هنوز به endpoint یا ذخیرهٔ کلاینت وصل نیست و درستی snapshot، کامل‌بودن بازه پس از pruning، نسل stream و مجوز صفحه را اثبات نمی‌کند؛ هیچ fallback بدون شرط مجاز نیست. فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: اثبات پوشش snapshot و بازه، حفظ نسل stream و کنترل مجوز پیش از اتصال endpoint.


## P04.01 — شناسایی تغییر و کوتاه‌شدن جریان سرور

- جزء ذخیرهٔ مشروط Cloud legacy اکنون یک witness شامل آخرین شناسه، شمار ورودی‌های افزوده‌شده، بیشترین شناسهٔ حذف‌شده و اولین ورودی را از XINFO در یک script می‌خواند؛ script ثبت، هر چهار مقدار را به‌صورت اتمیک با witness مقایسه می‌کند. پاسخ ناقص/نامعتبر، stream غایب یا Redis فاقد فیلدهای لازم رد می‌شود؛ خطا جایگزین نوشتن بدون شرط نمی‌شود.
- این مقایسه تغییرات و برخی حالت‌های حذف یا کوتاه‌شدن جریان را آشکار می‌کند، اما هم‌خوانی snapshot و witness، تشخیص قطعی حذف و ساخت مجدد stream، مجوز صفحه و مقاومت در برابر کلاینت قدیمی را ثابت نمی‌کند. هیچ endpoint یا مسیر ذخیره‌ای هنوز به این جزء وصل نشده است و CAS محصول کامل نیست.
- فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA اجرا نشده‌اند. گام بعد: snapshot معتبر در مرز witness، پروتکل نسل stream، مجوز و endpoint جداگانه با conflict پیش از اتصال کلاینت‌ها.


## P04.01 — جزء اتمیک جریان برای ذخیرهٔ مشروط

- در Cloud legacy، `UpdateStreamMessage::prepare_append_if_stream_unchanged` دستور Redis می‌سازد که `last-generated-id` جریان workspace را با cursor مورد انتظار مقایسه و XADD را در همان script اتمیک انجام می‌دهد. نبود جریان یا تغییر cursor نتیجهٔ خالی می‌دهد و خطای Redis باید به فراخواننده برگردد؛ هیچ fallback به نوشتن بدون شرط وجود ندارد. تغییر هر object در workspace نیز conflict محافظه‌کارانه ایجاد می‌کند.
- این فقط یک جزء زیرساختی است و به هیچ endpoint یا مسیر ذخیره متصل نشده است؛ شرط metadata و مجوز صفحه را بررسی نمی‌کند. گرفتن snapshot سازگار با cursor، حذف و ساخت مجدد stream، pruning و نویسنده‌های قدیمی باید پیش از استفاده حل و بررسی شوند؛ این تغییر CAS کامل یا sync امن را اثبات نمی‌کند.
- فایل `services/cloud-legacy/libs/collab-stream/src/model.rs` و اسناد P04 تغییر کردند. `rustfmt --check --edition 2021`، `git diff --check` و شمارش CSV بررسی شد؛ تست، build، Redis و QA چنددستگاهی اجرا نشده‌اند. گام بعد: پیاده‌سازی خواندن snapshot و cursor سازگار، کنترل مجوز و endpoint جداگانه با خطای conflict، سپس اتصال fail-closed کلاینت‌ها؛ سرور فعلی مستقر نشده است.


## P04.01 — بازگرداندن ویژگی‌های کارت در تاریخچهٔ List وب

- نسخهٔ تاریخی پایگاه داده metadata پوشه را در snapshot ندارد؛ در تاریخچه List وب اکنون propertyها را از visibility موجود در خود snapshot می‌خواند، به‌جای پنهان‌کردن همهٔ آن‌ها. پیش‌نمایش سند خاموش و نوشتن ممنوع می‌ماند و هیچ metadata یا سند زنده برای پرکردن تاریخچه درخواست نمی‌شود. انتخاب مستقل property ذخیره‌شده در metadata پوشه قابل بازسازی نیست و همچنان محدودیت تاریخچه است.
- فایل `apps/web/src/application/database-yjs/list-view-settings.ts` تغییر کرد. `git diff --check` و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build و QA اجرا نشده‌اند. گام بعد: قرارداد CAS سمت سرور و سازگاری layout وب و Flutter؛ QA تاریخچه، سند قفل‌شده و همگام‌سازی باز است.


## P04.01 — حفظ نمایش کارت هنگام بازخوانی تنظیمات

- تا تأیید metadata انتخاب ویژگی‌ها، List وب فقط عنوان اصلی را نمایش می‌دهد؛ در حالت دادهٔ خراب یا خطای خواندن نیز نمایش propertyهای پیش‌فرض به‌جای انتخاب تأییدنشده انجام نمی‌شود. پس از تأیید، انتخاب صریح یا visibility پیش‌فرض نما اعمال می‌شود. این کنترل نمایش است و جایگزین مجوز سرور نیست.
- هنگام ذخیرهٔ انتخاب ویژگی، منوی جست‌وجو باز و قابل استفاده می‌ماند ولی گزینه‌ها تا پایان درخواست غیرفعال‌اند تا انتخاب‌های هم‌زمان از بین نروند. فایل‌های `apps/web/src/components/database/list/List.tsx` و `apps/web/src/components/database/components/settings/ListLayoutSettings.tsx` تغییر کردند. `git diff --check` و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build و QA اجرا نشده‌اند. گام بعد: قرارداد CAS سمت سرور و سازگاری layout وب و Flutter؛ QA بازخوانی، تغییر مجوز، RTL و صفحه‌کلید باز است.


## P04.01 — جست‌وجوی ویژگی‌های کارت List وب

- جست‌وجوی ویژگی‌های کارت به منوی List اضافه شد؛ شکل‌های عربی و فارسی ی و ک در جست‌وجو یکسان در نظر گرفته می‌شوند، انتخاب ویژگی‌های خارج از نتیجه حفظ می‌شود و متن جست‌وجو با بستن منو پاک می‌شود. ورودی و حالت بدون نتیجه با کلیدهای فارسی/انگلیسی و component موجود طراحی شده‌اند. آرایهٔ فیلترهای selector نیز ثابت شد تا اشتراک‌های نما با هر بازترسیم دوباره ساخته نشوند.
- فایل‌های `apps/web/src/components/database/components/settings/ListLayoutSettings.tsx` و ترجمه‌های `apps/web/src/@types/translations/fa.json` و `en.json` تغییر کردند. `git diff --check`، parse ترجمه‌ها و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build و QA صفحه‌کلید/RTL اجرا نشده‌اند. گام بعد: قرارداد CAS در مسیر همگام‌سازی و سازگاری واقعی layout وب و Flutter؛ این تغییر آن دو مورد را تکمیل نمی‌کند.


## P04.01 — روش بازکردن صفحهٔ List در وب

- انتخاب پنجرهٔ میانی، پنل کناری و صفحهٔ کامل برای List وب به تنظیمات متصل شد و مقدار صریح در `appflowy_gallery_view_settings.open_mode` به قالب Flutter ذخیره می‌شود؛ `side_peek` قدیمی نیز خوانده می‌شود. در نبود مقدار صریح، مقدار قبلی وب و پیش‌فرض موجود آن حفظ می‌شود. دکمهٔ پیش‌نمایش، حالت مطابق آیکن خود را درخواست می‌کند.
- مسیر بازکردن همچنان از resolver موجود عبور می‌کند؛ محدودیت‌های حالت فقط‌خواندنی، سند قفل‌شده، انتشار و موبایل حفظ شده‌اند. در ویجت داشبورد انتخاب و مسیر مستقل داشبورد حفظ شده است. این کار یکسان‌شدن layout وب و Flutter یا ذخیرهٔ اتمیک چنددستگاهی را ثابت نمی‌کند.
- فایل‌های `apps/web/src/application/database-yjs/context.ts`، `list-view-settings.ts`، `apps/web/src/application/types.ts`، `apps/web/src/components/database/Database.tsx`، `components/settings/ListLayoutSettings.tsx`، `list/List.tsx`، `list/ListRow.tsx` و `list/ListRowPeekButton.tsx` تغییر کردند. `git diff --check` و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build و اجرای واقعی انجام نشدند. گام بعد: قرارداد CAS در مسیر همگام‌سازی و سازگاری واقعی layout دو کلاینت، سپس QA دو دستگاه، مجوز، موبایل، RTL و تم.


## P04.01 — ویژگی‌های مستقل کارت List در وب

- وب تنظیم `appflowy_gallery_view_settings.visible_property_ids` را مانند کارت List/Gallery در Flutter می‌خواند: مقدار غایب از visibility نما پیروی می‌کند، آرایهٔ خالی فقط عنوان را نگه می‌دارد و انتخاب صریح می‌تواند property پنهان در جدول را روی کارت نشان دهد. عنوان و فیلد گروه طبق رفتار موجود کارت حفظ می‌شوند.
- منوی «ویژگی‌های کارت» با انتخاب مستقل و بازنشانی به visibility نما، ترجمهٔ فارسی/انگلیسی، حالت فقط‌خواندنی و history اضافه شد. نوشتن کلیدهای ناشناخته را حفظ و metadata ناسالم را رد می‌کند؛ از همان صف، بازخوانی و کنترل مجوز موجود استفاده می‌کند. این به معنی CAS سروری یا یکسان‌شدن مدل List بومی وب و Grid-backed Flutter نیست.
- فایل‌های `apps/web/src/application/database-yjs/list-view-settings.ts`، `apps/web/src/application/types.ts`، `apps/web/src/components/database/list/List.tsx`، `apps/web/src/components/database/components/settings/ListLayoutSettings.tsx` و ترجمه‌های `apps/web/src/@types/translations/fa.json` و `en.json` تغییر کردند. JSON/CSV و `git diff --check` بررسی شد؛ تست، تحلیل TypeScript، build و اجرای واقعی انجام نشدند. گام بعد: قرارداد CAS در مسیر همگام‌سازی و سازگاری واقعی قالب دو کلاینت؛ QA دو دستگاه، مجوز، RTL و تم همچنان باز است.


## P04.01 — بازخوانی تنظیمات List/Gallery در برنامه

- پنجرهٔ تنظیمات Flutter حالا تغییر metadata نما را از `ViewListener` دنبال می‌کند؛ خواندن قدیمی با شمارنده کنار گذاشته می‌شود و هنگام ذخیره، بازخوانی تا پایان همان عملیات به تعویق می‌افتد. برای جابه‌جایی نما در کنترل‌های دسکتاپ و موبایل، پنجره با هویت controller کلیدگذاری می‌شود تا تعویض context نیز state قبلی را حمل نکند. در بازخوانی مجدد، وضعیت ویرایش از مجوز و قفل خوانده می‌شود و خطای ذخیره هنگام refresh حفظ می‌شود.
- فایل‌های `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/gallery_view_settings.dart`، `frontend/appflowy_flutter/lib/plugins/database/widgets/setting/database_setting_action.dart` و `frontend/appflowy_flutter/lib/plugins/database/tab_bar/mobile/mobile_tab_bar_header.dart` تغییر کردند. فقط parser دستور `dart format --output=none` و `git diff --check` بررسی شدند؛ تست، analyze، build و اجرای واقعی انجام نشدند.
- بررسی سرور legacy: `update_page` ابتدا `get_folder`/`build_folder` را می‌خواند و سپس `update_workspace_folder_data` تغییر CRDT را جداگانه منتشر می‌کند. مقایسه در این فاصله تضمین اتمی در برابر نویسنده‌های دیگر یا clientهای offline ندارد. گام بعد: قرارداد server-side که در مسیر اصلی همگام‌سازی و برای همهٔ نویسنده‌ها اعمال شود و در client قدیمی fail-closed بماند؛ QA هم‌زمانی، مجوز، تعویض نما و دو دستگاه هنوز باز است.


## P04.01 — پایداری و دسترسی تنظیمات و پیش‌نمایش List وب

- محدودهٔ cache تنظیمات به نشست، کاربر، فضای کاری و نما وابسته است؛ رویدادهای metadata، دسترسی و نشست آن را بی‌اعتبار می‌کنند و تا تأیید metadata پیش‌نمایش خاموش می‌ماند. نوشتن فقط کلیدهای تغییرکرده را حفظ و patch می‌کند، با بازخوانی و کنترل دوبارهٔ مجوز، قفل، نشست و تغییر مشاهده‌شدهٔ metadata؛ بین خواندن نهایی و نوشتن هنوز پنجرهٔ رقابت وجود دارد و این راهکار CAS سروری نیست.
- پیش‌نمایش سند فقط در محدودهٔ نشست، ردیف و نما نگهداری می‌شود؛ با تغییر مجوز/نشست پاک می‌شود، خواندن‌ها به چهار درخواست هم‌زمان محدودند و منبع ردیف برای بررسی سمت سرور ارسال می‌شود. در history سند زنده بازخوانی نمی‌شود؛ تصویر gallery، سقف ۱۲۰ بلوک/۲۴۰ نویسه و رعایت toggle بسته حفظ شده‌اند. این guardها اثبات امنیت یا همگام‌سازی عملی نیستند.
- فایل‌های `apps/web/src/application/database-yjs/list-view-settings.ts` و `apps/web/src/components/database/list/ListRowPreview.tsx` و اسناد P04 تغییر کردند. `git diff --check` و شمارش CSV بررسی شد؛ تست، تحلیل TypeScript، build، اجرای برنامه و QA روی سرور انجام نشدند. گام بعد: قرارداد و اجرای CAS اتمیک server-side، سپس سازگاری واقعی Grid-backed Flutter و List وب؛ QA revoke، account switch، history، sync و RTL/light/dark همچنان باز است.


## P01.08 — تکمیل بستهٔ ترجمه و RTL دسکتاپ/موبایل

- چند بستهٔ ثبت‌شدهٔ فارسی‌سازی به `main` منتقل شدند: تنظیمات حساب/Workspace، دعوت و اعضا، اعلان، مدیریت داده، انتشار سایت، پلن‌ها، تصویر و ابزارهای سند، sort و نماهای دیتابیس و ورودی URL. ۴۲۱ رشتهٔ فارسیِ غایب افزوده شد؛ هر ۱۳۱ برگ `editor` اکنون ترجمه دارد و مقادیر موجود `main` حفظ شدند. کنترل‌های درگیر از جهت‌گذاری و tokenهای فعلی design system استفاده می‌کنند؛ ورودی‌های URL در LTR می‌مانند.
- JSON و ساختار کلید/placeholderها با en-US ایستا بررسی شد؛ آزمون/analyze/build و QA واقعی RTL/LTR، تم روشن/تیره و اندازهٔ متن اجرا نشد. شمارش فعلی و شکاف‌های باقی‌مانده در `persian-rtl-audit.fa.md` ثبت شده‌اند.

## P04.01 — شناسایی مسیر ذخیرهٔ مشروط

- برای جلوگیری از پذیرش بی‌صدای شرط توسط Rust قدیمی، مسیر ذخیرهٔ مشروط metadata از event مجزای UpdateViewExtraIfUnchanged=61 استفاده می‌کند؛ payload بدون expected_extra/extra یا دارای تغییرهای دیگر رد می‌شود و event قدیمی شرط را نمی‌پذیرد. dispatcher قدیمی handler این نام را ندارد؛ خطای decode آن نیز به failure تبدیل می‌شود. codegen هر دو binding/event، تست نسخهٔ مختلط و CAS سروری هنوز بازند.
- فایل‌های `frontend/rust-lib/flowy-folder/src/event_map.rs` و `event_handler.rs` و `frontend/appflowy_flutter/lib/workspace/application/view/view_service.dart` تغییر کردند. بررسی نحو Dart/Rust و `git diff --check` انجام شد؛ تولید binding، تست، analyze، build، server و QA اجرا نشده‌اند. گام بعد: قرارداد و اجرای شرط اتمیک روی سرور و ارزیابی امن دادهٔ List میان کلاینت‌ها.


## P04.01 — شرط مقدار قبلی metadata در دستگاه

- زیرساخت metadata: درخواست UpdateView یک precondition اختیاری expected_extra دریافت می‌کند؛ Flutter مقدار قبلی ViewPB.extra را می‌فرستد و Rust مقایسه و update را زیر همان folder write lock انجام می‌دهد؛ ناسازگاری، Conflict بازمی‌گرداند. این فقط مسیرهای manager با همان lock را پوشش می‌دهد؛ همگام‌سازی و CAS واقعی چنددستگاهی/Cloud و backend قدیمی هنوز ایمن فرض نمی‌شوند. کد generated protobuf باید در build بعدی دوباره تولید شود؛ تست/build/runtime اجرا نشده‌اند.
- فایل‌های `frontend/rust-lib/flowy-folder/src/entities/view.rs`، `manager.rs`، `flowy-core/src/deps_resolve/folder_deps/mod.rs` و `frontend/appflowy_flutter/lib/workspace/application/view/view_service.dart` تغییر کردند. بررسی نحو Dart/Rust و `git diff --check` انجام شد؛ generate protobuf، تست، analyze و build اجرا نشدند. گام بعد: قرارداد مشترک server-side برای compare-and-swap و روشن‌کردن توانایی backend پیش از اتکا به شرط در کلاینت‌های مختلط.


## P04.01 — جلد صفحه در List وب

- وب: List بومی اکنون جلد موجود صفحه را با GalleryPreview و مسیر تصویر احراز‌شده به‌صورت thumbnail کنار عنوان نشان می‌دهد؛ show_cover در layout_settings[4] per-view فعال/غیرفعال می‌شود، غیبت کلید پیش‌فرض true است و metadata خراب، حالت فقط‌خواندنی و history جلوی نوشتن را می‌گیرند. تغییرها در undo و sync فعلی Yjs ثبت می‌شوند؛ اتصال تنظیمات به List سفارشی Flutter و QA اجرایی/مجوز هنوز باز است.
- فایل‌های `List.tsx`، `ListRow.tsx`، `ListRowLayout.tsx`، `ListSettingGroup.tsx`، `useListDisplaySettings.ts` و localeهای وب تغییر کردند؛ hook آیکن قبلی به نام display settings تغییر نام داد. تست، analyze، build، sync و QA اجرایی انجام نشدند. گام بعد: ادامهٔ قرارداد مشترک List و به‌ویژه مسیر خواندن metadata view و کنترل هم‌زمانی.


## P04.01 — آیکن List وب و قرارداد سازگاری

- وب: در List بومی، کنترل نمایش آیکن صفحه به تنظیمات نما متصل است و کلید show_icon در layout_settings[4] با تاریخچهٔ Yjs ثبت می‌شود؛ حالت فقط‌خواندنی و metadata خراب نوشتن را می‌بندند. این تنظیم با List سفارشی Flutter همگام نشده؛ قرارداد و معیارها در p04-list-web-flutter-compatibility.fa.md ثبت شده و runtime/QA باز است.
- فایل‌های `apps/web/src/components/database/list/useListShowIcon.ts`، `List.tsx`، `ListRow.tsx`، `ListRowLayout.tsx`، `ListSettingGroup.tsx` و ترجمهٔ fa/en تغییر کردند؛ `doc/p04-list-web-flutter-compatibility.fa.md` مسیر و موانع مدل مشترک را ثبت می‌کند. تست، analyze، build و QA اجرا نشده‌اند؛ گام بعد اتصال واقعی read/write میان مدل‌ها پس از تحقق معیارهای قرارداد است.



## P04.01 — تنظیمات مشترک و پیش‌نمایش List در وب

- وب از کلید Flutter یعنی `appflowy_list_view_settings` در `View.extra` استفاده می‌کند؛ تراکم compact/comfortable و پیش‌نمایش none/cover/content/image per-view هستند. ذخیره metadata تازه را می‌خواند، کلیدهای ناشناخته را حفظ می‌کند و چیزی را مهاجرت نمی‌دهد.
- content/image تنها نزدیک viewport سند را با درخواست سرور می‌خوانند؛ excerpt تا ۱۲۰ بلوک/۲۴۰ نویسه محدود است، اولین تصویر سند در حالت image می‌آید و در نبود تصویر متن fallback نمایش داده می‌شود. cover از جلد ردیف استفاده می‌کند. fa/en و RTL در این رابط موجودند.
- انتخاب `color_field_id` اکنون در تنظیمات وب نیز هست؛ propertyهای غیرعنوان Select/Multi-select پذیرفته می‌شوند و اولین option موجود مثل Flutter tint می‌دهد. سبک از block/surface tokenهای semantic theme استفاده می‌کند و مقدار سلول را تغییر نمی‌دهد. CAS واقعی بین PATCH وب و Flutter هنوز وجود ندارد.
- هنگام برگشتن به پنجره یا آشکارشدن آن، metadata تازهٔ List دوباره خوانده می‌شود تا تنظیمات تغییرکرده در Flutter بازتاب پیدا کنند؛ این کار refresh رویدادی است و همگام‌سازی زنده/CAS نیست. درخواست‌ها برای هر نما ادغام می‌شوند و پاسخ قدیمی روی تغییر محلی جدید اعمال نمی‌شود.
- کلیدهای ترجمه و JSON معتبرند و `git diff --check` موفق شد؛ تست/build و QA اجرایی/بصری اجرا نشده‌اند. QA revoke در حین بازبودن نما، همگام‌سازی چنددستگاهی، تم روشن/تاریک و بومی‌سازی کامل همچنان باز است.


## P04.01 — بهبود پیش‌نمایش تصویر List و Gallery

- List/Gallery image preview اکنون با پیمایش ترتیب سند تا ۲۰۰ بلوک تصویر را مستقل از سقف ۱۲ مورد Feed پیدا می‌کند و فرزندان Toggle بسته را نشان نمی‌دهد؛ پس از خواندن سند، preview فشرده ردیف و دسترسی view/سند را دوباره بررسی می‌کند. ترتیب/همگام‌سازی و مجوز Cloud نیازمند QA است؛ تصویر پس از ۲۰۰ بلوک به متن fallback می‌کند.
- فایل `row_document_preview.dart` تغییر کرد؛ Web، sync چنددستگاهی، QA runtime و دسترس‌پذیری هنوز بازند. تست و build به درخواست کاربر اجرا نشده‌اند. گام بعد: ادامهٔ P04.01 با رفع اختلاف رفتار Web و List، پس از بررسی مدل مشترک و مجوز.


## سایت معرفی و فروش — ۲ دسامبر ۲۰۲۶

- به درخواست کاربر و با اعلام او مبنی بر داشتن اجازه، snapshot مخزن رسمی `AppFlowy-Website@4bc92b9d` در `apps/website/` اضافه شد؛ در upstream فایل مجوز مشخصی پیدا نشد. راهنما و جدول مبدأها به‌روز شدند.
- سایت با برند و سرویس‌های رسمی وارد شده است؛ پیکربندی دامنه، ترجمه، قیمت، حساب و درگاه فروش محصول شخصی و QA عملیاتی باقی‌اند. build، نصب dependency و تست اجرا نشده‌اند.


## همگام‌سازی main — ۲ دسامبر ۲۰۲۶
- checkout اصلی از `f225933` تا `origin/main=33e8292` fast-forward شد؛ ۳۶ commit تازهٔ GitHub اجزای monorepo وب، Cloud، Collab و افزونه‌ها را وارد کردند. این دریافت بدون merge یا بازنویسی اجباری انجام شد؛ تغییر جاری P04.01 پس از همگام‌سازی دوباره اعمال شده و روی همین `main` است.
- تغییر قبلی P04.01 — کنترل visibility گروه‌های Gallery/List در commit `6d347ae3` روی GitHub main push شد. کار جاری همین فاز: افزودن حالت تصویر به preview فشردهٔ List.

## ساختار monorepo — ۲ دسامبر ۲۰۲۶

- به درخواست کاربر، ۱۶ snapshot رسمی با subtree به پوشه‌های `apps/`, `services/`, `packages/`, `integrations/`, `clients/`, `templates/` و `docs/` اضافه شد. مبدأ و commit هرکدام در `scripts/monorepo/upstreams.csv` و نحوهٔ به‌روزرسانی و محدودیت‌ها در `doc/monorepo-guide.fa.md` است.
- Cloud متن‌باز آرشیو است؛ سرور رسمی جدید تجاری است. Website بدون مجوز بازنشر مشخص وارد نشده است. dependencyهای pinشدهٔ Flutter/Rust تغییر نکرده‌اند؛ Web، سرور و برنامهٔ شخصی هنوز به‌صورت اجرایی یکپارچه یا تأیید نشده‌اند.
- گام بعد: تعیین سرور و نسخه‌های سازگار، طراحی اتصال محلی بدون secret، ارزیابی مسیرهای dependency و QA کامل sync/ACL/RTL. توکن موجود در نمونهٔ تست upstream Cloud از تاریخچهٔ snapshot ارسالی حذف و با مقدار ساختگی جایگزین شد؛ build، تست و اجرای Cloud در این نوبت انجام نشده است.


## بازبینی ایمنی ادغام — ۱ دسامبر
- P06: ساخت ردیف از قالب پیش از نوشتن هر مقدار موجود و محتوای سند، قفل/مجوز view را دوباره می‌خواند و شناسه و نوع فیلد را بررسی می‌کند. در خطا پاک‌سازی فقط پس از بررسی دوبارهٔ مجوز انجام می‌شود؛ اگر مجوز قابل تأیید نباشد پیام احتمال باقی‌ماندن ردیف ناقص نمایش داده می‌شود. فایل `database_templates_dialog.dart`؛ `git diff --check` بررسی شد و تست/analyze/build اجرا نشده‌اند. این مراحل اتمی نیستند، مجوز backend همچنان لازم است و پاسخ DeleteRows به‌تنهایی حذف قطعی یا پاک‌شدن سند فرزند را ثابت نمی‌کند؛ QA تعارض/rollback باز است.
- P06: قالب‌های دارای شناسهٔ تهی/نامعتبر یا تکراری و metadata غیرشیء دیگر به شناسهٔ تصادفی یا فهرست خالی تبدیل نمی‌شوند؛ بارگیری با خطا متوقف می‌شود تا ویرایش یا حذف روی شناسهٔ اشتباه انجام نشود. برخورد احتمالی شناسهٔ قالب تازه با قالب موجود نیز ذخیره را متوقف می‌کند. فایل `database_templates_dialog.dart`؛ `git diff --check` بررسی شد و تست/analyze/build اجرا نشده‌اند. QA دادهٔ قدیمی و خطای بارگیری باز است.
- P06: ویرایش قالب ردیف اکنون مقدارهای پیش‌فرض فیلدهایی را که ادیتور فعلی نمایش نمی‌دهد و کلیدهای ناشناختهٔ خود قالب را هنگام ذخیره نگه می‌دارد؛ مقدار فیلد قابل‌ویرایش همچنان با انتخاب کاربر پاک یا جایگزین می‌شود. دادهٔ پیش‌فرض غیر Map به‌جای تبدیل به فهرست خالی با خطای بارگیری رد می‌شود. فایل: `database_templates_dialog.dart`. `git diff --check` بررسی شد؛ تست، analyze، build و QA اجرا نشده‌اند؛ سناریوی نسخهٔ قدیمی/جدید و حذف property باز است.
- P06: اجرای دکمهٔ قالب، شناسهٔ بلوک را پیش از انتظار ثبت و بلوک را پس از بررسی مجوز و درست پیش از درج دوباره پیدا می‌کند. پنجرهٔ قالب دیتابیس پس از انتظار مجوز، بسته‌بودن خود را بررسی می‌کند؛ ذخیره فهرست را با نسخهٔ بارگیری‌شده مقایسه و در صورت تغییر، بازنویسی را رد می‌کند و بازبارگذاری صریح دارد. این مقایسه تراکنش چنددستگاهی نیست؛ تغییر بین خواندن و نوشتن همچنان به CAS در backend نیاز دارد. تست/analyze/build اجرا نشده‌اند؛ QA تعارض، قفل و lifecycle باقی است.
- P10: guard مستقل snapshot ادغام شد. Local ریشهٔ workspace و مسیر قابل‌مشاهدهٔ سند را می‌سنجد؛ Server عضویت تازه و دسترسی خواندن همان سند را از backend می‌گیرد و درخواست‌های history را دوباره بررسی می‌کند. Cloud/Guest/revoke و race پس از آخرین gate هنوز QA نشده‌اند؛ Server restore تا قرارداد write ACL و revision/CAS بسته است.
- P04: مسیر additive summary/page Rust در Flutter Gallery/List متصل است. بازبینی race نشان داد خواندن اولیهٔ `DatabaseController._loadGroups` می‌توانست خارج از نسل refresh اعمال شود؛ این شاخه هر دو را از `RequestGeneration` مشترک عبور می‌دهد، نتیجه و خطای دیررس را نادیده می‌گیرد و درخواست صفحهٔ گروه را به چهار مورد هم‌زمان محدود می‌کند. حذف صریح از اعلان grid انتخاب را پاک می‌کند و ID درج‌شدهٔ مجدد (جابه‌جایی) حفظ می‌شود. storage/query هنوز eager است؛ تست race افزوده شده ولی تست/analyze/build پس از پایان کدنویسی P04 طبق صف اجرا می‌شود. ممیزی مسیر ردیف روی `80dfcbe` نشان داد `GetDatabase` همهٔ RowOrderها را در `DatabasePB.rows` می‌فرستد و سپس Rust همه را در batchهای ۱۰تایی hydrate و بعد filter/sort می‌کند؛ `GridEvent.loadMoreRows` فقط پنجرهٔ نمایشی را ۲۵ تا زیاد می‌کند. eventهای insert/visibility/reorder index مطلق یا ترتیب کامل دارند و با cache sparse سازگار نیستند. قرارداد cursor/snapshot سراسری و revision اتمیک هنوز وجود ندارد؛ جزئیات و گام محدود Grid بدون filter/sort/group در `database-view-pagination-contract.fa.md` ثبت شد.
- P03.04/P09: اگر لینک داخلی AppFlowy به mention تبدیل نشود، paste آن را به متن ساده نگه می‌دارد و پیش‌نمایش شبکه‌ای درخواست نمی‌کند؛ URL داخلی ردشده به سرویس preview خارجی فرستاده نمی‌شود. مجوز مؤثر Cloud، تازگی cache اشتراک، ارث‌بری صفحهٔ مشترک و QA چندنقشی همچنان بازند.
- ۱ دسامبر — P04.01 storage paging: برش کدی امن روی `7f4d0d1` پیدا نشد؛ `get_all_row_orders()` revision اتمیک ندارد و `RowCache` dense اعلان absolute-index را اعمال می‌کند. قرارداد پیشنهادی `OpenViewRowsSnapshot=179`، `GetViewRowsPage=180` و `DidInvalidateViewRowsSnapshot=88` با fallback صریح full در `doc/database-view-pagination-contract.fa.md` ثبت شد؛ شماره‌ها هنوز رزرو/پیاده نشده‌اند. برای storage واقعی ابتدا `AppFlowy-Collab` باید snapshot/range پایدار بدهد و بعد Flutter به PagedRowCache مهاجرت کند. این نوبت فقط بازبینی ایستا بود؛ تست، analyze، build و Cloud طبق درخواست اجرا نشدند.

تاریخ: ۲ دسامبر ۲۰۲۶ — مبنای remote: `origin/main=7f4d0d1`

## snapshot هماهنگی کاتالوگ — ۱ دسامبر ۲۰۲۶
- مبنای تازه پس از fetch: `origin/main@7f4d0d1c` (commit `7f4d0d1c02e8ce43eead3ff6e67f41f211b27443`)؛ گزارش کاربر از `5808201` درست بود، سپس origin/main با `eafe6f2`, `bac02dd`, `278296e`, `ee6f4a1` و `7f4d0d1` جلو رفت. checkout اصلی اکنون clean و هم‌تراز با origin است؛ ماتریس بر اساس inventory همین HEAD به‌روز شد.
- شواهد merge اصلی شامل `5a331da`, `645b3d7`, `7f23685`, `ae9da52`, `43bd33b`, `7e684e5`, `2186dd8`, `de7eadf`, `4017dcb`, `9355f7a`, `b257e4a`, `80dfcbe`, `5808201`, `eafe6f2`, `bac02dd`, `278296e`, `ee6f4a1` و `7f4d0d1` است؛ ماتریس وضعیت هر ردیف و فاصلهٔ هر شاخه را نسبت به origin/main@7f4d0d1 نشان می‌دهد.
- آمار inventory همچنان ۷۱ موجود/معادل، ۱۲۲ بخشی، ۱۲۶ غایب، ۷ خارج از دامنه است. از ۷۱ موجود، ۲۳ مورد یادداشت QA/باقی‌ماندهٔ باز دارد؛ ۲۷۱ ردیف پیگیری، ۴۸ ردیف بدون کار کدنویسی تازه، و ۷ ردیف خارج از دامنه هستند.
- کارهای ادغام‌شده تکرار نشوند: P02؛ Find/Replace در CSV خط ۱۲۶ / رکورد ۱۲۵ با `5808201`؛ پیش‌نمایش متن List در خط ۱۶۵ / رکورد ۱۶۴ با `eafe6f2`؛ قرارداد storage paging در Gallery/List با `278296e` (فقط قرارداد، نه پیاده‌سازی backend)؛ معیارهای سازگاری Location با `bac02dd` (بدون Location field یا Map view).
- بستهٔ P05 RichText در `codex/p05-richtext-title-audit-7f4d0d1` اکنون تا HEAD `4a47041` پیش رفته و نسبت به `origin/main@7f4d0d1` ده commit جلو و صفر عقب است. commit `4a47041` قرارداد query نوع‌دار Formula/Rollup را ثبت می‌کند؛ قرارداد روی شاخه است، نه main. worktree پاک نیست و یک تغییر ثبت‌نشده در `frontend/appflowy_flutter/lib/plugins/database/application/formula/formula_expression.dart` دارد؛ آن تغییر خارج از commit گزارش‌شده است و باید حفظ و جداگانه بازبینی شود. UI/query Rust یا migration در commit قرارداد پیاده نشده؛ تست/build اجرا نشده و runtime QA همچنان باز است. تغییر `da2212e` دربارهٔ جداسازی readOnly عادی از backing محاسباتی و بررسی دوبارهٔ قفل در flush debounce با guard مسیر row-page-button در main هم‌پوشانی ندارد.
- P05 row-page-button guard در `7f4d0d1` ادغام شد و در این شاخه تکرار نمی‌شود. گپ Chart مستقل است: در خط ۵۹ / رکورد ۵۸، `ChartPage._filterFields` باید `shouldProtectRichTextField` را برای metadata Formula/Rollup خراب/ناشناخته اعمال کند. این مورد به چت/شاخهٔ P04.04 `codex/p04-04-chart-richtext-guard-ee6f4a1` سپرده شد؛ کار روی main پایهٔ 7f4d0d1، commit هنوز ثبت نشده و تست/build اجرا نشده است.
- P05 query audit برای P05.03: `FieldType.canCreateFilter`/`canCreateSort` اکنون RichText را می‌پذیرند؛ Formula/Rollup در metadata ارزیابی می‌شوند، نه cell backing. P05 مالک معنای خروجی typed و قرارداد evaluator است؛ commit `4a47041` فایل `doc/p05-computed-query-contract.fa.md` را ثبت کرده و هنوز pending main است. شاخه نسبت به `origin/main@7f4d0d1` ده commit جلو و صفر عقب است؛ worktree یک تغییر ثبت‌نشده در `formula_expression.dart` دارد. P04.01 مالک FilterEditor/SortEditor و view API integration است. ارزیابی باید با snapshot/revision پایدار و پیش از pagination انجام شود؛ تا evaluator آماده نشده computed backing نباید مثل Text query شود. قرارداد، پیاده‌سازی نیست و هیچ query UI/Rust یا migration در commit قرارداد تغییر نکرده است.
- شاخه‌های P03 block-link، Mermaid، P08 (`66d0954`؛ ۱۲ commit جلو روی پایهٔ `7f4d0d1`)، P09 ACL/Sync و P04 storage paging همچنان pending و پوشش main محسوب نمی‌شوند. شاخهٔ تازهٔ P08 clean است؛ شاخهٔ قدیمی `df60b63` پنج فایل محلی تغییرکرده دارد و حفظ شده است. `208ee36` در P09 با P03 block-link هم‌پوشانی مجوز دارد و بازبینی امنیت/fail-closed پیش از ادغام لازم است. فاصله و وضعیت worktree هر شاخه در ماتریس آمده است.
- P08 در ردیف‌های فیزیکی ۱۲۷/۱۲۸/۱۳۰ (رکوردهای ۱۲۶/۱۲۷/۱۲۹) تا `66d0954` پیش رفته: Relation question با جست‌وجوی محلی، سقف انتخاب، `canReadPage` پیش/پس از submit و rollback؛ custom cover با upload bytes در Cloud و app-data در Local بومی و preview موقت. چون Duplicate View، `view.extra.clone()` را نگه می‌دارد، فایل قبلی در replace/remove حذف نمی‌شود؛ فایل تازه در شکست save پاک می‌شود و نبود reference-count می‌تواند فایل یتیم بسازد. پاک‌سازی best-effort upload/cache پس از rollback حفظ شده است. اگر `create_row_in_view` موفق اما `get_row_detail` خالی/نامشخص باشد، dialog قفل می‌شود تا پاسخ تکراری نسازد؛ idempotency بین بازکردن مجدد فرم/دستگاه‌ها همچنان باز است. شاخهٔ `codex/p08-forms-main-ee6f4a1` clean و ۱۲ commit جلو از `7f4d0d1` است؛ بدون merge/push. JSON/CSV/۹۵ کلید locale و `git diff --check` پاک؛ تست/build/codegen/Cloud اجرا نشده‌اند. People schema، Local Web persistence، Public/notification backend و QA cleanup/runtime/mobile/permission/theme/direction بازند.
- الگوی هماهنگی: هر چت روی حوزهٔ ثابت خود و بسته‌های معنادار کار کند؛ از خردکردن کار به micro-taskهای پی‌درپی و pingهای تکراری برای rebase/update پرهیز شود. worktreeها تا پایان اجرای ویژگی حفظ شوند و ادغام به‌صورت گروهی در مرحلهٔ پایانی انجام شود؛ تا آن زمان merge/push موازی نداریم.
- همهٔ UIهای تازه باید از design tokenهای همین پروژه استفاده کنند و روشن/تیره، `fa/en`، `RTL/LTR` و accessibility را حفظ کنند. تست/build/Cloud در این نوبت اجرا نمی‌شوند. هیچ merge یا push موازی انجام نمی‌شود.

این فایل صف اجرایی ایجنت‌هاست؛ [نقشهٔ راه تفصیلی](notion-feature-parity-roadmap.fa.md) تاریخچه و جزئیات فنی را نگه می‌دارد. [CSV ۳۲۶ قابلیت](notion-feature-inventory-326.fa.csv) و [شکاف‌ها](notion-feature-gap-register.fa.md) مرجع پوشش قابلیت‌ها هستند، نه آمار تست runtime. قابلیت‌های نسخهٔ توزیعی AppFlowy که در checkout وجود ندارند نیز جزو دامنه‌اند. قبل از شروع هر فاز، آیتم‌های CSV مرتبط را دوباره از روی کد ممیزی کن؛ پس از پیاده‌سازی وضعیت و شاهد را در CSV و gap register نیز اصلاح کن. عناوین کاتالوگ ثابت‌اند مگر ممیزی جدید مستند شود.

## کار جاری به درخواست صریح کاربر — P13.03 ویرایش AI محلی
- P13.02 runner محلی دستی با BYOK، تعریف عامل، MCP مجاز، رضایت ارسال، preview، cancel و history محدودِ قابل حذف را فراهم می‌کند؛ retry با prompt فقط‌حافظه آماده می‌شود و خروجی کاملِ تا سقف در preview صفحه‌ای است. P13.03 ویرایش انتخاب چند بلوک متنی پیوسته یا محل مکان‌نمای صریح را اضافه می‌کند. فقط متن دقیق selection و label قالب‌بندی می‌رود؛ opt-in زمینه فقط متن کامل همان بلوک‌های انتخاب‌شده را می‌فرستد و بلوک مجاور را نمی‌خواند. MCP خاموش است و نتیجه در تاریخچهٔ اجرا ثبت نمی‌شود.
- preview قبل/بعد در desktop و mobile، با نمایش قالب‌بندی/پیوند پشتیبانی‌شده ارائه می‌شود. سقف انتخاب ۶۴ بلوک/۲۵۶ run است؛ پاسخ ساختاریافته باید تعداد و ترتیب همان بلوک/runها را حفظ کند. مجوز، workspace، selection/anchor و snapshot Delta/attribute هر بلوک درست پیش از ارسال و اعمال دوباره بررسی می‌شوند؛ هدف stale/ساختار ناشناخته fail-closed رد می‌شود. یک transaction editor را یک بار apply می‌کند و undo دارد. کد، fa/en، RTL و جزئیات محدودیت در `notion-agent-runtime-contract.fa.md` و ممیزی P11/P13 ثبت می‌شوند.
- این فقط action ویرایش محلی و دستی است: trigger، زمان‌بندی، shared Agent، Cloud history، web و persistence/atomicity سروری ادعا نمی‌شود. تست، analyze و build اجرا نمی‌شوند؛ فقط diff-check، parse/کلید/placeholder ترجمه و صحت ساختاری CSV انجام می‌شود.

## وضعیت و نقطهٔ ادامه
- فاز فعال توسعهٔ محلی: **P04 — Database Views**؛ P03 به تحویل کد محلی رسیده ولی QA اجرایی، دسترس‌پذیری پلتفرمی، سند بزرگ و sync باز است؛ موارد ابری به مرحلهٔ پایانی منتقل شدند (درخواست کاربر). P01 به نقطهٔ تحویل کد رسیده اما P01.06b/07/08 و تأیید runtime همچنان باز و مستقل هستند.
- P07 Map در شاخهٔ مستقل `codex/p07-map-full-7f4d0d1` یک نمونهٔ app-level روی URL field/cell سازگار پیاده می‌کند: renderer دسکتاپ/موبایل، انتخاب Map by و ساخت صریح Place، ویرایش نشانی/مختصات و ذخیرهٔ ردیفی، OSM tile با attribution/cache، marker و بازکردن ردیف، جست‌وجوی محلی عنوان/نشانی/مختصات، ساخت صفحه و پنل‌های موبایل Map/Places؛ rendering تا ۱۰۰ ردیف است. مکان فقط با مختصات صریح pin می‌شود؛ جست‌وجوی نشانی به geocoder وصل نیست. این **تأیید یا ادغام P07 نیست**: FieldType بومی Location، geocoding/current location، filter/sort اختصاصی و QA بازند؛ Flutter 3.27.4 موجود است اما `flutter pub get` به‌علت رد دسترسی pub.dev موفق نشد و lockfile هنوز dependencyهای `flutter_map`/`latlong2` را ندارد. فایل‌های Dart قالب‌بندی شدند؛ تست/analyze/build اجرا نشدند. جزئیات و گام بعد در [گزارش P07 Map](p07-map-parity-design.fa.md) و row 174 CSV است.
- نقطهٔ ادامه (۲ دسامبر): P04.01 همچنان فاز فعال است. Gallery/List و Grid، Board، Calendar و Timeline حالت بازشدن Center/Side/Full page را per-view ذخیره می‌کنند؛ کنترل موبایل برای Grid/Board/Calendar/Timeline موجود است و Gallery/List/Feed تنظیمات اختصاصی دارند. تنظیمات کارت Board، Calendar و Timeline اکنون visibility مستقل property را در metadata همان نما ذخیره می‌کنند؛ هر سه روی موبایل هم قابل دسترسی‌اند و تغییر metadata کارت‌ها را زنده به‌روزرسانی می‌کند. Gallery/List گروه‌بندی‌شده صفحهٔ اول ۲۴تایی را از API صفحهٔ Rust می‌گیرند؛ summary/count/revision ابتدا خوانده می‌شود و اعلان ردیف cache همان گروه را invalid و دوباره بارگیری می‌کند، درحالی‌که اعلان ساختار گروه summaryها را تازه می‌کند. `GetGroups` legacy برای consumerهای دیگر حفظ شده است. این اتصال فقط payload تکراری `GroupPB.rows` را کم می‌کند: `DatabasePB.rows`، `GridBloc.rowCache` و محاسبهٔ group در Rust همچنان همهٔ ردیف‌ها را materialize می‌کنند؛ صفحه‌بندی کامل storage/query هنوز نیست. تنظیم شروع هفته/آخرهفته در چیدمان ماه Calendar اعمال می‌شود و Outline از heading داخل Toggle بسته به آن پیمایش می‌کند. کنترل نمایش/پنهان‌کردن گروه‌های مقدار‌دار Gallery/List اکنون در popover با summaryهای سبک Rust و `GroupBackendService.updateGroup` انجام می‌شود؛ پیش از تغییر، دسترسی و قفل دوباره بررسی می‌شود و گروه بدون مقدار همچنان کنترل جداگانهٔ خود را دارد. native List، صفحه‌بندی کامل storage، QA پلتفرم و سند بزرگ بازند. Cloud در صف پایانی است.
- ۲ دسامبر — Relation picker: در `collab-database@4dfccef` آرگومان `get_all_rows(10, None)` اندازهٔ chunk است، نه سقف ۱۰ ردیف؛ stream تمام row orderهای دیتابیس مقصد را برمی‌گرداند. picker اکنون نتایج بارگیری‌شده را در دسته‌های نمایشی ۵۰تایی نشان می‌دهد و جست‌وجو کل فهرست را می‌گردد؛ loading/error/retry و fa/en اضافه شدند. تست pure paging نوشته شد؛ Flutter/Dart در PATH نیست و suite/analyze/build اجرا نشدند. JSON ترجمه parse و `git diff --check` بررسی شد. دریافت همهٔ ردیف‌ها هنوز eager است؛ اگر QA دیتابیس بزرگ افت کارایی نشان داد، گام بعد API cursor/query سمت Rust است. Relation دوطرفه طبق schema/handler فعلی کامل نیست و قرارداد Collab لازم دارد.
- وضعیت build مک در ۳۰ نوامبر: Release `production-mac-arm64` روی commit `adfbc54f394f` موفق شد؛ Flutter/Xcode بستهٔ ۲۰۶٫۴ مگابایتی ساخت و همان نسخه باز شد. مسیر: `/Users/sepehr/Library/Caches/AppFlowy/github-main-build/frontend/appflowy_flutter/build/macos/Build/Products/Release/AppFlowy.app`. تست‌های محصول اجرا نشدند؛ هشدار `json_annotation` و هشدارهای CocoaPods دربارهٔ media_kit/xcconfig غیرمسدودکننده بودند. لاگ: `build-adfbc54f394f-20261130-144659.log`.
- وضعیت build مک در ۱ دسامبر: تلاش روی `79378dcc9f26` پیش از Dart در Rust متوقف شد؛ `flowy-document/src/manager.rs:682` به‌علت ابهام نوع integer در `written_chars.saturating_add` با E0689 شکست خورد. شمارنده‌ها به `usize` صریح تغییر کردند و تست سقف ۶۰۰۰ نویسهٔ Unicode اضافه شد؛ تست هدفمند Rust با `--features dart` یک از یک موفق شد، build macOS اصلاحی هنوز pending است.
- وضعیت build مک بعد از اصلاح Rust: Rust release با موفقیت عبور کرد، اما codegen روی commit `200cca8f5b0a` در `timeline_page.dart:1631` به‌علت ویرگول اضافی پس از گروه named parameters شکست خورد. ویرگول حذف شد؛ `dart format --output=none` روی ۱۱۸ فایل Dart تغییرکرده exit 0 داد (فقط parser اجرا شد، formatting نوشته نشد). بیلد با نسخهٔ اصلاح‌شده هنوز اجرا نشده است.
- وضعیت اصلاحات کامپایل Flutter در ۱ دسامبر: در build commit `37fea69f0510` خطاهای API/import در Board، Calendar، Gallery، Feed، Import و Page Style پیدا و اصلاح شدند؛ شامل import `DatabasePageOpenMode`، شناسهٔ nullable رویداد و نام پارامتر locale در Calendar، کپی `GroupPB`، انتظار برای ذخیرهٔ visibility در Feed و importهای Log/toast/Bloc/Haptic. فایل‌های کد تغییرکرده: `frontend/appflowy_flutter/lib/plugins/database/board/presentation/board_page.dart`، `frontend/appflowy_flutter/lib/plugins/database/calendar/presentation/calendar_page.dart`، `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/feed_page.dart`، `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/gallery_page.dart`، `frontend/appflowy_flutter/lib/workspace/presentation/home/menu/sidebar/import/import_panel.dart`، `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/page_style/page_style_bottom_sheet.dart` و `_page_style_cover_image.dart`. روی checkout بیلد جداگانه با codegen آماده، همین منابع اعمال شدند؛ پس از اصلاح cascade ردیف‌های Gallery، `flutter build macos --release --no-pub` موفق شد و بستهٔ ۲۰۷٫۴ مگابایتی ساخت. اجرای artifact انجام نشد. `flutter analyze --no-pub` روی checkout اصلی exit 1 داد، چون protobufهای تولیدشدهٔ آن checkout قدیمی بودند و Gallery را با API تولیدشدهٔ ناهماهنگ تحلیل می‌کرد؛ نتیجهٔ build با codegen آماده معتبرتر است. build کامل helper روی شاخهٔ به‌روز‌شدهٔ GitHub و اجرای برنامه، اقدام بعدی است. تست محصول برای این اصلاحات افزوده یا اجرا نشد.
- وضعیت build helper در ۱ دسامبر: build نسخهٔ `1e0794248731` موفق شد و برنامه اجرا شد. در build نسخهٔ `19a6eb31f6ca`، اصلاح `AppFlowyGroupData.headerData.groupName` خطای قبلی Board را برطرف کرد؛ خطای بعدی در `grid_inline_sub_items.dart:153` بود، چون `easy_localization` نوع `TextDirection` از intl را با ثابت‌های بزرگ‌نویس وارد می‌کرد و `rtl` Flutter را می‌پوشاند. import به `hide TextDirection` تغییر کرد تا enum Flutter استفاده شود. این اصلاح هنوز با build کامل macOS تأیید نشده است. لاگ شکست: `/Users/sepehr/Library/Logs/AppFlowy/build-19a6eb31f6ca-20261201-164128.log`; اقدام بعدی push اصلاح و build/open نسخهٔ آخر main است.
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
- [ ] P01.08 بازبینی واقعی صفحات workspace، editor، database، settings، share، dialogs در Light/Dark و فارسی RTL/انگلیسی LTR؛ ثبت اختلاف و اصلاح. موجودی مرحله‌ای ترجمه/RTL در [ممیزی فارسی](persian-rtl-audit.fa.md) نگهداری می‌شود؛ میانبر، حساب، مدیریت داده، منوی تنظیمات و اعلان‌ها ترجمه شده‌اند؛ کلیدهای مستقیم‌ارجاع‌دار `document` و کل `editor` نیز پوشش داده شده‌اند. نوار نمایش تصویر با `PositionedDirectional` و فلش قبلی/بعدی متناسب با RTL اصلاح شده است. فیلد URL و ورودی‌های LTR مشخص شده‌اند و منو/فاصله/ترازبندی صفحات جهت‌دار شده است. QA تصویری، هدف لمسی ۴۴، text scaling، keyboard navigation و کاهش حرکت باز است.
- ۲ دسامبر — P01.06b (شاخهٔ ایجنت ۲): AFBaseButton بازخورد pressed برای Enter/Space و پاک‌سازی در key-up/از دست‌رفتن فوکوس دارد؛ رفتار فعال‌سازی روی key-down حفظ شد. StyledDialog حداقل عرض را در maxWidth کوچک محدود می‌کند، برچسب dismiss از MaterialLocalizations و زمان transition از تنظیم کاهش حرکت می‌آید. در وب Button حلقهٔ فوکوس معنایی و pressed با motion-safe، Input حلقهٔ focus یک‌پیکسلی و تقدم رنگ خطا، Dialog/AlertDialog جای‌گیری منطقی close/header و کاهش حرکت، و DropdownMenu فاصلهٔ منطقی RTL، جهت فلش، حداقل ۴۴ برای pointer:coarse در ردیف‌های اصلی/رادیو/زیرمنو و سقف ارتفاع زیرمنو با حاشیهٔ معنایی دارند. مصرف‌کننده‌های نمونه: RenameModal، DocumentWidthMenu، Properties، Calendar، RemoveAccessConfirmDialog، NavigatorCustomDialog و SettingsAlertDialog. تست widget دکمهٔ Flutter و دو تست کلاس وب اضافه شد؛ در این محیط checkout/Flutter/pnpm و مشاهدهٔ بصری در دسترس نبود و تست‌ها/بیلد اجرا نشدند. بررسی بعدی: `flutter test test/notion_shared_components_test.dart` در packages/appflowy_ui و `pnpm exec jest src/components/ui/__tests__/button.test.tsx src/components/ui/__tests__/dropdown-menu.test.ts --runInBand --no-coverage` و `pnpm type-check` در apps/web؛ QA RTL/LTR، تم روشن/تیره/سفارشی، text scale و coarse pointer و منوهای تودرتو. badge/tag، context menu مستقل، کنترل‌های ثابت دیگر و QA کامل همچنان باز؛ وضعیت کاتالوگ تغییر نکرد.
- ۲ دسامبر — P01.06b بستهٔ دوم وب: PasswordInput کنترل native قابل Tab/Enter/Space و برچسب فارسی/انگلیسی و aria-pressed دارد؛ کنترل نمایش رمز submit نمی‌کند. PasswordInput/SearchInput از focus-within، خطا و disabled روی wrapper و callback داخلی استفاده می‌کنند. Switch از جهت RTL، focus semantic و motion-safe، Progress از motion-reduce استفاده می‌کند. تست password و progress به‌روز و دو JSON ترجمه parse شدند؛ تست، build، TypeScript، QA و تعامل واقعی تأیید نشده‌اند. contrast و touch target و visual parity باز هستند. وضعیت inventory ثابت است.
- ۲ دسامبر — P01.06b بستهٔ دوم Flutter: GuestTag از spacing/radius تم استفاده می‌کند؛ empty/loading/error صفحات اشتراکی با ترجمهٔ fa/en-US در asset و canonical، اسکرول، رنگ خطای معنایی و اعلان screen reader بهبود یافت؛ inset لیست جهت‌دار شد. Context menu متن Flutter با جداکنندهٔ گروه و تلاش برای نمایان نگه‌داشتن گزینهٔ فعال هنگام پیمایش صفحه‌کلید اصلاح شد؛ handlerهای فعلی و guard مجوز تغییر نکردند. Design System CI برای push شاخهٔ ایجنت ۲ فعال شد. JSON چهار فایل ترجمه parse شد؛ تست، build، QA و تعامل واقعی تأیید نشده‌اند. Context menu editor/RTL، کنترل‌های فرم، contrast، هدف لمسی و visual parity نیازمند QA واقعی‌اند. وضعیت inventory ثابت است.
- ۲ دسامبر — P01.07 رفع خطاهای CI: run 46965289569 پکیج appflowy_ui را اجرا کرد (۱۳ موفق، ۲ ناموفق: pressed پس از unfocus و Home/End در Dropdown طولانی RTL/scale=2)؛ job flowy_infra_ui موفق گزارش شد. AFBaseButton به تغییر primary focus و تعویض FocusNode واکنش می‌دهد و رنگ pressed صفحه‌کلید را فقط برای primary focus اعمال می‌کند؛ تست با انتقال صریح فوکوس به کنترل دیگر دقیق شد. Dropdown با viewport دارای ارتفاع محدود و ListView ثابت (بدون shrinkWrap) و مالک فوکوس واحد، پیمایش و reveal پس از layout را اصلاح می‌کند؛ تست گزینهٔ انتخاب‌شدهٔ خارج viewport اضافه شد. Design System CI همچنین job وب با pnpm 10 از packageManager و lockfile و تست‌های مشترک Jest دارد. نتیجهٔ اجرای جدید و QA بصری/بیلد macOS همچنان باز است؛ وضعیت ۳۲۶ عنوان تغییر نکرد.
- ۲ دسامبر — P01.07: run 46965914534 وب ۳۰/۳۰ و legacy ۵/۵ موفق، appflowy_ui ۱۴/۱۶ موفق؛ pressed رفع شد، دو تست reveal فهرست طولانی ناموفق ماند. علت محتمل clipping در ShadPositionDelegate: اگر هیچ طرف trigger برای منوی ۳۰۰px کافی نباشد، positionDependentBox ممکن است منو را بیرون viewport ببرد. برای anchor دارای targetGap ارتفاع child به بیشترین فضای آزاد یکی از دو طرف محدود شد؛ سایر anchorها دست‌نخورده، scroll offset مستقل و Home/End روی extents واقعی. تست هندسه و assert محدودهٔ دید و انتخاب pointer اضافه شدند. وب: عرض منو محدود به فضای Radix، focus textarea و reduced motion/عرض tooltip اصلاح شد. نتیجهٔ CI جدید، تست browser CSS و QA بصری/بیلد هنوز تأیید نشده؛ inventory تغییر نکرد.
- ۳ دسامبر — P01.06b/07: run 46967173133 هر سه job سبز (Web ۳۰، appflowy_ui ۱۷، legacy ۵؛ جمع ۵۲). اکنون Tag مشترک وب radius معنایی و truncate، TagsInput حذف native با label فارسی/انگلیسی و focus، هدف coarse ۴۴، guard disabled/readOnly و IME، و حفظ handler شناسه‌های واقعی SelectOptionCellMenu دارد؛ badge فیلتر focus و RTL و هدف لمسی گرفت. Flutter محاسبهٔ contrast 4.5 برای Tag/GuestBadge به helper مشترک منتقل شد، remove دارای tooltip و درخواست هدف ۴۴ است؛ تست رنگ و تست TagsInput اضافه شد. CI مسیر select-option را هم پوشش می‌دهد. نتیجهٔ تست جدید و QA بصری/بیلد هنوز باز؛ اثر constraints والد در Flutter و تم‌های سفارشی وب نیازمند بررسی واقعی است. شمارش inventory ثابت.
- ۳ دسامبر — P01.06b/07 تم و فرم: run 46971077773 هر سه job سبز (وب ۴۰، appflowy_ui ۱۹، legacy ۵). مسیر واقعی appearance در app_widget برای تم غیرپیش‌فرض اکنون با adaptMaterialTheme رنگ‌های surface/text/outline/accent را از Material انتخابی به semantic tokens منتقل می‌کند؛ پیش‌فرض و font/spacing و status/badge palette حفظ می‌شوند. کنتراست متن اصلی/ثانویه و onFill بررسی می‌شود؛ همهٔ رنگ‌های status و hover یا تمام تم‌های سفارشی هنوز audit نشده‌اند. CustomTheme JSON stub مستقل و بدون consumer همچنان خارج این اتصال است. AFTextField enabled/readOnly، focus error، پیام live، هدف ارتفاع موبایل، مالکیت controller و validation بعد از IME و بدون selection-only اصلاح شد. وب: aria-invalid برای destructive، focus ghost، اندازه‌گیری textarea RTL و جلوگیری از override نوع password. سه تست Flutter و دو تست وب اضافه شد. اجرای جدید CI و کامپایل اپ کامل و QA بصری باز است؛ وضعیت inventory ثابت.
- ۳ دسامبر — P01.08: run 46971857016 سه job سبز (وب ۴۲، modern ۲۲، legacy ۵؛ جمع ۶۹). هر دو BottomSheetHeader واقعی موبایل به AFMobileSheetHeader در modal مشترک وصل شدند؛ title/actions بدون Stack هم‌پوشان، جهت RTL و wrap مستقل، در عرض کوچک یا text scale بالا چیدمان دو ردیف. Modal sheet استاندارد reduced motion و transition sheet رنگ سطح تم را رعایت می‌کنند. MobileQuickActionButton حداقل ارتفاع به‌جای ارتفاع ثابت، فاصله و رنگ معنایی و متن چندخطی؛ MobileSettingItem محدودیت trailing و عنوان چندخطی؛ Tabs وب focus و هدف coarse. یک تست widget برای header با RTL/scale 2 و دو callback واقعی و تست وب اضافه شد. CI تازه و app-level build/QA صفحات و تمام اندازه‌های والد هنوز باز است. CSV تغییر نکرد.
- ۳ دسامبر — P01: CI 47075892525 هر سه job سبز. Popover عرض viewport و reduced motion؛ Dialog/AlertDialog نام بستن با i18n و هدف coarse 44 و wrap footer؛ Progress مقدار finite/clamp و semantics برای حالت determinate، SVG تزئینی. spinner بدون مقدار همچنان تزئینی است مگر consumer نقش/نام بدهد، چون بسیاری داخل button هستند. تست progress افزوده شد؛ QA مرورگر و CI جدید باز.
- ۳ دسامبر — P01: AFMenu حالت keyboardNavigation اختیاری برای منوهای صرفاً عملیاتی با FocusScope، Home/End/Arrow، skip disabled و reveal دارد؛ به دو consumer واقعی access-level و shared-page actions وصل شد، منوهای مختلط و context menu مستقل دست‌نخورده. Radix Dropdown/Tabs جهت را از زبان جاری یا dir صریح می‌گیرند تا رفتار کلیدها هم RTL باشد؛ تست واقعی menu و دو تست جهت اضافه شد. CI و QA اپ کامل باز.
- ۳ دسامبر — P01: اصلاح کنتراست متن status روی سطح تم سفارشی با حفظ رنگ تا حد ممکن (ترکیب با endpoint خوانا) و رنگ مستقل متن دکمهٔ primary/destructive بر اساس fill واقعی؛ AFFilledIconTextButton.disabled به AFBaseButton disabled واقعی وصل شد و label در عرض محدود wrap می‌شود. تصحیح نوع indexOf در پیمایش menu. سه تست Flutter افزوده شد؛ مصرف‌کنندگان filled text در dialog/share/account موجودند، نسخهٔ icon-text فعلاً مصرف‌کنندهٔ production یافت نشد. QA رنگ hover/pressed و تست CI جدید باز؛ inventory تغییر نکرد.
- ۳ دسامبر — P01.07/08: CI 47086379988 سبز (وب ۴۶، appflowy_ui ۲۷، legacy ۵؛ جمع ۷۸). برای QA واقعی CSS/keyboard یک Playwright fixture مستقل از Cloud با کامپوننت‌های production و ترجمه fa، چهار project desktop/mobile × light/dark، screenshot evidence، تست RTL tabs، End/Enter/Escape منو، عرض popover و dialog، نام بستن، coarse hit-target و reduced motion اضافه شد؛ CI مرورگر مستقل با artifact تصاویر/trace دارد. این fixture جایگزین ممیزی صفحات واقعی یا مقایسه تصویری با Notion نیست. CI تازه هنوز تأیید نشده و app-level build/QA باز است.
- معیار خروج: تمام آیتم‌ها بسته، تست/بیلد قابل استناد و بدون رگرسیون جدی. P01 هنوز تأییدشده نیست.

## P02 — Sidebar و Navigation
- ۳ دسامبر — P02.03: نوار تب سراسری وب در MainLayout/MobileMainLayout و مدل `components/app/tabs/pageTabSession.ts`؛ ذخیرهٔ محلی محدود و نسخه‌دار با کلید جداگانهٔ کاربر/Workspace، ترتیب pinned، انتخاب فعال، reopen و history مستقل هر تب، کنترل route/POP و اعتبارسنجی تازه ViewService.refresh قبل از بازکردن مقصد ذخیره‌شده؛ ذخیره فقط ID و v و بدون metadata یا مجوز. بازیابی root از تب فعال و سپس سایر تب‌های معتبر پس از حذف مقصد قطعاً نامعتبر، با fallback موجود و replace، بدون ذخیرهٔ row/block/action. طراحی semantic tokens و ترجمه fa/en. Flutter از قبل TabSessionStore و NavigationHistory دارد؛ schema محلی وب جدا است، history مستقل هر تب و همگام‌سازی native باز است. تب جدید فعلاً نسخهٔ دوم صفحهٔ جاری است و آخرین تب بسته نمی‌شود؛ drag/reorder و منوی open in new tab از sidebar، آزمون runtime و رفتار مرورگر چندپنجره‌ای بازند. تست‌های مدل و regression مسیر واقعی React Router نوشته شده‌اند. بررسی مستقل با TypeScript strict روی blob دقیق مدل (SHA c0f9bf91860c400a66e9fce8b03ef9b88ac5ac84) و ۸ assertion suite مستقل Node موفق بود؛ تابع normalizeAppRouteId از سورس موجود در harness استفاده شد. Jest پروژه، type-check کل پروژه، lint و QA به‌علت نبود checkout و وابستگی‌ها اجرا نشده‌اند؛ بیلد پروژه انجام نشده. برای QA بعدی: از apps/web، Jest محدود WorkspacePageTabs.test.tsx و pageTabSession.test.ts و useWorkspaceData.sidebarRevalidation.test.tsx، سپس تست مرورگر A→B→A و RTL/LTR اجرا شود. گام بعد: تست واقعی، بازبینی مجوزها و race، منوی context و parity Flutter.
- ۲ دسامبر — P02.03 — بازبینی Breadcrumb وب: isSpaceView رسمی (فیلد بالا و extra)، ریشهٔ workspace و hidden، قفل کلیک تکراری، بستن منو پس از موفقیت و خطای ترجمه‌شده؛ mock useMediaQuery در Jest. ناوبری Workspace: key لایهٔ business بر اساس workspace، نگهبان عمر/route/request برای toView و بازیابی، صف مشترک open دستی/URL و رد پاسخ superseded؛ اعتبارسنجی تازه ViewService.refresh برای last_view_id و حذف فقط مقصد قطع دسترسی/حذف قطعی یا metadata نامعتبر؛ حفظ شناسه در خطای موقت و نمایش Retry بدون بازکردن خودکار مقصد تأییدنشده، replace به‌جای push برای بازیابی root. ذخیرهٔ آخرین صفحه با شناسهٔ یکسان userWorkspaceInfo پس از can_read واقعی و نمایش محتوای پایدار؛ reset خطای دسترسی، فیلتر fallback Space، وضعیت loading/empty/error ترجمه‌شده در root و انتظار تأیید فضای شناخته‌شده در مسیر URL؛ مسیر guest ناشناخته حفظ شده است. مسیر permission gate و lock و storage موجود حفظ شده‌اند. تست‌های رگرسیون افزوده اما اجرا نشده‌اند؛ checkout/pnpm/dependencies در محیط این نوبت موجود نیستند. بیلد اجرا نشده؛ QA واقعی و race browser pop هنگام open دستی و رفت‌وبرگشت سریع URL نیازمند QA واقعی، guest/Cloud و Flutter بازند. در بازیابی root پارامترهای مختص صفحه حذف و intent تنظیمات حفظ می‌شود؛ fallback از آخرین outline پذیرفته‌شده استفاده می‌کند. فایل‌های اصلی: AppAuthLayer/AppProvider/AppBusinessLayer، useWorkspaceData/useViewOperations، AppPage، AuthInternalContext/AppNavigationContext، outline/utils، Breadcrumb/BreadcrumbItem، Workspaces و ترجمه‌های fa/en و تست‌های Jest مربوطه. گام بعد: اجرای Jest محدود و تست مرورگر A→B→A و خطای شبکه و بررسی scope تب‌های Flutter و Web.
- ۲ دسامبر — P02.03 — مسیر صفحات وب: مقصد Breadcrumb از شناسهٔ خود والد استفاده می‌کند و پارامتر v تب جاری به والد سرایت نمی‌کند. کنترل‌های قابل‌ناوبری دکمهٔ بومی، مسیر جاری غیرقابل‌کلیک، ریشهٔ مخفی خارج از نمایش و منو، فلش RTL و فاصلهٔ جهت‌دار و حالت فشردهٔ عرض ۶۴۰px اضافه شدند. کنترل فضای غیرقابل‌کلیک و صفحهٔ منتشرنشده حفظ شد؛ toView موجود بدون تغییر مجوز/مدل استفاده می‌شود. تست رگرسیون Jest اضافه شد ولی اجرا نشده؛ type-check، lint، مرورگر RTL/LTR، موبایل و Cloud QA باز است. گام بعد: اجرای تست و بررسی scope بازیابی درخت و ناوبری میان workspaceها. فایل‌ها: `apps/web/src/components/_shared/breadcrumb/{Breadcrumb,BreadcrumbItem,BreadcrumbMoreModal}.tsx`، تست `Breadcrumb.navigation.test.tsx` و ترجمهٔ `fa.json`.
- [ ] P02.01 درخت صفحات/فضاها، Favorite/Recent، collapse، resize، context menu، indicator انتخاب. مسیرهای اصلی tree و Favorites و Recent و refresh/search و persistence محلی پیاده شدند؛ QA واقعی و مجوز باز است.
- [ ] P02.02 جابه‌جایی/تودرتویی/Drag & Drop، مجوز، archive/trash و بازیابی. کنترل مقصد و چرخه در Rust و MoveTo/search و cross-space و Trash/restore اصلاح شد؛ Archive مرحلهٔ محلی دسکتاپ پیاده شد؛ Cloud/mobile/native section و QA/مجوز باز است.
- [ ] P02.03 Breadcrumb، تب‌ها، Back/Forward، Search/Command Palette، shortcut و navigation موبایل. Breadcrumb تطبیقی و ترجمه و refresh، مدیریت تب‌ها و reorder و منوی همه تب‌ها و تاریخچه session Back/Forward پیاده شد؛ Search/Command Palette و labelهای موبایل پیاده شدند؛ میانبرهای اصلی Notion و راهنمای فارسی، فیلتر عنوان/همه و اصلاح RTL موبایل پیاده شد؛ فیلتر پیشرفته، shortcutهای ادیتور، mobile navigation کامل و persistence و QA باز است.
- ۱ دسامبر — P02.01/03: جست‌وجوی درون Recent Pages، نمایش بیشتر/کمتر و حالت بدون نتیجه، حفظ ترتیب تاریخچه، نرمال‌سازی مشترک جست‌وجوی فارسی Archive و سه تست منطق (`33f1c8a`).
- ۱ دسامبر — P02.01/02: مرتب‌سازی علاقه‌مندی‌های قابل‌مشاهده با وجود صفحات آرشیوشده، نگاشت ایندکس به فهرست کامل، حفظ ترتیب نسبی پین‌های پنهان، محافظ snapshot و دو تست رگرسیون (`8a30702`). تست Flutter و QA اجرایی این دو تغییر هنوز انجام نشده؛ P02 باز است.
- ۱ دسامبر — P02.02: جست‌وجوی مشترک فارسی Trash در دسکتاپ و موبایل، عنوان محلی برای صفحات بی‌نام، وضعیت نتیجهٔ خالی و tooltip عملیات موبایل؛ سه تست منطق (`7842e93`). حذف/بازیابی همچنان از TrashBloc واقعی استفاده می‌کند.
- ۱ دسامبر — P02.02/03: بازخوانی مبدأ و مقصد Move To از backend، اعتبارسنجی parent مبدأ و قفل/نوع/آرشیو مقصد و چرخه، نشانگر انتظار و پیام خطا؛ رتبه‌بندی پایدار جست‌وجوی مقصد با PersianSearch و حذف ID تکراری؛ سه تست guard (`dbcf64c`). مجوز و atomicity همچنان مسئولیت Rust است. تست‌ها، build و QA اجرا نشده‌اند و P02 بسته نیست.
- ۱ دسامبر — P02.02 / ردیف کاتالوگ ۲۷۶ «Sidebar edit controls»: feedback کشیدن صفحه در Page Tree اکنون رنگ semantic `surfaceColorScheme.primary` و گوشهٔ `borderRadius.m` را از تم فعال می‌گیرد؛ رنگ‌های ثابت سفید/مشکی حذف شدند. تست widget روشن/تیره اضافه شد ولی اجرا نشده؛ رفتار موجود DnD، مجوز backend و QA pointer/runtime تغییر نکردند و همچنان بازند. کد: `draggable_view_item.dart` و `view_item.dart`.
- ممیزی مبنای `origin/main` در ۱ دسامبر: پرش از مقصد تاریخچهٔ ناموجود در `TabsBloc` با lookup تازه و حذف فقط `RecordNotFound` از مسیر history وجود دارد؛ خطای موقت باقیمانده را حذف نمی‌کند. یادداشت CSV این مورد را به‌عنوان کار باز تکرار نمی‌کند؛ reveal اجداد و QA همچنان باز است.
- معیار خروج: مسیرها و focus در RTL/LTR، drag و عملیات صفحه روی دادهٔ واقعی.

## صف پایانی سرور و Cloud (به درخواست کاربر)
- موارد وابسته به سرور، Cloud و سرویس خارجی در P02 و P04–P15 حفظ می‌شوند ولی مانع پیشروی قابلیت‌های محلی نیستند: Archive ابری/native، جست‌وجوی چند workspace (مسیر سرور؛ مسیر محلی جداگانه بررسی شود)، QA نام نویسنده روی Cloud، sync/collaboration، انتشار، فرم عمومی، integrations/OAuth و اتوماسیون سرور. هنگام استقرار self-host، مجوز، migration، API و تست چندکاربر را واقعی بررسی کن؛ هیچ مورد معوقی تأییدشده نیست.
- QA محلی، build و رفع خطاهای P01/P02 مستقل باز هستند و به Cloud موکول نشده‌اند.

## P03 — Block Editor

### P03.02 — محافظ حذف مرزی و Paste اتمیک جدول وب (ایجنت ۴)

- `withDelete.ts` قبل از merge مرزی، `utils/boundary-delete.ts` را صدا می‌زند؛ تطبیق هم‌والد و ترتیب واقعی Slate/Yjs، leaf متنی، writable ancestor و عدم مصرف embed/subtree. حذف خودکار embed و lift ناپایدار ID در Backspace آخرین child فعلاً رد می‌شوند؛ حذف صریح از منوی بلوک باقی است. Backspace تبدیل بلوک متنی غیرپاراگراف سطح اول حفظ شد. پوشش حذف word/range و lift پایدار مستقل باز است.
- `withPasted.ts` و `withInsertData.ts` به `utils/paste-table-cells.ts` متصل شدند: ماتریس مستطیلی TSV/HTML/fragment داخلی، حداکثر ۱۰۰۰ سلول، حفظ فاصله و خانه خالی، اعتبارسنجی پیش از هر تغییر برای همهٔ مقصدها، lock/ancestor، projection و Y.Text، رد overflow/ragged/merged/first-body/expanded و سلول دارای متن قالب‌دار یا فرزند پیچیده. اولین سلول نیز مثل بقیه کامل جایگزین می‌شود. هیچ افزایش خودکار اندازهٔ جدول و هیچ fallback تخریبی در مسیر شناخته‌شده. تراکنش LocalManual واحد با history boundary؛ این تضمین ماندگاری Cloud نیست. `clipboard/table-fragment.ts` مسیر matrix محدود و مستقل از API قدیمی TSV دارد.
- تست‌های واقعی plugin در `boundary-and-table-paste.test.ts` برای lock/merge/subtree، TSV و Undo/Redo، رد overflow/ragged/merged و parsing اضافه شدند. تست و type-check اجرا نشده؛ CI کامیت پیشین فقط lint پیام کامیت موفق بود. دستور: `cd apps/web && pnpm exec jest boundary-and-table-paste.test.ts paste-plain-text.test.ts structural-selection.test.ts table-fragment.test.ts --runInBand --no-coverage && pnpm type-check`. هماهنگی P09/P10: مصرف `structural-selection.ts`، `application/slate-yjs/utils/editor.ts` و LocalManual/withHistory؛ هیچ تغییر bridge/schema یا Flutter. main در شروع یک commit جلوتر در Cloud و سندهای مشترک بود؛ بدون merge به شاخه اختصاصی commit شد. قدم بعد: تست اجرایی، lift پایدار و بهبود Slash Menu/Floating Toolbar؛ P03 باز است.

### P03.02 — اعتبارسنجی Paste as plain text و کنترل قفل (ایجنت ۴)

- مسیر واقعی میانبر وب در `shortcut.hooks.ts` به `utils/paste-plain-text.ts` متصل شد: پیش و پس از خواندن غیرهمزمان clipboard، همان root، first-body، focus، range، شناسه و محتوای بلوک‌ها و مجوز دوباره بررسی می‌شود؛ مقصد تغییرکرده رد می‌شود. درج با plugin موجود Slate و انتخاب expanded دست‌نخورده، بدون parser، و مرز تاریخچهٔ موجود انجام می‌شود. خطای خواندن پیام en/fa دارد. تغییر گذرا که به همان snapshot برگردد لزوماً شناسایی نمی‌شود؛ ack شبکه ادعا نشده است.
- میانبر هنگام IME دیگر پردازش نمی‌شود؛ حذف ویژهٔ پاراگراف اول نیازمند writable path و leaf است. تبدیل تکی در BlockTurnInto از گارد ancestor/first-body استفاده می‌کند و chevron جهت‌دار شد. هیچ schema یا bridge مشترک Wiki/Collaboration تغییر نکرد؛ `structural-selection.ts`، `withDelete.ts` و `withInsertText.ts` قراردادهای مصرف‌شده‌اند. تست جدید `paste-plain-text.test.ts` شش سناریو برای جایگزینی متن/Undo و stale selection/content/lock/focus/disconnect دارد؛ تست و type-check در محیط connector-only اجرا نشده‌اند. JSON ترجمه parse شد. فرمان: `cd apps/web && pnpm exec jest paste-plain-text.test.ts structural-selection.test.ts --runInBand --no-coverage && pnpm type-check`. P03 هنوز باز؛ قدم بعد: preflight مقصد Backspace/Delete مرزی و TSV چندسلولی، سپس QA وب و Flutter، منوها، و sync.

### P03.02 — جابه‌جایی پایدار ID در وب (ایجنت ۴)

- منوی واقعی block controls برای گروه انتخاب‌شده دو action بالا/پایین با آیکون موجود و ترجمهٔ en/fa دارد؛ مرز ابتدا/انتها و هدف قفل‌شده غیرفعال می‌شود، و همان engine و history استفاده می‌شوند. انتخاب کامل subtree در drag از تکرار ID فرزندان جلوگیری می‌کند؛ انتخاب ناقص والد/فرزند همچنان رد می‌شود. تست مسیر واقعی ControlsMenu.creation.test.tsx افزوده شد؛ JSON ترجمه parse شد، تست اجرایی/type-check اجرا نشده. کلیدهای میانبر موجود تغییر نکردند تا رفتار انتخاب متن Mod+Shift+Up/Down حفظ شود.

- بازبینی تکمیلی: قبل از تراکنش live، projection فعلی Yjs و Slate هم‌خوانی مکانی دارد و نتیجهٔ reorder روی projection مستقل و editor موقت با عملیات واقعی Slate محاسبه می‌شود؛ اگر قابل نمایش نباشد drop رد می‌شود. در رویداد remote، interception در finally به وضعیت قبلی بازمی‌گردد؛ graph نامعتبر بدون اصلاح خودکار داده رد می‌شود. پوشش graph دارای ID تکراری و ستون تک‌فرزند افزوده شد؛ تست اجرایی همچنان اجرا نشده است.

- مسیر واقعی Drag/Drop در `handleBlockDrop.ts` به `application/slate-yjs/utils/move-sibling-range.ts` وصل شد: همان block ID، relation ID، Y.Text و تمام subtree باقی می‌مانند؛ فقط ترتیب children_map و parent pointer تغییر می‌کند. ترتیب گروه متوالی از مدل گرفته می‌شود، مقصد بالا/پایین در یک transaction با LocalManual و مرز تاریخچهٔ موجود ثبت می‌شود. انتخاب چندوالد، stale، قفل، مقصد داخل subtree، table/meeting internal، خالی‌کردن صفحه/ستون و first-body رد می‌شوند. snapshot در شروع drag گرفته می‌شود و در مقصد، root و مالک editor و امضای انتخاب دوباره بررسی می‌شود؛ drop nested فقط یک مالک دارد.
- `reconcile-child-order.ts` برای child-only transaction، graph را از نظر تکرار ID/چرخه/parent بررسی و حرکت‌های Slate را روی editor موقت preflight می‌کند، سپس فقط move_node واقعی را در editor متصل اجرا می‌کند. `applyToSlate.ts` آن را به event children_map متصل و `withYjs.ts` از بازیابی path عددی قدیمی در move جلوگیری می‌کند. block-map add/delete مسیر قدیمی را دارد؛ ترکیب move با add/delete در یک remote transaction، هم‌زمانی move یک ID روی چند دستگاه و repair روابط متعارض نیازمند قرارداد Cloud/Collaboration است. هیچ ادعای durable sync یا سازگاری کامل Flutter. مسیر Tab/indent/lift قدیمی moveNode تغییر نکرده است.
- تست‌های رگرسیون در `stable-block-move.test.ts` و `ai-meeting.move.test.ts` برای ترتیب، ID و subtree، Undo/Redo، read-only، stale/cross-document، remote move و ارجاع جلسه به‌روز شدند؛ در محیط connector-only تست یا type-check اجرا نشد. دستور: `cd apps/web && pnpm exec jest stable-block-move.test.ts ai-meeting.move.test.ts applyToSlate.test.ts withYjs.selection.test.ts structural-selection.test.ts --runInBand --no-coverage && pnpm type-check`. هیچ build و تغییر inventory. هماهنگی P09/P10: فایل مشترک withYjs.ts و bridge applyToSlate.ts؛ اول تست remote/cursor/history، سپس ادغام با Collaboration و بررسی روابط Synced Blocks. فایل‌های withHistory.ts، command/index.ts، withCopy.ts، insert-blocks-at-caret.ts و withElement.ts تغییر نکردند.

### P03.02 — محافظ Clipboard و تصویر Flutter و بازبینی گارد وب (ایجنت ۴)

- Flutter: `clipboard_selection_snapshot.dart` هویت Document و اعتبار انتخاب را نگه می‌دارد؛ Cut متنی و Paste معمولی/plain مسیر ناامن والد↔فرزند/چندوالد یا range دارای subtree را رد می‌کنند، Cut صریح sibling block همچنان از transaction موجود استفاده می‌کند. مسیر `custom_paste_command.dart` دیگر قبل از ذخیره/آپلود تصویر selection را حذف نمی‌کند؛ تصویر فقط در selection collapsed پشتیبانی می‌شود، شکست تصویر به fallback HTML/متن نمی‌رود. `paste_from_image.dart` پس از دریافت مسیر، ذخیرهٔ temp و نتیجهٔ storage، snapshot، context، documentId و editable را بازبینی می‌کند. پاراگراف دارای فرزند حذف نمی‌شود؛ درج/جایگزینی تصویر یک transaction و مرز history دارد؛ نتیجهٔ null/هدف stale false است. ۳ تست logic در `notion_clipboard_test.dart` و ترجمهٔ en-US/fa در asset و canonical افزوده شد. Drop فایل/تصویر Flutter، برگشت کامل expanded image paste و ack شبکه بازند؛ Flutter test و analyzer اجرا نشده‌اند.
- وب: subpage paste پیش از prepare مجوز first-body را بررسی می‌کند و پس از آن selection/range، root، workspace/view و snapshot بلوک/fragment را دوباره می‌سنجد؛ ancestor read-only در attachment guard، جدول و فایل روی range expanded محافظت می‌شوند؛ تبدیل تک بلوک دارای فرزند به نوع غیرcontainer در منو رد می‌شود. هیچ تغییر در فرمت ذخیره یا sync backend و هیچ ادعای parity کامل. تست‌ها اجرا نشده‌اند؛ parse چهار JSON Flutter موفق. Node v22.16.0 و tsc 5.8.3 در محیط عمومی وجود دارد اما git ls-remote به علت DNS github.com شکست خورد و checkout/pnpm/node_modules/Dart/Flutter در دسترس نبود. دستورهای بررسی: `cd frontend/appflowy_flutter && flutter test test/unit_test/editor/notion_clipboard_test.dart test/unit_test/editor/notion_block_range_test.dart && flutter analyze lib/plugins/document/presentation/editor_plugins/copy_and_paste`؛ وب: `cd apps/web && pnpm exec jest structural-selection.test.ts pdfClipboard.test.ts nestedTextClipboard.test.tsx subpageClipboard.test.ts duplicateBlockSelection.test.ts BlockTurnInto.test.tsx --runInBand --no-coverage && pnpm type-check`. هیچ بیلدی اجرا نشده است.

### P03.01/P03.02 — انتخاب ساختاری وب و مرز تاریخچه (ایجنت ۴)

- `apps/web/src/components/editor/utils/structural-selection.ts` دو قرارداد را جدا می‌کند: selection متنی همان بلوک یا leafهای متوالی هم‌والد بدون فرزند/رسانه/ساختار میانی، و selection صریح ID بلوک که تمام IDها را در Slate و Yjs به ترتیب واقعی و هم‌والد اعتبارسنجی می‌کند. عملیات غیرایمن پیش از mutation با پیام فارسی/انگلیسی متوقف می‌شوند. مسیرهای delete/insertText/Enter/Tab/Paste و subpage paste guard دارند؛ subpage پس از آماده‌سازی context، root و fragment را دوباره بررسی می‌کند. Paste فایل expanded هنوز پشتیبانی نمی‌شود. فرمت‌های جدول/IME و selection خاص نیازمند QA هستند؛ whole-document text selection دارای ساختار اکنون محافظه‌کارانه رد می‌شود، از منوی انتخاب صریح بلوک استفاده شود.
- منوی بلوک واقعی، تبدیل چند leaf متن مختلط متوالی (ID و ترتیب حفظ می‌شوند و هم‌نوع reset نمی‌شود) و حذف گروهی subtree هم‌والد با placeholder برای والد خالی را به Yjs متصل می‌کند؛ هرکدام یک transaction محلی و مرز undo جدا دارد. انتخاب گسسته/والد+فرزند و تبدیل دارای فرزند رد می‌شوند. duplicate پیش از و پس از async preparation تمام selection و snapshot را بررسی می‌کند و subset ناقص انجام نمی‌دهد. Drag چندتایی وب به دلیل moveNode کپی/حذف و تغییر ID عمداً رد می‌شود؛ guard مسیر واقعی drop نیز دوباره مجوز را کنترل می‌کند. Flutter از قبل selectedSiblingBlocks/buildSiblingMove/buildSiblingDeletion و clipboard snapshot دارد؛ این نوبت کد Flutter تغییر نکرد، parity کامل نیست. tab و single drag همچنان قرارداد native قدیمی را دارند؛ move با حفظ ID و bridge رویداد children_map به Slate نیازمند هماهنگی Collaboration است. مرز capture به‌تنهایی atomic rollback نیست؛ paste چندمرحله‌ای متنی و lifecycle صفحه هنوز نیازمند تست اجرایی است.
- فایل‌های مشترک تغییرکرده: `insert-blocks-at-caret.ts` (preflight و مرز history)، `withSubpages.ts` و `duplicateBlockSelection.ts` (context/selection و prepare/rollback). `withYjs.ts`، `withHistory.ts`، `command/index.ts`، `withCopy.ts` و `withElement.ts` تغییر نکردند. ترجمهٔ en/fa JSON parse شد؛ تست و type-check اجرا نشدند. پس از ادغام قراردادهای Wiki/Collaboration، ابتدا تست selection/paste/duplicate/subpage و سپس QA وب و Flutter؛ هیچ ردیف inventory کامل اعلام نشد.

### P03.02 — یک تراکنش درج فایل و مالکیت نتیجهٔ آپلود (ایجنت ۴)

- مسیر واقعی Clipboard وب اکنون در `apps/web/src/components/editor/plugins/paste-attachments.ts` برای image/PDF/file یک staging مشترک، درج ترتیب‌یافتهٔ placeholderها در تراکنش Yjs و حذف محافظه‌کارانهٔ فقط پاراگراف leaf خالی دارد. انتخاب غیرcollapsed و first-body در این helper پشتیبانی نمی‌شوند؛ first-body مسیر مستقل موجود را دارد. قبل از درج: اتصال، sharedRoot، تابع upload (proxy محدود برای context)، مسیر و snapshot و انتخاب و read-only بازبینی می‌شوند. هر نتیجهٔ upload فقط برای همان Y.Map، type، token و recovery معتبر است؛ observer تغییر مالکیت/حذف را پس از هر transaction ثبت می‌کند. فایل معمولی هم در شکست upload از pending خارج و خطادار می‌شود. درج batch یک transaction/مرز history دارد؛ تکمیل ناهمگام فایل‌ها عمداً edit مستقل با مرز history است، نه یک undo اتمیک برای کل شبکه. Undo/Redo پس از پایان upload، لغو/بازیابی وضعیت pending هنگام قطع دسترسی و سرور نیاز به QA و قرارداد lifecycle دارد.
- پس از ارجاع recovery در سند، هیچ cleanup بر اساس flush محلی یا نبود بلوک انجام نمی‌شود. فقط staging بدون ارجاع در لغو پیش از درج پاک می‌شود؛ retention/GC دارای اثبات ack سرور و تاریخچه باز است، ممکن است فایل محلی اضافی بماند. نبود IDB مانع upload نیست ولی recovery تضمین نمی‌شود. تغییر مستقیم picker/retry تصویر و PDF در این بسته انجام نشده؛ مالکیت و cleanup آن مسیرها و first-body مستقل نیاز به اصلاح جدا دارند. تابع upload جایگزین workspace identity قطعی یا ACL اتمیک نیست. `apps/web/src/components/editor/plugins/withInsertData.ts` به helper متصل شد؛ `apps/web/src/components/editor/components/blocks/pdf/__tests__/pdfClipboard.test.ts` برای batch/undo، خطای فایل و نتیجهٔ دیرهنگام گسترش یافت. Node در محیط عمومی موجود است ولی checkout، pnpm و node_modules و Flutter نداریم؛ تست و type-check و build اجرا نشدند. دستور: `cd apps/web && pnpm exec jest pdfClipboard.test.ts --runInBand --no-coverage && pnpm type-check`. هیچ وضعیت inventory کامل نشد.

### P03.02 — محافظ Paste فایل وب (ایجنت ۴)

- مبنا `c15ffa363cead53cd30284833552a46046807288`؛ تغییر فقط در شاخهٔ `codex/notion-editor`. مسیر واقعی `withInsertData` بعد از ذخیرهٔ موقت فایل، اتصال و هویت sharedRoot، مجوز موجود، selection، مسیر و snapshot کامل بلوک مقصد را دوباره بررسی می‌کند. در صورت تغییر، درج لغو و snapshotهای موقت بدون مالک پاک می‌شوند. حذف مقصد فقط برای پاراگراف leaf خالی، selection collapsed، درج موفق تمام placeholderها و snapshot معتبر انجام می‌شود؛ ساختار والد/heading/embed حفظ می‌شود. در نتیجهٔ upload، بررسی اتصال/مجوز و نوع/توکن placeholder قبل از نوشتن و پاک‌سازی فایل بازیابی پس از flush انجام می‌شود.
- فایل‌های تغییر: `apps/web/src/components/editor/plugins/withInsertData.ts` و `apps/web/src/components/editor/components/blocks/pdf/__tests__/pdfClipboard.test.ts`. پوشش رگرسیون برای تغییر متن، selection، read-only صفحه/بلوک، والد تودرتو و شروع paste در read-only افزوده شد؛ تست‌ها و type-check اجرا نشده‌اند (محیط checkout و وابستگی‌های اجرایی در دسترس نبود). دستور پیشنهادی از apps/web: `pnpm exec jest src/components/editor/components/blocks/pdf/__tests__/pdfClipboard.test.ts --runInBand --no-coverage` و `pnpm type-check`؛ سپس تست‌های imageClipboard/nestedTextClipboard/subpageClipboard و QA مرورگر. تاریخچهٔ یکپارچهٔ undo برای batch ناهمگام، recovery پس از تغییر مجوز حین upload و سرور/تداخل همزمان هنوز نیازمند بررسی‌اند.
- قراردادهای مشترک با Wiki/Synced Blocks و Collaboration که تغییر داده نشدند: `apps/web/src/application/slate-yjs/plugins/withYjs.ts` (sharedRoot/connection/flush)، `apps/web/src/application/slate-yjs/plugins/withHistory.ts`، `apps/web/src/application/slate-yjs/command/index.ts` (addBelowBlock/deleteBlock/setBlockData)، `apps/web/src/components/editor/plugins/withCopy.ts` (inline comment و subpage metadata)، `apps/web/src/components/editor/utils/insert-blocks-at-caret.ts` و `apps/web/src/components/editor/plugins/withElement.ts` (read-only block). هنگام ادغام هر تغییر در مسیر paste/ACL/ساختار باید با این بسته بازبینی شود. مدل سند، فرمت clipboard و پروتکل sync تغییر نکردند. هیچ ردیف inventory کامل اعلام نشد؛ P03 همچنان باز است.

- [ ] P03.01 ممیزی بلوک‌ها، slash menu، floating toolbar، inline formatting، markdown، shortcuts. میانبرهای عددی 0–9، تبدیل انتخاب متوالی بلوک‌های متنی هم‌والدِ بدون فرزند، checkbox و تنظیمات میانبرها پیاده شد؛ انتخاب‌های تودرتو/مختلط، سایر میانبرها، اجرای تست و QA بازند.
- [ ] P03.02 drag/drop/nesting/columns، keyboard selection، clipboard، undo/redo، code و equation.
- [ ] P03.03 فایل، تصویر، ویدئو، embed، link preview، layout و page width/cover/icon. Full Width مستقل صفحه در منوی دسکتاپ و Page Style موبایل با metadata مشترک اضافه شد؛ تست اجرایی موبایل/تبلت و alignment باقی است.
- [ ] P03.04 تکمیل block linking، accessibility، عملکرد سند بزرگ و sync. لینک محلی `appflowy-local:` برای کپی/چسباندن صفحه و بلوک داخل workspace جاری، guard درج mention با تطبیق workspace، قرارداشتن مقصد در فهرست viewهای workspace فعال و بررسی fail-closed عضویت/اشتراک خواندن مقصد، و semantics پیوندهای صفحه/tooltip کنش موبایل اضافه شده؛ محتوای مقصد باید هنگام بازشدن نیز از backend مجوز بگیرد. این کار فقط داخل برنامه قابل‌استفاده است و QA پلتفرم، sync، performance و cross-device باز است.
- ۱ دسامبر — P03.03: بهبود Link Preview و Web Bookmark با سقف ۱ MiB پاسخ HTML، timeout، metadata استاندارد و fallback، URL نسبی و حذف favicon proxy عمومی؛ چهار تست parser با client تزریقی (`465ce6d`). مسیر YouTube مستقل و QA redirect/شبکه/کش باز است.
- ۱ دسامبر — P03.01/03: اعتبارسنجی انتخاب لینک‌های inline و تبدیل Mention فقط برای یک URL معتبر در تمام selection، اصلاح offset پس از درج mention، guard بلوک و read-only و حفظ ID/metadata هنگام جایگزینی URL در همان نوع بلوک؛ سه تست منطق (`4decb4e`). تست Flutter و QA تراکنش، Undo و persistence اجرا نشده‌اند. Mermaid، Custom HTML، presentation mode و سایر موارد P03 همچنان بازند.
- معیار خروج: سناریوی ایجاد/ویرایش/حذف/انتقال و sync در چند پلتفرم.
- ۱ دسامبر — P03.03 / ردیف کاتالوگ «Find in page»: منوی Find/Replace روی صفحهٔ باریک دو ردیف می‌شود، هدف لمس کنترل‌ها ۴۴px است، پوسته/فاصله/متن/رنگ از AppFlowy design tokens می‌آید، padding جهت‌دار است و شمارندهٔ نتیجه فارسی/انگلیسی شده؛ تغییر حساسیت حروف هم جست‌وجو را دوباره اجرا می‌کند. آزمون و Flutter/Dart analyzer در این نوبت اجرا نشدند؛ runtime، صفحه‌کلید موبایل و بازبینی بصری روشن/تیره/RTL هنوز باز است.

## P04 — Database Views (Table, Board, Calendar, Timeline, Gallery, List, Feed, Chart, Dashboard)
- [ ] P04.01 ممیزی نماهای موجود؛ Gallery/List properties، card preview، peek، grouping. popover تنظیم List در دسکتاپ و موبایل کنترل propertyهای ردیف، تراکم، رنگ شرطی و پیش‌نمایش کارت را می‌دهد؛ همه در `extra` همان view ذخیره می‌شوند و عنوان اصلی همیشه نمایش داده می‌شود. تراکم ردیف List (فشرده/راحت) در کلید metadata مستقل همان view ذخیره می‌شود و حداقل هدف لمسی موبایل را حفظ می‌کند. تنظیم بازشدن List در موبایل اکنون Center/Full page را از همان metadata نشان می‌دهد؛ Side موبایل پشتیبانی نمی‌شود و به Center می‌افتد. انتخاب property Gallery/List، Board، Calendar و Timeline از visibility سراسری ستون مستقل است؛ Board، Calendar و Timeline این کنترل را در دسکتاپ و موبایل دارند و تغییر metadata کارت‌ها را زنده به‌روزرسانی می‌کند. حالت بازشدن Center/Side/Full page در metadata Gallery/List/Grid/Board/Calendar/Timeline ذخیره شده و پیش از صفحهٔ کامل قفل/دسترسی/ردیف/سند بازبینی می‌شود. Group by در Gallery/List به گروه‌بندی Rust وصل است و گروه‌ها زنده و باز/بسته‌شونده‌اند؛ گروه‌های Gallery/List در هر نوبت ۲۴ کارت را رندر می‌کنند و با اقدام کاربر ادامه می‌یابند، اما همهٔ داده همچنان یک‌جا از Rust بارگیری می‌شود. visibility گروه بدون مقدار per-view است و تنظیم شروع هفته/آخرهفتهٔ Calendar بر چیدمان ماه اعمال می‌شود. List هنوز از layout و دادهٔ Grid در Rust استفاده می‌کند؛ preview متن بدنهٔ فشرده در Flutter اضافه شد و در Web نیز با تنظیمات مشترک `View.extra`، بارگیری نزدیک viewport و درخواست سرور پشتیبانی می‌شود؛ پیش‌نمایش Flutter پس از تأیید دسترسی view و سند نمایش داده می‌شود. پیش‌نمایش کامل رسانه/بلوک، مدل backend-native، صفحه‌بندی واقعی backend و QA بازند. API افزایشی summary/page سمت Rust با سقف ۵۰ و revision/stale response اضافه شده؛ Flutter و listener گروه از آن استفاده می‌کنند؛ صفحه‌بندی storage و QA هم‌زمانی باز است. این شاخه بارگیری summary اولیه و refresh/invalidation را زیر یک generation مشترک می‌برد؛ نتیجه یا exception نسل قدیمی اعمال نمی‌شود. صفحه‌های گروه با سقف چهار درخواست هم‌زمان صف می‌شوند. انتخاب فقط با حذف واقعی ردیف پاک می‌شود و ردیف درج‌شدهٔ مجدد/فیلترشده حفظ می‌شود. تست race افزوده شده؛ اجرا و build هنوز طبق ترتیب پس از جمع‌شدن کدنویسی P04 باز است.
- ۲ دسامبر — P04.01 Group visibility: popover مشترک Gallery/List اکنون گروه‌های دارای مقدار را از `loadGroupSummaries` می‌گیرد و با چک‌باکس visibility هر گروه را از مسیر `GroupBackendService.updateGroup` پنهان/آشکار می‌کند؛ شمار ردیف و نام محلی گروه هم نشان داده می‌شوند. گروه بدون مقدار همچنان با `hideUngrouped` جداگانه کنترل می‌شود. در خطای دریافت، retry ترجمه‌شده ارائه می‌شود؛ metadata تازه، permission و قفل پیش از ذخیره دوباره بررسی می‌شوند. فایل کد: `gallery_view_settings.dart`؛ ترجمه‌های fa/en و gap/inventory/roadmap نیز به‌روز شدند. تست/analyze/build و QA اجرا نشده‌اند؛ JSON/CSV و `git diff --check` بررسی می‌شوند. native List و صفحه‌بندی storage همچنان بازند.
- ۲ دسامبر — P04.01 List image preview: حالت چهارم `image` به metadata مستقل `appflowy_list_view_settings.card_preview` افزوده شد؛ اولین تصویر قابل‌نمایش سند از مسیر امن و محدود `FeedMediaImage` نمایش داده می‌شود و در نبود تصویر به excerpt متن برمی‌گردد. بررسی دسترسی view و سند، سقف و قواعد بارگیری رسانهٔ مشترک، retry/empty state موجود و ارتفاع فشردهٔ ۷۲px حفظ می‌شوند؛ برچسب semantics و hint فارسی/انگلیسی استفاده می‌شوند. فایل‌ها: `database_view_kind.dart`, `gallery_view_settings.dart`, `gallery_page.dart`, `row_document_preview.dart` و اسناد List. تست/analyze/build و QA اجرا نشده‌اند؛ parse ترجمه/CSV و `git diff --check` بررسی می‌شوند.
- ۲ دسامبر — P04.01 List card preview: گزینه‌های None، Page cover و Page text به metadata مستقل `appflowy_list_view_settings.card_preview` اضافه شدند. مقدار پیش‌فرض برای Listهای قدیمی `content` می‌ماند؛ cover و excerpt از مسیرهای موجود کارت استفاده می‌کنند و excerpt فقط پس از بررسی دسترسی نمایش داده می‌شود. انتخاب‌ها fa/en و per-view هستند و save مجوز/قفل را دوباره بررسی می‌کند. فایل‌ها: `database_view_kind.dart`, `gallery_view_settings.dart`, `gallery_page.dart`, `card.dart`, `mobile_card_content.dart`. `git diff --check` و بررسی ایستای JSON/CSV انجام می‌شود؛ تست/analyze/build و QA اجرا نشده‌اند. backend-native List و صفحه‌بندی storage بازند؛ preview تصویر List در برش ۲ دسامبر زیر اضافه شده است.
- بازبینی Calendar در `5fc060e` و اصلاح بعدی: `CalendarBloc.allEvents` تنها مجموعهٔ رویدادهاست و EventController دسکتاپ فقط projection همان state است؛ snapshot بارگیری با update/delete/moveهای محلی merge و پاسخ stale هنگام تعویض فیلد رد می‌شود. date assignment، clear date، hidden row، delete و move از reducerهای nullable-safe عبور می‌کنند و lookup ناموفق state را پاک نمی‌کند. تاریخ خانه‌های ماه از روز مدنی ساخته می‌شود؛ Persian/Jalali/RTL و English/Gregorian حفظ شده‌اند. مسیر root موبایل هنگام dispose صفحه، DatabaseController یا تغییر workspace (از جمله انتقال ID به null) فوراً invalid می‌شود، selection متعلق به route است، visibility کارت با ViewListener همان view تازه می‌شود و create/move/delete/duplicate پیش از درخواست مجوز و قفل را تازه می‌خوانند. متن‌های نمایان Timeline در fa/en ترجمه شده‌اند؛ تاریخ‌های فارسی جلالی و تاریخ‌های انگلیسی میلادی‌اند و جهت فلش‌های بازه RTL را رعایت می‌کند. تست‌های regression افزوده‌اند اما suite، analyze و build اجرا نشده‌اند؛ QA واقعی route/workspace switch، تغییر مجوز هنگام بازبودن، دسترس‌پذیری، نمایش دو locale و timezoneهای DST همچنان در QA یکپارچه باقی است.
- ۲ دسامبر — P04.01 / parity نماهای دیتابیس بر مبنای `7f4d0d1`: ممیزی viewهای Notion در `notion-view-parity-audit.fa.md` ثبت شد. در List، انتخاب رنگ ردیف بر اساس یک property Select/Multi-select per-view به `ViewPB.extra` افزوده شد؛ رنگ از palette/tint موجود theme و surface روشن/تیره مشتق می‌شود، property/row data و schema تغییر نمی‌کنند و guard قفل/مجوز تنظیمات حفظ است. ترجمهٔ en/fa و تست round-trip metadata اضافه شدند. تست/analyze/build هنوز اجرا نشده‌اند؛ گام بعد اجرای تست هدفمند و QA رنگ/permission در RTL/LTR و light/dark است. conditional ruleهای عمومی، گسترش به Board/Calendar/Feed و Map/native layout هنوز بازند.
- بازبینی Calendar در `5fc060e`: صفحهٔ agenda موبایل اکنون فهرست را از `CalendarBloc.allEvents` می‌سازد و بر timestamp مرتب می‌کند، نه از رویداد گذرای `newEvent`. بروزرسانی ردیفِ قبلاً بدون تاریخ در فهرست درج می‌شود؛ پاسخ موفق بدون timestamp رویداد قبلی را حذف می‌کند و خطای lookup state را تغییر نمی‌دهد. خانه‌های ماه با سازندهٔ تاریخ مدنی محاسبه می‌شوند تا DST روز را تکرار/حذف نکند. فارسی/Jalali و English/Gregorian بدون تغییر فرمت‌دهی می‌مانند. شناسهٔ nullable در listener تقویم پیش‌تر اصلاح شده بود. تست/analyze/build اجرا نشده‌اند؛ QA چرخهٔ route ریشه، metadata visibility کارت و دسترسی زنده هنوز باز است.
- [ ] P04.02 Feed: UX، رسانه، نظرات، peek، reader و edit با مجوز؛ backend افزونهٔ Cloud و محدودیت‌ها. propertyهای Feed علاوه بر Gallery/List به‌صورت مستقل در metadata همان view ذخیره می‌شوند و امکان بازنشانی به visibility جدول دارند. پیش‌نمایش محدود صفحهٔ فرزند بلوک‌های ناشناخته را با fallback ترجمه‌شده نشان می‌دهد و متن قابل‌استخراج را حفظ می‌کند؛ رندر بومی همهٔ بلوک‌ها، استقرار Cloud و QA بازند.
- ۱ دسامبر — P04.02 / CSV ردیف ۱۲۲ «Feed view»: fallbackهای reader snapshot برای quote/code/callout و بلوک ناشناخته اکنون از `AppFlowyTheme` برای سطح، radius و spacing می‌خوانند؛ indent همچنان directional است و تست widget روشن/تیره و RTL/LTR اضافه شد. هیچ label، فرمت محتوا، مجوز، pagination یا linked view تغییر نکرد؛ تست/analyze/build اجرا نشده‌اند. رندر بومی همهٔ بلوک‌ها، Cloud/comment-only، شمارش بازدید و QA همچنان بازند.
- [ ] P04.03 Table/Board/Calendar/Timeline: multi-select، bulk edit، group، drag/resize، frozen columns، row detail، RTL. Board دسکتاپ/موبایل انتخاب کارت و Grid دسکتاپ/موبایل انتخاب صریح ردیف و حذف تأییدشده دارند؛ هر دو پیش از حذف قفل/مجوز را تازه می‌خوانند و IDها را با یک درخواست `DeleteRows` می‌فرستند. Calendar دسکتاپ/موبایل و Timeline نیز انتخاب چند رویداد/ردیف، شمارش، پاک‌کردن، تأیید حذف و همان بازبینی مجوز/قفل را دارند؛ در Timeline هنگام انتخاب، drag/resize خاموش می‌شود. حذف گروهی از endpoint دسته‌ای موجود استفاده می‌کند. bulk edit هنوز API چندردیفی ندارد: `UpdateCell` فقط یک ردیف می‌گیرد و هر ردیف Collab سند جداگانه دارد، پس اجرای حلقه‌ای می‌تواند تغییر نیمه‌کاره بسازد؛ قرارداد backend و رفتار partial failure باید طراحی شود. تست و QA باقی است.
- ۱ دسامبر — P04.03 / Bulk Editor: UI مشترک Table/Grid، Timeline، Calendar و Board دسکتاپ/موبایل به event واقعی `BulkUpdateCells` (حداکثر ۱۰۰۰ ردیف) متصل شد. Text، Number، Checkbox، URL، Select و Multi-select پشتیبانی می‌شوند؛ برای انتخابی‌ها Rust changeset نوع‌دار جایگزینی/پاک‌کردن و در Multi-select افزودن/حذف را اعمال می‌کند و IDهای گزینه و نوع property حین batch را کنترل می‌کند. بازخوانی مجوز/قفل/metadata همان view، exclusion فرمول و Rollup، snapshot انتخاب، تأیید جایگزینی، گزارش موفق/ناموفق و انتخاب همه ردیف‌های نمای Grid اضافه شدند. ۶ تست Dart و ۳ تست Rust نوشته شدند، اجرا نشده‌اند (`7d9877e`، `160afd7`، `1b1dcc6`، `0bacb69`). عملیات atomic نیست؛ پشتیبانی Date/Relation/Media/Checklist/Time، UI سایر نماها، مجوز backend و QA چندکاربر و codegen/build باز است. وضعیت Bulk Editor از غایب به ناقص تغییر کرد؛ P04 بسته نیست.
- ۱ دسامبر — P04.03 / Sub-items: مدل نسخه‌دار `databaseSubItemsV1` در View.extra با ID ردیف واقعی، تغییر والد/جداکردن، منع چرخه، ترتیب projection تودرتو، collapse و رفتار والد خارج از فیلتر؛ سرویس بازخوانی مجوز/قفل و عضویت ردیف در view با GetRowMeta و compare والد موردانتظار. پنجرهٔ مدیریت فارسی در Grid دسکتاپ/موبایل با عنوان واقعی، جست‌وجوی فارسی، ایجاد فرزند با CreateRow، تغییر والد و بازکردن Row Detail اضافه شد. در شکست اتصال پس از ایجاد، ردیف حفظ و خطا گزارش می‌شود. پنج تست مدل نوشته شدند؛ اجرا نشده‌اند (`d564e1b`، `efc5ce9`، `23149b1`). رابطه فعلاً per-view است؛ مدل native Rust/Collab در سطح database، نمایش inline در خود Grid، سایر نماها، drag/drop، پاک‌سازی لینک‌های حذف‌شده، CAS چندکاربر و QA/build باز است. Sub-items از غایب به ناقص تغییر کرد.
- ۱ دسامبر — P04.03 / Dependencies: مدل نسخه‌دار `databaseTaskDependenciesV1` در View.extra با ID ردیف واقعی و چند پیش‌نیاز Finish-to-Start، منع چرخه/تکرار، ترتیب توپولوژیک و تشخیص تداخل تاریخ روزانه/زمان‌دار؛ سرویس بازخوانی مجوز/قفل و عضویت در view و بررسی وضعیت فعلی edge. مدیریت فارسی در Grid دسکتاپ/موبایل و Timeline با انتخاب وظیفه و پیش‌نیاز، جست‌وجو، حذف ارتباط و نمایش وظایف وابسته؛ Timeline badge هشدار و connector جهت‌دار برای ردیف‌های تاریخ‌دار قابل‌مشاهده با هندسه مشترک کارت. تاریخ نامشخص به‌عنوان تعارض قطعی محسوب نمی‌شود و هیچ تاریخ خودکار بازنویسی نمی‌شود. شش تست مدل نوشته شدند؛ اجرا نشده‌اند (`adb319a`، `1e71abc`، `9cb04b5`). رابطه فعلاً per-view است؛ مدل native Rust/Collab و اشتراک روابط میان نماها، زمان‌بندی خودکار اختیاری و lag، پاک‌سازی لینک‌های حذف‌شده، QA تصویری و build باز است. Dependencies از غایب به ناقص تغییر کرد.
- ۱ دسامبر — P04.03 / Sprints: مدل نسخه‌دار `databaseSprintsV1` در View.extra با ID ردیف واقعی، Backlog، برنامه‌ریزی/شروع/پایان، حداکثر یک active، تخصیص یکتا، تغییر عنوان و تاریخ، snapshot آمار تاریخی و انتقال ناتمام‌ها به Backlog یا اسپرینت آینده با انتخاب صریح. سرویس خواندن Checkbox واقعی برای progress، تغییر مستقیم Checkbox از UI با کنترل مجوز/قفل/عضویت، تفکیک وضعیت نامشخص، بازخوانی snapshot قبل از پایان و بررسی fingerprint metadata؛ حذف تخصیص stale بدون حذف ردیف. UI فارسی Table دسکتاپ/موبایل و Timeline، جست‌وجو و تاریخ ورودی/نمایش جلالی (ذخیره ISO)، هفت تست مدل اضافه شدند (`49a4432`، `091bfab`، `f6b2e88`). تست‌ها و build اجرا نشده‌اند؛ scope فعلی per-view است و فقط Checkbox برای معیار تکمیل پشتیبانی می‌شود. Status/Select، recurrence خودکار، Board اختصاصی، فیلتر/group native، اشتراک database-wide، تراکنش چندکاربر و QA بازند. Sprints از غایب به ناقص تغییر کرد.
- ۱ دسامبر — P04.03 / Sub-grouping: metadata نسخه‌دار `databaseSubgroupV1` در View.extra با انتخاب ویژگی ثانویهٔ متفاوت از گروه اصلی و ذخیرهٔ hideEmpty؛ SingleSelect/MultiSelect/Checkbox از سلول‌های واقعی خوانده می‌شوند و ID گزینه، ترتیب ردیف، مقدار خالی و نامشخص تفکیک می‌شوند. UI فارسی تنظیمات و زیرگروه‌های قابل جمع‌شدن در Gallery/List و Board دسکتاپ/موبایل اضافه شد؛ در Gallery/List فقط صفحات بارگیری‌شده partition می‌شوند و hideEmpty تا آخرین صفحه اعمال نمی‌شود. Board دارای swimlane افقی هم‌تراز در ستون‌های اصلی، شمارش ID یکتا، خواندن مشترک سلول‌ها، تازه‌سازی سریالی و guard پاسخ قدیمی است. هشت تست مدل نوشته شدند (`5b06806`، `2f7664b`، `3ff9acf`، `417d0b3`، `666976b`، `7839170`)؛ اجرا نشده‌اند. مدل فعلاً per-view/Flutter است؛ grouping بومی Rust، فیلدهای Person/Relation/Date و انواع دیگر، drag/drop هم‌زمان دو ویژگی و عملیات ساخت کارت در swimlane، embedded views و QA/build باز است. Sub-grouping از غایب به ناقص تغییر کرد.
- ۱ دسامبر — بازبینی تجربه و رفتار مطابق Notion: Sub-items داخل title cell و projection جدول، منوی ردیف برای create/reparent/detach، enable/disable غیرمخرب؛ Row Selection با hover checkbox و header select-all و Shift range؛ انتقال کنترل پروژه به More settings دسکتاپ و Sub-groups به View Settings؛ اتصال Dependencies با drag handle روی Timeline و enable/disable؛ پایان Sprint با تأیید تاریخ بعدی، سه مقصد ناتمام‌ها، شروع بعدی و ایجاد آینده، snapshot تاریخی. کامیت‌ها: `71f257a`، `00a53a8`، `4886ad3`، `1be6974`، `1c230de`، `ce7d464`، `7969b5f`. معیار خروج و تمام شکاف‌های باقی‌مانده در `doc/notion-feature-parity-acceptance.fa.md` ثبت شده‌اند. هیچ موردی به دلیل UI یا ثبت commit به وضعیت کامل ارتقا نیافت. تست/بیلد و QA تصویری هنوز اجرا نشده‌اند.
- [ ] P04.04 Chart/Dashboard: series، data source، aggregation، فیلتر، layout و performance. ممیزی نشان داد هر کارت داشبورد از `DashboardSourceSession` مشترک استفاده می‌کند و اعلان سطح view آن snapshot را تازه می‌کند؛ بنابراین `ChartPage` در این حالت دیگر برای هر ردیف/ویژگی `CellListener` جدا نمی‌سازد و نمودار مستقل همچنان listener سلولی دارد. سیاست در `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/chart_cell_subscriptions.dart` و `chart_page.dart` پیاده شد؛ آزمون رگرسیون در `frontend/appflowy_flutter/test/unit_test/chart_cell_subscriptions_test.dart` اضافه شد. طبق زمان‌بندی برنامه، آزمون، analyze و build هنوز اجرا نشده‌اند؛ Flutter و Dart نیز در این محیط نصب نیستند. در همان تغییر، درصد سهم هر بخش نمودار حلقه‌ای در legend با قالب locale و از مجموع بخش‌های نمایش‌داده‌شده (از جمله «موارد دیگر») محاسبه می‌شود؛ منطق در `frontend/appflowy_flutter/lib/plugins/database/domain/chart_donut_percentage.dart` و `chart_page.dart` اضافه شد و آزمون در `frontend/appflowy_flutter/test/unit_test/chart_donut_percentage_test.dart` نوشته شد. آزمون، analyze و build هنوز اجرا نشده‌اند؛ همچنین اندازهٔ حفرهٔ Donut در سه سطح کوچک/متوسط/بزرگ در ChartViewSettings و metadata مستقل کارت ذخیره می‌شود؛ پیش‌فرض متوسط ضخامت قبلی را حفظ می‌کند. کنترل با کلیدهای fa/en در `chart_page.dart` اضافه شد و تغییر منبع Dashboard اندازه را نگه می‌دارد. تست serialization در `frontend/appflowy_flutter/test/unit_test/chart_view_settings_test.dart` نوشته شده؛ آزمون، analyze، build و QA اجرا نشده‌اند و برچسب درصد روی خود بخش Donut نیز با formatter locale و دادهٔ واقعی رسم می‌شود؛ برای جلوگیری از تداخل فقط وقتی طول قوس و ضخامت حلقه جا بدهند نمایش دارد و legend برای بخش‌های کوچک باقی می‌ماند. هندسه در `chart_donut_percentage.dart` و رسم در `chart_page.dart` است؛ آزمون شرط fit اضافه شد. تست‌ها، analyze، build و QA اجرا نشده‌اند؛ P04.04 باز است. در تکمیل guardهای P05، `ChartPage._filterFields` اکنون `shouldProtectRichTextField(fieldId)` را از `DatabaseController` بررسی می‌کند تا RichText محافظت‌شده در گروه‌بندی و فیلتر انتخاب نشود؛ تست اختصاصی Chart برای این guard افزوده نشده و تأیید رفتار به QA گروهی موکول است. انتخاب رنگ هر دستهٔ Donut با رنگ‌های معنایی پوسته در metadata مستقل view/card ذخیره می‌شود؛ رنگ پیش‌فرض palette حفظ شده و فیلتر، محاسبه و منبع داده تغییر نمی‌کنند.
- ۲ دسامبر — P04.04، CSV ردیف‌های Chart axes and colors، Chart view، Donut charts و Dashboard widgets: Height چهارسطحی، grid روشن/خاموش، نام محورهای X/Y، برچسب مقدار Bar/Line، Smooth line، Gradient area، حالت برچسب Donut (دسته/مقدار/درصد/ترکیبی) و مجموع مرکز اضافه شد. تنظیم‌ها در ChartViewSettings ذخیره می‌شوند؛ کارت Dashboard از تنظیم مستقل ارتفاع خودش استفاده می‌کند و تنظیم‌های نمودار در metadata کارت می‌مانند. Painter از دادهٔ جاری، locale و رنگ‌های semantic پوسته استفاده می‌کند؛ hit testing با فضای رسم جدید هم‌راستا شد. تست/build/Cloud اجرا نشدند؛ `git diff --check` تنها gate است و QA روشن/تیره و RTL/LTR باز می‌ماند.
- ۲ دسامبر — P04.04، فیلترهای شرطی تو‌در‌تو: گروه‌های AND/OR تا دو سطح و ۱۲ شرط در Chart view و هر کارت Dashboard ذخیره می‌شوند؛ ارزیابی بازگشتی پیش از محاسبهٔ نمودار روی همان سلول‌های منبع زنده انجام می‌شود و فیلد شرط قبل از metric خوانده می‌شود. فرمت قدیمی `match_any/rules` بدون migration خوانده می‌شود؛ metadata خراب/ناسازگار fail-closed باقی می‌ماند و `shouldProtectRichTextField` برای همهٔ شرط‌ها برقرار است. fa/en اضافه شد؛ مجوز و مسیر sync تغییر نکردند. تست/build/Cloud اجرا نشدند؛ فقط بررسی ایستا و `git diff --check` برنامه‌ریزی شده‌اند؛ QA گروه‌های ترکیبی، RTL/LTR و تغییر زندهٔ داده باز است.
- ۲ دسامبر — P04.04، drilldown نمودار: بازکردن گروه اکنون جدول فقط‌خواندنیِ صفحه‌پذیر با ویژگی‌های سازگار و قابل‌نمایش همان view می‌دهد. snapshot منبع Dashboard نیز `FieldSettings` همان view را بارگیری می‌کند؛ اگر metadata visibility خوانده نشود، منبع fail-closed می‌شود. ستون پنهان و backing RichText محافظت‌شده کنار گذاشته می‌شوند؛ عدد، انتخاب، چک‌باکس و تاریخ به قالب locale تبدیل می‌شوند؛ خواندن سلول‌ها سقف هم‌زمانی دارد و مجوز پیش از هر خواندن دوباره بررسی می‌شود. تست/build/Cloud اجرا نشدند؛ `git diff --check` و JSON parse gate هستند؛ propertyهای Relation/Media/Formula/Rollup، ذخیرهٔ drilldown به‌عنوان view و QA تعامل زنده هنوز بازند.
- ۲ دسامبر — P04.04، ردیف‌های CSV 58، 59، 85 و 106: ممیزی call siteهای `ChartPage` نشان داد کلیدهای تنظیمات Style، drilldown، Donut و رنگ سری در فایل‌های ترجمه حاضر نبودند، با اینکه کد از آن‌ها استفاده می‌کرد. همهٔ کلیدهای ثابت و dynamic مورد استفاده اکنون در `frontend/resources/translations/fa.json` و `en-US.json` موجودند؛ placeholder نام سری حفظ شده است. در کد، رنگ سری از قبل به painter Bar/Line می‌رسید: برای Bar تک‌سری یکنواخت و برای Bar/Line چندسری مستقل؛ این بازبینی فقط ترجمه را کامل کرد. JSON parse و `git diff --check` انجام شد؛ تست، analyze، build و Cloud اجرا نشدند. گام بعد: QA منوی رنگ و Style در fa/en، RTL/LTR و light/dark.
- ۲ دسامبر — P04.04، CSV ردیف‌های 58، 59، 85 و 106: گزینهٔ «رنگ بر اساس مقدار» برای Bar و Donut اضافه شد. تنظیم `color_by_value` در `ChartViewSettings` ذخیره می‌شود؛ Dashboard از metadata مستقل هر کارت استفاده می‌کند. painter بر اساس بازهٔ مقدارهای واقعی پس از filter/aggregation سایهٔ semantic رنگ هر سری/دسته را با افزایش مقدار تیره‌تر می‌کند؛ Line و KPI این گزینه را ندارند. fa/en افزوده شد؛ منبع داده، مجوز و sync تغییر نکردند. تست/build/Cloud اجرا نشدند؛ بررسی ایستای JSON و `git diff --check` انجام می‌شود. گام بعد: محور تاریخ پیوسته یا color picker دلخواه سری.
- ۲ دسامبر — P04.04، CSV ردیف‌های 58، 59، 85 و 106: picker رنگ سری Bar/Line و دستهٔ Donut از سه رنگ semantic به ۹ رنگ tint موجود AppFlowy گسترش یافت. رنگ‌های Purple/Pink/Light Pink/Orange/Yellow/Lime/Green/Aqua/Blue از `SelectOptionColorPB` و `AFThemeExtension.tint1..9` resolve می‌شوند و با نام enum در map موجود `series_colors`/`donut_category_colors` ذخیره می‌شوند؛ کلیدهای قدیمی primary/secondary/tertiary و automatic بدون migration حفظ شده‌اند. برچسب رنگ از translationهای مشترک fa/en می‌آید؛ menu، هدف لمسی و guard ویرایش قبلی حفظ شدند. تست/build/Cloud اجرا نشدند؛ بررسی ایستای پوشش enum و `git diff --check` انجام می‌شود. رنگ RGB دلخواه و QA روشن/تیره/RTL/LTR هنوز بازند.
- ۲ دسامبر — P04.04، CSV ردیف‌های 58، 59، 85 و 106: کلیک روی legend اکنون visibility سری‌های Bar/Line و دسته‌های Donut را در `ChartViewSettings` ذخیره می‌کند؛ کلید سری به field ID و کلید دسته به field/category identity متصل است. Chart مستقل از مسیر به‌روزرسانی extra نما و کارت Dashboard از metadata همان کارت ذخیره می‌شود؛ پاک‌کردن آخرین انتخاب نیز کلید قدیمی را از metadata حذف می‌کند. در حالت فقط‌خواندنی، toggle فقط برای همان نمونهٔ باز است و نوشتن انجام نمی‌شود. سقف metadata برای سری ۸ و دسته ۱۰۰ کلید است؛ plot، مخرج درصد Donut و guard مجوز موجود حفظ شدند. کلید UI جدیدی نیاز نبود؛ تست، build، Cloud و QA اجرا نشدند؛ `git diff --check` بررسی می‌شود.
- ۲ دسامبر — P04.04، CSV ردیف‌های 58، 59 و 85: گزینهٔ تجمعی برای Bar/Line اضافه شد. فقط وقتی همهٔ سری‌ها Sum یا Count هستند و محور X به‌ترتیب صعودی دسته‌ها یا تاریخ مرتب است، تنظیم در UI فعال می‌شود؛ جمع تجمعی روی مقدارهای تجمیع‌شدهٔ زندهٔ هر گروه قبل از محدودکردن تعداد نقاط محاسبه و با تنظیم همان view/card ذخیره می‌شود. Donut/KPI و میانگین/کمینه/بیشینه پشتیبانی نمی‌شوند؛ مجوز و دادهٔ منبع تغییر نکردند. fa/en افزوده شد؛ تست، build، Cloud و QA اجرا نشدند؛ `git diff --check` و parse ترجمه/کاتالوگ بررسی می‌شوند. گام بعد: محور تاریخ پیوسته، زیرگروه‌های X و محور چندگانه؛ RGB آزاد بعدها در برش مستقل رنگ custom پیاده شد.
- ۲ دسامبر — P04.04، CSV ردیف‌های 58، 59، 85 و 106: Visible groups برای Bar/Line اضافه شد؛ دسته‌های X از legend و منوی visibility قابل پنهان/بازگردانی‌اند، painter، محور و hit-test فقط گروه‌های فعال رسم می‌کنند و drilldown برای دستهٔ فعال همچنان به ردیف‌های همان دسته محدود است. وضعیت در `hidden_group_keys` به‌صورت per-view/per-card ذخیره می‌شود؛ metadata قدیمی `hidden_donut_category_keys` خوانده و هنگام ذخیرهٔ بعدی به کلید عمومی مهاجرت می‌کند. کنترل در حالت فقط‌خواندنی محلی است؛ فیلتر، دادهٔ منبع و ACL تغییر نکردند. حالت بدون گروه قابل‌نمایش پیام fa/en دارد؛ Bar/Line حداکثر ۲۰۰ گروه را نگه می‌دارند و رسم می‌کنند، هم‌تراز سقف مستند Notion. ممیزی راهنمای Notion تأیید کرد Height، Grid line، Axis name، Data labels، Smooth line و Gradient area از قبل در تنظیمات و painter واقعی پیاده شده‌اند؛ این گام آن رفتار را تکرار نمی‌کند. تست، build، Cloud و QA اجرا نشدند؛ `git diff --check` و parse ترجمه/کاتالوگ بررسی می‌شوند. گام بعد: محور تاریخ پیوسته و زیرگروه‌های X.
- ۲ دسامبر — P04.04، محور زمانی و subgroup Chart: Bar افقی/عمودی و Line مرکز/عرض واقعی bucket تاریخ را بر اساس مدت روز/ماه/سال جلالی/میلادی رسم می‌کنند؛ فاصلهٔ خالی و سقف ۲۰۰ بازه حفظ‌اند و hit-test/label sampling هم‌تراز مقیاس است. subgroup دوم از property دسته‌بندی واقعی تا ۵۰ دسته (۴۹ + «سایر» در overflow) و حداکثر چهار معیار cross-product می‌سازد؛ grouped/stacked/cumulative، رنگ و visibility سری‌ها در Chart مستقل و Dashboard card حفظ می‌شوند. تنظیمات در `ChartViewSettings` per-view/card هستند و تغییر schema/backend/data/ACL ندارد. محدودیت بازهٔ دلخواه، computed property، multi-axis، stacked area و QA باقی است؛ تست/analyze/build/codegen اجرا نشدند. بررسی‌ها: `git diff --check`، چهار JSON و CSV 326 ردیفی.
- [ ] P04.05 چندمنبعی و linked view، فیلتر/Sort/group، قفل و native view compatibility.
- معیار خروج: persistence، sync، access، real data، empty/error states؛ هر view در desktop/mobile.

## P05 — Formula و Rollup بومی
- [ ] P05.01 مدل مشترک Collab، protobuf و Rust؛ بررسی نسخه و مهاجرت بدون از دست دادن ID. ممیزی محلی: `FieldType` در Rust شماره‌های ۰ تا ۱۴ دارد و Formula/Rollup در آن نیست؛ وابستگی `collab-database` به revision `4dfccef` از AppFlowy-Collab pin شده و type بومی فعلاً در آن قرارداد نیست. `FieldPB` پروتکل را با `field_type` و `type_option_data` جداگانه حمل می‌کند. پیاده‌سازی فعلی ستون `RichText` را نگه می‌دارد و تعریف را زیر `databaseFormulaFields`/`databaseRollupFields` در `ViewPB.extra` همان نما می‌گذارد. مقدار ناشناخته در تبدیل محلی فعلی به `RichText` برمی‌گردد؛ `switch_to_field_type` نیز type option و محتوای سلول را از مسیر transform تغییر می‌دهد، پس تبدیل محاسباتی نباید از مسیر عادی تغییر نوع عبور کند. تست قرارداد Rust شماره‌های قدیمی، سریال‌سازی عددی و fallback ناشناخته را تثبیت می‌کند. برای مدل بومی باید شماره‌های موجود و `field_id` ثابت بمانند، شمارهٔ تازه فقط افزوده شود، دادهٔ سلول‌های متنی قبلی حفظ و تعریف‌های همهٔ نماهای هر دیتابیس جمع‌آوری شوند؛ تعارض تعریف یک شناسه میان نماها باید پیش از مهاجرت حل شود. تا پشتیبانی Collab/Cloud و سازگاری کلاینت قدیمی هیچ داده‌ای تبدیل نشود. `ComputedFieldMigrationPlan` اکنون فقط تحلیل‌گر بدون نوشتن است: فهرست کامل ID نماهای مورد انتظار را لازم دارد، تعارض Formula/Rollup و نسخه/metadata ناخوانا را مسدود می‌کند و رشتهٔ دقیق `ViewPB.extra` هر نما را برای بازگردانی metadata نگه می‌دارد؛ این snapshot شامل سلول‌ها نیست و مجوز اجرای migration یا rollback داده‌ای نمی‌دهد.
- [ ] P05.02 evaluator نوع‌دار، Relation dependency، cycle detection، cache/invalidation. ارزیاب Flutter و خروجی نوع‌دار Rollup برای Formula همان ردیف موجود است؛ نتیجه در cell یا backend query نوشته نمی‌شود. `ComputedFieldMetadata` اکنون marker افزایشی `databaseComputedFieldsVersion=1` را هنگام ذخیرهٔ Formula/Rollup می‌نویسد؛ metadata بدون marker یا نسخهٔ ۰ همچنان legacy خوانده می‌شود و نسخهٔ ناشناخته نه محاسبه و نه بازنویسی می‌شود. شکل mapهای فعلی ثابت است و marker هیچ مهاجرتی اجرا نمی‌کند؛ پیش از تغییر format/version بعدی، خوانندگان کمکی dashboard و Feed و انتخاب property مقصد Rollup نیز باید قرارداد marker را رعایت کنند. `RollupFieldService.save` نیز Relation/property مقصد و سازگاری aggregation عدد/تاریخ را دوباره بررسی می‌کند و تعارض هم‌زمان Formula/Rollup روی یک شناسه را نمی‌پذیرد. خواندن metadata ناشناخته یا خراب اکنون fail-closed است: Grid، row detail، custom text cells و Card/Gallery سلول‌های RichText همان view را فقط‌خواندنی می‌کنند؛ TextCellBloc هم رویداد ذخیره را رد می‌کند و `OpenRowPageButton` نیز guard `shouldProtectRichTextField` را به bloc خود می‌دهد. Feed preview، Dashboard source و انتخاب مقصد Rollup از parser مشترک استفاده می‌کنند و با metadata خراب/ناشناخته fail-closed می‌شوند. در ChartPage مستقل، `_filterFields` اکنون `shouldProtectRichTextField` را بررسی می‌کند و RichText محافظت‌شده را از group/filter حذف می‌کند؛ برای eligibility تست اختصاصی Chart افزوده نشده؛ تأیید رفتار به اجرای تست و QA گروهی موکول است. حالت محافظه‌کارانه همهٔ RichTextهای آن view را می‌بندد چون ID قابل‌اعتماد نیست. این محدودیت per-view است و جای هماهنگی metadata میان نماها یا کنترل دسترسی backend را نمی‌گیرد. اعتبارسنجی سمت backend و حل race همگام‌سازی باز است.
- [ ] P05.03 filter/sort/group/calculation بر خروجی محاسبه و rollup تودرتو؛ editor و validation. ایجاد Formula/Rollup از منوی واحد New Property در Grid دسکتاپ و موبایل اضافه شد؛ نوع محاسبه‌ای در Edit Property ستون دسکتاپ نمایش داده و بدون ردیف قابل ویرایش است. مدل native، تغییر نوع property موجود و سایر نماها همچنان بازند؛ ویرایش Formula/Rollup از header موبایل اکنون همان editor بدون ردیف و با بررسی مجوز را باز می‌کند؛ metadata ناخوانا نیز headerهای RichText محافظت‌شده را از editor فیزیکی می‌بندد. تست قرارداد شماره‌های `FieldType` و سازگاری marker metadata افزوده‌اند؛ اجرای تست‌ها و analyze/build طبق برنامه به QA گروهی موکول است.
- [ ] P05.02 evaluator نوع‌دار، Relation dependency، cycle detection، cache/invalidation. ارزیاب Flutter و خروجی نوع‌دار Rollup برای Formula همان ردیف موجود است؛ نتیجه در cell یا backend query نوشته نمی‌شود. `ComputedFieldMetadata` اکنون marker افزایشی `databaseComputedFieldsVersion=1` را هنگام ذخیرهٔ Formula/Rollup می‌نویسد؛ metadata بدون marker یا نسخهٔ ۰ همچنان legacy خوانده می‌شود و نسخهٔ ناشناخته نه محاسبه و نه بازنویسی می‌شود. شکل mapهای فعلی ثابت است و marker هیچ مهاجرتی اجرا نمی‌کند؛ پیش از تغییر format/version بعدی، خوانندگان کمکی dashboard و Feed و انتخاب property مقصد Rollup نیز باید قرارداد marker را رعایت کنند. `RollupFieldService.save` نیز Relation/property مقصد و سازگاری aggregation عدد/تاریخ را دوباره بررسی می‌کند و تعارض هم‌زمان Formula/Rollup روی یک شناسه را نمی‌پذیرد. خواندن metadata ناشناخته یا خراب اکنون fail-closed است: Grid، row detail، custom text cells و Card/Gallery سلول‌های RichText همان view را فقط‌خواندنی می‌کنند؛ TextCellBloc هم رویداد ذخیره را رد می‌کند و `OpenRowPageButton` نیز guard `shouldProtectRichTextField` را به bloc خود می‌دهد. Feed preview، Dashboard source و انتخاب مقصد Rollup از parser مشترک استفاده می‌کنند و با metadata خراب/ناشناخته fail-closed می‌شوند. ChartPage مستقل اکنون نیز `_filterFields` را با `shouldProtectRichTextField` می‌بندد؛ فیلتر ذخیره‌شده‌ای که پس از parse دیگر معتبر نیست در `ChartFilterSettings.isValidFor` به خروجی خالی می‌رسد. حالت محافظه‌کارانه همهٔ RichTextهای آن view را می‌بندد چون ID قابل‌اعتماد نیست. این محدودیت per-view است و جای هماهنگی metadata میان نماها یا کنترل دسترسی backend را نمی‌گیرد. اعتبارسنجی سمت backend و حل race همگام‌سازی باز است.
- [ ] P05.03 filter/sort/group/calculation بر خروجی محاسبه و rollup تودرتو؛ editor و validation. ایجاد Formula/Rollup از منوی واحد New Property در Grid دسکتاپ و موبایل اضافه شد؛ نوع محاسبه‌ای در Edit Property ستون دسکتاپ نمایش داده و بدون ردیف قابل ویرایش است. Filter/Sort و گروه‌بندی محلی Formula/Rollup در Grid بومی اکنون از snapshot typed به نتیجهٔ واقعی Grid متصل‌اند؛ فیلتر عددی برای Rollupهای عددی و فیلتر تاریخ برای earliest/latest date به evaluator وصل‌اند؛ در Query، گروه‌ها فقط پس از فیلتر و مرتب‌سازی ساخته می‌شوند. مدل native، تغییر نوع property موجود، Rollup مقصد تودرتو، Chart و دیگر نماها و مهاجرت همچنان بازند؛ ویرایش موبایل انجام شده است. تست قرارداد شماره‌های `FieldType` و سازگاری marker metadata افزوده‌اند؛ query metadata v2 نسخهٔ v1 را می‌خواند و typed Rollup filters را persist می‌کند؛ بررسی فعلی فقط diff ایستا است و تست/analyze/build/QA اجرا نمی‌شوند.
- ۲ دسامبر — P05.03 / guard و تحلیل قرارداد query: ابتدا editorهای مشترک از انتخاب native Formula/Rollup را بستند؛ ادامهٔ همین گام با برش end-to-end در یادداشت بعدی محدودیت native را با query محلی Grid پوشش می‌دهد. در این checkout `collab-database=4dfccef` هنوز Formula/Rollup را در FieldType یا query pipeline نمی‌شناسد؛ Chart مستقل در worktree دیگر هماهنگ شده و در این شاخه تغییر نکرد. `git diff --check` پاک بود؛ تست/analyze/build/codegen اجرا نشده بود و Rust static check از مسیر جاری عبور نکرد.
- ۲ دسامبر — P05 / query typed و editor موبایل: `ComputedQueryMetadata` اکنون نسخهٔ ۲ می‌نویسد و نسخهٔ ۱ متنی را برای سازگاری می‌خواند؛ نسخه/شکل ناشناخته fail-closed است و کلاینت قدیمیِ v1-only metadata v2 را رد می‌کند. Grid فیلترهای Number را برای count و aggregationهای عددی، و DateTime را برای earliest/latest date از مقدار typed ارزیابی می‌کند؛ empty/value conditions و مقایسهٔ روز تقویمی حفظ می‌شوند؛ parser عددی رقم‌های فارسی/عربی و جداکنندهٔ اعشاری locale را می‌پذیرد. درصد Rollup به‌دلیل تفاوت مقدار محاسباتی ۰..۱ و نمایش درصدی فعلاً TextFilter می‌ماند؛ Formula خروجی عدد/تاریخ type inference ندارد. فیلترهای typed برای metadata قدیمی یا تعریف تغییرکرده رد می‌شوند. Dashboard/Feed همچنان وجود هر computed query را fail-closed رد می‌کنند؛ Chart و سایر viewها evaluator ندارند. بررسی فقط ایستا و `git diff --check` است؛ تست، analyze، build و QA اجرا نشده‌اند.
- معیار خروج: migration/rollback، parity tests و sync؛ بدون تبدیل دادهٔ موجود قبل از تکمیل مسیرها.

- ۱ دسامبر — audit مسیرهای title lookup مستقیم: Dashboard linked view، جست‌وجوی Timeline، فهرست بدون تاریخ Timeline و انتخاب‌گرهای والد Grid/Inline Sub-items، Sprints و Task Dependencies اکنون backing عنوان RichText محاسباتی را نمایش نمی‌دهند؛ metadata ناشناخته از guard همان DatabaseController محافظت می‌شود و cache پاک می‌شود. rendererهای عمومی `EditableTextCell` و `TextCardCell` نیز مقدار محافظت‌شده را نمایش/کپی نمی‌کنند و فوکوس ویرایش را می‌بندند. `OpenRowPageButton` هنگام metadata محافظت‌شده backing را به‌عنوان `fixedTitle` نمی‌فرستد و از fallback ترجمه‌شده استفاده می‌کند. اصلاح Chart در worktree مالک Chart ثبت شده اما در `origin/main=7f4d0d1` نیست؛ برای پرهیز از هم‌پوشانی تغییر نکرد. تست/build طبق درخواست اجرا نشد.
- ۲ دسامبر — اصلاح رگرسیون renderer مشترک P05: `readOnly` از hide guard جدا شد؛ RichText عادی در Grid/row detail و Card نمایش داده می‌شود و فقط غیرقابل‌ویرایش است. تنها `shouldProtectRichTextField` مقدار backing و copy را پنهان می‌کند؛ computed cell همچنان read-only و بدون focus می‌ماند. `TextCellBloc` predicate زنده را در handler رویداد و درست پیش از persistence پس از debounce دوباره می‌سنجد؛ pending save با فعال‌شدن guard لغو می‌شود. `git diff --check` اجرا شد؛ تست/build طبق درخواست اجرا نشد.

## P06 — Buttons و Templates
- [ ] P06.01 native database Button property، تعریف و اجرای action، مجوز و تأیید destructive actions. بلوک سند action مربوط به row را می‌تواند اجرا کند، اما جایگزین property/column دیتابیس نیست.
- [ ] P06.02 chain چند action، row templates با property/media و body، duplicate و import/export فایل JSON نسخه‌دار؛ زنجیرهٔ مرتب در بلوک `template_button` موجود است و مرحلهٔ درخواست تأیید پیش از action بعدی نیز اضافه شد. تنظیم property ردیف از RichText/Number/Checkbox/URL/Date به Single-select/Multi-select و Relation گسترش یافت؛ action تاریخ امکان پاک‌کردن و تنظیم ساعت دارد. option IDها و row IDهای مقصد ذخیره و هنگام اجرا با schema و rows جاری تطبیق داده می‌شوند. تغییر selection در یک changeset می‌آید؛ اگر سلول هم‌زمان پس از read تغییر کند، exact replace به CAS backend نیاز دارد. لغو تأیید زنجیره را متوقف می‌کند؛ اگر پیش از لغو تغییری اعمال شده باشد، پیام partial failure نمایش داده می‌شود. default Media و رفتار زمان‌بندی همچنان بازند.
- [ ] P06.03 recurring templates با scheduler قابل بازیابی و اجرای idempotent.
- معیار خروج: عملیات واقعی ردیف/صفحه با گزارش خطا، حفظ داده و مجوز.
- ممیزی ۱ دسامبر: قالب ردیف فعلی propertyهای متنی، عددی، تاریخ، انتخاب، چک‌باکس، URL و Relation و بدنهٔ Markdown را می‌سازد؛ پیش از ذخیرهٔ تعریف و ساخت ردیف، قفل و مجوز تازهٔ view را می‌خواند و در خطای بررسی fail-closed است. تکثیر محلی قالب، مقدارها و بدنه را با شناسه و نام یکتا کپی می‌کند و از همان guard ذخیره استفاده می‌کند. بستهٔ JSON نسخه‌دار از فایل‌گزین وارد و صادر می‌شود؛ اندازهٔ بسته به ۱ MiB محدود است و قالب، نسخه، ساختار و مقدارها پیش از یک نوشتن metadata اعتبارسنجی می‌شوند. شناسه‌های فیلد با ID یا نام/نوع یکتای مقصد نگاشت می‌شوند، گزینه‌های Select با نام تطبیق می‌خورند و Relation فقط برای دیتابیس مقصد یکسان نگه داشته می‌شود؛ مقدارهای بی‌تطبیق گزارش می‌شوند. دسکتاپ خروجی را در مسیر انتخابی می‌نویسد، موبایل بایت‌ها را به file picker می‌دهد و Web با Blob دانلود می‌کند؛ سقف Web پس از تحویل bytes از picker بررسی می‌شود، پس QA فایل‌های بزرگ لازم است. خطاها ترجمه شده‌اند. import تضمین تراکنش چنددستگاهی ندارد چون `updateViewExtra` CAS ندارد؛ تغییر میان read و write به قرارداد backend نیاز دارد. دکمهٔ قالب سند نیز هنگام اجرا مجوز صفحه را دوباره بررسی می‌کند، اجرای هم‌زمان را می‌بندد و اگر درج ارجاع صفحهٔ تازه‌ساخته‌شده شکست بخورد، همان صفحه را پاک می‌کند؛ شکست پاک‌سازی پیام جداگانه دارد. اگر ویرایشگر وسط apply بسته شود و نتیجهٔ درج مشخص نباشد، صفحه حفظ می‌شود تا ارجاع احتمالی قطع نشود. این کار کامل‌بودن P06 نیست: native database Button property، مقدار پیش‌فرض Media، scheduler و QA/runtime همچنان بازند. تست/analyze/build اجرا نشده‌اند؛ QA file picker روی دسکتاپ، موبایل و Web نیز باقی است.

## P07 — Map View
- [ ] P07.01 مدل Location، lat/lon/address و validation؛ تکمیل value object و parser محلی انجام شده، اما field/cell persistence نیست. روی مبنای `7f4d0d1` pin هشت crate همچنان `4dfccef` است؛ upstream `main be5aa89` و `release/0.3.0 7144295` drop-in نیستند، Location ندارند و IDهای ۱۵/۱۶ را برای Person/Rollup مصرف می‌کنند. قرارداد wire و migration در [قرارداد Location](p07-location-field-contract.fa.md) است؛ دامنهٔ قابلیت‌ها و design acceptance در [ممیزی parity و طراحی Map](p07-map-parity-design.fa.md) ثبت شده. این آیتم باز است.
- [ ] P07.02 نمای واقعی با pin و بازکردن رکورد، pan/zoom، سقف ۱۰۰، `Map by`، Place filter/sort و جایگزین صفحه‌کلید؛ پس از field/location contract و تصمیم provider. نمای Map، renderer و dependency/provider در checkout وجود ندارد.
- [ ] P07.03 رفتار offline/error/permission، موبایل، sync، ACL، fa/en، RTL و Light/Dark. privacy/consent و عدم ارسال مختصات بدون تصمیم provider لازم است.
- معیار خروج: Location ذخیره‌شدهٔ سازگار، نمای واقعی متصل به query و ACL، UI دسترس‌پذیر و ترجمه‌شده، و provider/geocoding با تنظیم امن/بدون secret client؛ هیچ دادهٔ موجود خودکار تبدیل نشود.
- ۱ دسامبر — ممیزی P07.01 و ارتقای Collab روی `80dfcbe`: upstream `main be5aa89` و `release/0.3.0 7144295` هر دو دیگر crate جداگانهٔ `collab-database` ندارند؛ `yrs` به‌ترتیب 0.25 و 0.24 است و هیچ‌یک FieldType/codec Location ندارند؛ ۱۵ و ۱۶ برای Person و Rollup هستند. ارتقای تنها pin رد شد تا migration یکپارچهٔ crate/API و Location upstream طراحی شوند. قرارداد، ۹ معیار پذیرش و ماتریس سازگاری/rollback در `doc/p07-location-field-contract.fa.md` تکمیل شد؛ CSV ردیف ۱۷۴ و gap register به‌روز شدند. تست/build صریحاً اجرا نشد؛ فقط `git diff --check` بررسی شد. هیچ داده/ID تغییر نکرد. گام بعد: قرارداد رسمی upstream و سپس آزمون‌های round-trip و mixed-client پیش از rollout.
- ۲ دسامبر — ممیزی رسمی Map در مبنای `7f4d0d1`: راهنمای Notion از Place property، geocoding شخص ثالث برای جست‌وجوی نشانی، نمایش حداکثر ۱۰۰ رکورد، pin-to-page، pan/zoom، Place filter/sort متنی و انتخاب property از `Map by` می‌گوید؛ فاصله‌یابی در خود Notion هم پشتیبانی نمی‌شود. در AppFlowy فقط `Location` محلی و parser مختصات URL وجود دارد؛ kind/renderer، FieldType/row persistence و dependency نقشه وجود ندارد. pin محلی `4dfccef` است و upstream `be5aa89`/`7144295` Location ندارد؛ تنها ارتقای dependency ناامن است. چون basemap/provider و ارسال مکان نیازمند تصمیم privacy/زیرساخت‌اند، UI ظاهری/نقشهٔ mock ساخته نشد. دامنه و معیار design tokens، fa/en، RTL، themes، accessibility، ACL و offline در `doc/p07-map-parity-design.fa.md` ثبت و قرارداد 80dfcbe به‌روز شد؛ row 174 و gap register به‌روز شدند. بنا به درخواست کاربر تست/build اجرا نشد؛ گام بعد قرارداد Collab و انتخاب provider/privacy، سپس پیاده‌سازی field/storage و Map واقعی.

## P08 — Forms و انتشار عمومی
- [ ] P08.01 فرم داخلی: schema، conditional logic، attachment، preview، validation. فرم موجود metadata همان view را مصرف می‌کند و پاسخ‌ها را در ردیف دیتابیس ثبت می‌کند؛ شرط نمایش سؤال می‌تواند یک یا چند پاسخ Checkbox، SingleSelect یا MultiSelect را با عملگر AND/OR ترکیب کند؛ MultiSelect با تغییر انتخاب فوراً به‌روز می‌شود و شرط‌های تک‌تایی قدیمی همچنان خوانده می‌شوند. منبع شرط نمی‌تواند سؤال وابسته باشد تا زنجیره/چرخهٔ شرط ساخته نشود. سؤال انتخابی اجباری بدون گزینه قابل ذخیره نیست. فرم‌ساز می‌تواند برای سؤال تاریخ، ساعت را هم بگیرد و مقدار DateCell را با `includeTime` واقعی بنویسد. سازنده پاسخ بلند متن را فعال می‌کند، نمایش گزینه‌های انتخابی را بین فهرست/کشویی تغییر می‌دهد و سقف مثبت MultiSelect و Relation می‌گذارد؛ سؤال Relation ردیف‌های دیتابیس مقصد را پس از بررسی دسترسی خواندن نشان می‌دهد، در فهرست‌های بزرگ جست‌وجوی محلی دارد و سقف انتخاب را پیش از ثبت کنترل می‌کند؛ شمار فارسی/عربی هم پذیرفته می‌شود و schema پاسخ ثابت می‌ماند. متن آزاد را می‌توان با validator ایمیل تنظیم کرد؛ validation فقط پیش از submit انجام می‌شود و مقدار همچنان RichText است. عنوان و متن صفحهٔ پایان و برچسب دکمهٔ ارسال در metadata ذخیره می‌شوند؛ رنگ دکمه از توکن‌های primary/secondary/tertiary تم انتخاب می‌شود. پیش‌نمایش با ارسال شبیه‌سازی‌شده همان صفحه و دکمهٔ runtime را بدون ایجاد ردیف نشان می‌دهد. کادر فرم بر اساس اندازهٔ نمایشگر و فضای باقی‌مانده از صفحه‌کلید تنظیم می‌شود؛ متن بلند صفحهٔ پایان scroll می‌شود و دکمهٔ بستن در دسترس می‌ماند. schema پاسخ `field_id/value` و پاسخ‌های قبلی حفظ می‌شوند؛ URL فقط HTTP/HTTPS و گروه‌بندی هزارگان عدد فقط سه‌رقمی است. پیش از ذخیره و ایجاد پاسخ، مجوز/قفل view دوباره بررسی می‌شود و در حالت legacy فقط قفل تازه می‌شود. نتیجهٔ picker پس از آغاز submit با generation، `mounted` و `_isSubmitting` نادیده گرفته می‌شود؛ لغو بی‌صدا داده را تغییر نمی‌دهد و خطای picker/خواندن فایل پیام fa/en دارد. در Web مسیر XFile یک object URL است نه مسیر بومی؛ `withData` و `readAsBytes` bytes را فراهم می‌کنند، Cloud آن را از `DocumentEventUploadFile` احرازشده و صف chunked می‌فرستد و Local بومی در files ذخیره می‌کند؛ Local وب پیش از ایجاد row متوقف می‌شود. در rollback موفقِ پاسخ ناقص، فایل‌های staged‌شده best-effort پاک می‌شوند؛ اگر rollback ردیف شکست بخورد یا نتیجهٔ createRow نامعلوم بماند، همان dialog برای جلوگیری از submit تکراری غیرفعال می‌شود. idempotency backend بین بازکردن دوبارهٔ فرم یا چند دستگاه هنوز وجود ندارد. مسیر native `DocumentService.uploadFile` برای فیلدهای تازه مقدار خالی می‌فرستد؛ tempهای upload نام یکتا دارند و خطا/رکورد تکراری فایل تلاش جدید را پاک می‌کند. انتشار عمومی خارج از دامنه است؛ codegen و QA فرم بازند.
- [ ] P08.02 backend public token، anonymous/authenticated، revoke/rate limit، ضد سوءاستفاده.
- [ ] P08.03 branding، پیام تأیید، notifications، response analytics، موبایل. تنظیم عنوان/متن تأیید و متن/رنگ دکمهٔ ارسال و سازگاری ابعاد فرم با موبایل در P08.01 اضافه شده؛ انتخاب emoji و شش جلد تصویر داخلی در metadata فرم نیز پیاده شد و در preview/runtime مشترک نمایش داده می‌شود. جلد دلخواه از فایل در Cloud با upload bytes و در Local بومی با ذخیرهٔ app-data پیاده شد؛ Local Web پیش از upload پشتیبانی نمی‌شود. اعلان (نیازمند مسیر پایدار backend)، تحلیل اختصاصی فرم و QA موبایل باز است؛ پاسخ‌ها همچنان ردیف‌های دیتابیس‌اند و نمودار عمومی دیتابیس قابل استفاده است.
- معیار خروج: ارسال واقعی بدون دورزدن مجوز و پاسخ تکراری کنترل‌شده؛ آزمایش self-host.
- ۱ دسامبر — P08.01: ممیزی فرم داخلی در `database_form_dialog.dart`؛ اعتبارسنجی URL پاسخ اکنون schemeهای غیر وب را رد می‌کند و دامنه/host:port بدون scheme را می‌پذیرد. فایل‌های تغییرکرده: همین فایل، این برنامه، `notion-feature-inventory-326.fa.csv` و `notion-feature-gap-register.fa.md`. تست، analyze و build به‌دلیل ترتیب اجرای ثبت‌شدهٔ پروژه اجرا نشدند؛ runtime و QA مجوز باز است. گام بعد: پوشش regression در نوبت QA برنامه‌ریزی‌شده و ادامهٔ ممیزی validation/conditional logic؛ P08.01 کامل نیست.
- ۱ دسامبر — P08.01: اصلاح دوم: پیش از ذخیرهٔ metadata فرم و ایجاد ردیف پاسخ، view هدف بازخوانی می‌شود؛ با قابلیت دسترسی اشتراکی روشن، `canWriteView` سطح دسترسی و قفل را بررسی می‌کند و در حالت legacy قفل تازه بررسی می‌شود. lookup ناموفق با پیام فارسی/انگلیسی متوقف می‌شود. فایل‌ها: `database_form_dialog.dart`، `fa.json`، `en-US.json`، این برنامه، inventory و gap register. تست/analyze/build اجرا نشده‌اند؛ گام بعد QA و regression test طبق برنامه است.
- ۱ دسامبر — P08.01: اصلاح بعدی validation عدد: پیش از حذف جداکننده، گروه‌بندی هزارگان باید ۱ تا ۳ رقم ابتدایی و سپس گروه‌های سه‌رقمی داشته باشد؛ جداکنندهٔ هزارگان در بخش اعشار یا اختلاط دو نوع جداکننده رد می‌شود. ارقام فارسی/عربی و `٫` همچنان پشتیبانی می‌شوند و مقدار ذخیره‌شده همچنان از normalizer موجود عبور می‌کند. فایل‌ها: `database_form_dialog.dart`، این برنامه، inventory و gap register. تست/analyze/build اجرا نشده‌اند؛ گام بعد regression test و QA در نوبت برنامه‌ریزی‌شده است.
- ۱ دسامبر — P08.01: گام conditional logic: MultiSelect موجود می‌تواند منبع شرط نمایش باشد؛ سؤال وابسته وقتی گزینهٔ انتخاب‌شدهٔ شرط در مجموعهٔ پاسخ‌های MultiSelect باشد نمایش داده می‌شود. تغییر MultiSelect والد فرم را rebuild می‌کند تا شرط بی‌درنگ به‌روزرسانی شود. `field_id/value` قبلی استفاده شد و پیکربندی‌های SingleSelect/Checkbox تغییر نکردند. فایل‌ها: `database_form_dialog.dart`، این برنامه، inventory و gap register. تست/analyze/build اجرا نشده‌اند؛ regression/runtime QA باز است.
- ۱ دسامبر — P08.01: اعتبارسنجی فرم‌ساز اکنون ذخیرهٔ فرم دارای سؤال SingleSelect/MultiSelect اجباری و بدون گزینه را رد می‌کند و راهنمای فارسی/انگلیسی برای افزودن گزینه به فیلد دیتابیس می‌دهد. schema و پاسخ‌های ذخیره‌شده تغییر نمی‌کنند. فایل‌ها: `database_form_dialog.dart`، `fa.json`، `en-US.json`، این برنامه، inventory و gap register. تست/analyze/build طبق زمان‌بندی اجرا نشده‌اند؛ گام بعد regression و QA.

- ۱ دسامبر — بازبینی P08 upload: native `DocumentService.uploadFile` برای `fileName/fileBytes` مقدارهای پیش‌فرض خالی می‌فرستد و call siteهای native امضای قبلی را حفظ می‌کنند. temp copy برای native و bytes نام یکتا دارد؛ خطای stage/setup و duplicate record فایل تلاش تازه را best-effort پاک می‌کنند و رکورد موجود برای retry باقی می‌ماند. codegen و تست/build اجرا نشدند؛ binding تولیدشده و QA runtime لازم‌اند.

- ۲ دسامبر — P08: صفحهٔ پس از ارسال اکنون عنوان و متن جداگانه دارد؛ `success_title` به metadata افزوده شد و `success_message` برای فرم‌های قبلی حفظ شده است. متن دکمه اختیاری و رنگ دکمه از tokenهای semantic پوسته در metadata ذخیره می‌شوند. پیش‌نمایش همان دکمه/صفحهٔ پایان runtime را شبیه‌سازی می‌کند، بی‌آنکه row بسازد. اندازهٔ dialog با عرض/ارتفاع قابل‌استفاده و صفحه‌کلید تطبیق می‌یابد و محتوای نهایی بلند قابل پیمایش است. کلیدهای fa/en و theme light/dark حفظ می‌شوند. تست/build/codegen اجرا نشدند؛ گام بعد بازبینی P08.03 و QA runtime در صف پروژه است.

- ۲ دسامبر — P08.01: تنظیم‌های پاسخ بلند، نمایش select به‌صورت فهرست/کشویی و سقف تعداد انتخاب MultiSelect افزوده شد. سقف نامعتبر پیش از ذخیره و پیش‌نمایش رد می‌شود؛ ارقام فارسی/عربی و گروه‌بندی معتبر تبدیل می‌شوند؛ مقدار گزینه‌ها و `field_id/value` پاسخ تغییر نمی‌کنند. تست/build/codegen اجرا نشدند؛ گام بعد QA fa/en، keyboard، RTL و persistence روی Local/Cloud است.

- ۲ دسامبر — P08.01: validator ایمیل اختیاری برای سؤال RichText اضافه شد؛ سازنده نوع «متن ساده/ایمیل» را در metadata همان view نگه می‌دارد، فرم‌پرکننده صفحه‌کلید ایمیل می‌گیرد و پاسخ غیرخالیِ نامعتبر پیش از submit رد می‌شود. مقدار ذخیره‌شده همچنان RichText است.

- ۲ دسامبر — P08.01: چند شرط نمایشی برای هر سؤال و انتخاب AND/OR اضافه شد. metadata قدیمی تک‌شرطی خوانده می‌شود و اولین قاعده با همان کلید legacy ذخیره می‌شود تا readerهای قبلی تا حد ممکن رفتار سابق را نگه دارند؛ سؤال پاسخ و شناسهٔ property را تغییر نمی‌دهد. شرط ناقص پیش از save و preview رد می‌شود؛ هنگام بارگیری نیز قاعده‌هایی که گزینه/منبع معتبر ندارند یا منبعشان پنهان شده حذف می‌شوند. تست/build/codegen اجرا نشدند؛ regression و QA پویا باز است.
- ۲ دسامبر — P08.01: تنظیم اختیاری «همراه با ساعت» برای سؤال DateTime افزوده شد؛ date picker به‌دنبال انتخاب تاریخ time picker باز می‌کند، مقدار نمایشی با locale fa/en قالب‌بندی می‌شود و DateCell با `includeTime` ذخیره می‌شود. کلید metadata افزایشی `include_time` است و پاسخ DateCell قبلی تغییر نمی‌کند. تست/build اجرا نشدند؛ QA محلی، RTL و accessibility باز است.

- ۲ دسامبر — P08.03: فرم داخلی اکنون امکان انتخاب emoji و یکی از شش تصویر جلد داخلی را دارد؛ هر دو مقدار به‌صورت کلیدهای افزایشی `icon_emoji` و `cover_image` در metadata همان view ذخیره می‌شوند و فرم runtime و preview از همان تنظیمات استفاده می‌کنند. انتخاب جلد به assetهای allowlist‌شده محدود است؛ مجوز view، schema پاسخ و rowهای موجود تغییر نکردند. ترجمهٔ fa/en و UI مبتنی بر پوسته حفظ شد. تست، analyze، build و codegen اجرا نشدند طبق صف؛ بارگذاری جلد شخصی، اعلان backend، تحلیل اختصاصی و QA موبایل/RTL/light-dark هنوز بازند.
- ۲ دسامبر — P08.01: سؤال Relation به فرم داخلی افزوده شد؛ گزینه‌ها از ردیف‌های دیتابیس مقصد بارگیری می‌شوند، فهرست‌های بزرگ جست‌وجوی محلی دارند، پیش از نمایش دسترسی خواندن و پیش از submit/تغییر Relation مجوز دوباره بررسی می‌شود، سقف مثبت انتخاب در metadata همان view ذخیره و با event Relation روی row پاسخ اعمال می‌شود. بارگذاری ناهمگام پیش از validation اجباری تکمیل می‌شود؛ شناسهٔ ردیف حذف‌شده/غیرمجاز رد می‌شود و خطا پاسخ ناقص را rollback می‌کند. API و schema پاسخ متنی/عددی قبلی تغییر نکردند. همهٔ کلیدهای مصرف‌شدهٔ فرم‌ساز در ترجمه‌های fa/en تکمیل شدند و UI از theme/جهت پوسته پیروی می‌کند؛ People، اجرای تست/build/codegen و QA پلتفرم هنوز بازند.
- ۲ دسامبر — P08.03: فرم داخلی می‌تواند تصویر جلد دلخواه را انتخاب کند؛ فایل در Cloud از مسیر upload bytes موجود به شناسهٔ view ارسال و URL نوع‌دار در metadata ذخیره می‌شود، در Local بومی bytes در فضای app-data نگه‌داری و فقط نام فایل در metadata ثبت می‌شود. preview تنظیم ذخیره‌نشده از bytes حافظه استفاده می‌کند؛ شکست ذخیره‌سازی metadata فایل تازه را best-effort پاک می‌کند؛ فایل قبلی پس از جایگزینی/حذف باقی می‌ماند چون Duplicate View، `extra` و URL جلد را clone می‌کند و reference-count ایمن برای حذف نداریم. Local Web به‌علت نداشتن storage پایدار پیش از upload متوقف می‌شود. ترجمه fa/en و preview/runtime اضافه شد؛ تست/build/codegen اجرا نشدند.

## P09 — Synced Blocks و Wiki

**ایجنت ۸ — P09.02 / ناوبری Backlinks با بازخوانی منبع:** نتیجهٔ index فقط hint است؛ قبل از بازکردن صفحهٔ ارجاع‌دهنده، وجود یکتای دو View سندی و scope و ACL دوباره بررسی می‌شود؛ سند واقعی بدون استفاده از cache خوانده و شمارش ارجاع دوباره انجام می‌شود، membership و ACL پس از read دوباره بررسی می‌شوند. دو تست حذف آخرین ارجاع/عضویت تکراری/حذف هنگام read اضافه شد. چهار ردیف inventory با حفظ وضعیت partial به‌روز شدند. تست Flutter/analyze/build اجرا نشده؛ CI پیام کامیت perf قبلی شکست خورد و تاریخچه عمداً rewrite نشد. race پس از آخرین gate و تغییر محتوا بدون اعلان، index نسخه‌دار، Cloud و web بازند. قدم بعد: QA اجرایی و قرارداد Rust revision/ACL برای به‌روزرسانی چندسندی.

**ایجنت ۸ — P09.01 / نمایش زندهٔ ساختار و قطع اتصال:** mirror همان سند Local پس از مجوز و snapshot اولیه، subtree واقعی editor را با allowlist موجود (formatting و nested structure) نمایش می‌دهد؛ source حذف‌شده با snapshot قبلی و هشدار stale، نوع پشتیبانی‌نشده یا هویت مبهم بدون fallback نمایش داده می‌شود. پیمایش برای پیدا کردن هویت یکتا به ۵۰ هزار node محدود شد و unlink همان helper را مصرف می‌کند. در cross-document unlink، fallback فقط پس از read موفق که نبود source را ثابت کند مجاز است، نه خطا یا نوع نامعتبر. write-through همچنان فقط متن سادهٔ همان سند است. دو تست preview افزوده شد؛ Flutter test/analyze/build اجرا نشده. پیمایش کامل در refresh و QA عملکرد سند بزرگ، CAS چندسندی، undo/redo اجرایی، Cloud/Web و lifecycle cache باز هستند؛ P03/P10 باید قرارداد mutation/version را تأمین کنند. قدم بعد: تست اجرایی renderer و unlink و طراحی عملیات Rust مشروط برای source دیگر.

**ایجنت ۸ — P09.02 / صف بازبینی و مرتب‌سازی Wiki:** نمای Flutter محلی اکنون فیلتر انقضا تا هفت روز تقویمی و بدون مسئول بازبینی، ترتیب سلسله‌مراتب/عنوان/انقضا، شمار صفحات مطابق فیلتر و نمایش تاریخ انقضا با formatter موجود فارسی/جلالی دارد. جست‌وجو حروف عربی/فارسی و نیم‌فاصله را نرمال می‌کند. فیلتر و sort روی entryهای واقعی مجاز انجام می‌شوند، نه دادهٔ ساختگی؛ حالت غیرسلسله‌مراتبی بدون indent و با ترتیب پایدار است. ترجمه fa/en و تست مرز تاریخ/ترتیب/جست‌وجو افزوده شد؛ JSON ترجمه parse شد، Flutter test/analyze/build و QA انجام نشده. تنظیمات این نما session-only است، نمای دیتابیس بومی و مالکیت ACL و Cloud/Web همچنان بازند. قدم بعد: پایداری ترجیح view و QA دسکتاپ/موبایل.

**ایجنت ۸ — P09.02 / شمارش افزایشی Backlinks محلی:** cache فقط شمارش هر سند برای یک target/account/workspace در حافظهٔ پنل نگه می‌دارد (حداکثر ۲۰۰۰، عمر ۱۵ ثانیه از شروع read). اعلان Document با ID واقعی سند همان entry را حذف می‌کند؛ ID ناشناخته، تغییر درخت/حساب، refresh دستی، resume و collapse کل cache را باطل می‌کنند. هر scan همچنان membership و ACL پیش/پس و قبل از انتشار را بررسی می‌کند؛ epoch مانع انتشار cache از scan قدیمی است. تست reuse/expiry و revoke اضافه شد؛ Flutter test/analyze/build اجرا نشده. این index سمت backend یا تضمین freshness نیست؛ اعلان ازدست‌رفته ممکن است شمارش را تا پایان TTL قدیمی بگذارد. قدم بعد: index نسخه‌دار Rust و بررسی notification delivery، سپس QA. Cloud خاموش و P09 partial است.

**ایجنت ۸ — P09.02 / تازه‌سازی رویدادمحور محلی:** پنل Wiki و Backlinks از اعلان‌های واقعی Rust برای تغییر درخت، metadata، حذف/restore، section/share و تغییر حساب/workspace استفاده می‌کنند؛ Backlinks فقط در حالت باز به تغییر سند نیز واکنش دارد. payload اعلان خوانده نمی‌شود؛ نتیجه فوراً پاک و نسل قبلی باطل می‌شود، reload با debounce ۳۵۰ms و حداکثر یک scan هم‌زمان در هر پنل اجرا می‌شود. در resume بازخوانی می‌شود، در collapse/dispose subscription/timer آزاد می‌شود. scope حساب/workspace در عمر پنل ثابت است و API پیش از enumeration آن را دوباره بررسی می‌کند. ترتیب/فیلتر Wiki حفظ می‌شود. فایل مشترک local_page_index_refresh.dart، دو پنل و دو service تغییر کرده‌اند؛ چهار تست جدید classifier/coalescing/scope افزوده شد. تست/analyze/build اجرا نشده؛ فرمان از frontend/appflowy_flutter: flutter test test/unit_test/document/local_page_index_refresh_test.dart test/unit_test/document/wiki_index_service_test.dart test/unit_test/document/backlinks_service_test.dart. اعلان سراسری فقط trigger است و ممکن است scan اضافی ایجاد کند؛ تضمین انتشار همهٔ رخدادها و ACL اتمیک، QA چندتب/چندسند، index افزایشی backend، مالکیت واقعی و Cloud/Web بازند. قدم بعد: تست اجرایی روی notification burst، تغییر scope و خروج/بازگشت پنل و سپس index افزایشی Backlinks با قرارداد P10.

**ایجنت ۸ — P09.01/P09.02 / محافظت از unlink و ناوبری Wiki:** قطع اتصال در همان سند Local ابتدا صف نوشتن editor را تخلیه و سپس ساختار و محتوای نسخهٔ ذخیره‌شده را با منبع زنده مقایسه می‌کند؛ عدم تطابق، نوع نامعتبر یا حذف اثبات‌نشده مانع transaction است. بازیابی snapshot قبلی در همان سند فقط وقتی هر دو مدل فقدان منبع را تأیید کنند مجاز است؛ دسترسی و قفل مقصد قبل از mutation دوباره بررسی می‌شود. در Wiki زنجیرهٔ ancestor مجاز پس از lookup مجوز با hierarchy دوم مقایسه می‌شود تا move/delete/disable هنگام انتظار به ناوبری قدیمی منجر نشود. دو تست unlink و دو تست Wiki اضافه شدند؛ اجرای Flutter/analyze/build و QA انجام نشده (فقط بررسی ایستای anchor از GitHub). رفتار cross-document و cache retention، CAS اتمیک و ACL Cloud، owner واقعی و web parity باز هستند. P03: transaction/undo و adapter checked؛ P10: revision/ACL و race پس از آخرین gate. قدم بعد: تست اجرایی unlink/undo/reopen و تغییر هم‌زمان سند، و بررسی invalidation نمای Wiki در تغییرات درخت و scope.

**ایجنت ۸ — P09.01 / اولین مسیر write-through محلی:** در حساب AuthType.Local و Workspace.LocalW، فقط پاراگراف متن سادهٔ top-level و mirror همان سند فعال قابل ویرایش است؛ `SamePageSyncedTextEdit` هویت و snapshot محتوای واقعی editor را هنگام بازکردن dialog ثبت و بدون فاصلهٔ async پیش از transaction معمول editor دوباره مقایسه می‌کند. در تعارض هیچ overwrite انجام نمی‌شود و پیش‌نویس در dialog می‌ماند. متن قالب‌دار/چندخطی، سند دیگر، صفحهٔ قفل‌شده و Cloud پشتیبانی نمی‌شوند. مسیر UI پس از صف pending writes هم baseline واقعی backend (محتوا و هویت source/mirror) را با draft مقایسه می‌کند و هم مجوز source/destination و lock را دوباره می‌سنجد؛ پس از transaction خواندن backend را برای تأیید متن انجام می‌دهد (adapter عمومی هنوز نتیجهٔ همهٔ عملیات را چک نمی‌کند). Mirror همان سند از متن زندهٔ editor و transactionStream تازه می‌شود؛ cache فقط مسیر قبلی backend را دارد. این CAS محتوایی در isolate محلی است، نه revision/CAS اتمیک سرور یا sync چندسندی. Flutter/Rust build/analyze/test اجرا نشده؛ تست‌های unit هویت، stale draft، lock، formatting و retarget افزوده شد. P03/P10: یکپارچه‌سازی queue/checked adapter، undo/redo، revision اتمیک و propagation چندسندی همچنان پیش‌نیاز است. P09 partial.

**ایجنت ۸ — P09.02 / نمای Wiki محلی:** `wiki_page_settings` نسخهٔ ۱ در `View.extra` با API مشروط موجود ذخیره می‌شود؛ toggle و تعیین/حذف مسئول بازبینی حساب فعلی از منوی بازبینی، مستقل از وضعیت verification و بدون تغییر ACL/creator است. `WikiIndexService` از درخت واقعی `ViewPB.parentViewId` تا ۱۰۰ سند/۲۰ سطح و با gate scope/خواندن هر ancestor و بازخوانی پیش از انتشار/ناوبری index می‌سازد؛ فیلتر همه/نیازمند بازبینی/تأییدشده/مسئولیت من، جست‌وجو، وضعیت انقضا، صفحه‌بندی UI ۲۰تایی و fa/en اضافه شد. نمای محدود Flutter Local است؛ database layout بومی Notion، انتقال مالکیت ACL، Cloud/Web parity و sync چندکاربره بازند. تست metadata و traversal/denial/move اضافه شده؛ اجرای تست، analyze/build و QA پوسته/RTL/موبایل انجام نشده.

**ایجنت ۸ — P09.01 / Snapshot محلی و Unlink:** خواندن Source از `DocumentDataPB` با بررسی اتصال به root، parent/child، ID تکراری، چرخه، payload متن خارجی و محدودیت ۵۰۰ node/۲۴ سطح انجام می‌شود؛ کپی مستقل از JSON دادهٔ سند با ID تازه و بدون `externalValues` ساخته می‌شود. سقف snapshot ۵۱۲ KiB است. cache native فقط برای حساب AuthType.Local و Workspace.LocalW در userFolder واقعی Rust، جدا از collab/metadata، با scope user/workspace/page/block و فایل موقت/rename، حداکثر ۲۵۶ ورودی هر صفحه ذخیره می‌شود؛ فقط پس از read موفق که نبود block را اثبات کند و recheck دسترسی قابل بازیابی است؛ در وب stub، Cloud و خطا/مجوز ردشده fallback دائمی ندارد. cache دادهٔ محلی بدون encryption اضافه است؛ پاک‌سازی lifecycle، retention سراسری، رقابت چند isolate/process و تأیید runtime بازند. حذف کامل صفحه مجوز بازیابی cache نمی‌دهد. تست decoder، چرخه، payload ناقص، استقلال متن و round-trip/cache scope و رد commit دیررس و مسیر نامعتبر افزوده شد؛ تست/build/analyze اجرا نشد. write-through، revision/CAS، Wiki owner/layout، web parity و Cloud باز می‌مانند.

**ایجنت ۸ — P09.02 / انقضای زنده:** `WikiVerificationStatus` با timer تا نیمه‌شب مدنی و lifecycle resume بازسازی می‌شود؛ timer/observer هنگام dispose آزاد می‌شوند. انتخاب تاریخ انقضا در callback صف دوباره اعتبارسنجی می‌شود تا تاریخ گذشته در گذر روز ثبت نشود. تست واحد زمان تا نیمه‌شب در مرز سال اضافه شد؛ تست ویجت، DST/تغییر timezone، Flutter/analyze/build اجرا نشده‌اند. انقضا همچنان UI-only است و owner/Cloud/layout بازند.

**ایجنت ۸ — ادامهٔ P09.02:** Backlinks فقط در Local با scope حساب و workspace، membership و `canReadPage` پیش/پس از خواندن سند و پیش از انتشار/ناوبری اجرا می‌شود؛ حداکثر چهار worker باقی است. نام/عضویت صفحه قبل از انتشار تازه می‌شود؛ `DocumentDataPB.pageId` شناسهٔ root است و با ID نمای پوشه مقایسه نمی‌شود؛ collapse یا تغییر صفحه نتایج و درخواست قدیمی را با generation کنار می‌گذارد. ارجاع `synced_block_reference` فقط با workspace و source page/block معتبر شمارش می‌شود. در Server/Cloud پنل نمایش داده نمی‌شود تا ACL مؤثر تأیید شود (محدودیت عمدی). آزمون unit برای denied/revoked، تغییر scope و شمارش mirror اضافه شد؛ تست، analyze و build اجرا نشده‌اند. race پس از آخرین gate و تغییر workspace بدون lifecycle، QA و native/web parity باز است. Snapshot پایدار، Wiki owner/layout، write-through و Cloud همچنان بازند.

**ایجنت ۸ — ۳ دسامبر ۲۰۲۶، مبنا `18ffb3d901e`:** در `synced_block_component.dart` نسل مستقل access event، پاسخ قدیمی lookup/read و unlink آغازشده پیش از update/delete/restore را بی‌اعتبار می‌کند؛ listener قبلی متوقف می‌شود و UI به تغییر نوع workspace واکنش نشان می‌دهد. در `wiki_verification_metadata.dart` تاریخ مدنی دقیق اعتبارسنجی می‌شود و در `wiki_verification_status.dart` هویت صفحه و gate محلی در callback صف ذخیره دوباره بررسی می‌شود؛ `updateViewExtra` موجود از expected_extra در Rust manager استفاده می‌کند ولی CAS چنددستگاهی نیست. تست‌های رگرسیون تاریخ و unlink در `test/unit_test/document/wiki_verification_metadata_test.dart` و `test/unit_test/editor/paste_block_link_test.dart` اضافه شدند؛ اجرای Flutter/analyze/build و تست race ویجت در محیط اتصال GitHub انجام نشد. Snapshot دائمی، owner، wiki layout، backlinks ACL، revision/write-through، web parity و Cloud باز می‌مانند. هماهنگی P03: تراکنش و undo/redo، block identity و paste؛ P10: ACL/revoke، revision و conflict. گام بعد: تست runtime حذف/restore و تغییر workspace هنگام read/unlink، سپس قرارداد ذخیره محلی scoped بدون انتشار snapshot در Cloud. ردیف‌های P09 همچنان partial هستند.

- [ ] P09.01 shared block identity/reference، sync، حذف/قطع ارتباط و conflict. مسیر Local-only اکنون reference پایدار workspace/page/block و ID مستقل برای هر mirror دارد؛ ریشه‌ها و subtreeهای متن/ساختار allowlist‌شده با Delta formatting تا سقف ۵۰۰ node و عمق ۲۴ بازنمایی می‌شوند. تغییر source در mirror باز refresh می‌شود و unlink، پس از بررسی دوبارهٔ دسترسی، subtree مستقل می‌سازد؛ snapshot نهایی فقط در حافظهٔ mirror باز می‌ماند و پس از reopen قابل‌بازیابی نیست. node ناشناخته و media/database/subpage/nested synced block/inline embed رد می‌شوند. write-through، انتخاب چند sibling، sync بین کاربر/دستگاه و حل تعارض وجود ندارد؛ Cloud تا اثبات ACL مؤثر و تازه خاموش است. پیوند appflowy-local ناوبری محلی جداگانه است و paste آن membership و دسترسی خواندن را fail-closed بررسی می‌کند.
- gate مجوز: `get_shared_page_details` و `get_shared_pages` باید lookup authenticated شبکه را پیش از پاسخ‌دادن انجام دهند؛ خطای Cloud/offline نباید به SQLite cache fallback کند. cache فقط پس از موفقیت lookup جایگزین می‌شود، اما DTO marker/version/expiry برای تضمین freshness سرور ندارد. ancestry چرخه‌ای یا بیش از ۲۰ سطح Private است. برای workspace غیرLocal فقط شناسهٔ root که در lookup جاری Cloud آمده باشد `SharedSection` می‌شود؛ فرزندِ استنباط‌شده از درخت محلی و `PublicSection` حاصل از snapshot برای دسترسی کافی نیستند و فعلاً Private برمی‌گردند. Local workspace مسیر جدا دارد. `get_shared_pages` هنوز childها را برای نمایش از درخت محلی بازسازی می‌کند؛ این نمایش، effective ACL نیست. محدودکردن access به root ممکن است تا ارائهٔ قرارداد effective ACL تازه، بعضی shareهای ارثی/public واقعی را در client غیرقابل‌دسترسی نشان دهد؛ این محدودیت عمداً fail-closed است.
- قرارداد باز P09.01: DTO پین `592f644a24beb159d45f25a4cabc34621ef7382c` برای `SharedView` تنها root ID و access level دارد و freshness token/effective ACL فرزند ندارد ([guest_dto.rs](https://github.com/AppFlowy-IO/AppFlowy-Cloud/blob/592f644a24beb159d45f25a4cabc34621ef7382c/libs/shared-entity/src/dto/guest_dto.rs#L7-L29)). handlerهای sharing در همان منبع `FeatureNotAvailable` هستند ([guest.rs](https://github.com/AppFlowy-IO/AppFlowy-Cloud/blob/592f644a24beb159d45f25a4cabc34621ef7382c/src/api/guest.rs#L33-L86)). این hash در `Cargo.toml` برای crateهای client API است، نه نسخهٔ server deployment؛ Cloud واقعی هنوز بررسی نشده است. gate ادغام: نسخهٔ سرور مستقر و پشتیبانی endpointها را اثبات کن؛ سپس authorization سمت سرور برای بازکردن/خواندن مقصد و child، انتشار revocation، cross-workspace isolation و سناریوهای owner/member/guest/Local/direct/inherited/revoked/error/offline را با آزمون چندکاربره نشان بده. تا آن زمان خطا/offline fail-closed و ردیف‌های P09 باز بمانند.
- [ ] P09.02 wiki layout، owner، verification و expiration، backlinks. نوار بازبینی صفحه و backlinks محلی موجودند؛ تاریخ انقضای اختیاری و شناسهٔ پایدار تأییدکننده در `View.extra` افزوده شد. تغییر metadata بازبینی فقط در workspace محلی، با صفحهٔ editable و وضعیت قفل بارگذاری‌شده فعال است؛ در Server/Cloud کنترل فقط‌خواندنی است تا قرارداد ACL مؤثر/تازه و owner-only تأیید شود. wiki layout و هویت مالک هنوز مدل یا مسیر اجرایی ندارند.
- ۱ دسامبر — fix: gate کردن مجوزهای stale؛ P03.04/P09.01. در `origin/main=5cefb8f` commitهای `069b359` و `9263dff` هنوز نبودند؛ `manager.rs` بعد از cycle/۲۰ سطح و BLoC در خطای section به `public` fallback می‌کردند، و shared users/views از cache پیش از refresh async پاسخ می‌دادند. این شاخه آن اصلاحات را در دو getter به network-first تغییر داد، cache را پس از پاسخ موفق نو می‌کند، ancestry ناقص را private و خطای section را unknown می‌گیرد. در `rust_page_access_level_repository_impl.dart` callsite `getSectionType` از قبل `toNullable()` بود و type mismatch مورد قبلی در این revision وجود نداشت. تشخیص public space و child inheritance هنوز از folder snapshot می‌آید و effective ACL باز است. تست‌های unit برای چرخه/عمق و state ناشناخته افزوده شدند؛ اجرا نشدند. `git diff --check` موفق شد؛ ابزارهای `cargo`، `rustfmt`، `dart` و `flutter` در محیط حاضر نیستند. فایل‌های کد: `frontend/rust-lib/flowy-folder/src/manager.rs`، `frontend/appflowy_flutter/lib/features/page_access_level/logic/page_access_level_bloc.dart`، `page_access_level_state.dart` و `test/unit_test/features/page_access_level/page_access_level_state_test.dart`. اسناد: همین برنامه، roadmap، gap register و ردیف‌های CSV ۲۸۹/۲۹۰/۳۱۷. شاخه و worktree قبلی `codex/p09-synced-wiki-local` در `9263dff` حفظ شد. گام بعد: قبل از ادغام، deployed server، effective child/public ACL، freshness/revoke، Cloud endpoint availability، offline و QA چندکاربره را تأیید کن.
- ۱ دسامبر — بازبینی انتقال P09: پس از `git fetch origin main`، `origin/main` و worktree اصلی هر دو روی `43bd33b191a0afa62d96d10c72ddc7bdab190464` بودند. commit `c3fe3d1` بدون تعارض به شاخهٔ تازهٔ `codex/p09-acl-gate-main-43bd` منتقل شد (`04f80a6`)؛ base والد دقیقاً همان `origin/main` است و patch به چهار سند P09 و چهار فایل P09 کد/واحد محدود می‌ماند. بدین ترتیب commitهای پیشین main شامل کار List موبایل و قرارداد P07 زیر شاخه حفظ شده‌اند. هیچ push یا merge انجام نشده؛ worktreeهای قدیمی P09 دست‌نخورده‌اند. ردیف‌های موجودی **۲۸۹** (Synced block updates)، **۲۹۰** (Synced blocks) و **۳۱۷** (Wiki) هستند. synced block هنوز sync واقعی نیست: pin کلاینت DTO را محدود می‌کند و endpointهای مشاهده‌شده `FeatureNotAvailable` هستند؛ نسخهٔ server deployment، effective ACL فرزند/عمومی، freshness/revocation و رفتار Cloud واقعی تأیید نشده‌اند. cache SQLite مبنای پاسخ مجوز دو getter نیست. اکنون `get_shared_view_section` نیز در Cloud workspace فقط root صریحاً بازگشتی از lookup جاری Cloud را Shared می‌شناسد؛ فرزند ارثی یا PublicSection که فقط در snapshot دیده شود Private است، هرچند childها همچنان در payload نمایشی `get_shared_pages` از snapshot ساخته می‌شوند. این lookup به علت نبود freshness marker اثبات freshness سمت سرور نیست. آزمون واحد تشخیص root مستقیم/فرزند اضافه شد ولی اجرا نشد. این گام ممکن است دسترسی بعضی shareهای عمومی/ارثی واقعی را موقتاً محدود کند تا قرارداد سرور effective ACL را تأمین کند؛ این محدودیت عمداً fail-closed است. `git diff --check` پاک است؛ تست/analyze/build/Cloud طبق صف برنامه اجرا نشده‌اند.
- ۱ دسامبر — بازبینی سازگاری و semantics آفلاین P09: callsiteهای `FolderManager` با امضای `FolderCloudService::{get_shared_page_details,get_shared_views}` و مسیر forward در `flowy-core`/`flowy-server` هم‌نوع‌اند؛ client API روی rev `592f644` پین است. با این حال compile اجرا نشد. در همان rev، handlerهای list/get/share/revoke در `src/api/guest.rs` همگی `FeatureNotAvailable` برمی‌گردانند. مخزن AppFlowy-Cloud از ۱۱ سپتامبر ۲۰۲۶ archive شده و [README آن](https://github.com/AppFlowy-IO/AppFlowy-Cloud/blob/main/README.md) می‌گوید SaaS و self-host فعلی از server codebase تجاری استفاده می‌کنند؛ بنابراین آن source نه اثبات می‌کند deployment کاربر پشتیبانی دارد، نه نبود پشتیبانی در آن deployment را. کلاینت default را به `https://beta.appflowy.cloud` می‌گذارد، اما URL واقعی می‌تواند از KV یا self-host بیاید؛ `dev.env` خالی است و در این checkout endpoint/account فعال برای probe وجود ندارد. نتیجه: deployment باز/تأییدنشده؛ fail-closed پیش‌فرض امنیتی قابل‌قبول است، اما جایگزین پذیرش feature یا تأیید پشتیبانی سرور نیست.
- semantics: Local پیش از Cloud پاسخ خالی می‌گیرد؛ در workspace ابری failure از Cloud به caller برمی‌گردد و SQLite stale fallback نمی‌شود. شکست نوشتن cache پس از lookup موفق هم اکنون getter را error می‌کند (ایمن اما محدودکنندهٔ availability). `PageReadAccessPolicy` owner/Local را حفظ می‌کند و برای member/guest root مستقیم و entry کاربر در lookupهای جاری را لازم می‌داند؛ API marker freshness ندارد، پس freshness سمت سرور اثبات نشده است. revoke، nested child بدون root مستقیم، unknown/error/offline و نبود شاهد در lookup جاری مجوز نمی‌دهند. تست‌های policy Dart و root/revoke/nested/error Rust اضافه شدند، اما اجرا نشده‌اند و role-filtering واقعی سرور را اثبات نمی‌کنند. `get_shared_pages` هنوز childها را برای نمایش از snapshot می‌سازد؛ در بازکردن محتوا authorization سمت سرور لازم است. گام پذیرش: روی deployment واقعی با حساب owner/member/guest، cache قدیمی پس از revoke، direct/nested، offline/error و جداسازی workspace آزمون احراز‌شده انجام بده و freshness/effective ACL سمت سرور را مستند کن. `git diff --check` پاک است؛ `cargo`، `rustfmt`، `dart` و `flutter` در محیط حاضر نیستند؛ تست/build اجرا نشد.
- بعد از fetch نهایی این نوبت، `origin/main` از `43bd33b` به `9355f7a` با هفت commit جلو رفت. این commitها فایل‌های کد P09 را تغییر نداده‌اند ولی چهار سند execution plan، gap register، inventory و roadmap را تغییر داده‌اند؛ شاخه عمداً روی base درخواستی `43bd33b` باقی می‌ماند و rebase/merge انجام نشده است. ادغام بعدی باید یادداشت‌های هم‌زمان این اسناد را دستی حفظ/تلفیق کند.
- معیار خروج: چند سند با محتوای مشترک و دسترسی معتبر؛ no cross-workspace leakage.
- وابستگی و محدودیت: وضعیت بازبینی و تاریخ انقضا فقط metadata صفحه‌اند؛ انقضا در UI اعمال می‌شود، مجوز سروری نیست. ماندگاری و نمایش آن روی دستگاه/کاربر دیگر به همگام‌شدن `View.extra` در backend وابسته است و هنوز runtime آزمایش نشده. `updateViewExtra` اکنون نوشتن‌های محلی همان view را در Dart isolate صف می‌کند؛ تعارض با دستگاه/کاربر دیگر همچنان به تراکنش/CAS backend نیاز دارد. backlinks فقط `Document`های workspace فعال را lazily می‌خواند؛ خطاها را به‌عنوان نتیجهٔ ناقص نشان می‌دهد، اما آزمایش مجوز چندکاربره و نبود نشت بین workspaceها باز است. synced blocks برای انتشار چندسندی به قرارداد backend برای reference identity، ACL مقصد، propagation، حذف/قطع اتصال و تعارض نیاز دارد.

- ۲ دسامبر — انتقال و بازبینی P09 روی مبنای جاری: `origin/main=7f4d0d1` و `2186dd8` جدّ آن است. شاخهٔ قدیمی `9b15289` از `43bd33b` می‌آمد و ۱۵ commit از main جاری عقب بود؛ برای جلوگیری از پس‌گرد، worktree تازهٔ `/root/appflowy-p09-acl-review-7f4d0d1` از `7f4d0d1` ساخته شد. چون `9b15289` به policy helper در `243c5e3` و network-first/cache fix در `04f80a6` وابسته است، فقط زنجیرهٔ همین سه commit P09 منتقل شد؛ به‌ترتیب commitهای جدید `3f78171`, `bf20266`, `c4d9b5b` و هر سه بدون conflict اعمال شدند. diff با `origin/main` فقط چهار سند P09 و هفت فایل کد/تست P09 را تغییر می‌دهد؛ `git diff --check` پاک است. بازبینی static امضای Dart/Rust را سازگار یافت؛ build اجرا نشد. در pinned `592f644`، DTOهای shared نه effective ACL دارند نه freshness/version marker و routeهای GET list/details در server source صریحاً `FeatureNotAvailable` می‌دهند؛ این pin نسخهٔ deployment کاربر را ثابت نمی‌کند. بنابراین روی آن server، member/guest/share و open/inherited Cloud بدون شاهد قابل استفاده نیستند و این branch عمداً fail-closed می‌ماند؛ Local/owner paths جدا هستند. هیچ push/merge انجام نشد. شاخهٔ آینهٔ متن محلی `a338f34` و gate ویکی `f5752d8` در worktree مستقل دیگر حفظ شده‌اند. تست/analyze/build/Cloud اجرا نشده؛ deployment واقعی، freshness، effective ACL و QA چندکاربره باز است.
## P10 — Version History و Collaboration
- [ ] P10.01 snapshots/version diff و restore با مجوز و retention. تاریخچهٔ محلی SQLite برای هر workspace/document تا ۵ نسخه نگه می‌دارد؛ قبل از ویرایش‌های سند، snapshot خودکار با فاصلهٔ حداقل پنج دقیقه گرفته می‌شود؛ رزرو این بازه برای درخواست‌های ویرایش هم‌زمان اتمیک است و شکست snapshot مانع ویرایش نیست. Local مسیر و ریشهٔ workspace را می‌سنجد؛ Server برای خواندن، عضویت و دسترسی تازهٔ همان سند را از backend می‌گیرد و gate را بازبینی می‌کند. تاریخچهٔ دسکتاپ و موبایل، preview محدود و مقایسهٔ متنی حداکثر ۲۵۶ خط موجود است. Restore پس از تأیید فقط برای سند Local باز، قابل‌مشاهده و بدون قفل فعال است؛ پیش از reset نسخهٔ جاری به‌عنوان safety snapshot ذخیره می‌شود. Snapshotهای قدیمی بدون workspace provenance پنهان می‌مانند. Server restore تا write ACL و revision/CAS fail-closed است؛ sync میان دستگاه‌ها، رسانهٔ جدا از collab، diff قالب‌دار و retention قابل‌تنظیم نداریم. Cloud/Guest/revoke و QA runtime بازند.
- [ ] P10.02 بحث سند در Local با thread، پاسخ، resolve/reopen و ویرایش/حذف پیام خود کاربر با revision check موجود است؛ حذف thread پس از تأیید پاسخ‌های وابسته را هم پاک می‌کند. داده در فایل scoped به حساب/workspace/document روی همان دستگاه می‌ماند. بحث ردیف جداست؛ anchor به متن/بلوک، sync، mention شخص، suggested edit و Cloud ACL/API هنوز وجود ندارد.
- [ ] P10.03 notifications/inbox همکاری، حضور همکار، permissions و audit trail؛ awareness موقت cursor/selection سند در Server وجود دارد، اما inbox فعالیت‌های بحث/mention، presence سراسری workspace و audit trail به قرارداد و سرویس سمت سرور نیاز دارند.
- معیار خروج: آزمایش دو کاربر و تعارض sync/restore بدون از دست رفتن داده.

## P11 — Automations
- ممیزی و ترتیب وابستگی‌ها: [P11/P13](notion-p11-p13-audit.fa.md). notification دیتابیس موتور پایدار نیست؛ schema، مجوز و صف سرور پیش‌نیاز اجرای واقعی‌اند.
- [ ] P11.01 schema trigger/condition/action و builder قابل اعتبارسنجی.
- [ ] P11.02 engine/server، scheduling، retry/idempotency، log و stop.
- [ ] P11.03 database actions، notification، webhook/email با secrets و مجوز محدود.
- معیار خروج: اجرای واقعی، تاریخچه، retry بدون duplicate و بررسی امنیت.

## P12 — تقویم مستقل
- [ ] P12.01 calendar workspace با data sources، agenda/week/month و deadline.
- [ ] P12.02 Google/Outlook OAuth، timezone، recurrence و sync/conflict.
- [ ] P12.03 availability/booking، notification، Jalali و RTL؛ زیرگام محلی انجام‌شده: انتخاب هر هفت روز هفته به‌عنوان شروع هفته در Calendar دیتابیس و سربرگ کوتاه‌شدهٔ روزها بر اساس زبان رابط در دسکتاپ/موبایل. سرویس‌های تقویم و آزمون timezone/DST همچنان بازند.
- معیار خروج: رفتار DST، همگام‌سازی و حفظ منطقهٔ زمانی/تاریخ.

## P13 — AI و Agents
- ممیزی و مرزهای تغییر محلی: [P11/P13](notion-p11-p13-audit.fa.md). درج دستی پیام در صفحه بررسی مجوز/قفل و خطای بارگیری دارد؛ تأیید ذخیرهٔ پایدار، QA و کنترل سرور بازند.
- [ ] P13.01 مدل محلی/ابری، scope و permissions، citations، search و chat history.
- [x] P13.02 اجرای دستی Agent محلی با BYOK/MCP و lifecycle محلی محدود (partial؛ runtime/Cloud و parity باز).
- [ ] P13.03 autofill، AI editing، meeting/action items، memory و opt-in؛ action ویرایش انتخاب/مکان‌نما در کلاینت محلی پیاده شد، سایر بخش‌ها بازند.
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

### نتیجهٔ ممیزی محلی و ترتیب وابستگی P12/P14/P15 — ۱ دسامبر ۲۰۲۶
- P12: Calendar فعلی در `plugins/database/calendar` نمای یک دیتابیس است؛ Calendar workspace مستقل و گردآوری چند منبع در checkout دیده نشد. P12.01 باید ابتدا route و مدل محلی تقویم و adapter برای ردیف‌های دیتابیس را بسازد. یک زیرگام محلی P12.03 اکنون انتخاب هر هفت روز هفته و سربرگ متناسب با locale را در دسکتاپ/موبایل دارد. timezone/recurrence و providerها با قرارداد OAuth و نگهداری امن secret در P14.01/P14.02 وصل شوند؛ availability و booking به سرویس همگام‌سازی و اعلان قابل اتکا نیاز دارد.
- P14: importer/exporter محلی موجود است: `.md`/`.txt` و `.csv` و `.afdb` در پنل Import؛ ورود CSV از سقف ۵۰۰ ردیف در backend پیروی می‌کند؛ خروجی سند Markdown به ZIP و HTML و خروجی دیتابیس CSV در Share وجود دارد. Import از ZIPهای سرویس‌محور مسیر جداگانه دارد. بهبود این نوبت فقط خطای محلی پنل Import را بررسی و به کاربر گزارش می‌کند؛ API عمومی/SDK، scoped auth، rate limit، webhook و اتصال OAuth در این checkout پیاده نشده‌اند.
- P15: انتشار چندصفحه‌ای سایت، domain/SEO/analytics و کنترل‌های Enterprise در کد فعلی غایب یا وابسته به backend/Cloud هستند؛ UI محلی به‌تنهایی مجوز، SSO/SCIM، audit یا retention را تأمین نمی‌کند.
- ترتیب اجرا: (۱) پایهٔ محلی P12.01 و تبادل فایل P14.03؛ (۲) API و قراردادهای مجوز/revoke/audit در P14.01؛ (۳) OAuth/secret/revoke در P14.02 و سپس sync خارجی، mapping و conflict در P14.03؛ (۴) providerهای Calendar در P12.02 و پس از آن availability/booking در P12.03؛ (۵) publishing در P15.01 روی سرویس دارای authorization و دامنه؛ کنترل‌های هویت/گروه P15.02 و audit/retention/DLP در P15.03 فقط با enforcement سمت سرویس؛ (۶) P15.04 و پذیرش نهایی پس از deployment و آزمون واقعی. تا فراهم‌شدن سرویس‌ها، آیتم‌ها باز می‌مانند و mock یا وضعیت کامل ثبت نمی‌شود.

## ثبت پایان هر نوبت
هر ایجنت در همین بخش یک سطر شامل تاریخ، commit یا عنوان آن، آیتم‌ها، فایل‌های کلیدی، آزمون‌ها و نتیجه، مانع، گام بعدی ثبت کند. از ثبت SHA خود commit داخل همان commit خودداری کن؛ عنوان یکتا کافی است و SHA از git log قابل مشاهده است.
- ۲۸ نوامبر — style: یکپارچه‌سازی کامپوننت‌های مشترک و نقشه اجرایی فازها؛ P01.02–05، appflowy_ui و تست‌های theme. تست Flutter و بازبینی تصویری اجرا نشده؛ P01.07 و سپس P01.08 ادامه دارد.

- ۲۸ نوامبر — style: تکمیل منو، دیالوگ، دراپ‌داون و tooltip مشترک؛ P01.06a و اصلاح P01.03/04. فایل‌های appflowy_ui component/modal/menu/dropdown/popover و flowy_infra_ui/widget/flowy_tooltip.dart؛ تست هدف لمسی و RTL افزوده شد؛ تست و بیلد اجرا نشده‌اند. P01.07 همچنان اولین گام است.

- ۲۸ نوامبر — feat: عرض مستقل صفحه و منوی مشترک Property؛ P01.06b (بخش Material controls)، P03.03 و P05.03 (بخش UI). تست‌های page width و selection controls افزوده شدند؛ اجرا نشده‌اند. مدل metadata محاسبات دست‌نخورده، P01.07/08 و بخش‌های باقی‌مانده بازند.

- ۲۸ نوامبر — feat: یکپارچه‌سازی Property محاسباتی در موبایل و تنظیمات ستون؛ P05.03. منوی افزودن Grid موبایل و Edit Property دسکتاپ با editor واقعی، بدون تغییر مدل Rust. بررسی runtime و تغییر نوع native باز است.

- ۲۸ نوامبر — style: هماهنگی وضعیت‌های مشترک و Toggle اختصاصی؛ P01.06b. Toast/Scrollbar/Loading/Error/Empty و Toggle به تم و RTL و accessibility نزدیک شدند. CI آماده‌سازی macOS/Windows/Linux ناموفق و unit/integration skipped؛ تست و بازبینی واقعی باقی است.

- ۲۹ نوامبر — feat/fix: پیوند محلی بلوک و دسترس‌پذیری mention؛ P03.04. لینک `appflowy-local:` فقط در workspace جاری کپی/چسبانده می‌شود؛ paste پیش از درج workspace و page قابل‌خواندن و snapshot selection را بررسی می‌کند. پیوندهای صفحه semantics link و نام خوانا دارند و دکمهٔ عملیات بلوک موبایل tooltip ترجمه‌شده دارد. تست موجود `local_block_link_test.dart` بررسی و اجرا نشد؛ هیچ analyzer/build/runtime QA اجرا نشد. گام بعد: بازبینی دسترسی پلتفرمی، performance سند بزرگ و sync؛ deep-link و cross-device باز بمانند.

- ۳۰ نوامبر — fix: پایداری لینک و فهرست مطالب؛ P03.04. `LocalBlockLink` ورودی دارای UTF-8 نامعتبر را بدون قطع paste رد می‌کند (۴ تست parser با Flutter موفق). `mention_block.dart` مقصد بلوک را در هویت widget لحاظ می‌کند؛ `mention_page_bloc.dart` deltaهای پیاپی را پیش از انتظار برای نام mention ترکیب می‌کند، نتیجهٔ قدیمی یا حذف‌شده را اعمال نمی‌کند و ثبت listener پس از بسته‌شدن را متوقف می‌کند؛ راهنمای Trash به متن صفحه‌خوان افزوده شد. `outline_headings.dart` فهرست همهٔ بلوک‌ها را در هر پیمایش موقتاً کپی نمی‌کند؛ دو تست ترتیب تودرتو و سند ۵۰۰۰ پاراگرافی موفق شدند. سه فایل تست theme با ۷ تست موفق شدند؛ تحلیل هدفمند لینک و menu بدون خطا و هشدار، با یک تذکر style در mobile_block_action_buttons انجام شد؛ تحلیل جداگانهٔ mention به دلیل فشار منابع متوقف شد. رفتار sync، صفحه‌خوان، پیمایش سند بزرگ و تعامل واقعی نیازمند QA هستند؛ benchmark باز است. گام بعد: QA واقعی و sync.

- ۳۰ نوامبر — fix: پیوند self-host و رخدادهای متن؛ P03.04/P01.07. `cloud_block_link.dart` نشانی وب تنظیم‌شده را با کنترل workspace و دسترسی در `paste_from_block_link.dart` می‌خواند (۲ تست parser موفق). `mention_block_text_tracker.dart` ترتیب delta، حذف/درج و lifecycle را با ۳ تست پوشش می‌دهد. `editor_page.dart` اسکرول اولیهٔ دیررس را در صورت تغییر انتخاب/سند یا نبود کنترلر متصل لغو می‌کند. چهار فایل theme قدیمی با ۱۰ تست موفق شدند. تحلیل هدفمند پنج فایل exit 0 و ۷ تذکر style داد؛ ۶ تذکر مربوط به فایل‌های همین بخش پس از آن اصلاح شد، یک تذکر قبلی باقی است. paste واقعی، رویدادهای Rust و Undo، صفحه‌خوان و QA موبایل/benchmark بازند. گام بعد: تست تعاملی و همگام‌سازی واقعی.

- ۳۰ نوامبر — test: پوشش تراکنش paste پیوند؛ P03.04. `paste_from_block_link.dart` مرز اختیاری backend برای آزمون دریافت می‌کند و مسیر عادی همچنان از سرویس واقعی استفاده می‌کند. `paste_block_link_test.dart` با EditorState واقعی و مرز backend شبیه‌سازی‌شده، درج mention جای متن انتخابی، تغییر انتخاب یا محتوا هنگام lookup، تغییر workspace یا رد مجوز، و Undo/Redo محلی را بررسی می‌کند؛ ۵ تست Flutter موفق شدند. تحلیل هدفمند exit 0 بدون خطا و هشدار بود؛ ۷ تذکر قالب‌بندی تست پس از آن رفع شدند. clipboard سیستم، رابط دستگاه، Rust/Cloud و همگام‌سازی واقعی پوشش ندارند. گام بعد: تست یکپارچه روی backend و پوشش چرخهٔ دسترسی و چند دستگاه.
- ۳۰ نوامبر — fix: رفع نحو دو امضای تابع در P03.04. فایل‌های `column_drop_transaction.dart` و `editor_notification.dart` یک ویرگول اضافی پس از پارامترهای نام‌دار داشتند که build_runner با Dart 3.6 رد کرد؛ نحو هر دو امضا اصلاح شد. `dart format --output=none` و `git diff --check` موفق شدند؛ قالب‌بندی خودکار فایل‌ها ذخیره نشد و تست تازه‌ای اضافه/اجرا نشد. بیلد کامل پس از push هنوز اجرا نشده است. گام بعد: push عادی به `main` و اجرای مجدد بیلد macOS روی همان commit؛ P03.04 و QA آن باز می‌مانند.

- ۳۰ نوامبر — fix: رفع خطاهای کامپایل Flutter پس از build موفق Rust و codegen روی `bb311e6e067d`. در ۱۴ فایل Flutter، export مبهم `TextDirection` از `easy_localization` مخفی شد؛ State عمومی جست‌وجو موقتاً تغییرنام یافت و سپس خطای وابستگی `GlobalKey<SearchResultListState>` در build روی `36ff4952b2d2` آن را آشکار کرد. اصلاح نهایی نام عمومی State را حفظ و import بلوک را با prefix `search_result` جدا کرد؛ دو handler همگام Command Palette به `void` تغییر کردند. فایل‌های Dart اصلاح اولیه: `mobile/presentation/setting/appearance/rtl_setting.dart`، `plugins/document/presentation/editor_plugins/code_block/code_block_language_selector.dart`، `plugins/document/presentation/editor_plugins/columns/simple_column_block_width_resizer.dart`، `plugins/document/presentation/editor_plugins/image/notion_image_crop.dart`، `plugins/document/presentation/editor_plugins/inline_math_equation/inline_math_equation.dart`، `plugins/document/presentation/editor_plugins/link_embed/link_embed_block_component.dart`، `plugins/document/presentation/editor_plugins/link_preview/custom_link_preview.dart`، `plugins/document/presentation/editor_plugins/math_equation/notion_equation_editor.dart`، `plugins/document/presentation/editor_plugins/page_style/_page_style_layout.dart`، `plugins/document/presentation/editor_plugins/toolbar_item/more_option_toolbar_item.dart`، `plugins/document/presentation/editor_plugins/toolbar_item/text_heading_toolbar_item.dart`، `plugins/document/presentation/editor_plugins/video/video_block_component.dart`، `workspace/application/command_palette/command_palette_bloc.dart`، `workspace/application/settings/appearance/appearance_cubit.dart`، `workspace/presentation/command_palette/widgets/search_results_list.dart` و `workspace/presentation/settings/pages/settings_workspace_view.dart`. `dart format --output=none` روی ۱۶ فایل exit 0 و `git diff --check` موفق شدند؛ خروجی formatter نوشته نشد. build روی `36ff4952b2d2` از Rust/codegen گذشت و فقط خطای نام State داشت؛ build بعدی روی commit `adfbc54f394f` با Rust release، codegen و Flutter/Xcode موفق شد؛ AppFlowy.app با حجم ۲۰۶٫۴ MB ساخته و باز شد. لاگ `build-adfbc54f394f-20261130-144659.log`. تست‌های محصول اجرا نشدند؛ هشدارهای `json_annotation` و CocoaPods غیرمسدودکننده بودند. P03.04 و QA آن باز می‌مانند.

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

- ۲۹ نوامبر — feat: ویرایشگر مشترک معادله و پیش‌نمایش LaTeX؛ P03.02/P01.06b. ورودی LTR در پوسته RTL، preview قابل اسکرول، خطای فارسی/انگلیسی و جلوگیری از ثبت خالی/خطای parse؛ dialog تطبیقی و Ctrl/Cmd+Enter، لغو بدون تغییر، controller متعلق به فرم؛ guard editable/ID/formula هنگام ذخیره، حذف و اصلاح مسیر درج موبایل. Inline و block از فرم مشترک استفاده می‌کنند؛ رندر خطای قدیمی محلی شده. تست parser/widget اضافه و integration selector به‌روز شد؛ parse چهار JSON و بررسی ایستا انجام شد، Flutter/analyze/build و QA واقعی و خطاهای مرحلهٔ render مستقل باز هستند. گام بعد: P03.03 رسانه و QA P01.07/08.

- ۲۹ نوامبر — fix: پیش‌نمایش لینک واکنش‌گرا و ورودی رسانه؛ P03.03/P01.06b. کارت bookmark با عنوان واقعی، URL در حالت خطا، layout بدون ارتفاع ثابت، جهت منو و تصویر تطبیقی؛ Embed موجود کارت metadata است نه iframe تعاملی. parser دارای generation guard و cache best-effort، refresh هنگام تغییر URL، UTF-8 پیش‌فرض و query رمزگذاری‌شده oEmbed؛ ورودی URL فایل/تصویر HTTP(S) و خطای قابل اصلاح، کنترل ۴۴ موبایل، picker تک‌فایل و mounted و drop. تبدیل لینک به بلوک با slice واقعی و guard paragraph/selection/editable، بدون حذف فرزندان؛ selection پیچیده عمداً تبدیل نمی‌شود. تست URL اضافه شد، Flutter/analyze/build و QA شبکه/رسانه اجرا نشده؛ محدودیت redirect/private-network، امنیت embed تعاملی و caption/resize/video باقی‌اند. گام بعد: image caption/resize و Video.

- ۲۹ نوامبر — feat: توضیحات تصویر و اندازهٔ واکنش‌گرا؛ P03.03/P01.06b. Caption اختیاری روی بلوک تک‌تصویر و کل گالری با فرم فارسی، حذف با متن خالی، guard هویت و مقدار قبلی و read-only؛ metadata جدید در مدل عمومی Node، round-trip Rust/Cloud و export Markdown نیازمند QA. resize clamp به عرض والد، لغو drag و reset source/cache؛ دستگیرهٔ بزرگ‌تر، اصلاح gallery index و refresh grid هم‌تعداد، picker merge و کنترل برخی مسیرهای حذف/کپی. تست helper اضافه و چهار JSON parse شدند؛ Flutter/analyze/build و QA تصویر، persistence و native اجرا نشده. گام بعد: پخش video با مسیر media_kit موجود، caption تک‌تک تصاویر گالری و export/QA و guard مشترک mobile block actions.

- ۲۹ نوامبر — feat: بلوک ویدئو و caption اختصاصی گالری؛ P03.03. Video مستقل به slash موبایل/دسکتاپ و builder اضافه شد؛ لینک مستقیم HTTP(S) با پسوند ویدئو از dialog مشترک Feed با اعتبارسنجی سند مستقل، identity و block metadata و staging محدود استفاده می‌کند؛ لینک‌های غیرمستقیم فقط مرورگر. پخش داخل dialog است، نه inline؛ فایل محلی/Cloud، iframe و HLS و QA بومی باز. caption هر تصویر در JSON مدل و فهرست شماره‌دار گالری، guard snapshot و read-only؛ parserهای Markdown تصویر و ZIP caption را در alt صادر می‌کنند؛ export کل گالری/round-trip و Rust schema باید تست شود. تست مدل/escape اضافه شد و چهار JSON parse شدند؛ Flutter/analyze/build اجرا نشده‌اند. گام بعد QA ثبت Video در Rust، export و playback، سپس P03.01.

- ۲۹ نوامبر — feat: Crop محلی غیرمخرب و مسیر Embed؛ P03.03/P01.06b. Crop تک‌تصویر managed local با پیش‌نمایش و دو بازه، کنترل ابعاد/حجم و فایل PNG جدید؛ اصل برای undo حفظ می‌شود، Cloud/remote/gallery و مدیریت فایل‌های orphan باز. Embed مستقیم از slash موبایل/دسکتاپ با placeholder و URL معتبر، بازکردن صریح HTTPS در مرورگر داخلی موبایل در صورت پشتیبانی و مرورگر خارجی fallback؛ iframe داخل سند هنوز پیاده نشده و dependency native جدید اضافه نشد. guard مشترک mobile block actions و منوی embed. تست geometry و parse چهار ترجمه اضافه شد؛ Flutter/analyze/build و runtime و Rust/undo/export باز. گام بعد QA و ادامهٔ P03.01/P03.04؛ embed inline و crop پیشرفته در شکاف‌ها باز بمانند.

- ۲۹ نوامبر — feat: میانبر nesting و انتخاب گروهی؛ P03.01/P03.02. Tab/Shift+Tab فقط block mode و sibling range زنده، indent به انتهای فرزندان sibling قبلی و outdent پس از والد، بدون flatten یا تغییر ID؛ محدودیت جدول/ستون و جلوگیری از خالی‌کردن ستون در move معمولی. Ctrl/Cmd+A در block mode انتخاب هم‌والد، رفتار inline/table/code دست‌نخورده. قرارداد container مشترک drag و shortcut؛ منوی بلوک selection حاصل عملیات را حفظ می‌کند و guard تبدیل cross-parent اضافه شد. سه تست و چهار ترجمه parse شدند؛ Flutter/analyze/build، Undo واقعی و QA keyboard/IME اجرا نشدند. گام بعد P03.04 block linking و ممیزی دسترسی/کارایی؛ Embed inline و QA رسانه مستقل بازند.

- ۳۰ نوامبر — feat: تنظیمات property نمای List؛ P04.01. اکشن نمایش تنظیمات در دسکتاپ و موبایل برای List فعال شد؛ popover مشترک Gallery در List گزینه‌های اندازه/پیش‌نمایش نامربوط را پنهان می‌کند و کنترل propertyها را نگه می‌دارد؛ تنظیمات با merge امن روی metadata همان view ذخیره می‌شود، عنوان اصلی کارت اجباری است و خطاهای بارگیری/ذخیره ترجمه دارند. دو تست واحد برای serialization/reset و نمایش اکشن نوشته شد و integration P03.04 نیز موجود است؛ به درخواست کاربر هیچ تست، analyze یا build اجرا نشد. کد تأیید runtime نشده؛ List همچنان view شخصی بر پایه Grid است و grouping/peek/native compatibility بازند. گام بعد: ادامهٔ P04.01 و ممیزی مستقل رفتار Gallery/List.

- ۳۰ نوامبر — feat: تنظیم حالت بازشدن Gallery/List؛ P04.01. Center/Side/Full page در metadata ذخیره می‌شوند؛ Side از RowDetailPage موجود استفاده می‌کند و Full page روی دسکتاپ پس از بازخوانی دسترسی/قفل view، row و document، DatabaseDocumentPlugin را باز می‌کند؛ موبایل مسیر MobileRowDetailPage را می‌گشاید و Side را به Center برمی‌گرداند. مهاجرت metadata قدیمی `side_peek` اضافه شد. تست serialization و مهاجرت نوشته شده اما اجرا نشده؛ Flutter/analyze/build و QA تعاملی بازند. grouping، native List و QA پلتفرم باقی‌اند.

- ۳۰ نوامبر — feat: گروه‌بندی کارت‌های Gallery/List؛ P04.01. Group by از تنظیمات Gallery/List به گروه‌بندی Rust وصل شد؛ فهرست گروه‌ها و تغییر زندهٔ ردیف/گروه به نمای کارت‌محور متصل است، با سربرگ‌های باز/بسته‌شونده و شمارش ردیف. hide-ungrouped فقط برای layout بومی Board نمایش دارد؛ آزمون فهرست تنظیمات نوشته شد اما اجرا نشده. QA، pagination داخل هر گروه، native List و visibility مستقل بازند.

- ۳۰ نوامبر — feat: visibility مستقل property در کارت؛ P04.01. فهرست تنظیمات Gallery/List propertyهای پنهان در دیتابیس را هم نشان می‌دهد؛ انتخاب صریح هر view بر visibility سراسری غلبه می‌کند، مقدار پیش‌فرض همچنان از وضعیت ستون پیروی می‌کند و عنوان اصلی اجباری است. چهار آزمون منطق visibility نوشته شده‌اند اما اجرا نشده‌اند؛ کنترل visibility در viewهای دیگر و QA باز است.

- ۳۰ نوامبر — feat: نمایش گروه‌های بدون مقدار در Gallery/List؛ P04.01. گزینهٔ فارسی/انگلیسی هنگام فعال بودن Group by نمایان است، وضعیت `hide_ungrouped` را در metadata همان view ذخیره می‌کند و renderer گروه پیش‌فرض را بر همان اساس پنهان/نمایان می‌کند؛ رفتار Board مستقل باقی می‌ماند. آزمون round-trip تنظیم نوشته شده و اجرا نشده؛ Flutter/analyze/build و QA بازند.

- ۳۰ نوامبر — fix: fallback بلوک‌های ناشناخته در پیش‌نمایش Feed؛ P04.02. پیش‌نمایش محدود صفحهٔ فرزند بلوک ناشناخته/خالی را دیگر بی‌صدا حذف نمی‌کند؛ fallback ترجمه‌شده نشان داده می‌شود و متن در صورت وجود حفظ می‌شود. صفحهٔ اصلی Feed reader قبلاً fallback مشابه داشت؛ تست پوشش انواع شناخته‌شده/ناشناخته نوشته شده اما اجرا نشده؛ رندر واقعی همهٔ انواع، Flutter/analyze/build و QA بازند.

- ۳۰ نوامبر — feat: حالت بازشدن یکپارچهٔ نماهای دیتابیس و تنظیمات Feed/Calendar؛ P04.01/P04.02. فایل‌های کلیدی: `database_view_kind.dart`, `feed_page.dart`, `board_page.dart`, `board_view_settings.dart`, `board_setting_bar.dart`, `calendar_page.dart`, `calendar_event_card.dart`, `calendar_row_navigation.dart`, `calendar_open_mode_settings.dart`, `calendar_layout_setting.dart`, `calendar_setting_bar.dart`, `grid_page.dart`, `grid_view_settings.dart`, `grid_setting_bar.dart`, `timeline_page.dart`, `mobile_tab_bar_header.dart`, `mobile_open_mode_settings.dart`, `outline_block_component.dart`. Grid/Board/Calendar/Timeline به Center/Side/Full page با metadata per-view و بازبینی قفل/دسترسی/ردیف/سند وصل شدند؛ حالت تنظیم موبایل برای چهار نما اضافه شد و رفتار ویرایش سریع دسکتاپ Calendar حفظ شد. Feed انتخاب و بازنشانی propertyهای کارت را در metadata همان view انجام می‌دهد و visibility سراسری جدول را تغییر نمی‌دهد. تنظیم شروع هفته/نمایش آخرهفته در چیدمان ماه Calendar اعمال شد. انتخاب عنوان داخل Toggle بسته در Outline، اجداد را باز و تا عنوان پیمایش می‌کند. `git diff --check` پاک بود؛ هیچ تست، analyze یا build اجرا نشد. QA موبایل/RTL/runtime و اجرای تست‌ها پس از پایان کدنویسی باز است. گام بعد: بازبینی native List و گروه‌بندی/صفحه‌بندی نماها، سپس کدنویسی P04.03.
- ۳۰ نوامبر — feat: property کارت Board و نمایش مرحله‌ای گروه‌های Gallery/List؛ P04.01. در Board propertyهای کارت با انتخاب per-view در metadata ذخیره می‌شوند؛ عنوان اصلی و property گروه‌بندی حفظ می‌شوند و تنظیمات اکنون در پنل موبایل Board نیز موجودند. Gallery/List گروه‌بندی‌شده ۲۴ کارت نخست را می‌سازند و با Load more محلی ۲۴ کارت دیگر را آشکار می‌کنند؛ Rust فعلاً همهٔ ردیف‌های گروه را یک‌جا بارگیری می‌کند، پس این کار صفحه‌بندی backend نیست. فایل‌ها: `board_view_settings.dart`, `board_page.dart`, `mobile_tab_bar_header.dart`, `gallery_page.dart`. فقط بازبینی کد و `git diff --check` انجام شده؛ طبق ترتیب درخواستی کاربر تست، analyze و build هنوز اجرا نشده‌اند. گام بعد: بستن ممیزی/native List یا قابلیت بعدی P04.01 و سپس QA گروهی.
- ۳۰ نوامبر — feat: انتخاب و حذف گروهی کارت‌های Board در موبایل؛ P04.03. دکمهٔ «انتخاب کارت‌ها» حالت انتخاب را آغاز می‌کند؛ لمس کارت‌ها آن‌ها را اضافه/حذف می‌کند و نوار تعداد، پاک‌کردن انتخاب و حذف تأییدشده نشان داده می‌شود. BoardBloc پیش از حذف قفل/مجوز را دوباره می‌خواند، IDها را یکتا می‌کند و یک درخواست Rust می‌فرستد. فایل‌ها: `mobile_board_page.dart`, `board_bloc.dart`, ترجمه‌های `en-US.json` و `fa.json`. فقط بازبینی کد و `git diff --check`؛ تست، analyze، build و QA موبایل اجرا نشده‌اند. گام بعد: بررسی مسیر bulk edit و افزودن تست‌ها پس از اتمام کدنویسی.
- ۳۰ نوامبر — feat: visibility property کارت‌های Calendar؛ P04.01. انتخاب ویژگی‌های نمایش‌داده‌شده در کارت رویداد در metadata همان view نگهداری می‌شود؛ پیش‌فرض visibility دیتابیس را دنبال می‌کند و عنوان اصلی همیشه می‌ماند. کنترل دسکتاپ و موبایل از تنظیمات Calendar قابل دسترسی است و ViewListener تغییر metadata را به کارت‌ها می‌رساند. فایل‌ها: `calendar_open_mode_settings.dart`, `calendar_event_card.dart`, `calendar_page.dart`, `mobile_open_mode_settings.dart`, `mobile_tab_bar_header.dart`. از ترجمه‌های موجود Persian/English استفاده شد؛ تست، analyze و build طبق ترتیب خواسته‌شدهٔ کاربر اجرا نشدند و QA واقعی باز است. گام بعد: ادامهٔ P04.01 (native List/صفحه‌بندی واقعی هنوز وابستگی backend دارد).
- ۳۰ نوامبر — feat: visibility property کارت‌های Timeline؛ P04.01. انتخاب propertyهای کارت در metadata همان view ذخیره می‌شود؛ پیش‌فرض رفتاری قبلی Timeline یعنی نمایش عنوان حفظ می‌شود و reset به همان حالت برمی‌گردد. تنظیم دسکتاپ و mobile open-mode sheet از کنترل مشترک استفاده می‌کند و ViewListener کارت‌ها را تازه می‌کند. فایل‌ها: `database_view_kind.dart`, `timeline_page.dart`, `calendar_open_mode_settings.dart`, `mobile_open_mode_settings.dart`. تست/analyze/build اجرا نشده‌اند؛ QA کارت فشرده، RTL و دسترسی باز است.
- ۳۰ نوامبر — feat: انتخاب و حذف گروهی ردیف‌های Grid؛ P04.03. دسکتاپ و موبایل حالت انتخاب ردیف دارند؛ حذف پس از تأیید از یک درخواست `DeleteRows` استفاده می‌کند و مجوز/قفل را دوباره بررسی می‌کند. تغییر Rust لازم نبود: `remove_rows` از نسخهٔ Collab مورد استفاده فهرست ردیف‌های حذف‌شده را برمی‌گرداند و خطا برنمی‌گرداند؛ خطای خود درخواست همچنان از event به Flutter می‌رسد. فایل‌ها: `grid_row_selection.dart`, `grid_page.dart`, `mobile_grid_page.dart`, `mobile_grid_header.dart`, `row.dart`, `mobile_row.dart`, ترجمه‌های فارسی/انگلیسی. `git diff --check` و بازبینی کد انجام می‌شود؛ تست/analyze/build/QA طبق ترتیب درخواستی کاربر اجرا نشده‌اند. bulk edit باز است؛ گام بعد: ادامهٔ P04.03 و سپس دور تست و build یک‌جا.
- ۳۰ نوامبر — feat: انتخاب و حذف گروهی Calendar و Timeline؛ P04.03. کارت‌های Calendar در desktop و صفحهٔ رویدادهای روز mobile با یک controller مشترک قابل انتخاب‌اند؛ checkbox موبایل هدف لمسی ۴۸dp دارد. Timeline در renderer مشترک desktop/mobile انتخاب کارت دارد و هنگام انتخاب جابه‌جایی/تغییر بازه را متوقف می‌کند. حذف از نوار مشترک یا نوار Calendar با تأیید، بازبینی تازهٔ قفل/دسترسی و یک درخواست `DeleteRows` انجام می‌شود؛ انتخاب‌های stale پاک می‌شوند. شمارندهٔ Grid/Timeline و Calendar با notifier زنده تازه می‌شود. فایل‌ها: `calendar_row_selection.dart`, `calendar_page.dart`, `calendar_day.dart`, `calendar_event_card.dart`, `mobile_calendar_events_screen.dart`, `generate_router.dart`, `timeline_page.dart`, `grid_row_selection.dart`. `git diff --check` بررسی شد؛ تست، analyze، build و QA اجرا نشده‌اند. ممیزی API نشان داد bulk edit نیازمند قرارداد جدید Flutter/Rust است و اجرای حلقه‌ای روی ردیف‌ها all-or-nothing نیست؛ گام بعد: ادامهٔ شکاف‌های P04.03 با API امن، سپس تست/build یک‌جا.
- ۱ دسامبر — fix: تأیید حذف ردیف در Grid/Timeline و Calendar؛ P04.03. `grid_row_selection.dart` و `calendar_row_selection.dart` شناسه‌های زمان بازشدن تأیید را ثبت می‌کنند و پس از بررسی مجوز فقط شناسه‌های همچنان انتخاب‌شده از همان مجموعه را می‌فرستند؛ انتخاب‌های تازه پس از ارسال پاک نمی‌شوند. `git diff --check` بررسی شد؛ تست، analyze، build و QA طبق ترتیب درخواستی کاربر اجرا نشده‌اند. گام بعد: ادامهٔ نماها و Feed و تنظیمات، سپس تست و build گروهی.
- ۱ دسامبر — feat: انتخاب و حذف گروهی Gallery/List؛ P04.03. در `gallery_page.dart` حالت انتخاب مشترک Grid برای کارت‌ها و گروه‌ها اضافه شد؛ انتخاب با checkbox یا لمس کارت، شمارش و تأیید حذف از ابزار مشترک انجام می‌شود و شناسه‌های stale پاک می‌شوند. مجوز و قفل از مسیر مشترک دوباره بررسی می‌شود؛ ترجمهٔ موجود استفاده شد. `git diff --check` و بازبینی کد؛ تست، analyze، build و QA اجرا نشده‌اند. گام بعد: ادامهٔ شکاف‌های نماهای دیتابیس و بررسی انتخاب گروه‌بندی‌شده در QA.
- ۱ دسامبر — fix: بازبینی دسترسی محتوای سند Feed؛ P04.02. در `row_document_preview.dart` و `feed_attachment.dart` پیش از خواندن سند، بازکردن ارجاع یا لینک و دانلود پیوست، نتیجهٔ lookup سطح دسترسی سند نیز بررسی می‌شود؛ خطای lookup عملیات را متوقف می‌کند. قرارداد فعلی برای کاربر غایب در فهرست اشتراک مقدار readOnly بازمی‌گرداند، بنابراین این بررسی اثبات مستقل مجوز خواندن نیست؛ `getView` و مجوز backend همچنان اهمیت دارند. `git diff --check` بررسی شد؛ تست، analyze، build، QA و کنترل واقعی Cloud اجرا نشده‌اند. گام بعد: ادامهٔ رندر و دسترسی Feed و آزمون با کاربر مهمان.
- ۱ دسامبر — fix: دسترس‌پذیری انتخاب تنظیمات؛ P01.06b. `settings_radio_select.dart` گزینه‌ها را با semantics انتخاب و keyboard و حداقل ارتفاع ۴۴ نمایش می‌دهد؛ `mobile_setting_item_widget.dart` حداقل ارتفاع ۴۸ برای گزینهٔ موبایل دارد. `settings_radio_select_test.dart` افزوده شد؛ تست/analyze/build و QA اجرا نشده‌اند، `git diff --check` بررسی شد. گام بعد: بررسی سایر تنظیمات و اجرای تست در مرحلهٔ QA.
- ۱ دسامبر — perf: کاهش listener تکراری نمودارهای Dashboard؛ P04.04. `chart_page.dart` و `chart_cell_subscriptions.dart` برای نمودار دارای منبع مشترک، بازخوانی را به اعلان ردیف `DashboardSourceSession` می‌سپارند و listener مجزای هر سلول نمی‌سازند؛ نمودار مستقل listenerهای سلولی را حفظ می‌کند. تست `chart_cell_subscriptions_test.dart` افزوده شد ولی اجرا نشد؛ `git diff --check` بررسی شد و analyze/build/QA انجام نشده‌اند. گام بعد: آزمون زندهٔ تغییر سلول و اعلان/sync قبل از تأیید عملکرد.
- ۱ دسامبر — fix: تکمیل ترجمه و locale تقویم؛ P01.08/P12.03. ۱۵ ترجمهٔ Calendar افزوده و plural `noDateHint` با en-US هم‌ساخت شد؛ چهار برچسب انتخاب ماه/سال به هر دو locale اضافه شد. `calendar_page.dart` و `calendar_day.dart` اکنون شمسی/فارسی و آخرهفتهٔ جمعه/شنبه را فقط برای `fa` نشان می‌دهند؛ بقیهٔ localeها تاریخ و عنوان میلادی، نام روز/ماه محلی و آخرهفتهٔ شنبه/یکشنبه دارند. تنظیم شروع هفتهٔ per-view اکنون تمام روزها را می‌پذیرد. موجودی [ممیزی فارسی](persian-rtl-audit.fa.md) به‌روز شد؛ JSON و diff ایستا بررسی می‌شوند. تست/analyze/build و QA واقعی طبق برنامه اجرا نشدند؛ پیش‌فرض فارسی شنبه و QA دو جهت باز است. گام بعد: ممیزی call site برای خطا/ناوبری/ادیتور و ادامهٔ RTL.
- ۱ دسامبر — feat: اعتبارسنجی محلی مختصات در URLهای نقشه؛ P07.01. در `map_url_coordinates.dart` جفت مختصات صریح در URLهای Google Maps و OpenStreetMap و URIهای `geo:` در بازهٔ عرض جغرافیایی ±۹۰ و طول جغرافیایی ±۱۸۰ بررسی می‌شوند؛ URLهای آدرس‌محور و hostهای ناشناخته دست‌نخورده می‌مانند. `URLCellBloc` این نتیجه را به اعتبارسنجی فعلی URL می‌افزاید و خطای موبایل از ترجمهٔ موجود فارسی/انگلیسی استفاده می‌کند. فایل‌های کد: `map_url_coordinates.dart`, `url_cell_bloc.dart`, `editable_cell_skeleton/url.dart`. نمای Map و فیلد Location هنوز در checkout نیستند؛ داده‌ای ذخیره یا به سرویس بیرونی فرستاده نمی‌شود. `map_url_coordinates_test.dart` اکنون مرزهای جغرافیایی، مسیرهای Google/OSM/geo و ورودی آدرس/host ناشناخته را پوشش می‌دهد؛ تست اجرا نشده و طبق صف پروژه به QA گروهی موکول است. `git diff --check` بررسی شد.
- ۱ دسامبر — fix: بازبینی مجوز قالب ردیف؛ P06.02. `database_templates_dialog.dart` پیش از نوشتن metadata قالب یا ساخت ردیف، وضعیت تازهٔ قفل و سطح دسترسی view را بررسی می‌کند؛ خطای lookup عملیات را متوقف و پیام فارسی/انگلیسی نشان می‌دهد. خطاهای updateCell همچنان ردیف را حذف می‌کنند و در صورت شکست rollback احتمال باقی‌ماندن ردیف ناقص اعلام می‌شود. فقط بازبینی کد و `git diff --check`؛ تست، analyze، build و QA اجرا نشده‌اند. گام بعد: طراحی database button property و قرارداد ایمن چند action، سپس تست‌ها و build گروهی.
- ۱ دسامبر — fix: rollback امن دکمهٔ صفحه‌ساز؛ P06.02. `template_button_block_component.dart` پیش از اجرا و پیش از درج ارجاع، مجوز تازهٔ صفحه را بررسی می‌کند و کلیک هم‌زمان را مهار می‌کند. اگر صفحه ساخته شد ولی ارجاع سند درج نشد، حذف فقط روی شناسهٔ همان صفحهٔ تازه‌ساخته‌شده انجام می‌شود؛ شکست حذف پیام می‌دهد که ممکن است صفحهٔ بدون ارجاع باقی مانده باشد. اگر ویرایشگر هنگام apply بسته شود، نتیجه نامعلوم می‌ماند و صفحه برای جلوگیری از حذف ارجاع احتمالی حفظ می‌شود. `fa.json` و `en-US.json` پیام‌های permission و partial rollback دارند. `git diff --check` و parse JSON بررسی می‌شوند؛ تست/analyze/build/Cloud اجرا نشده‌اند. گام بعد: طراحی database button property واقعی و API مجاز برای chain، سپس QA و تست/build گروهی.
- ۱ دسامبر — feat: انقضای تأیید صفحه و انتساب پایدار؛ P09.02. نوار بازبینی سند می‌تواند تاریخ انقضای تأیید بگیرد؛ پس از پایان روز انتخاب‌شده وضعیت «منقضی/نیازمند بازبینی» نمایش می‌دهد. تاریخ با `showAppFlowyDatePicker` (جلالی در فارسی) انتخاب می‌شود؛ `verified_by_user_id` و `review_requested_by_user_id` کنار نام snapshot ذخیره می‌شوند. تغییر فقط `View.extra` را به‌روزرسانی می‌کند و محتوای بلوک سند را تغییر نمی‌دهد؛ مجوز همان قفل و `isEditable` فعلی است، owner-only یا انقضای سمت سرور فراهم نیست. تست، analyze/build، sync بین دستگاه و QA مجوز اجرا نشده‌اند. synced blocks هنوز نیازمند مدل/قرارداد backend هستند.
- ۱ دسامبر — fix: محدوده و پیوند snapshot سند؛ P10.01. در `DocumentManager` خواندن فهرست و داده فقط برای سند باز مجاز است؛ بازیابی snapshot اکنون snapshot ID و document ID را با هم به SQLite می‌دهد، SQL هر دو را فیلتر می‌کند و `object_id` واقعی سند برمی‌گردد. تست/analyze/build اجرا نشده‌اند؛ `git diff --check` بررسی شد. رابط تاریخچه/diff/restore و اعتبارسنجی Cloud/server همچنان بازند؛ گام بعد: طراحی UI بازیابی غیرمخرب و آزمون دسترسی در مسیرهای محلی و self-host.
- ۱ دسامبر — feat: ترتیب و سقف فهرست snapshot محلی؛ P10.01. metadata به ترتیب timestamp و شناسه، تازه‌ترین‌به‌قدیمی‌ترین برمی‌گردد؛ query سقف پنج مورد هم‌راستا با retention فعلی دارد و خطای SQLite را به‌جای panic برمی‌گرداند. تست/analyze/build اجرا نشده‌اند؛ `git diff --check` بررسی شد. UI تاریخچه/diff/restore و Cloud/server همچنان بازند.

- ۱ دسامبر — fix: محافظت درج پاسخ AI در سند؛ P13. ممیزی P11/P13 و ترتیب وابستگی‌ها در `doc/notion-p11-p13-audit.fa.md` ثبت شد. `chat_edit_document_service.dart` پیش از درج view، قفل و سطح دسترسی را بازخوانی می‌کند و انتظار خطای بارگیری را پایان می‌دهد؛ سه مسیر رابط نتیجهٔ شکست را نمایش می‌دهند و ترجمهٔ فارسی/انگلیسی دارد. موفقیت editor اثبات persistence نیست؛ backend و QA بازند. `git diff --check` و بازبینی ایستا؛ تست، analyze و build طبق درخواست اجرا نشده‌اند.

- ۱ دسامبر — fix: دریافت پاسخ درج پیام AI؛ P13. `editor_transaction_adapter.dart` مسیر جداگانه‌ای برای انتظار پاسخ تمام درخواست‌های متن و بلوک دارد؛ `chat_edit_document_service.dart` سپس شناسه‌های بلوک را در سند باز Rust بازخوانی می‌کند. خطا پس از آغاز ارسال «نامشخص» اعلام می‌شود تا کاربر پیش از تکرار صفحه را بررسی کند؛ پذیرش سند باز تأیید flush دیسک یا sync نیست. درخواست‌ها اتمی نیستند و متن‌های بی‌ارجاع در شکست میانی و هم‌زمانی نیاز به قرارداد backend دارند. فایل‌های رابط پیام و ترجمه‌های فارسی/انگلیسی به‌روز شدند. تست/analyze/build و QA مطابق درخواست اجرا نشده‌اند.
- ۱ دسامبر — fix: گزارش خطای importer محلی؛ P14.03. پنل Markdown/CSV/AFDB اکنون خطای backend یا خواندن فایل را ثبت و پیام فارسی/انگلیسی نشان می‌دهد، spinner را در همهٔ مسیرها خاموش می‌کند و پس از شکست dialog را برای تلاش دوباره باز می‌گذارد. فایل‌ها: `import_panel.dart` و ترجمه‌های fa/en-US. هیچ تست، analyze یا build اجرا نشده؛ P12 مستقل، اتصال‌های OAuth، API عمومی و Publishing/Enterprise همچنان به ترتیب وابستگی بالا و سرویس واقعی نیاز دارند.
- ۱ دسامبر — fix: ترجمهٔ اقدام‌های عمومی، Command Palette و خطاها؛ P01.08/P02.03. ۴۳ کلید `button`، ۱۹ کلید Command Palette و هفت رشتهٔ خطا ترجمه شدند؛ call siteهای مشترک در workspace، موبایل، ادیتور، جست‌وجو و صفحهٔ خطا بررسی شدند. کلید en-US تازه‌ای نیاز نبود. `fa.json` parse و تطبیق ایستا: این چهار بخش اکنون صفر کلید غایب دارند؛ `git diff --check` پاک. تست/analyze/build/QA طبق برنامه اجرا نشدند. گام بعد: ترجمهٔ `sideBar/workspace/space` و پیام‌های تاریخ/ناوبری از روی مصرف واقعی.
- ۱ دسامبر — fix: تکمیل ترجمهٔ Sidebar و Workspace؛ P01.08/P02.01/P02.03. ۴۴ برگ Sidebar و ۲۵ برگ Workspace ترجمه شدند؛ برچسب‌های زمانی، حالت‌های خالی، tooltip و خطاهای عملیات workspace را پوشش دادند. `workspace.renameWorkspace` که اشتباهاً «حذف فضای کاری» بود نیز اصلاح شد. JSON و تطبیق ایستای en-US/fa موفق و هر دو گروه اکنون صفر کلید غایب دارند؛ `git diff --check` پاک. تست/analyze/build/Cloud اجرا نشدند. گام بعد: بخش `space`، سپس DatePicker و سایر خطا/منوهای اولویت‌دار.
- ۱ دسامبر — fix: جلوگیری از تداخل به‌روزرسانی metadata؛ P09.02. `ViewBackendService.updateViewExtra` read-modify-writeهای همان view را در Dart isolate به‌ترتیب اجرا می‌کند تا دو action محلی کلیدهای یکدیگر را overwrite نکنند. بررسی مجوز/قفل و فراخوانی backend حفظ شده؛ serialization بین device/isolateها نیست و CAS/transaction backend همچنان لازم است. `git diff --check` بازبینی شد؛ تست، analyze/build و QA اجرا نشده‌اند.

- ۱ دسامبر — fix: ارجاع وب و log metadata در chat؛ P13. `chat_reference_url.dart` و `ai_metadata.dart` و `text_message_widget.dart` نشانی واحد HTTP/HTTPS بدون userinfo را برای نمایش و بازکردن ارجاع انتخاب می‌کنند؛ نشانی بدون scheme پس از اعتبارسنجی با HTTPS باز می‌شود و خطا پیام ترجمه‌شده دارد. `chat_message_service.dart` ورودی خام metadata نامعتبر را log نمی‌کند و خطای یک قلم منابع سالم دیگر را حذف نمی‌کند. اعتبار محتوا، مجوز منبع، redirect و QA همچنان بازند؛ تست/analyze/build مطابق درخواست اجرا نشده‌اند.
- ۱ دسامبر — fix: ترجمهٔ منوها و عملیات Space؛ P01.08/P02.01. ۴۸ کلید Space برای ایجاد/مدیریت فضا، سطح دسترسی، حذف/تکثیر و خطاها ترجمه شدند. تطبیق ایستای en-US/fa در `space` صفر کلید غایب نشان می‌دهد؛ `git diff --check` پاک. آزمون تغییر مجوز، سرور/Cloud و تست/build اجرا نشدند. گام بعد: `datePicker` و پیام‌های Settings/Editor/Database با تطبیق call site.
- ۱ دسامبر — fix: ترجمهٔ DatePicker و تاریخ نسبی؛ P01.08/P12.03. ۲۱ برگ DatePicker و چهار تاریخ نسبیِ مصرف‌شده ترجمه شدند؛ برچسب‌های یادآور، بازه، قالب زمان و تاریخ‌های امروز/فردا/دیروز/یک هفته پوشش داده شدند. انتخاب‌گر شمسی `fa` از قبل ترجمه داشت. JSON و تطبیق ایستا: `datePicker` و `relativeDates` صفر کلید غایب؛ `git diff --check` پاک. تست/analyze/build/QA زمان و locale اجرا نشدند. `time` هنوز ۱۸ کلید دارد و call site ایستا پیدا نشد؛ بررسی پویا باز است.
- ۱ دسامبر — fix: تکمیل ترجمهٔ placeholder، Favorite و قفل صفحه؛ P01.08/P02.03/P03.01. پنج placeholder بلوک، breadcrumb، چهار کلید Favorite و پنج پیام قفل صفحه ترجمه شدند؛ call site ادیتور، empty state موبایل و محافظت از صفحه بررسی شد. JSON و تطبیق ایستای کلیدها موفق؛ `git diff --check` پاک. تست/build و QA واقعی RTL gesture اجرا نشدند. گام بعد: `settings/newSettings` و call siteهای Editor/Database؛ `time` بدون مصرف ایستا جداگانه بررسی شود.
- ۱ دسامبر — feat: تکثیر قالب ردیف؛ P06.02. منوی قالب، کپی محلیِ نام، توضیحات، مقادیر property و بدنه را با شناسهٔ تازه و نام یکتا اضافه می‌کند؛ ذخیره از مسیر updateViewExtra و بازبینی تازهٔ مجوز انجام می‌شود و در شکست ذخیره، نسخهٔ اصلی دست‌نخورده می‌ماند. ترجمهٔ فارسی/انگلیسی افزوده شد؛ `git diff --check` و parse JSON بررسی شدند؛ تست/analyze/build/Cloud اجرا نشده‌اند. گام بعد: import قالب و مقدار پیش‌فرض Media، سپس بررسی database button property با قرارداد backend.
- ۱ دسامبر — feat: ورود و خروج فایل JSON قالب ردیف؛ P06.02. فایل‌های کد `database_templates_dialog.dart`, `template_file_io_io.dart`, `template_file_io_stub.dart` و `template_file_io_web.dart`، ترجمه‌های `fa.json`/`en-US.json` و این plan، roadmap، gap register و CSV به‌روز شدند. بستهٔ نسخه‌دار تا ۱ MiB وارد/صادر می‌شود؛ import ساختار و مقدارها را قبل از یک نوشتن metadata اعتبارسنجی می‌کند و cancellation/failure mutation نمی‌سازد. دسکتاپ مسیر file picker را می‌نویسد، موبایل از bytes picker و Web از Blob download استفاده می‌کند؛ writer بومی با conditional import از `dart:io` در Web جلوگیری می‌کند. `git diff --check` و parse JSON ترجمه‌ها پاک‌اند؛ تست/analyze/build به‌درخواست کاربر اجرا نشدند. CAS metadata بین کاربر/دستگاه، default Media، database button actions و scheduler بازند؛ گام بعد QA واقعی file picker روی دسکتاپ، موبایل و Web، سپس تأیید قرارداد CAS.
- ۱ دسامبر — feat: فهرست زمان snapshotهای محلی در منوی سند؛ P10.01. در `MoreViewActions` اکشن فقط‌خواندنی برای سند اضافه شد؛ `DocumentService` metadata موجود را می‌خواند و dialog حداکثر پنج timestamp تازه‌تر را با قالب تاریخ/ساعت کاربر نشان می‌دهد. خطا، حالت خالی و محدودیت local-only/نبود restore به فارسی و انگلیسی ترجمه شده‌اند. هیچ snapshot داده‌ای نوشته یا بازنشانی نمی‌شود؛ `git diff --check` و parse JSON ترجمه‌ها انجام شد؛ تست، analyze و build طبق صف اجرا نشدند. گام بعد: preview و diff فقط پس از طراحی restore غیرمخرب و بررسی backend/Cloud.
- ۱ دسامبر — feat: انتخاب روز شروع هفته در Calendar؛ P12.03 محلی/P04 Calendar. تنظیم دسکتاپ و موبایل اکنون هفت روز locale را پشتیبانی می‌کند، مقدار ذخیره‌شدهٔ ۰–۶ در renderer رعایت می‌شود و سربرگ با نام کوتاه روزها بر اساس locale ساخته می‌شود؛ پیش‌فرض قبلی حفظ شد. فایل‌ها: `calendar_page.dart`, `calendar_layout_setting.dart`, `database_view_layout.dart`. تست/analyze/build و QA انجام نشده؛ تقویم مستقل، OAuth، timezone/DST و sync همچنان بازند.

- ۱ دسامبر — feat: فعال‌سازی صفحه‌کلید ردیف کارت؛ P04.01. RowCardContainer در List و سایر نماهای استفاده‌کننده با Tab فوکوس و با Enter/Space فعال می‌شود؛ callback کلیک و Shift حفظ شده‌اند. آزمون ویجت افزوده شده ولی تست، analyze، build و QA اجرا نشده‌اند؛ رفتار فوکوس در RTL و کنترل‌های توکار همچنان نیازمند بررسی است.

- ۱ دسامبر — feat: مرتب‌سازی دستی بخش‌های دونات و برچسب درصد تطبیقی؛ P04.04. ترتیب برای نمودار یا کارت Dashboard جداگانه ذخیره می‌شود؛ برچسب‌ها برای جلوگیری از هم‌پوشانی با هندسه و اندازهٔ متن تطبیق داده می‌شوند. تست‌های helper و metadata افزوده شدند؛ تست، analyze، build و QA اجرا نشده‌اند.
- ۱ دسامبر — feat: اتصال Flutter Gallery/List به summary/page گروه؛ P04.01. `DatabaseController` فقط برای این دو view از summary و برای Board/مصرف‌کننده‌های قدیمی از `GetGroups` کامل استفاده می‌کند. `GalleryPage` صفحه‌های ۲۴تایی را با revision/token درخواست می‌خواند، پاسخ stale را رد می‌کند و اعلان گروه را به invalidation و reload صفحهٔ اول وصل می‌کند؛ اعلان ساختار گروه summary را تازه می‌کند. متن خطا و retry ترجمه شد. فایل‌ها: `database_controller.dart`, `database_view_service.dart`, `gallery_page.dart`, `fa.json`, `en-US.json`, `database-view-pagination-contract.fa.md`. `DatabasePB.rows` و cache Grid و محاسبهٔ داخلی Rust هنوز کامل‌اند؛ صفحه‌بندی storage پیاده نشده است. تست/analyze/build/Cloud طبق ترتیب plan اجرا نشدند. ارسال پیام به چت List و گزارش به چت اصلی هر دو با خطای transport `HTTP request failed: error sending request for url (http://127.0.0.1:33023/mcp)` ناموفق بود؛ worktree جداگانهٔ List فقط‌خواندنی بررسی شد و فایل‌های تنظیمات آن دست‌نخورده ماندند. push انجام نشد. گام بعد: تست پس از پایان کدنویسی، تولید/تأیید wrapperهای Dart و QA واقعی.

- ۱ دسامبر — fix: یکپارچه‌سازی و حفاظت metadata محاسباتی؛ P05. خوانندگان Dashboard، Feed و Rollup از parser مشترک و نسخه استفاده می‌کنند؛ metadata نامعتبر یا نسخهٔ ناشناخته با map خالی بازنویسی نمی‌شود. تست واحد افزوده شد؛ تست، analyze، build و QA اجرا نشده‌اند و مهاجرت native همچنان باز است.

- ۱ دسامبر — feat: مدل محلی Location؛ P07. یک value object با نشانی اختیاری و مختصات جفت‌شده، اعتبارسنجی بازه و JSON اضافه شد. فیلد بومی، persistence و Map provider هنوز وجود ندارند؛ تست/analyze/build اجرا نشده‌اند.

- ۱ دسامبر — fix: جای‌گذاری راست‌به‌چپ action کارت List؛ P04.01. از هندسهٔ جهت‌دار استفاده شد و تست ویجت افزوده شد؛ تست، analyze، build و QA اجرا نشده‌اند.

- ۱ دسامبر — feat: انتخاب رنگ آغازگر پالت دونات؛ P04.04. انتخاب از رنگ‌های معنایی پوسته در metadata نمودار یا کارت Dashboard ذخیره می‌شود؛ تست واحد اضافه شد ولی تست/analyze/build و QA اجرا نشده‌اند.

- ۱ دسامبر — fix: انتشار امن تغییر Group by؛ P04.01. ارسال summary و اعلان گروه در مسیر گروه‌بندی بازبینی شد؛ Flutter از صفحه‌های ۲۴تایی استفاده می‌کند ولی DatabasePB/Grid و محاسبه Rust هنوز همه ردیف‌ها را می‌گیرند. تست/analyze/build و QA هم‌زمانی و مجوز اجرا نشده‌اند.

- ۱ دسامبر — refactor: مدل typed برای metadata محاسباتی Formula/Rollup؛ P05. ساختارهای metadata در Flutter نوع‌دار و اعتبارسنجی می‌شوند؛ هیچ migration داده یا تغییر type بومی Collab انجام نشده است. تست واحد افزوده شد؛ تست، analyze، build و QA اجرا نشده‌اند و قرارداد بومی و rollback همچنان باز است.

- ۱ دسامبر — fix: تازه‌سازی فهرست رویداد روز موبایل؛ P04 Calendar. فهرست پس از ویرایش همان‌روز به اعلان مرتبط پاسخ می‌دهد. تست/analyze/build و QA اجرا نشده‌اند.
- ۲ دسامبر — feat: زنجیرهٔ action بلوک دکمهٔ قالب؛ P06.02. `template_button_block_component.dart` اکنون تا ۸ action مرتب را در attributeهای بلوک ذخیره/ویرایش می‌کند؛ actionها تنظیم property موجود ردیف (RichText/Number/Checkbox/URL)، درج Markdown و ساخت صفحهٔ زیرمجموعه‌اند. RowDocument اکنون databaseViewId/rowId و `DatabaseController` را به editor می‌رساند؛ هر mutation قفل و مجوز هدف را دوباره می‌سنجد و Formula/Rollup، backing fieldهای RichText و metadata محاسباتی ناخوانا را fail-closed رد می‌کند. ترتیب actionها در UI بالا/پایین می‌رود؛ شکست بعد از مرحلهٔ موفق پیام partial می‌دهد، چون چند mutation تراکنشی نیستند. attributeهای legacy حفظ و خوانده می‌شوند؛ کلاینت قدیمی ممکن است فقط action اول را اجرا کند. FieldType بومی Button ایجاد نشده: pin `collab-database@4dfccef` مقدارهای ۰..۱۴ را دارد و ناشناخته‌ها را به RichText تبدیل می‌کند. فایل‌ها: `template_button_block_component.dart`, `row_document.dart`, `row_detail.dart`, `fa.json`, `en-US.json` و plan/roadmap/gap/CSV. `git diff --check` و parse JSON/برابری کلیدهای locale بررسی شدند؛ تست، analyze و build اجرا نشدند. گام بعد: گسترش قرارداد additive FieldType و codec در AppFlowy-Collab، facade Rust و Flutter؛ تا پشتیبانی سرور و mixed-client اثبات نشود native Button/Cloud پشتیبانی‌شده اعلام نشود.
- ۱ دسامبر — fix: منبع یگانهٔ رویدادهای Calendar و lifecycle صفحهٔ روز؛ P04.01/P04.03 و زیرگام محلی P12.03. `CalendarBloc.allEvents` رویدادهای null/hidden را فیلتر، ID را upsert و snapshot را با تغییرهای تاییدشدهٔ delete/clear/move merge می‌کند؛ `EventController` دسکتاپ از همین state بازسازی می‌شود. route موبایل با dispose شدن CalendarPage یا DatabaseController غیرفعال می‌شود، selection مستقل دارد، metadata visibility را زنده می‌خواند و create/move/delete/duplicate را با access/lock تازه guard می‌کند. ساخت تاریخ سلول در `calendarGridCellDate` انجام می‌شود. تست‌های واحد در `calendar_regression_test.dart` اضافه شدند؛ اجرا، analyze و build به QA یکپارچه موکول‌اند.
- ۱ دسامبر — feat: مدل محلی Location؛ P07.01. `domain/location.dart` یک value object immutable از address اختیاری و lat/lon جفت‌شده دارد؛ `tryCreate` حدود ±۹۰/±۱۸۰ و عدد finite را enforce می‌کند و `fromJson`/`toJson` round-trip محلی دارد. parser URL نقشه برای اعتبارسنجی مختصات از این مدل استفاده می‌کند. تست‌های `location_test.dart` برای address/coordinates، round-trip، ورودی ناقص و مقادیر خارج از دامنه افزوده شده‌اند؛ تست/analyze/build اجرا نشده و به QA گروهی موکول است. مدل هنوز قرارداد persistence یا property دیتابیس نیست و هیچ provider/network اضافه نمی‌کند؛ `git diff --check` بررسی شد.
- ۱ دسامبر — feat: استخراج Location تایپ‌شده از لینک نقشه؛ P07.01. `parseMapUrlLocation` علاوه بر status، برای Google Maps query/path، OSM و `geo:` مختصات صریح را به `Location` تبدیل می‌کند؛ لینک آدرس‌محور و host پشتیبانی‌نشده `notCoordinateUrl` و مختصات خارج از دامنه `invalid` می‌مانند. API status قبلی برای URLCell حفظ شد. تست parser برای مقدار Location و نبود آن در ورودی آدرس‌محور گسترش یافت؛ تست/analyze/build طبق صف گروهی اجرا نشده‌اند. مدل همچنان client-only است و FieldType، persistence یا provider ندارد؛ `git diff --check` بررسی شد.
- ۱ دسامبر — fix: مدیریت UTF-8 نامعتبر در پیوند نقشه؛ P07. parser پارامترهای Google Maps/OSM را در برابر FormatException محافظت می‌کند و URL نامعتبر را به‌عنوان invalid برمی‌گرداند؛ ورودی host ناشناخته تغییر نمی‌کند. تست regression افزوده شد؛ تست، analyze و build به علت نبود Flutter/Dart و ترتیب QA اجرا نشده‌اند. مدل Location هنوز client-only است.
- ۱ دسامبر — fix: جلوگیری از درج پیوند بلوک به صفحهٔ غیرقابل‌خواندن؛ P03.04/P09.01. `RustPageAccessLevelRepositoryImpl.canReadPage` ابتدا حضور مقصد در viewهای workspace فعال را می‌سنجد؛ سپس فقط local user/workspace، creator، عضو workspace در صفحهٔ public یا کاربری با share entry صریح را می‌پذیرد؛ خطا و نبود اشتراک رد می‌شوند. fallback `readOnly` در `getAccessLevel` برای اثبات عضویت کافی نیست. `paste_from_block_link.dart` دیگر موفقیت `getView` را به‌تنهایی مجوز نمی‌داند و همان workspace را حفظ می‌کند. این guard فقط جلوی درج mention را می‌گیرد و جای authorization سرور برای بازخوانی سند نیست؛ قرارداد synced-block و انتشار بین اسناد وجود ندارد. تست/analyze/build/Cloud/QA اجرا نشده‌اند.
- ۱ دسامبر — feat: پیش‌نمایش محدود و فقط‌خواندنی snapshot محلی؛ P10.01. event جدید هر دو شناسهٔ سند و snapshot را می‌گیرد، پیش از خواندن و پس از decode بازبودن سند را کنترل می‌کند و `object_id` را دوباره تطبیق می‌دهد. اندازهٔ BLOB با SQL جفت‌شده به شناسه‌ها پیش از بارگیری سنجیده می‌شود؛ decode با Collab/Document موجود در Rust و روی `spawn_blocking` است. پاسخ فقط متن delta با سقف ۸ MiB ورودی، ۲۵۶ KiB برای delta هر بلوک، ۱۲۰ بلوک، ۵۱۲ عملیات برای هر بلوک و ۶۰۰۰ نویسه است؛ snapshot بزرگ‌تر پیش‌نمایش‌پذیر اعلام نمی‌شود. رابط با برچسب‌های فارسی/انگلیسی به‌صراحت متن ساده/محدود و نبود restore را می‌گوید؛ هیچ دادهٔ snapshot تغییر نمی‌کند. تست، analyze، build و Cloud عمداً در صف باقی‌اند؛ `rustfmt` و `dart` در محیط موجود نیستند، `git diff --check` و parse JSON انجام شدند. محدودیت: قالب‌بندی، رسانه، diff/restore، retention قابل‌تنظیم، codegen و QA runtime/مجوز هنوز تأیید نشده‌اند.
- ۱ دسامبر — fix: رفع خطای E0689 در بیلد macOS؛ P10.01. گزارش `build-79378dcc9f26-20261201-142220.log` در `flowy-document/src/manager.rs:682` ابهام نوع `written_chars.saturating_add` را نشان داد. `written_chars` و `block_chars` صریحاً `usize` شدند و تست محدودیت ۶۰۰۰ نویسه با متن Unicode اضافه شد. تست `cargo test -p flowy-document --lib --features dart manager::snapshot_preview_tests::truncates_preview_at_unicode_character_limit -- --exact` یک از یک موفق شد. `cargo fmt --check -p flowy-document` به‌خاطر شش اختلاف قالب‌بندی از قبل موجود در همان فایل رد شد؛ build Release اصلاحی pending و P10.01/QA باز می‌مانند.
- ۱ دسامبر — fix: اصلاح syntax در Timeline پس از عبور Rust؛ P04.01. build commit `200cca8f5b0a` در codegen روی `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/timeline_page.dart:1631` با `Expected to find )` متوقف شد. ویرگول بعد از `removeKeys` برداشته شد؛ parser با `dart format --output=none` روی ۱۱۸ فایل Dart تغییرکرده بدون خطای نحوی پاس شد و هیچ formatting روی فایل‌ها نوشته نشد. گام بعد: push عادی و تکرار Release macOS؛ QA نماها باز است.
- ۱ دسامبر — feat: semantics ردیف List در موبایل؛ P04.01. MobileRowCardTapTarget به tap callback موجود نقش button و action screen reader می‌دهد و pointer tap حفظ می‌شود. فایل‌ها: card.dart، mobile_row_card_tap_target.dart و row_card_keyboard_activation_test.dart؛ تست role/action و لمس اضافه شد اما اجرا نشده است. analyze/build و Cloud طبق صف QA اجرا نشدند. هیچ ترجمهٔ تازه، رنگ hardcode، تغییر دسترسی/داده یا تغییر صفحه‌بندی/Chart نیست. گام بعد: اجرای تست و QA VoiceOver/TalkBack؛ native List و visibility مستقل گروه همچنان بازند.
- ۱ دسامبر — fix: ترجمهٔ تنظیمات میانبرها؛ P01.08/P03.01، CSV data rows ۱۵۷ (Keyboard shortcuts) و ۱۱۶ (Equation block). این worktree پس از بررسی `origin/main` تازه ساخته شد؛ ref در جریان کار از `5cefb8f` به `7e684e54` و سپس `ae9da52` پیش رفت و branch روی `ae9da52` rebase شد (`5cefb8f` جدّ آن است). ۹۶ کلید `settings.shortcutsPage.*` موجود در en-US ترجمه شد و جست‌وجوی چندخطی هر ۹۶ ارجاع Dart را تأیید کرد؛ سه interpolation با FSI/PDI از متن RTL جدا شدند. مقایسهٔ قبل از تغییر نشان داد ۲۸۷ کلید از بسته‌های قبلی در main مقدار یکسان دارند؛ WIP قدیمی حفظ شد و فقط همین زیرشاخهٔ غایب منتقل شد. JSON و تطبیق ساختاری/placeholderها موفق، `git diff --check` پاک. تست، build، Cloud و QA بصری/صفحه‌کلید اجرا نشدند و طبق صف پروژه بازند؛ push/merge انجام نشد. گام بعد: ترجمه‌های کم‌پوشش محلی با call site و سپس audit سبک Notion در RTL.
- ۱ دسامبر — fix: audit RTL سوییچر Workspace؛ P01.08/P02.01، CSV data row 324. overlay آیکون پیشرو و اقدام انتهایی به `PositionedDirectional` و فاصلهٔ اقدام به `EdgeInsetsDirectional` تغییر کرد تا با ترتیب جهت‌دار دکمه هم‌راستا باشد. تست، build و QA اجرا نشده‌اند و طبق صف پروژه باقی می‌مانند.

- ۱ دسامبر — fix: هم‌نسل‌کردن summary و محدودکردن درخواست صفحهٔ Gallery/List؛ P04.01. `DatabaseController._loadGroups` دیگر summary بدون generation نمی‌فرستد؛ `GalleryPage` initial/refresh را با `RequestGeneration` می‌خواند و پاسخ موفق، خطای نتیجه و exception دیررس را پس از نسل جدید نادیده می‌گیرد. scheduler چهار درخواست صفحهٔ گروه را هم‌زمان اجرا می‌کند. selection با حذف واقعی پاک می‌شود و ID درج‌شدهٔ مجدد برای جابه‌جایی حذف محسوب نمی‌شود؛ union گروه/cache برای prune انتخاب حذف شد. تست‌های gate و انتخاب افزوده شدند؛ هیچ تست، analyze یا build اجرا نشده و طبق صف پس از پایان کدنویسی P04 اجرا می‌شود. `DatabasePB.rows` و `RowCache` همچنان eager هستند. Cloud در صف پایانی باقی است. گام بعد: تولید binding/اجرای تست یکپارچهٔ Rust-Dart و QA با اعلان هم‌زمان، مجوز، قفل و Sync.
- ۱ دسامبر — fix/analysis: fail-closed خواندن Formula/Rollup و آماده‌سازی قرارداد migration؛ P05.01/02، ردیف‌های `Formula` و `Rollup` کاتالوگ (در این CSV شناسهٔ عددی مستقل ندارند؛ خطوط ۱۳۲ و ۲۵۴ هستند). metadata خراب/نسخه ناشناخته دیگر با map خالی به RichText قابل‌ویرایش fall-through نمی‌کند: `DatabaseController` همان view را محافظه‌کارانه قفل متنی می‌کند و `TextCellBloc` ذخیرهٔ مستقیم را رد می‌کند؛ Grid، row detail، custom text skin و Card/Gallery همین guard را می‌گیرند. `ComputedFieldMigrationPlan` فقط‌خواندنی، complete view-ID set، تعارض Formula/Rollup، حفظ گزینه‌های ناشناخته Rollup و رشتهٔ دقیق `ViewPB.extra` برای rollback metadata را بررسی می‌کند؛ هیچ field type یا cell data تبدیل/حذف نمی‌شود و snapshot metadata rollback دادهٔ سلول نیست. فایل‌ها: `computed_field_metadata.dart`, `database_controller.dart`, `editable_cell_builder.dart`, `editable_cell_skeleton/text.dart`, `text_cell_bloc.dart`, چهار text skin و چهار custom/card skin، `card_cell_builder.dart`, `text_card_cell.dart`, تست‌های `computed_field_metadata_test.dart`, `computed_field_migration_plan_test.dart`, `text_cell_bloc_test.dart`، این plan، roadmap و ردیف‌های `Formula`/`Rollup` در CSV. تست/analyze/build اجرا نشدند؛ طبق ترتیب plan به QA گروهی موکول‌اند و Dart/Flutter/Cargo در PATH نیستند. `git diff --check` اجرا شد و پاک بود. blocker native: `FieldType` محلی ۰..۱۴ و `collab-database` pin روی `4dfccef`؛ بدون تغییر هماهنگ Collab، کلاینت قدیمی و مسیر type-option/cell/query هیچ migration فعالی مجاز نیست. گام بعد: قرارداد مشترک Collab و آزمون round-trip/rollback با حفظ `field_id` و RichText data، سپس QA گروهی؛ Cloud در صف پایانی.
- ۱ دسامبر — fix: حذف payload حساس از logهای انتخابی AI بر مبنای `9355f7a`؛ P13. `flowy-ai` در completion، chat، جست‌وجوی embedding و تولید سؤال مرتبط دیگر متن prompt/پاسخ/context/query را در نقاط ممیزی‌شده log نمی‌کند؛ Flutter نیز progress، نام فایل و JSON خطای follow-up را در همان مسیرها log نمی‌کند. رویدادها و بعضی شمارش‌ها و کد خطا حفظ شده‌اند. بررسی جامع سایر خطاها و سطوح logging و log capture/runtime باز است؛ log قبلی حذف نشده. `git diff --check` و بازبینی ایستا انجام شد؛ تست، analyze، build و Cloud طبق برنامه اجرا نشده‌اند. شواهد و فایل‌های کامل در `notion-p11-p13-audit.fa.md`.

- ۱ دسامبر — docs: قرارداد پیشنهادی append AI بر مبنای `b257e4a` در `doc/notion-ai-append-contract.fa.md`: request/response و تفاوت ثبت محلی/مرجع، conflict/uncertain، idempotency و lease/cleanup و گیت‌های هم‌زمانی. این API پیاده‌سازی نشده؛ UI و مسیر فعلی بدون تغییر و P13 باز است. `git diff --check` و بازبینی کد انجام شد؛ تست، analyze، build و Cloud طبق برنامه اجرا نشده‌اند.

- ۱ دسامبر — feat: پیش‌نمایش متن فشردهٔ ردیف List؛ P04.01، پایهٔ `80dfcbe`. از `RowDocumentPreview` برای excerpt فقط‌خواندنی تا ۲۴۰ نویسه و حداکثر دو خط استفاده می‌شود؛ خروجی پس از عنوان و پیش از propertyها می‌آید. دسترسی view و سند با `canReadPage` fail-closed کنترل می‌شود؛ وضعیت‌های loading/empty/no-text/unavailable در fa/en ترجمه دارند. Text style و رنگ از theme و فاصله از `AppFlowyTheme.spacing.xs` می‌آیند؛ alignment/padding جهت‌دار است، بدون رنگ ثابت. هیچ تنظیم Gallery/List، metadata، storage، schema یا enum تغییر نکرد. فایل‌ها: `row_document_preview.dart`, `card.dart`, `mobile_card_content.dart`, `gallery_page.dart`, `fa.json`, `en-US.json` و اسناد P04. تست/build اجرا نشدند طبق درخواست؛ `git diff --check` تنها gate است. گام بعد: QA نمایش متن بلند/خالی/بارگیری، permission revoke، RTL/LTR، light/dark و screen reader؛ native List، preview رسانه/بلوک و storage paging بازند.
- ۱ دسامبر — P04.01 / storage-row pagination audit روی `80dfcbe`: `GetDatabase` همهٔ RowOrderها را به `DatabasePB.rows` می‌فرستد؛ مسیر >۵۰ ردیف async همه را batch ده‌تایی hydrate و سپس filter/sort می‌کند. `GridEvent.loadMoreRows` فقط `visibleRows + 25` است. `GetAllRows=177` full snapshot گزارش می‌ماند؛ 116/117 page گروه‌اند و GroupController هنوز همهٔ rowها را می‌سازد. eventهای sparse-safe نداریم: `RowsChangePB` index درج، visibility change و reorder تمام/تک، RowList dense را mutate می‌کنند. API cursor/versioned snapshot و revision سازگار با query و row cache صفحه‌ای هنوز موجود نیست؛ تغییر `DatabasePB.rows` یا استفاده از offset به‌تنهایی داده را ناقص/بی‌ترتیب می‌کند. قرارداد API، stale/event/selection و کوچک‌ترین slice (Grid بدون filter/sort/group با fallback legacy) در `doc/database-view-pagination-contract.fa.md` ثبت شد. تست‌ها deferred هستند و بنا به درخواست اجرا نشدند؛ گام بعد بررسی API در Collab rev `4dfccef` و ساخت ViewRowsSnapshot Rust + binding/event جدید است. Cloud همچنان طبق صف پایانی.
- ۱ دسامبر — fix: گزارش درست DB ازبین‌رفته در helper ذخیره و ممیزی API append؛ P13. `collab_builder.rs` دیگر هنگام ارتقان ناموفق weak DB مقدار Ok برنمی‌گرداند؛ دو caller فعلی خطا را log و ادامه می‌دهند و مسیر append از این helper تأیید persistence نمی‌گیرد. event موجود، `InsertText`، fallback prev ناموجود، ownership و API لازم در `doc/notion-ai-append-contract.fa.md` با revision دقیق ثبت شدند. UI و retry تغییر نکردند؛ atomic append و lease و dedupe و مجوز backend و QA بازند. `git diff --check` و بازبینی ایستا؛ تست/analyze/build/Cloud طبق درخواست اجرا نشده‌اند.

- ۱ دسامبر — audit/fix: پوشش مصرف‌کننده‌های RichText محاسباتی؛ P05. بررسی روی مبنای `ee6f4a15387a` نشان داد `OpenRowPageButton` یک `TextCellBloc` مستقیم می‌ساخت؛ اکنون همان `shouldProtectRichTextField(fieldId)` را به آن می‌دهد. رفتار خواندن و عنوان ثابت فعلی عوض نشده و خود دکمه خروجی فرمول را محاسبه نمی‌کند. Feed reference preview و Dashboard/Rollup source parser را به‌کار می‌برند و در metadata ناخوانا خروجی را پنهان می‌کنند. شکاف دقیق Chart مستقل در همین فایل ثبت شد و برای پرهیز از تداخل با موضوع فعال Chart تغییر UI انجام نشد. فایل کد: `mobile/presentation/database/card/card_detail/widgets/row_page_button.dart`; `git diff --check` پاک؛ تست، analyze و build به دستور کاربر اجرا نشدند. گام بعد: هماهنگی و اصلاح `_filterFields` در شاخهٔ Chart، سپس QA.

- ۲ دسامبر — P08.01: هنگام شکست یکی از پاسخ‌های چندفیلدی، rollback موفق ردیف اکنون فایل‌های stagedشدهٔ Cloud/Local را best-effort پاک می‌کند؛ شکست پاک‌سازی پیام fa/en دارد. اگر rollback ردیف شکست بخورد، ارسال دوباره در همان فرم غیرفعال می‌شود تا پاسخ تکراری ناخواسته ساخته نشود. بررسی ایستا و `git diff --check` انجام شد؛ تست/build/codegen/Cloud اجرا نشدند؛ QA مسیر شکست و cleanup باز است.
- ۲ دسامبر — P08.01: خطای/پاسخ خالی `createRow` دیگر امکان submit فوری دوباره در همان dialog را نمی‌دهد و پیام fa/en می‌گوید ردیف ممکن است ساخته شده باشد. مسیر Rust ابتدا `create_row_in_view` را اجرا و سپس `get_row_detail` را می‌خواند؛ اگر خواندن row detail تهی شود handler خطا می‌دهد، بنابراین نتیجهٔ عملیات برای UI مبهم است. idempotency سراسری برای retry پس از بستن/بازکردن یا روی دستگاه دیگر به قرارداد/backend نیاز دارد و باز است. تست/build/codegen اجرا نشدند؛ `git diff --check` و ترجمه‌ها بررسی شدند.
- ۲ دسامبر — feat: اجرای دستی Agent محلی با حساب API خود کاربر؛ P13.02 (partial، بدون تأیید runtime). عامل‌های نام‌دار با instructions/model و یک remote MCP در تنظیمات محلی هر workspace ذخیره می‌شوند؛ OpenAI API key و MCP OAuth token فقط در پنجرهٔ اجرا در حافظه‌اند و در preferences/log/cloud ثبت نمی‌شوند. Responses API از دستگاه کاربر فراخوانی می‌شود؛ MCP با URL عمومی HTTPS، allowlist و `require_approval: always` اجرا می‌شود و هر درخواست ابزار تأیید جداگانه دارد. ارسال prompt و دستور عامل لازم است؛ متن فقط از صفحهٔ فعلی و پس از opt-in و مجوز خواندن با سقف ۳۰هزار نویسه ارسال می‌شود. پیش‌نمایش پاسخ پیش از درج اجباری است. API key به‌صورت پایدار ذخیره نمی‌شود، پس هر پنجرهٔ جدید به ورود دوباره نیاز دارد؛ نسخهٔ وب غیرفعال است. خطای شبکه/۵xx نامشخص را retry نمی‌کند؛ درج با helper فعلی `accepted` را فقط readback در سند باز می‌داند، نه durability/sync و append اتمیک. فایل‌ها: `local_agent_runtime.dart`, `local_agent_runner_dialog.dart`, `local_agent_item.dart`, `slash_menu_items_builder.dart`, ترجمه‌های fa/en و اسناد Agent/P11/P13/CSV. `git diff --check` و parse JSON پس از پایان کار؛ تست، analyze، build، Cloud و QA انجام نشده‌اند. Custom Agents، Automations و history مشترک/کامل Agent همچنان بازند.
- ۲ دسامبر — feat: چرخهٔ اجرای محلی Agent؛ P13.02 (partial). لغو HTTP و وضعیت نامشخص پس از آغاز درخواست حفظ شدند. history محلی حداکثر ۱۰۰ اجرا/workspace، ۲۰ اجرا/agent و ۲۰٬۰۰۰ نویسه خروجی دارد؛ preview پاسخ در صفحه‌های ۵٬۰۰۰ نویسه‌ای است و پاسخ کوتاه‌شده قابل درج نیست. UI حذف اجرای انتخابی را با زوج workspace/agent/run ID و پاک‌کردن همهٔ اجراهای عامل انتخاب‌شده را با تأیید فراهم می‌کند؛ append/delete در صف نوشتن per-workspace اجرا می‌شوند. storage شامل version، run ID، agent ID، status، timestamp، output و نشانگر کوتاه‌شدن است؛ task، متن سند، دستور عامل، API/MCP secret، tool args و پاسخ خام جداگانه ذخیره نمی‌شوند؛ تطبیق دقیق ورودی و credential از output پیش از ذخیره جایگزین می‌شود. Retry خودکار نیست: ورودی موقت همان dialog را آماده می‌کند و اگر در حافظه نباشد task قبلی را پاک می‌کند. تعریف عامل/secret همچنان local per device است و history با Cloud/دستگاه دیگر sync نمی‌شود. fa/en، theme colors/spacing، RTL/LTR directionality و متن تأیید حذف اضافه شدند. فایل‌ها: `local_agent_runtime.dart`, `local_agent_runner_dialog.dart`, `en-US.json`, `fa.json`, قرارداد runtime، ممیزی P11/P13، roadmap، gap register، inventory و همین plan. `git diff --check` پاک بود؛ JSONهای fa/en معتبرند، ۱۰۷ کلید `agentRunner` و placeholderها یکسان‌اند و CSV دقیقاً ۳۲۶ ردیف قابلیت دارد. تست، analyze، build، codegen، API و UI QA اجرا نشدند. Shared/cloud history، scheduling/trigger/background، API برای نتیجهٔ cancellation، retry/idempotency سراسری، multi-agent، secret vault و backend ACL بازند؛ هیچ ادعای parity کامل نیست.
- ۲ دسامبر — feat: action ویرایش AI بازبینی‌شده؛ P13.03 (local partial). toolbar انتخاب متن desktop/mobile و منوی slash برای cursor insertion به `LocalAgentEditDialog` وصل شدند. این گام ادامهٔ action را از یک بلوک به انتخاب پیوستهٔ چند بلوک متنی، حداکثر ۶۴ بلوک/۲۵۶ run، گسترش می‌دهد. selection چند-run/multi-block با JSON دارای تعداد و ترتیب ثابت بازمی‌گردد؛ preview ظاهر قالب‌بندی/پیوند را نشان می‌دهد و یک transaction run attributes را حفظ می‌کند. context محدود به selection است؛ opt-in فقط متن کامل همان بلوک‌های انتخاب‌شده را اضافه می‌کند. ساختار ناسازگار، format ناشناخته، و selection stale fail-closed رد می‌شوند. دسترسی و snapshot پیش از ارسال و apply بازبینی می‌شوند؛ اعمال یک `EditorState.apply` undoable است. task/document/key/response و URL لینک در history/log این مسیر ذخیره یا برای formatting به مدل فرستاده نمی‌شوند. fa/en، RTL و design tokens مصرف می‌شوند. برای این گام `git diff --check`، JSON parse، کلید/placeholder، بررسی ایستای ارجاع‌های ترجمه و parse/شمارش CSV انجام شد؛ تست/analyze/build/API/UI QA اجرا نشدند. web، retry خودکار، trigger/schedule، shared Agent/history و persistence/atomicity سمت server بازند.
- ۲ دسامبر — fix: fail-closed انتخاب فیلدهای Chart؛ P04.04/P05.02. `ChartPage._filterFields` فیلد محاسباتی شناخته‌شده و RichText محافظت‌شده از سوی `DatabaseController.shouldProtectRichTextField` را از گزینه‌های group/filter حذف می‌کند؛ تنظیمات view/card، دادهٔ زنده، خواندن و مجوز منبع تغییر نکردند. فایل‌ها: `frontend/appflowy_flutter/lib/plugins/database/grid/presentation/chart_page.dart`, `frontend/appflowy_flutter/lib/plugins/database/domain/chart_field_eligibility.dart`, plan، roadmap، gap register و CSV ردیف Chart. تست رگرسیون اختصاصی Chart در این تغییر افزوده نشد؛ تست، analyze، build و Cloud در این تغییر اجرا نشدند؛ `git diff --check` پاک بود. گام بعد: اجرای تست و QA مصرف‌کننده‌های P05 در صف گروهی.
- ۲ دسامبر — feat: رنگ دستی دسته‌های Donut؛ P04.04، ردیف‌های کاتالوگ Chart axes and colors و Donut charts. انتخاب automatic/primary/secondary/tertiary از swatch هر دسته با AFMenu و هدف لمسی ۴۴، کلیدهای fa/en و رنگ‌های semantic پوسته در دسترس است؛ override با هویت فیلد و دسته در ChartViewSettings ذخیره می‌شود و در کارت Dashboard همان تنظیمات مستقل را مصرف می‌کند. فایل‌ها: `chart_donut_category_colors.dart`, `database_view_kind.dart`, `chart_page.dart`, `en-US.json`, `fa.json`، plan، roadmap، gap register و CSV. تست/build اجرا نشدند؛ `git diff --check` تنها بررسی برنامه‌ریزی‌شده است. گام بعد: فیلترهای تو‌در‌تو و محور تاریخ پیوسته را اولویت‌بندی کن؛ P04.04 باز است.
- بازبینی همین slice: تمام برچسب‌های قابل‌مشاهدهٔ `ChartPage` و `DashboardPage` و پنجرهٔ ردیف‌های منبع کلید fa/en دارند؛ پنجره‌های تنظیمات و ردیف در عرض کم محدود می‌شوند. تست/build اجرا نشدند؛ QA روشن/تیره و RTL/LTR همچنان باز است.
- ۲ دسامبر — feat: رنگ سری‌های Bar/Line؛ P04.04 و CSV ردیف‌های Chart axes and colors، Chart view و Dashboard widgets. swatch legend رنگ معنایی هر سری را انتخاب می‌کند؛ برای Bar تک‌سری میله‌ها یک‌رنگ می‌شوند و در Bar/Line چندسری هر سری مستقل رنگ می‌گیرد. مقدار automatic رفتار palette قبلی را حفظ می‌کند. metadata `series_colors` بر اساس ID ویژگی (یا شمارش ردیف) در view/card ذخیره می‌شود؛ guard ویرایش، منبع/مجوز و محاسبات تغییر نکردند. ترجمه fa/en، AFMenu، token پوسته و هدف لمسی ۴۴ رعایت شده‌اند. تست/build اجرا نشدند؛ `git diff --check` تنها بررسی برنامه‌ریزی‌شده است. گام بعد: محورهای چندگانه یا فیلترهای تودرتو؛ P04.04 باز است.
- ۲ دسامبر — feat: بازهٔ روزمحور Bar/Line؛ P04.04 و CSV ردیف‌های Chart axes and colors، Chart view، Line charts و Stacked and grouped charts. وقتی group field از نوع DateTime باشد، دو انتخاب بومی locale برای start/end در تنظیمات نمودار می‌آیند؛ fa جلالی/RTL و en میلادی/LTR است. مقدارهای ISO date در `ChartViewSettings` برای view و metadata مستقل کارت Dashboard ذخیره می‌شوند؛ reset هر دو کلید را حذف می‌کند. parse نامعتبر/وارونه، نمودار را fail-closed می‌کند؛ پیام مشخص و reset-only به کاربر اجازهٔ پاک‌کردن بازهٔ خراب را می‌دهد. ردیف‌ها قبل از aggregation/cumulative برش می‌خورند؛ ماه/سال‌های مرزی به روز انتخابی clip می‌شوند و نبود ردیف در بازه همان empty state واقعی است. سقف رسم ۲۰۰ bucket باقی است. ترجمه‌های منبع و runtime fa/en همگام شدند. `git diff --check`، JSON parse و بررسی ایستای CSV انجام می‌شوند؛ تست/analyze/build/codegen اجرا نمی‌شوند. QA تقویم و مرزهای DST، RTL/LTR، Dashboard و serialization runtime باز است؛ قرارداد/API backend لازم نیست چون خواندن محلی Chart استفاده می‌شود.
- ۲ دسامبر — feat: HEX/RGB دلخواه برای سری‌های Bar/Line؛ P04.04 و CSV ردیف‌های Chart axes and colors، Chart view، Line charts و Stacked and grouped charts. AFPopover/AFMenu رنگ‌های semantic قبلی را نگه می‌دارد و dialog بومی مقدار `#RGB`، `#RRGGBB`، `rgb(R,G,B)` یا سه کانال ۰..۲۵۵ را validate می‌کند؛ خروجی opaque canonical در `series_custom_colors` و per-view/per-card ذخیره می‌شود و `series_colors` قدیمی به‌عنوان fallback حفظ می‌شود. انتخاب Automatic override سفارشی و semantic همان سری را حذف می‌کند. در Bar، color-by-value precedence شدت را دارد و رنگ انتخاب‌شده hue پایه می‌ماند؛ grouped/stacked و Line همان رنگ series را از painter مصرف می‌کنند. فایل‌ها: `chart_series_colors.dart`, `database_view_kind.dart`, `chart_page.dart`, ترجمه‌های fa/en در source/runtime، plan، roadmap، gap register و CSV. ترجمه‌های fa/en افزوده و همسان شدند؛ `git diff --check`، JSON parse/کلیدها و شمارش/ستون‌های CSV انجام می‌شوند. تست/analyze/build/codegen اجرا نمی‌شوند؛ alpha/RGBA، QA رنگ/contrast و RTL/LTR/light/dark بازند.
- ۲ دسامبر — feat: query محلی Formula/Rollup در Grid بدون گروه؛ P05.03. `GetAllRawRows=179` خروجی typed تمام سلول‌ها را بدون فیلتر/مرتب‌سازی native و یک fingerprint برمی‌گرداند؛ Rust `GetAllRows=177` اکنون نیز در event registry ثبت است تا Flutter ابتدا مجموعهٔ کامل candidateهای native-filtered/sorted بخواند. `ComputedQueryService` فقط dependencyهای موردنیاز را parse می‌کند، Relation target values را به‌ازای هر relation field یک‌بار batch می‌خواند و شرط‌های متنی computed را با AND بالاسری و مرتب‌سازی نوع‌دار اعمال می‌کند؛ کلید computed بر native sort مقدم است و ترتیب native در تساوی حفظ می‌شود. Filter/Sort query در `ViewPB.extra` مستقل ذخیره می‌شود؛ editor مشترک Grid دسکتاپ/موبایل آن را می‌سازد، ویرایش و حذف می‌کند. ردیف‌های view باز با `RowCache.replaceRows` به‌روز می‌شوند؛ حذف آخرین query یا حذف filter/sort بومی قدیمی نیز نتیجهٔ native را برمی‌گرداند. filter/sort بومی قدیمی روی computed تا مهاجرت/حذف fail-closed است.
- فایل‌های اصلی: `row_entities.rs`, `database_editor.rs`, `event_handler.rs`, `event_map.rs`, `database_view_service.dart`, `computed_query_metadata.dart`, `computed_query_service.dart`, `database_controller.dart`, `field_controller.dart`, `filter_editor_bloc.dart`, `sort_editor_bloc.dart`, `filter_tree_editor.dart`, `group_bloc.dart`, `chart_page.dart`, `gallery_page.dart`, `dashboard_source.dart`, `dashboard_linked_view.dart`, `feed_reference_preview.dart`, `row_cache.dart`, `row_list.dart`, `cell_cache.dart`, ترجمه‌های en/fa و اسناد P05. محدودیت‌های باز: computed filter فقط TextFilter و AND بالاسری است؛ sort چند نوع interleave نمی‌شود؛ evaluator فقط Grid بدون گروه را پشتیبانی می‌کند؛ تغییر دیتابیس مقصد Relation و Formula زمان‌مند invalidation زنده ندارد؛ snapshot کامل بدون pagination است و raw snapshot با candidate API تراکنش/revision مشترک ندارد. `git diff --check` پاک بود. تست/analyze/Flutter build اجرا نشدند. `cargo check -p flowy-database2 --features dart` پیش از رسیدن به crate در `flowy-error` متوقف شد: ماژول protobuf تولیدشده پیدا نشد و derive قدیمی `TryFrom` را با Rust فعلی متعارض می‌کند؛ ابزارهای `dart`, `flutter`, `protoc-gen-dart` در PATH نیستند، پس binding/Flutter compile تأیید نشد. گام بعد: codegen و QA Rust→Flutter در checkout دارای ابزارهای رسمی، سپس تغییر سلول/Relation و stale snapshot.
- ۲ دسامبر — feat: گروه‌بندی محلی Formula/Rollup در Grid؛ P05.03. `ComputedQueryService` پس از اعمال فیلتر و sort، مقدار نوع‌دار همان raw snapshot را بر اساس کلید canonical گروه می‌کند؛ ID گروه از field ID و hash پایدار مقدار می‌آید و برخورد در snapshot fail-closed است. مقدار null/رشتهٔ خالی/فقط فاصله در گروه خالی واحد می‌ماند؛ سایر مقدارها گروه مستقل دارند. ترتیب گروه‌ها صعودی است، مگر sort computed روی همان property که جهتش اعمال می‌شود؛ ترتیب ردیف‌های داخل هر گروه از computed sort و ترتیب candidate بومی در تساوی می‌آید. `databaseComputedGrouping` نسخهٔ ۱ در `ViewPB.extra`، property انتخاب‌شده و IDهای گروه بسته را per-view نگه می‌دارد؛ update محلی metadata سریالی است و تغییر سریع چند گروه در یک isolate با metadata تازه merge می‌شود. تنظیم گروه دسکتاپ و موبایل و header باز/بسته‌شونده با ترجمهٔ fa/en، semantics، رنگ‌های theme و chevron جهت‌دار به Grid واقعی وصل‌اند. update/create/delete/reorder ردیف، تغییر Formula/Rollup و query محلی refresh می‌گیرند؛ drag داخل Grid هنگام گروه‌بندی خاموش است، ولی reorder خارجی از اعلان‌ها دوباره محاسبه می‌شود. native group pipeline همچنان فقط فیلدهای ذخیره‌شده را می‌خواند (`view_editor::v_group_by_field`، `view_group` و `group_builder`)؛ این افزونه قرارداد Rust/Collab را تغییر نمی‌دهد و مسیر فیزیکی Board/Gallery/List دست‌نخورده است.
- مرزهای همین برش: گروه محاسباتی فقط Grid بومی و بدون تنظیم native group فعال است؛ Board/Gallery/List/Calendar/Timeline/Feed/Chart/Dashboard computed grouping را اجرا نمی‌کنند و guard می‌شوند. Chart مستقل نیز Formula/Rollup را به‌عنوان معیار/group/filter نمی‌خواند؛ DashboardSource و FeedReferencePreview query/group computed را رد می‌کنند، و DashboardLinkedView فقط group native می‌خواند. تغییرات دیتابیس مرتبط مقصد Rollup listener مشترک/invalidator ندارند؛ snapshot کامل raw و candidate `GetAllRows` revision اتمیک مشترک ندارند. Metadata version/shape/ID نامعتبر در open و save خطا می‌دهد. تعامل گروه‌بندی با inline subitems، row drag، empty query، multi-client update و RTL/LTR/light/dark نیازمند QA است. این commit با `git diff --check` و بازبینی ایستا بررسی می‌شود؛ تست/analyze/build طبق درخواست اجرا نمی‌شود.
- ۱ دسامبر — fix: انتقال ترجمهٔ تنظیمات Workspace و رنگ سند؛ P01.08، CSV data row 323. از تغییر قبلی فقط ۴۷ کلید `settings.workspacePage.*` و ۱۴ کلید `settings.appearance.documentSettings.*` با call site مستقیم منتقل شدند؛ سه کلید بی‌ارجاع کنار ماندند. ساختار JSON و placeholderها با en-US برابرند. این بسته پس از بازبینی تغییرهای upstream از worktree قبلی به branch تازهٔ مبتنی بر `7f4d0d1` منتقل شد. تست/build/QA طبق صف پروژه اجرا نشده‌اند.
- ۱ دسامبر — fix: ترجمهٔ `newSettings` و اصلاح trailing رمز عبور؛ P01.08، CSV data row 1. از ۶۹ کلید غایب، ۳۴ کلید `myAccount` و سه کلید `syncState` دارای call site مستقیم ترجمه شدند؛ ۳۲ کلید بی‌ارجاع منتقل نشدند. `{min}`/`{max}` و referenceهای EasyLocalization حفظ شدند؛ `PasswordSuffixIcon` از `EdgeInsetsDirectional` با توکن `theme.spacing.m` استفاده می‌کند. این بسته پس از بازبینی تغییرهای upstream از worktree قبلی به branch تازهٔ مبتنی بر `7f4d0d1` منتقل شد؛ تست/build/QA اجرا نشده‌اند و طبق صف پروژه بازند.
- ۱ دسامبر — fix: تطبیق placeholder خطای فضای کاری؛ P01.08، CSV data row 324. `workspace.failedToLoad` در فارسی نام محصول را hardcode می‌کرد و `@:appName` را از دست انداخته بود؛ placeholder محلی شد و کلید موجود باقی ماند. تست و QA runtime اجرا نشده‌اند.
- ۱ دسامبر — audit: call siteهای `newSettings` باقی‌مانده؛ P01.08، CSV data row 1 (Account settings). روی branch مستقل با base `origin/main=7f4d0d1`، ۳۲ کلید غایب را با ارجاع‌های generated `LocaleKeys.newSettings_*` و مسیرهای literal در `frontend/appflowy_flutter/lib/**/*.dart` سنجیدم؛ هیچ‌کدام مصرف مستقیم نداشتند (۱۷ `myAccount` و ۱۵ `workplace`). بنابراین در این بسته ترجمه‌ای اضافه نشد و هیچ کلید fa/en تغییر نکرد؛ فهرست شناسه‌ها در `persian-rtl-audit.fa.md` است. شمارش فعلی en-US/fa: ۳٬۴۱۴/۱٬۶۱۷ برگ، ۱٬۸۱۲ غایب و ۱۵ fa-only؛ مجموع غایب `settings` و `newSettings` برابر ۵۱۶ است. تست، build و QA بصری اجرا نشدند؛ مصرف پویای کلید و RTL/LTR، تم روشن/تاریک و QA ورودی همچنان باز است. گام بعد: کلید تازه را تنها با call site محلی واقعی ترجمه کن و سپس بخش‌های settings دارای مصرف را ممیزی کن.
- ۲ دسامبر — fix: ترجمهٔ نوار ابزار قالب‌بندی متن و اصلاح RTL منوی پیوند؛ P01.08، CSV data row 251 (`Rich text formatting`)، 222 (`Page links`) و 219 (`Page font options`). از ۲۲ کلید `document.toolbar`، ۲۱ کلید دارای ۳۰ ارجاع مستقیم ترجمه شدند؛ به‌علاوه ۲۷ شناسهٔ دارای callsite در `document.plugins`، `document.slashMenu`، `editor`، `inlineActions` و `shareAction` تکمیل شدند. `editor.text` از مسیر `EditorI18n` مصرف می‌شود و ترجمه شد؛ `resetToDefaultFont` بی‌ارجاع ماند. هیچ کلید انگلیسی تازه یا placeholderی در این batch نبود. انتخاب تبدیل بلوک از text/border token و فاصلهٔ کنترل‌ها از spacing token می‌آید؛ جای‌گذاری labelها و فاصلهٔ دکمهٔ موبایل directional شد. چهار فایل Dart و `fa.json` به‌علاوهٔ ممیزی/inventory/roadmap تغییر کردند. JSON parse و تطبیق کلید/placeholder و `git diff --check` انجام شد؛ تست، build و QA runtime اجرا نشده‌اند. گام بعد: بازبینی واقعی فارسی/URL و English/LTR در viewport باریک و تم روشن/تیره؛ سپس گروه بعدی کلیدهای دارای call site.
- ۲ دسامبر — P09.01.02: آینهٔ ساختاری محلی برای یک ریشهٔ بلوک. `synced_block_source_snapshot.dart` allowlist و سقف‌های tree/inline را enforce می‌کند؛ `DocumentService.getDocumentNode` node مدل‌شده را می‌خواند، `DocumentListener` تغییر صفحه را debounce کرده و `_SyncedBlockSnapshotView` همان renderer را فقط‌خواندنی می‌سازد. refresh با recheck مجوز قبل و بعد از read است؛ snapshot کهنه فقط در حافظهٔ mirror باز نگه داشته می‌شود و پس از revoke پاک می‌شود. unlink source را دوباره می‌خواند و کل subtree را deep-copy می‌کند؛ fallback فقط به snapshot همین session و با دسترسی معتبر ممکن است. mirror-originated writes عامدانه غیرفعال است: API فعلی قرارداد revision/CAS یا write مجاز/اتمی به source و همهٔ targetها را ارائه نمی‌کند. دامنهٔ این کد یک source root با چند child تو‌در‌تو است، نه انتخاب چند sibling مستقل؛ Cloud و sync بین دستگاه‌ها ادعا نشده‌اند. ترجمه fa/en و P09 plan/roadmap/gap/inventory به‌روزرسانی شد. طبق درخواست، تست/analyze/build اجرا یا اضافه نشد؛ `git diff --check` و بررسی ایستا/JSON در ادامهٔ همین کار انجام می‌شود؛ runtime، QA RTL/LTR/light-dark و قرارداد backend همچنان بازند.
- ۲ دسامبر — P04.04 Chart: Bar چندسری بین grouped و stacked انتخاب می‌شود؛ جمع مثبت و منفی جدا روی محور محاسبه می‌شود، legend سری‌ها و hidden state در view/card اعمال می‌شوند، و cumulative هم‌زمان خاموش می‌شود تا دو مدل تجمیع با هم تداخل نکنند. محورهای تاریخ روز/ماه/سال برای فاصله‌های بین داده bucket خالی می‌سازند (تا ۲۰۰ بازهٔ انتهایی) و ردیف drilldown برای بازهٔ خالی باز نمی‌شود؛ برچسب‌های محور X در عرض کم با فاصلهٔ قابل‌خواندن نمونه‌برداری می‌شوند. تنظیم stacked در `ChartViewSettings` و metadata مستقل کارت Dashboard persist می‌شود؛ fa/en، semantics عادی SwitchListTile، RTL و tokenهای موجود رعایت شده‌اند. `git diff --check`، JSON و CSV بررسی شدند؛ تست/analyze/build/codegen و QA runtime اجرا نشدند. محدودیت: فاصلهٔ bucket برابر است و محور زمان متناسب/zoom، بازهٔ دلخواه، subgroup دوویژگی، stacked area و query/database paging همچنان بازند.

- ۲ دسامبر — P04.04، Line stacked area: تنظیم per-view/per-card برای Line چندسری اضافه شد و با cumulative mutually exclusive است. سری‌های قابل‌مشاهده با رنگ‌های Chart فعلی به ناحیه‌های روی‌هم تبدیل می‌شوند؛ مقدار مثبت و منفی جدا از صفر انباشته می‌شوند، ناحیهٔ هر سری به مرز سری پیشین می‌رسد و برچسب مقدار در میانهٔ باند می‌آید. bucketی که همهٔ سری‌های قابل‌نمایش در آن خالی‌اند، مسیر را می‌شکند؛ visibility legend، محور تاریخ proportionate و بازهٔ تاریخ موجود حفظ می‌شوند. کلیدهای fa/en در ترجمه‌های منبع/runtime افزوده شدند؛ تغییر schema/backend ندارد. `git diff --check`، اعتبار چهار JSON و CSV با ۳۲۶ ردیف موفق بود؛ تست/analyze/build/codegen و QA runtime اجرا نشده‌اند. نمودار نرمال‌شدهٔ ۱۰۰٪، computed properties و QA روشن/تیره و RTL/LTR بازند.

- ۲ دسامبر — P03، Mermaid از شاخهٔ `codex/notion-mermaid-184` به `main` منتقل شد: renderer محلی برای زیرمجموعهٔ flowchart، درج از slash menu، ویرایش منبع با بررسی هویت/محتوای فعلی بلوک و پشتیبانی از تم/RTL افزوده شد. پیش از ادغام import مربوط به `provider`، رد کردن directiveهای `%%{...}` به fallback منبع، و محدودکردن ارتفاع با پیمایش عمودی/افقی اصلاح شدند؛ کلیدهای fa/en اکنون در assets و resources هستند. Mermaid full parity نیست: sequence/state/class diagram و syntaxهای پیچیده هنوز پشتیبانی نمی‌شوند. `git diff --check`، parse چهار JSON و شمارش CSV با ۳۲۶ ردیف موفق بود؛ تست/analyze/build اجرا نشده‌اند.

- ۲ دسامبر — P03، Mermaid flowchart: label اتصال در فرم `A -->|label| B` به parser، پیش‌نمایش و توضیح دسترس‌پذیری اضافه شد؛ `-.->` خط‌چین، `==>` ضخیم، `--o` دایره، و `--x` ضربدر رسم می‌شوند. فاصلهٔ لایه‌ها برای جلوگیری از هم‌پوشانی labelها بیشتر می‌شود؛ راهنمای fa/en به‌روز شد. تست، analyze و build اجرا نشده‌اند.

- ۲ دسامبر — Quick capture: فرمان searchable در command palette پنجرهٔ فارسی/انگلیسی با عنوان اختیاری و متن Markdown باز می‌کند؛ متن کامل به‌عنوان بدنهٔ یک سند جدید در فضای جاری ذخیره و همان صفحه باز می‌شود. جریان سیستم‌عامل/Share Extension و inbox مستقل باقی است؛ تست/analyze/build اجرا نشده‌اند.


**تکمیل محافظه‌کارانه مسیر مستقیم تصویر/PDF (P03):** مسیر picker و retry نیز با مالکیت سند/بلوک، اتصال و تغییرات منبع کنترل می‌شود؛ پس از ارجاع recovery در سند، موفقیت آپلود، حذف بلوک یا flush محلی مجوز پاک‌سازی فایل نیست. پاک‌سازی فقط برای staging بدون ارجاع باقی است؛ GC دارای تأیید ماندگاری و تاریخچه هنوز نیازمند طراحی است. تست‌های موجود برای سیاست نگهداری به‌روز شدند؛ اجرای تست و type-check در محیط فعلی انجام نشد. first-body و drop مستقل همچنان نیازمند بررسی هستند.

### ۳ دسامبر ۲۰۲۶ — P13: ایمنی ویرایش و approval
- شاخه `codex/notion-ai-agents`: رضایت ارسال در ویرایش انتخاب بعد از تغییر عامل/درخواست/زمینه و شروع هر درخواست تازه باطل می‌شود. workspace پس از lookup مجوز دوباره بررسی می‌شود؛ در نتیجه نامشخص apply، preview باطل و apply مجدد همان preview مسدود می‌شود. approval MCP نامعتبر، تکراری یا بدون MCP فعال رد می‌شود. تست parser افزوده شد؛ تست، analyze، build و اجرای واقعی provider/Cloud انجام نشدند. atomicity، ACL سروری و persistence بازند. گام بعد: سخت‌گیری runner، تاریخچه و QA.

### ۳ دسامبر ۲۰۲۶ — P13: رضایت runner و تاریخچهٔ opt-in
- `local_agent_runner_dialog.dart`: رضایت ارسال پس از تغییر ورودی/عامل/زمینه و شروع هر اجرا باطل می‌شود. workspace و اعتبار سند قبل/بعد از تأیید MCP و قبل از درج پاسخ بازخوانی می‌شوند؛ بازکردن خروجی تاریخچه هنگام اجرا/نتیجه نامشخص مسدود است. بعد از تأیید نتیجه نامشخص درج، همان preview پاک می‌شود. ذخیره متن پاسخ هر اجرای runner پیش‌فرض خاموش و نیازمند opt-in است؛ رکورد قدیمی حفظ می‌شود، خروجی تازه redacted یا کوتاه‌شده قابل درج نیست. دو کلید fa/en اضافه و JSON parse شد. این کنترل‌ها client-side هستند؛ ACL سروری، atomicity، persistence، redaction کامل، اجرای provider و QA هنوز بازند. تست Flutter، analyze و build اجرا نشدند. گام بعد: QA مجوز/undo/عدم ارسال داده و MCP، سپس autofill با preview و بررسی revision.

### ۳ دسامبر ۲۰۲۶ — P13: کتابخانهٔ قالب محلی عامل
- Runner دارای انتخاب چهار قالب عملی خلاصه، ویرایش، ترجمه و اقدام‌هاست؛ انتخاب، فرم جدید ذخیره‌نشده با دستور ترجمه‌شده ایجاد می‌کند، نه اجرا. مدل فعلی باید بازبینی شود؛ کلید، task، scope سند، توکن، ابزارها، رضایت و history کپی نمی‌شوند. ذخیره با LocalAgentDefinitionStore موجود، شناسهٔ تازه و اجرای دستی بعدی انجام می‌شود. قالب‌های اشتراکی/Cloud، واردسازی خارجی و versioning باز هستند. JSON fa/en parse شد؛ تست، analyze، build و اجرای واقعی انجام نشدند. گام بعد: Autofill محدود و بازبینی‌شده.

### ۳ دسامبر ۲۰۲۶ — P13.03: تکمیل دستی یک سلول متنی
- مسیر جدید `local_ai_autofill_dialog.dart` در row detail دسکتاپ/موبایل روی ویژگی RichText غیرprimary و غیرمحاسباتی خالی، فقط LocalW و non-web فعال است. کاربر یک property متنی از همان ردیف را انتخاب می‌کند؛ متن دقیق منبع (حداکثر ۱۰٬۰۰۰ نویسه)، درخواست (۲۰۰۰) و دستور ثابت فقط با رضایت به Responses API و کلید موقت ارسال می‌شود. هیچ MCP یا history در این مسیر نیست. preview تا ۴۰۰۰ نویسه؛ قبل از ارسال/اعمال، workspace/مجوز/قفل/هویت فیلد/وجود ردیف و مقدار منبع/مقصد بررسی می‌شوند؛ write از API موجود سلول و readback انجام می‌شود. restore تا بازبودن dialog و در صورت تطبیق مقدار جدید ممکن است؛ نتیجه نامشخص retry خودکار ندارد. CAS/atomicity/persistence تضمین نشده؛ Cloud/Web، تنظیم property autofill پایدار، trigger و اجرای گروهی غایب‌اند. JSON fa/en parse شد؛ تست، analyze، build، provider و QA اجرا نشدند.

- P13.03 follow-up: callback اعتبار target اکنون هویت controller و view و cell را ثابت نگه می‌دارد؛ تغییر widget هدف عملیات را متوقف می‌کند. نبود منبع واجد شرایط و ورودی ناقص پیام ترجمه‌شده دارد؛ پس از خواندن منبع/مقصد، permission/lock/field دوباره بررسی و مقصد بازخوانی می‌شود. CAS همچنان موجود نیست؛ این فقط سخت‌گیری client-side است. تست/build/runtime اجرا نشده‌اند.

### ۳ دسامبر ۲۰۲۶ — P13.03: حافظهٔ دستی و شخصی‌سازی عامل
- `local_agent_memory_store.dart` و `local_agent_runner_dialog.dart`: یادداشت صریح تا ۴۰۰۰ نویسه، جدا با کلید نسخه‌دار حساب/Workspace/Agent در SharedPreferences همین دستگاه؛ ذخیره/ویرایش/حذف با preview و بررسی snapshot و scope. storage رمزنگاری‌شده نیست؛ secret وارد نشود. انتخاب قالب/عامل یا تغییر scope حافظه را به اجرا منتقل نمی‌کند. استفاده از یادداشت نمایش‌داده‌شده فقط opt-in هر اجرا و پس از readback تازه؛ `LocalAgentRuntime.run(approvedMemory: ...)` یادداشت را به‌عنوان reference untrusted به OpenAI می‌فرستد؛ MCP با حافظه حتی در runtime رد می‌شود، متن پاسخ run دارای حافظه در history ذخیره نمی‌شود. حذف عامل ابتدا حافظهٔ همین حساب را پاک می‌کند؛ دو عملیات اتمیک نیستند و حافظهٔ حساب‌های دیگر حذف نمی‌شود. یادگیری خودکار، memory extraction، RAG چندمنبعی، shared memory، Cloud sync، encryption، وب، و اتصال این حافظه به AI Edit/Autofill خارج از این مرحله‌اند. تست scope/حذف/تعارض/سقف نوشته شد؛ Flutter test/analyze/build، QA و API واقعی اجرا نشده‌اند. JSON fa/en و CSV بررسی می‌شوند. گام بعد: QA حافظه و سپس مدیریت اتصال‌های Agent با مجوز محدود.

- بازبینی تکمیلی P13 حافظه: پیش‌نمایش خروجی اجرای دارای حافظه و درج آن به همان account/workspace/agent محدود است؛ dialog ویرایش حافظه در تغییر scope یادداشت را پنهان می‌کند. مسیر read سند در runner به `canReadPage` موجود fail-closed متصل شد؛ fallback readOnly برای share نامعتبر دلیل دسترسی محسوب نمی‌شود و برخی shareهای inherited ممکن است تا تأیید backend رد شوند. قبل ارسال memory+document متن سند دوباره تطبیق داده می‌شود. تست رد حافظه نامعتبر و ترکیب MCP پیش از هر HTTP افزوده شد؛ تست Flutter/analyze/build اجرا نشدند. CI قبلی فقط commitlint بود.

### ۳ دسامبر ۲۰۲۶ — P13.02: مدیریت اتصال‌های محلی و MCP چنداتصالی
- `local_agent_connections.dart` کاتالوگ نسخه‌دار حداکثر ۲۰ نمایهٔ endpoint/name/label/allowlist/enabled جدا به تفکیک account و Workspace در preferences محلی؛ هیچ توکن در serialization نیست. dialog `local_agent_connections_dialog.dart` افزودن/ویرایش/حذف/فعال‌سازی و انتخاب صریح تا چهار اتصال برای هر اجرا، توکن موقت per-connection و ذخیره یا ذخیره+انتخاب دارد. runner انتخاب را بعد از اجرا/تغییر عامل/قالب پاک می‌کند؛ کاتالوگ انتخاب‌شده فقط برای آن اجرا جایگزین legacy single MCP است. `LocalAgentRuntime.run` ابزارهای چند MCP را با label یکتا و allowlist مستقل و require_approval always به Responses API می‌فرستد؛ قبل از request و هر approval و قبل از continuation snapshot و scope و read permission دوباره بررسی می‌شود؛ memory و ذخیره متن پاسخ برای catalog run غیرفعال‌اند. حذف/disable فقط محلی است، لغو توکن provider نیست؛ discovery OAuth/refresh/revoke/secure vault/tunnel/Cloud/Web، DNS/SSRF سمت provider، CAS cross-process، تست و QA بازند. API docs: https://developers.openai.com/api/docs/guides/tools-connectors-mcp . JSON fa/en parse شد؛ تست رگرسیون نوشته می‌شود، Flutter analyze/test/build و provider واقعی اجرا نشدند. گام بعد: QA و مدیریت lifecycle OAuth با backend واقعی.

- تکمیل P13.02: پاسخ mcp_call با approval ID و label/name/آرگومان JSON canonical و allowlist همان عملیات تطبیق می‌خورد؛ مشاهدهٔ فراخوانی نامعتبر نتیجه را uncertain می‌کند، نه rollback عمل خارجی. snapshot متن سند در guard اجرای چنداتصالی دوباره تطبیق داده می‌شود و preview آن با scope حساب/Workspace/Agent محدود است. تست رد observed call نامعتبر افزوده شد؛ تست Flutter/analyze/build و API اجرا نشدند. CI نخست فقط commitlint موفق است.

### ۳ دسامبر ۲۰۲۶ — P13.02: OAuth Device Authorization محلی
- `local_agent_device_oauth.dart` و `local_agent_device_oauth_dialog.dart`: RFC 8628 public client device grant با endpoint صریح trusted same-origin HTTPS و client ID، scope اختیاری؛ نمایش verification URI و کد، polling محدود به TTL/interval/slow_down، cancel با بستن پنجره، no redirects، پاسخ محدود، بدون ذخیره token/client secret. refresh و revoke RFC 7009 در همان dialog فقط در صورت پشتیبانی endpoint؛ خطای نامشخص credential را کنار می‌گذارد و retry خودکار ندارد. فقط access token و expiry به catalog selection و MCP grant واقعی منتقل می‌شوند؛ expiry قبل از اولین درخواست و continuation بررسی می‌شود. هیچ credential در preferences/history ثبت نمی‌شود. عدم نگهداری refresh پس از خروج تصمیم عمدی است؛ لغو بعد از خروج نیازمند provider است. Device grant فقط برای provider سازگار با same-origin و public client؛ نه OAuth authorization-code/PKCE عمومی MCP، discovery، dynamic registration، secure vault پایدار، Cloud یا Web. `apps/web/src/application/integrations/oauth.ts` جریان Cloud مستقل است و تغییر نکرد. RFC 8628 و RFC 7009. تست رگرسیون نوشته شد؛ Flutter test/analyze/build و provider واقعی اجرا نشده‌اند. گام بعد: QA و Skills/Orchestration؛ OAuth عمومی نیازمند backend/registration معتبر است.

### ۳ دسامبر ۲۰۲۶ — P13: اتصال مهارت Library به اجرای عامل
- `local_agent_skill_service.dart` و `local_agent_skill_picker.dart`: انتخاب یک سند واقعی دارای metadata `LibraryDefinition.kind == skill` از Workspace محلی فعال با حساب/Workspace/Agent ثابت، عدم نمایش archive/ancestor و membership؛ read ACL پیش/پس خواندن و استخراج فقط متن inline (بدون dereference فایل/صفحه/پیوند) تا ۸۰۰۰ نویسه و ۵۱۲ بلوک، پیش‌نمایش دقیق. runner سند را قبل از request دوباره می‌خواند و snapshot را تطبیق می‌دهد؛ رضایت هر اجرا تازه است و `approvedSkillInstructions` به instructions واقعی Responses API متصل است. MCP، memory و ذخیره متن پاسخ در skill run غیرفعال؛ scope پاسخ محدود. مهارت ترکیبی/اجرای ابزار/قالب مهارت/Cloud/Web و دسترسی سرور بازند. تست نوشته شده ولی Flutter test/analyze/build و provider/UI QA اجرا نشده‌اند. گام بعد: orchestration با approval بین مراحل و قالب مهارت.

### ۳ دسامبر ۲۰۲۶ — P13: زنجیرهٔ دستی عامل‌ها
- `local_agent_pipeline.dart` و `local_agent_pipeline_dialog.dart`: از runner در LocalW، ۲ تا ۴ تعریف ذخیره‌شده و فاقد MCP را انتخاب/مرتب می‌کند؛ task مشترک و کلید موقت، preview دستور دقیق هر مرحله و رضایت مستقل؛ هر click یک اجرای واقعی LocalAgentRuntime است. پاسخ قبلی فقط opt-in با سقف ۳۰هزار code unit به‌عنوان reference untrusted منتقل می‌شود. تعاریف ذخیره‌شده و scope دوباره قبل درخواست تطبیق می‌خورند؛ خطا، cancel و خروجی بیش از سقف زنجیره را متوقف می‌کنند. خروجی موقت و قابل copy است؛ سند، memory، skill، MCP، history و اجرای پس‌زمینه ندارند. اعتبارنامه در preferences نیست؛ هیچ trigger/branching/parallel/Cloud/Web/persistent workflow یا parity کامل ادعا نشده. اعتبار در لحظهٔ request client-side است؛ build/analyze/test/UI/provider QA انجام نشده؛ تست‌های regression نوشته شدند. graph مهارت قبل تبدیل سند از cycle/missing block محافظت شد. گام بعد: QA و web search opt-in/citations؛ orchestration خودکار نیازمند backend واقعی.

- تکمیل گیت P13: پیش از هر مرحلهٔ pipeline هویت حساب و LocalW و workspace از backend نیز تأیید می‌شوند؛ خطای خواندن مهارت قبل از درخواست به‌صورت خطای preflight گزارش می‌شود. رکورد Agent Orchestration در inventory به partial اصلاح شد. در سه commit قبلی CI صرفاً Commitlint موفق بود؛ JSON ترجمه‌ها معتبر و کلیدهای fa/en برابر، CSV ۳۲۶ ردیف چهارستونه بود. اجرای Flutter tests/analyze/build و API واقعی همچنان انجام نشده است.


### ۳ دسامبر ۲۰۲۶ — P13: محدودسازی انتقال HTTP عامل
- `local_agent_runtime.dart`: درخواست Responses API دیگر redirect را دنبال نمی‌کند؛ deadline مشترک ۱۲۰ ثانیه برای header/body و سقف ۲ MiB پاسخ پیش از JSON/UTF-8 اعمال می‌شود. پاسخ ناقص/بزرگ/UTF-8 نامعتبر نتیجهٔ نامشخص است و retry خودکار ندارد. چهار تست transport در `local_agent_transport_test.dart` اضافه شد. این کنترل client-side است و redirect/DNS سمت سرویس MCP، Cloud و Web را پوشش نمی‌دهد. بررسی ایستای anchor و Git tree انجام شد؛ Flutter test/analyze/build و provider واقعی اجرا نشده‌اند. گام بعد: بازاعتبارسنجی scope پیش از هر درخواست و جلوگیری از بازنویسی تعریف‌های هم‌زمان.


### ۳ دسامبر ۲۰۲۶ — P13: بازاعتبارسنجی پیش از ارسال
- guard اختیاری `requestStillAuthorized` در runtime پیش از درخواست اولیه و ادامهٔ approval، روی Runner، pipeline، edit و Autofill متصل شد. Runner هویت حساب/workspace را از backend و bloc و متن سند را پس از lookup مجوز دوباره بررسی می‌کند؛ پیش‌نمایش اجرای معمولی نیز به حساب/عامل محدود شد. edit و autofill target را پیش از ارسال دوباره بررسی می‌کنند؛ edit حساب را در طول dialog نگه می‌دارد. دو تست رد مجوز/خطای lookup پیش از HTTP اضافه شد. این guard client-side است؛ storage history/definitions همچنان workspace-based، CAS سروری و revoke پس از ارسال بازند. بررسی ایستای anchor و Git tree انجام شد؛ تست، analyze، build و provider اجرا نشده‌اند. گام بعد: جلوگیری از lost update تعریف عامل و مهاجرت امن scope ذخیره‌سازی.


### ۳ دسامبر ۲۰۲۶ — P13: ذخیرهٔ تعریف عامل با کنترل تغییر هم‌زمان
- `LocalAgentDefinitionStore` پیش از خواندن reload و پیش از replace snapshot را در صف per-workspace تطبیق می‌دهد؛ stale write و شناسهٔ تکراری رد می‌شوند. Runner ذخیره/حذف را به همین مسیر و هویت حساب dialog متصل کرد. حذف حافظه تنها پس از تأیید حذف تعریف انجام می‌شود؛ شکست پاک‌سازی جداگانه گزارش می‌شود و ممکن است یادداشت یتیم باقی بماند (تراکنش بین دو کلید نداریم). چهار تست رگرسیون storage افزوده شد. کلیدهای v1 بدون migration حفظ شده‌اند؛ حساب‌بندی کامل history/definitions، CAS بین پردازه‌ها، Cloud و QA بازند. بررسی ایستای anchor و Git tree انجام شد؛ Flutter test/analyze/build و provider اجرا نشده‌اند.


### ۳ دسامبر ۲۰۲۶ — P13: مهلت و محدودیت انتقال OAuth
- `local_agent_device_oauth.dart` برای درخواست device/token/revoke مهلت کلی ۲۰ ثانیه و سقف ۶۵۵۳۶ بایت را قبل و حین خواندن پاسخ اعمال می‌کند؛ client پس از timeout/پاسخ نامعتبر بسته می‌شود تا همان عملیات خودکار تکرار نشود. OAuth transport timeout اثبات رد سمت provider نیست. سه تست redirect/اندازه/deadline اضافه شدند. endpoint واقعی، refresh/revoke واقعی، TLS/redirect سمت provider و QA هنوز تأیید نشده‌اند. بررسی ایستای anchor و Git tree انجام شد؛ Flutter test/analyze/build اجرا نشده‌اند.


### ۳ دسامبر ۲۰۲۶ — P13: زیرساخت جست‌وجوی عمومی عامل
- Responses API با ابزار واقعی `web_search` و `store:false` فقط در opt-in مستقل و با guard مجوز فعال می‌شود؛ ترکیب با سند، حافظه، skill و MCP ممنوع است. parser پاسخ completed و web_search_call واقعی و annotation معتبر URL را الزام می‌کند؛ متن بدون منبع یا range نامعتبر به‌عنوان پژوهش مستند پذیرفته نمی‌شود. سقف متن ۳۰هزار و ۱۰۰ ارجاع؛ چهار تست رگرسیون افزوده شد. مرجع https://developers.openai.com/api/docs/guides/tools-web-search?api-mode=responses . در این کامیت هنوز مصرف UI ندارد؛ گام بعد اتصال پنجرهٔ پژوهش عمومی و ارجاع clickable. اجرای تست/analyze/build/provider انجام نشده است.


### ۳ دسامبر ۲۰۲۶ — P13: پنجرهٔ پژوهش عمومی و منابع
- Runner به پنجرهٔ واقعی `LocalAgentWebSearchDialog` وصل شد؛ task عمومی جداگانه با مدل انتخابی و کلید موقت و رضایت مستقل ارسال می‌شود. متن سند، دستور خصوصی Agent، Skill، Memory و MCP ارسال نمی‌شوند؛ متن و ارجاع‌ها در history/document ذخیره نمی‌شوند. ارجاعات provider در جایگاه متن و فهرست منابع clickable هستند؛ بازکردن URL با تأیید و نمایش مقصد انجام می‌شود. حساب/workspace پیش از درخواست و پیش از نمایش/بازکردن منبع بررسی می‌شوند. نسخهٔ Web و Cloud runtime مستقل ندارند؛ این قابلیت BYOK native و partial است. fa/en و inventory به‌روز شدند؛ JSON parse و anchor/static review انجام شد؛ تست، analyze، build و provider/UI QA اجرا نشده‌اند.


### ۳ دسامبر ۲۰۲۶ — P13: فیلتر دامنه در پژوهش عمومی
- حداکثر ۱۰ hostname صریح و نرمال‌شده، بدون scheme/port/IP/wildcard، به `web_search.filters.allowed_domains` واقعی متصل شد؛ ارجاع خارج از دامنه یا زیردامنهٔ مجاز رد می‌شود، نه با تطبیق suffix ناامن. ورودی fa/en و تغییر رضایت اضافه شد. دو تست فیلتر و payload افزوده و fixture تست انتقال فارسی به خروجی استاندارد Responses اصلاح شد. وضعیت CSV با واژگان استاندارد ناتمام هماهنگ شد. این فیلتر کنترل client/provider است و تضمین عدم fetch بیرونی نیست. JSON parse و بررسی ایستا انجام شد؛ تست، analyze، build و provider واقعی بازند.


### ۳ دسامبر ۲۰۲۶ — P13: کپی پژوهش همراه ارجاع و رد ابزار نامنتظره
- پاسخ بازبینی‌شده با شمارهٔ ارجاع درون متن و URL واقعی هر منبع، فقط با کلیک کاربر و کنترل account/workspace به clipboard کپی می‌شود. هیچ ذخیرهٔ history/document یا fetch منبع انجام نمی‌شود. runtime اجرای عادی بدون opt-in در صورت مشاهدهٔ web_search_call نامنتظره نتیجه را uncertain و نیازمند بررسی اعلام می‌کند؛ این rollback عمل provider نیست. دو تست اضافه و تست privacy مستقل از خطای مجوز اصلاح شد. fa/en و بررسی JSON انجام شد؛ تست، analyze، build و provider/UI QA اجرا نشده‌اند.

- ۳ دسامبر — P02.03 وب: مرتب‌سازی واقعی تب‌ها در `apps/web/src/components/app/tabs/pageTabSession.ts` و `WorkspacePageTabs.tsx` با کشیدن دسکتاپ، منوی جهت‌دار قابل لمس و Alt+Shift+فلش روی عنوان تب؛ حفظ گروه سنجاق، شناسه فعال، تاریخچه و ذخیرهٔ account/workspace. سه کلید fa/en و پوشش logic/RTL در `tabs/__tests__/pageTabSession.test.ts` و `WorkspacePageTabs.test.tsx` اضافه شد. تطبیق ایستا و parse JSON انجام شد؛ Jest/type-check/بیلد و drag/touch واقعی اجرا نشده‌اند (محیط GitHub API). فرمان بررسی: در apps/web، `pnpm exec jest --runInBand --no-coverage pageTabSession WorkspacePageTabs` و `pnpm type-check`. این بسته P02 را کامل نمی‌کند؛ بعدی: آزمون اجرایی، مدیریت تاریخچهٔ مقصد حذف‌شده و جست‌وجو/درخت وب، archive native و cross-workspace search وابسته به سرور. main به دلیل تغییرات مستقل ایجنت‌ها در این بسته ادغام نشد.

- ۳ دسامبر — P02.03 وب: Back/Forward در `WorkspacePageTabs.tsx` به‌صورت جهت‌دار از مقصدهای تأییدشدهٔ حذف/رد دسترسی عبور می‌کند، با lookup واقعی هر مقصد، guard درخواست و حفظ cursor صفحهٔ جاری تا موفقیت؛ خطای گذرا تاریخچهٔ معتبر را حذف نمی‌کند. دو تست رگرسیون برای عبور و خطای شبکه در `WorkspacePageTabs.test.tsx` اضافه شد. عنوان فارسی reorder به «یک جایگاه» اصلاح و guard relatedTarget برای drag تقویت شد. parse JSON و بررسی ایستا انجام شد؛ Jest/type-check و QA مرورگر اجرا نشده‌اند. گام بعد: تأیید اجرایی و جست‌وجو/درخت وب.

- ۳ دسامبر — P02.03 وب: حالت «فقط عنوان صفحات» در Search.tsx به TitleMatch و outline مجاز بارگذاری‌شده وصل شد؛ title-search.ts نرمال‌سازی ی/ک، نیم‌فاصله، اعراب و ارقام و رتبه‌بندی exact/prefix/substring، حذف root/space/trash و cycle/dedup دارد و shared children مجاز حفظ می‌شوند. حالت همه نتایج و AI بدون تغییر قرارداد سرور است؛ title-only هنگام IME درخواست نمی‌دهد. دکمه پاک‌کردن دسترس‌پذیر و دیالوگ/لیست responsive و راهنمای فارسی شدند. چهار تست logic/UI اضافه؛ parse JSON و بررسی ایستا، Jest/type-check/بیلد اجرا نشده (GitHub API). محدودیت: عنوان فقط outline بارگذاری‌شده را می‌بیند و این محدودیت در UI نمایش داده می‌شود؛ full workspace search از موتور موجود، cross-workspace نیازمند API/index/authorization. گام بعد: پایداری workspace/account درخت وب و QA.

- ۳ دسامبر — P02.01 وب: وضعیت expansion درخت Sidebar از کلید مشترک به scope حساب/فضای کاری در `outline/utils.ts` و `app/outline/Outline.tsx` منتقل شد. Scope در remount تغییر می‌کند؛ hydration و validation دیرهنگام با lifetime guard مهار و event reveal در scope واقعی ذخیره می‌شود؛ `DatabaseView.tsx` همان scope را برای مسیر پس از upgrade به کار می‌برد. outline منتشرشده/مشترک مستقل می‌ماند؛ دادهٔ مشترک قدیمی عمداً به حساب دیگری منتقل نمی‌شود. تست scope و malformed و fixture navigation context اصلاح شد. Jest/type-check/بیلد اجرا نشده (GitHub API). گام بعد: QA تعویض workspace و موبایل، تکمیل فیلترهای metadata جست‌وجو و archive native با API مجاز.

- ۳ دسامبر — P02.03 وب: فیلتر ترکیبی Space، ایجادکننده/آخرین ویراستار و تاریخ ایجاد/ویرایش (امروز/۷/۳۰ روز) روی TitleMatch/BestMatch با metadata واقعی صفحه؛ API فولدر حفظ شناسه i64 را قبل از JSON.parse انجام می‌دهد؛ نام از roster مجاز و fallback شناسه، نتیجهٔ فاقد metadata وارد فیلتر نمی‌شود. AI overview هنگام فیلتر فعال غیرفعال و pagination موتور موجود حفظ شده؛ فیلتر content فقط روی صفحات مقصد/نتایج hydrate شده است، نه attribution مستقل سطر دیتابیس. Tab واقعی ورودی به کنترل‌ها می‌رسد و Arrow/Enter مسیر موجود را حفظ می‌کند. ۳ تست logic افزوده، JSON و بررسی ایستا؛ Jest/type-check/build/QA اجرا نشده. بازه سفارشی شمسی، فیلتر سمت سرور و cross-workspace search و Archive native بازند.

- ۳ دسامبر — P02.01 وب: عنوان صفحات و Space در درخت اصلی به button واقعی با focus semantic، Enter/Space بومی، ArrowUp/Down/Home/End و Arrowهای منطقی RTL/LTR برای باز/بسته‌کردن و رفتن به والد/فرزند وصل شد؛ selector محدود به sidebar اصلی، منوهای موجود با focus نیز نمایش و کنترل permission حفظ می‌شود. padding منطقی/indent سقف ۹۶ و chevron RTL؛ حذف چرخهٔ ancestry هنگام render. فایل‌های ViewItem/SpaceItem/Outline/sidebar-keyboard/OutlineIcon/SpaceSidebarActions و دو تست keyboard اضافه/اصلاح شدند. Jest/type-check/build و QA واقعی موبایل، focus و drag اجرا نشده‌اند؛ Archive native و cross-workspace search همچنان زیرساخت سرور می‌خواهند.

- ۳ دسامبر — P02.03 وب: بازهٔ تاریخ سفارشی با ورودی شمسی/میلادی، اعتبارسنجی strict روز/ماه و کبیسه از Intl Persian، محاسبهٔ یک‌بارهٔ مرز روز محلی و پایان فراگیر و خطای ترجمه‌شده؛ `search-calendar.ts` و filter predicate در TitleMatch/BestMatch. دو تست تاریخ اضافه و dialog برای ارتفاع موبایل scrollable شد. جست‌وجوی workspace فعلی از hydration نتیجهٔ خارجی خودداری می‌کند. انتخاب تاریخ سفارشی فعلاً ورودی متنی است نه تقویم گرافیکی شمسی. JSON/بازبینی ایستا انجام شد؛ Jest/type-check/build و QA مرورگر باز. Cloud archive، جست‌وجوی چند workspace و برابری کامل با Notion هنوز تأیید/پیاده نشده‌اند.

- ۳ دسامبر — P02.03 وب: حالت «همهٔ فضاهای کاری» با workspace roster واقعی، درخواست‌های مستقل API هر workspace با حداکثر ۳ درخواست موازی، hydration تازه برای metadata مجاز، dedup و pagination مستقل/Retry و fallback فقط در HTTP route غایب. مسیر بازکردن با lookup تازه، ID معتبر و AppAuthLayer و page permission gate موجود؛ نتیجهٔ shared در جست‌وجوی عادی به رفتار قبلی برگشت (workspace واقعی metadata). `CrossWorkspaceSearch.tsx`/`cross-workspace-search.ts` و callback ViewList و سه تست. محدودیت: فیلترهای صفحه/AI و title-only در multi-workspace غیرفعال و اعلام شده، سرور قدیمی فقط اولین صفحه؛ native Flutter cross-workspace هنوز به تغییر SearchQueryPB/SearchManager و authorization نیاز دارد. Jest/type-check/build و QA سرور اجرا نشده؛ ۱۱ assertion مستقل منطق تقویم و parser از blob دقیق در Node 22 در هر دو TZ تهران و برلین پاس شد. آرشیو Cloud native مستقل باز است.

- ۳ دسامبر — P02 وب: تکمیل بستهٔ فیلترهای metadata و تاریخ شمسی/میلادی و keyboard tree و جست‌وجوی چند workspace با roster واقعی. بازبینی نهایی: حذف import بلااستفاده، guard تغییر roster و layout cleanup و reset opening، AI overview در حالت فیلتر حتی در مصرف مستقیم BestMatch غیر فعال است و تست ViewList delegation اضافه شد. CSV ردیف Navigation از غایب به partial اصلاح شد و یادداشت Search filters/Workspace search/Sidebar edit controls/Tabs Beta به‌روز شد؛ تکمیل runtime ادعا نمی‌شود. آزمون مستقل Node 22 با تطبیق hash فایل تقویم و parser: ۱۱ assertion تهران و ۱۱ برلین پاس. محیط اجرای پروژه DNS GitHub ندارد و pnpm/Flutter نصب نیست؛ Jest/type-check/build و QA سرور/دستگاه باز. Archive native Cloud نیاز به مدل folder section و migration هم‌زمان در Rust/Cloud و policy visibility/index/sync/permission دارد؛ Flutter cross-workspace به SearchQueryPB/SearchManager و scope مجاز نیاز دارد. ادغام main انجام نشد.

- ۳ دسامبر — P11.01/02/03 (partial): قرارداد و اجرای native محدود Checkbox دستی در workspace محلی، کنترل native scope/lock و journal claim/result بدون retry خودکار؛ جزئیات و مرزهای QA در [سند P11](notion-p11-local-automation.fa.md). UI، codegen و integration/QA، scheduler، Cloud، webhook/email و secret store هنوز بازند؛ هیچ آیتم تکمیل اعلام نشده است.

- ۳ دسامبر — P11: builder و تاریخچهٔ یک‌بارهٔ دستی در جزئیات ردیف Flutter desktop/mobile، ترجمهٔ fa/en-US، تاریخ جلالی و تأیید صریح، لغو قبل از dispatch؛ مسیر native متصل است. ثبت duplicate/uncertain بدون ارسال دوباره، کنترل عضویت ردیف و notification عادی حفظ شدند. تست و codegen و QA و build اجرا نشده‌اند؛ وب، trigger پایدار، scheduler، server ACL و integrations هنوز بسته نشده‌اند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: قرارداد native قواعد دستی نسخه‌دار قابل ذخیره و فعال‌سازی جدا، CAS revision، AND/OR و ۸ شرط/عمل Checkbox در همان ردیف، provenance و رد replay متفاوت. تست‌ها اضافه شدند ولی اجرا نشده‌اند؛ codegen، UI، trigger خودکار، scheduler و server/Web بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: builder مشترک Flutter برای قواعد ذخیره‌شده، enable/disable مستقل، AND/OR و چند شرط/action Checkbox، اجرای latest revision، provenance تاریخچه، لغو صریح پیش از ارسال؛ ترجمهٔ fa/en. codegen، تست و QA اجرا نشده‌اند؛ trigger خودکار، scheduling، Cloud/Web و integration هنوز بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: محرک native مستقیم تغییر Checkbox در rule فعال محلی با before/after زیر database lock، عدم dispatch برای no-op و عدم recursion؛ بدون ادعای delivery پایدار. sync/bulk/import/Cloud/scheduler و UI/codegen/QA هنوز بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: انتخاب محرک تغییر مستقیم Checkbox در UI desktop/mobile و تأیید enable جدا و disable؛ قاعدهٔ خودکار فقط به native UpdateCell مستقیم وصل است و manual dispatch ندارد. محدودیت foreground/نبود delivery پایدار روشن است؛ codegen و QA، sync/bulk/import و scheduler و Cloud/Web همچنان بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: سه تست integration مسیر EventBuilder برای تغییر واقعی چند action، replay، trigger/no-op/disable، scope و lock اضافه شد؛ سقف journal و directory ناقص کنترل شدند. تست‌ها اجرا نشده و codegen/build/QA، outbox و scheduler و Cloud/Web بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/02: حالت صریح بدون شرط اضافی (kind: always) در تعریف v2، قواعد ذخیره‌شده و builder مشترک Flutter اضافه شد. شرط تهی، ترکیب Always با شرط دیگر و OR با Always رد می‌شوند؛ مجوز، journal، تأیید فعال‌سازی، اعتبارسنجی هدف و عدم recursion حفظ شدند. دو آزمون واحد و یک آزمون EventBuilder افزوده شد؛ تست، codegen، build و QA اجرا نشده‌اند. نسخه‌های قدیمی شرط جدید را نمی‌خوانند (fail-closed). scheduler، outbox، server ACL و Web همچنان بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/02: دو محرک native جدید، تغییر واقعی متن RichText و هر دو جهت تغییر Checkbox، در مسیر مستقیم UpdateCell و builder مشترک Flutter اضافه شدند. before/readback تحت write lock؛ no-op، فیلد نامعتبر، enable بدون نوع صحیح و dispatch دستی rule خودکار رد می‌شوند؛ متن سلول وارد تعریف یا journal نمی‌شود. یک تست واحد و یک integration EventBuilder اضافه شد؛ تست، codegen، build و QA اجرا نشده‌اند. محدود به ردیف/نمای محلی و برنامهٔ باز؛ outbox، scheduler، Cloud/Web و اکشن‌های دیگر بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/03: شرط خالی/غیرخالی بودن RichText و عمل تعیین/پاک‌کردن متن ثابت در همان ردیف، همراه Checkbox و AND/OR، در Rust و Flutter desktop/mobile پیاده شد. مقصدها پیش از هر write اعتبارسنجی می‌شوند؛ readback، no-op و journal replay حفظ شده‌اند. متن تنظیم‌شده (نه snapshot سلول) به‌صورت محلی در rule و claim ذخیره می‌شود؛ UI هشدار عدم ورود secret و سقف ۲۵۶ بایت UTF-8 دارد. یک تست واحد و یک integration واقعی افزوده شدند؛ تست/build/codegen/QA اجرا نشده‌اند. scope دیتابیس، scheduler، outbox، Cloud/Web و integration بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/03: مقایسهٔ Number با شش عملگر و تعیین عدد ثابت از مسیر native EventBuilder، Decimal دقیق و سقف ۱۸ رقم، کنترل نوع و رد قالب‌بندی نامطمئن پیش از write و readback اضافه شد. UI هنوز این variant را نمی‌سازد؛ یک تست واحد و یک integration افزوده شده و اجرا نشده‌اند. سایر انواع، scope دیتابیس، outbox، scheduler و Cloud/Web بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11.01/03: UI مشترک desktop/mobile برای NumberCompare و SetNumber به موتور native کامیت bd288728 وصل شد؛ شش عملگر، نرمال‌سازی رقم فارسی/عربی و ممیز فارسی، اعتبارسنجی نوع، سقف ۱۸ رقم و ترجمه fa/en. فرمت‌های عددی که roundtrip دقیق ندارند fail-closed هستند. تست/build/codegen/QA اجرا نشده‌اند؛ scope دیتابیس، outbox، scheduler، Cloud/Web و سایر نوع‌ها بازند. [جزئیات](notion-p11-local-automation.fa.md).

- ۳ دسامبر — P11: اصلاح خطای تولید patch رابط Number در کامیت d0d1090؛ رشتهٔ regex به‌علت تفسیر replacement و بخش تکراری فایل اصلاح شدند. بررسی ایستای یکتایی کلاس‌ها و validator انجام شد؛ analyzer و build و تست اجرا نشده‌اند.

## P08.01 — ایجنت ۶: اعتبارسنجی مستقل از viewport و کنترل ثبت

- فرم طولانی: پیش از هر ارسال واقعی یا شبیه‌سازی، پاسخ سؤال‌های فعال از مدل (حتی ویجت‌های ساخته‌نشده در ListView) اعتبارسنجی می‌شود؛ پاسخ‌های شرطی پنهان نوشته یا اعتبارسنجی نمی‌شوند. متن/عدد/URL/ایمیل از validator مشترک استفاده می‌کنند؛ عدد غیرمتناهی، انتخاب حذف‌شده و سقف انتخاب نامعتبر رد می‌شوند. تاریخ/پیوست اجباری نیز بدون اتکا به widget بررسی می‌شوند؛ Relation مسیر async قبلی را حفظ می‌کند. خطا همراه نام سؤال و ترجمه fa/en است؛ فرم بدون سؤال فعال ثبت نمی‌شود. پیش‌نمایش و ذخیره از بررسی مشترک تنظیمات استفاده می‌کنند.
- حین ذخیره/ارسال، ویرایش، focus، بستن dialog و پاسخ دیررس date picker محدود می‌شود؛ پس از آماده‌سازی پیوست، اعتبارسنجی و guard نوشتن دوباره اجرا می‌شوند. مسیر createRow/writeAnswer/rollback و schema قبلی حفظ شده‌اند. هیچ endpoint/مهاجرت/انتشار عمومی یا anonymous اضافه نشده است.
- فایل‌های تغییرکرده: `database_form_dialog.dart`، `form_answer_validation.dart`، `form_answer_validation_test.dart`، ترجمه‌های fa/en و چهار سند برنامه. تست‌های pure نوشته شدند؛ Flutter analyze/test/codegen/build و QA واقعی وب/موبایل/RTL/Cloud اجرا نشده‌اند (این محیط connector-only است). گام بعد: اجرای `flutter test test/unit_test/database/form_answer_validation_test.dart` و widget/integration test فرم بلند، شرط پنهان، پیوست و rollback؛ idempotency بین دستگاه‌ها، People، Local Web storage، public token/revoke/rate-limit، اعلان و تحلیل پاسخ بازند. تغییر مشترک دیتابیس/Rust/سرور انجام نشده؛ ترجمه‌ها و چهار سند ممکن است نیازمند حل تعارض در ادغام موازی باشند. P08 بسته نشده است.

## P08.01 — ایجنت ۶: حفظ metadata و فرم قدیمی

- فرم با metadata خراب/نسخه ناشناخته، شناسه سؤال تکراری یا شرط ناقص به‌عنوان فرم تازه باز نمی‌شود؛ حالت خطا، retry و close دارد. شرط معتبر اما وابسته به گزینه یا منبع حذف‌شده هنگام load حذف نمی‌شود؛ save/preview/submit تا اصلاح صریح شرط متوقف می‌شوند. ویژگی تازه دیتابیس در فرم ذخیره‌شده به‌صورت پیش‌فرض opt-in است. مقایسه snapshot `database_form` در callback موجود CAS از overwrite فرم تغییرکرده جلوگیری می‌کند؛ ثبت پاسخ نیز قبل از createRow metadata تازه را می‌سنجد. این preflight تراکنش اتمیک با ایجاد ردیف یا CAS بین دستگاه‌ها نیست.
- Formula/Rollup backing RichText از سؤال‌ها کنار گذاشته می‌شود و metadata محاسباتی تازه در save و submit دوباره بررسی می‌شود؛ guard controller قبل از write نیز حفظ می‌شود. در مدل بومی `field_entities.rs` نوع Person وجود ندارد؛ افزودن آن به schema مشترک P04/P05 و identity/ACL نیاز دارد. ۱۶ کلید locale غایب و ۴ کلید تازه برای retry/conflict/checkbox در fa/en اضافه شدند. هیچ تغییر Rust، shared controller، server، row schema یا endpoint عمومی ایجاد نشد. تحلیل اختصاصی پاسخ نیازمند provenance ردیف‌های فرم (با ردیف عادی یکسان نیستند)، notification و public/anonymous نیازمند backend هستند؛ Local Web storage و idempotency سراسری بازند.
- فایل‌های `database_form_dialog.dart`، `form_configuration_metadata.dart`، `form_configuration_metadata_test.dart`، fa/en و اسناد P08 تغییر کردند. JSON ترجمه parse و تمام کلیدهای مستقیم فرم بررسی شد؛ تست نوشته شد ولی Flutter/Dart analyze/test/build/codegen و QA runtime اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_configuration_metadata_test.dart test/unit_test/database/form_answer_validation_test.dart`، بررسی integration فرم قدیمی/تغییر هم‌زمان/شرط stale/فیلد تازه/RTL و طراحی provenance/idempotency مشترک. P08 همچنان باز است.

## P08.03 — ایجنت ۶: ثبت منشأ پاسخ و گزارش اولیهٔ داخلی

- مدل RowMetaPB فیلد منشأ پاسخ ندارد. برای گزارش محدود داخلی، پس از موفقیت همهٔ writeAnswerها (نه preview و نه rollback)، receipt شامل row ID و زمان UTC دستگاه در کلید مستقل `database_form_response_receipts` نسخهٔ ۱ از ViewPB.extra ثبت می‌شود. کلید به view ID مقید است تا Duplicate View پاسخ‌های مبدأ را به کپی نسبت ندهد؛ ۱۰۰۰ receipt سقف صریح است و دادهٔ قدیمی خودکار حذف نمی‌شود. مجوز خواندن/نوشتن و وجود row پیش از ثبت کنترل می‌شود؛ updateViewExtra از CAS موجود استفاده می‌کند. در شکست receipt، پاسخ موفق حذف نمی‌شود و صفحهٔ پایان با پیام fa/en امکان retry فقط همان receipt (idempotent بر اساس row ID) می‌دهد. این مسیر جدا از تراکنش row و غیرقطعی بین کلاینت‌هاست؛ شکست ثبت یا بستن فرم می‌تواند پاسخ ثبت‌شده ولی بدون receipt باقی بگذارد. idempotency ایجاد پاسخ، identity/anonymous، provenance قابل حسابرسی و migration پاسخ‌های قبلی ادعا نمی‌شود.
- گزارش واقعی از `getReportRows` و اشتراک row IDهای آن با receiptهای همان view ساخته می‌شود؛ فقط نتیجهٔ فیلتر بومی (نه computed query محلی)، بدون خواندن محتوای سلول یا شمارش rowهای حذف‌شده/غیرقابل‌دسترسی. `canReadPage` پیش/پس از query و قبل از نمایش بررسی می‌شود؛ تغییر extra موجب رد snapshot است، refresh دادهٔ قبلی را پنهان می‌کند. تعداد، آخرین تاریخ و نمودار هفت روز، empty/loading/error/retry، تاریخ محلی/جلالی و پوستهٔ مشترک افزوده شدند. گزارش snapshot دستی است، realtime/ACL سروری مستقل یا تحلیل پاسخ به تفکیک سؤال نیست و timestamp دستگاه معتبر حسابرسی نیست. سقف و پوشش ناقص در UI توضیح داده شده است.
- فایل‌های `database_form_dialog.dart`، `form_response_receipts.dart`، `form_response_report_dialog.dart`، `form_response_receipts_test.dart`، fa/en و اسناد P08 تغییر کردند. Rust، DB schema و server مشترک دست‌نخورده‌اند. JSON ترجمه parse و کلیدهای مستقیم فرم/گزارش بررسی شدند؛ شش تست pure نوشته شده ولی Flutter analyze/test/build/codegen و QA runtime اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_response_receipts_test.dart test/unit_test/database/form_configuration_metadata_test.dart test/unit_test/database/form_answer_validation_test.dart` و integration تست permission/CAS/retry/duplicate/delete/filter. Person، فرم standalone، Local Web storage، public token/revoke/rate-limit، اعلان، analytics پیشرفته و idempotency بین دستگاه‌ها بازند. P08 بسته نشده است.

## P08.03 — ایجنت ۶: تحلیل سؤال و خروجی CSV پاسخ‌ها

- از گزارش اولیهٔ پاسخ، dialog واقعی تحلیل سؤال‌ها با انتخاب propertyهای قابل نمایش فرم فعلی، شمارش سلول‌های دارای مقدار/خالی، توزیع checkbox و select بر اساس option ID، جست‌وجوی پاسخ و نمایش ۲۵تایی فهرست افزوده شد. داده‌ها از `getReportRows` و receipt همان view و `CellBackendService.getCell` فقط برای ردیف/سؤال منتخب خوانده می‌شوند؛ نه snapshot همهٔ rowهای خام. RichText/Number با UTF8، URL/Date/Select/Checkbox/Relation/Media با protobuf بومی decode می‌شوند؛ Relation و Media فقط تعداد، بدون مسیر/URL فایل یا خواندن دیتابیس مقصد. Formula/Rollup حذف می‌شوند. scope قبل/بعد با metadata/field signature/row ID مقایسه و read access دوباره کنترل می‌شود؛ خواندن سلول‌ها اتمیک یا realtime نیست و مقادیر فعلی هستند، نه پاسخ تاریخی. پاسخ‌های قدیمی فاقد receipt، eligibility تاریخی شرط‌ها و rowهای فیلترشده/حذف‌شده شمرده نمی‌شوند.
- CSV تک‌سؤال یا تمام سؤال‌های قابل گزارش، شناسهٔ row و زمان UTC، header با field ID، UTF-8 BOM، escape نقل‌قول/خط‌جدید و neutralize فرمول‌های Excel/Sheets. native desktop/mobile از file picker، وب از Blob با MIME CSV استفاده می‌کند. خروجی تازه پس از انتخاب مسیر دسکتاپ و کنترل مجوز و scope تولید می‌شود. سقف ۴۰۰۰ سلول و ۸ MiB، بدون truncation خاموش؛ جست‌وجو فقط نمایش را محدود می‌کند، نه خروجی. دسترسی در طول عملیات client-side است و نیاز به authorization سرور مستقل همچنان باز است. تغییر schema/Rust/server/shared services انجام نشده.
- فایل‌های `form_question_report_service.dart`، `form_report_values.dart`، `form_question_report_dialog.dart`، `form_response_report_dialog.dart`، conditional CSV IO، `form_report_values_test.dart`، fa/en و اسناد P08 تغییر کردند. JSON ترجمه parse شد؛ چهار تست pure/protobuf نوشته شده ولی Flutter analyze/test/build/codegen و QA runtime اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_report_values_test.dart test/unit_test/database/form_response_receipts_test.dart` و integration permission/cancel/filter/export دسکتاپ/وب/موبایل. provenance اتمیک، idempotency سراسری، Person، standalone، Local Web attachment، public/anonymous/revoke/rate-limit و اعلان باقی‌اند. P08 بسته نشده است.

## P08.01 — ایجنت ۶: صفحهٔ فرم مستقل با دیتابیس بومی

- از دکمهٔ فرم موجود در Grid دسکتاپ/موبایل، گزینهٔ ساخت فرم مستقل با نام دلخواه فعال است. پس از خواندن source و parent و کنترل read/write و lock، `ViewBackendService.createView` با Grid بومی، `viewId` مشخص و marker نسخه‌دار `database_form_standalone` بدون `database_id` اجرا می‌شود؛ parent فعلاً فقط Document/Space قابل‌ویرایش است. نتیجه با getView و getDatabaseId هر دو نما و مستقل بودن database ID تأیید می‌شود. در نتیجهٔ مبهم، create مجدد همان dialog غیرفعال است و کاربر باید فهرست صفحات را بررسی کند؛ rollback خودکار/حذف احتمالی داده انجام نمی‌شود. صفحه از مسیر ActionNavigation موجود باز می‌شود یا در فهرست صفحات قابل دسترسی است. هیچ پاسخ/فیلدی از source کپی نمی‌شود؛ seedهای پیش‌فرض native همان دیتابیس جدید هستند و پاسخ فرم شمرده نمی‌شوند.
- Desktop/Mobile Grid builders بر اساس marker به `StandaloneFormPage` می‌روند؛ controller متعلق به tab حفظ می‌شود و قبل از فرم با permission و open واقعی fields آماده می‌گردد. فرم همان editor/runtime/preview/validation/attachments/reporting قبلی را در صفحه به‌کار می‌برد (بدون Dialog تو در تو برای runtime)؛ دکمهٔ جدول داده‌ها به Grid واقعی همان database و بازگشت به فرم متصل است تا اضافه‌کردن property و مشاهدهٔ rowها ممکن باشد. مسیر initialRowId جدول را باز می‌کند. خواندن و نوشتن فرم مستقل در این مرحله فقط برای کاربر داخلی دارای مجوز قابل تأیید است؛ read-only فرم عمومی نیست. Clientهای قدیمی marker را نادیده گرفته و Grid بومی را می‌بینند. marker ناشناخته/خراب Grid fallback دارد. صفحهٔ standalone هنوز از دکمهٔ + سایدبار به‌صورت مستقیم قابل ساخت نیست و تب/آیکون اختصاصی فرم ندارد؛ محدودیت root/parent و ACL واقعی Cloud و mobile/web runtime باید QA شوند.
- فایل‌های `form_standalone_metadata.dart`، `create_standalone_form_dialog.dart`، `standalone_form_page.dart`، `database_form_dialog.dart`، `grid_page.dart`، `mobile_grid_page.dart`، `form_standalone_metadata_test.dart`، fa/en و اسناد P08 تغییر کردند. دو تست marker نوشته شد؛ Flutter analyze/test/build/codegen اجرا نشده است. گام بعد: `flutter test test/unit_test/database/form_standalone_metadata_test.dart`، integration ساخت/بازکردن/تعویض فرم و جدول/permission/نتیجهٔ مبهم و سپس مسیر ساخت مستقیم از صفحه/سایدبار. تغییر Rust/schema/server/endpoint عمومی انجام نشد. Person، provenance اتمیک، idempotency سراسری، Local Web attachment، public/anonymous/revoke/rate-limit و اعلان بازند. P08 بسته نشده است.

## P08.01 — ایجنت ۶: مسیر ساخت فرم از سایدبار و نمای متصل

- دکمهٔ مستقل فرم کنار ایجاد صفحهٔ سایدبار برای Space فعلی و کنار + صفحهٔ Document در درخت صفحات اضافه شد؛ با dialog مشترک و parent ID مشخص، مجوز read/write و lock دوباره بررسی می‌شوند، صفحهٔ Grid بومی بدون database_id ساخته و پس از تأیید باز می‌شود. در موبایل نوع Form به فهرست ساخت نما و مسیر slash/toolbar دیتابیس داخل سند اضافه شد؛ ساخت فرم مستقل در سند از همان dialog کنترل‌شده استفاده می‌کند و انتخاب منقضی را بازنویسی نمی‌کند. آیکون فرم در سایدبار و تب دسکتاپ و فهرست موبایل اضافه شد. رفتار ایجاد صفحهٔ عادی و کلید میانبر آن حفظ شد. workspace بدون Space فعلاً مسیر مستقیم ندارد.
- نمای Form در منوی + تب دیتابیس دسکتاپ و موبایل با dialog واقعی و `database_id` منبع ایجاد می‌شود؛ marker v1 با `linked_source_id` به parent view مقید است، database ID مقصد باید با منبع یکسان باشد. تنظیمات/receipt هر view مستقل می‌ماند. گارد منبع در prepare/load/write/current configuration و گزارش‌های کلی و سؤال قرار دارد؛ دسترسی parent، تطابق database ID و خوانا بودن/خالی بودن metadata محاسباتی parent بررسی می‌شود. چون metadata Formula/Rollup هنوز per-view است، منابع دارای computed property در parent موقتاً پشتیبانی نمی‌شوند. این گارد سمت کلاینت است، نه registry کل دیتابیس یا ACL اتمیک سرور؛ تغییر هم‌زمان در سایر viewها و مسیرهای legacy/جدول نیاز به integration QA دارند. هیچ endpoint عمومی، schema Rust یا تغییر Freezed اضافه نشد.
- فایل‌های form_standalone_metadata/linked_source_guard/create_standalone_form_dialog/standalone_form_page/database_form_dialog/form_question_report_service/form_response_report_dialog، sidebar_new_page_button/view_item، tab_bar_add_button/tab_bar_header، mobile_database_insertion/database_view_list، تست marker و تست enum mobile، fa/en و اسناد P08 تغییر کردند. JSON ترجمه parse شد؛ تست marker جدید و تست فهرست mobile به‌روزرسانی شد. Flutter analyze/test/build/codegen و QA runtime اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_standalone_metadata_test.dart test/unit_test/editor/mobile_database_insertion_test.dart`؛ تست integration مجوز، ایجاد واقعی، navigation و گزارش linked/standalone، بررسی registry محاسباتی بین نماها و merge با ایجنت‌های P02/P03/P04. Person، provenance اتمیک، idempotency سراسری، Local Web attachment، public/anonymous/revoke/rate-limit و اعلان بازند. P08 بسته نشده است.

## P08.03 — ایجنت ۶: حفاظت نشست، شناسه اختیاری و پایش گزارش

- `FormSubmissionSession` از API واقعی getCurrentUserProfile/getCurrentWorkspace شناسه account/workspace را گرفته و پیش از create، هر write، rollback، cleanup و ثبت/retry receipt بررسی می‌کند. در تغییر نشست، ادامهٔ نوشتن و rollback در حساب دیگر ممنوع است؛ امکان row ناقص و نتیجهٔ نامشخص باقی است و سرور هنوز تراکنش اتمیک ندارد. گزارش کلی و گزارش سؤال/CSV نیز به نشست زمان بازکردن گزارش مقید شده‌اند و access و linked source دوباره بررسی می‌شود. هیچ token/email/name در receipt ذخیره نمی‌شود.
- ثبت account ID در receipt نسخه ۱ اختیاری، پیش‌فرض خاموش و همراه توضیح فارسی/انگلیسی قابل‌مشاهده بودن برای خوانندگان گزارش و CSV است؛ preview چیزی ذخیره نمی‌کند. شناسه از نشست واقعی کلاینت گرفته می‌شود، نه input، اما metadata قابل‌تغییر است و attestation سرور نیست. receipt قدیمی بدون شناسه و active_question_ids خوانده می‌شود. شناسهٔ سؤال‌های فعال در لحظهٔ ارسال تا ۲۰۰ سؤال بدون محتوای جواب ثبت می‌شود و در گزارش/CSV قابل مشاهده است؛ نبودن شناسه/سؤال فعال به معنی anonymous یا جواب منفی نیست. تاریخچهٔ تغییرناپذیر و ذخیرهٔ مقادیر تاریخی هنوز نیاز به مدل سروری با ACL و retention دارد.
- گزارش کلی دارای گزینهٔ خاموش پیش‌فرض پایش ۳۰ ثانیه‌ای تا زمان باز و فعال بودن route گزارش، baseline و شمارش IDهای تازه قابل مشاهده، reset دستی و توقف هنگام failure/dispose است. تغییر فیلتر می‌تواند ردیف تازه قابل مشاهده محسوب شود؛ این inbox/email/push یا اعلان پس‌زمینه نیست. هیچ PII یا مقدار پاسخ در notification ذخیره نمی‌شود.
- فایل‌های `form_response_receipts.dart`، `form_submission_session.dart`، `database_form_dialog.dart`، `form_question_report_dialog.dart`، `form_question_report_service.dart`، `form_response_report_dialog.dart`، دو تست session/receipt، fa/en و اسناد P08 تغییر کردند. JSON ترجمه parse شد؛ تست‌های جدید نوشته شدند ولی Flutter analyze/test/build/codegen و integration QA اجرا نشده‌اند. گام بعد: `flutter test test/unit_test/database/form_response_receipts_test.dart test/unit_test/database/form_submission_session_test.dart`؛ آزمون تغییر حساب/فضای کاری، receipt retry، ACL، polling و CSV. Person، snapshot واقعی، idempotency سراسری، Local Web attachment، public/anonymous/revoke/rate-limit و اعلان سروری بازند. P08 بسته نشده است.

## P08.02 — محافظت ساختار سؤال هنگام ارسال

- مسیر واقعی Rust `v_will_create_row` از `filter_controller.fill_cells` برای مقداردهی خودکار سلول‌ها استفاده می‌کند و `CellBuilder` برای Number فقط i64 می‌پذیرد؛ بنابراین تبدیل همهٔ جواب‌ها به `withCells` در کلاینت اتمیک و بدون افت داده نیست. `FormSubmissionSchemaGuard` از FieldPB کپی مستقل گرفته، فیلترهای بومی و schema سؤال‌ها (شامل type option) را پیش از create و بعد از آخرین write بررسی می‌کند. نمای فیلترشده به‌صورت fail-closed متوقف می‌شود تا سؤال خالی یا پنهان مقدار ناخواسته نگیرد. در تغییر schema پس از create، مسیر rollback قبلی با مجوز و نشست معتبر اجرا می‌شود. در upload چندفایلی نیز نشست/مجوز قبل از هر فایل و commit سلول بررسی می‌شود؛ در تغییر نشست پاکسازی فایل در حساب دیگر انجام نمی‌شود و احتمال فایل باقی‌مانده گزارش می‌شود. این کنترل client-side است، نه تراکنش اتمیک، و race در بازهٔ بین check/write همچنان ممکن است.
- Person بومی در enum Rust وجود ندارد (آخرین Media=14)؛ به هماهنگی P04، codec، cell editor، filter، sync و codegen نیاز دارد و با text/select جعلی جایگزین نشده است. فایل‌های guard/dialog/test، ترجمه و اسناد به‌روزرسانی شدند. دو تست schema نوشته شد؛ Flutter analyze/test/build اجرا نشده. گام بعد: `flutter test test/unit_test/database/form_submission_schema_guard_test.dart` و integration فیلتر، schema mutation و rollback. P08 بسته نشده است.

### اصلاح رگرسیون serialization در P08

- بازخوانی مستقیم blob شاخه نشان داد رشتهٔ regex شناسهٔ پاسخ‌دهنده در commit قبلی به‌اشتباه بخش بعدی فایل را دوباره درج کرده بود؛ `form_response_receipts.dart` از نسخهٔ سالم بازسازی شد و کلیدهای اختیاری و validator حفظ شدند. وجود دقیق یک تعریف هر class و regex کامل در متن بررسی شد. کپی FieldPB در guard/test از `fromBuffer(writeToBuffer())` استفاده می‌کند تا وابستگی به extension deepCopy حذف شود. تست اجرایی هنوز باز است.

## P08.03 — تفکیک وضعیت تاریخی سؤال و آمار عددی

- گزارش سؤال `FormQuestionEligibility` را از receipt واقعی به سه دسته active/inactive/unknown تفکیک می‌کند. رسید قدیمی یا بدون فهرست سؤال، unknown است و به‌اشتباه inactive نیست. شمارش هر سه گروه و فیلتر نمایشی گزارش، نمودار گزینه‌ها و فهرست پاسخ‌ها با denominator همان گروه وصل شد. CSV همچنان همهٔ پاسخ‌های مجاز محدوده را صادر می‌کند و فیلتر نمایشی این موضوع را توضیح می‌دهد. مقادیر سلول همچنان current هستند، نه snapshot تاریخی؛ سؤال حذف‌شده/جدید به عنوان فعال تاریخی استنباط نمی‌شود. آمار Number از دادهٔ بومی decodeشده، count/min/max/mean/median با کنارگذاشتن مقدار غیرعددی یا غیرمتناهی، بدون تبدیل حدسی currency/format، نمایش داده می‌شود. هیچ دادهٔ حساس تازه‌ای در view.extra ذخیره نشد.
- فایل‌های `form_question_statistics.dart`، `form_question_report_dialog.dart`، `form_question_statistics_test.dart`، fa/en و اسناد P08 تغییر کردند. سه تست نوشته شد؛ Flutter analyze/test/build و QA اجرا نشده. گام بعد: `flutter test test/unit_test/database/form_question_statistics_test.dart test/unit_test/database/form_response_receipts_test.dart test/unit_test/database/form_submission_schema_guard_test.dart`؛ QA native/Web و مسیر export. Person بومی، پاسخ اتمیک و immutable snapshot، idempotency سراسری، ACL عمومی/anonymous/revoke/rate-limit، اعلان سروری و Local Web attachment همچنان بازند.

## P10.01 — ایجنت ۹: مرز امن تاریخچهٔ سند وب
- نشست preview وب با account/workspace/document و هر بار بازشدن جدا می‌شود؛ پاسخ دیرهنگام پس از خروج دور ریخته و Y.Doc آزاد می‌شود. انتخاب نسخه درخواست تازه دارد و خطای preview نمایش داده می‌شود. زیرساخت preview دیتابیس توکار موجود دست‌نخورده است و تاریخی بودن دادهٔ توکار زنده اثبات نشده است.
- API legacy سند تنها version و collab_type می‌گیرد و expected revision ندارد؛ اکشن restore سند وب غیرفعال شد و مسیر sync پیش از discard pending updates رد می‌کند. مسیر مستقل database restore job تغییر نکرده و امنیت backend آن در این بسته تأیید نشده است. Flutter Local restore و discussion دست‌نخورده‌اند.
- فایل‌های تغییر: DocumentHistoryModal.tsx، DocumentHistoryVersionList.tsx، useCollabVersionRevert.ts، DocumentHistoryModal.test.tsx، fa/en وب. تست regression اضافه شده ولی Jest/TS/build و QA واقعی موبایل/دسکتاپ/RTL و Cloud اجرا نشده‌اند؛ P10 ناقص می‌ماند. گام بعد: قرارداد ACL/lock/CAS اتمیک و preview توکار ایزوله، سپس QA. فایل‌های ترجمه و sync و اسناد مشترک نیازمند هماهنگی merge هستند.

## P10.01 — پیش‌نمایش ایزوله و diff متنی وب
- پیش‌نمایش سند وب فقط درخت ذخیره‌شده Yjs را به متن محدود (۲۵۶ بلوک/خط و ۲۰٬۰۰۰ نویسه) تبدیل می‌کند و ادیتور زنده، sync، metadata، رسانه و دیتابیس توکار را mount نمی‌کند. محتوای خارجی placeholder صریح دارد؛ پیش‌نمایش قالب‌دار سابق که داده زنده را نمایش می‌داد عمداً کنار گذاشته شد. انتخاب نسخه قدیمی‌تر diff خطی bounded دارد و پیش‌نمایش ناقص قابل مقایسه نیست؛ این diff قالب‌بندی یا محتوای توکار نیست.
- تست‌های Jest برای درخت، عدم mutation، محدودیت، جداسازی workspace و مقایسه اضافه شدند؛ E2E قدیمی بازیابی/دیتابیس توکار با سیاست fail-closed تطبیق داده شد. ترجمه fa/en و UI واکنش‌گرا با توکن‌های موجود. Jest/TS/build/E2E/RTL واقعی اجرا نشده‌اند؛ P10 باز است. API تاریخی مستقل اشیای توکار، ACL/lock/CAS سرور و QA همچنان لازمند.

## P10.02 — محافظت از داده بحث محلی
- repository به حساب و workspace نخستین نشست مقید است، پس از واکشی ancestor دوباره scope را می‌سنجد و پیش از rename فایل نیز مجوز و scope را کنترل می‌کند. این gate محلی اتمیک با تغییر ACL نیست؛ Cloud همچنان بسته است.
- حذف thread/reply با مجموعه کامل شناسه/revision پاسخ‌های وابسته که پیش از تأیید ثبت شده‌اند انجام می‌شود؛ تغییر یا اضافه‌شدن پاسخ باعث conflict بدون حذف می‌شود. حذف وابستهٔ نویسنده دیگر مجاز نیست. graph چرخه‌دار، orphan یا cross-thread رد می‌شود و فایل خراب بازنویسی نمی‌شود. retry همان create با ID/body/author/reply یکسان و revision صفر پذیرفته می‌شود.
- UI revision شروع ویرایش را نگه می‌دارد و پس از conflict draft را حفظ می‌کند؛ بحث‌ها در فهرست به‌صورت root و پاسخ‌های همان thread گروه می‌شوند. تست logic اضافه شد ولی Flutter/Dart/QA اجرا نشده‌اند. anchor و sync، API/ACL سرور و تست واقعی موبایل/RTL باز هستند؛ P10 ناقص می‌ماند.

## P10.02 — اتصال بحث Local به شناسهٔ بلوک
- ساخت thread از دکمهٔ بحث سند می‌تواند به‌صورت صریح به بلوک واحد انتخاب‌شده متصل شود؛ anchor فقط ID پایدار بلوک در سند است و reply زیر همان root می‌ماند. repository تعلق بلوک به ریشه و عضویت در children map را از DocumentDataPB می‌سنجد؛ وضعیت orphan/unavailable از هم جداست و هیچ بحثی خودکار به بلوک دیگر وصل نمی‌شود. کپی پیوند داخلی بلوک پس از بررسی دوباره مجاز است؛ پرش مستقیم/highlight و text-range CRDT هنوز پیاده نشده‌اند.
- فایل نسخه ۱ بدون anchor خوانده و حفظ می‌شود؛ با اولین anchor به schema ۲ ارتقا می‌یابد. کلاینت قدیمی نسخه ۲ را رد می‌کند تا anchor را بی‌صدا حذف نکند. نسخه ۲ پس از حذف آخرین anchor نیز حفظ می‌شود؛ rollback کلاینت قدیمی برای این فایل‌ها سازگار نیست. UI و ترجمه fa/en canonical/asset افزوده شد؛ تست serialize/reachability نوشته شد ولی Flutter/QA اجرا نشده. Cloud/sync فعال نشده‌اند.

- بازبینی نهایی این بسته: نشست پیش‌نمایش با زوج نسخه‌ها key مستقل دارد تا بازگشت به انتخاب قبلی نیز داده cache شده نشان ندهد؛ فایل repository پس از بررسی محتوای ثبت‌شده اصلاح و ساختار تک‌تعریف کلاس‌ها و regex اعتبارسنجی بازبینی شد. تست‌ها همچنان اجرا نشده‌اند.


## P10.01 — بازآزمایی تاریخچهٔ سند وب و انتخاب نسخه
- پس از شکست دریافت فهرست یا preview، دکمهٔ تلاش دوباره ابتدا فهرست تازهٔ مجاز را می‌گیرد و نشست preview قبلی را کنار می‌گذارد؛ دادهٔ نسخهٔ حذف‌شده یا فهرست ناموجود بازنمایی نمی‌شود. نسخه‌ها تازه‌ترین‌به‌قدیمی‌ترین مرتب، timestamp نامعتبر حذف، تاریخ آینده از فیلتر گذشته حذف و مقایسه هنگام تغییر فیلتر پاک می‌شود. حالت فهرست خالی از فیلتر بدون نتیجه جداست. سه تست Jest و ترجمه fa/en وب افزوده شد؛ تست، TypeScript، build و QA موبایل/RTL اجرا نشده‌اند (فقط بررسی ایستا و parse JSON در اتصال GitHub). Cloud restore همچنان بسته؛ Flutter، editor، Wiki و backend تغییر نکرده‌اند. گام بعد: QA اجرا و قرارداد ACL/CAS تاریخی سمت سرور و anchor پایدار متن.


## P10.02 — رفتن از نظر Local به بلوک سند
- `document_discussion_navigation.dart` و ثبت viewport در `editor_page.dart` به دکمهٔ «رفتن به بلوک» در `document_comments.dart` متصل شدند؛ مقصد فقط در EditorState اولیه، با شناسه یکتا و مسیر تازه، پس از واکشی مجدد بحث و بررسی Local/account/workspace/document معتبر است. در فهرست مجازی، row بالادست با لحاظ header بارگیری و بلوک واقعی با ensureVisible پیمایش می‌شود؛ selection، متن و وضعیت toggle تغییر نمی‌کند. بلوک پنهان، حذف‌شده، viewport مبهم یا پاسخ دیررس رد می‌شود. در صورت پیش‌نویس/ویرایش/پاسخ ارسال‌نشده پرش غیرفعال است؛ پس از پیمایش نیز scope و مرجع بحث پیش از بستن dialog دوباره خوانده می‌شوند.
- ترجمه‌های fa/en در assets و resources و سه تست منطقی `document_discussion_navigation_test.dart` افزوده شدند؛ چهار JSON parse شدند. Flutter SDK/checkout محلی در اتصال GitHub در دسترس نبود؛ `flutter test test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build، QA پیمایش واقعی موبایل/دسکتاپ/RTL، highlight مستقل و دسترسی اتمیک اجرا/تأیید نشده‌اند. فایل `editor_page.dart` مشترک با P03 است؛ Wiki و backend تغییر نکرده‌اند. Cloud comments/restore بسته و text-range CRDT، sync و QA بازند. قدم بعد: QA پرش/فوکوس پس از بسته‌شدن dialog، سپس anchor متن با قرارداد CRDT یا fail-closed محلی.


## P10.02 — برجسته‌سازی موقت مقصد گفت‌وگوی Local
- بعد از بسته‌شدن کامل route گفت‌وگو، همان repository مقید به account/workspace و همان EditorState دوباره بررسی می‌شوند؛ فهرست مجاز پیش و پس از پیمایش تازه خوانده می‌شود تا بازگشت focus به selection قبلی، بلوک اشتباه یا نشست منقضی باعث نشانه‌گذاری نشود. viewport تب غیرفعال (TickerMode) یا route غیرجاری رد می‌شود. بلوک با شناسه پایدار دوباره پیدا شده و outline دوثانیه‌ای با رنگ semantic theme در foreground painter همان ادیتور رسم می‌شود؛ هندسه فقط از RenderBox وابسته به همان viewport است و با حرکت/virtualization دوباره محاسبه می‌شود. هیچ selection، فرمت، schema، toggle یا دادهٔ سند تغییر نمی‌کند؛ marker تعاملی دائمی کنار همهٔ نظرات نیست.
- دکمهٔ لغو پیش‌نویس نظر اصلی اضافه شد تا pending ID پس از خطای ارسال، پرش را برای همیشه مسدود نکند؛ لغو هیچ نظر ذخیره‌شده‌ای را حذف نمی‌کند. فارسی/انگلیسی canonical و assets اضافه و چهار JSON parse شدند. تست widget هندسهٔ داخل viewport/خارج/جداشده افزوده شد؛ checkout/Flutter SDK در دسترس نبود و `flutter test test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build و QA واقعی زمان‌بندی route، keyboard، RTL، موبایل و دسکتاپ اجرا نشده‌اند. `editor_page.dart` مشترک با P03 است؛ Cloud و Wiki تغییر نکردند. گام بعد: QA پرش و highlight و قرارداد text-range پایدار؛ نظر روی بازهٔ متن، نشانگر دائمی، sync، ACL/CAS سرور و Collaboration Inbox هنوز بازند.


## P10.02 — شمارندهٔ گفت‌وگوهای باز و فیلتر بلوک
- `document_discussion_markers.dart` به blockWrapper ادیتور اصلی Local وصل شد: تعداد root باز با anchor معتبر (نه reply/resolved/orphan/unavailable)، فقط برای بلوک سطح اول نمایش داده می‌شود. کلیک با واکشی تازه، همان EditorState و repository مقید به حساب/workspace، پنل واقعی فیلترشده را باز می‌کند؛ ایجاد نظر جدید در فیلتر به همان بلوک مقید است. بازگشت به همهٔ بحث‌ها در صورت draft غیرفعال است. شمارنده پس از write موفق با سیگنال invalidation فاقد محتوا و دوره ۱۲ثانیه‌ای تازه می‌شود؛ اعلان پروفایل/workspace و view دادهٔ cache را پاک می‌کند. این ACL اتمیک نیست؛ Cloud، nested marker و متن انتخابی پوشش ندارند. نشانگر بالای بلوک در سمت انتهایی است و متن را نمی‌پوشاند. پنل در عرض >=۹۰۰ در سمت انتهایی و در موبایل وسط است؛ هنوز modal است، نه sidebar همزمان با ویرایش.
- چهار JSON ترجمه parse و دو تست شمارش در `document_discussion_markers_test.dart` اضافه شدند. Flutter SDK/checkout در اتصال GitHub در دسترس نیست؛ `flutter test test/unit_test/document_discussion_markers_test.dart test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build و QA واقعی RTL، موبایل/desktop، virtualization و تغییر workspace اجرا نشده‌اند. فایل‌های مشترک P03: editor_page.dart؛ Wiki/backend تغییری ندارند. قدم بعد: QA marker و پنل، سپس پنل غیرmodal با lifecycle صحیح و anchor بازهٔ متن؛ P10 باز است.

- بازبینی تکمیلی همان بسته: ثبت wrapper پیش از build نخست، جایگاه ثابت child هنگام تغییر count، پالایش ID تکراری/تو‌در‌تو در یک پیمایش محدود درخت و تست سوم، و امکان ساخت نظر تازه پس از حذف آخرین thread با validation واقعی repository.create. تست‌ها همچنان اجرا نشده‌اند.


## P10.02 — پنل مستقل Local در صفحهٔ سند
- `DocumentDiscussionSidebar` در DocumentPage واقعی و controller اختصاصی DocumentPlugin قرار گرفت؛ دکمهٔ header و نشانگر بلوک در desktop به همین پنل متصل‌اند، در عرض کافی ادیتور و پنل همزمان فعال‌اند و subtree ادیتور جابه‌جا نمی‌شود. در عرض کمتر از ۷۲۰ پنل داخل همان صفحه روی سند می‌نشیند و focus/gesture/semantics سند پوشیده غیرفعال می‌شود؛ پرش در این حالت فقط پس از اعتبارسنجی و بدون draft پنل را می‌بندد. موبایل و Cloud fallback قبلی را حفظ می‌کنند. پرش در پنل عریض، پنل را نمی‌بندد و highlight بعد از بررسی مجدد scope انجام می‌شود.
- تغییر فیلتر/بستن پنل در draft یا write مسدود است؛ cache تب غیرفعال پاک و هنگام بازگشت از repository مقید مجدداً خوانده می‌شود. اعلان تغییر پروفایل/Workspace نشست بحث را invalidate می‌کند؛ scope backend اتمیک نیست. دو تست controller/عرض و چهار JSON parse شدند. Flutter SDK/checkout محلی در اتصال GitHub در دسترس نبود؛ `flutter test test/unit_test/document_discussion_sidebar_test.dart test/unit_test/document_discussion_markers_test.dart test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build، QA همزمانی focus/keyboard و resize/RTL واقعی اجرا نشده‌اند. فایل‌های مشترک P03/P09: document_page.dart و editor_page.dart و document.dart؛ Wiki/backend تغییر نکرده‌اند. nested marker، text-range، sync، ACL/CAS و Inbox همچنان بازند؛ P10 ناقص.


## P10.02 — گفت‌وگوهای تودرتو در نشانگر والد
- wrapper فعلی فقط در renderer سطح اول فراخوانی می‌شود؛ بدون تغییر موتور مشترک، شمارندهٔ والد تعداد threadهای بازِ خودش و فرزندان را نشان می‌دهد. گروه چندمقصدی منوی انتخاب بلوک اصلی/زیر‌بلوک با مسیر نمایشی و تعداد دارد؛ هر مقصد ID مستقل دارد، پس از انتخاب دوباره scope/عضویت گروه/شناسهٔ یکتا بررسی می‌شود و پنل به anchor واقعی متصل می‌شود. هیچ anchor به والد بازنویسی نمی‌شود و toggle بسته برای پرش خودکار باز نمی‌شود. این نشانگر مستقل در کنار تک‌تک بلوک‌های nested نیست؛ آن مرحله نیازمند تغییر renderer و QA P03 است.
- import صریح ToggleListBlockKeys از کامپوننت واقعی و HashSet identity برای traversal اصلاح شد؛ پیش‌نویس هنگام تغییر reply/edit محفوظ و امکان لغو در حالت read-only یا خطای خواندن اضافه شد. یک تست گروه nested/ID تکراری اضافه شد و چهار JSON parse شدند؛ Flutter/analyze/build و QA واقعی اجرا نشده‌اند. فایل مشترک موتور editor و Wiki/backend تغییر نکرد؛ P10 باز است.


## P10.02 — نظر روی متن انتخابی Local با snapshot محدود
- انتخاب inline تک‌بلوکِ متن ساده و بعضی فرمت‌های متنی در header و دکمهٔ toolbar دسکتاپ به composer موجود متصل شد. شناسهٔ پایدار بلوک، نوع، متن کامل محدود به ۴۰۹۶ واحد UTF-16 و start/end (نقل‌قول حداکثر ۵۱۲ واحد) در root ذخیره می‌شوند؛ surrogate split، متن خالی، embed، attribute ناشناخته و انتخاب چندبلوک رد می‌شوند. متن کامل در فایل محلی نظرات تکرار می‌شود تا برابری دقیق بررسی شود؛ حذف thread آن snapshot را هم حذف می‌کند. فایل schema ۳ در کلاینت قدیمی عمداً رد می‌شود، downgrade به schema ۲ بعد از حذف آخرین anchor متن نداریم. API ذخیره با barrier نوشته‌های ادیتور، اعتبارسنجی persisted delta و بازبینی پیش از rename کار می‌کند؛ CAS اتمیک با متن backend نیست.
- وضعیت متن به ازای هر root محاسبه و با متن live بررسی می‌شود؛ نقل‌قول تغییرکرده تاریخی است و هیچ جست‌وجوی مشابه/جابجایی offset انجام نمی‌شود. تطبیق snapshot معادل CRDT نیست (بازگشت به متن یکسان ممکن است دوباره match شود)؛ پرش و highlight همچنان بلوک‌محورند، نه رنگ‌آمیزی دقیق بازه. Cloud، انتخاب چندبلوک و نقل‌قول همگام‌شده غیرفعالند. سه تست logic و اصلاح test controller، چهار JSON parse؛ Flutter SDK/checkout در اتصال GitHub در دسترس نبود، `flutter test test/unit_test/discussion_text_anchor_test.dart test/unit_test/document_discussion_sidebar_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build و QA toolbar/RTL/mobile اجرا نشده‌اند. فایل مشترک P03: editor_page.dart؛ Wiki/backend تغییر نکرد. P10 باز است.


## P10.02 — برجسته‌سازی دقیق بازهٔ متن Local
- دکمهٔ «رفتن به متن انتخاب‌شده» فقط برای snapshot منطبق نمایش داده می‌شود. از پنل مستقل/موبایل و dialog به مسیر واقعی revealAndHighlight وصل شد؛ وضعیت anchor و root و snapshot قبل و بعد از پیمایش از repository تازه خوانده می‌شود و متن live در مقصد و هر paint تطبیق داده می‌شود. مستطیل‌های واقعی سطرها از selectable ادیتور و shiftWithBaseOffset به viewport تبدیل و clip می‌شوند؛ بدون تغییر selection، focus، سند یا تقریب offset. در صورت دادهٔ تاریخی، جایگزینی خودکار بازه نداریم و دکمهٔ قبلی رفتن به بلوک مستقل است. نشانگر موقت دوثانیه‌ای است و highlight دائمی متن/CRDT نیست.
- دو پوشش منطقی/هندسه در document_discussion_navigation_test.dart و چهار JSON parse؛ Flutter SDK/checkout محلی در اتصال GitHub در دسترس نبود؛ flutter test test/unit_test/document_discussion_navigation_test.dart test/unit_test/discussion_text_anchor_test.dart، analyze/build و QA واقعی RTL، چندسطر، scrolling، virtualization و موبایل اجرا نشده‌اند. موتور editor و Wiki/backend تغییر نکرد؛ P10 باز است.


## P10.01 — مقایسهٔ تصویری دو نسخهٔ وب
- پیش‌نمایش تاریخی وب با چیدمان یکپارچه و کنارهم، شمارهٔ خط واقعی هر نسخه، شمار خط‌های حذف/اضافه، فیلتر فقط تغییرات و وضعیت بدون اختلاف متنی گسترش یافت. ردیف‌های برابر LCS هم‌تراز و داخل hunk تغییر، خانه‌های خالی حفظ می‌شوند؛ هم‌ردیفی به معنی ID مشترک بلوک نیست. نمایش متن RTL/dir=auto و ترتیب ستون‌ها جهت زبان رابط را رعایت می‌کند. در preview محدود، کنترل diff غیرفعال می‌ماند؛ محتوای خارجی placeholder و قالب‌بندی تاریخی هنوز مقایسه نمی‌شوند. هیچ سند زنده/سرویس sync/restore فراخوانی نشد.
- دو تست Jest برای ترتیب/شماره‌گذاری و کنترل UI و JSON فارسی/انگلیسی parse اضافه شدند؛ Jest/TypeScript build در اتصال GitHub اجرا نشده و QA RTL/mobile/keyboard باز است. قدم بعد: diff قالب‌بندی امن و Suggested Edits با مجوز و CAS؛ Cloud restore همچنان بسته است.

## سایت فروش هم‌بافت — تفکیک تعرفه‌ها
- صفحهٔ فارسی و راست‌چین `/plans` و پیوند آن از منو، پانوشت و خانه اضافه شد. ماشین‌حساب AppFlowy از خانهٔ هم‌بافت برداشته شد؛ مسیر موروثی `/pricing` و دریافت تعرفهٔ Cloud باقی ماند، با توضیح صریح دربارهٔ AppFlowy. پیشنهاد قیمت موروثی از JSON-LD مشترک حذف شد؛ سایر فرادادهٔ موروثی هنوز نیاز به بازبینی دارد. هیچ نرخ، پیشنهاد ساختاریافته، درگاه پرداخت یا پلن تازه‌ای برای هم‌بافت ثبت نشده است.
- تست Cypress در `apps/website/cypress/e2e/home-fa.cy.ts` مسیرهای ناوبری، صفحهٔ موبایل، باز شدن پرسش و نبود پیشنهاد پرداخت را می‌سنجد؛ نتیجه در Website Persian Smoke همین کامیت ثبت می‌شود. انتشار و آدرس واقعی محصول جداست. قدم بعد: حذف انتساب گواهی و نظر مشتریان AppFlowy از بازاریابی هم‌بافت.

- پیوند سادهٔ منوی دسکتاپ به anchor واقعی تبدیل شد تا به آماده‌شدن جاوااسکریپت وابسته نباشد. تست برای کامپایل اولین بازدید از `/plans` در Next dev فرصت کافی می‌دهد.

## W01 — نمایش تخت زیرتسک‌ها در Grid وب
- مانند گزینهٔ Flattened list در راهنمای [Notion](https://www.notion.com/help/tasks-and-dependencies)، در Grid مستقلِ قابل‌ویرایش می‌توان ردیف‌های والد و فرزند را بدون تورفتگی و در ترتیب فیلتر/مرتب‌سازی همان نما دید. حالت موقت، مستقل از داده و محدود به همان نما/فضای کار/نشست است. گروه‌ها مستقل‌اند؛ جست‌وجو فقط ردیف‌های مطابق را می‌دهد. برگشت به حالت درختی جمع‌وبازشدن قبلی را حفظ می‌کند. این حالت امکان جابه‌جایی، حذف، بازوالدگذاری یا دسترسی تازه ایجاد نمی‌کند و در حالت‌های embed، داشبورد و تاریخچه اضافه نشده است.
- مسیر `GridProvider`، `GridSubItemDisplay`، `useRenderRows` و آزمون `GridProvider.interactions.test.tsx` در Web Native Parity CI. ذخیرهٔ این تنظیم، گزینه‌های Include و تعمیم به نماهای دیگر بازند؛ مرورگر و هم‌زمانی Cloud تأیید نشده‌اند.

## W01 — نمایش تخت زیرتسک‌ها در Grid اپ نصبی
- انتقال رفتار وب `a5875d45` (۵۴۷ Jest) به Grid مستقل دسکتاپ و موبایل Flutter: با دسترسی ویرایش و ساختار زیرتسک فعال، دکمهٔ «نمایش زیرتسک‌ها به‌صورت ردیف جدا» ردیف‌های مجاز فعلی را در ترتیب فعلی و بدون تورفتگی نشان می‌دهد. گروه‌ها، انتخاب، تنظیمات درخت و قرارداد metadata حفظ می‌شوند؛ جابه‌جایی ردیف قفل می‌ماند. تا وقتی لازم نیست چیزی ذخیره یا همگام نمی‌شود و embed وارد حالت تخت نمی‌شود.
- مسیر `sub_item_tree.dart`، `grid_inline_sub_items.dart` و Grid دسکتاپ/موبایل. سناریوی ترتیب، فیلتر و بازگشت به شاخه‌های بسته در Installed Formula Parity اجرا می‌شود. تست واقعی Flutter و دستگاه تأیید نشده؛ بیلد قبلی Linux در RocksDB و پیش‌نیاز iOS در cargo-lipo متوقف شده‌اند.

## سایت فروش هم‌بافت — راهنمای شروع بدون ادعاهای موروثی
- خانهٔ فارسی و راست‌چین با نمونهٔ مشخصاً نمایشی پروژه و پرسش‌وپاسخ راه‌اندازی جای اسلاید و بخش‌های موروثی مشتریان، آمار، گواهی، اتصال‌ها و امکانات سازمانی را گرفت. شروع وب فقط به مقصد HTTPS تنظیم‌شدهٔ هم‌بافت وصل می‌شود؛ بدون پیکربندی، نبود لینک را روشن می‌گوید. هدایت خودکار از روی توکن مرورگر در خانه دیگر اجرا نمی‌شود.
- مسیرهای دیگر، کد موروثی، اعتبار منبع و متن حق مؤلف AppFlowy در فوتر باقی‌اند. Cypress خانهٔ فارسی، نمونه و پرسش‌ها در عرض موبایل و دو حالت پیکربندی را می‌سنجد. JSON-LD/نقشهٔ سایت موروثی و میزبان واقعی هنوز بازند؛ انتشار واقعی انجام یا تأیید نشده است.

## W01 — انتخاب نوع ردیف در نمایش تخت زیرتسک‌های وب
- سه حالت راهنمای [Notion](https://www.notion.com/help/tasks-and-dependencies) در نمایش تخت Grid مستقل: والد و زیرتسک، فقط والد، فقط زیرتسک. طبقه‌بندی با رابطهٔ موجود، بعد از فیلتر و جست‌وجو و مستقل در هر گروه انجام می‌شود. زیرتسکِ بی‌والدِ نمایان در حالت والد ظاهر نمی‌شود؛ شمار والد از فرزندان مستقیم و مجازِ همان گروه و نتیجهٔ فیلتر است. در حالت فقط زیرتسک، افزودن ردیف عادیِ انتهای جدول پنهان است؛ مقدار جمع مشترک در زیرمجموعهٔ موقت نمایش داده یا بازنویسی نمی‌شود.
- انتخاب نوع ردیف محلی است؛ داده و metadata یا فیلترهای ذخیره‌شده عوض نمی‌شوند. آزمون GridProvider ترتیب، گروه‌ها، نتیجهٔ جست‌وجو و برگشت به حالت درختی را می‌سنجد. نمای تو‌در‌تو، Cloud، مرورگر و ذخیرهٔ این تنظیم بازند.

## نسخهٔ نصبی — رفع موانع بررسی Flutter
- در Flutter-CI روی `d7a1e093` مرحلهٔ تحلیل macOS به ۱۱ خطای موجود رسید: تعارض TextDirection دعوت، نوع کلاینت نقشه، ابهام extension درج تصویر در آزمون و helperهای در دسترس نبودۀ semantics یا PointerDeviceKind. واردکردن نوع‌ها و قرارداد Client و آزمون‌ها با API عمومی SDK اصلاح شد؛ کارت دسکتاپ همان کنش قبلی را با نقش معنایی دکمه ارائه می‌کند. هیچ assertion یا بررسی build حذف یا نادیده گرفته نشده است.
- مسیر مستقل Installed UI Checks با Flutter 3.27.4 آزمون‌های نقش و فعال‌سازی کارت و گزینه‌های تنظیمات را بدون وابستگی به بیلد Rust اجرا می‌کند. Flutter-CI کامل جداست؛ مشکل RocksDB در Linux و ناسازگاری ابزار cargo-lipo در iOS در این مرحله تغییر نکردند. تأیید خروجی نصب یا اجرا روی دستگاه باز است.

- اجرای نخست Installed UI Checks به assertهای رابط رسید، ولی ثبت SemanticsHandle اضافه باعث خطای پایان تست شد. handle پیش‌فرض Flutter 3.27.4 فعال است؛ handle اضافی حذف شد و بررسی‌های نقش، label، Tap و کلیدها باقی ماندند.

## سایت فروش هم‌بافت — هویت لینک و فرادادهٔ جست‌وجو
- خانه و تعرفه canonical و فرادادهٔ اشتراک‌گذاری مختص هم‌بافت و نشان اصلی SVG دارند. نشانی عمومی فقط از HTTPS تأییدشدهٔ `NEXT_PUBLIC_HAMBAFT_SITE_URL` می‌آید؛ نه از آدرس برنامه، دامنهٔ AppFlowy، یا Host کاربر. در نبود نشانی معتبر، canonical و og:url اعلام نمی‌شوند و صفحه noindex است. محیط توسعه و پیش‌نمایش نیز noindex می‌ماند.
- JSON-LD سراسریِ سازمان، محصول و اطلاعات تماس AppFlowy حذف شد؛ دو صفحهٔ برند اطلاعات سادهٔ فارسی بدون قیمت یا ادعای تجاری دارند. فرادادهٔ اختصاصی مسیرهای موروثی و اعتبار منبع پابرجاست. تست Cypress حالت‌های نبود نشانی، نمونهٔ معتبر و نشانی AppFlowy را می‌سنجد. نقشهٔ سایت قدیمی در prebuild با اسکریپت انتشار بازتولید می‌شود و در این مرحله تغییر نکرد. دامنهٔ واقعی و ثبت در ابزار جست‌وجو تأیید نشده‌اند.

- آزمون نشانی خانه canonical و og:url را با URL نرمال می‌کند، چون Next ریشهٔ دامنه را در خروجی متادیتا بدون اسلش پایانی می‌نویسد؛ بررسی پروتکل، میزبان و مسیر دقیق باقی است.

## W01.10 — بازگشت به آخرین تاریخ تقویم وب
- مانند رفتار توصیف‌شده در [راهنمای Notion](https://www.notion.com/help/calendars)، تقویم مستقلِ حساب کاربر تاریخ آخرین بازهٔ دیده‌شده را در همان مرورگر حفظ می‌کند. کلید مجزا برای کاربر، فضای کار و نمای دیتابیس است؛ تاریخ به‌صورت روز محلی ذخیره می‌شود تا جابه‌جایی UTC/Civil و نمایش جلالی مشکل ایجاد نکند. هیچ رویداد، تنظیم مشترک یا اطلاعات حساب روی سرور تغییر نمی‌کند.
- مسیر `CalendarContent` و رویداد `datesSet`، احراز حالت مستقل در `FullCalendar` و آزمون‌های ذخیره/بازگشایی، تاریخ نامعتبر و جداسازی نمای عمومی، تاریخچه، داشبورد و embed در `FullCalendar.focus.test.tsx`. در مرورگرهای بدون storage عملکرد عادی حفظ می‌شود. حافظه بین دستگاه‌ها همگام نیست؛ اجرای مرورگر و Cloud باز است.

## نسخهٔ نصبی — قرارداد کلاینت نقشه
- Flutter-CI ویندوز روی `e76e995c` نشان داد ۱۰ خطای قبلی دیگر دیده نمی‌شوند، اما `NetworkTileProvider` نسخهٔ پین‌شده `BaseClient` می‌خواهد، نه `Client`. امضای هر دو شاخه اصلاح و انتقال درخواست/stream/بستن کلاینت در شاخهٔ مرورگر به wrapper سازگار سپرده شد. سیاست Cache و کلاینت واقعی IO عوض نشد.
- آزمون `map_tile_provider_contract_test.dart` در Installed UI Checks سازگاری با نوع واقعی flutter_map و عبور header، پاسخ و close را بدون ترافیک بیرونی می‌سنجد. بیلد کامل Linux/iOS، دستگاه و نقشهٔ زنده جداگانه‌اند.

- نتیجهٔ آزمون قرارداد نقشه جدا از تست‌های دسترس‌پذیری ثبت می‌شود. در صورت شکست، خلاصهٔ نخستین خطا در مرحلهٔ CI می‌آید تا بدون دسترسی به کامل لاگ هم علت قابل مشاهده باشد؛ وضعیت خطا حفظ می‌شود.

- آزمون هدفمند در محیط بدون تولید asset هنگام import کل ماژول کش به فایل تولیدی `flowy_svgs.g.dart` رسید. adapter واقعی به ماژول کم‌وابستگی منتقل شد تا همان کد تولید، قرارداد flutter_map و انتقال درخواست/بستن را مستقل از backend و assets بسنجیم.

## سایت فروش هم‌بافت — نسخه‌ها و دانلود
- صفحهٔ `/download` فارسی و راست‌چین، مقصد نسخهٔ وب هم‌بافت و وضعیت نسخه‌های مک، ویندوز، لینوکس، iOS و اندروید را جدا و روشن نشان می‌دهد. در انتشارهای مخزن نصب‌کنندهٔ هم‌بافت پیدا نشد؛ صفحه لینک نصب ساختگی یا AppFlowy به اسم هم‌بافت ندارد. AppFlowy فقط با پیوند رسمی و برچسب جداست. fragmentهای قدیمی منو و فوتر باقی‌اند.
- عنوان و فراداده از تنظیم دامنهٔ هم‌بافت پیروی می‌کنند. Cypress مسیر نسخهٔ وب، پنج وضعیت نصب، پیوند AppFlowy و چیدمان موبایل را بررسی می‌کند. فایل نصب، فروشگاه برنامه، دامنه و انتشار واقعی تغییر نکردند.

## W01.11 — ترتیب مستقل ستون‌های جدول تایم‌لاین وب
- مانند امکان مرتب‌کردن ستون‌های جدول در [Notion](https://www.notion.com/help/timelines)، در مسیر تنظیمات جدول کناری می‌توان هر ستون فعال را با «انتقال به قبل/بعد» جابه‌جا کرد. کنترل‌ها با منوی صفحه‌کلید و RTL کار می‌کنند. عنوان ثابت است، ستون‌های پنهان/ناموجود جابه‌جا یا خودکار آشکار نمی‌شوند و افزودن ستون، ترتیب سفارشی بقیه را reset نمی‌کند.
- مسیر نوشتن، ترتیب زندهٔ همان view را در تراکنش موجود می‌خواند، مجوز خواندنی/تاریخچه/عمومی را رعایت می‌کند و تنها کلید ستون‌های جدول را تغییر می‌دهد؛ Y.Array نصبی حفظ می‌شود. تست واقعی Yjs و آزمون منو در Web Native Parity CI؛ کشیدن مستقیم سرستون و آزمون مرورگر/چندکاربره بازند.

## W01.10 — بازگشت به آخرین ماه تقویم نسخهٔ نصبی
- انتقال رفتار وب `3ce23fa7` (۵۵۳ تست) به تقویم مستقلِ ماهانهٔ Flutter. آخرین ماه برای همان حساب، فضای کار و نما در حافظهٔ محلی دستگاه می‌ماند؛ تاریخ روز محلی برای بازیابی در محور جلالی/میلادی تبدیل می‌شود. در embed غیرفعال است؛ تعویض حساب/فضای کار و بستن نما، خواندن و نوشتن دیررس را بی‌اثر می‌کند. خواندن دیررس پس از جابه‌جایی کاربر ماه را بازنمی‌گرداند. رویداد و تنظیم مشترک تغییر نکرد.
- مسیر `CalendarPage` و `calendar_month_memory.dart`. سناریوی بررسی تاریخ نامعتبر، صفحهٔ درست جلالی/میلادی و بی‌اثر شدن نشست قبلی در Installed Formula Parity؛ Flutter روی دستگاه، SharedPreferences واقعی، و بیلد کامل جداگانه بررسی می‌شوند.

## سایت فروش هم‌بافت — قالب‌های شروع فارسی
- صفحهٔ `/starter-kits` برای مدیریت پروژه و تقویم انتشار محتوا، فایل واقعی CSV فارسی UTF-8 و ستون‌ها/نمونه را ارائه می‌کند. مسیرهای برند به صفحهٔ هم‌بافت می‌روند؛ فهرست موروثی `/templates` با نام AppFlowy جدا و سالم است. فایل‌ها قیمت، خرید، نصب خودکار نما یا اتوماسیون ندارند.
- واردکردن CSV به Grid در کد ImportDialog و سرویس وب وجود دارد و به مجوز و سرویس فعال نیاز دارد؛ سایت به‌جای کاربر چیزی وارد نمی‌کند. Cypress پاسخ HTTP و ساختار هر فایل، ناوبری، RTL و فراداده را می‌سنجد؛ واردکردن روی فضای کار واقعی یا انتشار سایت تأیید نشده است.

## W01.11 — سقف نمایش کارها در تایم‌لاین وب
- کنترل محلی «تعداد کارهای نمایان» در تایم‌لاین مستقل حساب، با الهام از Load limit در [Notion](https://www.notion.com/help/timelines)، همه یا ۱۰/۲۵/۵۰/۱۰۰ کار اول را بعد از فیلتر، ترتیب و گروه‌بندی نشان می‌دهد. کار تکراری در گروه دیگر یک سهم دارد. سرگروه‌های بسته برای بازکردن حفظ می‌شوند. شمار کنار کنترل نمایش داده می‌شود و تغییر نما به داده یا تنظیم مشترک دست نمی‌زند.
- وقتی سقف واقعاً ردیف‌ها را محدود می‌کند، مرور و بازکردن صفحه ممکن است اما drag، ساخت ردیف، جمع و عملیات دسته‌ای در نمای کوتاه‌شده اجرا نمی‌شوند. این سقف فقط نمایش است، نه محدودکردن خواندن سرور یا ذخیرهٔ ترجیحات. گروه‌ها، مجوز و شمار در آزمون هدفمند؛ مرورگر و Cloud بازند.

## W01 — انتخاب نوع ردیف در نمایش تخت زیرتسک‌های اپ نصبی
- انتقال وب `eb287ef6` به جدول مستقل Flutter: فهرست موقتِ والد و زیرتسک، فقط والد یا فقط زیرتسک، روی همان نتیجهٔ مجازِ فیلتر و مرتب‌سازی کار می‌کند. شمار فرزندان مستقیم فقط از نتیجهٔ قابل‌نمایش همان گروه گرفته می‌شود. در حالت فقط زیرتسک، مسیر افزودن عادی از پایین جدول پنهان است؛ محاسبهٔ جمع مشترک در زیرمجموعهٔ موقت نمایش داده نمی‌شود. مجوز ویرایش و شرط نمایش تخت حفظ می‌شود، و metadata یا ارتباط‌ها بازنویسی نمی‌شوند.
- آزمون Dart طبقه‌بندی، دادهٔ فیلترشده و حفظ ساختار را می‌سنجد؛ یک آزمون Widget برای انتخاب واقعی حالت در RTL در Installed UI Checks اضافه شده است. گروه‌بندی نشست واقعی، دستگاه و بیلد کامل جداگانه بررسی می‌شوند.

## سایت فروش هم‌بافت — نقشهٔ سایت و راهنمای خزنده
- مسیرهای عمومی `/sitemap.xml` و `/robots.txt` از فهرست صفحات برند و نشانی HTTPS تنظیم‌شدهٔ هم‌بافت تولید می‌شوند. فقط خانه، تعرفه، دانلود و قالب شروع در نقشه‌اند؛ نشانی موروثی وارد نمی‌شود. در نبود نشانی معتبر نقشه خالی است؛ در پیش‌نمایش مسیر نقشه به خزنده اعلام نمی‌شود. سیاست noindex فراداده به قوت خود باقی است.
- دو فایل قدیمی بدون تغییر محتوا به `scripts/legacy-seo/` منتقل شدند و اسکریپت‌های تولید، اعتبارسنجی، QA قالب، CI و راهنما به همان مسیر اشاره می‌کنند. Cypress مسیرها را در سه حالت پیکربندی و آزمون Node تصمیم انتشار/پیش‌نمایش را می‌سنجد؛ میزبان واقعی، انتشار و ثبت در ابزار جست‌وجو جداگانه‌اند.

## وب P13 — مرور منابع در پاسخ جست‌وجوی هوش مصنوعی
- دکمهٔ منابع حتی برای پاسخ جمع‌شده در دسترس است؛ تعداد منبع‌های قابل بازکردن و تعداد منبع‌های ذکرشدهٔ بی‌مسیر جدا هستند. ارجاع موجود همان صفحه یا ردیف را باز می‌کند؛ گزارش منبع صفر از منبع حل‌نشده متمایز است.
- مرور منبع درخواست تازه یا تغییر دامنه، اتصال یا ACL ایجاد نمی‌کند. آزمون SearchAIOverview پوشش متن بلند، مسیر ردیف و گزارش بدون منبع را می‌سنجد؛ Cloud و مرورگر واقعی جداگانه‌اند.

## نسخهٔ نصبی — دستگیرهٔ منطقی عرض ستون جدول
- رفتار وب ۶۰c۵۳۷۲۲ در هدر Flutter منتقل شد: دستگیره در انتهای منطقی ستون، جهت دلتا ثابت تا پایان حرکت، و رد تغییر در لغو/فرار/تغییر میدان یا دسترسی. قبل از ذخیره ACL و قفل نمای واقعی دوباره بررسی می‌شود؛ تنظیم همان ستون و حداقل پیشین ۵۰ پیکسل حفظ‌اند.
- آزمون Flutter دستگیرهٔ واقعی را در جهت راست‌به‌چپ و چپ‌به‌راست و لغو هنگام تغییر مجوز/ستون یا Escape/لغو اشاره‌گر بررسی می‌کند. این پوشش سرویس واقعی و خروجی کامل نصب نیست.

## سایت فروش هم‌بافت — کاربرد پیگیری درخواست مشتری
- صفحهٔ فارسی/RTL `/use-cases/customer-follow-up` با سه گام عملی، جدول نمایشی مطابق فایل و دکمهٔ دریافت CSV واقعی اضافه شد؛ از کاربردها، کارت قالب و نقشهٔ سایت قابل پیدا کردن است. بدون اتصال فروش، ارسال، یادآوری یا ادعای انتشار.
- Cypress مسیر موبایل، جهت و عرض، پیوند راهنما و قالب، پاسخ فایل و نقشهٔ سایت را می‌سنجد. اجرای تولیدی/سایت زنده در گزارش جداست.

## وب P04 — ویرایش Relation یک‌طرفه در نمای فهرست
- از خود ردیف List، فیلد Relation یک‌طرفهٔ از قبل تنظیم‌شده، ردیف موجود مقصد را پیوند می‌دهد یا جدا می‌کند. دسترسی صریح، ردیف بارشده، نمای زنده و مقصد ثابت لازم‌اند. انتخاب یا ساخت دیتابیس/ردیف مقصد، Relation دوطرفه و تغییر ساختار از این مسیر فعال نشده‌اند.
- همان سلکتور و dispatcher مشترک استفاده می‌شوند؛ مقصد اولیه در لحظهٔ ارسال و قبل از نوشتن دوباره اعتبارسنجی می‌شود. آزمون فهرست، منو و مدل Yjs روی رفتار و نبود نوشتن در مقصد اجرا می‌شود؛ مرورگر واقعی و Cloud چندحساب بازند.

## وب P13 — بازبینی متن اولیه در ویرایش AI
- بهبود، اصلاح املا و کوتاه/بلندکردن متن انتخاب‌شده پس از دریافت پاسخ کامل دارای مرور متن اولیه‌اند. فقط ۴۰۰۰ واحد UTF-16 بدون بریدن نویسهٔ جفتی و بدون HTML؛ نمایش وابسته به سند و قرارداد همان درخواست است. فراخوانی مدل یا اعمال خودکار جدیدی وجود ندارد و متن فقط در نشست بازبینی نگهداری می‌شود.
- آزمون provider با stream ساختگی، حالت سند کامل، پایان نشست و تغییر سند و عدم نوشتن/ارسال دوباره را پوشش می‌دهد. ذخیرهٔ مرور جدید، validation جایگزینی در گیر هم‌زمان و استفادهٔ مدل واقعی جزو این گام نیستند.

## نسخهٔ نصبی — جست‌وجوی دو سر وابستگی در تایم‌لاین
- جست‌وجوی فهرست وابستگی‌ها مانند وب چند واژه را بر اساس هر دو عنوان همان پیوند بررسی می‌کند؛ ترتیب تایپ مهم نیست و رقم فارسی/انگلیسی و نیم‌فاصله حفظ می‌شوند. عنوان خالی با برچسب نمایشی جست‌وجو می‌شود و ورودی حداکثر ۱۲۰ نویسه است.
- آزمون Flutter روی خود پنجره، ترکیب دو عنوان، ناهماهنگی میان دو پیوند، بازکردن همان ردیف، عنوان سفید و سقف ورودی را می‌سنجد. دامنهٔ گراف، نوشتن وابستگی، دادهٔ وب یا ساخت فایل نصب عوض نشده‌اند. ویرگول trailing در هدر ستون نیز اصلاح شد.

## سایت فروش هم‌بافت — تازه‌ها، جدا از AppFlowy
- مسیر فارسی و RTL `/updates` چهار تغییر تأییدشده در کد را با روز شمسی و تفکیک نسخهٔ وب/نصبی نشان می‌دهد. منبع فنی در مخزن: `8f9c1950` (فهرست)، `c344c7df` (مرور AI)، `95ea5376` (تایم‌لاین نصبی)، `16382054` (راهنمای پیگیری). شمارهٔ نسخه، فایل نصب و انتشار عمومی اعلام نشده‌اند.
- از منوی منابع، فوتر، صفحهٔ نسخه‌ها و sitemap قابل یافتن است. مسیر انتشار AppFlowy جداست و تغییر نکرد. Cypress مسیر موبایل و این تفکیک را می‌سنجد؛ تأیید انتشار جداست.

## وب P04 — فیلتر تداخل در فهرست وابستگی‌های تایم‌لاین
- «فقط تداخل‌ها» روی وابستگی‌های قابل نمایش همان نما، با همان تشخیص موجود و شمار محلی کار می‌کند. با جست‌وجوی دو عنوان قابل ترکیب است؛ پس از بازکردن دوباره خاموش است. نبود تداخل در دادهٔ قابل نمایش با بی‌نتیجه‌بودن جست‌وجو فرق دارد.
- هیچ موعد، ترتیب یا رابطه‌ای تغییر نمی‌کند. آزمون UI دامنهٔ قابل نمایش، جست‌وجو، تغییر زنده و بازنشانی را بررسی می‌کند؛ مرورگر و Cloud واقعی جدا هستند.

## وب P13 — کنترل مقصد پیش از پذیرش پیشنهاد AI
- بازنویسی متن انتخاب‌شده فقط با همان بازه و قطعهٔ دقیق Slate، همان سند/ریشه/فضای کار و دسترسی ویرایش اعمال می‌شود؛ انتخاب هم‌نام در بلاک دیگر و تغییر متن رد می‌شوند. در صورت رد، پیش‌نمایش محلی برای مرور می‌ماند. اجرای دوباره خودکار یا scope تازهٔ داده اضافه نشده است.
- fixture واقعی Slate برای span/ویرایش هم‌زمان و stream ساختگی برای پذیرش/درج پوشش دارند؛ Cloud، همگام‌سازی واقعی چنداکانتی و مدل زنده آزموده نشده‌اند.

## نسخهٔ نصبی — فیلتر تداخل‌های فهرست وابستگی تایم‌لاین
- فیلتر وب b289c612 به فهرست واقعی Flutter منتقل شد. ابتدا همهٔ پیوندهای همین فهرست نمایش داده می‌شوند؛ می‌توان فقط تداخل‌ها را دید یا آن را با جست‌وجو ترکیب کرد. شمار فقط از روابط قابل نمایش گرفته می‌شود؛ محدودیت ۲۰۰ و منع بازکردن ردیف پس از تغییر دسترسی حفظ‌اند. موعد و داده تغییر نمی‌کنند.
- آزمون ویجت RTL جست‌وجو، روشن/خاموش، فهرست محدود و مسیردهی همان کار را می‌سنجد. بیلد کامل، تست روی دستگاه و همگام‌سازی Cloud جدا هستند.

## سایت فروش هم‌بافت — جست‌وجوی موضوع در راهنمای فارسی
- در `/help` جست‌وجوی سمت مرورگر برچسب و واژه‌های مربوط به پنج موضوع واقعی را یکدست می‌کند و نتیجه به بخش همان صفحه می‌رود. ناوبری عادی و پیوندهای قبلی مانده‌اند؛ مدل، API و ثبت عبارت جست‌وجو وجود ندارد.
- آزمون Cypress روی موبایل، تفاوت املای فارسی/عربی، عبارت CSV، حالت بی‌نتیجه، بازگشت فوکوس و نبود درخواست جست‌وجو را می‌سنجد؛ استقرار زنده جداست.

## وب P04 — ترتیب ویژگی‌های List با صفحه‌کلید
- مسیر موجود «ویژگی‌ها» در نمای فهرست حفظ شد. با فوکوس ویژگی، Alt + بالا/پایین همان ترتیب نمای زنده را تغییر می‌دهد؛ عنوان، visibility و ساختار مشترک دست‌نخورده‌اند. مسیر drag قدیمی عوض نشده است. مجوز صریح و جاری و نمای غیرتاریخی لازم‌اند؛ فیلد ناموجود یا ترتیب مبهم بدون تغییر می‌ماند.
- آزمون UI کلید و فوکوس، بدون تغییر visibility، و آزمون Yjs خود field_orders اجرا می‌شوند. مرورگر زنده، ابزار کمکی و همگام‌سازی چندحساب جدا هستند. مبنای تعامل: https://www.notion.com/help/lists

## وب P13 — منابع پاسخ گفت‌وگو در صفحهٔ کوچک
- فهرست ارجاع‌های پاسخ AI که در موبایل پنهان بود، حالا با یک دکمه باز می‌شود. دسکتاپ همچنان از ابتدا باز است؛ یک فهرست رندر می‌شود و لینک وب و مسیر دقیق صفحه/ردیف مطابق قرارداد موجودند. هیچ گسترش دامنه، مدل یا API جدیدی وجود ندارد.
- Jest کنترل موبایل/دسکتاپ، یک فهرست مشترک، مسیردهی منبع و لینک‌های مجاز را می‌سنجد. رندر دستگاه واقعی و Cloud جدا هستند.

## نسخهٔ نصبی — کلیدهای ترتیب ویژگی‌های List
- رفتار وب 98ddd9d6 به منوی ویژگی‌های List نصبی منتقل شد. Alt و بالا/پایین در همان ردیف، مقصد همسایه را از ترتیب کامل view می‌گیرد، نه نتیجهٔ جست‌وجو. عنوان و visibility ثابت می‌مانند. قفل، مجوز و همسایهٔ جاری پیش از event موجود Rust بازبینی می‌شوند؛ نوشتن metadata دیگر یا دیتابیس جدید ندارد.
- آزمون Flutter میان‌بر RTL روی کنترل فوکوس‌پذیر، حالت بدون دسترسی و انتخاب همسایه را می‌سنجد؛ Cloud، منوی کامل روی دستگاه و خروجی نصب جدا هستند.

## سایت فروش هم‌بافت — تصویرهای محلی در منوی منابع
- کارت‌های پیشنهادی با سه تصویر برداری اصلی و هم‌مبدأ، به راهنمای پروژه، شروع کار و قالب‌های فارسی هم‌بافت وصل شدند. مستندات AppFlowy همچنان جدا و با نام خودش‌اند؛ تصویرهای موروثی از مخزن حذف نشدند. بنر موبایل به‌جای نشانگر کاروسل غیرعملی یک پیوند مستقیم دارد.
- آزمون Cypress بارگذاری واقعی تصویر در نمای موبایل و کارکرد پیوند در خطای ۴۰۴ را می‌سنجد. آزمون بستهٔ تولیدی MIME و ابعاد سه SVG را کنترل می‌کند؛ تصاویر محیط واقعی کاربر جدا هستند.

## وب P05 — دقت منفی تابع round
- مطابق نمونهٔ [مرجع رسمی Notion](https://www.notion.com/help/formula-syntax)، `round(1234, -2)` حالا ۱۲۰۰ می‌دهد. مقدارهای نیمه به سمت مثبت گرد می‌شوند؛ مسیر دقیق ده‌دهی، پیش‌فرض و رفتار اعشار مثبت حفظ‌اند. مقدار اصلی ردیف بازنویسی نمی‌شود.
- آزمون مفسر واقعی مثال رسمی، بودجهٔ بزرگ، عدد منفی، رقم فارسی و کران‌های اعداد را می‌سنجد. Rust، برنامهٔ نصبی و Cloud در این گام تغییر نکردند.

## وب P13 — شمار شفاف منبع در انتخاب‌گر گفت‌وگو
- شمار کوچک فقط منبع انتخاب‌شدهٔ قابل مرور در درخت فعلی را می‌شمارد. ارجاع‌های ثبت‌شدهٔ خارج از درخت تنها به صورت تعداد جدا دیده می‌شوند، نه نام و شناسه؛ دربارهٔ استفادهٔ آن‌ها در مدل ادعایی نمی‌شود. قرارداد حفظ شناسه، flush و ACL قبلی عوض نشده است.
- آزمون UI شمار فارسی، پاک‌شدن جست‌وجو هنگام بستن، عدم نوشتن در مرور و حفظ ارجاع موقع ویرایش مجاز را بررسی می‌کند. Cloud و مدل واقعی جدا هستند.

## نسخهٔ نصبی — round با دقت منفی و گرد کردن ده‌دهی
- منطق وب `9d9bd3ff` به مفسر واقعی Dart منتقل شد: دقت منفی، گرد کردن به دهگان/صدگان و نیمه‌ها به سمت مثبت. برای جلوگیری از خطای ضریب شناور از نمایش کوتاه ده‌دهی استفاده می‌شود؛ عدد ردیف یا قرارداد ذخیره تغییر نمی‌کند.
- اجرای مستقل مفسر روی نمونهٔ رسمی، عدد فارسی، مقادیر بزرگ، نیمهٔ منفی، اعشار و ورودی خالی پوشش دارد. خروجی نصبی، sync و Cloud جدا هستند.

## سایت فروش هم‌بافت — تفکیک ورودی مستقیم تعرفهٔ AppFlowy
- مسیر قدیمی `/pricing` دست‌نخورده از نظر قیمت/پرداخت باقی مانده ولی پیش از جدول، اطلاع فارسی و پیوند مستقیم به تعرفهٔ هم‌بافت دارد. این صفحه در نمایهٔ هم‌بافت وارد نمی‌شود و نشانی مرجع، صفحهٔ رسمی AppFlowy است. قیمت یا شرایط هم‌بافت اعلام نشده است.
- Cypress ورودی مستقیم و بازگشت به `/plans` و تفاوت برندها را می‌سنجد؛ بررسی loopback بیلد تولیدی، نشانی و noindex را از HTML واقعی می‌خواند. انتشار زنده و رفتار خزنده جدا هستند.

## وب P04 — مرور جداگانهٔ اسپرینت فعال و بک‌لاگ
- در پنل اسپرینت Grid، حالت «اسپرینت فعال» و «فقط بک‌لاگ» فقط تسک‌های قابل نمایش همان نما را مرور می‌کنند. حالت همه پیش‌فرض و phase از دادهٔ موجود خوانده می‌شود؛ تاریخ، تسک و عضویت تغییر نمی‌کنند. منبع: https://www.notion.com/help/sprints
- آزمون UI حالت فعال، فیلتر ردیف خارج از نما، مسیر بازکردن تسک و حالت خالی را می‌سنجد. این معادل ساخت یا بستن اسپرینت و همگام‌سازی زنده نیست.

## وب P13 — کپی مستقل فهرست اقدام‌های جلسه
- انتقال دستی اقدام‌ها از بخش بازبینی خلاصه با یک دکمه: همان موارد محدودِ قابل مشاهده به صورت متن ساده، بدون ارجاع، رونویس، HTML یا بندهای نامرتبط. موفقیت/خطای clipboard اعلام می‌شود؛ مدل، فایل و رکورد تازه یا ارسال خارجی ندارد.
- آزمون واقعی بلوک Yjs و clipboard ساختگی، متن فارسی دقیق، مسیر رد دسترسی و نبود تغییر سند یا فراخوانی مدل را بررسی می‌کند. نگهداشت مرورگر واقعی جداست.

## نسخهٔ نصبی — مرور همهٔ تسک‌های قابل مشاهده در اسپرینت‌ها
- رفتار مرور عمومی وب `51c17ee4` به پنل موجود Flutter اضافه شد: «همهٔ تسک‌های این نما» فقط ردیف‌های کشِ نمای جاری را با عنوان اسپرینت یا بک‌لاگ نشان می‌دهد. انتخاب اسپرینت و مدیریت قبلی دست‌نخورده است؛ بخش مرور هیچ تغییری در تسک، وضعیت، فیلتر یا عضویت نمی‌دهد.
- آزمون Flutter ردیف خارج از نما، تغییر مجموعهٔ قابل نمایش، عضویت، جست‌وجوی فارسی و دو حالت خالی را می‌سنجد. بازکردن جزئیات ردیف از فهرست عمومی، اجرای روی دستگاه و نصب/Cloud جدا هستند.

## سایت فروش هم‌بافت — تفکیک لینک قدیمی انتشار AppFlowy
- در ورودی مستقیم `/what-is-new` پیش از خبرهای پروژهٔ اصلی، توضیح فارسی و پیوند به `/updates` دیده می‌شود. فهرست‌ها و لینک‌های اصلی عوض نشده‌اند؛ نبود داده با پیوند رسمی اعلام می‌شود. صفحهٔ قدیمی از نمایه خارج است و به نشانی رسمی AppFlowy ارجاع می‌دهد.
- Cypress مسیر مستقیم در موبایل و بازگشت به تازه‌های هم‌بافت را بررسی می‌کند. کنترل بستهٔ تولیدی، پاسخ مسیر و canonical/noindex را از HTML می‌خواند. این تغییر فایل نصب یا نسخهٔ آنلاین هم‌بافت منتشر نمی‌کند.

## وب P05 — میانگین و میانهٔ داده‌های عددی
- `mean` خطای جمع مقادیر با اندازه‌های بسیار متفاوت را کاهش می‌دهد و اگر جمع میانی از ظرفیت عدد عبور کند میانگین مقیاس‌شده می‌گیرد. `median` برای دو مقدار بزرگ هم‌علامت، به‌جای نتیجهٔ خالی نقطهٔ میانی متناهی می‌دهد. ذخیرهٔ مقدار، `sum`، گردکردن و قرارداد نوع تغییر نکردند.
- آزمون مفسر واقعی نمونه‌های ترکیب لیست و آرگومان [مرجع Notion](https://www.notion.com/help/formula-syntax)، حذف عدد کوچک در هزینه/اصلاح بزرگ متقابل، و حدهای عددی هم‌بافت را می‌سنجد. حدهای عددی Notion، Cloud و نسخهٔ نصبی در این گام تأیید نشده‌اند.

## وب P13 — تفاوت خطای دریافت و نبود مدل قابل انتخاب
- فهرست انتخاب مدل فقط گزینه‌های پاسخ واقعی سرویس را نشان می‌دهد. خطای دریافت دیگر گزینهٔ ساختگی Auto نمی‌سازد؛ تلاش دوباره اختیاری است و تنظیم قبلی بدون انتخاب صریح عوض نمی‌شود. فهرست بازهٔ پیشین بعد از تغییر درخواست‌کننده نمایش داده نمی‌شود.
- تست UI خطا، تلاش دوباره، پاسخ دیرهنگام، پاسخ خالی و جست‌وجوی بدون نتیجه را می‌سنجد. سیاست مدیر، هزینه، routing و مصرف مدل واقعی در این گام تغییر یا تأیید نشده‌اند. مرجع: https://www.notion.com/help/manage-ai-models-and-member-credit-spend

## نسخهٔ نصبی — دقت میانگین و میانه در مفسر Dart
- رفتار وب `6f91e310` به `mean` و نام معادل موجود `average` و همچنین `median` منتقل شد. جمع جبرانی از گم‌شدن مبلغ کوچک در خنثی‌سازی می‌کاهد و مسیر مقیاس‌شده/نقطهٔ میانی از سرریز اجتناب می‌کند. قرارداد نوع، دادهٔ ذخیره‌شده و مسیر `sum` تغییر نکردند.
- بررسی مستقل مفسر، ترکیب لیست و آرگومان، رقم فارسی، کران مثبت و منفی و مقادیر بسیار کوچک را پوشش می‌دهد؛ نصب، UI کامل، Cloud و Rust تغییر نکرده‌اند.

## سایت فروش هم‌بافت — قالب رایگان اقدام‌های جلسه
- کاربرد فارسی و RTL «پیگیری اقدام‌های جلسه» از فهرست کاربردها و قالب‌ها قابل دسترسی است؛ راهنمای سه‌مرحله‌ای، پیش‌نمایش سه ردیف فرضی و فایل CSV رایگان با تصمیم، اقدام، مسئول، موعد و وضعیت دارد. قالب دستی است؛ ضبط، تولید خلاصه، یادآوری یا ارسال پیام ندارد.
- آزمون موبایل مسیر کاربرد و جزئیات/قالب، تاریخچهٔ sitemap و محتوای دانلود را می‌سنجد؛ کنترل بستهٔ تولیدی صفحه و MIME و ساختار فایل را بررسی می‌کند. واردکردن روی حساب کاربر و انتشار زنده در این گام تأیید نشده‌اند. الهام ساختاری: https://www.notion.com/templates/category/free-meetings-templates

## وب P04 — جست‌وجوی ردیف با شکل نوشتاری فارسی
- جست‌وجوی ردیف دیتابیس روی عنوان و ستون‌های مجاز و نمای فید اکنون «ی/ي»، «ک/ك»، رقم فارسی/عربی/لاتین و نیم‌فاصله یا فاصله را یکسان مقایسه می‌کند. متن ذخیره‌شده، حدود دسترسی، ترتیب و فیلترهای نما عوض نمی‌شوند. جست‌وجوی سراسری و متن داخل صفحات جداست.
- آزمون Yjs واقعی عنوان و یادداشت، ستون مخفی، تطبیق جداگانهٔ هر ستون و ثبات مقدار ذخیره، و آزمون نمای فید ساخت کلید جست‌وجو را می‌سنجد. مفهوم جست‌وجوی دیتابیس: https://www.notion.com/help/search؛ همسانی دقیق فرم‌های نوشتاری Notion ادعا نمی‌شود.

## وب P13 — مرور فضای کاری و مجوزها پیش از تأیید اتصال
- کنار دکمهٔ تأیید در رضایت اتصال MCP، نام فضای کاری و فقط مجوزهای انتخاب‌شده با متن فارسی و مناسب صفحه‌خوان نمایش داده می‌شود. درخواست تأیید مالک صریحاً با اتصال فرق دارد؛ هنگام بارگیری، خطا یا پاسخ مربوط به فضای دیگر، خلاصه نشان داده نمی‌شود.
- آزمون UI تغییر زندهٔ انتخاب، نبود فراخوانی تا کلیک کاربر، وضعیت تأیید مالک و پاسخ نامرتبط را می‌سنجد. قرارداد سرور، مجوز پیش‌فرض، درخواست‌های واقعی و اتصال بیرونی تغییر نکرده‌اند. مرجع: https://www.notion.com/help/add-and-manage-connections-with-the-api

## نسخهٔ نصبی — بازکردن تسک از مرور اسپرینت
- مسیر بازکردن تسک وب `51c17ee4` به فهرست «همهٔ تسک‌های این نما» منتقل شد. انتخاب با شناسهٔ دقیق ردیف و پس از بررسی خواندن نما و حضور ردیف در کش جاری است. دسکتاپ از رخداد بازکردن ردیف موجود و موبایل از مسیر جزئیات فعلی استفاده می‌کند؛ داده و عضویت اسپرینت تغییر نمی‌کند.
- تست ویجت انتخاب ردیف دقیق، نبود ردیف پنهان و حالت بدون ناوبری را بررسی می‌کند. ناوبری واقعی دستگاه، Cloud و فایل نصب تازه جدا هستند.

## سایت فروش هم‌بافت — چک‌لیست تعاملی آزمون انتقال
- چهار گام راهنمای آزمایش انتقال از Notion قابل علامت‌زدن‌اند و شمار فارسی و پاک‌کردن تیک‌ها دارند. فقط شناسهٔ گام‌ها در نشست همین تب نگه داشته می‌شوند؛ فرم بارگذاری، دریافت فایل، حساب، تغییر داده یا انتقال خودکار وجود ندارد.
- آزمون مرورگر دسترسی از راهنما، نبود ورودی فایل، حفظ تیک با بارگیری دوباره و پاک‌کردن را می‌سنجد. بستهٔ تولیدی وجود چک‌لیست را از پاسخ HTML بررسی می‌کند؛ سایت زنده جداست. مرجع گام خروجی: https://www.notion.com/help/export-your-content

## وب P04 — جهش تایم‌لاین به تسک‌های دوردست
- فلش کنار تسک زمان‌دار از مسیر جهش تاریخ استفاده می‌کند. برای فاصلهٔ زیاد، بوم دور مقصد دوباره چیده می‌شود و همهٔ ساعت‌ها یا روزهای بین راه ساخته نمی‌شوند. «امروز» همین رفتار را در بازگشت دارد؛ حرکت کوتاه همچنان نرم است.
- آزمون hook، حرکت در مقیاس ساعتی به دو تاریخ دور، اندازهٔ ثابت بوم، بازگشت، جابه‌جایی نزدیک و مختصات مقصد را بررسی می‌کند. ذخیرهٔ تاریخ‌ها و وابستگی عوض نشده و کارایی مرورگر واقعی جداست. مرجع: https://www.notion.com/help/timelines

## وب P13 — مشخص‌کردن گویندهٔ بدون نام در متن جلسه
- برچسب موقت مثل Speaker A یا معادل قدیمی فارسی که در داده ذخیره شده، نام شخص تلقی نمی‌شود. در متن جلسه وضعیت «نام مشخص نیست» کنار شناسهٔ گروه دیده می‌شود و آواتار یا ایمیل شخص برای آن گروه استفاده نمی‌شود. نام‌های ثبت‌شدهٔ فعلی، زمان و متن دست نمی‌خورند.
- آزمون مستقیم تابع استفاده‌شده در رابط، شناسهٔ بخش، نام فارسی، برچسب قدیمی و عدم استفاده از تصویر/ایمیل جای‌خالی را می‌سنجد. شناسایی صدا، مدل، Zoom/Meet، مجوز و انتقال داده تغییر نکرده‌اند. مرجع: https://www.notion.com/help/how-to-use-notion-notetaker

## نسخهٔ نصبی — جهش نزدیک و دور تایم‌لاین
- رفتار وب `8269eb1c` در ناوبری Flutter: تاریخ داخل بازه روی بوم فعلی اسکرول نرم دارد، تاریخ بیرون از بازه فقط همان پنجرهٔ محدود را دور مقصد باز می‌کند. درخواست دیررس پس از تغییر مقیاس یا بازه نادیده گرفته می‌شود و در حالت کاهش حرکت، پرش بدون انیمیشن است.
- آزمون هندسهٔ Flutter مرز انحصاری، روز ساعت‌دار، تاریخ دور و عرض نامعتبر را بررسی می‌کند. ساعت و موعد ذخیره‌شده تغییر نمی‌کند؛ حرکت روی دستگاه، Cloud و نصب کامل جداست.

## سایت فروش هم‌بافت — راهنمای ارزیابی پیش از خرید در تعرفه‌ها
- پرسش‌های بازشدنی فارسی در `/plans` راه واقعی دریافت قالب رایگان، دیدن وضعیت نسخه‌ها و خواندن وضعیت تمدید را نشان می‌دهند. تعرفه و شرایط هنوز منتشر نشده‌اند؛ هیچ درگاه، فرم خرید یا مسیر پرداخت خودکار اضافه نشده است.
- آزمون مرورگر موبایل چهار پرسش، نبود checkout و رسیدن از تعرفه به فایل‌های واقعی قالب را می‌سنجد. بستهٔ تولیدی HTML واقعی پیوند را بررسی می‌کند، نه سایت زنده. مرجع ساختار: https://www.notion.com/pricing

## وب P04 — جست‌وجوی ویژگی‌ها در تنظیمات نمای فهرست
- تنظیمات ویژگی‌های List نام ستونِ نمایان یا پنهان را جست‌وجو می‌کند؛ شکل حروف، رقم و نیم‌فاصلهٔ فارسی در تطبیق لحاظ می‌شوند. جست‌وجو فقط نمایش منو را عوض می‌کند؛ چینش با فیلتر فعال متوقف می‌شود و با پاک‌کردن یا بستن منو دوباره در دسترس است.
- آزمون منو فیلد پنهان و فیلد کنارگذاشته‌شده، نبود نتیجه، انتقال فوکوس به نتیجه و بازگشت چینش را می‌سنجد. دادهٔ ردیف و نمایش سایر نماها تغییر نکرده‌اند. الگوی جست‌وجوی ویژگی: https://www.notion.com/help/database-properties

## وب P13 — کپی متن پاسخ هوش مصنوعی در صفحهٔ کوچک
- دکمهٔ کپی متن کنار پاسخ کامل‌شده روی موبایل، حتی برای پاسخ‌های قدیمی بدون hover دیده می‌شود. فقط متن همان پاسخ با کلیک صریح به clipboard می‌رود؛ انتخاب گروهی و پاسخ خالی دکمه ندارند. کپی قالب‌دار دسکتاپ باقی است.
- آزمون رابط، متن فارسی، خطای دسترسی clipboard و نبود دسترسی به ادیتور را بررسی می‌کند. مدل، منبع، حافظه، سند و ارسال بیرونی عوض نشده‌اند. مرجع: https://www.notion.com/help/notion-ai-app-for-ios

## نسخهٔ نصبی — جست‌وجوی فارسی تنظیمات ویژگی‌های فهرست
- رفتار وب `0ac4f0df` به جست‌وجوی موجود List منتقل شد: رقم فارسی/عربی/لاتین، نیم‌فاصله و حروف صفحه‌کلید یکسان مقایسه می‌شوند. چینش در نتیجهٔ فیلترشده متوقف است و پس از بررسی مجوز دوباره هم جست‌وجو کنترل می‌شود؛ گزینهٔ نمایش ویژگی و نماهای دیگر عوض نشده‌اند.
- تست Flutter تطبیق نام فارسی، مرز واژه و ناوبری Alt در حالت فعال یا غیرفعال را می‌سنجد. جست‌وجوی ردیف‌ها در Rust، دستگاه واقعی و فایل نصب جدا هستند.

## سایت فروش هم‌بافت — مسیر امن دریافت نشانی وب از صفحهٔ نسخه‌ها
- فقط اگر نشانی اختصاصی بدون query/fragment تنظیم شده باشد، کپی و انتخاب دستی همان نشانی در دسترس است. دکمهٔ ورود برای نشانی دارای پارامتر دست‌نخورده می‌ماند اما آن نشانی قابل اشتراک معرفی نمی‌شود. بدون نشانی تنظیم‌شده، کاربر به قالب‌های رایگان هدایت می‌شود؛ دانلود یا ورود ساختگی ندارد.
- مرورگر حالت‌های تنظیم‌شده/ناموجود، موفقیت و خطای clipboard و fallback دستی را می‌سنجد. بیلد تولیدی پاسخ HTML بدون نشانی را بررسی می‌کند. انتشار زنده و نشانی واقعی هم‌بافت جدا هستند. مرجع تفکیک نسخه‌ها: https://www.notion.com/help/notion-for-desktop

## وب P04 — نمایش تودرتوی زیرتسک‌ها در نمای فهرست
- List مستقلِ بدون گروه‌بندی گزینهٔ «نمای تودرتوی زیرتسک‌ها» دارد. سلسله‌مراتب از ردیف‌های قابل نمایش و مدل فعلی خوانده می‌شود؛ باز و بسته‌کردن موقت و بدون نوشتن داده است. جست‌وجو نتایج پنهان زیر شاخهٔ بسته را نشان می‌دهد و ردیف خارج از فیلتر دوباره اضافه نمی‌شود.
- آزمون رابط عمق، باز و بسته‌شدن، نتیجهٔ جست‌وجو، توقف چینش و ردیف خارج از فیلتر را می‌سنجد. نماهای گروه‌دار، ادیت رابطهٔ والد، ذخیرهٔ تنظیم و Cloud جدا هستند. مرجع: https://www.notion.com/help/tasks-and-dependencies

## وب P13 — نتیجهٔ واقعی کپی پاسخ در دسکتاپ
- کپی قالب‌دار پاسخ در دسکتاپ فقط وقتی موفق گزارش می‌شود که مرورگر واقعاً دادهٔ clipboard را پذیرفته و فرمان موفق شده باشد. شنونده در همان کلیک پاک می‌شود؛ اگر ادیتور یا کپی قالب‌دار در دسترس نباشد، دکمه فقط متن همان پاسخ را امتحان می‌کند.
- آزمون واقعی مسیر رابط با clipboard ساختگی، کپی قالب‌دار، نبود رویداد، پاکسازی، و fallback متن را می‌سنجد. ارسال بیرونی، درخواست مدل، فایل و تغییر سند وجود ندارد. مرجع الگوی کپی کاربرمحور: https://www.notion.com/help/notion-ai-app-for-ios

## نسخهٔ نصبی — مرور تودرتوی زیرتسک‌ها در فهرست
- گزینهٔ محلی مشابه وب `837e8327` برای List مستقل، قابل ویرایش و بدون گروه‌بندی. از روابط فعلی همان نما پس از کنترل دسترسی و از ردیف‌های بارشده استفاده می‌کند. باز/بسته‌کردن، جهت RTL و عدم نمایش ردیف خارج از فهرست بدون تغییر داده یا تنظیم ذخیره‌شده است.
- آزمون Flutter مدل نمایش والد/فرزند و ردیف پنهان و جدایی کلیک بازکردن ردیف از بازکردن شاخه را می‌سنجد. گروه‌ها، نمای Gallery، جست‌وجوی سراسری، دستگاه و فایل نصب جدا هستند.

## سایت فروش هم‌بافت — جلوگیری از دریافت خودکار نصب‌کنندهٔ اشتباه
- ورودی قدیمی `/downloaded` به فارسی می‌گوید بستهٔ بالادست هم‌بافت نیست و به صفحهٔ واقعی نسخه‌های هم‌بافت پیوند دارد. بازکردن مستقیم دیگر با حدس سیستم‌عامل دانلودی آغاز نمی‌کند. بستهٔ رسمیِ انتخاب‌شده در همان تب فقط پس از کلیک صریح و پس از بررسی مسیر انتشار قابل دریافت است.
- Cypress ورودی مستقیم، انتخاب کوتاه‌عمر و مصرف یک‌بارهٔ آن را بدون کلیک روی نصب‌کننده می‌سنجد؛ بررسی تولیدی HTML، canonical و نبود کنترل شروع خودکار را تأیید می‌کند. نصب‌کنندهٔ هم‌بافت و انتشار زنده در این گام فعال نشده‌اند.

## وب P04 — زیرتسک تودرتو در فهرست گروه‌بندی‌شده
- گزینهٔ تودرتو در فهرست دارای گروه اصلی نیز موجود است. هر گروه درخت مستقل خودش را دارد، ردیف صرفاً از گروه قابل‌نمایش و از اشتراک آن با ردیف‌های فیلترشده می‌آید. اگر یک والد در چند گروه نمایش داده شود، جمع‌کردن در یک گروه روی دیگری اثر ندارد.
- آزمون List یک والد تکراری، فرزند بدون والد در گروه دیگر، و ردیف خارج از دید را می‌سنجد. گروه‌بندی دوم، بازنویسی رابطه و همگام‌سازی Cloud تغییری نکرده‌اند. مرجع: https://www.notion.com/help/tasks-and-dependencies

## وب P13 — نمایش روشن بودن جست‌وجوی وب پیش از ارسال
- وضعیت موجود جست‌وجوی وب کنار نوشتن پرسش به فارسی و قابل اعلام با صفحه‌خوان دیده می‌شود. این فقط وضعیت قبلی است و خودِ جست‌وجو یا منبع جدیدی فعال نمی‌کند. Enter هنگام تأیید ترکیب حروف، پرسش را خودکار ارسال نمی‌کند.
- تست ورود متن فارسی و رویداد IME و تغییر وضعیت را بدون مدل و شبکه می‌سنجد؛ ارسال صریح و قرارداد سرور دست‌نخورده‌اند. مرجع تفکیک منبع پرسش: https://www.notion.com/help/notion-agent

## نسخهٔ نصبی — زیرتسک تودرتو در گروه اصلیِ فهرست
- رفتار وب `a8b035ee` به فهرست مستقلِ قابل‌ویرایش اضافه شد. برای هر گروه فقط ردیف‌های همان صفحه‌های گروه برگشتی از مسیر موجود نمایش داده می‌شوند. جمع‌کردن والدِ تکراری فقط همان گروه را تغییر می‌دهد؛ فرزند بدون والدِ قابل‌نمایش در همان گروه در سطح اول می‌ماند. کنترل RTL، مسیر صفحه‌بندی و بازکردن واقعی ردیف پابرجاست؛ روابط و داده‌ها تغییر نمی‌کنند.
- تست Flutter صفحۀ حاضر و بعدی، استقلال جمع‌کردن در دو گروه و نبود والد خارج از گروه را می‌سنجد. این گام Gallery، گروه‌بندی دوم، بیلد کامل یا فایل نصب را تغییر نمی‌دهد.

## سایت فروش هم‌بافت — جداکردن خبرنامهٔ AppFlowy از تازه‌های هم‌بافت
- نشانی قدیمی `/subscribe-newsletter` صفحهٔ فارسی و راست‌چین با پیوند مستقیم `/updates` است. در دامنهٔ هم‌بافت ایمیلی گرفته نمی‌شود؛ عضویت اختیاری در [سایت رسمی AppFlowy](https://appflowy.com/subscribe-newsletter) باقی است. نشانی canonical بالادست و noindex از انتساب اشتباه جلوگیری می‌کنند.
- آزمون مرورگر موبایل، پیمایش داخلی، نبود فرم و مقصد بالادست را بدون بازکردن سایت خارجی می‌سنجد. بررسی بستهٔ تولیدی HTML، canonical و نبود شناسهٔ فرم را می‌سنجد. خبرنامهٔ هم‌بافت، ثبت ایمیل و انتشار زنده راه‌اندازی نشده‌اند.

## وب P05 — حفظ مبلغ کوچک در جمع فرمول
- تابع فرمول `sum`، مشابه [ساختار ورودی عدد و فهرست در Notion](https://www.notion.com/help/formula-syntax)، دیگر مبلغ کوچک بین بستانکاری و بدهکاری بزرگ را به‌خاطر ترتیب عادی جمع جا نمی‌اندازد. برای سرریز موقت مسیر جایگزین با مقیاس دودویی استفاده می‌شود. نتیجهٔ واقعاً خارج از دامنه همچنان خالی است. این ادعای دقت حسابداری نامحدود یا تغییر موتور Rollup نیست.
- Jest مسیر فراخوانی تابع و زنجیره، عدد فارسی، فهرست خالی، لغو اعداد بزرگ و یک سلول Number واقعی Yjs با مبلغ ۳٫۲۵ را پوشش می‌دهد؛ رفتار ذخیرهٔ سلول و دامنهٔ فیلتر/مجوز تغییر نکرده‌اند.

- با ورود مجموعهٔ آزمون نوع فیلدها به CI، یک انتظار قدیمی آشکار شد: نوع Rollup با محاسبهٔ بازهٔ تاریخ از قبل `date` است، نه `text`. انتظار آزمون با قرارداد موجود اصلاح شد؛ پیاده‌سازی Rollup دست نخورده است.

## وب P13 — بازخورد کپی متن جلسه
- از منوی کپی جلسه، اگر مرورگر قالب HTML را نپذیرد متن همان بخش امتحان می‌شود. وقتی متن هم پذیرفته نشود، پیام فارسیِ خطا جای موفقیت اشتباه را می‌گیرد. اجرای دستور قدیمی بدون تحویل دادهٔ کلیپ‌بورد موفقیت نیست؛ شنونده در هر حال پاک می‌شود. این مسیر درخواست مدل، ضبط یا ویرایش سند نمی‌کند.
- آزمون منوی واقعی جلسه با سند آزمایشی Yjs شکست HTML و کپی متن، رد کامل مرورگر، بی‌تغییری رونوشت و عدم درخواست مدل را می‌سنجد. قابلیت جلسه: https://www.notion.com/releases/2026-12-01

## نسخهٔ نصبی — جمع فرمول و حفظ مبلغ کوچک
- از وب `a0d4c0eb` به Dart منتقل شد: `sum` مبلغ کوچک را هنگام خنثی‌شدن اعداد بزرگ حفظ می‌کند؛ اگر جمع میانی سرریز کند، مقیاس دودویی دوباره بررسی می‌شود. نتیجهٔ واقعاً خارج از دامنه خالی، و جمع فهرست خالی صفر است. ترتیب و دادهٔ ذخیره‌شده، Rollup و فرمول‌های آماری دیگر تغییر نکرده‌اند.
- تست موتور Dart مسیر مقدار فیلد ۳٫۲۵، مقدار خالی، ارقام فارسی و سرریز موقت/نهایی را می‌سنجد. بیلد دستگاه و فایل نصب در این گام تأیید نمی‌شوند.

## سایت فروش هم‌بافت — راهنمای فارسی مشکل نمایش عکس، قلم و صفحه
- روی `/help#site-display` سه مسیر جدا برای تصویر غایب، قلم جایگزین و بارگذاری ناقص اضافه شد. از جست‌وجوی محلی فارسی و صفحهٔ پشتیبانی قابل دسترسی است. راهنما سایت عمومی را از فایل خصوصی پروژه جدا می‌کند و خاموش‌کردن تنظیمات امنیتی یا پاک‌کردن داده‌ها را لازم نمی‌داند.
- Cypress جست‌وجوی «فونت پیدا»، باز کردن راهنما روی موبایل و مسیر پشتیبانی را می‌سنجد؛ بستهٔ تولیدی HTML بخش را بررسی می‌کند. مشکل خاص عکس‌های سایت، فایل فونت و انتشار زنده همچنان تأیید نشده‌اند.

## وب P04 — زیرتسک در گروه‌بندی دومِ فهرست
- فهرست مستقلِ قابل‌ویرایش، در گروه‌بندی دوم هم نمای تودرتو دارد. درخت فقط از ردیف‌های مجازِ صفحهٔ همان زیرگروه ساخته می‌شود. اگر والد در دو دسته تکرار شود، جمع‌کردن فقط همان دسته را عوض می‌کند؛ اگر والد خارج از زیرگروه یا صفحه باشد، فرزندِ قابل‌نمایش مستقل می‌ماند. عضویت ناشناخته به‌صورت تخت، و جست‌وجو بدون اعمال جمع‌کردن است.
- آزمون فهرست با سلول‌های چندانتخابی واقعی Yjs استقلال دسته‌ها و عدم بازگرداندن ردیف فیلترشده را می‌سنجد. صفحه‌بندی، حق دسترسی، حالت عادی و ذخیرهٔ رابطه تغییر نکرده‌اند؛ اجرا روی حساب واقعی جداست. مرجع الگوی زیرتسک: https://www.notion.com/help/tasks-and-dependencies

- اجرای اول CI نشان داد تغییر تنظیم زیرگروه صفحه‌بندی عادی را بی‌دلیل بازنشانی می‌کرد. دامنهٔ جمع‌کردن از دامنهٔ صفحه‌بندی جدا شد تا آزمون موجودِ نمایش صفحهٔ بارشده در تاریخچه برقرار بماند.

## وب P13 — انتخاب اقدام‌های جلسه برای کپی
- در مرور اقدام‌های خلاصه، کاربر می‌تواند فقط موردهای دلخواه را علامت بزند و به ترتیب متن به صورت متن ساده کپی کند. گزینهٔ کپی همهٔ موارد نمایش‌داده‌شده پابرجاست. علامت‌ها وضعیت انجام کار نیستند و با عوض‌شدن خلاصه به موارد تازه سرایت نمی‌کنند.
- آزمون رابط جلسه با Yjs و کلیپ‌بورد شبیه‌سازی‌شده، ترتیب، حذف مورد انتخاب‌نشده، بی‌تغییری سند و ابطال انتخاب پس از ویرایش را می‌سنجد. هیچ مدل، ارسال یا ایجاد تسک انجام نمی‌شود. مرجع جریان اقدام‌ها: https://www.notion.com/releases/2026-12-01

## نسخهٔ نصبی — زیرتسک در گروه‌بندی دومِ فهرست
- رفتار وب `90ce9cca` به فهرست مستقل قابل‌ویرایش منتقل شد. فقط صفحهٔ بررسی‌شدهٔ همان زیرگروه منشأ درخت است. جمع‌کردن در گروه اصلی، فیلد دوم و دستهٔ دوم جداست. تا وقتی خواندن عضویت تأیید نشود یا دسته ناشناخته باشد، همان ردیف‌ها تخت نشان داده می‌شوند.
- آزمون Flutter استقلال دسته‌ها، نبود والد در صفحه و جدایی فیلد دوم را می‌سنجد. رابطه‌ها ذخیره نمی‌شوند، Gallery همان مسیر قبلی را دارد، و دستگاه یا فایل نصب در این گام تأیید نشده‌اند.

## سایت فروش هم‌بافت — قالب فارسی ثبت دخل‌وخرج ساده
- قالب رایگان، سه ردیف ساختگی دریافت/هزینه با مبلغ عددی و تاریخ ساده دارد. دانلود مستقیم از کارت قالب است؛ واحد پول انتخاب یا تبدیل نمی‌شود. این دادهٔ نمونه است نه اتصال بانکی، حسابداری، محاسبهٔ مانده یا اشتراک پولی.
- آزمون مرورگر فارسی کارت، لینک دانلود و CSV را می‌سنجد. بستهٔ تولیدی نوع فایل، شش ستون، عدد مثبت و تاریخ استاندارد را بررسی می‌کند. واردکردن روی حساب واقعی و انتشار زنده تأیید نشده‌اند. مرجع تفکیک قالب بر اساس کاربرد: https://www.notion.com/templates

## وب P04 — جست‌وجوی نام اسپرینت در مرور جدول
- کادر مرور اسپرینت، نام اسپرینت‌های از قبل قابل‌نمایش در همان نما را جست‌وجو می‌کند. حروف و ارقام رایج فارسی/عربی برای تطبیق یکی شمرده می‌شوند. جست‌وجو نام تسک یا دادهٔ خارج از فیلتر را نمی‌خواند؛ رفتن به بک‌لاگ، جست‌وجوی اسپرینت را پاک می‌کند.
- آزمون نمایش نام فارسی، رد مورد خارج از دید، باز کردن تسک واقعی در نتیجه و بازگشت به بک‌لاگ را با fixture بررسی می‌کند. چیزی در جدول ذخیره نمی‌شود. مرجع گردش اسپرینت: https://www.notion.com/help/sprints

## وب P13 — جست‌وجوی محلی در منابع قابل بازکردن پاسخ AI
- در پاسخ دارای چهار یا چند منبع قابل بازکردن، نام منبع‌ها در پنجرهٔ فعلی فیلتر می‌شود؛ شکل‌های رایج فارسی/عربی حروف و ارقام یکی حساب می‌شوند. هیچ متن، منبع یا شناسهٔ پنهانی خوانده نمی‌شود و فیلتر به پرسش تکمیلی فرستاده نمی‌شود.
- آزمون پنجرهٔ واقعی نتیجهٔ خالی، تطبیق فارسی و بازشدن همان ردیف را بدون اجرای AI می‌سنجد. راهنمای مرجع: https://www.notion.com/help/enterprise-search

## نسخهٔ نصبی — جست‌وجوی اسپرینت‌های قابل‌نمایش
- در «همهٔ تسک‌های این نما» حالت جست‌وجوی نام اسپرینت از وب `086026f6` منتقل شد. فقط ردیف‌های موجود در نما مبنای تطبیق‌اند؛ عنوان تسک، بک‌لاگ و اسپرینت خارج از نما با جست‌وجوی نام برنمی‌گردند. اگر حالت یا پرس‌وجو هنگام بررسی دسترسی عوض شود، بازکردن قبلی ادامه پیدا نمی‌کند.
- بررسی Flutter با نام فارسی/عربی، اسپرینت پنهان، گزینهٔ معمول جست‌وجوی تسک و بی‌تغییری برنامه پوشش دارد. فایل نصب و دستگاه تأیید نشده‌اند.

## سایت فروش هم‌بافت — پیدا کردن قالب رایگان بر اساس کار
- جست‌وجوی قالب، نام و واژه‌های فارسی کاربرد و ستون‌های پنج فایل موجود را به‌صورت محلی تطبیق می‌دهد. هر نتیجه به کارت و لینک واقعی دانلود می‌رود؛ فهرست اصلی در حالت بدون جاوااسکریپت هم در HTML موجود است. جست‌وجو ارسال یا ذخیره نمی‌شود و این بخش فروشگاه، اشتراک یا پرداخت نیست.
- آزمون موبایل تطبیق «هزينه»، رسیدن به فایل دخل‌وخرج و خالی‌بودن نتیجه را پوشش می‌دهد؛ جست‌وجوی راهنما نیز دوباره اجرا می‌شود. مرجع ایدهٔ کشف قالب: https://www.notion.com/templates

## وب P04 — فیلتر نوع وابستگی در فهرست تایم‌لاین
- در فهرست وابستگی‌های زمان‌دارِ همان نما، نوع پیوند و فاصلهٔ ثبت‌شدهٔ غیرصفر به روز نمایش داده می‌شوند. نوع پیوند را می‌توان هم‌زمان با جست‌وجوی نام کار و «فقط تداخل‌ها» فیلتر کرد. پیوند نسخهٔ نصبی همان قرارداد فقط‌خواندنی پایان‌به‌شروع را دارد؛ محاسبهٔ قبلی و تاریخ‌ها ثابت‌اند.
- آزمون پنجرهٔ واقعی نوع ذخیره‌شده، نمایش فاصله با عدد فارسی، نوع نسخهٔ نصبی و ترکیب فیلترها را می‌سنجد؛ هیچ ویرایش یا بارگذاری حساب واقعی انجام نمی‌شود. مرجع: https://www.notion.com/help/tasks-and-dependencies

## وب P13 — وضعیت منابع در پاسخ‌های اخیرِ جست‌وجوی AI
- پاسخ اخیر حالا بررسی در جریان را از منبع واقعاً غیرقابل‌بازکردن جدا می‌کند و پس از بررسی شمار منبع‌های یکتا را به همان کنترل منابع پاسخ می‌دهد. نتیجهٔ خواندن قبلی به فضای کار، شناسه‌ها و نمایهٔ جاری محدود است. مدل دوباره اجرا نمی‌شود و قرارداد خواندن موجود دست نخورده است.
- آزمون بازکردن پاسخ اخیر با نتیجهٔ معلق و یک منبع غیرقابل‌دسترسِ تکراری را بررسی می‌کند؛ حساب و مدل واقعی در آزمون نیستند. مرجع تجربهٔ منابع: https://www.notion.com/help/enterprise-search

## نسخهٔ نصبی — زمان واقعی دو سمت تداخل وابستگی در تایم‌لاین
- از مرور نوع وابستگی در وب `35a0c7fb`، نوع موجود نسخهٔ نصبی، «پایان‌به‌شروع»، در فهرست مشخص شد. مدل نصبی انواع و فاصلهٔ وب را ذخیره نمی‌کند و فیلتر چندنوعی ندارد. برای تداخل، پایان پیش‌نیاز و شروع کار بعدی از تاریخ‌های همین نمای مجاز خوانده می‌شوند. در حالت فارسی تاریخ شمسی است و وقتی هر دو سمت زمان‌دارند ساعت هم نشان داده می‌شود.
- تست Flutter برچسب نوع، ساعت‌های واقعی دو سمت و مخفی‌شدن جزئیات پس از فیلتر را می‌سنجد. تاریخ، رابطه و منطق تشخیص تداخل تغییر نمی‌کنند. دستگاه و نصب‌کننده جداگانه‌اند.

## کنسول مدیریت هم‌بافت — پوستهٔ فارسی و راست‌چین
- در `services/cloud-legacy/admin_frontend` فقط مسیر کنسول مدیریت، عنوان، منو، ابزارها و خروج را فارسی و راست‌چین کرد. چیدمان موبایل و کنترل‌های قابل استفاده با صفحه‌کلید اضافه شدند؛ ایمیل در قطعهٔ چپ‌به‌راست و escapeشده است. صفحهٔ عادی کاربر، مسیرها، HTMX و سازوکار دسترسی تغییر نکردند.
- آزمون CI قالب‌های واقعی Askama را با کاربر ساختگی رندر می‌کند و مسیرها و جهت را می‌سنجد؛ این بیلد کامل سرویس یا ورود به کنسول واقعی نیست. فونت پایهٔ محلی استفاده می‌شود و پیدا تا تأیید فایل وب مجاز فعال نیست. انتشار زنده در این گام انجام نشده است.

## سایت فروش هم‌بافت — پیش‌نمایش فایل واقعی قالب پروژه
- کارت مدیریت کارهای پروژه پیش از دانلود می‌تواند همان فایل عمومی CSV را به‌صورت جدول راست‌چین نشان دهد. فایل فقط با بازکردن پیش‌نمایش خوانده می‌شود؛ اگر خواندن یا ستون‌ها درست نباشند، پیام فارسی و تلاش دوباره نمایش داده می‌شود و لینک دانلود می‌ماند. دادهٔ واردشده از طرف کاربر، مدل یا حساب در کار نیست.
- آزمون مرورگر موبایل ردیف‌های فایل واقعی و حالت ۴۰۴/تلاش دوباره را می‌سنجد؛ بیلد تولیدی مسیر HTML و MIME فایل را تأیید می‌کند. واردکردن به فضای کاری و انتشار زنده هنوز آزموده نشده‌اند.

## وب P14 — ورود CSV بدون بازکردن جدول پس از لغو
- اگر پاسخ پایانی ورود فایل بعد از لغو برسد، کلاینت به جدول نمی‌رود و کاری را که سرور تکمیل‌شده اعلام کرده دوباره لغو نمی‌کند. اگر پاسخ تکمیل شناسهٔ معتبرِ مقصد نداشته باشد، همان فایل بی‌درنگ ناموفق گزارش می‌شود و کار بقیهٔ فایل‌ها ادامه دارد. این به معنی پاک‌شدن جدولی که سرور ساخته نیست.
- آزمون مسیر واقعی ورود چند CSV با انتهای سرویس شبیه‌سازی‌شده، تأخیر/لغو و تکمیل بدون مقصد را می‌سنجد. ورود عملی قالب پروژه، تشخیص نوع ستون‌ها و بازخوانی از Cloud در این گام هنوز تأیید نشده‌اند. جریان مرجع: https://www.notion.com/help/import-data-into-notion

## وب P13 — نگه‌داشتن پیش‌نویس بعد از رد ارسال پرسش
- متن تایپ‌شده فقط پس از پذیرش ارسال پاک می‌شود و پاسخ دیررس، نوشتهٔ تازه را پاک نمی‌کند. اگر ارسال رد شود، پیام موقت حذف می‌شود و کاربر خودش می‌تواند دوباره بفرستد؛ ارسال خودکار، تغییر مدل یا تغییر دامنهٔ منبع نداریم.
- آزمون کادر گفتگو رد ارسال، تلاش دستی دوباره و ویرایش در حین انتظار را می‌سنجد؛ آزمون provider حذف حباب موقت و نبود پاسخ برای شکست را می‌سنجد. مدل و حساب واقعی در آزمون استفاده نشده‌اند.

## نسخهٔ نصبی — رعایت بسته‌شدن پنجرهٔ ورود فایل
- معادل محلی رفتار وب `3b162761`: اگر بعد از بستن پنجرهٔ ورود، فایل از انتخابگر برسد، کار به Rust فرستاده نمی‌شود؛ اگر Rust از قبل شروع کرده باشد، پایان آن پنجره را باز یا نتیجهٔ تازه را دستکاری نمی‌کند. این تغییر بازگردانی داده یا لغو یک نوشتنِ شروع‌شده را وعده نمی‌دهد. انتخاب بی‌مسیر هم موفق گزارش نمی‌شود.
- آزمون Flutter چرخهٔ واقعی نگهبان پنجره را با پاسخ تأخیری انتخابگر و Rust آزمایشی می‌سنجد. ورود عملی CSV روی دستگاه و فایل نصب آزموده نشده‌اند.

## کنسول مدیریت هم‌بافت — فهرست کاربران فارسی
- جدول کاربران، ستون‌ها، پیام فهرست خالی، جزئیات و تأیید حذف فارسی و راست‌چین شدند. ایمیل و تاریخ خام با جهت چپ‌به‌راست و escape موجود نمایش داده می‌شوند؛ شناسه، مسیر و قرارداد درخواست جزئیات/حذف تغییر نکرده‌اند.
- آزمون Askama قالب واقعی را با یک ردیف ساختگی و حالت خالی رندر می‌کند. هیچ کلید، حساب، عملیات حذف یا ورود واقعی آزمایش نشده؛ فونت پیدا هنوز فعال نیست.

## سایت فروش هم‌بافت — جداسازی تماس رسمی AppFlowy از پشتیبانی هم‌بافت
- نشانی قدیمی `/contact` فارسی و فقط راهنماست. فرم AppFlowy در دامنهٔ هم‌بافت دیگر نمایش داده نمی‌شود؛ لینک صریح به [صفحهٔ رسمی AppFlowy](https://appflowy.com/contact)، و مسیرهای راهنما و تعرفهٔ خود هم‌بافت جدا هستند. noindex و canonical از نسبت‌دادن فرم به هم‌بافت جلوگیری می‌کنند.
- آزمون موبایل و بستهٔ تولیدی نبود فرم و مقصد دو مسیر را تأیید می‌کنند، بدون بازکردن لینک خارجی یا ارسال اطلاعات. تماس/فروش مستقیم، انتشار زنده و اتصال درگاه اضافه نشده است.

## وب P04 — بازهٔ شمسی اسپرینت در مرور جدول
- شروع و پایان ثبت‌شدهٔ هر اسپرینت قابل‌نمایش، کنار نام آن در مرور جدول نمایش داده می‌شود. در فارسی، نمایش شمسی است؛ مقدار استاندارد داخل عنصر زمان حفظ می‌شود و روزِ تقویمی به علت منطقهٔ زمانی جابه‌جا نمی‌شود. دامنهٔ نمایش و داده‌ها تغییر نکرده‌اند.
- آزمون RTL/locale مرور جدول با شناسه‌های قابل‌مشاهده و خارج از نما، دو تاریخ استاندارد و نمایش شمسی را می‌سنجد؛ تاریخ سرور یا حساب واقعی تغییر نکرده و چیزی ذخیره نمی‌شود. مرجع گردش کار: https://www.notion.com/help/sprints

## وب P13 — مرور فقط منابع انتخاب‌شدهٔ گفت‌وگو
- انتخاب‌گر منابع حالت فقط‌خواندنی برای نام‌های واقعاً انتخاب‌شدهٔ قابل مرور دارد. جست‌وجو فقط همان نام‌ها را در همین پنجره فیلتر می‌کند و ارقام و حروف فارسی/عربی را می‌پذیرد. ارجاع‌های غیرقابل‌مرور فقط به‌صورت شمار قبلی باقی‌اند؛ این حالت منبعی را اضافه یا حذف نمی‌کند.
- آزمون از انتخاب‌گر واقعی و دادهٔ آزمایشی استفاده می‌کند و نبود ذخیره‌سازی و نمایش‌ندادن شناسه‌های پنهان را می‌سنجد. منبع پاسخ، ارسال سؤال و اجازه‌ها تغییر نکردند. مرجع دامنهٔ منبع: https://www.notion.com/help/notion-agent

## نسخهٔ نصبی — بازهٔ شمسی اسپرینت در مرور همهٔ تسک‌ها
- رفتار وب `5f7d06de` به مرور تسک‌های قابل‌مشاهدهٔ نسخهٔ نصبی منتقل شد. نام اسپرینت و بازهٔ شروع/پایان کنار ردیف همان تسک دیده می‌شوند؛ فارسی شمسی و سایر زبان‌ها با تاریخ استاندارد موجود. روز تقویمی به ساعت محلی تبدیل نمی‌شود و برای بک‌لاگ تاریخی حدس زده نمی‌شود.
- آزمون Flutter بازهٔ فارسی، برگشت به تاریخ استاندارد، حذف تاریخ ناممکن، محدودیت ردیف و ثابت ماندن داده را بررسی می‌کند. بیلد دستگاه و فایل نصب در این گام تأیید نشده‌اند.

## کنسول مدیریت هم‌بافت — فرم فارسی ساخت کاربر
- برچسب‌های ایمیل، رمز عبور، تأیید ایمیل و دکمهٔ ساخت کاربر فارسی شدند. ورودی ایمیل و رمز چپ‌به‌راست و فرم در صفحهٔ کوچک راست‌چین است. نام فیلدها، مقدار پیش‌فرض تأیید ایمیل، آدرس و هدف HTMX و اعتبارسنجی/مجوز سمت سرور تغییر نکرده‌اند.
- آزمون Askama قالب واقعی را بدون ارسال فرم رندر می‌کند و پیش‌فرض و قرارداد را می‌سنجد؛ هیچ حسابی ساخته نشده و فونت پیدا یا انتشار زنده فعال نشده‌اند.


**سایت فروش، نمونهٔ ثبت دخل‌وخرج (۱۴۰۵/۰۹/۱۵):** صفحهٔ فارسی و راست‌چین `apps/website/app/use-cases/income-expense/page.tsx` از فهرست کاربردها و قالب‌ها به CSV موجود می‌رسد؛ مسیر در نقشهٔ سایت نیز ثبت شد. ردیف‌ها ساختگی‌اند و ورود دستی است. معیار CI: پیمایش موبایل، جهت، نمونهٔ جدول و دانلود فایل موجود در Cypress؛ اتصال بانکی، محاسبهٔ مانده، ورود واقعی به فضای کار و انتشار عمومی در این مرحله انجام نشده‌اند.


**اپ وب، مرور نتیجهٔ اسپرینت بسته (۱۴۰۵/۰۹/۱۵):** در `GridSprintOverview` هر ردیف قابل‌مشاهده نتیجهٔ موجود هنگام بستن را جدا می‌بیند: انجام‌شده، ناتمام یا ثبت‌نشده. برچسب فارسی/انگلیسی فقط برای اسپرینت بسته است و از چک‌باکس امروز نتیجه‌گیری نمی‌کند. داده، مجوز، فیلتر و مسیر باز کردن تسک تغییر نکرد. تست هدف: رندر واقعی نمای مرور، سه نتیجه و عدم نمایش ردیف خارج از نما؛ Cloud و مرورگر واقعی در این مرحله اثبات نشده‌اند. مرجع: https://www.notion.com/help/sprints


- Web: اقدام‌های انتخاب‌شدهٔ خلاصهٔ جلسه می‌توانند با همان کپی صریح، به صورت چک‌لیست Markdown غیرفعال (تیک نخورده) منتقل شوند. این مرحله از متنِ نمایان بیشتر نمی‌خواند، تسکی ایجاد نمی‌کند و مدل یا ارسال خودکار ندارد. CI هدف: آزمون `AIMeetingBlock.summary.test.tsx` برای ترتیب و عدم تغییر خلاصه؛ واردکردن به مقصد واقعی تأیید نشده است.


**نسخهٔ نصبی، نتیجهٔ ردیف در اسپرینت بسته (۱۴۰۵/۰۹/۱۵):** رفتار وب `53f3a2c3` در `SprintVisibleReview` منتقل شد. سه نتیجه از snapshot موجود و فقط برای ردیف‌های همین نما؛ نبود داده نه ناتمام و نه انجام‌شده تلقی می‌شود. هیچ وضعیت، مجوز یا داده‌ای نوشته نمی‌شود. آزمون هدف: نمای واقعی Flutter فارسی و باریک، ردیف خارج از نما، بک‌لاگ و پایداری fingerprint. خروجی نصبی و دستگاه واقعی تأیید نشده‌اند.


**کنسول مدیریتی، جزئیات کاربر (۱۴۰۵/۰۹/۱۵):** صفحهٔ جزئیات Admin در `admin_user_details.html` فارسی و RTL شد؛ ایمیل، تلفن، زمان و لینک‌ها جهت مستقل دارند. نام ورودی رمز، مقصدهای HTMX و عملیات سرور بی‌تغییرند. پیام کپی فقط در صورت موفقیت واقعی نشان داده می‌شود. CI: رندر Askama با کاربر ساختگی؛ هیچ رمز، دعوت‌نامه یا کاربر واقعی تغییر نکرد و انتشار، رفتار کلاینت و فونت پیدا هنوز تأیید نشده‌اند.


**سایت فروش، صفحهٔ توسعه‌دهندگان AppFlowy (۱۴۰۵/۰۹/۱۵):** در `/appflowy-blocks` دو بستهٔ اصلی و لینک رسمی آن‌ها حفظ و از قالب‌های فارسی هم‌بافت جدا شدند. صفحه فارسی RTL، بدون تصویر وابسته به سرویس بیرونی و با canonical رسمی و noindex است. معیار CI: مرورگر موبایل، پیوندهای واقعی و دسترسی به قالب‌های هم‌بافت؛ هیچ صفحهٔ بیرونی در آزمون باز و هیچ انتشار زنده‌ای انجام نشده است.


**اپ وب، دقت محاسبهٔ Rollup عددی (۱۴۰۵/۰۹/۱۵):** جمع، میانگین و میانهٔ ردیف‌های مرتبط از محاسبهٔ مقاوم مشترک با فرمول استفاده می‌کنند. جمع اعداد بزرگ با اثرهای خنثی‌کننده رقم کوچک را حفظ می‌کند؛ برای میانگین و میانه به خاطر سرریزِ میانی نتیجهٔ معتبر از دست نمی‌رود. نتیجهٔ واقعاً خارج از بازه هنوز نامعتبر است. آزمون: ردیف‌های مرتبط واقعی Yjs و خروجی Formula→Rollup؛ Cloud/مرورگر واقعی، رفتار دیگر محاسبه‌ها و حسابداری دقیق اعشاری در این مرحله ادعا نمی‌شود. مرجع: https://www.notion.com/help/relations-and-rollups


- در چت وب، فهرست منابع پاسخ با چهار منبع یا بیشتر جست‌وجوی محلی نام (از جمله حروف و رقم فارسی/عربی) دارد. این کار شناسه‌های بدون نام را در جست‌وجو برنمی‌گرداند و به مدل یا دریافت تازهٔ منبع دست نمی‌زند. آزمون هدف: فیلتر فعلی و بازکردن همان مقصد view/row فقط با کلیک؛ Cloud و درخواست واقعی AI انجام نشده‌اند.


**نسخهٔ نصبی، دقت محاسبهٔ Rollup عددی (۱۴۰۵/۰۹/۱۵):** رفتار وب `9a5639a7` در سرویس واقعی رول‌آپ به محاسبات عددی مشترک با فرمول Dart وصل شد. جمع مقادیر خنثی‌کننده رقم کوچک را نگه می‌دارد؛ میانگین/میانه از سرریز میانی عبور می‌کنند. نبود مقدار خالی و نتیجهٔ واقعاً خارج از بازه نامعتبر می‌ماند. آزمون هدف: تابعی که سرویس در نسخهٔ نصبی فراخوانی می‌کند؛ سرویس‌های Rust، دستگاه و Cloud در این آزمون اجرا نمی‌شوند.


**کنسول مدیریتی، فهرست و فرم ورود یکپارچه (۱۴۰۵/۰۹/۱۵):** صفحهٔ SSO فارسی RTL است؛ نوع SAML و URL/شناسه‌ها جهت مستقل دارند. فهرست حالت خالی و تأیید فارسی حذف دارد؛ `type` و `metadata_url`، روش ارسال، مسیرهای جزئیات/حذف و اعتبارسنجی پیشین عوض نشده‌اند. آزمون هدف رندر Askama ساختگی است؛ ایجاد یا حذف ارائه‌دهنده، تغییر دسترسی/برنامه و انتشار انجام نشده‌اند.


**زیرجدول بدون تمپلیت در اپ وب هم‌بافت (۱۴۰۵/۰۹/۱۵):** در تنظیمات Grid، یک Relation در سطح کل دیتابیس به‌عنوان زیرجدول ثبت می‌شود. کاربر جدول قابل‌خواندن را برمی‌گزیند یا از قرارداد فعلی ساخت جدول در پوشهٔ والد استفاده می‌کند. صفحهٔ هر ردیف پس از بازکردن زیرجدول، فقط ردیف‌های پیوندخوردهٔ زندهٔ همان والد را با پیش‌نمایش ستون‌های ساده نشان می‌دهد. مسیر موجود «افزودن و پیوند» برای ردیف تازه است. بازکردن ردیف مقصد از کنترل فعلی عبور می‌کند؛ ویرایش سلول‌ها در این پیش‌نمایش، نسخهٔ نصبی، مجوز مستقل از جدول مقصد و سنتز/آزمون روی Cloud در این بسته نیستند.


**سایت فروش، قدردانی از مشارکت‌کنندگان متن‌باز (۱۴۰۵/۰۹/۱۵):** صفحهٔ `/contributors` فارسی RTL و بدون دریافت زندهٔ فهرست افراد شد. اعتبار AppFlowy و پیوند فهرست رسمی آن حفظ شده و از معرفی تیم هم‌بافت جداست. معیار CI: مرورگر موبایل، canonical/noindex و پیوند داخلی دربارهٔ هم‌بافت؛ سایت زنده منتشر نشده است.


**تنظیم زیرجدول برای رابطهٔ موجود (۱۴۰۵/۰۹/۱۵):** گزینهٔ «نمایش به‌صورت زیرجدول» در منوی پراپرتی Relation می‌تواند بدون ساخت جدول، رابطه یا تمپلیت تازه روشن یا خاموش شود. فقط نشانگر نمایش تغییر می‌کند؛ دادهٔ ردیف، مقصد، پیوند متقابل و طرح پیوند حذف یا بازنویسی نمی‌شوند. تست هدف: منوی واقعی، Yjs و قفل صفحه؛ انتشار و حساب واقعی بازند.


- وب: در تب متن جلسه، جست‌وجو بر متن فعلی و نام گویندهٔ ثبت‌شده، نمایش نتیجهٔ دارای زمان و رفتن به همان بخش اضافه شد. حروف و اعداد فارسی/عربی یکسان‌سازی می‌شوند. فقط متن از قبل بارگذاری‌شده خوانده می‌شود؛ بازنویسی، ضبط، ارسال به مدل و جست‌وجوی بین جلسات وجود ندارد. آزمون هدف: مسیر واقعی `AIMeetingBlock` با دادهٔ ساختگی Yjs، بدون تماس واقعی.


**نسخهٔ نصبی، دامنهٔ مرور اسپرینت (۱۴۰۵/۰۹/۱۵):** گزینه‌های وب «همه، اسپرینت فعال، فقط بک‌لاگ» به مسیر مرور `SprintVisibleReview` منتقل شدند. کاهش دامنه فقط روی شناسه‌های مجاز همین نما اعمال می‌شود. پس از تغییر حالت، پاسخ دیررس بازکردن ردیف دیگر استفاده نمی‌شود و مجوز بازکردن دوباره چک می‌شود. آزمون Flutter هدف: سه دامنه و عدم نمایش ردیف فیلترشده. نصب واقعی و انتقال زیرجدول وب موضوع جدا هستند؛ نشانگر آن فعلاً در مدل `FieldPB` نسخهٔ نصبی اثبات نشده است.


**کنسول مدیریتی، جزئیات ورود یکپارچه (۱۴۰۵/۰۹/۱۵):** نمای فقط‌خواندنی فارسی و راست‌چین است. دامنه، شناسه و زمان با جهت مستقل و XML و نگاشت با خط‌بندی و خروجی escape‌شده خوانده می‌شوند. قرارداد دسترسی و داده عوض نشده؛ آزمون هدف رندر واقعی Askama با دادهٔ ساختگی است و کنسول زنده یا ارائه‌دهندهٔ واقعی بررسی نشده‌اند.


**سایت فروش، راهنمای زیرجدول پروژه (۱۴۰۵/۰۹/۱۵):** راهنمای فارسی مدیریت پروژه به قابلیت واقعی وب `a758c2bb` اشاره می‌کند، مشروط به اینکه کاربر کنترل «افزودن زیرجدول» را در فضای کار خود داشته باشد. ساخت/پیوند ردیف، جدا بودن هزینه‌های پروژه و ویرایش با بازکردن ردیف توضیح داده شده؛ ادعای انتشار یا تنظیم خودکار با CSV وجود ندارد. آزمون هدف مرورگر موبایل و مسیر نمونهٔ دخل‌وخرج.


**اپ وب، ستون‌های زیرجدول (۱۴۰۵/۰۹/۱۵):** زیرجدول عنوان ردیف را برای بازکردن نگه می‌دارد و ستون‌های سادهٔ دیگر را فقط از ترتیب نمای قابل‌شناسایی مقصد می‌گیرد. ستون صریحاً پنهان نمایش داده نمی‌شود و تغییر تنظیم نما همان‌جا منعکس می‌شود. اگر بین چند نمای مقصد مبهم باشد، فقط عنوان نمایش داده می‌شود. این رفتار نمایشی است نه تعریف مجوز جدید؛ آزمون هدف Yjs و رندر واقعی با دادهٔ ساختگی است.


- وب: پیش از ذخیرهٔ پیام‌های چت در صفحهٔ موجود یا صفحهٔ تازه، مقصد و گزیدهٔ محتوا نمایش داده می‌شود و فقط با تأیید صریح همان مسیر موجود نوشتن اجرا می‌شود. تغییر فضای کاری پیش‌نمایش را بی‌اعتبار و پاسخ نامطمئن را غیرقابل تکرار از همان تأیید می‌کند. این کار ارسال تازه به مدل یا تغییر دسترسی ندارد. آزمون هدف تنظیم صفحه در fixture، ترتیب بدون تغییر آرایه، و عدم تکرار؛ حساب و سرور واقعی جدا هستند.


**نسخهٔ نصبی، تاریخچهٔ اسپرینت در نمای مدیریت (۱۴۰۵/۰۹/۱۵):** مانند وب `53f3a2c3` و مرور سراسری نسخهٔ نصبی، صفحهٔ مدیریت اسپرینت بسته دیگر ردیف بدون snapshot را انجام‌شده فرض نمی‌کند. شمار کلی اسپرینت جای نتیجهٔ ردیف استفاده نمی‌شود. وضعیت فقط‌خواندنی در هر ردیف روشن است؛ وضعیت امروز، حذف و انتقال دست نخورده‌اند. تست هدف تابعی که هر دو نمای Flutter استفاده می‌کنند؛ نصب و بررسی واقعی جداست.


**کنسول مدیریتی، اعلان خطا و موفقیت (۱۴۰۵/۰۹/۱۵):** در پوستهٔ فارسی، خطای HTTP پیام روشن فارسی و همان کد/توضیح اصلی را به‌صورت متن دارد؛ پیام‌های فنی به HTML تبدیل نمی‌شوند. اعلان موفقیت و خطا نقش خوانش مناسب دارند و متن بلند در عرض کم قابل خواندن است. پوستهٔ انگلیسی کد و متن را انگلیسی نگه می‌دارد. آزمون هدف رندر Askama و اجرای اسکریپت اعلان با DOM ساختگی؛ قرارداد API، سرور و تنظیمات زنده دست نخورده‌اند.


**سایت فروش، فیلتر تازه‌های هم‌بافت (۱۴۰۵/۰۹/۱۵):** صفحهٔ `/updates` یادداشت‌های آزمایش‌شدهٔ زیرجدول وب، جست‌وجوی متن جلسه و کنسول را جدا از خبرهای upstream نشان می‌دهد. فیلتر محلی هر بخش با شمار فارسی و دسترسی صفحه‌کلید است، راهنمای زیرجدول داخلی است و اخطار «کد به معنی انتشار یا خروجی نصبی نیست» حفظ شده. معیار CI: مرورگر موبایل گروه‌بندی‌شده و لینک راهنما. استقرار زنده انجام نشده.


**اپ وب، فیلتر فاصلهٔ زمانی وابستگی‌ها (۱۴۰۵/۰۹/۱۵):** فهرست وابستگی Timeline فقط پیوندهای قابل‌مشاهده و دارای تاریخ را با دامنهٔ «همه، زودتر، دیرتر، بدون فاصله» مرور می‌کند. فیلتر با جست‌وجو، نوع رابطه و تداخل ترکیب می‌شود؛ صفر واقعی از مقدار نامعتبر جداست. داده یا تاریخ تغییری نمی‌کند. آزمون هدف UI واقعی و دامنهٔ نما؛ QA حساب و مرورگر واقعی انجام نشده. مرجع: https://www.notion.com/help/tasks-and-dependencies


- وب: «افزودن به صفحه» برای پاسخ چت روی موبایل هم دیده می‌شود. در انتخاب‌گر مقصد بازکردن شاخه از ذخیره تفکیک شده و دکمه‌های نام‌دار به hover وابسته نیستند. تغییر فقط دسترسی به همان پیش‌نمایش/تأیید ذخیره است؛ مجوز، مدل، فضای کار و قرارداد نوشتن تغییر نمی‌کنند. آزمون هدف دکمه‌های واقعی، مقصد و تأیید قبلی است؛ تست دستگاه/حساب واقعی نداریم.


**نسخهٔ نصبی، کاهش اخطارهای بیلد Grid و کارها (۱۴۰۵/۰۹/۱۵):** در Linux Flutter-CI `47645606096` مرحلهٔ analyze صفر خطای نوع، ۸۲ اخطار و ۲۷۷۵ اطلاع ثبت کرده بود و خروجی نساخت. ۱۱ import‌ بی‌استفادهٔ مسیر اسپرینت، وابستگی و زیرتسک حذف شدند. هیچ قاعده‌ای خاموش نشده و تعدادِ باقی‌مانده از بیلد تازه باید گزارش شود. رفتار، داده و مجوز تغییر نکرده‌اند؛ آزمون هدف Installed UI و بررسی Flutter-CI است.


**کنسول، نمای مشخصات حساب خود مدیر (۱۴۰۵/۰۹/۱۵):** همان fragment احراز هویت‌شدهٔ قبلی با برچسب فارسی در پوستهٔ فارسی و برچسب انگلیسی در پنل انگلیسی نمایش داده می‌شود. مقدار هر مشخصه فقط یک‌بار رندر و escape می‌شود؛ ایمیل، تلفن و زمان جهت مستقل دارند. مسیر، محتوای داده و دسترسی بی‌تغییرند. آزمون هدف Askama و قاعدهٔ CSS در fixture؛ کنسول زنده و مرورگر تأیید نشده‌اند.


**سایت فروش، نمونهٔ آژانس برای تأیید تحویل (۱۴۰۵/۰۹/۱۵):** فایل واقعی فارسی `hambaft-client-approval.csv` سه خروجی ساختگی و ستون‌های پروژه، مرحلهٔ تأیید، مسئول، موعد و بازخورد دارد. جست‌وجوی محلی قالب آن را پیدا می‌کند. دریافت رایگان است؛ پیام، پرداخت یا تأیید رسمی نمی‌فرستد. آزمون هدف: مرورگر موبایل و دریافت فایل از خروجی مستقل Next؛ واردکردن به فضای کار و انتشار عمومی انجام نشده‌اند.


**اپ وب، تفکیک زیرجدول خالی از ردیف موقتاً در دسترس‌نبوده (۱۴۰۵/۰۹/۱۵):** اگر خواندن ردیف پیوندخورده خطا کند یا پیوند در عضویت جاری نباشد، آن حالت زیرجدول خالی گزارش نمی‌شود. تلاش دوباره فقط برای همان ردیف‌های پیوندخوردهٔ موجود در نما است، هیچ شناسه یا مجوزی اضافه نمی‌شود. آزمون هدف رندر UI، خطای ساختگی، بازیابی و ثابت بودن مسیر خواندن؛ انتشار و حساب واقعی انجام نشده.


- وب: متن همان جلسه با کلیک صریح از منوی متن جلسه به فایل UTF‑8 محلی صادر می‌شود. متن عادی و نام‌های نمایش‌داده‌شده حفظ می‌شوند، صدا، خلاصه، یادداشت و دادهٔ اضافی صادر نمی‌شوند. سند، مدل و شبکه در کار نیست. آزمون هدف فایل ساختگی با رندر واقعی `AIMeetingBlock`؛ خروجی مرورگر/حساب واقعی جداست.

**کنسول مدیریت، پرش با صفحه‌کلید (۱۴۰۵/۰۹/۱۵):** اولین پیوند در محتوای پوستهٔ فارسی با Tab دیده می‌شود و بدون جاوااسکریپت به ناحیهٔ اصلی موجود می‌رود؛ پنل کاربر عادی، مقصدهای HTMX و مجوزها عوض نشده‌اند. آزمون هدف رندر واقعی Askama برای ترتیب پیوند، مقصد یکتا و تمرکزپذیر و نبود آن در پنل عادی؛ مرورگر و کنسول زنده بررسی نشده‌اند.

**سایت فروش، راهنمای تأیید تحویل مشتری (۱۴۰۵/۰۹/۱۵):** کاربردها و قالب‌ها به راهنمای فارسی و RTL آژانس و فایل قبلی وصل شدند؛ وضعیت، مسئول و بازخورد در یک ردیف واقعیِ نمونه دیده می‌شوند. راهنما برای ثبت دستی است، نه امضا، پیام یا تأیید رسمی. آزمون هدف Cypress موبایل، پیوندها، sitemap مشروط و بیلد مستقل؛ انتشار عمومی انجام نشده است.

**اپ وب، جست‌وجوی زیرجدول (۱۴۰۵/۰۹/۱۵):** الگوی [جست‌وجوی دیدگاه دیتابیس Notion](https://www.notion.com/help/views-filters-and-sorts) در زیرجدول به عنوان و ستون‌های قابل‌نمایشِ ردیف‌های پیوندخورده و بارگیری‌شده محدود است. فارسی/عربی و ارقام فارسی یکسان جست‌وجو می‌شوند، ولی داده عوض نمی‌شود. جست‌وجو ردیف تازه نمی‌خواند؛ نمایش بیشتر همان مسیر قبلی است. آزمون هدف: ویرایش زندهٔ Yjs، ستون پنهان، مرز صفحه و عدم خواندن پروژهٔ دیگر؛ مرورگر و Cloud بررسی نشده‌اند.

- در خلاصهٔ AI جست‌وجوی هم‌بافت، «لغو دریافت خلاصه» فقط درخواست مرورگر برای همان خلاصه را قطع می‌کند؛ نتایج معمولی و انتخاب فعلی جست‌وجو می‌مانند. پاسخ دیررس نادیده می‌ماند؛ هزینه یا توقف سمت سرویس ادعا نمی‌شود. اجرای دوباره با ارسال صریح؛ آزمون هدف UI و سیگنال جدا در BestMatch است. [راهنمای رسمی جست‌وجوی AI در Notion](https://www.notion.com/help/enterprise-search).

**نسخهٔ نصبی، پایهٔ خواندن زیرجدول وب (۱۴۰۵/۰۹/۱۵):** Rust تنظیم نسخهٔ ۱ را از همان فیلد Yjs می‌خواند و در پاسخ فیلد موجود می‌فرستد، فقط اگر نوع Relation و مقصد معتبر ذخیره‌شده دقیقاً مطابق باشد. داده و مجوز مقصد تغییر نمی‌کنند. آزمون هدف واحد Rust و بیلد SDK/تولید Binding؛ نمایش و جست‌وجوی زیرجدول در Flutter و خروجی نصب هنوز فراهم نیستند.

**کنسول مدیریت، بازگشت به فهرست (۱۴۰۵/۰۹/۱۵):** از جزئیات کاربر و ورود یکپارچه، دکمهٔ فارسی به همان فهرست قبلی با GET و در محتوای اصلی برمی‌گردد. مسیرهای قبلی، مجوز و عملیات کاربر/SSO تغییر نکردند. آزمون هدف رندر Askama با قرارداد مسیر و مقصد؛ کنسول زنده و رفتار مرورگر تأیید نشده‌اند.

**سایت فروش، پیش‌نمایش همهٔ قالب‌های شروع (۱۴۰۵/۰۹/۱۵):** هر شش پیش‌نمایشِ فارسی فقط با بازکردن همان کارت فایل CSV عمومی واقعی را می‌خواند؛ ساختار ستون‌ها کنترل می‌شود و در صورت خطا دانلود جدا و تلاش دوباره برقرار است. فرم ثبت، واردکردن خودکار، خرید یا ذخیره در فضای کار انجام نمی‌شود. آزمون هدف مرورگر موبایل (فایل واقعی/عدم دریافت قبل از کلیک) و بیلد مستقل؛ انتشار زنده انجام نشده است.

**اپ وب، مرتب‌سازی زیرجدول (۱۴۰۵/۰۹/۱۵):** عنوان/متن و مبلغ از سرستون برای ردیف‌های پیوندخورده و بارگیری‌شده صعودی، نزولی یا به ترتیب اولیه نمایش داده می‌شوند؛ خالی در انتها و مرتب‌سازی عددی عددی است. فیلتر همان نما حفظ می‌شود و فایل، پیوند و تنظیم کاربران دیگر تغییر نمی‌کند. الگو: [مرتب‌سازی در نمای دیتابیس Notion](https://www.notion.com/help/views-filters-and-sorts). آزمون هدف ترتیب واقعی در UI با Yjs؛ نه آزمون فضای کار زنده.

- در نوشتن با AI، متن انتخاب‌شده و پیشنهاد آماده را قبل از پذیرش کنار هم می‌بینید. قسمت بین پیشوند و پسوند یکسان برجسته می‌شود؛ متن پیشنهاد بدون اجرای قالب در این پنل نمایش داده می‌شود. اگر یک پیش‌نمایش کوتاه شده باشد تفاوت برجسته نمی‌شود. درخواست مدل، مجوز و مسیر اعمال دست‌نخورده‌اند. آزمون هدف حالت فارسی، متن ناقص و بدون پیشنهاد است. [راهنمای رسمی ویرایش با AI در Notion](https://www.notion.com/en-gb/help/guides/notion-ai-for-docs).

**نسخهٔ نصبی، عضویت جاری ردیف مرتبط (۱۴۰۵/۰۹/۱۵):** مسیر Rust درخواست ردیف‌های مشخص را قبل از خواندن با ردیف‌های فعلی دیتابیس مقصد تطبیق می‌دهد، ترتیب پیوند معتبر را نگه می‌دارد، و موارد حذف‌شده یا تکراری را کنار می‌گذارد. مسیر فهرست کامل، داده و سیاست دسترسی موجود تغییر نمی‌کنند. آزمون واحد مستقل از Cloud است؛ رابط زیرجدول و آزمون چندحساب واقعی هنوز جداست.

**کنسول مدیریت، آزمون مرورگر فارسی (۱۴۰۵/۰۹/۱۵):** پوستهٔ واقعی Askama با حساب ساختگی و منابع محلی در Chrome جداگانه بررسی می‌شود. راست‌چین و جهت مستقل ایمیل، جای منو در دسکتاپ و موبایل، نریختن صفحه و رسیدن به محتوای اصلی با Tab و Enter سنجیده می‌شوند. این آزمون نه حساب واقعی را باز می‌کند نه HTMX یا سرویس زنده را فرا می‌خواند.

**سایت فروش، راهنمای جست‌وجو و مرتب‌سازی زیرجدول (۱۴۰۵/۰۹/۱۵):** راهنمای پروژه جست‌وجوی فارسی، مرتب‌سازی عنوان/عدد، ردیف‌های بیشتر و ثابت ماندن پیوندها را از رفتار آزمودهٔ اپ وب نشان می‌دهد (9029a400 و c616de7e). اجرای این امکانات در سایت یا انتشار روی فضای کار مشتری ادعا نشده است. آزمون هدف رندر راهنما روی موبایل و بیلد مستقل فروش است.

**اپ وب، جمع زیرجدول (۱۴۰۵/۰۹/۱۵):** جمع ستون‌های عددیِ نمایان با انتخاب کاربر از ردیف‌های فعلیِ بارگیری‌شده و فیلترشده محاسبه می‌شود. مقدار نامعتبر یا غایب صفر فرض نمی‌شود و جمع خارج از محدوده جداست. هیچ ردیف، پیوند، واحد یا داده‌ای نوشته یا دوباره خوانده نمی‌شود. [الگوی محاسبهٔ ستون در Notion](https://www.notion.com/help/tables). آزمون هدف زیرجدول واقعی Yjs با تغییر جست‌وجو؛ سرور و مرورگر زنده بررسی نشده‌اند.

- از متن زمان‌دار همان جلسه، فایل محلی WebVTT با زمان شروع/پایان ثبت‌شدهٔ هر بخش تولید می‌شود؛ اگر حتی یک بخش متنی وقت معتبر ندارد گزینهٔ زیرنویس عرضه نمی‌شود و فایل متنی معمولی جداست. فقط متن نمایان و نام گوینده در فایل زیرنویس است؛ نه صدا، خلاصه، مدل، شبکه یا نوشتن سند. [استاندارد W3C](https://www.w3.org/TR/webvtt1/). آزمون هدف Blob/UI، زمان، متن escapeشده و ورودی ناقص.

**نسخهٔ نصبی، پیش‌نمایش عنوان‌های زیرجدول وب (۱۴۰۵/۰۹/۱۵):** اگر مقصد معتبر Rust/Relation یکی باشد، Flutter عنوان ردیف‌های پیوندخوردهٔ فعلی همان صفحه را در دسکتاپ و موبایل نشان می‌دهد. پاسخ قدیمی پس از عوض‌شدن مقصد یا پیوندها کنار گذاشته می‌شود. دسکتاپ ویرایشگر فعلی پیوند را حفظ می‌کند؛ ساخت زیرجدول، ستون‌های دیگر و ویرایش درون جدول در اپ هنوز اضافه نشده‌اند. آزمون هدف صندوق RTL ویجت و تولید SDK؛ خروجی نصب و حساب واقعی تأیید نشده‌اند.

**کنسول، آزمون مرورگر فرم‌های مدیریت (۱۴۰۵/۰۹/۱۵):** فرم‌های واقعیِ ساخت کاربر و ورود یکپارچه با shell ساختگی در Chrome دسکتاپ و عرض موبایل آزموده می‌شوند؛ label فارسی، جهت مستقل ورودی‌های فنی، مقدار پیش‌فرض و ترتیب Tab کنترل شده‌اند. فرم ارسال نمی‌شود؛ کاربر، ارائه‌دهنده، داده و انتشار زنده تغییری نمی‌کنند.

**سایت فروش، تفکیک بلاگ بالادست (۱۴۰۵/۰۹/۱۵):** فهرست بلاگ AppFlowy انگلیسی و مقاله‌های منتشرشده، صفحه‌بندی و RSS قبلی را نگه می‌دارد. اطلاع فارسی و RTL خواننده را به راهنما و تازه‌های هم‌بافت هدایت می‌کند؛ مقاله‌های قبلی به برند هم‌بافت نسبت داده نمی‌شوند. آزمون هدف مرورگر موبایل و فایل خروجی مستقل؛ انتشار عمومی انجام نشده است.

**اپ وب، فیلتر بازهٔ عددی زیرجدول (۱۴۰۵/۰۹/۱۵):** حداقل و حداکثر اختیاری و شامل مرز، با رقم فارسی/عربی و جداساز اعشاری فارسی، فقط برای ستون عددی نمایان و ردیف‌های پیوندخوردهٔ بارگیری‌شده اعمال می‌شوند. ورودی نامعتبر فیلتر قبلی را عوض نمی‌کند. جمع و جست‌وجو با همین نما کار می‌کنند؛ داده، نماهای دیگر و شبکه دست‌نخورده‌اند. [نمونهٔ فیلتر در Notion](https://www.notion.com/help/views-filters-and-sorts). آزمون هدف Yjs و تعامل واقعی UI.

- در پاسخ‌های قبلی جست‌وجوی AI، منابعی که از پیش در همان فضای کار بازشدنی‌اند فوراً در دسترس‌اند؛ بررسی فرادادهٔ منابع حل‌نشده فقط با کلیک انجام می‌شود. تعویض فضای کار جواب قدیمی را پنهان می‌کند و پاسخ دیررس قدیمی نشان داده نمی‌شود. این کار هیچ پرسش یا مدل تازه‌ای اجرا نمی‌کند. [منبع Notion دربارهٔ محدودهٔ جست‌وجو](https://www.notion.com/help/enterprise-search).

**نسخهٔ نصبی، جست‌وجوی عنوان در زیرجدول (۱۴۰۵/۰۹/۱۵):** عنوان‌های از قبل خوانده‌شدهٔ همان رابطه با رقم و حرف فارسی/عربی محلی جست‌وجو می‌شوند. صفر نتیجه از نبود عنوان جداست؛ ردیف و شبکه و مجوز تغییری نمی‌کنند. آزمون هدف ویجت RTL و نبود نوشتن؛ جست‌وجوی ستون‌های عددی، تنظیم زیرجدول و فایل نصب تأیید نشده‌اند.

**کنسول مدیریت، نمایش تاریخ شمسی (۱۴۰۵/۰۹/۱۵):** زمان ساخت/ورود/تأیید در صفحات مدیریت کاربران و ورود یکپارچه، در کنار مقدار ISO اصلی به تاریخ شمسی و ساعت UTC نمایش داده می‌شود. تاریخ نامعتبر، مقدار غایب و مرورگر بدون قابلیت شمسی فقط مقدار قبلی را نشان می‌دهند. آزمایش هدف Chrome رومیزی و موبایل با برابر بودن دو offset؛ داده، تنظیم سرور و کنسول عادی تغییر نکردند.

**سایت فروش، صفحهٔ فرصت‌های شغلی بالادست (۱۴۰۵/۰۹/۱۵):** مسیر قدیمی و لنگر آگهی‌ها باقی است. توضیح فارسی و RTL از ابتدا می‌گوید پیوندها متعلق به AppFlowy هستند و صفحهٔ رسمی برای وضعیت فرصت‌ها مرجع است. فرم، درخواست استخدام، ادعای استخدام هم‌بافت و انتشار عمومی افزوده نشده‌اند. آزمون هدف مرورگر موبایل و بیلد مستقل.

**اپ وب، مرور نتیجهٔ اسپرینت بسته (۱۴۰۵/۰۹/۱۵):** داخل همان اسپرینت، می‌شود فقط کارهای انجام‌شده، ناتمام یا بدون نتیجهٔ ثبت‌شده هنگام بستن را دید. همهٔ گزینه‌ها فقط ردیف‌های نمای فعلی را می‌خوانند؛ جابه‌جایی یا تغییر وضعیت و نتیجهٔ ذخیره‌شده انجام نمی‌شود. [مبنای اسپرینت در Notion](https://www.notion.com/help/sprints). آزمون هدف تغییر فیلتر و عضویت هنگام مرور؛ انتشار زنده انجام نشده است.

- کنار مرور اقدام‌ها، تصمیم‌های صریحِ فهرست‌شده در خلاصهٔ همان جلسه به‌شکل جدا و قابل کپی محلی دیده می‌شوند. متن بحث، اقدام و نشان منبع در کپی نمی‌آیند؛ مدل دوباره اجرا نمی‌شود و تصمیمی حدس زده یا ثبت نمی‌شود. [راهنمای رسمی Notion Notetaker](https://www.notion.com/help/how-to-use-notion-notetaker). آزمون هدف بخش فارسی و اسناد Yjs ساختگی است.

**نسخهٔ نصبی، مرور نتیجهٔ اسپرینت بسته (۱۴۰۵/۰۹/۱۵):** همان فیلتر وب برای نتیجهٔ هنگام بستن به مرور نمای فعلی Flutter منتقل شد: انجام‌شده، ناتمام یا ثبت‌نشده. بک‌لاگ یا اسپرینت فعال نتیجهٔ تاریخی نمی‌گیرند. بازکردن ردیف پس از تغییر فیلتر دوباره عضویت را بررسی می‌کند؛ ذخیره یا تغییر تسک انجام نمی‌شود. آزمون هدف ویجت RTL؛ خروجی نصب یا حساب واقعی تأیید نشده‌اند.

**کنسول مدیریت، دادهٔ ثبت‌نشده در جزئیات کاربر (۱۴۰۵/۰۹/۱۵):** قالب مدیریتی Askama به‌جای خط تیره، نبود شمارهٔ تلفن، زمان تأیید ایمیل یا تلفن و زمان آخرین ورود را واضح و فارسی نشان می‌دهد؛ از نبود زمان، وضعیت حساب یا هویت کاربر استنباط نمی‌شود. زمان‌های موجود همچنان با مقدار اصلی و خوانش شمسی نمایش داده می‌شوند. آزمون هدف `console_render` با دادهٔ ساختگی؛ حساب واقعی یا فرایند تأیید تغییر نکرد.

**وب، خلاصهٔ فیلتر فعال زیرجدول (۱۴۰۵/۰۹/۱۵):** نام ستون عددی و فقط حدهای اعمال‌شده در زیرجدول حتی پس از بستن تنظیمات دیده می‌شوند؛ پیش‌نویسِ اعمال‌نشده جای آن‌ها را نمی‌گیرد. حذف سریع فقط بازه را پاک می‌کند و فوکوس به کنترل اصلی برمی‌گردد؛ جست‌وجو، ردیف‌های بارگیری‌شده و ارتباط ذخیره‌شده دست‌نخورده‌اند. آزمون هدف `RelationItems.loading.test.tsx` با Yjs ساختگی. [مرجع نمایش فیلتر در نماهای نوشن](https://www.notion.com/help/views-filters-and-sorts).

- وب، متن جلسه: جست‌وجو را به برچسب ذخیره‌شدهٔ گوینده محدود کنید یا بدون واژه فقط بخش‌های همان برچسب را ببینید. دو برچسب هم‌نام با هم ادغام نمی‌شوند؛ برچسب حذف‌شده بی‌صدا به همه تغییر نمی‌کند. این کنترل در همان متن موجود و فقط محلی است؛ نه تشخیص هویت، نه اجرای مدل، نه تغییر سند. آزمون هدف `AIMeetingBlock.summary.test.tsx` با Yjs و حالت فقط‌خواندنی. مرجع [Notion Notetaker](https://www.notion.com/help/how-to-use-notion-notetaker).

**نسخهٔ نصبی، ترتیب عنوان‌های زیرجدول (۱۴۰۵/۰۹/۱۵):** کنترل وب برای چرخهٔ اصلی، صعودی و نزولی به پیش‌نمایش فقط‌خواندنی Flutter منتقل شد. از عنوان‌های مرتبط که از قبل دریافت شده‌اند استفاده می‌کند؛ ارقام فارسی و عربی برای ترتیب عددی بخش‌های عنوان یکسان خوانده می‌شوند، عنوان خالی آخر می‌رود و ترتیب‌های برابر پایدارند. ترتیب ذخیره‌شده، ارتباط‌ها و داده‌ها تغییر نمی‌کنند. محدوده فقط عنوان است، نه ستون مبلغ و نه پلی به ترتیب دقیق ICU وب؛ آزمون هدف ویجت راست‌چین، نه دستگاه یا سرور واقعی.

**کنسول مدیریت، جزئیات فرادادهٔ ورود یکپارچه (۱۴۰۵/۰۹/۱۵):** در نبود XML قابل نمایش یا نگاشت سفارشی، توضیح فارسی جای کادر خالی را می‌گیرد. JSON موجود بدون تغییر و چپ‌به‌راست می‌ماند؛ نبود نمایش داده، خرابی ورود یکپارچه یا نبود تنظیمات تلقی نمی‌شود. آزمون هدف Askama و Chrome دسکتاپ/۳۹۰ پیکسل با دادهٔ ساختگی؛ پیوند، تنظیم، داده یا سرور واقعی تغییر نکرد.

**سایت فروش، تفکیک کاتالوگ قالب AppFlowy (۱۴۰۵/۰۹/۱۵):** در ابتدای مسیر قدیمی `/templates`، توضیح فارسی راست‌چین، پیوند قالب‌های فارسی هم‌بافت و پیوند کاتالوگ رسمی پروژهٔ اصلی دیده می‌شوند. خود کاتالوگ انگلیسی، API، متادیتا، مجوز و لینک‌های قالب باقی مانده‌اند؛ فروش یا نصب فعال نشده است. آزمون هدف Cypress دسکتاپ/۳۹۰ پیکسل روی fixture محلی، نه سایت منتشرشده یا سرویس AppFlowy. [کاتالوگ رسمی](https://appflowy.com/templates) و [مرجع طراحی کاتالوگ Notion](https://www.notion.com/templates).

**وب، خانهٔ خالی زیرجدول (۱۴۰۵/۰۹/۱۵):** در فیلتر عددی می‌توان فقط خانه‌های واقعاً خالی ستون انتخاب‌شده را دید. صفر، مقدار نامعتبر و ردیف بارگیری‌نشده خالی تلقی نمی‌شوند. خلاصهٔ فیلتر و جمع ردیف‌های نمایان هماهنگ‌اند؛ جست‌وجو، مجوز و داده‌های ذخیره‌شده عوض نمی‌شوند. آزمون هدف `RelationItems.loading.test.tsx` با Yjs ساختگی. [مرجع فیلتر نماهای نوشن](https://www.notion.com/help/views-filters-and-sorts).

- وب، دریافت نتیجه‌های متن جلسه: دکمهٔ مستقل TXT فقط نتیجه‌های نمایش‌داده‌شدهٔ جست‌وجو/برچسب گوینده، به همان ترتیب، را در مرورگر ذخیره می‌کند. اگر همهٔ نتیجه‌ها هنوز روی صفحه نیستند، «نتیجه‌های بیشتر» اندازهٔ فایل بعدی را تغییر می‌دهد. متن کامل، یادداشت، خلاصه، صدا و نشان‌های منبع در خروجی نیستند. خروجی کامل پیشین تغییر نکرده؛ آزمون هدف Yjs ساختگی بدون مدل یا سرور. [مرجع Notion Notetaker](https://www.notion.com/help/how-to-use-notion-notetaker).

**نسخهٔ نصبی، بازیابی بارگیری زیرجدول (۱۴۰۵/۰۹/۱۵):** در پیش‌نمایش دسکتاپ و موبایل، خطای دریافت ردیف‌های مرتبط با بارگیری و نتیجهٔ خالی فرق دارد؛ «تلاش دوباره» همان درخواست خواندن را فقط برای ارتباط فعلی تکرار می‌کند. پاسخ دیررس یا مربوط به مقصد دیگر طبق محافظ قبلی رد می‌شود و هنگام بارگیری/خطا عنوان قبلی نمایش داده نمی‌شود. آزمون هدف Flutter ویجت راست‌چین با دادهٔ ساختگی؛ دستگاه واقعی و ساخت کامل نیازمند تأیید جدا هستند.

**کنسول مدیریت، خوانایی نقش احراز هویت (۱۴۰۵/۰۹/۱۵):** در جزئیات کاربر، سه کد شناخته‌شدهٔ احراز هویت برچسب فارسی دارند؛ کد اصلی باقی می‌ماند و نقش ناشناخته بدون حدس نمایش داده می‌شود. نقش درخواست، تأیید ایمیل یا مجوز و عضویت فضای کاری از این برچسب استنباط نمی‌شود. آزمون هدف Askama و Chrome دسکتاپ/۳۹۰ پیکسل با دادهٔ ساختگی؛ مجوز و حساب واقعی تغییر نکرد. [مرجع کد نقش Supabase Auth](https://supabase.com/docs/guides/auth/jwt-fields).

**سایت فروش، صفحهٔ دسته و خود قالب AppFlowy (۱۴۰۵/۰۹/۱۵):** توضیح فارسی راست‌چین و پیوند قالب‌های هم‌بافت اکنون در مسیر مستقیم دسته‌بندی و قالب هم دیده می‌شود. در صفحهٔ خود قالب روشن است که استفاده و پیش‌نمایش، همان پیوندهای انتشار AppFlowy هستند. مسیرها، متادیتا، دادهٔ منبع و رفتار خطا تغییر نکرده‌اند. آزمون هدف Cypress دسکتاپ/۳۹۰ پیکسل روی fixture محلی؛ بدون استفاده از قالب واقعی یا انتشار روی سایت زنده. [نمونهٔ رسمی](https://appflowy.com/templates/bug-tracker).

**وب، وضعیت تیک زیرجدول (۱۴۰۵/۰۹/۱۵):** در زیرجدول هزینه یا کار، ستون تیک‌دارِ نمایان به فارسی خوانده می‌شود و برچسب‌های تیک‌خورده، تیک‌نخورده و ثبت‌نشده/نامشخص جدا هستند. فیلتر فقط روی ردیف‌های مرتبط و بارگیری‌شده اعمال می‌شود، با جست‌وجو و بازه ترکیب می‌شود، با تغییر زندهٔ داده به‌روز می‌ماند و در صورت مخفی شدن ستون حذف می‌شود. هیچ تیک، رابطه یا مقدار ذخیره نمی‌شود. آزمون هدف Yjs ساختگی. [نوع ستون در نوشن](https://www.notion.com/help/database-properties).

- وب، منابع گفت‌وگوی AI: فهرست ارجاع‌های همان پاسخ را برحسب فضای کار، وب یا فایل محلی محدود کنید و هم‌زمان در نام‌ها جست‌وجو کنید. این فقط نوع منبع گزارش‌شده در پاسخ را نشان می‌دهد؛ منبع تازه پیدا نمی‌کند، connector یا دسترسی اضافه نمی‌کند و پاسخ یا مدل دوباره اجرا نمی‌شود. آزمون هدف `message-sources.test.tsx` با دادهٔ ساختگی. [مرجع Enterprise Search نوشن](https://www.notion.com/help/enterprise-search).

**نسخهٔ نصبی، خواندن ناقص زیرجدول (۱۴۰۵/۰۹/۱۵):** اگر درخواست خواندن موفق باشد ولی همهٔ شناسه‌های همان ارتباط برنگردند، مانند وب فقط عنوان‌های دریافت‌شده با پیام فارسی و تلاش دوباره دیده می‌شوند؛ اگر هیچ ردیفی برنگردد، به‌جای جدول واقعاً خالی هشدار نمایش داده می‌شود. هیچ نام، تعداد یا علت دسترسی حدس زده نمی‌شود و تلاش دوباره مسیر مجاز قبلی را حفظ می‌کند. آزمون هدف Flutter ویجت راست‌چین با دادهٔ ساختگی؛ دستگاه واقعی و ساخت کامل نیازمند تأیید جدا هستند.

**کنسول مدیریت، پیمایش جدول راست‌چین با صفحه‌کلید (۱۴۰۵/۰۹/۱۵):** در فهرست کاربران و ورود یکپارچه، جدولِ دارای ردیف ناحیهٔ نام‌دار با فوکوس مرئی دارد و با Tab و کلید جهت هنگام پهن بودن پیمایش می‌شود؛ فهرست واقعاً خالی توقف اضافه ندارد. مسیرها، درخواست‌ها و اقدام‌های ردیف تغییر نکرده‌اند. آزمون هدف Askama و Chrome دسکتاپ/۳۹۰ پیکسل با جدول پهن ساختگی؛ بدون حساب یا سرور واقعی. [راهنمای دسترس‌پذیری W3C](https://www.w3.org/WAI/standards-guidelines/act/rules/0ssw9k/).

**سایت فروش، قالب هزینه‌های پروژه (۱۴۰۵/۰۹/۱۵):** فایل رایگان فارسی با سه ردیف ساختگی و یک مبلغ واقعاً خالی به بخش قالب‌ها اضافه شد؛ پیش‌نمایش، دانلود و راهنمای زیرجدول دوطرفه پیوند دارند. نام پروژه در CSV متن است و رابطه، اتوماسیون، پرداخت یا نصب ایجاد نمی‌کند. آزمون هدف Cypress موبایل و بستهٔ تولید مستقل؛ بدون ورود داده به حساب واقعی یا انتشار روی سایت زنده.

**وب، فیلتر گزینهٔ زیرجدول (۱۴۰۵/۰۹/۱۵):** در ستون انتخاب تکی یا چندگانهٔ نمایان، ردیف‌های مرتبط و بارگیری‌شده را با شناسهٔ واقعی گزینه فیلتر کنید؛ گزینه‌های هم‌نام با شماره از هم جدا می‌شوند و مقدار صرفاً متنی، پیوندی حدس نمی‌زند. حذف گزینه، فیلتر را بی‌صدا باز نمی‌کند. داده، رابطه، و مجوز دست‌نخورده‌اند. آزمون هدف Yjs ساختگی. [فیلتر نماهای نوشن](https://www.notion.com/help/views-filters-and-sorts).

- وب، خوانایی منابع گفت‌وگوی AI: نام میزبان پیوند وب پیش از بازکردن کنار عنوان دیده می‌شود؛ فایل محلی یا مقصدی که از اینجا قابل بازکردن نیست، به‌جای دکمهٔ بی‌اثر توضیح دارد. لینک وب فقط HTTP(S) بدون اطلاعات ورود است. این نشان‌ها تأیید دسترسی واقعی به محتوا نیستند و چیزی خودکار باز، ارسال یا تولید نمی‌شود. آزمون هدف `message-sources.test.tsx` با دادهٔ ساختگی. [مرجع Enterprise Search نوشن](https://www.notion.com/help/enterprise-search).

**نسخهٔ نصبی، کاهش هشدارهای ساخت Flutter (۱۴۰۵/۰۹/۱۵):** طبق تحلیل Linux در [اجرای قبلی](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/47678228639/job/146172914301)، ۲۴ import بلااستفاده از فایل‌های رابط موبایل، دیتابیس، ادیتور و فضای کار حذف شد. منطق، گزینه‌های تحلیل و بررسی‌های CI تغییر نکردند. خط مبنا ۰ خطا، ۷۱ warning و ۲۷۸۹ info بود؛ اجرای دقیق جدید باید کاهش و باقی‌مانده را تأیید کند و هنوز خروجی نصب نداریم.

**کنسول مدیریت، کپی پیوند دعوت (۱۴۰۵/۰۹/۱۵):** کپی با اقدام صریح کاربر ابتدا از Clipboard مرورگر و در صورت نبود یا رد دسترسی از مسیر محلی قبلی استفاده می‌کند. نبود پیوند، موفقیت و نیاز به کپی دستی کنار همان دکمه به فارسی اعلام می‌شوند؛ پاسخ دیررس پس از عوض‌شدن پنل پیام اشتباه نمی‌دهد. پیوند دعوت واقعی ساخته، مشاهده یا ارسال نشده است. آزمون هدف Chrome دسکتاپ/۳۹۰ پیکسل با پیوند ساختگی و Clipboard شبیه‌سازی‌شده.

**سایت فروش، راهنمای مرور هزینه‌های زیرجدول (۱۴۰۵/۰۹/۱۵):** در راهنمای فارسی پروژه، گام‌های یافتن خانهٔ مبلغ خالی، بررسی یک دسته و نمایش جمع زیرجدول اضافه شد. مثال ۴۳۰٬۰۰۰ برای دو ردیف نمایان است، نه ادعای جمع کامل؛ صفر با مبلغ خالی و ردیف در دسترس نبودن یکی نیست. راهنما صرفاً مستند قابلیت فعلی اپ وب است، نه امکان تازه در سایت. آزمون هدف Cypress موبایل و بستهٔ تولید مستقل؛ بدون حساب یا انتشار زنده. [مرجع عمومی محاسبهٔ ستون جدول](https://www.notion.com/help/tables).

**وب، شمارش و پاک‌کردن فیلترهای زیرجدول (۱۴۰۵/۰۹/۱۵):** تعداد ردیف‌های نمایان از میان ردیف‌های مرتبط و بارگیری‌شده همیشه روشن است و ردیف دسترس‌ناپذیر را نمی‌شمارد. یک دکمه جست‌وجو، فیلتر عددی، تیک و گزینه را پاک می‌کند، نه ترتیب یا جمع؛ داده و پیوند تغییر نمی‌کنند و صفحهٔ بعد خودکار بارگیری نمی‌شود. آزمون هدف Yjs ساختگی. [فیلترهای نمای نوشن](https://www.notion.com/help/views-filters-and-sorts).

- وب، مرور پیشنهاد نویسندهٔ AI: تغییرهای جداگانه با تطبیق دقیق واژه و فاصله مشخص می‌شوند؛ عبارت یکسان میان دو اصلاح علامت نمی‌خورد. اگر مقایسه از سقف محلی بیشتر باشد، متن‌ها بدون علامت و با توضیح کنار هم می‌مانند. هیچ متن یا تصمیمی اعمال و هیچ مدل دوباره اجرا نمی‌شود. آزمون هدف `writer-original-review.test.tsx` با متن ساختگی. [مرجع Review for me](https://www.notion.com/releases/2026-10-19).

**نسخهٔ نصبی، ادامهٔ کاهش هشدارهای فلاتر (۱۴۰۵/۰۹/۱۵):** در فایل‌های تقویم، اسپرینت، وابستگی، ردیف، الگوی سند و رابط، ۲۳ عملگر بی‌اثر که [تحلیل Linux](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/47681051219/job/146181926805) برای مقادیر قطعی گزارش کرده بود حذف شد. شرط‌های لازم، ذخیره، عقب‌گرد و تنظیمات CI تغییری نکردند. کاهش هدف از ۴۷ هشدار در بازتحلیل دقیق تأیید می‌شود؛ فایل نصب هنوز وجود ندارد.

**کنسول مدیریت، جست‌وجوی ایمیل در فهرست کاربران (۱۴۰۵/۰۹/۱۵):** کادر فارسی با ورودی چپ‌به‌راست و شمارندهٔ خوانا فقط ردیف‌های حاضر در همان فهرست را فیلتر می‌کند؛ نبود نتیجه به معنی نبود کاربر در کل سامانه نیست. مسیرهای جزئیات/حذف، حساب‌ها، داده و سرور تغییر نکردند. بدون جاوااسکریپت، فهرست و عملیات قبلی می‌مانند. آزمون هدف Askama و Chrome دسکتاپ/۳۹۰ پیکسل با ایمیل‌های ساختگی.

**سایت فروش، پیوند دعوت منقضی (۱۴۰۵/۰۹/۱۵):** صفحهٔ قدیمی فارسی و راست‌چین شده و کاربر را برای درخواست دعوت تازه به فرستنده و راهنمای مربوط هدایت می‌کند. نام، تصویر و شمار عضویت از پارامتر تأییدنشدهٔ پیوند نمایش داده یا بارگیری نمی‌شوند؛ referrer صفحه حذف و noindex حفظ است. پیوند دانلود/راهنمای AppFlowy صریحاً جداست. هیچ دعوتی بررسی، تمدید یا ارسال نشده است. آزمون هدف Cypress و بیلد مستقل. [دانلود رسمی AppFlowy](https://appflowy.com/download).

**وب، رفتن از زیرجدول به جدول اصلی (۱۴۰۵/۰۹/۱۵):** بعد از دریافت فرادادهٔ معتبر جدول مقصد، دکمهٔ «باز کردن جدول اصلی» همان نمای مرتبط را با مسیر معمول برنامه باز می‌کند؛ با بازکردن تک‌ردیف ویرایش یا نمای تاریخی یکی نیست. فرادادهٔ نامرتبط یا ناموجود راه میان‌بُر نمی‌دهد و هیچ دسترسی، ردیف یا پیوندی تغییر نمی‌کند. آزمون هدف Yjs ساختگی. [منابع پیوندی در نوشن](https://www.notion.com/help/data-sources-and-linked-databases).

- وب، مرور پیشنهاد نویسندهٔ AI: در مقایسهٔ کامل، «فقط تغییرها» متن مشترک را با نشان حذف زمینه پنهان می‌کند؛ مقایسهٔ جدید به متن کامل برمی‌گردد و حالت یکسان جدا اعلام می‌شود. در متن بریده یا بیش‌ازحد پیچیده گزینهٔ ناقص نشان داده نمی‌شود. سند، مدل و دکمهٔ اعمال تغییری ندارند. آزمون هدف `writer-original-review.test.tsx`. الهام از [Review for me](https://www.notion.com/releases).

**نسخهٔ نصبی، بازیابی آزمون فرمول Dart (۱۴۰۵/۰۹/۱۵):** بعد از ورود ترجمهٔ Flutter به ارزیاب، [CI مستقل](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/47684125421) قبل از اجرای تست به‌دلیل وابستگی `easy_localization` متوقف می‌شد. ترجمه با import شرطی در Flutter همان کلید و پارامتر را می‌گیرد؛ Dart فرمانی از پیام پایدار برای آزمون استفاده می‌کند. منطق فرمول یا موارد آزمون حذف نشده و تست جدید خطای ستون ناشناخته و تقسیم بر صفر را بررسی می‌کند. این آزمون، ساخت نصب یا اجرای واقعی Flutter نیست. [مستند Dart دربارهٔ import شرطی](https://dart.dev/tools/pub/create-packages).

**کنسول مدیریت، جست‌وجوی شناسهٔ ورود یکپارچه (۱۴۰۵/۰۹/۱۵):** در `admin_sso_list.html`، جست‌وجوی فارسی شناسه فقط فهرست حاضر را فیلتر می‌کند؛ متن ورودی چپ‌به‌راست است و نبود نتیجه به معنی نبود ارائه‌دهنده در سامانه نیست. جاوااسکریپت مشترک با فهرست کاربران، مسیرها و تنظیمات SSO را تغییر نمی‌دهد. آزمون هدف Askama و Chrome دسکتاپ/۳۹۰ پیکسل با شناسه‌های ساختگی؛ حساب و سرور واقعی بررسی نشده‌اند.

**سایت فروش، راهنمای ردیف‌های ناپیدای زیرجدول (۱۴۰۵/۰۹/۱۵):** صفحهٔ راهنما به رفع مشکل هزینه‌های پروژه پیوند می‌دهد. متن فرق فیلتر محلی، بارگیری و ردیف در دسترس نبودن را توضیح می‌دهد و باز کردن جدول اصلی را فقط در صورت نمایش دکمه پیشنهاد می‌کند (اپ وب: 168e8165، 28c394fa و a96cc6c1). هیچ ردیف یا پیوندی در خود سایت بارگیری، تنظیم یا ویرایش نمی‌شود. آزمون هدف Cypress موبایل از راهنما و بستهٔ تولید مستقل؛ انتشار زنده انجام نشده است.

**اپ وب، مرتب‌سازی موعد در زیرجدول (۱۴۰۵/۰۹/۱۵):** در `RelationItems` سرستون نمایان تاریخ از رمزگشای جدول استفاده می‌کند و بازه‌ها را با زمان شروع ذخیره‌شده می‌چیند. مقدار خالی/نامعتبر همیشه انتها می‌ماند؛ تاریخ برابر ترتیب قبلی دارد و کلیک سوم چینش اصلی را برمی‌گرداند. این فقط نمایش ردیف‌های پیوندخوردهٔ بارگیری‌شده است؛ تاریخ جلالی، داده، ترتیب پیوندها و جدول اصلی تغییر نمی‌کنند. آزمون هدف Jest/Yjs با تاریخ و بازهٔ ساختگی، بدون حساب واقعی. [راهنمای مرتب‌سازی موعد در Notion](https://www.notion.com/help/create-a-database).

**اپ وب، دسترسی مستقیم به اولین تغییر نویسندهٔ AI (۱۴۰۵/۰۹/۱۵):** در مقایسهٔ قابل محاسبه، هر ستون دارای تغییر دکمهٔ مستقل دارد که فوکوس را به اولین عبارت علامت‌خورده می‌برد؛ در ستون بدون تغییر یا متن بریده دکمه‌ای اضافه نمی‌شود. آزمون هدف React بررسی می‌کند فوکوس به ستون انتخاب‌شده برسد؛ مرورگر واقعی، مدل و حساب واقعی اجرا نشده‌اند و متن سند اعمال نمی‌شود. [مرجع عمومی مسیر بازبینی](https://www.notion.com/releases).

**نسخهٔ نصبی، شمارنده و پاک‌کردن جست‌وجوی زیرجدول (۱۴۰۵/۰۹/۱۵):** در پیش‌نمایش فقط‌خواندنی، تعداد عنوان‌های نمایش‌داده‌شده در برابر تعداد عنوان‌های واقعاً بارگیری‌شده اعلام می‌شود؛ ردیف‌های نخوانده تخمین زده نمی‌شوند و هشدار خواندن ناقص باقی می‌ماند. پاک‌کردن جست‌وجو صفحهٔ اول را برمی‌گرداند اما مرتب‌سازی و پیوندها دست‌نخورده‌اند (رفتار وب در 168e8165). آزمون هدف Flutter Widget راست‌چین با دادهٔ آزمایشی؛ نه نصب واقعی یا حساب آنلاین.

**کنسول مدیریت، پیمایش فرادادهٔ ورود یکپارچه (۱۴۰۵/۰۹/۱۵):** در جزئیات ورود یکپارچه، فقط کادرهای دارای XML یا JSON با Tab قابل فوکوس‌اند، نام فارسی دارند و کد همچنان چپ‌به‌راست و escaped نمایش داده می‌شود. کلید جهت کادر بلند را پیمایش می‌کند؛ متن یا تنظیمات ارائه‌دهنده تغییر نمی‌کند. آزمون هدف Askama و Chrome دسکتاپ/۳۹۰ پیکسل با کد ساختگی؛ سرور یا ارائه‌دهندهٔ واقعی استفاده نشده.

**سایت فروش، تفکیک مسیر انتقال از Notion (۱۴۰۵/۰۹/۱۵):** در مقایسهٔ قدیمی AppFlowy، دکمهٔ انتقال وابسته به دامنهٔ پیکربندی و پیام «در حال انتقال» مبتنی بر پارامتر URL جای خود را به دو راهنمای متمایز داده‌اند: آزمون فارسی هم‌بافت و راهنمای رسمی AppFlowy. CTA فروش قدیمی از همان صفحه حذف شده، مقایسهٔ انگلیسی باقی است و canonical بالادست/noindex اعمال می‌شود. هیچ فایل، اطلاعات حساب یا درخواست انتقال فرستاده نمی‌شود. آزمون هدف Cypress موبایل و build مستقل؛ بدون انتشار زنده. [راهنمای رسمی AppFlowy](https://docs.appflowy.io/docs/guides/import-from-notion).

**اپ وب، ترتیب گزینه در زیرجدول (۱۴۰۵/۰۹/۱۵):** در زیرجدول، سرستون نمایان تک‌انتخابی طبق ترتیب ثبت‌شدهٔ گزینه‌های مقصد مرتب می‌شود، نه بر اساس نام یا رنگ. گزینه‌های هم‌نام با شناسه متمایز می‌مانند و سلول‌های خالی، حذف‌شده یا چندمقداری نامعتبر در انتها هستند. تغییر ترتیب در مقصد نتیجهٔ نمایشی را تازه می‌کند؛ ذخیره، پیوندها و مرتب‌سازی جدول اصلی دست‌نخورده‌اند. ستون چندانتخابی به این مرحله اضافه نشده است. آزمون هدف Jest/Yjs با رکورد ساختگی؛ حساب واقعی بررسی نشده. [راهنمای ترتیب گزینه‌ها در Notion](https://www.notion.com/help/views-filters-and-sorts).

**اپ وب، عنوان مستقل منابع پاسخ AI (۱۴۰۵/۰۹/۱۵):** در `message-sources`، عنوان هر ارجاع موجود با همان بارگذار فعلی مستقل آماده می‌شود؛ پاسخ دیررس یا خطای یک منبع، عنوان آمادهٔ منبع دیگر را معطل نمی‌کند. نتیجه به بارگذار و مجموعهٔ منبع همان نمای پاسخ محدود است؛ عنوان اولیه تا آماده‌شدن حفظ می‌شود. هیچ منبع تازه، مدل، درخواست بازکردن صفحه یا تغییر مجوز اضافه نشده است. آزمون هدف React با بارگذار ساختگی، بدون حساب یا دادهٔ واقعی. [راهنمای منابع Notion AI](https://www.notion.com/help/notion-ai-faqs).

**کنسول مدیریت، مشخص‌بودن بخش فعال (۱۴۰۵/۰۹/۱۵):** در منوی فارسی، بخشِ واقعاً نمایش‌داده‌شده با خط راست‌چین، وزن متن و نشانِ قابل خواندن با صفحه‌خوان مشخص می‌شود؛ کلیک یا خطای درخواست به‌تنهایی بخش را عوض نمی‌کند. مسیرها، فرم‌ها و تنظیمات تغییری ندارند. آزمون هدف Askama و Chrome دسکتاپ/۳۹۰ پیکسل؛ رویداد تعویض پنل شبیه‌سازی شده و کنسول زنده آزمایش نشده. [مستند رویداد HTMX](https://htmx.org/events/#htmx:afterSettle).

**سایت فروش، راهنمای انتخاب نسخه برای زیرجدول (۱۴۰۵/۰۹/۱۵):** صفحهٔ نسخه‌ها فرق استفادهٔ وب برای پیوند/فیلتر ردیف و پیش‌نمایش عنوان در نسخهٔ نصبی در حال توسعه را از رفتار آزموده‌شده (fce22243 و f4097862) توضیح می‌دهد. پیوند به راهنمای هزینه‌ها، نه نصب‌کننده یا مسیر پرداخت، اضافه شده است. آزمون هدف Cypress موبایل و بیلد مستقل؛ وضعیت انتشار زنده و فایل نصب تغییر نکرده.

**Flutter، حفاظت نمایش RichText و Formula/Rollup (۱۴۰۵/۰۹/۱۵):** نمایش عنوان‌های متکی به RichText محاسباتی در کارت، زیرردیف، وابستگی و داشبورد پنهان می‌شود و تغییر metadata خواندن/نوشتن معوق را باطل می‌کند. راهنمای Formula و نام عملیات Rollup از ترجمه‌های موجود استفاده می‌کنند؛ Rollup شمارش مقدار خالی/پر را هم پشتیبانی می‌کند. `git diff --check` پاک بود؛ تست، analyze و build اجرا نشدند. هیچ کد Rust تغییر نکرد و کامپایل Rust اجرا نشد.

**اپ وب، فیلتر موعد ثبت‌نشده در زیرجدول (۱۴۰۵/۰۹/۱۵):** در ستون تاریخ نمایان، گزینهٔ «بدون تاریخ» سلول خالی را از تاریخ نامعتبر جدا می‌کند؛ «تاریخ ثبت‌شده» زمان شروع معتبر را می‌سنجد. ردیف نخوانده خالی فرض نمی‌شود، هشدار در دسترس نبودن باقی می‌ماند و پاک‌کردن همهٔ فیلترها این شرط را هم حذف می‌کند. رفتار محلی و محدود به ردیف‌های بارگیری‌شده است؛ هیچ تاریخ یا پیوندی تغییر نمی‌کند. آزمون هدف Jest/Yjs با دادهٔ ساختگی. [فیلتر تاریخ در مستند رسمی Notion](https://developers.notion.com/reference/filter-data-source-entries).

**اپ وب، زمان ثبت‌شده در فایل نتایج متن جلسه (۱۴۰۵/۰۹/۱۵):** گزینهٔ خاموشِ پیش‌فرض به کاربر اجازه می‌دهد همان زمان شروعِ نمایش‌داده‌شده را کنار متن نتیجه‌های قابل مشاهده در TXT بیاورد. زمان غایب یا نامعتبر ساخته نمی‌شود؛ تغییر جست‌وجو/برچسب گزینه را خاموش می‌کند. صدا، یادداشت، خلاصه و ردیف نادیده صادر نمی‌شوند؛ متن روی مرورگر تولید می‌شود و مدلی اجرا یا سندی نوشته نمی‌شود. آزمون هدف React/Yjs و محتوای فایل با دادهٔ ساختگی. [راهنمای یادداشت جلسه در Notion](https://www.notion.com/help/category/ai-meeting-notes).

**نسخهٔ نصبی، پاک‌سازی هشدارهای دیتابیس Flutter (۱۴۰۵/۰۹/۱۵):** در Sprint، Feed، Map، Timeline و واردکردن قالب، ۹ مورد گزارش‌شده در تحلیل بیلد قبلی بازبینی و عبارت یا متغیر بلااستفاده حذف شد؛ حالت انتخاب راست‌چین، مقصد کارهای باز Sprint، خالی‌بودن فایل و تعداد ردیف بی‌موعد همان قبلی است. هیچ بررسی تحلیل غیرفعال نشده. آزمون هدف رابط Flutter؛ نتیجهٔ تحلیل کامل و فایل نصب جدا باید تأیید شوند.

**کنسول مدیریت، وضعیت بازشدن بخش در منو (۱۴۰۵/۰۹/۱۵):** ارسال درخواست از دکمهٔ منو وضعیت فارسیِ در حال باز شدن را اعلام می‌کند؛ خطای همان درخواست پیام روشن دارد، درخواست قدیمی پیامِ جدید را پاک نمی‌کند و بخشِ فعال صرفاً از محتوای پنل خوانده می‌شود. هیچ مسیر، ارسال فرم یا عملیات حساب عوض نشده است. آزمون هدف Askama/Chrome با رویداد شبیه‌سازی‌شده، نه اتصال کنسول زنده. [رویدادهای رسمی HTMX](https://htmx.org/events/#htmx:beforeSend).

**سایت فروش، خوانایی آرشیو نسخه‌های AppFlowy (۱۴۰۵/۰۹/۱۵):** در `/what-is-new` عنوان، توضیح و پیامِ در دسترس نبودن فارسی و راست‌چین‌اند؛ یادداشت موجود با زبان اصلی، لینک رسمی و canonical/noindex باقی است. دعوت مشترک به ثبت‌نام/تماس فروش از صفحهٔ آرشیو حذف شد تا وعدهٔ AppFlowy با هم‌بافت اشتباه نشود. آزمون هدف Cypress موبایل و بیلد مستقل؛ هیچ انتشار زنده یا خریدی انجام نشده. [آرشیو رسمی AppFlowy](https://appflowy.com/what-is-new).

**اپ وب، بازهٔ تاریخ زیرجدول (۱۴۰۵/۰۹/۱۵):** در فیلتر وضعیت تاریخ، بازهٔ جلالی برای رابط فارسی و میلادی برای رابط دیگر با parser معتبر همان محصول اعمال می‌شود. کل روز پایان حساب می‌شود و معیار، زمان شروع ثبت‌شدهٔ ردیف است. پیش‌نویس نامعتبر فیلتر قبلی را عوض نمی‌کند؛ رکورد نخوانده و موعد خالی به بازه وارد نمی‌شوند. تغییری در تاریخ یا پیوند ذخیره نمی‌شود. آزمون هدف Jest/Yjs با پایان روز، روز بعد، ارقام فارسی و تاریخ نامعتبر؛ بدون حساب واقعی. [مستند فیلتر تاریخ Notion](https://developers.notion.com/reference/filter-data-source-entries).

**اپ وب، فیلتر زمانِ متن جلسه (۱۴۰۵/۰۹/۱۵):** در همان جست‌وجوی متن موجود، بازهٔ زمان شروع ثبت‌شده (دقیقه:ثانیه یا ساعت:دقیقه:ثانیه با ارقام فارسی/عربی) می‌تواند با متن و برچسب گوینده ترکیب شود. دو سر بازه مشمول‌اند، زمان نامعلوم حدس زده نمی‌شود و پیش‌نویس نامعتبر فیلتر قبلی را عوض نمی‌کند. نتیجه و TXT همان محدودهٔ نمایان را می‌گیرند؛ مدل، صدا، سند یا سرور تغییر نمی‌کند. آزمون هدف React/Yjs با جلسۀ ساختگی. [مرجع عمومی یادداشت جلسهٔ Notion](https://www.notion.com/help/category/ai-meeting-notes).

**نسخهٔ نصبی، حفظ اجرای فعال Flutter-CI روی main (۱۴۰۵/۰۹/۱۵):** دو اجرای قبلی، از جمله اجرای کامل f2a71a14، پیش از تحلیل نهایی لغو شدند. `.github/workflows/flutter_ci.yaml` روی main اجازه می‌دهد اجرای فعال به پایان برسد و اجرای جدید منتظر بماند؛ آخرین اجرا همچنان جای اجرای منتظر قبلی را می‌گیرد. لغو اجرای قدیمی PR و release، شروط شروع، گیت تحلیل، تست‌ها و تولید بسته ثابت است. پذیرش و صف workflow به‌تنهایی به معنای موفقیت بیلد یا تولید فایل نصب نیست. [مستند هم‌زمانی GitHub Actions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency).

**نسخهٔ نصبی، بازگرداندن سازگاری تحلیل پس از ادغام (۱۴۰۵/۰۹/۱۵):** در اجرای لینوکسِ 5a387566 (146233356539)، ۲۲ خطای تحلیل جدید از importهای جاافتادهٔ زیرآیتم، Sprint و وابستگی‌ها و سه فراخوانی Timeline با شناسه به‌جای FieldInfo گزارش شد. importهای واقعی برگردانده شد و فراخوانی‌ها همان FieldInfo را به مسیر محافظت‌شدهٔ خواندن عنوان می‌دهند. کنترل دسترسی، رفتار دیتابیس و گیت تحلیل حذف یا تضعیف نشده‌اند. تا اجرای دقیق جدید، رفع خطاها و تولید فایل نصب تأییدشده نیستند.

**کنسول مدیریت، کارت‌های ابزار سرویس (۱۴۰۵/۰۹/۱۵):** صفحهٔ ابزارها کار pgAdmin و MinIO را با توضیح فارسی، نام اصلی چپ‌به‌راست و پیوند قابل تشخیص برای صفحه‌کلید روشن می‌کند. مسیرهای قبلی، آیکون‌ها و مجوز سرویس دست نخورده و ظاهر دسکتاپ/موبایل از دادهٔ ساختگی بررسی می‌شود؛ هیچ سرویس واقعی باز یا دستکاری نشده. [مستند pgAdmin](https://www.pgadmin.org/docs/) و [مستند MinIO](https://docs.min.io/).

**سایت فروش، الگوی گزارش مشکل نمایش (۱۴۰۵/۰۹/۱۵):** صفحهٔ راهنمای پشتیبانی یک الگوی ثابت و فقط‌خواندنی برای مشکل عکس/فونت دارد. کپی تنها با کلیک کاربر و در مرورگر است؛ اگر Clipboard رد شود، متن برای کپی دستی انتخاب می‌شود. هیچ ورودی گزارش، ارسال، ذخیره یا آدرس خصوصی افزوده نشده و به کاربر گفته می‌شود پارامتر یا پیوند دعوت را در گزارش نگذارد. آزمون هدف Cypress موبایل و بیلد مستقل؛ علت مشکل روی دامنهٔ زنده هنوز معلوم نیست.

**اپ وب، فیلتر یک‌طرفهٔ تاریخ زیرجدول (۱۴۰۵/۰۹/۱۵):** ثبت «از تاریخ» به‌تنهایی همهٔ شروع‌های از آن روز به بعد را می‌گیرد و «تا تاریخ» به‌تنهایی کل آن روز و قبل را. هر دو مرز خالی خطاست و نتیجهٔ قبلی حفظ می‌شود. از تقویم مشترک جلالی/میلادی استفاده می‌شود؛ پیوند، ترتیب و تاریخ ذخیره تغییر نمی‌کند. آزمون هدف Jest/Yjs با هر مرزِ مستقل، دو مرز خالی و کل روز پایان؛ بدون حساب واقعی. [گزینه‌های تاریخ Notion](https://developers.notion.com/reference/filter-data-source-entries).

**اپ وب، کپی یک نتیجهٔ متن جلسه (۱۴۰۵/۰۹/۱۵):** در کنار هر نتیجهٔ نمایان، کپی فقط متن همان بخش، برچسب گوینده و زمان شروعِ ثبت‌شدهٔ آن را به‌صورت متن ساده برمی‌دارد. نشان‌های ارجاع، متن نتایج دیگر، صوت و یادداشت‌ها کپی نمی‌شوند؛ خطای دسترسی Clipboard جدا اعلام می‌شود. هیچ ارسال به مدل یا تغییری در سند انجام نمی‌شود. آزمون هدف React/Yjs با Clipboard شبیه‌سازی‌شده و متن ساختگی. [مرجع عمومی یادداشت جلسهٔ Notion](https://www.notion.com/help/category/ai-meeting-notes).

**نسخهٔ نصبی، کاهش هشدارهای تحلیل Flutter (۱۴۰۵/۰۹/۱۵):** در اجرای دقیق 5afaf04a، ۲۲ خطای ادغام قبلی دیگر دیده نشدند؛ Linux و Windows به‌ترتیب ۱۶ و ۱۹ هشدار دارند و هنوز در گیت تحلیل متوقف‌اند. در این تغییر ۱۱ import بلااستفاده، ۲ متغیر بلااستفاده، یک دستور غیرقابل‌دسترسی بعد از switch کامل و سه علامت غیرضروری زیر شرط null حذف شدند. شرط دسترسی، رفتار، پارامتر تحلیل و گیت نصب تغییر نکردند. کاهش نهایی هشدارها و فایل نصب نیازمند اجرای دقیق بعدی است.

**کنسول مدیریت، خوانایی «حساب من» (۱۴۰۵/۰۹/۱۵):** دکمهٔ حساب در سربرگ عنوان فارسی دارد و ایمیل چپ‌به‌راست می‌ماند. خودِ صفحهٔ حساب از نمایش جلالی/UTC موجود استفاده می‌کند و زمان‌های ثبت‌نشده را فارسی نشان می‌دهد؛ متن تاریخ اصلی محفوظ و صفحهٔ مشترک انگلیسی بدون اسکریپت همان مقدار قبلی را دارد. حساب، مسیر و مجوز کاربر دست نخورده و آزمون هدف Askama/Chrome با پروفایل ساختگی است.

**سایت فروش، تازه‌های کاربردی وب و نسخهٔ نصبی (۱۴۰۵/۰۹/۱۵):** صفحهٔ تازه‌ها فیلتر تاریخ زیرجدول (8ec81fc)، کپی یک بخش از متن جلسه (cbad388) و شمارندهٔ پیش‌نمایش فقط‌خواندنی نصبی (fce22243) را با دامنهٔ آزموده‌شده بازتاب می‌دهد. انتشار آنلاین یا فایل نصب ادعا نشده و فیلتر مستقل نسخهٔ نصبی حفظ شده. آزمون هدف Cypress موبایل و بیلد مستقل.

**اپ وب، آزمون بازیابی زیرجدول دو پروژه (۱۴۰۵/۰۹/۱۵):** در fixture ساختگی Yjs، پروژه الف و ب هرکدام هزینهٔ جدا در جدول مشترک دارند و هر دو هزینه به یک کالای کاتالوگ پیوند دارند. پس از بازخوانی snapshot، زیرجدول هر پروژه فقط هزینهٔ خودش را نشان می‌دهد و جدول مشترک هر دو را نگه می‌دارد. دکمهٔ عنوان همان ردیف هزینه را باز می‌کند؛ مقدار در خود پیش‌نمایش ویرایش نمی‌شود. آزمون دادهٔ آماده و مسیر نمایش/ناوبری با بارگذار ساختگی است، نه ایجاد تعاملی ردیف یا سرویس/حساب آنلاین.

**اپ وب، نشان آخرین بخش متن جلسه (۱۴۰۵/۰۹/۱۵):** بعد از پیمایش به بخش واقعاً حاضر، همان نتیجه با نشان فارسی و `aria-current` مشخص می‌شود؛ بخش ناپیدا پیام خطا دارد و نتیجهٔ قبلی فعال نمی‌ماند. تغییر محدودهٔ جست‌وجو نشان را پاک می‌کند؛ متن، فیلتر سرور و مدل دست نخورده‌اند. آزمون هدف React/Yjs با پیمایش شبیه‌سازی‌شده و متن ساختگی. [راهنمای دسترس‌پذیری نشان موقعیت](https://www.w3.org/WAI/WCAG21/Techniques/aria/ARIA26).

**نسخهٔ نصبی، دو بررسی نوع تکراری در پیوند داخلی (۱۴۰۵/۰۹/۱۵):** در اجرای دقیق fc556177 روی لینوکس فقط دو هشدار باقی ماند: خروجی parser از پیش `LocalBlockLink?` است، بنابراین بعد از بررسی null دو `is LocalBlockLink` اضافه‌اند. فقط همان عبارت‌های همیشه‌درست حذف شدند؛ شرط داخلی‌بودن فضای کار برای بلوک همگام، بررسی دسترسی خواندن و بازبینی انتخاب پس از انتظار کامل باقی مانده‌اند. گیت تحلیل، نصب، سیاست و payload دست نخورده‌اند. کاهش به صفر هشدار و فایل نصب نیازمند اجرای دقیق تازه است.

**کنسول مدیریت، فارسی‌سازی پیام موفقیت (۱۴۰۵/۰۹/۱۵):** در پوستهٔ فارسی، پیام‌های شناخته‌شدهٔ ساخت کاربر، تغییر رمز، افزودن/حذف ارائه‌دهندهٔ ورود و موفقیت عمومی به فارسی نمایش داده می‌شوند. متن ناشناخته به‌صورت ساده و پیام‌های پوستهٔ انگلیسی بدون تغییرند. پاسخ API، حساب‌ها، مسیرها و عملیات دست‌نخورده‌اند. آزمون هدف Node و Chrome با رویداد و پاسخ ساختگی؛ هیچ حساب یا ارائه‌دهندهٔ واقعی تغییر نکرد.

**سایت فروش، کنترل عکس پیشنهادهای منوی دسکتاپ (۱۴۰۵/۰۹/۱۵):** عکس و مقصد پیشنهادها خودکار عوض نمی‌شوند؛ دکمه‌های مستقل با نام فارسی از صفحه‌کلید قابل دسترسی‌اند و دیگر داخل پیوند قرار ندارند. شکست بارگیری عکس روی همان کارت پس‌زمینهٔ خوانا می‌دهد و مقصد را عوض نمی‌کند. آزمون هدف Cypress دسکتاپ با تصویر محلی واقعی و ۴۰۴ ساختگی؛ نتیجه علت مشکل روی دامنهٔ زنده نیست. [الگوی دسترس‌پذیری W3C](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/).

**اپ وب، جلوگیری از پیوند دیررس ردیف زیرجدول (۱۴۰۵/۰۹/۱۵):** در ساخت و پیوند ردیف، بعد از تأیید ایجاد دوباره بررسی می‌شود که همان ردیف و ستون مبدأ، جدول مقصد و مجوز قبلی برقرار باشند. اگر زمینه دیگر همان نیست، ردیف ساختۀ سرور دست‌نخورده می‌ماند ولی به پروژهٔ دیگر پیوند نمی‌خورد. در همان زمینهٔ قابل مشاهده به کاربر گفته می‌شود پیش از ساخت دوباره جدول مقصد را بررسی کند. آزمون هدف React/Yjs با پاسخ ساختگیِ دیررس؛ نه حساب واقعی و نه ایجاد واقعی. [راهنمای رابطه‌ها در Notion](https://www.notion.com/help/relations-and-rollups).

**اپ وب، محدودهٔ خروجی متن جلسه:** تعداد بخش‌های نمایش‌داده‌شده در کنار کل نتیجه‌ها اعلام می‌شود تا قبل از دریافت TXT روشن باشد که آیا «نتیجه‌های بیشتر» لازم است. شمارش با جست‌وجو و نمایش بخش‌های بعدی به‌روز می‌شود؛ فایل همچنان تنها نتیجه‌های نمایش‌داده‌شده را دارد. آزمون هدف React/Yjs و محتوای فایل با دادهٔ ساختگی؛ بدون مدل، شبکه یا تغییر سند.

**کنسول مدیریت، توضیح فارسی خطای HTTP:** وضعیت‌های ۴۰۰، ۴۰۱، ۴۰۳، ۴۰۴ و ۴۲۹ توضیح متناسب دارند. کد، دلیل و بدنهٔ موجود به همان صورت متن ساده باقی می‌مانند؛ وضعیت ناشناخته پیام عمومی دارد و پوستهٔ انگلیسی تغییر نکرده است. آزمون هدف Node و Chrome برای اعلان خطای HTMX ساختگی؛ هیچ حساب، مجوز یا پاسخ سروری تغییر نکرد.

**سایت فروش، راهنمای نصب نسخهٔ اصلی AppFlowy:** عنوان و مراحل راهنمای قدیمی به فارسی و راست‌چین‌اند، با نام اصلی AppFlowy و انتخاب مستقل راهنما برای مک، ویندوز و لینوکس. تغییر گزینه فقط متن و تصویر راهنما را عوض می‌کند و بسته‌ای انتخاب یا دانلود نمی‌کند. آزمون هدف Cypress در نمای موبایل؛ مسیر و بسته‌های AppFlowy از انتشار هم‌بافت جدا باقی می‌مانند.

**اپ وب، ادامهٔ بارگیری زیرجدول:** اگر هیچ‌کدام از ردیف‌های دستهٔ اول در دسترس نباشند، هشدار پابرجاست ولی «نمایش ردیف‌های بیشتر» پنهان نمی‌شود. دستهٔ بعد فقط با کلیک و فقط از ردیف‌های مرتبط همان رکورد خوانده می‌شود؛ محدودیت دسترسی، رفتار تلاش دوباره و ردیف‌های پروژه‌های دیگر دست‌نخورده‌اند. آزمون هدف React/Yjs با خطای ساختگی دستهٔ اول؛ نه سرور زنده. [مرجع رابطه‌ها در Notion](https://www.notion.com/help/relations-and-rollups).

**اپ وب، پاک‌کردن جست‌وجوی متن جلسه:** یک دکمه واژه، گوینده، بازه و پیش‌نویس زمان، محدودهٔ خروجی TXT و نشان آخرین بخش بازشده را پاک می‌کند و تمرکز را به جست‌وجو بازمی‌گرداند. متن جلسه، فیلترهای دیگر سند و سرویس مدل تغییر نمی‌کنند. آزمون هدف React/Yjs با بازهٔ ساختگی، بارگیری و بررسی تمرکز. [راهنمای Notion Notetaker](https://www.notion.com/help/how-to-use-notion-notetaker).

**نسخهٔ نصبی، پاک‌سازی تحلیل خط زمانی:** در `timeline_page.dart` و `timeline_calendar.dart` فقط ۱۵۳ ویرگول پایانی در محل گزارش‌شده توسط تحلیل لینوکس اضافه شده است؛ تغییر به punctuation محدود است، کد اجرایی و تنظیم‌های تحلیل دست‌نخورده‌اند. کاهش دقیق پیام‌ها و امکان بسته‌بندی باید با اجرای کامل تازه تأیید شود.

**کنسول مدیریت، پاک‌کردن جست‌وجوی فهرست:** دکمهٔ فارسی کنار جست‌وجوی کاربران و ارائه‌دهندگان ورود، فقط فیلتر همان فهرست را پاک و تمرکز را به کادر برمی‌گرداند. ردیف‌های از قبل بارگیری‌شده دوباره دیده می‌شوند؛ هیچ درخواست، تغییر حساب، یا تغییر تنظیم ورود انجام نمی‌شود. آزمون هدف Chrome با هر دو فهرست ساختگی.

**سایت فروش، آماده‌شدن انتخاب راهنمای نصب:** انتخاب‌گر سیستم‌عامل تا آماده‌شدن بخش تعاملی غیرفعال است تا انتخابی که هنگام بارگیری انجام می‌شود از دست نرود. نسخهٔ ایستا همچنان راهنما و پیوند رسمی را نشان می‌دهد. آزمون مرورگر قبل از انتخاب منتظر فعال‌شدن کنترل می‌ماند؛ مسیر دریافت بسته تغییر نکرده است.

**اپ وب، عنوان خالی در زیرجدول:** ردیف مرتبطِ بارگیری‌شده که عنوان ندارد با برچسب قابل مشاهدهٔ «ردیف بدون عنوان» باز می‌شود. عنوان اصلی سمت داده تغییر نمی‌کند، برچسب وارد جست‌وجو یا مرتب‌سازی نمی‌شود و با ثبت عنوان واقعی جایگزین می‌گردد. ستون‌های دیگر و ردیف‌های خارج از دسترس تغییری ندارند. آزمون هدف React/Yjs با تغییر عنوان و باز کردن همان شناسه. [مرجع رابطه‌ها در Notion](https://www.notion.com/help/relations-and-rollups).

**اپ وب، جمع‌کردن دوبارهٔ خلاصهٔ جست‌وجوی AI:** پس از خواندن پاسخ بلند، همان دکمه نمای کوتاه را برمی‌گرداند و وضعیت و ناحیهٔ وابسته را برای صفحه‌خوان مشخص می‌کند. منابع همچنان از نمای کوتاه باز می‌شوند؛ هیچ درخواست مدل و تغییر داده‌ای رخ نمی‌دهد. آزمون هدف React برای تمرکز، وضعیت و بازکردن منبع پس از جمع‌کردن. [راهنمای جست‌وجوی Notion](https://www.notion.com/help/enterprise-search).

**نسخهٔ نصبی، پاک‌سازی تحلیل نمودار و داشبورد:** پس از کاهش ۱۵۳ پیام قالب‌بندی خط زمانی در تحلیل مک و لینوکس، ۲۴۰ ویرگول پایانی در پنج فایل نمای نمودار، داشبورد و انتخاب منبع اضافه شد. نسخهٔ فایل‌ها با نسخهٔ تحلیل‌شده یکی بود و فقط جای گزارش‌شده تغییر کرد. عملکرد، مجوز، مدل داده و تنظیم‌های تحلیل دست‌نخورده‌اند؛ اجرای کامل تازه و فایل نصب هنوز تأیید نشده‌اند.

**کنسول مدیریت، زمینهٔ دکمه‌های ورود یکپارچه برای صفحه‌خوان:** دکمه‌های جزئیات و حذف هر ردیف با شناسهٔ چپ‌چین همان ارائه‌دهنده توصیف می‌شوند. مسیرها، متن تأیید حذف و دسترسی تغییر نکرده‌اند. آزمون هدف Askama و Chrome روی دو ارائه‌دهندهٔ ساختگی برای تفکیک شناسه و نسبت‌دادن دکمه به ردیف درست؛ حذف واقعی انجام نشد.

**سایت فروش، بخش موبایل راهنمای نصب AppFlowy:** عنوان، توضیح، متن جایگزین تصویر و دکمه‌های فروشگاه در صفحهٔ قدیمی فارسی و راست‌چین‌اند و روشن است که برنامه متعلق به AppFlowy است. نام فروشگاه، مقصد، رفتار کلیک و نسخهٔ انگلیسی سایر استفاده‌ها حفظ شدند. آزمون هدف Cypress روی نمای موبایل بدون کلیک یا دریافت فایل.

**اپ وب، ستون نشانی در زیرجدول:** ستون URL نمای مقصد، تنها اگر در همان نما قابل مشاهده و در محدودهٔ پیش‌نمایش موجود باشد، به صورت متن ساده نمایش داده می‌شود و در جست‌وجوی محلی همان زیرجدول می‌آید. هیچ نشانی به‌طور خودکار باز نمی‌شود؛ ستون پنهان، دسترسی و بارگیری ردیف‌ها تغییر نکردند. آزمون هدف React/Yjs با نشانی نمونه و نمایش/پنهان‌کردن ستون. [مرجع رابطه‌ها در Notion](https://www.notion.com/help/relations-and-rollups).

**اپ وب، خوانایی جست‌وجوی هوش مصنوعی در متن دوجهته:** عبارت فارسی/لاتین در دکمهٔ پرسیدن از AI از متن کناری جدا نمایش داده می‌شود و تراز با جهت رابط سازگار است. نام بلند منبع می‌تواند به خط بعد برود و عنوان از دکمه حذف نمی‌شود. رشتهٔ جست‌وجو، محدودهٔ منابع و مسیر بازکردن تغییر نکرده‌اند. آزمون هدف React با عبارت ترکیبی و ارجاع ساختگی؛ بدون مدل. [مرجع جست‌وجوی Notion](https://www.notion.com/help/enterprise-search).

**نسخهٔ نصبی، پاک‌سازی تحلیل اسپرینت و زیرتسک:** ۱۷۰ ویرگول پایانی در پنج فایل اسپرینت، زیرتسک و وابستگی در مکان دقیق پیام تحلیل اضافه شد. نسخهٔ پیش از تغییر با نسخهٔ تحلیل‌شده یکی بود؛ تنها ویرگول‌ها اضافه شده‌اند. رفتار نما، مدل داده و گیت تحلیل دست‌نخورده‌اند. کاهش دقیق این نوبت و فایل نصب هنوز تأیید نشده‌اند.

**کنسول مدیریت، توضیح وضعیت تأیید ایمیل هنگام ساخت کاربر:** راهنمای فارسی و مرتبط با انتخاب‌گر می‌گوید گزینهٔ «خیر» ایمیل را تأییدشده و «بله» بدون تأیید ثبت می‌کند. مطابق `email_confirm: !param.require_email_verification`، بدون ادعای ارسال ایمیل. پیش‌فرض «خیر»، فیلد، مسیر و رفتار سرور ثابت‌اند. آزمون هدف Chrome با فرم ساختگی؛ حساب واقعی ساخته نشد.

**سایت فروش، فرادادهٔ کاتالوگ قدیمی قالب‌ها:** عنوان و معرفی فارسی صفحهٔ `/templates` تفاوت فهرست اصلی AppFlowy و فایل‌های شروع هم‌بافت را روشن می‌کنند. نسخهٔ قدیمی به کاتالوگ رسمی ارجاع canonical دارد و برای پیوندهای موتور جست‌وجو بازنمایی جداگانه ادعا نمی‌کند. محتوای خارجی انگلیسی، مقصد کارت‌ها، دریافت داده و صفحه‌های جزئیات دست‌نخورده‌اند. آزمون هدف Cypress دسکتاپ و موبایل روی دادهٔ ساختگی.

**اپ وب، پیمایش افقی زیرجدول:** فقط بخش دادهٔ جدول اسکرول افقی دارد، نه تنظیم‌ها، شمارش و هشدار. بخش جدول نام دسترس‌پذیر و توقف صفحه‌کلید دارد و داده، مجوز و ترتیب ستون‌ها تغییر نکرده‌اند. آزمون هدف React/Yjs برای جدایی کنترل‌ها و تمرکز؛ پیمایش واقعی RTL در مرورگر هنوز بررسی نشده است. [مرجع رابطه‌ها در Notion](https://www.notion.com/help/relations-and-rollups).

**نسخهٔ نصبی، پاک‌سازی تحلیل فید و پیش‌نمایش ردیف:** پس از کاهش ۱۷۰ پیام قالب‌بندی اسپرینت در مک و لینوکس، این نوبت ۲۱۱ ویرگول در محل اعلام‌شدهٔ تحلیل فید و پیش‌نمایش اضافه شد. نسخهٔ پیش از تغییر با نسخهٔ تحلیل‌شده یکی بود و فقط ویرگول‌ها اضافه شده‌اند. پردازش رسانه، مدل داده، مجوز و گیت تحلیل تغییر نکرده‌اند. نتیجهٔ اجرای جدید و فایل نصب هنوز تأیید نشده‌اند.

**کنسول مدیریت، تفکیک تعارض و عدم دسترسی موقت:** پاسخ‌های HTTP ۴۰۹ و ۵۰۳ توضیح فارسی متفاوت دارند. کد، دلیل و بدنهٔ خام مانند قبل فقط متن‌اند؛ هیچ تلاش دوبارهٔ خودکار، تغییر API یا تنظیم سرور اضافه نشده است. آزمون هدف Node و Chrome با خطای ساختگی؛ سرور واقعی بررسی نشد.

**سایت فروش، فرادادهٔ دسته‌بندی و جزئیات قالب اصلی AppFlowy:** پیشوند فارسی برای عنوان و توضیح، نام اصلی قالب یا دسته را نگه می‌دارد. مسیر اصلی AppFlowy برای canonical و نام پروژه برای پیش‌نمایش حفظ می‌شود و نسخهٔ قدیمی جداگانه نمایه نمی‌شود. محتوای خارجی انگلیسی، نام سازنده، اسلاگ، کارت و دکمهٔ استفاده تغییر نکردند. آزمون هدف Cypress دسکتاپ و موبایل روی دادهٔ ساختگی.

**اپ وب، پاک‌کردن فیلترهای وابستگی تایم‌لاین:** یک دکمه جست‌وجو و نوع پیوند و فاصلهٔ زمانی و فیلتر تعارض را پاک می‌کند و تمرکز را به جست‌وجو برمی‌گرداند. ردیف خارج از نما ظاهر نمی‌شود و تاریخ و پیوند تغییر نمی‌کنند. وضعیت ردیف Dependencies در فهرست ۳۲۶ قابلیت همچنان «بخشی» است. آزمون هدف React دادهٔ ساختگی. [مرجع وابستگی‌های Notion](https://www.notion.com/help/tasks-and-dependencies).

**اپ وب، کپی متن خلاصهٔ جست‌وجوی AI:** فقط با کلیک کاربر، متن رندرشدهٔ خود پاسخ به حافظهٔ موقت می‌رود؛ عبارت جست‌وجو، فهرست منابع و فرادادهٔ جدا اضافه نمی‌شوند. موفقیت و رد مجوز با متن فارسی مشخص می‌شوند. تغییری در سند، پرسش، مدل و محدودهٔ منابع رخ نمی‌دهد. آزمون هدف React با clipboard و DOM ساختگی؛ حساب واقعی یا رفتار رندر/clipboard مرورگر واقعی آزمایش نشده است. [مرجع جست‌وجوی Notion](https://www.notion.com/help/enterprise-search).

**نسخهٔ نصبی، پاک‌سازی تحلیل فرم، فرمول و نماهای گروه‌بندی:** 178 ویرگول پایانی در محل دقیق گزارش تحلیل در فایل‌های ویرایش و گزارش دیتابیس اضافه شد. نسخهٔ پیش از تغییر با نسخهٔ تحلیل‌شده یکی بود و فقط ویرگول‌ها اضافه شده‌اند. رفتار اجرا، ذخیره، مجوز و گیت تحلیل دست‌نخورده‌اند. کاهش دقیق اجرای تازه و فایل نصب هنوز تأیید نشده‌اند.

**کنسول مدیریت، تمرکز پس از بازکردن بخش منو:** تمرکز فقط وقتی به محتوای تازه می‌رود که پاسخ مربوط به آخرین درخواست همان دکمه باشد، بخش صحیح رسیده باشد و کاربر هنوز روی آن دکمه باشد. پاسخ دیررس یا جابه‌جایی تمرکز توسط کاربر آن را نمی‌رباید. مسیر، مجوز و درخواست تغییر نکردند. آزمون هدف Chrome با رویدادهای ساختگی. [رویداد afterSettle در HTMX](https://htmx.org/events/#htmx%3AafterSettle).

**سایت فروش، پیدا کردن راهنمای زیرجدول هزینهٔ پروژه:** جست‌وجوی راهنما با عبارت هزینه/زیرجدول به بخش فارسی تازه و مسیر نمونه و دستور اتصال واقعی می‌رسد. نام پروژه در CSV رابطه نمی‌سازد؛ جمع فقط روی ردیف‌های نمایش‌داده‌شده است. آزمون هدف Cypress روی مسیر و لنگر موبایل؛ حساب، هزینهٔ واقعی، نسخهٔ زنده یا ویرایش مبلغ داخل زیرجدول تأیید نشده است.

**اپ وب، جست‌وجوی جهت‌دار وابستگی تایم‌لاین:** جست‌وجوی محلی می‌تواند نام را در هر دو سمت یا فقط پیش‌نیاز یا کار وابسته پیدا کند. فیلترهای موجود همچنان اعمال می‌شوند؛ هیچ تاریخ، پیوند یا ردیفی تغییر نمی‌کند. آزمون هدف React با وظیفه‌ای که در دو پیوند نقش مخالف دارد. [مرجع وابستگی‌های Notion](https://www.notion.com/help/tasks-and-dependencies).

**اپ وب، بازخورد کپی مختص همان پاسخ AI:** اگر پاسخ همان عبارت عوض شود، پیام دیررسِ کپی پاسخ قبلی روی پاسخ تازه دیده نمی‌شود و دکمهٔ جدید مستقل است. کپی‌ای که کاربر قبلاً شروع کرده لغو نمی‌شود؛ پاسخ تازه بدون کلیک کپی نمی‌شود. آزمون هدف React و clipboard ساختگی، بدون سرویس مدل یا تغییر سند.

**نسخهٔ نصبی، پاک‌سازی تحلیل کتابخانه و جست‌وجو:** 151 ویرگول پایانی در محل دقیق گزارش تحلیل در کتابخانه، جست‌وجو، اخیر و بایگانی اضافه شد. نسخهٔ پیش از تغییر عین نسخهٔ تحلیل‌شده بود و فقط ویرگول‌ها اضافه شده‌اند. رفتار پیمایش، مجوز مرور صفحات و گیت تحلیل تغییر نکرده‌اند. نتیجهٔ اجرای تازه و فایل نصب هنوز تأیید نشده‌اند.

**کنسول مدیریت، مرتب‌سازی ایمیل‌های فهرست:** از سرستون فارسی فقط ردیف‌هایی را که از قبل در همین صفحه رندر شده‌اند می‌توان بر اساس ایمیل، صعودی یا نزولی مرتب کرد. فیلتر و مسیر اقدام همان ردیف حفظ می‌شوند؛ پیش از کلیک ترتیب سرور عوض نمی‌شود. آزمون هدف Chrome با سه حساب ساختگی و بدون درخواست یا عملیات حساب.

**سایت فروش، راهنمای بررسی وابستگی پیش از تغییر موعد:** مسیر راهنمای اولین پروژه به مثال فارسی جست‌وجوی پیش‌نیاز و کار وابسته در تایم‌لاین وب می‌رسد. فقط کارهای زمان‌دارِ نمای فعلی و نبود تغییر خودکار تاریخ/پیوند توضیح داده شده است. آزمون هدف Cypress برای پیوند و متن راهنمای موبایل؛ حساب واقعی یا انتشار زنده پوشش داده نشده است.

**اپ وب، بازگشت دکمهٔ عنوان زیرجدول فقط‌خواندنی:** پس از اضافه‌شدن شبکهٔ ویرایش، عنوانِ قابل کلیک در حالت فقط‌خواندنی و نام ردیف بی‌عنوان دوباره همان رفتار قبلی را دارند. در حالت ویرایش، دکمهٔ مستقل بازکردن کنار سلول می‌ماند. هیچ تغییری در مسیر ذخیره یا مجوز انجام نشده است. آزمون هدف React/Yjs با ردیف نمونه، ویرایش سلول URL در دادهٔ آزمایشی و جدول مقصد قفل‌شده؛ ویرایش مبلغ و تغییر مجوز هنگام ذخیره در نسخهٔ زنده تأیید نشده‌اند.

**اپ وب، پاسخ نامنطبق هنگام بازکردن منبع AI:** اگر سندی که بارگیری شده شناسهٔ دیگری دارد، کشوی منبع به‌جای فضای خالی پیام معمول «صفحه در دسترس نیست» را برای صفحهٔ درخواستی نشان می‌دهد. سند نامنطبق وارد وضعیت رندر/همگام‌سازی/درج نمی‌شود و پاسخ منقضی همچنان نادیده گرفته می‌شود. هیچ مسیر درخواست یا مجوز تغییر نکرده؛ آزمون هدف React/Yjs با پاسخ ساختگی، بدون حساب یا مدل زنده.

**نسخهٔ نصبی، پاک‌سازی تحلیل سند و گفت‌وگو:** 161 ویرگول پایانی در محل دقیق گزارش تحلیل در سند، نظرها، ویکی و بلوک‌های ویرایشگر اضافه شد. نسخهٔ پیش از تغییر عین نسخهٔ تحلیل‌شده بود و فقط ویرگول‌ها اضافه شده‌اند. رفتار اجرا، ذخیره، مجوز و گیت تحلیل دست‌نخورده‌اند. کاهش دقیق اجرای تازه و فایل نصب هنوز تأیید نشده‌اند.

**کنسول مدیریت، مرتب‌سازی شناسهٔ ورود یکپارچه:** سرستون فارسی فقط ترتیب ارائه‌دهندگان از قبل رندرشده را صعودی یا نزولی می‌کند. فیلتر، جهت شناسه، مسیر و دکمهٔ هر ردیف حفظ می‌شوند؛ هیچ حساب، تنظیم یا درخواست شبکه تغییر نمی‌کند. آزمون هدف Chrome با دادهٔ ساختگی برای هر دو فهرست کاربران و ورود یکپارچه.

**سایت فروش، مقایسهٔ زیرجدول پروژه با Relation و Rollup:** بخش هزینه‌ها روی صفحهٔ مقایسه تفاوت نمایش هزینهٔ مرتبط داخل پروژه، محدودیت جمع ردیف‌های نمایان و نبود پیوند خودکار CSV را توضیح می‌دهد. لینک راهنمای فارسی و مستند رسمی Notion جداست؛ برابری کامل، ویرایش مبلغ یا انتشار زنده ادعا نمی‌شود. آزمون هدف Cypress روی متن، مسیر و نمایش موبایل.

**اپ وب، آزمون مسیر واقعی ویرایش مبلغ زیرجدول:** سناریوی React/Yjs از ادیتور عدد فعلی برای ثبت ارقام فارسی و صفر استفاده می‌کند و مقدار سلول مقصد و جمع نمایان را می‌سنجد؛ ردیف بی‌ارتباط خوانده نمی‌شود. تست در دادهٔ آزمایشی است، نه سرور، احراز هویت، همگام‌سازی واقعی یا تغییر مجوز هنگام ذخیره. در این نوبت کد ذخیره و قواعد اعتبارسنجی تغییر نکرده‌اند.

**اپ وب، ممیزی Autofill:** برخلاف ثبت قدیمی «وب یافت نشد»، `AITextCellActions` مسیر دستی خلاصه/ترجمهٔ ردیف با callback اختیاری و نوشتن نتیجه در سلول دارد. این مسیر پیش‌نمایش و انتخاب مستقل مشخصات ندیده‌شده ندارد؛ وجود آن به معنی Autofill سفارشی، گروهی، محرک خودکار یا آزمون زنده نیست. فقط مستندات اصلاح شده‌اند؛ هیچ مدل یا دادهٔ کاربر آزمایش نشد. [راهنمای رسمی Autofill](https://www.notion.com/help/autofill).

**نسخهٔ نصبی، پاک‌سازی تحلیل نماهای دیتابیس و موبایل:** 147 ویرگول پایانی در محل دقیق گزارش تحلیل در اجزای موبایل و نماهای دیتابیس اضافه شد. نسخهٔ پیش از تغییر عین نسخهٔ تحلیل‌شده بود و فقط ویرگول‌ها اضافه شده‌اند. تغییر رفتار، مجوز یا تنظیم تحلیل انجام نشده و نتیجهٔ بیلد هنوز باز است.

**کنسول مدیریت، پاک‌کردن جست‌وجو با Escape:** در `console-users.js`، Escape فقط جست‌وجوی غیرخالی فهرست کاربران و ورود یکپارچه را پاک می‌کند؛ فوکوس در همان ورودی می‌ماند و هنگام ترکیب حروف یا خالی بودن ورودی، کلید تغییر رفتار نمی‌دهد. هدف آزمون Chrome دسکتاپ و ۳۹۰ پیکسل در `console_render/browser.mjs` با دادهٔ ساختگی؛ بدون تغییر مسیر یا درخواست شبکه.

**سایت فروش، دسترسی مستقیم از تعرفه‌ها به قالب رایگان:** در `app/plans/page.tsx`، انتخاب اصلی بالای صفحه به فهرست فایل‌های CSV رایگان می‌رسد و توضیح می‌دهد دریافت فایل نیاز به حساب ندارد. مسیر ورود فعلی حفظ شده، پرداخت یا تعرفه فعال نشده است. آزمون هدف Cypress در `home-fa.cy.ts` بازشدن فهرست و وجود لینک دریافت را در عرض موبایل کنترل می‌کند؛ انتشار زنده بررسی نشده است.

**اپ وب، ترتیب فهرست وابستگی‌ها:** در `TimelineDependencyList.tsx` می‌شود تداخل‌های قابل‌مشاهده را اول آورد یا نتایج فیلترشده را بر اساس فاصلهٔ ثبت‌شده مرتب کرد. فاصلهٔ نامعتبر آخر می‌آید و موارد برابر ترتیب قبلی را حفظ می‌کنند. فقط نمایش فهرست عوض می‌شود، نه تاریخ یا رابطه. آزمون هدف React و متن فارسی/انگلیسی؛ این تغییر معادل [جابه‌جایی خودکار تاریخ در Notion](https://www.notion.com/help/tasks-and-dependencies) نیست.

**اپ وب، جلوگیری از درخواست تکراری در خلاصه و ترجمهٔ سلول:** خروج و برگشت نشانگر هنگام انتظار، دکمهٔ تولید را دوباره فعال نمی‌کند. دکمه فقط برای فیلد و callback پشتیبانی‌شده در حالت قابل ویرایش دیده می‌شود. قرارداد درخواست و ذخیره تغییر نکرده؛ آزمون هدف React با مدل و ذخیره‌سازی ساختگی، بدون دادهٔ واقعی. پیش‌نمایش، انتخاب ورودی و اجرای زنده هنوز تأیید نشده‌اند.

**نسخهٔ نصبی، پاک‌سازی تحلیل فرم، تقویم و نمای دیتابیس:** ۸۲ ویرگول پایانی در ۲۱ فایل Dart فرم‌ها، تقویم، برد و فرمول/رول‌آپ براساس مختصات گزارش لینوکس اضافه شد. نسخهٔ پیش از تغییر عین نسخهٔ تحلیل‌شده بود و حذف همین ویرگول‌ها متن اولیه را بازمی‌گرداند. تحلیل قبلی ۱۳۸۱ پیام در مک/لینوکس و ۱۴۳۴ در ویندوز، بدون خطا و هشدار داشت؛ گیت تحلیل، رفتار ذخیره و مجوز دست‌نخورده‌اند و فایل نصب تأیید نشده است.

**کنسول مدیریت، مرتب‌سازی زمان ایجاد:** کاربران و ارائه‌دهندگان ورود یکپارچهٔ رندرشده را می‌توان از قدیمی به جدید یا برعکس مرتب کرد. مقدار معتبرِ زمان با اختلاف ساعتش مقایسه می‌شود؛ زمان نامعتبر آخر و زمان‌های برابر با ترتیب قبلی می‌مانند. فیلتر، نمایش تاریخ، مسیرها و تنظیمات تغییر نمی‌کنند و فقط یک سرستون وضعیت مرتب‌سازی دارد. آزمون هدف Chrome با دادهٔ ساختگی؛ بدون درخواست شبکه یا دیپلوی.

**سایت فروش، راهنمای ترتیب فهرست وابستگی‌ها:** راهنمای مدیریت پروژه تفاوت «اول تداخل‌ها» با فیلتر «فقط تداخل‌ها» و ترتیب فاصلهٔ ثبت‌شده را با شرط وجود گزینه در اپ وب توضیح می‌دهد. تاریخ یا رابطه تغییر نمی‌کند. آزمون هدف Cypress فارسی در عرض موبایل؛ قابلیت اپ فقط از روی کد و آزمون مربوط تأیید شده، نه انتشار نسخهٔ زنده.

**اپ وب، پیمایش صفحه‌ای فهرست وابستگی:** دکمهٔ «وابستگی‌های بیشتر» فوکوس را به اولین ردیف تازه‌نمایان‌شده منتقل می‌کند و شمار نمایان/کل را فارسی یا انگلیسی نشان می‌دهد. وابستگی‌ها، تاریخ و فیلترها تغییر نمی‌کنند. آزمون هدف React از ۲۰ به ۴۰ و ۴۲ ردیف همراه با فوکوس و شمار، نه مرورگر یا حساب زنده.

**اپ وب، بازخورد واقعی کپی سلول AI:** کپی فقط برای متن موجود و با کلیک کاربر انجام می‌شود. پیام موفقیت بعد از پذیرش کلیپ‌بورد و پیام فارسی خطا هنگام رد آن نمایش داده می‌شود. آزمون هدف React با کلیپ‌بورد ساختگی؛ هیچ مدل، حساب یا ذخیرهٔ سند فراخوانی نمی‌شود.

**نسخهٔ نصبی، پاک‌سازی تحلیل ناوبری و ظاهر فضای کار:** ۹۰ ویرگول پایانی در ۲۴ فایل Dart تب‌ها، منو، تنظیمات ظاهر و خانهٔ موبایل، مطابق مختصات گزارش لینوکس اضافه شد. نسخهٔ پیش از تغییر عین نسخهٔ تحلیل‌شده بود و حذف همان ویرگول‌ها متن اولیه را بازمی‌گرداند. تحلیل قبلی ۱۲۹۹ پیام در مک/لینوکس و ۱۳۵۲ در ویندوز و صفر خطا و هشدار داشت؛ هیچ گیت تحلیل، رفتار ذخیره یا مجوز تغییر نکرد و فایل نصب تأیید نشده است.

**کنسول مدیریت، وضعیت بازشدن «حساب من»:** دکمهٔ بالای پنل از همان پیام انتظار/خطای فارسی و فوکوس بخش‌های منو استفاده می‌کند و تنها پس از رندر بخش، حساب به‌عنوان بخش جاری مشخص می‌شود. مسیر، مجوز و مشخصات حساب تغییر نکرده‌اند. آزمون هدف Chrome با رویداد و حساب ساختگی؛ بدون ورود واقعی یا انتشار زنده.

**سایت فروش، از نمونهٔ پروژهٔ صفحهٔ اول به فایل شروع:** پیش‌نمایش نمایشی پروژه مستقیماً به بخش فایل رایگان کارهای پروژه لینک دارد، نه صفحهٔ کلی یا مسیر خرید. لینک فقط فایل شروع مشابه را معرفی می‌کند و پیش‌نمایش را خودکار وارد نمی‌کند. آزمون هدف Cypress موبایل از نمونه به عنوان کارت و نشانی دقیق CSV؛ بدون انتشار زنده.

**اپ وب، مرور جداگانهٔ اسپرینت‌های بسته و برنامه‌ریزی‌شده:** مرور نمای جدول دو فیلتر وضعیت فارسی و انگلیسی دارد که با جست‌وجوی نام ترکیب می‌شوند و فقط ردیف‌های قابل‌مشاهدهٔ همان نما را می‌شمارند. تخصیص تسک، موعد و نتیجهٔ تاریخی تغییر نمی‌کنند. این فیلتر جایگزین [تنظیم یا خودکارسازی اسپرینت در Notion](https://www.notion.com/help/sprints) نیست. آزمون هدف React، بدون حساب یا مرورگر زنده.

**اپ وب، جلوگیری از جایگزینی ویرایش تازه با پاسخ دیررس AI:** خلاصه و ترجمهٔ دستی، در مسیر فعلی ذخیره ابتدا بررسی می‌کنند که سلول مقصد، مقدار، زمان آخرین تغییر و نوع ستون در دادهٔ محلی مانند لحظهٔ درخواست باشند. اگر تغییر کرده باشند، ذخیره لغو و پیام فارسی نمایش داده می‌شود. رفتار ارسال، درخواست و مجوز تغییر نکرد؛ آزمون هدف با پاسخ ساختگی، بدون تضمین مقایسه در سرور یا بررسی مجوز زنده.

**نسخهٔ نصبی، مرور جداگانهٔ اسپرینت بسته و برنامه‌ریزی‌شده:** فیلترهای تأییدشدهٔ وب `56aac58f` به مرور تسک‌های نمای فعلی Flutter منتقل شدند. جست‌وجوی نام با فیلتر ترکیب می‌شود و در حالت بسته، فیلتر نتیجهٔ هنگام بستن قابل استفاده می‌ماند. ردیف خارج از نما، بک‌لاگ و مدل داده دست نمی‌خورند. آزمون هدف Flutter با دادهٔ آزمایشی؛ بدون تأیید بیلد نصب یا دستگاه واقعی.

**کنسول مدیریت، راهنمای فارسی ساخت کاربر و ورود یکپارچه:** توضیح فارسی ایمیل و رمز الزامی به همان ورودی‌ها وصل شد و مثال فنی چپ‌به‌راست است. فرم SSO نشانی فراداده را از نشانی صفحهٔ ورود متمایز می‌کند. نام و خالی‌بودن ورودی‌ها، الزامی‌بودن فیلدها، پیش‌فرض‌ها و ارسال تغییر نمی‌کنند. آزمون هدف Chrome با فرم ساختگی، بدون ثبت کاربر، تنظیم ارائه‌دهنده یا دیپلوی.

**سایت فروش، راهنمای نصب با تصویر ناموفق:** اگر تصویر مرحله‌ای در راهنمای فارسی نسخهٔ اصلی AppFlowy بارگیری نشود، پیام فارسی هم‌اندازه جای آن می‌آید و دستور متنی همان مرحله باقی می‌ماند. تغییر سیستم‌عامل خطای مربوط به تصویر قبلی را منتقل نمی‌کند و دانلود شروع نمی‌شود. آزمون هدف Cypress با پاسخ ساختگی ۴۰۴؛ این اصلاح، تشخیص علت تصاویر دامنهٔ زندهٔ هم‌بافت نیست.

**اپ وب، ترتیب مرور اسپرینت بر اساس شروع:** اسپرینت‌های همین نما بر اساس تاریخ ثبت‌شدهٔ شروع از جدید به قدیم یا برعکس مرتب می‌شوند. ترتیب برابرها، بک‌لاگ و دامنهٔ جست‌وجو حفظ می‌شوند؛ هیچ موعد، تسک یا برنامهٔ خودکاری تغییر نمی‌کند. آزمون هدف React، بدون مرورگر یا حساب زنده. [مرجع عمومی مدیریت اسپرینت Notion](https://www.notion.com/help/sprints).

**اپ وب، جلوگیری از درخواست AI برای ردیف بی‌محتوا:** اگر همهٔ مقادیر قابل‌استفاده برای خلاصه یا ترجمه خالی یا فقط فاصله باشند، پیام فارسی نشان داده می‌شود و callback تولید و ذخیره اجرا نمی‌شوند. برای ردیف دارای محتوا، قرارداد درخواست گسترش پیدا نکرده است. آزمون هدف با callback ساختگی؛ بدون مدل، حساب یا دادهٔ واقعی.

**نسخهٔ نصبی، ترتیب تاریخ شروع اسپرینت:** رفتار وب `fad04ba1` در مرور تسک‌های Flutter پیاده شد: ترتیب اولیه حفظ می‌شود مگر کاربر تاریخ شروع را انتخاب کند؛ در ترتیب تاریخ، ردیف‌های برابر پایدار و بک‌لاگ آخر است. فیلتر و جست‌وجو دامنه را تعیین می‌کنند و ترتیب، داده و موعد یا مجوز را تغییر نمی‌دهد. آزمون هدف Flutter با دادهٔ آزمایشی؛ نصب واقعی تأیید نشده است.

**کنسول مدیریت، مشخص‌کردن ردیف در تأیید حذف:** متن فارسی تأیید همان ایمیل یا شناسهٔ ارائه‌دهندهٔ ردیف را در خط جداِ چپ‌به‌راست نشان می‌دهد. اگر شناسه خالی باشد پیام عمومی قبلی باقی است. شناسه escape شده، مسیر و رفتار حذف تغییری نکرده‌اند. آزمون هدف Askama و Chrome از روی ردیف ساختگی، بدون کلیک حذف، تغییر حساب، یا دیپلوی.

**اپ وب، شمار تسک‌ها کنار دامنهٔ مرور اسپرینت:** کنار فیلترهای فعال، بسته، برنامه‌ریزی‌شده و بک‌لاگ تعداد تسک‌های همان نمای دیتابیس نمایش داده می‌شود. جست‌وجوی نام اسپرینت این شمار را عوض نمی‌کند، ولی فیلتر نمای اصلی و تکرار ردیف لحاظ می‌شوند. شمار به دکمه متصل و ارقام فارسی/انگلیسی‌اند؛ هیچ داده‌ای نوشته نمی‌شود. آزمون هدف React، بدون مرورگر زنده.

**اپ وب، پیام فارسی برای خطای تولید و ذخیرهٔ سلول AI:** رد درخواست، پاسخ خالی و ذخیره‌نشدن نتیجه پیام‌های جدا دارند؛ متن خام خطای سرویس به کاربر نشان داده نمی‌شود و تلاش دوباره فقط با کلیک کاربر است. آزمون هدف React از مسیر واقعی دکمه با callback ساختگی؛ حساب، مدل و ذخیرهٔ زنده بررسی نشده‌اند.

**نسخهٔ نصبی، شمار تسک کنار فیلترهای اسپرینت:** رفتار وب `34d7835a` به مرور Flutter منتقل شد. شمار از عضویت نمای جاری و پیش از جست‌وجوی نام/عنوان به‌دست می‌آید؛ ردیف خارج از نما، داده و موعد تغییر نمی‌کنند. ارقام بر اساس زبان و توضیح خوانش صفحهٔ فارسی/انگلیسی‌اند. آزمون هدف Flutter برای عضویت، صفرها و ثابت‌ماندن برنامه؛ بیلد یا دستگاه واقعی تأیید نشده است.

**کنسول مدیریت، راهنمای پیمایش افقی جدول:** اگر عرض جدول کاربران یا ارائه‌دهنده‌ها از فضای موجود بیشتر شود، راهنمای فارسی حرکت افقی و کلیدهای جهت‌نما نشان داده و به ناحیهٔ جدول متصل می‌شود. بدون سرریز نمایش داده نمی‌شود؛ اندازه‌گیری محلی است و مسیر، درخواست و ردیف‌ها تغییر نمی‌کنند. آزمون هدف Chrome با سرریز ساختگی در دسکتاپ و ۳۹۰ پیکسل؛ بدون دیپلوی.

**سایت فروش، قلم جایگزین برای متن فارسی:** متن فارسی وقتی Peyda فعال نیست یا فایل هم‌مبدأ آن خطا می‌دهد، از Tahoma یا قلم عربی/فارسی موجود روی دستگاه استفاده می‌کند. عنوان انگلیسی نام تجاری Inter می‌ماند. هیچ قلمی اضافه، بازنشر یا از دامنهٔ جدید بارگیری نمی‌شود؛ فایل دارای مجوز Peyda همچنان لازم است. آزمون هدف Cypress برای ترتیب قلم و نبود درخواست فایل در حالت خاموش؛ بدون انتشار زنده.

**اپ وب، کپی خلاصهٔ مرور اسپرینت:** به درخواست کاربر، فقط نام اسپرینت‌های مطابق فیلتر و جست‌وجو، وضعیت، تاریخ و شمار نمایان به‌ترتیب فعلی در کلیپ‌بورد کپی می‌شود. بک‌لاگ فقط اگر در همان فهرست حاضر باشد و فقط با شمار می‌آید؛ نام تسک، شناسه و دادهٔ بیرون نما کپی نمی‌شوند. آزمون هدف React با کلیپ‌بورد ساختگی؛ بدون ارسال گزارش، تغییر داده یا بررسی مرورگر زنده.

**اپ وب، حذف نام ستون‌های خالی از درخواست خلاصه و ترجمه:** نام و مقدار بلااستفادهٔ ستون خالی یا سلول AI به callback فعلی نمی‌روند. خلاصه نام تکراری را پیش از حذف خالی‌ها حل می‌کند تا مقدار قبلاً پوشیده وارد درخواست نشود. نام‌ها و مقادیر مفید، مقصد نوشتن و دسترسی تغییر نکرده‌اند. آزمون هدف با دادهٔ ساختگی؛ بدون ارسال به مدل یا حساب واقعی.

**نسخهٔ نصبی، پاک‌سازی تحلیل آزمون‌های دیتابیس:** ۱۵۰ ویرگول پایانی در آزمون‌های Dart دیتابیس، تقویم و اسپرینت براساس مختصات عین گزارش لینوکس اضافه شد. یک import تکراری NumberFormat و پیشوند بی‌اثر الگوی رقم هم حذف شدند. حذف ویرگول‌ها متن اولیه را بازمی‌گرداند و الگوی `[0-9]` دست نخورده است. تحلیل قبلی لینوکس ۱۲۱۰ پیام بدون خطا/هشدار داشت. ساخت، مجوز و گیت تحلیل تغییر نکردند و بستهٔ نصب هنوز تأیید نشده است.

**کنسول مدیریت، بازگشت از جزئیات به فهرست:** دکمهٔ بازگشت از جزئیات کاربر و ورود یکپارچه وضعیت انتظار/خطای فارسی دارد. اگر فوکوس روی دکمه بوده و با جایگزینی حذف شود، به محتوای تازه می‌رود؛ فوکوس دستی کاربر گرفته نمی‌شود. هدف HTMX، مسیر، مجوز و داده همان‌اند. آزمون هدف Chrome با رویداد و صفحهٔ ساختگی؛ بدون درخواست زنده یا دیپلوی.

**سایت فروش، فارسی‌سازی نوار خبر نسخه:** نوار بالای صفحه نسخهٔ AppFlowy را با متن فارسی و شناسهٔ چپ‌به‌راست نشان می‌دهد و آن را خبر هم‌بافت معرفی نمی‌کند. جزئیات نسخه دکمهٔ صفحه‌کلیدپذیر است؛ منبع نسخه، مسیر خبر، نشانهٔ بازدید و پنهان‌بودن در تعرفهٔ قدیمی حفظ شده‌اند. آزمون هدف Cypress فارسی در موبایل؛ بدون انتشار زنده.

## وب P04 — فوکوس در ادامهٔ فهرست اسپرینت
- پس از فعال‌سازی دکمهٔ «نمایش تسک‌های بیشتر» در حالت فوکوس، نخستین تسک جدید فوکوس می‌گیرد؛ حتی وقتی در آخرین صفحه خود دکمه حذف می‌شود. از خارج نما داده‌ای اضافه یا تغییری ثبت نمی‌شود. آزمون کامپوننت وب با ۴۱ ردیف ساختگی، هر دو انتقال و باز کردن ردیف آخر را می‌سنجد؛ مرورگر واقعی و Cloud در این تغییر بررسی نشده‌اند.
- گام بعد: بازبینی کیبورد در Grid واقعی با نمای فیلترشده. مرجع گردش کار: https://www.notion.com/help/sprints

## وب P13 — جلوگیری از ذخیرهٔ Autofill با ورودی قدیمی
- مسیر دستی خلاصه و ترجمه، داخل محافظ موجودِ نوشتن، ورودی مؤثر فعلی را با دادهٔ همان درخواست مقایسه می‌کند؛ اگر تفاوت دارد، خروجی قبلی را نگه می‌دارد و پیام فارسی/انگلیسی می‌دهد. دادهٔ دیگری به سرویس فرستاده نمی‌شود و اجرای دوباره خودکار نیست. آزمون تأخیر برای هر دو نوع با دادهٔ ساختگی؛ CAS سمت سرور و ارائه‌دهندهٔ واقعی بررسی نشده‌اند.

## نصبی — یکسان‌سازی معماری بیلد Intel مک
- اجرای Flutter روی macOS در بیلد `47754964961` با میزبان ARM و هدف Intel به خطای اجرای build script و بایگانی RocksDB رسید؛ هدف Intel و تحلیل سخت‌گیرانه حفظ و فقط runner رسمی Intel در macOS 26 ثابت شد. منشأ قطعی خطا هنوز معلوم نیست؛ گام بعد: نتیجهٔ بیلد همان commit، معماری runner و پیام‌های تحلیل را جداگانه بررسی کنید. بستهٔ نصبی یا پوشش Apple Silicon از این تغییر استنباط نمی‌شود. مرجع: https://docs.github.com/en/actions/reference/runners/github-hosted-runners

## کنسول مدیریت — فوکوس هنگام باز کردن جزئیات
- باز کردن جزئیات کاربر یا ارائه‌دهندهٔ ورود یکپارچه وضعیت انتظار فارسی دارد. اگر دکمهٔ دارای فوکوس با پاسخ جایگزین شود، فوکوس روی عنوان جزئیات می‌رود؛ فوکوس تازهٔ کاربر جایگزین نمی‌شود. آزمون Chrome روی HTML ساختگی و رویدادهای کنترل‌شده؛ مسیرها، درخواست‌ها و سرور زنده تغییر نکردند.

## سایت هم‌بافت — جست‌وجوی تازه‌ها بر اساس متن و بخش
- صفحهٔ تازه‌ها در همان مرورگر عنوان و متن یادداشت‌های موجود را با توجه به بخش فعال فیلتر می‌کند و املای رایج فارسی/عربی را با همان تابع جست‌وجوی راهنما یکسان می‌گیرد. پاک‌کردن جست‌وجو، فیلتر بخش را تغییر نمی‌دهد و فوکوس را به ورودی برمی‌گرداند. آزمون Cypress در عرض ۳۹۰؛ هیچ جست‌وجویی به سرور ارسال نمی‌شود و وضعیت انتشار عوض نشده است.

## وب P04 — مرور برنامه‌ریزی اسپرینت در همان Grid
- حالت «برنامه‌ریزی اسپرینت» تسک‌های قابل‌مشاهدهٔ اسپرینت فعال، زودترین موعد شروع برنامه‌ریزی‌شده، تازه‌ترین پایانِ اسپرینت بسته و بک‌لاگ را کنار هم نشان می‌دهد. انتخاب دوره‌ها پیش از فیلتر ردیف است؛ پنهان شدن ردیف‌های دوره باعث انتخاب دورهٔ دیگری نمی‌شود. آزمون کامپوننت وب با دادهٔ ساختگی؛ ساخت یا جابه‌جایی تسک، ذخیرهٔ نما و Cloud در این تغییر بررسی یا اضافه نشده‌اند. مرجع گردش کار: https://www.notion.com/help/sprints

## وب P13 — پیش‌نمایش ستون‌های ورودی خلاصه و ترجمه
- در سلول مجاز با سرویس پشتیبانی‌شده، «دیدن ستون‌های ورودی» نام‌های مؤثر همان ردیف را به‌شکل محلی و جدا از دکمهٔ اجرا نشان می‌دهد. مقدار سلول‌ها نمایش داده یا ارسال نمی‌شود و پیش‌نمایش با خارج شدن نشانگر نمی‌بندد. آزمون کامپوننت وب با دادهٔ ساختگی؛ انتخاب ستون، تأیید خروجی یا سرویس زنده در این تغییر نیست.

## نصبی — انتقال مرور برنامه‌ریزی اسپرینت از وب
- حالت مرور `b64da61c` به Flutter منتقل شد: فعال، زودترین موعد برنامه‌ریزی و تازه‌ترین اسپرینت بسته به‌همراه بک‌لاگ، فقط از ردیف‌های نمای جاری. پنهان شدن ردیف‌های دوره باعث عوض شدن دوره نمی‌شود. آزمون Flutter شمارش و عدم جایگزینی دورهٔ پنهان؛ هیچ نوشتن، همگام‌سازی یا فایل نصب در این بسته تأیید نشده است.

## کنسول مدیریت — حفظ فوکوس پیش از غیرفعال شدن دکمهٔ بارگذاری
- فوکوس دکمهٔ ناوبری قبل از غیرفعال‌شدن موقت ثبت می‌شود. در نتیجه عنوانِ جزئیات بعد از پاسخ فوکوس می‌گیرد و در خطا می‌توان از همان دکمه دوباره تلاش کرد؛ اگر کاربر فوکوس را جابه‌جا کرده باشد، دست‌نخورده می‌ماند. آزمون Chrome با اجرای handler غیرفعال‌کنندهٔ خود قالب و پاسخ ساختگی؛ سرور یا درخواست تغییر نکردند.

## سایت هم‌بافت — راهنمای برنامه‌ریزی اسپرینت در پروژه
- یک نمونهٔ فارسی و راست‌چین با مسیر «تازه‌ها ← راهنمای برنامه‌ریزی اسپرینت» به صفحهٔ مدیریت پروژه اضافه شد. روش مرور دوره‌ها و بک‌لاگ روی اپ وب `b64da61c` توضیح داده می‌شود و به صراحت به معنی جابه‌جایی تسک یا انتشار روی فضای کاری مشتری نیست. آزمون Cypress در عرض ۳۹۰؛ حساب یا سرور زنده استفاده نشده است.

## وب P04 — کپی متن وابستگی‌های نمایش‌داده‌شده
- در فهرست وابستگی‌های تایم‌لاین، کاربر می‌تواند فقط ردیف‌های فعلاً نمایش‌داده‌شده را با عنوان دو کار، نوع، فاصله و علامت تداخل شناسایی‌شده کپی کند. هیچ شناسه، تاریخ، مورد پنهان یا صفحهٔ هنوز بازنشده در متن نیست؛ زمان‌بندی و مدل کارها تغییر نمی‌کند. آزمون وب با Clipboard ساختگی، فیلتر و نبود کپی خودکار را می‌سنجد؛ مرجع وابستگی‌ها https://www.notion.com/help/tasks-and-dependencies، این ابزار کپی ادعای برابری Notion نیست.

## نصبی — پاک‌سازی تحلیل آزمون‌های ویرایشگر، ویکی و نماها
- GitHub `47758667099` با runner هم‌معماری Intel از آماده‌سازی Rust عبور کرد و در `flutter analyze` با ۱۰۵۸ پیام سطح info (بدون error/warning تحلیل) متوقف شد. از مختصات تأییدشدهٔ Linux همان اجرا ۹۶ ویرگول انتهایی به ۲۲ فایل آزمون اضافه شد؛ حذف معکوس همین نویسه‌ها فایل اولیه را برمی‌گرداند. پیکربندی تحلیل و کد محصول دست‌نخورده، نتیجهٔ اجرای جدید و فایل نصب هنوز باز است.

## کنسول مدیریت — یکسان‌سازی نشان هم‌بافت با سایت
- سربرگ پنل مدیریت به‌جای نشان AppFlowy از نشان فعلی هم‌بافت، برگرفته از `apps/website/public/hambaft-mark.svg`، استفاده می‌کند. نشان درون قالب و تزئینی است؛ عنوان فارسی قابل‌خواندن می‌ماند و درخواست خارجی یا تغییری در صفحهٔ عادی کاربر و نشان سرویس‌ها ایجاد نمی‌شود. آزمون Askama و Chrome دسکتاپ/۳۹۰؛ بدون نشر پنل زنده.

## سایت هم‌بافت — حالت خطای تصویر روی کارت مقاله
- اگر تصویر روی کارت اصلی یا کارت مقالهٔ وبلاگ AppFlowy بارگذاری نشود، پیام فارسی و راست‌چین جای آن می‌آید؛ عنوان و پیوند مقاله سر جایشان می‌مانند. یک خطای ۴۰۴ واقعی در مرورگر آزمایشی تزریق می‌شود؛ این اصلاح، تشخیص قطعی مشکل مرورگر کاربر یا وضعیت دامنهٔ زنده نیست.

## وب P04 — ترتیب نام در فهرست وابستگی‌ها
- در تایم‌لاین، فهرست فیلترشده را می‌توان با نام پیش‌نیاز یا کار وابسته مرتب کرد. رقم‌ها طبیعی مرتب می‌شوند («کار ۲» قبل از «کار ۱۰»)، نام خالی آخر می‌رود و داده‌ها و موعدها تغییر نمی‌کنند. آزمون کامپوننت وب با دادهٔ ساختگی؛ مرجع گردش وابستگی https://www.notion.com/help/tasks-and-dependencies، این ترتیب ادعای برابری با Notion نیست.

## وب P13 — انتخاب یک‌بارهٔ ورودی برای خلاصه و ترجمهٔ ردیف
- پنجرهٔ «دیدن ستون‌های ورودی» اجازه می‌دهد از همان ردیف فقط ستون‌های انتخاب‌شده را با تأیید صریح بفرستید. نام و شناسهٔ ستون انتخابی قبل از ارسال دوباره بررسی می‌شود؛ حذف مورد تکراری در خلاصه پس از تعیین ورودی نام تکراری است تا مقدار پیشین دوباره وارد درخواست نشود. انتخاب محلی و یک‌باره است؛ بدون اجرای گروهی یا تأیید سرویس/مجوزهای زنده. آزمون callback ساختگی برای هر دو نوع، تهی بودن انتخاب و تغییر نام را می‌سنجد.

## نصبی — انتقال کپی وابستگی‌های نمایش‌داده‌شده از وب
- کپی اختیاری تایم‌لاین وب `6e414b88` به Flutter منتقل شد. فقط پیوندهای در محدودهٔ فعلی فیلتر و صفحه، با نام کارها و وضعیت تداخلِ شناسایی‌شده کپی می‌شوند؛ مجوز جاری پیش از کپی دوباره بررسی می‌شود. نصب‌شده هنوز فقط نوع پایان‌به‌شروع را دارد و تاریخی، شناسه‌ای یا فاصلهٔ پشتیبانی‌نشده‌ای در متن اضافه نمی‌شود. آزمون Flutter با Clipboard ساختگی؛ فایل نصب تأیید نشده است.

## کنسول مدیریت — نشان هم‌بافت روی تب مرورگر
- صفحهٔ مدیریت، آیکون تب و نشان سربرگ را از یک فایل SVG هم‌بافت می‌گیرد؛ مسیر فایل از پیشوند نصب موجود استفاده می‌کند و صفحهٔ عادی کاربر دست‌نخورده است. آزمون مرورگر آزمایشی خود فایل SVG را بارگیری می‌کند؛ استقرار زنده تأیید نشده است.

## سایت هم‌بافت — دسته‌بندی قالب‌های شروع
- هفت فایل نمونهٔ موجود زیر «پروژه و کار تیمی»، «مشتری و تحویل»، «هزینه و دخل‌وخرج» و «محتوا و انتشار» گروه‌بندی شدند. میان‌برهای فارسی به بخش واقعی می‌روند؛ نشانی هر قالب، فایل قابل دریافت و جست‌وجو بدون تغییر است. این یک چیدمان کاتالوگ رایگان است، نه خرید یا نصب قالب. آزمون Cypress در عرض ۳۹۰؛ نشر زنده تأیید نشده است.

## ممیزی P04 — تطبیق فهرست Notion با وضعیت کنونی وب
- یادداشت سه ردیف `Timeline view`، `Dependencies` و `Sprints` در فایل ۳۲۶تایی با شواهد کد و تست به‌روز شد. هفت مقیاس تایم‌لاین از `scale/presets.ts`، فهرست و کپی وابستگی از `TimelineDependencyList` و مرور اسپرینت از `GridSprintOverview` و مسیر Flutter جدا بررسی شدند. آزمون هدفمند وب `47769012170` و Flutter `47770503014` شواهد پیشین‌اند، نه اجرای زنده. شناسه و وضعیت هیچ‌کدام از ۳۲۶ ردیف عوض نشده است. منبع مرجع: https://www.notion.com/help/timelines و https://www.notion.com/help/sprints

## وب P13 — تأیید جداگانهٔ خروجی خلاصه و ترجمه از ستون‌های انتخابی
- اجرای انتخابی اکنون ابتدا متن پاسخ را نشان می‌دهد؛ تا «اعمال نتیجه» سلول تغییر نمی‌کند. بستن پنجره پیش‌نویس را کنار می‌گذارد و به‌تنهایی درخواست ارسال‌شده را لغو نمی‌کند. نوشتن همچنان به بررسی ورودی و سلول مقصد وابسته است. مسیر سریع قبلی دست‌نخورده، آزمون‌ها با callback ساختگی و بدون ارائه‌دهندهٔ زنده‌اند.

## نصبی — انتقال ترتیب نام وابستگی‌ها از وب
- ترتیب نام پیش‌نیاز یا کار وابسته از وب `4bf49465` به فهرست فعلی Flutter منتقل شد. نام خالی آخر می‌رود؛ حروف و رقم فارسی/عربی برای مرتب‌سازی نرمال می‌شوند و مقدارهای هم‌رتبه ترتیب قبلی را حفظ می‌کنند. فقط ردیف‌های فیلترشده مرتب می‌شوند و داده یا تاریخ تغییر نمی‌کند. آزمون Flutter با پیوند ساختگی؛ فایل نصب تأیید نشده است.

## کنسول مدیریت — اولویت Peyda فقط در صورت نصب محلی
- قلم `Peyda` در CSS اختصاصی پنل اولویت دارد، فقط اگر مرورگر قلم نصب‌شدهٔ دستگاه را ببیند؛ Tahoma و Segoe UI جایگزین می‌مانند. فایلی بسته‌بندی یا دانلود نمی‌شود و صفحهٔ عادی کاربر دست‌نخورده است. Chrome دسکتاپ/۳۹۰ اولویت CSS و نبود font-face را می‌سنجد، نه نصب واقعی Peyda یا انتشار پنل.

## سایت هم‌بافت — پیدا به‌عنوان قلم محلی فارسی
- متن فارسی بعد از وب‌فونت اختیاری و پیش از قلم‌های سیستم، از خانوادهٔ `Peyda` نصب‌شدهٔ دستگاه استفاده می‌کند اگر مرورگر آن را داشته باشد. متن انگلیسی Inter می‌ماند؛ هیچ فایل فونتی اضافه نشده یا در حالت خاموش درخواست نمی‌شود. آزمون مرورگر فقط ترتیب CSS و درخواست اختیاری را می‌سنجد؛ فعال بودن قلم روی دامنهٔ زنده یا نصب واقعی کاربر تأیید نشده است.

## وب P04 — فیلتر منبع پیوند در تایم‌لاین
- در نمای دارای هر دو نوع پیوند می‌توان فهرست را به «وب» یا «نسخهٔ نصبی» محدود کرد. جست‌وجو و سایر فیلترها حفظ می‌شوند؛ حذف نوع منبع از نما فیلتر را بی‌صدا بازنشانی نمی‌کند. پیوند مشترک همان منبع نمایشی وب را حفظ می‌کند. آزمون وب از دادهٔ ساختگی استفاده می‌کند؛ تغییری در پیوند، مجوز یا تاریخ نیست. مرجع گردش کار: https://www.notion.com/help/tasks-and-dependencies، این فیلتر ویژگی خود هم‌بافت است.

## وب P13 — مقایسهٔ مقدار قبلی با نتیجهٔ پیشنهادی سلول AI
- پیش‌نمایش، مقدار قبلی سلول مقصد هنگام درخواست را کنار متن پیشنهادی نشان می‌دهد و خالی بودن سلول را مشخص می‌کند. مقدار قدیمی به ارائه‌دهنده فرستاده نمی‌شود؛ دکمهٔ اعمال و محافظ جلوگیری از جایگزینی پس از تغییر سلول یا ورودی به قوت خود هستند. آزمون callback ساختگی برای مقدار قدیمی و حالت خالی؛ تست زنده انجام نشده است.

## نصبی — پاک‌سازی پیام تحلیل نام وابستگی و تست‌های رابط
- از مختصات اجرای Linux `47774408527`، ۳۴ ویرگول انتهایی در ۱۳ فایل آزمون و دو پیشوند بی‌اثر raw در الگوهای مرتب‌سازی تایم‌لاین اصلاح شد. ورودی و معنای الگوها همان‌اند؛ رندر، مجوز و معیار `flutter analyze` تغییر نکرده‌اند. اجرای قبلی `47766567748` روی مک Intel و لینوکس به ۹۶۲ پیام info رسید (ویندوز: ۱۰۱۵) و هنوز بستهٔ نصب ندارد.

## کنسول مدیریت — خوانش ایمیلِ ردیف در دکمه‌های عملیات
- دکمه‌های «جزئیات» و «حذف» در جدول کاربران برچسب فارسی و توضیح دسترس‌پذیر متصل به ایمیلِ چپ‌به‌راست همان ردیف دارند. مرتب‌سازی و جست‌وجو، آدرس درخواست، تأیید حذف و داده ثابت‌اند. آزمون قالب و Chrome با کاربران ساختگی؛ هیچ حسابی لمس یا حذف نشده است.

## سایت هم‌بافت — اصلاح راهنمای ویرایش مبلغ زیرجدول در وب
- صفحهٔ نسخه‌ها و نمونهٔ پروژه دیگر ادعا نمی‌کنند تنها راه ویرایش بازکردن ردیف است. ویرایش مستقیمِ ثبت‌شده در کد وب `32ea3e4c` و آزمون‌های بعدی فقط برای نماهای مجاز و نسخهٔ دارای قابلیت توضیح داده شده؛ پیش‌نمایش نسخهٔ نصبی همچنان خواندنی و بدون فایل نصب عمومی معرفی می‌شود. آزمون سایت متن و مسیر راهنما را می‌سنجد؛ کد محصول یا دامنهٔ زنده تغییر نکردند.

## وب P04 — باز و بسته کردن یک‌جای زیرتسک‌های نمای جدول
- در نمای درختیِ جدول بدون گروه‌بندی، می‌توان شاخه‌های دارای زیرتسک در فیلتر فعلی را یک‌جا باز یا بسته کرد. ردیف خارج از نما بازخوانی نمی‌شود و جست‌وجو، حالت تخت و گروه‌بندی مسیرهای خودشان را حفظ می‌کنند. وضعیت شاخه‌ها محلی و محدود به همان نماست؛ هیچ داده یا مجوزی تغییر نمی‌کند. آزمون Grid واقعی با fixture ساختگی. مرجع گردش کار: https://www.notion.com/help/tasks-and-dependencies

## وب P13 — کپی متن پیشنهادی بدون ثبت سلول
- در پیش‌نمایش نتیجهٔ خلاصه/ترجمه، کپی اختیاری فقط متن پیشنهادی را به Clipboard می‌فرستد؛ مقدار قبلی، شناسه و ورودی‌ها کپی نمی‌شوند. پنجره باز می‌ماند و سرویس دوباره فراخوانی یا سلول نوشته نمی‌شود. آزمون callback و Clipboard ساختگی؛ حساب واقعی یا دستگاه زنده استفاده نشده است.

## نصبی — انتقال باز و بسته کردن یک‌جای زیرتسک‌ها
- رفتار وب `4f23bb07` به جدول درختی Flutter منتقل شد. در جدول عادیِ قابل‌ویرایش و بدون گروه‌بندی محاسباتی، شاخه‌های دارای والد و فرزند حاضر در ردیف‌های فعلی یک‌جا باز/بسته می‌شوند؛ شاخه‌های خارج از نما و دادهٔ واقعی تغییر نمی‌کنند. آزمون Flutter دکمه‌ها و projection ساختگی را می‌سنجد؛ بیلد کامل و فایل نصب بررسی نشده‌اند.

## کنسول مدیریت — پیام فارسی فیلدهای خالی ساخت کاربر
- اعتبارسنجی فعلی مرورگر حفظ شده؛ وقتی ایمیل یا رمز خالی باشد پیام فارسی کنار همان فیلد می‌آید و با وارد کردن مقدار پاک می‌شود. هیچ قاعده، اجبار تازه، مسیریابی یا ارسالی اضافه نشده است. آزمون Chrome به شکل محلی اعتبار فرم را می‌سنجد و حسابی نمی‌سازد.

## سایت هم‌بافت — راهنمای مرور خلاصه و ترجمهٔ یک ردیف
- راهنمای فارسی رفتار ثبت‌شدهٔ اپ وب را از انتخاب ستون تا مقایسه و اعمال جداگانه توضیح می‌دهد؛ کپی پیش‌نمایش ذخیره، و بستن پنجره لغو سمت سرویس نیست. صفحهٔ مقایسه مسیر دستی را از قابلیت Custom در [راهنمای رسمی Notion](https://www.notion.com/help/autofill) جدا می‌کند. آزمون سایت متن و مسیر را می‌سنجد؛ سرویس AI و دامنهٔ زنده استفاده نشده‌اند.

## وب P04 — باز و بسته کردن یک‌جای زیرتسک‌ها در Grid گروه‌بندی‌شده
- فرمان‌های موجود حالا برای هر گروهِ باز، فقط روی والدهایی اعمال می‌شوند که زیرتسکشان در همان گروه و نمای فعلی حاضر است. گروه بسته باز نمی‌شود و وضعیت شاخه‌هایش هم عوض نمی‌شود؛ تکرار یک ردیف در دو گروه همچنان مستقل است. آزمون Grid با سه گروه ساختگی و بازکردن گروه بسته، بدون تغییر داده یا دسترسی. مرجع گردش کار: https://www.notion.com/help/tasks-and-dependencies

## وب P13 — بررسی دوبارهٔ پیش‌نویس هنگام اعمال
- اگر ستون انتخابی یا سلول مقصد بعد از نمایش پیش‌نویس تغییر کرده باشد، دکمهٔ اعمال قبل از شروع نوشتن آن را رد می‌کند؛ بررسی داخل تراکنش همچنان برقرار است. دو آزمون ساختگی تغییر منبع و مقصد را جداگانه بررسی می‌کنند. سرویس دوباره فراخوانی نمی‌شود و همسانی زنده یا CAS سرور از این نتیجه استنباط نمی‌شود.

## نصبی — پاک‌سازی شرط‌های چندخطی در نماهای اصلی
- طبق اجرای Linux `47783767726`، ۲۱ بلوک شرطِ تک‌دستوری در تایم‌لاین، تقویم، داشبورد و رابط‌های وابسته فقط آکولاد گرفتند؛ عبارت شرط و دستور `return` یا `continue` تغییر نکردند. نتیجهٔ همان اجرای مبنا ۹۲۸ پیام info بود، ۳۶ پیام کمتر از اجرای قابل مقایسه؛ معیار تحلیل بیلد تغییری نکرده و خروجی نصب نداریم. [مستند Dart دربارهٔ نمودار شرط‌ها](https://dart.dev/tools/linter-rules/curly_braces_in_flow_control_structures).

## کنسول مدیریت — تعداد نتیجه در همان فهرست
- جست‌وجوی کاربران و ارائه‌دهندگان ورود یکپارچه، تعداد موارد منطبق را نسبت به تعداد ردیف‌های همین فهرست با رقم فارسی اعلام می‌کند؛ شمارش سراسری سرور نیست. آزمون مرورگری `tests/console_render/browser.mjs` نتیجه، پاک‌کردن و نتیجهٔ خالی را روی دادهٔ ساختگی بررسی می‌کند. مسیرها و درخواست‌ها تغییری نکرده‌اند؛ انتشار زنده انجام نشد.

## سایت هم‌بافت — پاک‌کردن جست‌وجوی راهنما و تازه‌ها با صفحه‌کلید
- وقتی کادر جست‌وجوی راهنما یا تازه‌ها فوکوس دارد، Escape فقط عبارت جست‌وجو را پاک می‌کند؛ فوکوس، نشانی و بخش انتخاب‌شده حفظ می‌شوند. هنگام ترکیب نویسه‌ها یا خالی بودن کادر، رفتار پیش‌فرض مسدود نمی‌شود. آزمون مرورگری `home-fa.cy.ts` هر دو مسیر را می‌سنجد؛ هیچ جست‌وجوی شبکه‌ای یا انتشار زنده اضافه نشده است.

## اپ وب — تعداد کارهای ناتمام در مرور اسپرینت بسته
- مرور و کپی خلاصهٔ اسپرینت بسته، تعداد کارهای ثبت‌شده به‌عنوان ناتمام هنگام بستن را جدا از موارد با وضعیت ثبت‌نشده نشان می‌دهد. شمارش فقط شامل ردیف‌های نمای فعلی است و از داده‌های ثبت‌شده در زمان بستن استفاده می‌کند. مسیر انتقال تسک یا دادهٔ ذخیره‌شده عوض نشده است. آزمون هدفمند `GridSprintOverview.test.tsx`؛ [مستند اسپرینت Notion](https://www.notion.com/help/sprints). انتشار زنده تأیید نشده است.

## اپ وب، فوکوس پیش‌نمایش خلاصه یا ترجمهٔ ردیف
- بعد از تولید پیش‌نمایش، اگر فوکوس هنوز روی دکمهٔ تولید باشد یا با جایگزین شدن آن به بدنه برگشته باشد، فوکوس به عنوان پیش‌نمایش می‌رود، نه روی «اعمال». اگر کاربر به دکمهٔ دیگری مثل «انصراف» رفته باشد، فوکوس همان‌جا می‌ماند. آزمون هدفمند React با پاسخ ساختگی؛ مدل، ذخیره و مرورگر واقعی جدید بررسی نشده‌اند. [راهنمای Autofill در Notion](https://www.notion.com/help/autofill).

## نصبی — شمارش نتیجهٔ اسپرینت بسته در مرور فعلی
- تفکیک انجام‌شده، ناتمام و ثبت‌نشده در زمان بستن از اپ وب به مرور اسپرینت بستهٔ Flutter منتقل شد. شمارش فقط برای نتایج فعلی پس از فیلتر و جست‌وجو است، نه تمام کارهای اسپرینت؛ اطلاعات و وضعیت ردیف‌ها نوشته نمی‌شود. آزمون هدفمند ویجت از دادهٔ ساختگی استفاده می‌کند. بیلد نصب، حساب واقعی و کپی خلاصهٔ اسپرینت نصبی تأیید نشده‌اند.

## کنسول مدیریت — پیام فارسیِ خالی بودن رمز جدید
- فرم جزئیات کاربر از همان اعتبارسنجی موجود مرورگر برای فیلد الزامی رمز جدید استفاده می‌کند و خطا را کنار کادر فارسی نشان می‌دهد. تایپ دوباره پیام را پاک می‌کند؛ مقدار رمز در آزمون از دادهٔ ساختگی است و فرم ارسال نمی‌شود. شرط رمز، مسیر، درخواست و رفتار سرور تغییر نکرده‌اند. آزمون مرورگری `tests/console_render/browser.mjs`؛ انتشار زنده انجام نشد.

## سایت هم‌بافت — راهنمای خواندن نتیجهٔ اسپرینت بسته
- صفحهٔ کاربرد مدیریت پروژه با یک مثال واقعی‌نما فرق ناتمام و ثبت‌نشده در زمان بستن را توضیح می‌دهد و یادآوری می‌کند جمع فقط برای کارهای نمای فعلی است. «کپی خلاصه» فقط در صورتی پیشنهاد می‌شود که گزینه در اپ وب دیده شود. مسیر محصول یا انتشار زنده تغییر نکرد. آزمون مرورگری `home-fa.cy.ts` اتصال تازه‌ها به راهنما و متن فارسی را بررسی می‌کند.

## اپ وب — رنگ ملایم ردیف‌های تیک‌خورده در نمای فهرست
- در تنظیم per-view رنگ‌آمیزی فهرست، انتخاب چک‌باکس ردیف تیک‌خورده را با سبز ملایمِ توکن قالب مشخص می‌کند. خالی، خاموش یا مقدار نامعتبر رنگ نمی‌گیرد و در دادهٔ ردیف چیزی نوشته نمی‌شود. رفتار قبلی Select و Multi-select تغییری نکرده. آزمون هدف `ListRow.test.tsx`؛ [مستند رنگ شرطی Notion](https://www.notion.com/help/database-properties). این فقط یک شرط ثابت است؛ ویرایشگر قوانین، رنگ سفارشی یا تأیید زنده نیست.

## اپ وب، برگشت از پیش‌نمایش به انتخاب ستون‌ها
- کاربر می‌تواند از پیش‌نمایش خلاصه یا ترجمه به همان انتخاب ستون‌ها برگردد. پیشنهاد قبلی کنار می‌رود ولی انتخاب‌ها حفظ می‌شوند؛ برگشت چیزی نمی‌نویسد یا برای مدل نمی‌فرستد، و پیش‌نمایش بعدی فقط با کلیک جداگانه ساخته می‌شود. آزمون هدف React از داده و پاسخ ساختگی استفاده می‌کند. [راهنمای Autofill در Notion](https://www.notion.com/help/autofill)؛ اجرای زنده تأیید نشده است.

## نصبی — پاک‌سازی جداکننده‌ها در کد نماهای دیتابیس
- از ردیف‌های تحلیل Linux روی `69cdb981`، 24 ویرگول انتهایی فقط در مختصات تأییدشدهٔ کد بدون تغییر اضافه شد. حذف معکوسِ همین ویرگول‌ها فایل‌های مبنا را دقیقاً برمی‌گرداند. قرارداد و منطق تغییر نکرده و معیار تحلیل بیلد همچنان برقرار است. [راهنمای Dart](https://dart.dev/tools/linter-rules/require_trailing_commas). عدد تحلیل اجرای مبنا Linux برابر ۹۰۷ و Windows برابر ۹۶۰ پیام info بود؛ نتیجهٔ بیلد این کامیت هنوز معلوم نیست.

## اپ وب — نمایش ردیف‌های بدون تیک در نمای فهرست
- در نمای فهرست می‌توان برای چک‌باکس انتخاب‌شده شرط «تیک‌خورده» (سبز) یا «بدون تیک» (زرد) گذاشت. مقدار نامعتبر یا ردیفی که هنوز بارگیری نشده رنگ نمی‌گیرد. شرط در تنظیم همان نما به همان ستون متصل است و با تغییر ستون منتقل نمی‌شود؛ نوشتن دادهٔ ردیف انجام نمی‌شود. آزمون هدف `ListRow.test.tsx`؛ [رنگ شرطی Notion](https://www.notion.com/help/database-properties). این هنوز ویرایشگر قوانین چندگانه یا QA مرورگر واقعی نیست.

## کنسول مدیریت — دکمه‌های سربرگ در موبایل
- در سربرگ کنسول فارسی، حساب من، پنل کاربری و خروج حداقل ارتفاع ۴۴ پیکسل دارند؛ جای دکمه‌ها، راست‌چین، مقصد و رفتار درخواست عوض نشده است. آزمون مرورگری در ۳۹۰ پیکسل فقط اندازه و ماندن هر سه کنترل در عرض صفحه را می‌سنجد و روی هیچ‌کدام کلیک نمی‌کند. سرور زنده تغییر نکرد.

## سایت هم‌بافت — راهنمای پیدا کردن کارهای باز در نمای فهرست
- راهنمای فارسی اولین پروژه به مثال استفاده از رنگ شرطی چک‌باکس وب وصل شد. فقط در صورت وجود تنظیم مرتبط، راهنمای انتخاب «بدون تیک» را نشان می‌دهد و روشن می‌کند رنگ، فیلتر یا تغییر وضعیت نیست. آزمون مرورگری `home-fa.cy.ts` مسیر و متن را می‌سنجد؛ وضعیت فضای کار زنده یا انتشار سایت را نمی‌سنجد.

## اپ وب — پوشش ذخیره و بازخوانی شرط رنگ فهرست
- آزمون `list-view-color-settings.test.ts` از هوک واقعیِ تنظیمات نما با پاسخ ساختگی استفاده می‌کند: نوشتن شرط «بدون تیک»، بازخوانی همان مقدار، حذف آن پس از تغییر ستون، و رد درخواست قدیمی یا کلید نامنطبق. منطق محصول در این مرحله تغییر نکرد؛ بک‌اند زنده و رفتار چنددستگاهی آزموده نشده‌اند.

## اپ وب، فیلتر یک‌طرفهٔ زمان در متن جلسه
- فیلتر متن جلسه می‌تواند فقط «از زمان» یا فقط «تا زمان» داشته باشد؛ دو کران همچنان شامل نقطهٔ شروع‌اند و بخش بدون زمان ثبت‌شده وارد نتیجهٔ فیلتر زمانی نمی‌شود. ورودی خالی یا نامعتبر فیلتر قبلی را تغییر نمی‌دهد. آزمون هدف React/Yjs با متن و زمان ساختگی و بدون فراخوانی مدل یا تغییر سند. [عرضهٔ Notion Notetaker](https://www.notion.com/releases/2026-12-01)؛ همسانی زنده نتیجه گرفته نمی‌شود.

## نصبی — خواندن رنگ چک‌باکس فهرست از تنظیم وب
- نسخهٔ Flutter در نمای فهرست، تنظیم رنگ چک‌باکسِ ذخیره‌شده در وب را فقط برای همان ستون می‌خواند و برای مقدار صریحِ بارگیری‌شده از سبز یا زرد قالب استفاده می‌کند. ردیف بی‌داده یا هنوز بارگیری‌نشده خنثی می‌ماند؛ برخلاف وب، مقدار خالی در نسخهٔ نصبی ناتمام فرض نمی‌شود. نوشتن دادهٔ ردیف و کنترل جدید برای ساخت شرط در نصبی اضافه نشده است. آزمون هدف قواعد انتخاب رنگ و شناسه، نه بیلد یا دستگاه واقعی.

## سایت هم‌بافت — راهنمای فارسی زمان‌خوانی در متن جلسه
- مسیر کاربرد پیگیری جلسه اکنون معنی زمان نسبی، فیلتر «از» یا «تا» و نادیده‌گرفتن بخش بدون زمان ثبت‌شده را توضیح می‌دهد و از تازه‌ها قابل دسترسی است. جدول CSV همچنان تنها برای ثبت دستی است؛ فیلتر متن یا مدل را تغییر نمی‌دهد. آزمون مرورگری `home-fa.cy.ts` اتصال و متن را می‌سنجد؛ انتشار زنده یا حساب واقعی تأیید نشده است.

## سایت هم‌بافت — بررسی لینک راهنمای زمان جلسه در خروجی بیلد
- اجرای `47810132102` بعد از بیلد در بررسی عبارت قبلی متن تازه‌ها متوقف شد. عبارت توضیحی بازهٔ زمانی حفظ شد و بررسی خروجی مستقل برای گزینهٔ یک‌طرفه و لینک راهنما سخت‌تر شد. آزمون حذف یا ساکت نشده؛ اجرای دقیق بعدی ملاک است.

## نصبی — انتخاب شرط رنگ چک‌باکس از تنظیم نمای فهرست
- علاوه بر خواندن تنظیم وب، کاربر دارای مجوز می‌تواند ستون چک‌باکس و حالت «تیک‌خورده» یا «بدون تیک» را از تنظیم فهرست نصبی انتخاب کند. با عوض شدن ستون، شرط قدیمی منتقل نمی‌شود؛ نویسندهٔ تنظیم فقط همان View Extra را تغییر می‌دهد و سلول‌های ردیف دست‌نخورده‌اند. آزمون هدف تابع ساخت تنظیم؛ حساب و دستگاه واقعی تأیید نشده‌اند.

## ممیزی — تفکیک رنگ شرطی فهرستِ وب و تایم‌لاینِ نصبی
- شواهد رنگ List وب و Flutter، و مسیر مبتنی بر ویژگی Timeline نصبی به ممیزی نماها افزوده شد. برابری Timeline وب فرض نشده است. در کاتالوگ ۳۲۶تایی شناسه، تعداد و وضعیت موارد تغییری نکرد؛ ۶۷ مورد معادل در کد، ۱۵۰ ناقص، ۱۰۲ غایب و ۷ خارج از دامنه. این تغییر فقط گزارش است و قابلیت یا انتشار تازه‌ای ندارد.

## اپ وب — باز و بسته کردن یک‌جای زیرکارهای فهرست بدون گروه‌بندی
- نمای فهرست وب در حالت تودرتوی بدون گروه‌بندی از دکمه‌های مشترک Grid برای باز/بسته کردن زیرکارهای همین نما استفاده می‌کند. جست‌وجو موقتاً کنترل‌ها را پنهان می‌کند و بازگشت از جست‌وجو تاهای قبلی را حفظ می‌کند. ذخیره‌ای در دیتابیس انجام نمی‌شود، ردیف خارج از نما ظاهر نمی‌شود و رفتار فهرست گروه‌بندی‌شده دست‌نخورده است. آزمون هدف `List.test.tsx`؛ [راهنمای زیرکار Notion](https://www.notion.com/help/tasks-and-dependencies)، بدون ادعای همسانی زنده.

## نصبی — پاک‌سازی قالب‌بندی نماهای موبایل
- طبق تحلیل Linux روی `7b7f61d2`، 23 ویرگول انتهایی فقط در مختصات تأییدشدهٔ فایل‌های بی‌تغییر اضافه شد. حذف معکوس دقیقاً متن قبلی را بازمی‌گرداند. اجرای مبنا Linux با ۸۸۳ پیام و Windows با ۹۳۶ پیام info بود؛ معیار بیلد سر جایش است. [راهنمای Dart](https://dart.dev/tools/linter-rules/require_trailing_commas). تأیید بیلد این کامیت بعد از اجرای کامل خواهد بود.

## اپ وب — باز و بسته کردن یک‌جای زیرکارها در گروه‌های فهرست
- در نمای فهرست تودرتو با یک سطح گروه‌بندی، کنترل یک‌جا فقط شاخه‌های گروه‌های باز را تغییر می‌دهد. گروه بسته باز نمی‌شود و تاهای خودش را حفظ می‌کند. ردیف تکراری در گروه دیگر مستقل می‌ماند؛ جست‌وجو، ردیف خارج از نما، زیرگروه‌های تو‌در‌تو و دادهٔ ذخیره‌شده دست نمی‌خورند. آزمون هدف `List.test.tsx`؛ [راهنمای زیرکار Notion](https://www.notion.com/help/tasks-and-dependencies)، بدون QA زنده.

## اپ وب، اعمال فیلتر زمان متن جلسه با صفحه‌کلید
- Enter در یکی از کادرهای زمان همان اعتبارسنجی و عمل دکمهٔ «اعمال فیلتر زمان» را انجام می‌دهد؛ هنگام ترکیب نویسه‌ها اقدامی نمی‌کند. فوکوس در همان کادر می‌ماند و متن جلسه تغییر نمی‌کند. آزمون هدف React/Yjs با زمان آزمایشی، بدون مدل یا مرورگر زنده.

## نصبی — باز و بسته کردن یک‌جای زیرکارهای فهرست بدون گروه
- دکمهٔ باز/بسته کردن همه به نمای تودرتوی بدون گروه در Flutter اضافه شد. محدوده فقط شاخه‌های صفحهٔ بارگیری‌شده است؛ تاهای خارج از این صفحه و گروه‌ها تغییر نمی‌کنند. از بررسی دسترسی فعلی استفاده می‌شود و دادهٔ تسک‌ها نوشته نمی‌شود. آزمون هدف دکمه در RTL و محدودهٔ شاخه‌ها؛ دستگاه واقعی و خروجی نصب تأیید نشده‌اند.

## وب — دسترسی‌پذیری فیلتر زمان متن جلسه
- با پاک‌کردن بازه، فوکوس به ورودی «از زمان» یا، اگر زمان قابل‌استفاده نمانده، به جست‌وجو برمی‌گردد؛ پیام خطا به هر دو ورودی متصل است. آزمون هدف در `AIMeetingBlock.summary.test.tsx` با React/Yjs ساختگی؛ بدون تماس با مدل یا تغییر سند. QA صفحه‌خوان واقعی باز است.

## وب — باز و بسته کردن یک‌جای زیرکارهای هر زیرگروه فهرست
- کنترل‌های باز و بسته‌کردن در زیرگروه باز با شاخه‌های موجود در صفحهٔ فعلی ظاهر می‌شوند؛ گروه بسته، دادهٔ نامعلوم و نتیجهٔ جست‌وجو کنترل نمی‌گیرند. تکرار والد در گروه دیگر دست‌نخورده، و داده و تنظیم‌های دیتابیس بدون تغییر می‌مانند. آزمون هدف `List.test.tsx` برای استقلال دو زیرگروه و ماندن حالت پس از بستن/بازکردن؛ QA حساب زنده باز است.

## ممیزی وب — تفاوت مقایسهٔ نویسندهٔ هوش مصنوعی با پذیرش موردبه‌مورد
- [معرفی رسمی ۲۸ اوت Notion](https://www.notion.com/releases/2026-08-28) تأیید مستقل تغییرها را شرح می‌دهد. هم‌بافت وب مرور تفاوت‌ها دارد، نه تأیید مستقل در مسیر بررسی‌شده. گام بعد پیش‌نمایش محلی نتیجهٔ انتخابی است؛ اجرای مدل، اعمال ویرایش و وضعیت موجود تغییری نکرده‌اند. این ثبت صرفاً مستندات است.

## نصبی — کنترل شاخه‌های هر گروه و زیرگروه فهرست
- در هر گروه یا زیرگروه دارای شاخه، باز و جمع کردن یک‌جا فقط بر ردیف‌های بارگیری‌شدهٔ همان بخش اعمال می‌شود. در حال انتخاب چندتایی یا بدون دسترسی ویرایش عمل نمی‌کند؛ هیچ داده‌ای ذخیره نمی‌شود. آزمون هدف `list_nested_sub_item_test.dart` جدایی گروه‌ها و حفظ حالت شاخه‌های خارج از صفحه را بررسی می‌کند؛ بیلد دستگاه باز است.

## وب — مرور ترتیبی تغییرهای نویسندهٔ هوش مصنوعی
- در مقایسهٔ کامل، هر ستون مستقل به تغییر قبلی/بعدی می‌رود. کلیدهای بالا/پایین از روی تغییر علامت‌خورده کار می‌کنند. با پیشنهاد تازه موقعیت قبلی بی‌اعتبار است؛ متن بریده کنترل نمی‌گیرد. آزمون هدف `writer-original-review.test.tsx` با متن ساختگی. این کار پیشنهاد را اعمال یا مدل را فراخوانی نمی‌کند؛ تأیید موردبه‌مورد هنوز باز است.

## نصبی — پاک‌کردن هشدار تازهٔ کنترل فهرست
- تحلیل کامل `47828844340` روی لینوکس/مک ۸۶۱ و ویندوز ۹۱۴ پیام اطلاعاتی داشت، یک مورد بیشتر از خط پایه؛ `WrapAlignment.start` تازه، همان مقدار پیش‌فرض Flutter، حذف شد. رفتار چیدمان و سخت‌گیری تحلیل تغییر نکرد. خروجی نصب تأیید نشده است.

## کنسول — آزمون رندر فارسی بخش مدیریت قالب‌ها
- تست Askama روی تمپلیت موجود در دو حالت خالی و یک ردیف ساختگی، جهت راست‌چین، سرستون و عنوان ردیف، متن فارسی و لینک‌های پیش‌نمایش/ویرایش را بررسی می‌کند. مسیر، مجوز، انتشار و دادهٔ واقعی تغییر نکردند. تست رابط روی سرور زنده انجام نشد.

## سایت فروش — پوشش مرورگر برای فایل‌های نمونهٔ فاکتور
- پس از اضافه شدن دو CSV در `200ff32b`، دو آزمون مرورگر هنوز تعداد قبلی را انتظار داشتند. آزمون‌ها نام دقیق چهار فایل گروه مالی، دو پیش‌نمایش فاکتور و درخواست فقط پس از بازکردن پیش‌نمایش اقلام همراه با عنوان ستون و سه ردیف ساختگی را بررسی می‌کنند. فقط تست تغییر کرد؛ انتشار، داده و نسخهٔ اپ تغییر نکردند.

## سایت فروش — همسان‌سازی حالت گالری و تست سه پیکربندی
- انتخاب API گالری از همان دامنهٔ بررسی‌شدهٔ فراداده استفاده می‌کند؛ مقدار ردشده‌ای مانند دامنهٔ بالادستی مسیر هم‌بافت را فعال نمی‌کند. آزمون مرورگر هر دو حالت نسبت‌دادن بالادست و گالری فارسی را با سرویس ساختگی CI و بررسی دقیق canonical، مسیر پیش‌نمایش/تکثیر و sitemap می‌پوشاند. تنظیم یا انتشار روی سرور واقعی انجام نشده است.

## کنسول مدیریت — فارسی‌سازی و هم‌ترازی با طراحی اپ (درخواست مستقیم، ۲۰۲۶-۱۲-۰۸)
- پوستهٔ مدیریت با رنگ‌های معنایی AppFlowy، حالت روشن/تیره، چیدمان واکنش‌گرا و فونت محلی Peyda در چهار وزن هماهنگ شد. پیام‌های سیستمی فارسی شدند و جزئیات خام انگلیسی خطا در پوستهٔ فارسی نمایش داده نمی‌شود؛ رابط انگلیسی مشترک بدون تغییر می‌ماند.
- فایل‌ها: `services/cloud-legacy/admin_frontend/assets/console.css`، چهار فایل فونت `assets/fonts/peyda/`، `templates/components/admin_top_menu_bar.html`، `templates/components/message.html`، `tests/console_render/message.test.cjs`، `tests/console_render/main.rs` و `tests/console_render/browser.mjs`.
- بررسی‌ها: `node --test services/cloud-legacy/admin_frontend/tests/console_render/message.test.cjs` (۵ تست)، `node --check services/cloud-legacy/admin_frontend/tests/console_render/browser.mjs` و `git diff --check` موفق‌اند. آزمون Rust با دستور `cargo test -p admin_frontend --test console_render console_styles_are_scoped_and_have_directional_layout_and_focus` از مسیر `services/cloud-legacy` شروع شد، اما بیش از ده دقیقه پشت قفل پوشهٔ build ماند؛ اجرای هم‌زمان `cargo test -p appflowy-cloud page_extra_precondition_tests --lib` همان پوشه را در اختیار داشت و آزمون پنل متوقف شد. Chrome و ChromeDriver موجود نیستند؛ اجرای مرورگر نیازمند ساخت fixture با `CONSOLE_BROWSER_FIXTURE=tests/console_render/admin.html cargo test -p admin_frontend --test console_render exports_synthetic_persian_console_for_isolated_browser` و سپس `node tests/console_render/browser.mjs tests/console_render/admin.html` است. بیلد Docker، انتشار و بررسی کنسول زنده انجام نشده‌اند؛ گام بعد اجرای آزمون Rust/مرورگر پس از آزادشدن build و QA پس از استقرار است.

## سوابق تکمیلی شاخهٔ develope

### ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: پاک‌سازی رشته‌های ثابت

- چهار مورد مربوط به ساخت متن تأیید، نمونهٔ معادله و دو الگوی ثابت رقم اصلاح شد. متن ترجمه‌شده، فاصله‌ها، الگوی رقم، تقویم و رفتار اتوماسیون بدون تغییرند. بررسی اجرای دقیق این دسته باز است.
### ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: پاک‌سازی ساختار کد و آزمون‌ها

- هفت مورد قالب و ساختار در نمایش داشبورد، بلوک همگام، دکمهٔ فرم، آزمون صفحه‌کلید کارت و ابزار آزمون زمان فرمول اصلاح شد. منطق انتخاب نما، قفل، ورودی و انتظار آزمون عوض نشد. [تحلیل دقیق Flutter](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48943408145): مک و لینوکس ۱۳۴، ویندوز ۱۸۷ مورد، هرکدام هفت کمتر، بدون خطا یا هشدار تحلیل‌گر. توقف با کد ۱ و بدون نصاب. [۷۱ آزمون رابط و یک آزمون نقشه](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48943408143) و [آزمون اختصاصی فرمول](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48943408148) سبز بودند.
### ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: پیش‌فرض‌های رابط ناوبری

- هفت مقدار برابر با پیش‌فرضِ عنوان زباله‌دان، وضعیت اولیهٔ فرمان‌ها، اندازه و فاصلهٔ آیکن، انیمیشن نوار کناری و تراز میان‌بر حذف شدند. مسیر ناوبری، کنترل‌ها، مجوز و تنظیم تحلیل عوض نشد. [تحلیل دقیق Flutter](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48932583678) هفت مورد کمتر در هر سکو گزارش کرد: ۱۴۱ مک و لینوکس و ۱۹۴ ویندوز، بدون خطا یا هشدار تحلیل‌گر. تحلیل با کد ۱ متوقف شد و فایل نصب تولید نشد؛ آماده‌سازی iOS سبز است و نصاب نیست.
### ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: قالب رشته‌های دیدگاه ردیف

- رشته‌های نمایش ساعت و تاریخ شمسی، نشان ویرایش و نام دو فایل دیدگاه با درون‌گذاری ساخته می‌شوند. مسیرها، پسوندها، اعتبارسنجی، مجوز، قفل و قالب دیده‌شده عوض نشده‌اند. [تحلیل دقیق Flutter](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48926933338) پنج مورد کمتر در هر سکو گزارش کرد: ۱۴۸ مک و لینوکس و ۲۰۱ ویندوز، بدون خطا یا هشدار تحلیل‌گر. تحلیل با کد ۱ متوقف شد و فایل نصب تولید نشد؛ آماده‌سازی iOS سبز است و نصاب نیست.
### ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: ترتیب سازنده‌های نام‌دار

- هفت سازندهٔ نام‌دار در پنج فایل پیش از اعضای غیرسازنده قرار گرفتند. بدنه، کنترل دسترسی، اعتبارسنجی، ساختار JSON و رفتار رابط بدون تغییرند. [تحلیل دقیق Flutter](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48921100030) هفت مورد کمتر در هر سکو گزارش کرد: ۱۵۳ مک و لینوکس و ۲۰۶ ویندوز، بدون خطا یا هشدار تحلیل‌گر. تحلیل با کد ۱ متوقف شد و فایل نصب تولید نشد؛ آماده‌سازی iOS سبز است و نصاب نیست.
### ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: قالب متن فرمول و زمان پخش

- ساخت رشتهٔ ارجاع به ستون و زمان سپری‌شدهٔ پخش با درون‌گذاری رشته انجام می‌شود. پوشاندن نقل‌قول و بک‌اسلش، نام و شناسهٔ ستون، نمایش ساعت و صفرهای دقیقه/ثانیه و انتظار آزمون عوض نشدند. تنظیم تحلیل دست‌نخورده است. [تحلیل دقیق Flutter](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48915012898) هفت مورد کمتر در هر سکو گزارش کرد: ۱۶۰ مک و لینوکس و ۲۱۳ ویندوز، بدون خطا یا هشدار تحلیل‌گر. تحلیل با کد ۱ متوقف شد و فایل نصب تولید نشد؛ [آزمون اختصاصی فرمول](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48915012797) سبز است.
### ۲۰۲۶-۱۲-۱۲ | نسخهٔ نصبی: پیش‌فرض‌های رابط موبایل و ناوبری

- هفت آرگومان برابر با پیش‌فرض در نوار موبایل، ورودی جست‌وجو، کادر گزینه و حرکت به مورد انتخاب‌شده حذف شدند. جهت رابط، کنترل‌ها، رفتار پیمایش و تنظیم تحلیل تغییر نکردند. [تحلیل دقیق Flutter](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48908245524) در هر سکو ۷ مورد کمتر گزارش کرد: مک و لینوکس ۱۶۷، ویندوز ۲۲۰ پیام اطلاعاتی، بدون خطا یا هشدار تحلیل‌گر. تحلیل با کد ۱ متوقف شد و فایل نصب تولید نشد؛ آماده‌سازی iOS سبز است و نصاب نیست.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: پیش‌فرض‌های جست‌وجو و پیوند در ویرایشگر

- پنج مقدار پیش‌فرض کنترل جست‌وجو/جایگزینی، سه مقدار تراز پیش‌فرض فیلد پیوند و آرگومان پیش‌فرض باقی‌ماندهٔ تاریخ نمونهٔ فرمول حذف شدند. عملکرد جست‌وجو، جهت نوشتار، تاریخ نمونه و تنظیم تحلیل عوض نشدند. [تحلیل دقیق Flutter](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48891880162) در هر سکو ۹ مورد کمتر گزارش کرد: مک و لینوکس ۱۷۴، ویندوز ۲۲۷ پیام اطلاعاتی، بدون خطا یا هشدار تحلیل‌گر. تحلیل با کد ۱ متوقف شد و فایل نصب تولید نشد؛ آماده‌سازی iOS سبز است و نصاب نیست.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: تنظیمات پیش‌فرض رابط دیتابیس

- هشت مقدار صریحِ برابر با پیش‌فرض که تحلیل‌گر در فرم، فرمول، صفحهٔ ردیف، منوی تنظیمات و زیرگروه گزارش کرد، حذف شدند. سازنده‌ها، رفتار گزینه‌ها، تقویم جلالی و تنظیمات تحلیل عوض نشدند. [تحلیل دقیق](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48872213400) ۷ مورد کاهش در هر سکو نشان داد: مک (بازاجرای جداگانه) و لینوکس ۱۸۳، ویندوز ۲۳۶ پیام اطلاعاتی، بدون خطا یا هشدار تحلیل‌گر. [۷۱ تست رابط و تست نقشه](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48872213409) سبز؛ فایل نصب تولید نشد.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: قالب‌بندی شرط‌های Flutter

- برای ۳۵ بدنهٔ شرط گزارش‌شده در [تحلیل لینوکس](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48845081423/job/150195148344)، فقط آکولاد و تورفتگی اضافه شد. عبارت شرط، دسترسی‌ها، نوشتن داده و تنظیمات تحلیل عوض نشدند.
- در [اجرای دقیق Flutter CI](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48861884862)، در هر سکو ۳۵ مورد کم شد: مک و لینوکس ۱۹۰، ویندوز ۲۴۳ پیام اطلاعاتی؛ بدون خطا یا هشدار تحلیل‌گر. تحلیل با کد ۱ متوقف شد و فایل نصب تولید نشد؛ کار آماده‌سازی iOS لغو شد.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: تکمیل ویرگول‌های انتهایی کد Flutter

- ۳۷ ویرگول انتهایی گزارش‌شده در [تحلیل لینوکس](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48828510378/job/150136212115) در کد نسخهٔ نصبی اضافه شد. منطق ایجنت، دسترسی‌ها، قالب سند، جابه‌جایی صفحه و تنظیمات تحلیل تغییر نکردند.
- نتیجهٔ تحلیل اجرای دقیق هنوز تأیید نشده است؛ فایل نصب تأیید نشده است.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: ترتیب سازنده‌های مدل دیتابیس

- جای ۱۶ سازندهٔ گزارش‌شده در [تحلیل لینوکس](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48811419676/job/150075482910) در همان کلاس عوض شد تا پیش از فیلدها و متدها بیایند. بدنهٔ سازنده‌ها، فرمول، قرارداد داده و شرط‌های تحلیل تغییر نکردند.
- نتیجهٔ تحلیل اجرای دقیق هنوز تأیید نشده است. فایل نصب تأیید نشده است.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: پاک‌سازی قالب‌بندی آزمون‌های ایجنت

- ۷۲ ویرگول انتهایی گزارش‌شده در [تحلیل لینوکس](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48795311568/job/150018781034) فقط در پرونده‌های آزمون محلی ایجنت اضافه شد. انتظارهای آزمون، دادهٔ ساختگی، رفتار برنامه و دروازهٔ تحلیل بدون تغییرند.
- نتیجهٔ تحلیل اجرای دقیق هنوز تأیید نشده است. پوشش آزمون جدید یا خروجی نصب ادعا نمی‌شود.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: پوشش استخراج بستهٔ ابزارسازی ویندوز

- [CI ویندوز](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48790291812/job/150001236950) از آزمون ZIP و نصب Flutter عبور کرد. ابزارساز بعدی، پس از کنترل SHA-256، همان مسیر جایگزین را با شکل کوتاه `unzip -q tmp` صدا زد. این شکل مشخص نیز با نمونهٔ ZIP بدون پسوند آزموده می‌شود. نصب‌کننده هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: پیش‌نیاز استخراج بستهٔ Flutter در CI ویندوز

- [اجرای ویندوز](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48776081990/job/149952189602) پیش از تحلیل روی نبود `unzip` ایستاد. در نبود این ابزار، فقط مرحلهٔ ساخت ویندوز استخراج ZIP با `tar.exe` خود ویندوز را روی نمونه‌ای با مسیر فاصله‌دار و فایل موجود می‌سنجد. در حالت معمول `unzip` دست نخورده است.
- نسخهٔ Flutter و مرحلهٔ تحلیل بدون تغییرند. نتیجهٔ اجرای ویندوز و فایل نصب هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۱۱ | نسخهٔ نصبی: کاهش پیام‌های تحلیل رابط ایجنت

- ۵۲ ویرگول انتهایی گزارش‌شده در [تحلیل لینوکس](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48596487214/job/149330826469) فقط در چهار فایل رابط ایجنت افزوده شد. ترتیب آرگومان‌ها، رفتار رابط، دسترسی‌ها، ترجمه و دروازهٔ تحلیل تغییر نکردند.
- اجرای دقیق تحلیل پس از این تغییر هنوز تأیید نشده است. خروجی نصب یا نصب روی دستگاه تأیید نشده است.
### ۲۰۲۶-۱۲-۱۰ | نسخهٔ نصبی: حذف import بلااستفاده پس از پاک‌سازی رابط

- تحلیل [لینوکس](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48590368548/job/149308285155) و ویندوز ۱۴ مورد info کمتر و یک هشدار تازهٔ import بلااستفاده یافت. همان import در فیلد انتخاب گزینه حذف شد؛ رفتار رابط و دروازهٔ تحلیل تغییر نکردند. نتیجهٔ اجرای اصلاح هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۱۰ | نسخهٔ نصبی: کاهش آرگومان‌های همسان با پیش‌فرض رابط دیتابیس

- ۱۴ آرگومانِ فرم، کارت، قالب، فرمول، رول‌آپ و انتخاب گزینه که [تحلیل لینوکس](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48565916431/job/149220495133) برابر با پیش‌فرض گزارش کرده بود، حذف شدند. قرارداد داده، ترجمه، منطق فیلد، تاریخ جلالی و دروازهٔ تحلیل تغییر نکردند.
- اجرای دقیق تحلیل سه سکوی این کامیت هنوز تأیید نشده است؛ نصب‌کننده یا اجرای دستگاه در دست نیست.
### ۲۰۲۶-۱۲-۱۰ | هوش مصنوعی وب: نادیده‌گرفتن خطای دیررس بازبینی بسته‌شده

- اگر کاربر بازبینیِ ورودی خلاصه یا ترجمه را ببندد، خطای دیررس همان درخواست دیگر اعلان نمی‌سازد. درخواست فرستاده‌شده لغو نمی‌شود؛ نوشتن، گزارش خطای درخواست فعال و آزادشدن دکمهٔ تولید تغییر نکردند.
- آزمون رندر با پاسخ مصنوعی، بستن پنجره پیش از خطا، نبود اعلان یا نوشتن، و فعال‌شدن دوبارهٔ دکمه را می‌سنجد. CI تازه و سرویس زنده هنوز تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۱۰ | نسخهٔ نصبی: کاهش پیام‌های تحلیل import تکراری

- ۱۴ import که [تحلیل لینوکس](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48538433527/job/149123875097) تکراری گزارش کرده بود از ۱۲ فایل Flutter حذف شد. هر نماد همچنان از import باقی‌مانده در دسترس است. ترجمه، منطق، آزمون‌ها و دروازهٔ تحلیل تغییر نکردند. فایل Timeline دست نخورده است.
- اجرای دقیق تحلیل سه سکوی این کامیت هنوز تأیید نشده است؛ نصب‌کننده یا اجرای دستگاه در دست نیست.
### ۲۰۲۶-۱۲-۱۰ | کنسول: خوانایی پیام فارسی با جزئیات فنی چپ‌به‌راست

- پیام فارسی همچنان راست‌چین است؛ خط کد و عبارت فنی به ترتیب طبیعی خود خوانده می‌شود. متن خام، وضعیت HTTP، زمان نمایش و رفتار ارسال فرم تغییر نکرده‌اند.
- آزمون مرورگر روی خطای مصنوعیِ ۴۰۳ ترتیب دیداری و متنِ بدون تغییر را بررسی می‌کند. آزمون تازه و کنسول زنده هنوز تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۱۰ | سایت فروش: راهنمای فارسی ترتیب برنامه‌ریزی اسپرینت

- راهنمای پروژه ترتیب پیش‌فرض و توضیح پنهان‌بودن دورهٔ بعد و ترتیب خلاصهٔ کپی را بر پایهٔ [آزمون اپ وب](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48536812993) می‌آورد. نمایش راهنما به معنی استقرار قابلیت در فضای کار مشتری نیست.
- مسیر خواندن راهنما از «تازه‌ها» در صفحهٔ ۳۹۰ پیکسلی پوشش داده شد؛ نتیجهٔ اجرای تازهٔ آزمون سایت هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۱۰ | نسخهٔ نصبی: ترتیب پیش‌فرض مرور برنامه‌ریزی

- معادل [وب آزموده‌شده](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48536812993)، تسک‌های نمای برنامه‌ریزی به ترتیب دورهٔ فعال، بعدی، آخرین بسته و بک‌لاگ می‌آیند؛ ترتیب اولیهٔ تسک‌ها در هر دوره و ترتیب خلاصهٔ قابل‌کپی حفظ می‌شود. مرتب‌سازی‌های انتخابی، سایر نماها و دادهٔ ذخیره‌شده تغییر نکردند.
- آزمون ویجت ترتیب چهار بخش و متن کپی را با دادهٔ مصنوعی بررسی می‌کند. نتیجهٔ اجرای تازه، دستگاه و نصب‌کننده هنوز تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۱۰ | وب: ترتیب مرور برنامه‌ریزی اسپرینت

- با ترتیب پیش‌فرض برنامه‌ریزی، دورهٔ فعال، دورهٔ بعد و آخرین دورهٔ بسته (در صورت نمایان بودن) به همین ترتیب می‌آیند؛ بک‌لاگ آخر می‌ماند. خلاصهٔ قابل‌کپی همان ترتیب را دارد. ترتیب نام و تاریخ، سایر نماها، ردیف‌ها و دادهٔ ذخیره‌شده عوض نشده‌اند.
- آزمون رندر ترتیب پیش‌فرض، انتخاب تاریخ، بازنشانی و خلاصهٔ کپی را پوشش می‌دهد. [راهنمای Notion](https://www.notion.com/help/sprints) مرجع دامنهٔ مرور است؛ برد کامل یا استقرار زنده نیست.
### ۲۰۲۶-۱۲-۱۰ | سایت فروش: جداسازی آزمون فرم و اطلاعات خرید

- نبود فرم در محتوای تعرفه‌ها و نبود `offers` در دادهٔ ساختاریافته، در آزمون مرورگر جدا از ناوبری، متن و پیوندهای راهنما بررسی می‌شود؛ خطای پیوند، اجرای این دو بررسی را حذف نمی‌کند.
- این آزمون به وضعیت شاخهٔ توسعه محدود است؛ متن و مبلغ تعرفه‌ها، مسیرها، پرداخت و سایت زنده عوض نشده‌اند. نتیجهٔ اجرای تازه هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۱۰ | نسخهٔ نصبی: برچسب دوره‌ها در برنامه‌ریزی اسپرینت

- معادل [نمای وب تأییدشده](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48501384348): در مرور برنامه‌ریزی، ردیف‌های دورهٔ بعد و آخرین دورهٔ بسته و خلاصهٔ قابل‌کپی همان برچسب فارسی یا انگلیسی را دارند. دامنه، تاریخ، ترتیب، تسک‌ها و نمای «همه» تغییر نمی‌کنند.
- آزمون ویجت از داده و کلیپ‌بورد مصنوعی استفاده می‌کند. نتیجهٔ اجرای دقیق و ساخت نصب‌کننده هنوز تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۱۰ | وب: نام‌گذاری دوره‌های برنامه‌ریزی اسپرینت

- در نمای برنامه‌ریزی و خلاصهٔ قابل‌کپی همان نما، اسپرینت بعدی و آخرین اسپرینت بسته از وضعیت‌های عمومی جدا نام‌گذاری می‌شوند. اگر دورهٔ بعدی از فیلتر نما بیرون باشد، دورهٔ دیگری به‌جای آن معرفی نمی‌شود. ترتیب، تاریخ، عضویت و سایر نماها تغییر نمی‌کنند.
- آزمون رندر از دورهٔ پنهان شروع می‌کند، برچسب پس از نمایان‌شدن و متن کپی را می‌سنجد و در نمای «همه» برچسب‌های عادی را بررسی می‌کند. این تغییر برد کامل [برنامه‌ریزی Notion](https://www.notion.com/help/sprints) یا انتشار زنده نیست.
### ۲۰۲۶-۱۲-۱۰ | کنسول: آزمون مرورگری فرم ورود مشترک

- آزمون Chrome فرم واقعی Askama را با دادهٔ مصنوعی و دسترسی شبکه و ارسال فرم مسدود، در اندازهٔ دسکتاپ و ۳۹۰ پیکسل باز می‌کند. جهت فرم و ایمیل، نام کنترل‌ها، ترتیب Tab، اولویت فونت محلی و مسیرهای موجود بررسی می‌شوند.
- کد و مسیرهای ورود تغییر نکردند. نتیجهٔ اجرای تازه، ورود واقعی، فعال‌بودن Peyda روی دستگاه خواننده و انتشار جداگانه‌اند.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی تحلیل تصویر لحظه‌ای بلوک همگام

- فقط آکولاد شرط‌های چندخطی و ویرگول انتهایی در `synced_block_source_snapshot.dart` و `synced_block_snapshot_cache_io.dart` اصلاح شدند. شروط اعتبارسنجی، حدود اندازه و مسیر، ترتیب دسترسی و خروجی تغییری نکردند.
- اجرای مبنا `48406971795`: ۴۴۱ پیام اطلاعاتی مک و لینوکس و ۴۹۴ ویندوز، بدون فایل نصب؛ ۷۱ بررسی هدفمند در اجرای جداگانه پاس شدند. نتیجهٔ اجرای تازه هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۰۹ | کنسول: فارسی‌سازی صفحهٔ ورود مشترک قدیمی

- فرم ورود با ایمیل، راهنمای پیوند ورود و دکمه‌ها و متن حقوقی فارسی و راست‌چین شدند. نام AppFlowy و مسیرهای ورود، ثبت‌نام، OAuth و متن حقوقی مبدأ محفوظ‌اند. Peyda فقط از دستگاه خواننده استفاده می‌شود.
- آزمون رندر Askama برای متن فارسی، جهت و قرارداد فرم اضافه شد. ورود واقعی، نتیجهٔ اجرای تازه و انتشار هنوز تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی تحلیل پنج آزمون Flutter

- فقط ویرگول انتهایی لازم در پنج آزمون پیوند بلوک، گفت‌وگوی سند، زیرآیتم فهرست و بایگانی صفحه اضافه شد؛ داده‌ها، گزاره‌های آزمون و منطق برنامه ثابت‌اند.
- اجرای مبنا `48371855471`: ۴۴۶ پیام اطلاعاتی در مک و لینوکس و ۴۹۹ در ویندوز، بدون فایل نصب. نتیجهٔ اجرای تازه هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی تحلیل نمودار و پیش‌نمایش فید

- ۸ شرط چندخطی در تنظیم محور نمودار و پیش‌نمایش‌های فید با آکولاد مشخص شدند. شرط‌ها، ترتیب بررسی مجوز و رفتار سند تغییر نکردند.
- اجرای پیشین `48340782404` در تلاش دوم ویندوز به ۵۰۷ پیام اطلاعاتی رسید؛ مک و لینوکس ۴۵۴ پیام داشتند. فایل نصب تولید نشد.
### ۲۰۲۶-۱۲-۰۹ | وب: نگه‌داشتن فوکوس در مرور تسک‌های دوره

- اگر فیلتر نما تنها یک تسک از دوره را باقی بگذارد، ترتیب انتخاب‌شده هنوز قابل تغییر است. وقتی دوباره «ترتیب نما» را انتخاب کنید و کنترل ترتیب ناپدید شود، فوکوس به جست‌وجوی عنوان همان دوره می‌رود. آزمون رندر این رفتار را می‌سنجد؛ ترتیب ذخیره‌شده و دادهٔ تسک‌ها تغییر نمی‌کنند.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: تفاوت کالای مشترک و ردیف فاکتور

- راهنمای فارسی توصیه می‌کند برای یک کالای تکراری در دو فاکتور دو ردیف مستقل بسازید، حتی اگر هر دو به یک کالای کاتالوگ اشاره کنند. آزمون مرورگر فقط متن راهنما را می‌سنجد؛ نمونهٔ CSV و پیاده‌سازی ذخیرهٔ مبلغ تغییر نکردند و رفتار زنده تأیید نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: قابل‌تشخیص‌بودن دکمهٔ کپی نتیجه‌های متن جلسه

- دکمهٔ کپی هر نتیجهٔ جست‌وجو برای صفحه‌خوان با همان گوینده، زمان و متن نمایش‌داده‌شده توصیف می‌شود. آزمون رندر دو نتیجه را از هم جدا می‌کند؛ محتوای کلیپ‌بورد، سند و مسیر مدل تغییر نکردند.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی تحلیل آزمون‌های ناوبری و ویرایشگر

- ۱۵ ویرگول پایانی در آزمون‌های ناوبری صفحه و تب، پیش‌نمایش پیوند، منوی اسلش و میان‌برهای ساختاری اضافه شد. انتظارهای آزمون و کد اجرایی عوض نشد.
- اجرای پیشین `48316351937` پس از یک تلاش مجدد روی ویندوز، ۵۲۲ پیام اطلاعاتی در ویندوز و ۴۶۹ در لینوکس و مک ثبت کرد. خروجی نصبی تولید نشد.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای اصلاح زمان نامعتبر جلسه

- راهنمای فارسی توضیح می‌دهد اگر زمان نامعتبر یا بازه وارونه باشد، آخرین بازهٔ اعمال‌شده حفظ می‌شود و می‌توان ورودی را اصلاح و دوباره اعمال کرد. رفتار اپ در [آزمون شاخهٔ توسعه](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48326647998) بررسی شد؛ آزمون مرورگر سایت فقط متن راهنما را می‌سنجد.
### ۲۰۲۶-۱۲-۰۹ | کنسول: اصلاح دامنهٔ بررسی ردیف ارائه‌دهنده

- اجرای `48329194631` به‌دلیل یک بررسی باقی‌مانده خارج از حلقهٔ آزمون پیش از مرورگر متوقف شد. همان بررسی به داخل حلقه منتقل شد تا برای شناسهٔ خالی و فقط فاصله اجرا شود؛ متن، فرم و مسیر کنسول تغییر نکردند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: تشخیص ردیف ورود یکپارچه پیش از حذف

- اگر شناسهٔ ارائه‌دهنده خالی یا فقط فاصله باشد، تأیید فارسی حذف شناسهٔ ثبت همان ردیف را نمایش می‌دهد. مسیر حذف، مجوز و تأیید اولیه دست‌نخورده‌اند. آزمون رندر فقط متن تأیید و نبود شناسهٔ خالی را می‌سنجد؛ هیچ حذف واقعی انجام نشد.
### ۲۰۲۶-۱۲-۰۹ | وب: مشخص‌کردن کادر دارای خطا در فیلتر زمان جلسه

- اگر فقط زمان آغاز یا پایان نامعتبر باشد، پیام خطا فقط به همان ورودی مرتبط می‌شود. در بازهٔ وارونه یا دو مقدار نامعتبر، هر دو نشانه‌گذاری می‌شوند. آخرین بازهٔ اعمال‌شده عوض نمی‌شود؛ آزمون رندر مصنوعی باقی‌ماندن نتیجه و نبود نوشتن یا درخواست مدل را می‌سنجد.
### ۲۰۲۶-۱۲-۰۹ | وب: نمایش مقدار رول‌آپ بدون تنظیم نمودار

- در رول‌آپ محاسباتی، فقط نمایش صریحِ میله یا حلقه مسیر تجسم را فعال می‌کند. بدون آن تنظیم، مقدار عددی از جمله صفر مثل قبل از محاسبه خوانده و به‌صورت متن نمایش داده می‌شود. آزمون رندر برای صفر و عدد غیرصفر افزوده شد؛ محاسبه، داده و ذخیره تغییر نکردند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: راهنمای جزئیات ورود یکپارچه

- راهنمای فارسی تفاوت شناسهٔ ثبت و شناسهٔ ارائه‌دهندهٔ ورود یکپارچه را روشن می‌کند و توضیح می‌دهد که نمای جزئیات فقط‌خواندنی است. آزمون رندر Askama متن و پیوند آن به بخش را می‌سنجد؛ مسیرها، داده‌ها و تنظیمات ورود تغییر نکردند.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی تحلیل آزمون‌های سند و ویرایشگر

- ۲۶ ویرگول پایانی در آزمون‌های تازه‌سازی نمایهٔ صفحه، کلیپ‌بورد و پیوندهای برگشتی اضافه شد. انتظارهای آزمون‌ها و کد اجرایی تغییر نکردند.
- اجرای قبلی `48306280834` روی مک و لینوکس ۴۹۵ و ویندوز ۵۴۸ پیام اطلاعاتی داشت، بدون هشدار، خطای تحلیل یا فایل نصب. نتیجهٔ اجرای تازه هنوز در دست نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: تطبیق آزمون راهنمای چند ارجاع

- آزمون قدیمیِ راهنمای اقدام هنوز عبارت حذف‌شده را می‌جست و هر سه اجرای `48312798562` ناموفق شدند. آزمون اکنون هم خود برچسب «چند ارجاع» و هم بازشدن تب بدون رفتن به بند خاص را در همان بند می‌سنجد؛ متن سایت تغییر نکرد.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: خواندن برچسب «چند ارجاع» در راهنمای جلسه

- راهنمای فارسی توضیح می‌دهد اگر برچسب «چند ارجاع» روی دکمهٔ منبع دیده شود، تب باز می‌شود اما یکی از بندها به‌عنوان منبع اصلی انتخاب نمی‌شود. [آزمون وب](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48304706781) این رفتار را در شاخهٔ توسعه بررسی کرد؛ سایت زنده و فایل‌های دانلود تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | وب: پاک‌شدن جست‌وجوی ستون رول‌آپ پس از انتخاب ارتباط

- انتخاب ارتباط در منوی رول‌آپ دیگر عبارت جست‌وجوی قبلی را به مقصد تازه منتقل نمی‌کند. مسیر انتخاب ارتباط و ذخیرهٔ رول‌آپ تغییر نکرده است. آزمون رندر کامپوننت افزوده شد؛ فهرست صریح CI فقط نحو TSX و آزمون‌های موجود رول‌آپ را بررسی می‌کند.
### ۲۰۲۶-۱۲-۰۹ | وب: بررسی نحو TSX منوی رول‌آپ در CI موجود

- آزمون مجموعهٔ رول‌آپ اکنون نحو فایل واقعی منوی انتخاب ستون را با همان TypeScript نصب‌شده می‌سنجد تا خطای JSX در شاخهٔ پیام خالی دوباره جا نماند. این آزمایش، جای آزمون رندر یا بررسی همهٔ انواع TypeScript را نمی‌گیرد و CI تغییر نکرده است.
- کد محصول، دسترسی، داده و نسخهٔ زنده دست‌نخورده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: مهلت جداگانه برای شروع Chrome آزمون

- اجرای 48299345908 دو بار پیش از هرگونه بررسی UI، هنگام ایجاد نشست Chrome از سقف ۱۵ ثانیه عبور کرد. فقط مهلت ایجاد نشست مجزای مرورگر به ۴۵ ثانیه رسید؛ همهٔ فرمان‌های صفحه و بررسی‌های دسکتاپ و موبایل همان سقف و شرط‌ها را دارند.
- آزمون حذف یا بی‌اثر نشده و کد محصول دست‌نخورده است. نتیجهٔ اجرای تازه برای تعیین اثر این تغییر جداگانه بررسی می‌شود.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی ویرگول‌های پایانی رابط انتخاب مهارت

- 26 مورد گزارش «ویرگول پایانی» در رابط انتخاب مهارت و تنظیم جست‌وجو اصلاح شدند. متن و رفتار، مجوز، ارتباط شبکه و قواعد تحلیل ثابت مانده‌اند.
- اجرای 48289969914 در مک و لینوکس ۵۲۱ و ویندوز ۵۷۴ پیام اطلاعاتی داشت، هر سه ۱۷ کمتر. فایل نصب تولید نشد؛ نتیجهٔ اجرای تازه هنوز در دست نیست.
### ۲۰۲۶-۱۲-۰۹ | وب: اعلام تب فعال هنگام بازبینی منابع جلسه

- دکمه‌های خلاصه، یادداشت و متن جلسه علاوه بر رنگ، وضعیت فعال را به صفحه‌خوان اعلام می‌کنند. آزمون رندر مصنوعی وضعیت را هنگام رفتن از یک تصمیم به متن جلسه و بازگشت بررسی می‌کند. مسیر ضبط، درخواست مدل و سند تغییر نکرده است.
### ۲۰۲۶-۱۲-۰۹ | وب: مشخص‌کردن چند ارجاع در یک تب منبع جلسه

- اگر اقدام یا تصمیم به چند بند معتبر در همان تب ارجاع دهد، نام دکمه وجود چند ارجاع را اعلام می‌کند. دکمه تب را باز می‌کند و یک بند را به‌عنوان منبع اصلی حدس نمی‌زند. دکمهٔ ارجاع یکتا همان رفتار قبلی را دارد.
- آزمون رندر دو بند مصنوعی، نام دکمه و بازشدن تب بدون اسکرول دلخواه، تغییر سند یا اجرای دوبارهٔ مدل را می‌سنجد؛ سرویس زنده آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: اصلاح شرط پیام خالی در منوی مقصد رول‌آپ

- شرط نمایش «نتیجه‌ای نیست» و «ستون مرتبطی نیست» به یک عبارت JSX اصلاح شد. آزمون تابع جست‌وجو در CI سبز بود اما آزمون رندر این منو در آن مجموعه اجرا نشده بود؛ کد منو جداگانه بررسی و اصلاح شد.
- داده، انتخاب ستون، مجوز و محاسبه تغییری ندارند. این اصلاح به‌معنی آزمون مرورگر یا انتشار زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: توضیح کپی یک اقدام به‌جای کل چک‌لیست

- راهنمای فارسی می‌گوید اگر «کپی اقدام» در کنار یک مورد دیده می‌شود چطور فقط همان متن را کپی کنید، بدون تغییر تیک‌های دیگر. [آزمون وب](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48293989586) این رفتار را در شاخهٔ توسعه بررسی کرد؛ سایت زنده و فایل‌های دانلود تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: مشخص‌کردن حساب مقصد تغییر رمز

- متن فارسی زیر کادر تغییر رمز یادآوری می‌کند این فرم برای حسابی است که جزئیاتش باز است، نه لزوماً حساب مدیر. توضیح برای فناوری کمکی نیز به ورودی وصل است. داده، شیوهٔ ارسال و مجوز دست‌نخورده‌اند.
- آزمون رندر توضیح، کادر رمز و حفظ پیام اعتبارسنجی را می‌سنجد. رمز هیچ حساب واقعی تغییر نکرده است.
### ۲۰۲۶-۱۲-۰۹ | وب: کپی یک اقدام بدون دست‌زدن به تیک‌های جلسه

- کنار هر اقدامِ نمایان می‌توان فقط متن همان اقدام را کپی کرد، حتی اگر در انتخاب گروهی تیک نخورده باشد. فهرست انتخاب‌ها و فوکوس دست‌نخورده می‌مانند؛ منبع، کل رونویسی یا شناسهٔ پنهان کپی نمی‌شود.
- آزمون رندر کپی یک مورد مستقل از دو اقدام انتخاب‌شده، حفظ فوکوس و عدم تغییر سند یا تماس مدل را می‌سنجد. حساب یا سرویس زنده آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: پوشش CI برای تطبیق نام ستون مقصد رول‌آپ

- تطبیق نامِ ستون مقصد در تابعی صریح جدا شد تا آزمون‌های موجود رول‌آپ همان تابع مورداستفادهٔ منو را بسنجند. آزمون تفاوت حروف و ارقام، نام انگلیسی، بدون نتیجه، و حفظ همان شناسه و شیء ستون را بررسی می‌کند.
- آزمون رندر منو همچنان جداست و در فهرست صریح CI فعلی نیست. چیدمان، دسترسی و محاسبه عوض نشده‌اند؛ آزمون حساب یا مرورگر زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای بازگشت از منبع تصمیم

- متن فارسی و قابل‌جست‌وجو توضیح می‌دهد اگر «بازگشت به تصمیم جلسه» در اپ وب دیده می‌شود چطور به همان تصمیم برگردید. اگر خلاصه تغییر کرد، نسخهٔ تازه را دوباره بررسی کنید.
- رفتار شاخهٔ توسعه در [آزمون وب](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48288615106) تأیید شد. آزمون سایت متن و مسیر راهنما را می‌سنجد؛ فایل دانلود و سایت زنده دست‌نخورده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: توضیح فارسی خطاهای حجم، قالب و پردازش درخواست

- برای پاسخ‌های ۴۱۳، ۴۱۵ و ۴۲۲، خلاصهٔ فارسی اضافه شده است تا حجم زیاد، قالب پشتیبانی‌نشده و پردازش‌نشدن داده با هم اشتباه نشوند. کد، دلیل و متن تشخیصی روی صفحه باقی می‌مانند؛ منطق فرم، مجوز و پوستهٔ انگلیسی تغییر نکرده‌اند.
- آزمون پیام‌های مصنوعی هر سه حالت را با متن اصلی بررسی می‌کند. این تغییر فقط متن رابط است، نه تغییر رفتار اعتبارسنجی یا سرویس زنده. [تعریف کدهای HTTP](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5).
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی شرط‌های چندخطی رابط

- 17 مورد گزارش تحلیل‌گر در رابط دیتابیس، جست‌وجو، ناوبری و آزمون‌های تاریخچه با آکولاد صریح اصلاح شدند. متن شرط‌ها و ترتیب عملیات ثابت ماند؛ قواعد تحلیل تغییر نکردند.
- اجرای 48279463963 در مک و لینوکس ۵۳۸ و ویندوز ۵۹۱ پیام اطلاعاتی داشت، هر سه ۲۱ کمتر. ساخت کامل و فایل نصب تولید نشد؛ نتیجهٔ اجرای تازه هنوز در دست نیست.
### ۲۰۲۶-۱۲-۰۹ | وب: بازگشت از منبع به همان تصمیم جلسه

- از تب منبع می‌توان به همان تصمیم برگشت؛ بخش تصمیم‌ها باز می‌شود و فوکوس به دکمهٔ منبع همان تصمیم می‌رسد. پس از تغییر خلاصهٔ ذخیره‌شده، میان‌بر قبلی دیگر نشان داده نمی‌شود. مسیر بازگشت اقدام‌ها دست‌نخورده است.
- آزمون رندر بازگشت، فوکوس، تغییر خلاصه و عدم ذخیرهٔ سند یا درخواست مدل تازه را می‌سنجد. آزمون حساب یا مدل زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | وب: جست‌وجوی فارسی ستون مقصد رول‌آپ

- یافتن ستون مقصد رول‌آپ با شکل‌های فارسی و عربی «ک/ی» و رقم‌های فارسی/عربی ممکن است. نام و شناسهٔ ستون عوض نمی‌شوند. جای آیکن جست‌وجو در رابط راست‌چین با جهت متن هماهنگ شده است.
- تطبیق نمونهٔ «پكيج ١٢» با «پکیج ۱۲» و رفتار انگلیسی با تابع واقعی بررسی شد. آزمون رندر انتخاب ستون اضافه شد؛ این پرونده در فهرست صریح CI فعلی نیست. دسترسی، محاسبه و رفتار رول‌آپ تودرتو تغییر نکردند.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای بررسی منبع و کپی یک تصمیم

- راهنمای فارسی توضیح می‌دهد اگر تصمیم به متن همان جلسه ارجاع دارد چطور منبع را ببینید و اگر فقط یک تصمیم لازم دارید چطور متن همان مورد را کپی کنید. این راهنما وجود دکمه‌ها را در هر نسخه تضمین نمی‌کند.
- رفتار شاخهٔ توسعه در [آزمون منبع تصمیم](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48283603164) و [آزمون کپی یک تصمیم](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48278229551) تأیید شد. آزمون سایت متن و دسترسی راهنما را می‌سنجد؛ فایل و سایت زنده دست‌نخورده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: توضیح فارسی اختلال‌های سرور

- برای پاسخ‌های ۵۰۰، ۵۰۲ و ۵۰۴ خلاصهٔ فارسی اضافه شده است. کد، دلیل و متن تشخیصی به همان شکل باقی می‌مانند. پیام‌ها انجام موفق عملیات یا تلاش دوباره را القا نمی‌کنند؛ پوستهٔ غیرفارسی تغییر نکرده است.
- آزمون پیام‌های مصنوعی هر سه حالت و خروجی پوستهٔ انگلیسی را می‌سنجد. عملیات سرور، مجوزها و پیام‌های واقعی تولید دست‌نخورده‌اند.
### ۲۰۲۶-۱۲-۰۹ | وب: بررسی منبع هر تصمیم در مرور جلسه

- اگر تصمیم نمایان به یک بند معتبر همین جلسه ارجاع دارد، از کنار آن می‌توان یادداشت‌ها یا رونویسی را باز کرد. اگر چند بند در یک تب ارجاع شده‌اند، فقط تب باز می‌شود. بدون ارجاع معتبر هیچ دکمهٔ منبعی ساخته نمی‌شود.
- آزمون رندر تصمیمِ دارای منبع و بدون منبع، فوکوس تب و بازشدن بند همان جلسه را بررسی می‌کند. تصمیم، سند و تسک ذخیره یا دوباره تولید نمی‌شوند. این تغییر آزمون مدل یا حساب زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | وب: پاک‌شدن مقصد نامعتبر رفتن به زیرگروه

- اگر زیرگروه انتخاب‌شده از نمای برد خارج شود، مقصد پاک می‌شود و با ظاهرشدن دوبارهٔ گروه، انتخاب قبلی برنمی‌گردد. تغییرات زندهٔ برد خودکار فوکوس را جابه‌جا نمی‌کنند.
- آزمون رندر تغییر و بازگشت گروه را با تغییر وضعیت ردیف بررسی می‌کند. ترتیب، کارت‌ها، وضعیت باز و بسته، فیلتر و مجوزها دست‌نخورده‌اند.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای رفتن به زیرگروه برد

- راهنمای فارسی برد توضیح می‌دهد اگر کنترل رفتن به زیرگروه در اپ وب دیده می‌شود چطور به عنوان همان بخش بروید، بدون بازکردن بخش بسته. بازگشت به صفحهٔ کارت‌های اول هم کارت‌ها را جابه‌جا نمی‌کند.
- رفتار شاخهٔ توسعه در [آزمون رفتن به زیرگروه](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48277414602) و [آزمون صفحهٔ اول](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48267049389) بررسی شد. آزمون سایت متن را می‌سنجد؛ ادعای انتشار زنده نشده است.
### ۲۰۲۶-۱۲-۰۹ | کنسول: خواندن وضعیت عنوان در پیوندهای قالب بی‌نام

- اگر عنوان قالب ثبت نشده، توضیح «عنوانی ثبت نشده است» هم به پیوند پیش‌نمایش و هم به پیوند ویرایش همان ردیف وصل می‌شود. هشدار بازشدن برگهٔ جدید باقی می‌ماند. پیوندها، داده و دسترسی تغییر نکرده‌اند.
- آزمون رندر شرح یکتا برای ردیف بی‌نام و حفظ نام ردیف دارای عنوان را می‌سنجد. آزمون حساب واقعی یا انتشار زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی رشته‌ها و شرط‌های دیتابیس

- 21 مورد گزارش تحلیل‌گر در تقویم، فرمول، فرم و نمایش زیرتسک با حذف نشان خامِ بدون اثر در رشته و افزودن آکولاد شرط‌ها اصلاح شد. مقادیر رشته، متن شرط و ترتیب عملیات ثابت ماندند؛ قواعد تحلیل تغییر نکردند.
- اجرای 48268770189 در لینوکس و مک ۵۵۹ و در ویندوز ۶۱۲ پیام اطلاعاتی داشت، هر سه ۲۷ کمتر. فایل نصب تولید نشد؛ نتیجهٔ اجرای تازه در انتظار است.
### ۲۰۲۶-۱۲-۰۹ | وب: کپی یک تصمیم از مرور جلسه

- کنار هر تصمیمِ نمایان می‌توان فقط متن همان تصمیم را کپی کرد، بدون کپی همهٔ فهرست. دکمه نام خواندنی دارد و همان محافظ کلیپ‌بورد را به‌کار می‌برد. متن جلسه، ارجاع‌ها و موارد خارج از پیش‌نمایش وارد کپی نمی‌شوند.
- آزمون رندر کپی یک تصمیم، حفظ فوکوس و عدم تغییر سند یا درخواست مدل تازه را می‌سنجد. حساب یا سرویس زنده آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: رفتن به زیرگروه در بردهای طولانی

- از فهرست زیرگروه‌های قابل‌مشاهده می‌توان یکی را انتخاب کرد و با دکمهٔ «برو به زیرگروه» مستقیم به عنوانش رسید. انتخاب در فهرست به‌تنهایی فوکوس را جابه‌جا نمی‌کند. اگر گروه بسته است، بسته می‌ماند.
- آزمون رندر رفتن به عنوان با صفحه‌کلید، بسته‌ماندن بخش، و عدم بازشدن ردیف را می‌سنجد. چینش، انتخاب گروهی، فیلتر و داده تغییر نمی‌کنند؛ آزمون حساب یا اسکرول واقعی مرورگر نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای کپی فهرست تصمیم‌های جلسه

- راهنمای فارسی قابل‌جست‌وجو تفاوت فهرست تصمیم‌های نمایان با چک‌لیست اقدام و رونویسی جلسه را نشان می‌دهد. دکمه فقط وقتی در اپ وب وجود دارد پیشنهاد شده؛ از آن تسک ساخته نمی‌شود و فایل قالب تغییر نکرده است.
- رفتار شاخهٔ توسعه در [آزمون وب](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48273102131) پشتیبانی شده است. آزمون سایت مسیر راهنما و لینک دانلود را می‌سنجد؛ ادعای انتشار زنده نشده است.
### ۲۰۲۶-۱۲-۰۹ | کنسول: توضیح فارسی ساخت و کپی پیوند دعوت

- کنار کادر خواندنی پیوند دعوت نوشته شد که پیوند پس از ساخت اینجا ظاهر می‌شود و کپی به‌تنهایی پیامی نمی‌فرستد. این توضیح به همان کادر وصل است؛ ساخت پیوند، کپی، مسیر و مجوزها تغییر نکرده‌اند.
- آزمون رندر کادر خواندنی و توضیح یکتا را بررسی می‌کند. دعوت واقعی ارسال نشده و چیزی منتشر نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: کپی تصمیم‌های جلسه به‌صورت فهرست مارک‌داون

- کنار کپی متن معمولی، تصمیم‌های نمایان را می‌توان با کلیک کاربر به‌صورت فهرست مارک‌داون ساده کپی کرد. متن به‌عنوان برچسب ساده پردازش می‌شود؛ ارجاع، متن جلسه و موارد خارج از پیش‌نمایش وارد کپی نمی‌شوند.
- آزمون رندر صرفاً کپی تصمیم‌ها و عدم ذخیرهٔ سند، ساخت تسک یا درخواست مدل تازه را می‌سنجد. حساب یا سرویس زنده آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: فرق برد جمع‌شده با برد خالی

- اگر همهٔ زیرگروه‌های قابل‌مشاهده بسته باشند، برد توضیح می‌دهد که برای دیدن کارت‌ها یک زیرگروه را باز کنید. پیام پس از بازشدن ناپدید می‌شود و به فناوری کمکی اعلام می‌شود. در برد بدون زیرگروه پیام اشتباه نمایش داده نمی‌شود.
- آزمون رندر بستن و بازکردن، حفظ شمار کارت‌های ستون و عدم رندر کارت بسته را بررسی می‌کند. ترتیب، تعداد کارهای ذخیره‌شده و دسترسی تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: اصلاح آزمون ناوبری راهنمای پروژه

- آزمون قدیمی با افزودن بخش شمار کارت‌های برد هنوز چهار پیوند انتظار داشت. اکنون هر پنج مقصد و حرکت واقعی به بخش تازه را بررسی می‌کند؛ بررسی اسپرینت و هزینه‌ها باقی مانده‌اند.
- اجرای 48265810877 راهنمای جدید از جست‌وجو را پاس کرد ولی آزمون قدیمی ناوبری را رد کرد. این کامیت فقط آزمون و مستندات را اصلاح می‌کند؛ قیمت‌ها، پرداخت و سایت زنده دست‌نخورده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: یکسان‌سازی نام فرم افزودن ارائه‌دهنده

- متن منوی مدیریت و راهنمای فهرست خالی، عنوان همان فرم فارسی «افزودن ارائه‌دهندهٔ ورود یکپارچه» را نشان می‌دهند. این دکمه یک ارائه‌دهنده اضافه می‌کند؛ ورود یکپارچه را خودکار فعال نمی‌کند.
- آزمون رندر نام منو و راهنمای فهرست را می‌سنجد. مسیر، مقادیر فرم، اجازهٔ دسترسی و رفتار ورود عوض نشده‌اند؛ چیزی منتشر نشده است.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی ویرگول‌های پایانی ویرایشگر و ناوبری

- 27 مورد گزارش «ویرگول پایانی» در سند، تاریخچه، ناوبری و سطل زباله اصلاح شد. جز افزودن ویرگول‌های خواسته‌شده، توکن دیگری تغییر نکرده؛ رفتار و تنظیمات تحلیل‌گر دست‌نخورده‌اند.
- اجرای 48259132534 در مک و لینوکس ۵۸۶ و در ویندوز ۶۳۹ پیام اطلاعاتی داشت، هر سه ۲۰ کمتر. فایل نصب تولید نشد؛ نتیجهٔ اجرای تازه هنوز در دست نیست.
### ۲۰۲۶-۱۲-۰۹ | وب: بازگشت فوکوس بعد از رد شدن ذخیرهٔ پیش‌نمایش هوش مصنوعی

- اگر منبع یا مقصد تغییر کرده و پیشنهاد دیگر قابل اعمال نیست، پیش‌نمایش کنار گذاشته می‌شود و فوکوس دکمهٔ اعمال به عنوان مرور ستون‌ها برمی‌گردد؛ اگر کاربر در این فاصله فوکوس را جابه‌جا کرده باشد، همان‌جا می‌ماند.
- آزمون رندر تغییر جداگانهٔ منبع و مقصد، بازگشت فوکوس و نبود ذخیره یا اجرای دوباره را می‌سنجد. قواعد ذخیره، درخواست مدل و سرویس زنده تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | وب: بازگشت به اولین صفحهٔ کارت‌های زیرگروه

- پس از دیدن کارت بیشتر، «برگشت به کارت‌های صفحهٔ اول» تعداد کارت‌های نمایان را به حد نخست برمی‌گرداند و به ابتدای عمودی برد می‌رود. فوکوس صفحه‌کلید روی همان ناحیه می‌ماند؛ هنگام انتخاب گروهی این کنترل غیرفعال است.
- آزمون رندر بازگشت از ۵۱ به ۵۰، حفظ شمار یکتای ستون و فوکوس را می‌سنجد. چینش، اطلاعات، کارت‌های بسته یا مجوز تغییر نمی‌کنند؛ آزمون حساب یا مرورگر زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای شمار کارت‌های برد زیرگروه‌ها

- راهنمای فارسی قابل‌جست‌وجو مثال «۵۰ از ۵۱» را توضیح می‌دهد. شمار کارت‌های نمایان زیرگروه‌های باز با تعداد کارهای یکتای ستون فرق دارد؛ نمایش بیشتر داده‌ای جابه‌جا نمی‌کند.
- رفتار شاخهٔ توسعه در [آزمون وب](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48262236198) بررسی شد. آزمون سایت رسیدن از جست‌وجو به راهنمای موبایل را می‌سنجد؛ ادعای انتشار زنده، تغییر فایل یا خرید نشده است.
### ۲۰۲۶-۱۲-۰۹ | کنسول: توضیح دامنهٔ جست‌وجوی ایمیل کاربران

- راهنمای فارسی کنار ورودی خوانده می‌شود و توضیح می‌دهد که فقط ایمیل‌های همین فهرست جست‌وجو می‌شوند. برای دیدن حساب بدون ایمیل دوباره می‌توان جست‌وجو را پاک کرد. منطق جست‌وجو، محدودهٔ داده، مسیر و مجوز تغییر نکردند.
- آزمون رندر پیوند توضیح به ورودی و نبود آن در فهرست خالی را می‌سنجد؛ حساب واقعی یا انتشار زنده آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: شمار نتیجه‌های جست‌وجوی نام ستون برای هوش مصنوعی

- در مرور ستون‌های خلاصه و ترجمه، تعداد نتیجهٔ جست‌وجوی نام یا پیام «نتیجه پیدا نشد» کنار شمار انتخاب‌ها نمایش داده می‌شود. با پاک‌کردن عبارت، فقط شمار انتخاب‌ها باقی می‌ماند. مقدار سلول‌ها برای شمارش خوانده یا ارسال نمی‌شود.
- آزمون رندر هر دو مسیر، یک نتیجه، نتیجهٔ خالی، پاک‌کردن جست‌وجو و حفظ انتخاب‌ها را پوشش می‌دهد. اجرای خودکار، ذخیرهٔ سلول و سرویس زنده تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | وب: شمار کارت‌های نمایش‌داده‌شده در برد زیرگروه‌ها

- برای بخش‌های بازِ بیش از یک صفحه، تعداد کارت‌های نمایش‌داده‌شده در برابر تعداد قابل‌نمایش آمده است و بعد از «نمایش بیشتر» به‌روز می‌شود. کارت تکراری در دو جایگاه دو بار شمرده می‌شود؛ شمار مستقل ردیف‌های یکتای ستون تغییر نکرده است.
- آزمون رندر ۵۰ از ۵۱ و سپس ۵۱ از ۵۱ و حفظ فوکوس را بررسی می‌کند. اندازهٔ صفحه، فیلتر، دامنه، دسترسی و داده تغییر نمی‌کنند؛ آزمون حساب زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: حفظ فوکوس هنگام تلاش دوبارهٔ پیش‌نمایش قالب

- اگر دکمهٔ «تلاش دوباره» فوکوس داشته باشد، پیش از ناپدیدشدن آن فوکوس به عنوان همان پیش‌نمایش برمی‌گردد. پیش‌نمایش باز می‌ماند؛ فوکوس کاربری که جای دیگری است جابه‌جا نمی‌شود و فایل دانلود مستقل است.
- آزمون مرورگر پاسخ ۴۰۴ و بازیابی فایل واقعی، باز ماندن بخش و فوکوس را بررسی می‌کند. مسیر دانلود، محتوا و انتشار زنده تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: راهنمای فارسی برای فهرست خالی کاربران و ورود یکپارچه

- اگر فهرست واقعاً خالی باشد، زیر پیام خالی راه رسیدن به فرم موجود در منوی مدیریت نشان داده می‌شود. هیچ دکمه، درخواست، مجوز یا تغییر خودکاری اضافه نشده است.
- آزمون رندر متن فارسی را برای فهرست خالی و نبود راهنما در فهرست پُر بررسی می‌کند. مسیرهای کنسول و پنل عادی دست‌نخورده‌اند؛ حساب واقعی و انتشار زنده آزموده نشده‌اند.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی شرط‌های چندخطی رسانه و ویرایشگر

- 20 مورد گزارش تحلیل‌گر Flutter در ویرایش تصویر، ویدیو، لینک، فرمول درون‌خطی و ویرایشگر با آکولاد صریح اصلاح شدند. شروط، ترتیب عملیات، رفتار و قواعد تحلیل ثابت‌اند.
- اجرای 48250369791 در مک و لینوکس ۶۰۶ پیام اطلاعاتی و در ویندوز ۶۵۹ داشت؛ ساخت کامل و فایل نصب تولید نشد. نتیجهٔ اجرای تازه هنوز در دست نیست.
### ۲۰۲۶-۱۲-۰۹ | وب: پاک‌کردن جست‌وجوی ستون بدون تغییر انتخاب‌ها

- دکمهٔ فارسی «پاک‌کردن جست‌وجوی ستون» فقط نام جست‌وجوشده را پاک می‌کند و فوکوس را به همان ورودی برمی‌گرداند. ستون‌های انتخاب‌شده می‌مانند؛ دکمه از «پاک‌کردن انتخاب ستون‌ها» جداست و هنگام پردازش غیرفعال است.
- آزمون رندر هر دو مسیر خلاصه و ترجمه، حفظ انتخاب پنهان، رفتار Escape و نبود درخواست مدل یا ذخیرهٔ سلول را پوشش می‌دهد. [Autofill دوره‌ای](https://www.notion.com/help/autofill) یا سرویس زنده فعال نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: دسترسی صفحه‌کلید به ناحیهٔ زیرگروه‌های برد

- ناحیهٔ قابل‌پیمایش کارت‌ها به مسیر Tab اضافه شد و نام فارسی «برد زیرگروه‌ها» و نشانگر فوکوس دارد. کاربر می‌تواند ابتدا خود ناحیه را انتخاب کند و بعد به کارت‌ها برود؛ اسکرول بومی مرورگر جایگزین نشده است.
- آزمون رندر نام، ترتیب‌پذیری Tab و دریافت فوکوس را می‌سنجد؛ هندسهٔ اسکرول RTL در مرورگر واقعی یا حساب زنده تأیید نشده است. منطق انتخاب و اندازهٔ صفحه‌بندی تغییر نکرده‌اند. [مرجع برد Notion](https://www.notion.com/help/boards).
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: شمار قالب‌های رایگان در هر گروه

- کنار نام گروه‌ها، تعداد قالب واقعی با رقم فارسی نمایش داده می‌شود. شمارش و کارت‌ها از همان فهرست می‌آیند؛ فاکتورِ دو‌فایلی یک قالب است، نه دو قالب. نام‌ها، فایل‌ها و مسیرهای دانلود تغییر نکرده‌اند.
- آزمون موبایل سه قالب و چهار دانلود موجود در گروه هزینه را از هم تفکیک می‌کند. این بخش رایگان است و خرید، اشتراک یا انتشار زنده اضافه نشده است.
### ۲۰۲۶-۱۲-۰۹ | کنسول: توضیح فارسی نوع ارائه‌دهندهٔ ورود یکپارچه

- فرم افزودن ارائه‌دهنده روشن می‌کند که تنها گزینهٔ این فرم SAML است. توضیح از طریق همان کنترل قابل شنیدن است و نام فنی در متن راست‌چین جهت مستقل دارد. مقدار ارسال‌شده، نام فیلد، مسیر و رفتار ورود یکپارچه تغییر نکرده‌اند.
- آزمون Askama متن، اتصال توضیح و حفظ مقدار فنی را بررسی می‌کند. این تغییر آزمون ورود یکپارچهٔ واقعی یا انتشار زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | وب: اعلام بی‌اثر بودن دکمه‌های انتخاب ستون برای هوش مصنوعی

- اگر هیچ نام ستونی با جست‌وجو مطابقت نداشته باشد یا انتخابی برای پاک‌کردن نمانده باشد، همان دکمه وضعیت غیرفعال را اعلام می‌کند بدون اینکه فوکوس از آن بپرد. جست‌وجوی بدون نتیجه، انتخاب‌های بیرون از نتیجه را پاک نمی‌کند.
- آزمون رندر هر دو مسیر خلاصه و ترجمه را بررسی می‌کند. انتخاب یا پاک‌کردن درخواست مدل نمی‌فرستد و مقدار سلول را تغییر نمی‌دهد. این مسیر اجرای دستی است، نه [Autofill](https://www.notion.com/help/autofill) زمان‌بندی‌شده یا آزمون سرویس زنده.
### ۲۰۲۶-۱۲-۰۹ | وب: پیوند کنترل زیرگروه برد به کارت‌های همان بخش

- دکمهٔ باز و بسته کردن هر زیرگروه مقصد همان بخش را به فناوری کمکی اعلام می‌کند. در حالت بسته، مقصد پنهان می‌ماند اما کارت‌ها رندر نمی‌شوند؛ نام‌های دوزبانه و شمار کارت‌ها جدا و بر اساس زبان رابط نمایش داده می‌شوند.
- آزمون رندر برد باز و بسته بودن مقصد، حفظ فوکوس و شمار ستون‌ها را می‌سنجد. انتخاب، ترتیب، دسترسی و دادهٔ برد تغییر نمی‌کنند؛ آزمون حساب زنده یا صفحه‌خوان واقعی نیست. [مرجع نمای برد Notion](https://www.notion.com/help/boards).
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای شمارش نتیجهٔ جست‌وجوی اسپرینت

- راهنمای فارسی قابل‌جست‌وجو فرق جست‌وجوی نام دوره و فیلتر تسک را روشن می‌کند: تعداد به همین نما محدود است، بک‌لاگ در نتیجهٔ جست‌وجو نمی‌آید و بازنشانی دامنه و فیلترهای جدول را نگه می‌دارد. مسیر اپ در [آزمون شاخهٔ توسعه](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48249281660) بررسی شد؛ وجود قابلیت در نسخهٔ زنده ادعا نشده است.
- آزمون موبایل از راهنما به بخش مربوط می‌رسد و قیدهای شمارش را بررسی می‌کند. فایل‌ها، قیمت و مسیرهای موجود تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: نام فارسی برای محتوای پنل مدیریت

- ناحیهٔ اصلی کنسول با برچسب فارسی «محتوای کنسول مدیریت» از منو و سربرگ متمایز شد. همین ناحیه مقصد لینک پرش و ناوبری پویا می‌ماند؛ شناسه، ترتیب فوکوس و پنل عادی دست‌نخورده‌اند.
- آزمون رندر اتصال همان لینک پرش به ناحیهٔ نام‌دار را بررسی می‌کند. این تغییر آزمون صفحه‌خوان واقعی یا انتشار زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی شرط‌های ناوبری فضای کاری

- 15 محل گزارش تحلیل‌گر Flutter در تاریخچه، تب‌ها، کتابخانه و پیمایش با صفحه‌کلید آکولاد صریح گرفتند. متن شرط‌ها و ترتیب عملیات ثابت است؛ قواعد تحلیل، مجوزها و منطق تغییر نکردند.
- اجرای 48246313761 تا این بررسی ۶۲۱ پیام اطلاعاتی در لینوکس و ۶۷۴ در ویندوز داشت و بدون خروجی نصب بود؛ مک هنوز در حال اجرا بود. آزمون و ساخت کامل این کامیت هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: اعلام تکمیل انتخاب اقدام‌های جلسه

- دکمهٔ «انتخاب همهٔ اقدام‌های نشان‌داده‌شده» پس از انتخاب کامل وضعیت غیرفعال را به فناوری کمکی اعلام می‌کند، اما فوکوس صفحه‌کلید را نگه می‌دارد. پاک‌کردن انتخاب همان دکمه را دوباره فعال می‌کند و فوکوس را به آن برمی‌گرداند.
- آزمون رندر وضعیت دکمه، کلیک دوباره و حفظ فوکوس را پوشش می‌دهد. دادهٔ جلسه، تسک، کلیپ‌بورد و درخواست مدل در این تعامل تغییر نمی‌کنند. این بهبود مرور اقدام‌های [Notetaker](https://www.notion.com/releases) است، نه تأیید سرویس زنده یا صفحه‌خوان واقعی.
### ۲۰۲۶-۱۲-۰۹ | وب: نگه‌داشتن کنترل ترتیب اسپرینت در نمای تک‌نتیجه

- اگر فیلتر دیتابیس تعداد اسپرینت‌های همین دامنه را به یک برساند، انتخاب ترتیب فعال همچنان قابل تغییر است و فوکوس از کنترل نمی‌پرد. برگشت به ترتیب پیش‌فرض فوکوس را به جست‌وجوی اسپرینت می‌برد. ترتیب تسک‌ها، دامنه و داده تغییر نمی‌کنند.
- آزمون رندر تغییر نمای دیتابیس از دو اسپرینت به یک، فوکوس صفحه‌کلید، انتخاب فعال و حضور بک‌لاگ را بررسی می‌کند. نتیجهٔ اجرای دقیق CI جداگانه بررسی می‌شود؛ تطابق کامل با [اسپرینت Notion](https://www.notion.com/help/sprints) یا انتشار زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | کنسول: سربرگ فارسی قابل‌شناسایی

- سربرگ کنسول مدیریت به‌عنوان ناحیهٔ مستقل و به نام عنوان فارسی صفحه مشخص شد. ترتیب فوکوس، لینک پرش، مسیر پنل کاربری و خروج، CSS و صفحهٔ کاربران عادی تغییر نکردند.
- آزمون Askama سربرگ نام‌دار، شناسهٔ یکتا و نبود آن در پنل عادی را بررسی می‌کند. این آزمون، اجرای صفحه‌خوان یا سرویس زنده نیست.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی شرط‌های چندخطی سند و ویرایشگر

- 30 مورد گزارش تحلیل‌گر Flutter در Wiki، پیوندهای برگشتی و ویرایشگر با آکولاد صریح اصلاح شدند. متن شرط‌ها و ترتیب عملیات ثابت‌اند؛ قواعد تحلیل تغییر نکرده‌اند.
- اجرای 48238292742 با ۶۵۱ پیام لینوکس/مک و ۷۰۴ ویندوز پیش از آزمون‌ها متوقف شد. نتیجهٔ اجرای تازه و ساخت فایل نصب هنوز در دست نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای بازگشت از منبع اقدام جلسه

- راهنمای فارسی منبع اقدام توضیح می‌دهد اگر دکمهٔ بازگشت در نسخهٔ وب دیده می‌شود چطور به همان اقدام برگردید و در صورت تغییر خلاصه چه کنید. رفتار پایه در [تست شاخهٔ توسعه](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48234110805) تأیید شده است؛ متن ادعای انتشار زنده یا ساخت تسک ندارد.
- جست‌وجوی موبایل «بازگشت اقدام» همان بخش را باز می‌کند؛ فایل CSV، اپ و مسیرها تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | وب: کنارگذاشتن مسیر بازگشت پس از تغییر خلاصهٔ جلسه

- اگر خلاصهٔ ذخیره‌شده هنگام مرور منبع عوض شود، ارجاع محلیِ بازگشت به اقدام قدیمی پاک می‌شود و با برابر شدن دوبارهٔ محتوا خودکار برنمی‌گردد. انتخاب پیشین، سند، منبع و فوکوس تب بدون کلیک کاربر تغییر داده نمی‌شوند.
- آزمون رندر تغییر خلاصه از داخل تب رونویسی، حذف میان‌بر و نمایش اقدام تازه بدون انتخاب قدیمی یا درخواست مدل را می‌سنجد.
### ۲۰۲۶-۱۲-۰۹ | کنسول: خواندن کاربرد ابزارها هنگام فوکوس روی پیوند

- پیوند ابزارهای pgAdmin و MinIO حالا به توضیح فارسی همان کارت و یادآوری وابستگی به دسترسی و وضعیت سرویس وصل است. نام، مسیر و دسترسی ابزارها تغییر نکردند و هیچ ابزار زنده‌ای باز نشده است.
- آزمون Askama متن پیوند و ارتباط توضیح را می‌سنجد؛ این بررسی HTML است، نه آزمون واقعی صفحه‌خوان یا سرویس.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی شرط‌های چندخطی دیتابیس

- 29 مورد گزارش مستند تحلیل‌گر Flutter در تنظیمات دیتابیس، فرم‌ها، فرمول، نظر و چیدمان ردیف با آکولاد صریح اصلاح شدند. متن شرط‌ها، ترتیب، عملیات و کنترل دسترسی ثابت‌اند؛ قواعد تحلیل تغییر نکرده‌اند.
- اجرای 48230937990 با ۶۸۰ پیام لینوکس/مک و ۷۳۳ ویندوز پیش از آزمون‌ها متوقف شد. نتیجهٔ اجرای تازه و ساخت فایل نصب هنوز در دست نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: راهنمای زبان مقصد ترجمه و اجرای مستقیم

- راهنمای فارسی قابل جست‌وجو توضیح می‌دهد اگر زبان مقصد در پنجره دیده می‌شود، چه زمانی باید بازبینی را باز کرد و چرا اجرای مستقیم با بازبینی و تأیید فرق دارد. توضیح از [رفتار تأییدشدهٔ شاخهٔ توسعه](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48215194283) گرفته شده و مشروط به وجود کنترل در نسخهٔ کاربر است؛ ادعای فعال بودن سرویس یا انتشار تازه ندارد.
- تست Cypress موبایل از عبارت زبان مقصد ترجمه به همان راهنما می‌رسد و مرز ارسال/بازبینی را بررسی می‌کند. اپ وب و دامنهٔ زنده تغییری نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | وب: بازگشت از منبع به همان اقدام جلسه

- پس از بازکردن منبع یک اقدام، دکمهٔ بازگشت خلاصه و بخش اقدام‌ها را دوباره باز می‌کند و فوکوس را به همان چک‌باکس می‌برد؛ انتخاب‌ها حفظ می‌شوند. اگر خلاصه عوض شده باشد، مسیر بازگشت قبلی دیگر نشان داده نمی‌شود. این جابه‌جایی محلی است و ذخیرهٔ سند، کپی یا درخواست مدل ندارد.
- آزمون رندر برای همان پاراگراف ساختگی، فوکوس پس از بازگشت و باقی‌ماندن انتخاب، بدون نوشتن سند، افزوده شد. [مرجع عرضهٔ Notion Notetaker](https://www.notion.com/releases)؛ سرویس زنده یا حساب استفاده نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: اصلاح نمونهٔ آزمون بازنشانی فهرست اسپرینت

- اجرای 48229540088 نشان داد عبارت «پکیج ۲» طبق جست‌وجوی جزئیِ موجود هم «پکیج ۲» و هم «پکیج ۱۲» را می‌یابد. آزمون حالا این رفتار را حفظ می‌کند و بازنشانی را بعد از عبارت یکتای «پکیج ۱۲» می‌سنجد. منطق جست‌وجو، فیلتر و محصول تغییر نکرده است.
### ۲۰۲۶-۱۲-۰۹ | کنسول: نام مستقل فارسی برای جدول قالب‌ها

- جدول غیرخالی قالب‌ها عنوان «فهرست قالب‌ها» دارد و ناحیهٔ قابل پیمایش همان عنوان را می‌خواند، نه عنوان تکراری کل صفحه. نمای خالی همچنان بدون جدول است؛ پیوندها، داده‌ها و رفتار پیمایش تغییر نکردند.
- آزمون Askama در حالت داده‌دار، عنوان یکتا و ارتباط ناحیه با جدول را بررسی می‌کند. پنل زنده منتشر یا آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: شمار نتیجه‌های جست‌وجوی نام اسپرینت

- مشابه [وب تأییدشده](https://github.com/sepehrsariaslani/AppFlowy/actions/runs/48222152181)، در جست‌وجوی نام اسپرینت، شمار اسپرینت‌های یکتا و تسک‌های مطابق از همان ردیف‌های فیلترشده محاسبه و با رقم محلی نمایش داده می‌شود. بک‌لاگ و ردیف پنهان وارد نتیجه نمی‌شوند؛ حالت خالی و سایر فیلترها و داده تغییری ندارند.
- آزمون هدفمند sprint_visible_review_test.dart یک اسپرینت با دو تسک مطابق، بک‌لاگ نامنطبق و نتیجهٔ خالی را پوشش می‌دهد. نصب‌کننده یا اجرای روی دستگاه تأیید نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: بازنشانی جست‌وجو و ترتیب فهرست اسپرینت‌ها

- بازنشانیِ فهرست، جست‌وجوی نام و ترتیب اسپرینت را با یک دکمه به حالت پیش‌فرض برمی‌گرداند. حالت مرور (مثل برنامه‌ریزی‌شده)، داده، و تنظیمات مرور داخل اسپرینت تغییری نمی‌کنند؛ تمرکز به جست‌وجو بازمی‌گردد. [مرجع Sprint board](https://www.notion.com/help/sprints).
- آزمون GridSprintOverview.test.tsx حالت برنامه‌ریزی‌شده با دو اسپرینت، جست‌وجو، ترتیب، بازنشانی و باقی‌ماندن فاز را بررسی می‌کند. حساب زنده آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: پیوند به بخش‌های مقالهٔ راهنما

- مقاله‌های راهنمای چندبخشی منوی فارسی «در این مقاله» دارند؛ پیوندهای بومی به همان شناسه‌های قبلی می‌روند و مقصد قابل فوکوس است. مقالهٔ تک‌بخشی منوی اضافی نمی‌گیرد و پیوند صفحهٔ قبل/بعد، محتوا و دامنه تغییر نکرده‌اند. مرجع تعامل [فهرست مطالب Notion](https://www.notion.com/help/columns-headings-and-dividers#table-of-contents).
- Cypress موبایل در مسیر موقت، سه عنوان واقعی، پرش و فوکوس را و نبود منوی اضافی در مقالهٔ شروع را بررسی می‌کند. دامنهٔ زنده منتشر یا آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: اعلام درست وضعیت انتظار کپی جلسه

- اجرای 48222913070 نشان داد دکمهٔ مشترک `aria-disabled` و `aria-busy` دریافتی را بازنویسی می‌کند. کنترل‌های کپی جلسه حالا این ویژگی‌ها را روی دکمهٔ بومی می‌گذارند تا انتظار بدون از دست‌رفتن فوکوس اعلام شود. قفل کلیپ‌بورد و آزمون قبلی دست‌نخورده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: زمان ایجاد ثبت‌نشده در فهرست کاربران

- سلول زمان ایجادِ خالی یا صرفاً فاصله، مانند جزئیات همان کاربر پیام فارسی دارد. برای مقدار خالی عنصر time ساخته نمی‌شود؛ تبدیل جلالی و ISO زمان معتبر و مسیر عملیات ردیف حفظ شده‌اند. منطق مرتب‌سازی و جست‌وجو تغییر نکرده است.
- آزمون Askama با دو کاربر ساختگی زمان خالی، زمان معتبر و مسیر عملیات را بررسی می‌کند. سرویس زنده یا دادهٔ کاربر تغییری نکرده است.
### ۲۰۲۶-۱۲-۰۹ | وب: جلوگیری از هم‌پوشانی کپی اقدام‌ها و تصمیم‌های جلسه

- تا زمانی که کپی متن یا چک‌لیست در انتظار مرورگر است، دکمه‌های کپی همان مرور جلسه درخواست دیگری صف نمی‌کنند و وضعیت انتظار برای ابزار کمکی اعلام می‌شود. انتخاب و فوکوس تغییر نمی‌کنند و فقط بعد از پایان کار می‌توان صریحاً دوباره کپی کرد. متن انتخاب و قالب همچنان همان مورد درخواست کاربر است؛ سند و سرویس مدل تغییر نمی‌کنند.
- آزمون رندر با کلیپ‌بورد ساختگی، کلیک متن در حین انتظار Markdown و امکان کپی دستی بعد از پایان را می‌سنجد. [مرجع عرضهٔ Notion Notetaker](https://www.notion.com/releases) برای مرور اقدام‌های جلسه؛ گردش کپی، ویژگی هم‌بافت است.
### ۲۰۲۶-۱۲-۰۹ | وب: شمار نتیجه‌های جست‌وجوی نام اسپرینت

- جست‌وجوی نام، شمار اسپرینت‌های منطبق و تسک‌های همان اسپرینت‌ها در نمای فیلترشدهٔ فعلی را گزارش می‌کند؛ شمار ثابت دکمه‌های حالت را تغییر نمی‌دهد. بک‌لاگ یا اسپرینت پنهان به نتیجه اضافه نمی‌شود. نتیجهٔ خالی همان پیام قبلی را دارد و هیچ خواندن اضافه یا تغییر داده انجام نمی‌شود. [مرجع Sprint board](https://www.notion.com/help/sprints).
- آزمون GridSprintOverview.test.tsx شمار محلی، نام تایپ‌شده با حروف عربی، حذف اعلان پس از پاک‌کردن و نتیجهٔ خالی را پوشش می‌دهد؛ حساب زنده آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: جست‌وجوی سازگار با حروف فارسی و عربی در راهنما

- جست‌وجوی راهنما از همان یکسان‌سازی فارسی بخش کمک استفاده می‌کند. «پيمايش با نوار كناری» مقالهٔ «پیمایش با نوار کناری» را می‌یابد؛ پاک‌کردن با Escape یا دکمه، فوکوس را در ورودی نگه می‌دارد. مسیر و محتوای مقاله‌ها یا ارسال داده تغییر نکردند. [مرجع بخش کمک Notion](https://www.notion.com/help).
- آزمون Cypress در قالب واقعیِ فهرست راهنما در مسیر موقت، نتیجه، حالت خالی و فوکوس را بررسی می‌کند. دامنهٔ زنده منتشر یا آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی تحلیل‌گر فرمول و عملیات دیتابیس

- ۱۴ الگوی فقط‌خواندنیِ switch در مقایسه/گروه‌بندی فرمول با `final` صریح و ۷ شرط چندخطی Rollup، وابستگی و عملیات گروهی با آکولاد مشخص شدند. شرط‌ها، ترتیب‌ اجرا، خروجی و کنترل دسترسی تغییر نکرده‌اند.
- اجرای پیشین Flutter-CI 48207393014 پیش از تست‌ها در شرط تحلیل‌گر متوقف شد. نتیجهٔ اجرای تازه و فایل نصب هنوز در دست نیست.
### ۲۰۲۶-۱۲-۰۹ | کنسول: زمان‌های ناموجود ارائه‌دهندهٔ ورود یکپارچه

- زمان ایجاد خالی در فهرست و زمان ایجاد/به‌روزرسانی خالی در جزئیات توضیح فارسی دارند و عنصر زمان خالی نمی‌سازند. مقدار ثبت‌شدهٔ ISO و تبدیل جلالی، شناسه‌ها و عملیات بدون تغییرند.
- آزمون Askama با ارائه‌دهندهٔ ساختگی، رندر فهرست و جزئیات و حفظ تاریخ معتبر را می‌سنجد؛ به کنسول زنده دسترسی یا استقرار داده نشد.
### ۲۰۲۶-۱۲-۰۹ | وب: نمایش زبان مقصد پیش از ارسال ترجمه

- پنجرهٔ بازبینی ورودی‌ها و پیش‌نمایش، زبان مقصد را فارسی یا انگلیسی نشان می‌دهد. اگر زبان ستون پس از بازکردن پنجره تغییر کند، اجرای آن مرور چیزی نمی‌فرستد؛ با بازبینی تازه زبان جدید دیده می‌شود. مسیر مستقیم و قرارداد سرویس بدون تغییرند.
- آزمون AITextCellActions.test.tsx نمایش انگلیسی، جلوگیری از ارسال هنگام تغییر به فرانسوی و بازگشایی پنجره را با دادهٔ ساختگی می‌سنجد. [مرجع Notion Autofill](https://www.notion.com/help/autofill)؛ اجرای خودکار، حساب و سرویس زنده آزموده نشده‌اند.
### ۲۰۲۶-۱۲-۰۹ | وب: نگه‌داشتن زیرگروه‌های بسته هنگام بازگشت به برد

- رفتن به برد معمولی برای دیدن محاسبات و برگشتن، زیرگروه‌هایی را که کاربر بسته بود دوباره باز نمی‌کند. حالت فقط در همان نمای باز نگه داشته می‌شود؛ تغییر نما یا بارگذاری دوباره آن را برمی‌گرداند. انتخاب گروهی، صفحه‌بندی و داده‌ها تغییر نکردند. مرجع تعامل زیرگروه: [راهنمای برد Notion](https://www.notion.com/help/boards#add-or-change-sub-groups).
- آزمون رندر، زیرگروه بسته و باز را پس از رفت‌وبرگشت، شمار ستون و بازکردن دوباره می‌سنجد؛ مرورگر و حساب زنده بررسی نشده‌اند.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: رندر هر دو قالب راهنما در مسیر موقت CI

- اجرای 48208977741 در دامنهٔ HTTP عمومی از داخل حل‌گر Cypress به اتصال HTTPS محلی هدایت شد. آزمون حالا هر دو قالب واقعی را در مسیر موقت و از قبل موجود CI رندر می‌کند، با همان پوسته و لینک پرش. آزمون مستقلِ ریدایرکت ۳۰۸ بدون دنبال‌کردن حفظ است؛ بازنویسی دامنهٔ زنده با این تست پوشش داده نمی‌شود.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: آزمون دامنهٔ اسناد روی سرور محلی

- اجرای 48204675511 ریدایرکت ۳۰۸ را پاس کرد اما آزمون مقاله با سرآیند سفارشی هنوز دو main گرفت. Cypress حالا میزبان اسناد را فقط در فرایند تست به loopback می‌فرستد و پیش از شمردن main رندر واقعی مقاله را بررسی می‌کند. مسیر عمومی، ریدایرکت و پیکربندی سرور محصول تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۹ | کنسول: زمان ایجاد و به‌روزرسانی ناموجود در جزئیات کاربر

- زمان ایجاد حساب و آخرین به‌روزرسانی اگر خالی یا صرفاً فاصله باشند، مثل سایر زمان‌های جزئیات کاربر توضیح فارسی دارند و عنصر زمان خالی نمی‌سازند. مقدار واقعی ISO و تبدیل جلالی بدون تغییر است. فرم، دسترسی، داده و مسیرها تغییر نکردند.
- آزمون Askama با کاربر ساختگی تفاوت زمان ناموجود و زمان معتبر را بررسی می‌کند؛ کنسول زنده منتشر یا آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: اصلاح ۲۸ پیام کامای انتهایی

- اجرای 48198941696 در لینوکس و مک اینتل ۷۲۹ و در ویندوز ۷۸۲ پیام سطح info (بدون خطا یا هشدار) داشت و پیش از آزمون‌ها متوقف شد. ۲۸ مورد `require_trailing_commas` در تنظیم گروه و فیلد و پنجرهٔ اتوماسیون محلی دیتابیس با افزودن صرفاً کاما رفع می‌شوند. منطق اجرا، قراردادها و قواعد تحلیل تغییر نکرده‌اند.
- بررسی دقیق تحلیل‌گر و ساخت نصب‌کننده هنوز لازم است؛ اجرای قبلی صفر فایل خروجی داشت.
### ۲۰۲۶-۱۲-۰۹ | وب: رد ترجمهٔ قدیمی پس از تغییر زبان مقصد

- زبان از تنظیم واقعی ستون هنگام شروع خوانده می‌شود. اگر پیش از پاسخ مدل یا اعمال پیش‌نمایش زبان مؤثر عوض شود، ترجمهٔ قبلی ذخیره نمی‌شود و پیام مشخص دارد؛ ارسال خودکار دوباره، تغییر ستون‌ها یا مسیر تازهٔ ارسال اضافه نشده است.
- آزمون AITextCellActions.test.tsx پاسخ معوق مسیر مستقیم، پاسخ معوق پیش‌نمایش و تغییر زبان قبل از اعمال را با پاسخ ساختگی می‌سنجد. [راهنمای Notion](https://www.notion.com/help/autofill) ترجمه را در Basic Autofill دارد؛ این اصلاح هم‌بافت اجرای دستی است. سرویس زنده یا حساب استفاده نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: نگه‌داشتن فوکوس هنگام نمایش کارت‌های بیشتر برد

- اگر دکمهٔ «نمایش بیشتر» فوکوس داشته باشد، فوکوس به نخستین کارت تازه می‌رود (در حالت انتخاب گروهی، به چک‌باکس آن). با نبود کنترل فعال، تمرکز روی خود نمای برد می‌ماند. کارت باز یا انتخاب نمی‌شود و شمار و فیلترها ثابت‌اند. این یک بهبود دسترس‌پذیری هم‌بافت برای [برد زیرگروهی](https://www.notion.com/help/boards#add-or-change-sub-groups) است، نه ادعای رفتار یکسان Notion.
- آزمون رندر برد موجود، کارت ۵۱ و چک‌باکس تازه را پوشش می‌دهد؛ حساب و مرورگر زنده آزموده نشده‌اند.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: اصلاح مسیر آزمون راهنمای فارسی

- اجرای 48200304256 از نشانی بازاریابی `/guide` به دامنهٔ عمومی هدایت شد، نه به قالب محلی. آزمون تازه پاسخ ۳۰۸ را بدون دنبال‌کردن می‌سنجد و مقاله را با سرآیند میزبان اسناد روی سرور محلی بررسی می‌کند. مسیر و بازنویسی محصول تغییر نکرده؛ رندر فهرست محلی در این مسیر عمومی آزموده نمی‌شود.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: یک ناحیهٔ اصلی در فهرست و مقالهٔ راهنما

- فهرست و مقالهٔ راهنمای فارسی زیر main پوسته به بخش نام‌دار تبدیل شدند تا صفحه‌خوان محتوای اصلی تودرتو نبیند. زبان، راست‌چین، عنوان‌ها، مسیرها و بازنویسی دامنه دست‌نخورده‌اند.
- Cypress موبایل تعداد main، عنوان بخش و هدف لینک پرش را روی فهرست و مقاله بررسی می‌کند. دامنهٔ زنده منتشر یا آزموده نشده است.
### ۲۰۲۶-۱۲-۰۹ | کنسول: راهنمای پیمایش لمسی جدول قالب‌ها

- متن فارسی جدول قالب‌ها، مانند کاربران و ورود یکپارچه، هم کشیدن جدول روی موبایل و هم کلیدهای جهت‌نما را توضیح می‌دهد. متن تنها هنگام سرریز نمایش داده و به ناحیه برای صفحه‌خوان متصل می‌شود. هیچ تغییر هندسه، مسیر و داده‌ای ندارد.
- آزمون Chrome موجودِ هر سه جدول اکنون هر دو روش را در متن راهنما بررسی می‌کند. مرورگر حساب زنده و استقرار انجام نشده است.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: پاک‌سازی ۲۰ ویرگول انتهایی در مسیرهای دیتابیس

- ۲۰ نشانهٔ قالب‌بندی مشخص‌شده توسط تحلیل Flutter در فرم گزارش، محاسبه، وابستگی، ویرایش گروهی و پنجرهٔ ورودی هوش مصنوعی اصلاح شد؛ ورودی، شرط، مدل یا تنظیم تحلیل عوض نشده است.
- اجرای 48194607832 روی Linux به ۷۴۹ پیام اطلاعاتی رسید و آزمون‌های پایین‌دست اجرا نشدند. بررسی SHA جدید در CI انجام می‌شود؛ نصب‌کننده هنوز تأیید نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: اصلاح Escape در جست‌وجوی ستون‌های ورودی AI

- آزمون 48193538778 نشان داد پنجره Escape را پیش از ورودی می‌گیرد. وقتی فوکوس در جست‌وجو است، همان کنترل پنجره ابتدا عبارت را پاک می‌کند و باز می‌ماند؛ هنگام ترکیب حروف عبارت حفظ می‌شود. در حالت معمول Escape همچنان پنجره را می‌بندد. انتخاب، ارسال و ذخیره تغییر نکردند.
- آزمون رندر برای هر دو نوع خلاصه و ترجمه، فوکوس، ترکیب حروف، پاک‌کردن و باقی‌ماندن پنجره را پوشش می‌دهد. سرویس زنده یا حساب مشتری دخیل نیست.
### ۲۰۲۶-۱۲-۰۹ | سایت فروش: یک ناحیهٔ محتوای اصلی برای صفحه‌های فارسی

- صفحهٔ اجزای بالادست و پیام خطای فهرست قالب هم‌بافت دیگر در ناحیهٔ main مشترک، main تودرتو ایجاد نمی‌کنند. بخش هرکدام با عنوان فارسی خودش نشانه‌گذاری شده است. پیوندها، نسبت‌دادن AppFlowy و زبان پوسته تغییر نکرده‌اند.
- آزمون Cypress موبایل یک main، عنوان بخش و مسیر قالب‌ها را در صفحهٔ اجزا بررسی می‌کند. مسیر خطای قالب تغییر نشانه‌گذاری دارد ولی در این آزمون به‌طور جداگانه تحریک نشده است؛ انتشار زنده انجام نشد.
### ۲۰۲۶-۱۲-۰۹ | کنسول: اعلام بازشدن پیوند قالب در برگهٔ جدید

- متن فارسی و توضیح صفحه‌خوان برای پیوندهای افزودن، پیش‌نمایش و ویرایش اضافه شد. نام واقعی همان ردیف هم در توضیح می‌ماند؛ نام غایب جعل نمی‌شود. هدف برگه، rel و نشانی‌ها تغییر نکردند.
- Askama و نمونهٔ Chrome در console_render پیوند توضیح مشترک و عنوان ردیف را می‌سنجند. کنسول زنده منتشر یا باز نشده است.
### ۲۰۲۶-۱۲-۰۹ | نسخهٔ نصبی: هفت مورد قالب‌بندی تحلیل Flutter

- هفت شرط چندخطی یا بازگشت بدون آکولاد در داشبورد، کپی نمای دیتابیس و برد زیرگروه‌دار آکولاد گرفتند. ترتیب کنترل‌ها، شرط‌ها، مسیر نتیجه و تنظیمات تحلیل عوض نشدند.
- Flutter-CI پیشین 48189840914 روی Linux به ۷۵۷ پیام اطلاعاتی رسید و آزمون‌های بعدی، از جمله آزمون اختصاصی شمار برد، اجرا نشدند. بررسی SHA جدید در CI انجام می‌شود؛ هیچ نصب‌کننده‌ای تأیید نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: جست‌وجوی نام ستون‌های ورودی خلاصه و ترجمه

- جست‌وجو فقط نام ستون‌های موجود در فهرست را روی دستگاه بررسی می‌کند. تعداد انتخاب‌های بیرون از نتیجه مشخص است. «فقط انتخاب نتیجه‌ها» انتخاب قبلی را به همین نتیجه‌ها محدود می‌کند؛ Escape تنها عبارت را پاک می‌کند. هیچ ارسال یا ذخیره‌ای پیش از اجرای صریح انجام نمی‌شود.
- آزمون AITextCellActions.test.tsx جست‌وجوی شکل عربی «ستون دیگر»، نبود ارسال هنگام مرور و رسیدن فقط ورودی انتخابی به سرویس ساختگی را برای خلاصه و ترجمه بررسی می‌کند. سرویس زنده یا Autofill فعال نشده است.
### ۲۰۲۶-۱۲-۰۹ | وب: باز و بسته کردن یک‌جای زیرگروه‌های برد

- بالای برد چندزیرگروهی، کنترل باز و بسته کردن فقط زیرگروه‌های قابل‌مشاهده اضافه شد. شمار ستون‌ها، فیلترها و داده تغییر نمی‌کنند؛ حین انتخاب گروهی کنترل‌ها عمل نمی‌کنند و وضعیت فقط در همین نما نگهداری می‌شود. الگوی مرجع: [زیرگروه‌های برد Notion](https://www.notion.com/help/boards#add-or-change-sub-groups).
- BoardSubgroupLayout.test.tsx رندر دو زیرگروه، حذف کارت‌ها از نمایش، حفظ شمار و فوکوس و بازگشت کارت‌ها را در نمونهٔ مصنوعی بررسی می‌کند. مرورگر واقعی و انتشار تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۰۸ | سایت فروش: راهنمای بازنشانی فیلترهای مرور اسپرینت

- متن فارسی توضیح می‌دهد پاک‌کردن جست‌وجو فقط عبارت را حذف می‌کند، ولی بازنشانی اختیاری مرور وب فیلترها و ترتیب همان بخش را عوض می‌کند، نه داده یا تنظیمات اسپرینت دیگر را. برای دسترسی زنده ادعایی نشده است.
- Cypress موبایل از کلیدواژهٔ «بازنشانی اسپرینت» در راهنما به همان بخش می‌رود. اپ، قیمت، دانلود و استقرار تغییر نکرده‌اند.
### ۲۰۲۶-۱۲-۰۸ | کنسول: توضیح دامنهٔ جست‌وجوی ورود یکپارچه

- کنار ورودی جست‌وجو، راهنمای فارسی مشخص می‌کند که فقط شناسهٔ ارائه‌دهنده جست‌وجو می‌شود و دامنه‌ها در جزئیات‌اند. راهنما با aria-describedby به ورودی وصل است و در فهرست خالی رندر نمی‌شود. فیلتر، مسیر و دسترسی تغییر نکرده‌اند.
- آزمون Askama اتصال توضیح و نبود آن در فهرست خالی را می‌سنجد؛ ورود زنده یا انتشار انجام نشده است.
### ۲۰۲۶-۱۲-۰۸ | نسخهٔ نصبی: شمار یکتای کارت‌های برد زیرگروه‌دار

- مانند وب، شمار سربرگ از شناسه‌های یکتای کارت‌های واقعی همان ستون به دست می‌آید؛ کارت موقت شمرده نمی‌شود. شمار با قالب زبان و توضیح صفحه‌خوان ارائه می‌شود. هیچ داده، گروه و مجوزی تغییر نکرده است.
- آزمون notion_subgroup_model_test.dart کارت تکراری، موقت و ستون خالی را پوشش می‌دهد. این فایل در فهرست صریح Installed UI Checks نیست؛ نتیجهٔ Flutter-CI و مانع تحلیل جداگانه بررسی می‌شوند. دستگاه و نصب‌کننده تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۰۸ | وب: کنترل گروهی ستون‌های ورودی خلاصه و ترجمه

- انتخاب همه و پاک‌کردن انتخاب فقط روی همان فهرست قبلاً مجاز اثر دارند. برای فرستادن یک ستون در جدول بزرگ، می‌شود همه را پاک کرد و فقط همان ستون را تیک زد. شمار انتخاب نمایش داده می‌شود. هیچ ارسال یا ذخیره‌ای با این دکمه‌ها انجام نمی‌شود؛ پیش‌نمایش، تأیید و بررسی تغییر منبع عوض نشده‌اند. این اجرای دستی است، نه Autofill خودکار Notion.
- آزمون AITextCellActions.test.tsx پاک‌کردن، انتخاب دوباره و ارسال یک ستون انتخابی را با سرویس ساختگی برای هر دو نوع بررسی می‌کند. سرویس زنده یا دادهٔ مشتری استفاده نشده است.
### ۲۰۲۶-۱۲-۰۸ | وب: شمار کارت‌های هر ستون در برد زیرگروه‌دار

- سربرگ ستون قابل‌نمایش، تعداد کارت‌های یکتای همان ستون را نشان می‌دهد، حتی اگر بخشی هنوز در صفحه رندر نشده یا زیرگروه بسته باشد. تکثیر کارت بین زیرگروه‌ها شمار ستون را زیاد نمی‌کند؛ هیچ خواندن تازه یا نوشتنی انجام نمی‌شود. مرجع: [شمار کارت در راهنمای برد Notion](https://www.notion.com/help/boards#calculations).
- BoardSubgroupLayout.test.tsx ستون پنهان، کارت مشترک و شمار درست پیش و پس از بارگذاری صفحهٔ دوم را می‌سنجد. تنظیم محاسبهٔ سفارشی برد معمولی به زیرگروه منتقل نشده و مرورگر زنده تأیید نشده است.
### ۲۰۲۶-۱۲-۰۸ | سایت فروش: دسترسی سریع به بخش‌های نمونهٔ مدیریت پروژه

- در راهنمای فارسی پروژه، چهار پیوند برای زیرتسک، وابستگی، اسپرینت و هزینه مستقیماً به بخش موجود می‌روند. روی موبایل گروه پیوندها به خط بعد می‌شکند. قابلیت اپ، فایل‌ها و مسیرهای موجود تغییر نکرده‌اند.
- Cypress در عرض ۳۹۰ از همین فهرست به هزینه و اسپرینت می‌رود. نتیجه روی SHA همین تغییر بررسی می‌شود؛ سایت زنده منتشر نشده است.
### ۲۰۲۶-۱۲-۰۸ | کنسول: زمان‌های اختیاری خالی در پروفایل خود کاربر

- پروفایل فقط‌خواندنی، زمان خالی یا صرفاً فاصله را در پوستهٔ فارسی «ثبت نشده» و در پوستهٔ انگلیسی مانند حالت نبود مقدار نشان می‌دهد. زمان حاضر و نمایش جلالی و UTC بدون تغییرند؛ داده، ورود و دسترسی تغییر نکرده‌اند.
- Askama با یک نمونهٔ ساختگی دو زمان خالی، زمان موجود و متن جایگزین هر دو زبان را بررسی می‌کند. آزمون حساب واقعی و استقرار انجام نشده است.
### ۲۰۲۶-۱۲-۰۸ | نسخهٔ نصبی: بازنشانی مرور تسک‌ها

- مشابه کنترل وب، جست‌وجو، نوع جست‌وجو، ترتیب و فیلتر نتیجهٔ مرور تسک‌ها با یک دکمه برمی‌گردند. دامنهٔ مرور و داده‌های اسپرینت دست‌نخورده‌اند. پاک‌کردن جست‌وجو یا Escape همچنان فقط متن را پاک می‌کند. فوکوس در ورودی می‌ماند.
- آزمون ویجت SprintReviewSearchField جدایی بازنشانی از پاک‌کردن جست‌وجو، حذف دکمه پس از بازنشانی و بازگشت فوکوس را می‌سنجد؛ کنترل کامل روی دستگاه یا خروجی نصب تأیید نشده است.
### ۲۰۲۶-۱۲-۰۸ | پاک‌کردن مستقیم انتخاب بخشی از اقدام‌های جلسه

- «پاک‌کردن انتخاب» برای هر انتخاب غیرخالی، حتی یک مورد، مستقیم در دسترس است و فوکوس را به کنترل موجود برمی‌گرداند. نیاز نیست ابتدا همهٔ اقدام‌ها انتخاب شوند. پاک‌کردن نه چیزی کپی می‌کند، نه سندی می‌نویسد یا تسک می‌سازد.
- آزمون رندر AIMeetingBlock.summary.test.tsx انتخاب ۲ از ۳، پاک‌کردن، بازگشت فوکوس و کپی بعدی فقط با کلیک را در دادهٔ مصنوعی بررسی می‌کند. سرویس زنده یا حساب مشتری دخیل نیست.
### ۲۰۲۶-۱۲-۰۸ | وب: تاریخ برد از مقدار ناسازگار ساخته نمی‌شود

- محاسبهٔ تاریخ ستون فقط مقدار عددی یا متن عددی معتبر را می‌پذیرد. مقدار خراب مانند true نه تاریخ ابتدای ۱۹۷۰ می‌سازد و نه برد را از کار می‌اندازد. زمان معتبر، عدد بومی ۶۴ بیتی، شمار کارت و دادهٔ ذخیره‌شده تغییر نکردند. مرجع محاسبهٔ تاریخ ستون: [راهنمای برد Notion](https://www.notion.com/help/boards#calculations).
- Group.loading.test.tsx ابتدا زمان خارج از دامنه، سپس تاریخ درست، مقدار بولی ناسازگار و بازیابی تاریخ را با Yjs مصنوعی بررسی می‌کند. CI به معنی مرورگر یا کلاد واقعی نیست.
### ۲۰۲۶-۱۲-۰۸ | سایت فروش: راهنمای بازبینی منبع اقدام جلسه

- راهنمای فارسی و جست‌وجو توضیح می‌دهند اگر نسخهٔ وب میان‌بر منبع را دارد، یک ارجاع قابل نمایش به همان بند می‌رود و چند ارجاع فقط تب را باز می‌کند. نبود میان‌بر یعنی باید منبع را دستی بررسی کرد؛ هیچ تسک، ضبط، اجرای مدل یا تضمین دسترسی نسخهٔ زنده ادعا نشده است. منبع رویکرد: [Notion Notetaker](https://www.notion.com/releases/2026-12-01).
- Cypress موبایل از جست‌وجوی «منبع اقدام» تا بخش جدید را پیگیری می‌کند؛ فایل CSV و صفحهٔ حساب بدون تغییرند.
### ۲۰۲۶-۱۲-۰۸ | کنسول: زمان‌های اختیاری خالی در جزئیات کاربر

- زمان خالی یا صرفاً فاصله برای تأیید ایمیل، تلفن و آخرین ورود مانند زمان ثبت‌نشده توضیح فارسی دارد و عنصر time خالی تولید نمی‌کند. ISO ثبت‌شده، نمایش جلالی، شناسه‌ها و فرم‌ها تغییر نکردند.
- آزمون Askama در console_render حالت رشتهٔ خالی، فاصله و زمان معتبر را در یک کاربر ساختگی مقایسه می‌کند. هیچ حساب واقعی خوانده یا تغییر داده نشده و استقرار انجام نشده است.
### ۲۰۲۶-۱۲-۰۸ | نسخهٔ نصبی: تاریخ و نتیجهٔ ثبت‌شده در کپی مرور اسپرینت

- متن کپی اکنون بازهٔ تاریخ با نمایش جلالی برای زبان فارسی و جمع وضعیت ثبت‌شدهٔ اسپرینت بسته را دارد، همانند گردش وب. فقط تسک‌های نتایج فعلی شمرده می‌شوند. وضعیت ثبت‌نشده ناتمام فرض نمی‌شود؛ عنوان تسک، شناسه، خواندن تازه یا تغییر داده نداریم.
- آزمون ویجت از کلیپ‌بورد ساختگی، تاریخ جلالی، وضعیت انجام‌شده/نامشخص و نبود ردیف خارج از نما استفاده می‌کند. آزمون روی SHA بررسی می‌شود؛ نصب‌کننده و دستگاه واقعی تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۰۸ | رفتن به بندِ منبع اقدام جلسه

- اگر اقدام در تب منبع دقیقاً یک ارجاع معتبر دارد و همان بند در همین جلسه نمایش داده می‌شود، میان‌بر به آن بند پیمایش می‌کند. در چند ارجاع، ردیف حذف‌شده یا نبودن عنصر، فقط تب باز می‌شود؛ فوکوس برای کیبورد روی تب می‌ماند. هیچ نوشتن تازه، درخواست مدل یا دسترسی میان‌صفحه‌ای اضافه نشده است.
- آزمون رندر AIMeetingBlock.summary.test.tsx بند ساختگی رونویسی، پیمایش همان شناسه و نداشتن تغییر سند را می‌سنجد. پیمایش مرورگر واقعی و حساب زنده همچنان جداست.
### ۲۰۲۶-۱۲-۰۸ | وب: بازنشانی مرور تسک‌های یک اسپرینت

- دکمهٔ بازنشانی، جست‌وجو، فیلتر وضعیت و مرتب‌سازی تسک‌های همان بخش را به حالت اولیه می‌برد و فوکوس را به جست‌وجو برمی‌گرداند. بخش باز می‌ماند؛ فیلتر اسپرینت دیگر، عضویت نما، وضعیت و داده‌ها تغییر نمی‌کنند. مرجع گردش کار: [راهنمای اسپرینت Notion](https://www.notion.com/help/sprints).
- GridSprintOverview.test.tsx مسیر بازنشانی در اسپرینت فعال و بسته، جدایی فیلتر بخش‌ها، محدودیت ردیف‌های همین نما و نبود نوشتن را می‌سنجد. CI بیشتر از محیط شبیه‌سازی‌شده را تأیید نمی‌کند.
### ۲۰۲۶-۱۲-۰۸ | سایت فروش: قدم بعد از دریافت قالب پروژه

- قالب آغاز پروژه به راهنمای اجرای نمونه وصل شد. پیشنهاد آزمایش با کارهای همین هفته، یک مسئول و موعد برای هر ردیف است؛ درج نام در CSV دسترسی یا اعلان ایجاد نمی‌کند. فایل و قیمت تغییری نکردند. مرجع دسته‌بندی: [قالب‌های پروژهٔ Notion](https://www.notion.com/templates/category/projects).
- Cypress موبایل جست‌وجوی «کانبان»، رسیدن به کارت، حفظ دانلود و باز شدن نمونهٔ پروژه را بررسی می‌کند. انتشار سایت و اپ انجام نشده است.
### ۲۰۲۶-۱۲-۰۸ | کنسول: شناسهٔ غایب در فهرست ورود یکپارچه

- متن فارسی روی ردیف فاقد شناسه دیده می‌شود و به همان دکمه‌های ردیف توضیح می‌دهد. متن جایگزین وارد جست‌وجو یا مرتب‌سازی نمی‌شود؛ مقدار غایب در هر دو ترتیب آخر است. مسیر، تأیید حذف، داده و مجوز بدون تغییرند.
- آزمون Askama و نمونهٔ Chrome در console_render مقدار غایب، جست‌وجوی واقعی، ترتیب، RTL و مسیر حذف دست‌نخورده را می‌سنجند؛ کنسول زنده آزموده یا منتشر نشده است.
### ۲۰۲۶-۱۲-۰۸ | نسخهٔ نصبی: پاک‌سازی دو هشدار قالب‌بندی آزمون کپی اسپرینت

- ۷۰ تست هدفمند Flutter و یک تست نقشه در Installed UI Checks 48168803626 سبز بودند. تحلیل Linux در 48168803673 دو پیام اطلاعاتی تازهٔ ویرگول انتهایی در sprint_visible_review_test.dart نشان داد. تنها قالب‌بندی همان دو فراخوان اصلاح شد؛ رفتار و تنظیمات تحلیل عوض نشد. تحلیل SHA تازه و خروجی نصب جدا می‌مانند.
### ۲۰۲۶-۱۲-۰۸ | میان‌بر منبع برای اقدام جلسه

- فقط اقدامی که ارجاع معتبر به رونویسی یا یادداشت همین جلسه دارد، میان‌بر تب منبع می‌گیرد. ارجاع حذف‌شده یا مبهم نادیده گرفته می‌شود. باز کردن تب محلی است؛ خلاصه، وضعیت ذخیره‌شده، کپی و ارسال مدل تغییر نمی‌کنند. مرجع: [Notion Notetaker](https://www.notion.com/releases/2026-12-01).
- آزمون رندر AIMeetingBlock.summary.test.tsx میان‌بر اقدام ارجاع‌دار و نبود آن برای اقدام بدون منبع و پس از حذف منبع را با Yjs مصنوعی می‌سنجد. پیمایش تا پاراگراف دقیق یا بررسی حساب واقعی در این مرحله نیست.
### ۲۰۲۶-۱۲-۰۸ | اصلاح نگه‌داشتن انتخاب اقدام‌های جلسه

- CI 48168016796 نشان داد جابه‌جایی تب می‌تواند نمونهٔ تازه‌ای از همان خلاصه بسازد و انتخاب‌ها را پاک کند. اکنون انتخاب به محتوای خلاصهٔ ذخیره‌شده و شناسهٔ بلوک وابسته است، نه هویت موقت شیء. تغییر خلاصه انتخاب‌های قبلی را کنار می‌گذارد؛ هیچ نوشتن تازه، ارسال مدل یا ساخت تسک انجام نمی‌شود. آزمون رگرسیون مسیر رندر دست‌نخورده می‌ماند و نتیجه روی SHA همین اصلاح بررسی می‌شود.
### ۲۰۲۶-۱۲-۰۸ | سایت فروش: جست‌وجوی مستقیم راهنما از صفحهٔ پیدا نشد

- پیوند فارسی در ۴۰۴ مستقیماً به جست‌وجوی راهنما می‌رسد؛ نشانی خراب، پارامترها و متن جست‌وجو منتقل نمی‌شوند. پیوند خانه و پاسخ ۴۰۴/noindex حفظ شده‌اند. مرجع الگوی راهنما: [مرکز راهنمای Notion](https://www.notion.com/help).
- Cypress در عرض ۳۹۰ رسیدن به جست‌وجوی خالی، تایپ «ورود» و باز کردن بخش ورود را بررسی می‌کند. مسیر جست‌وجو محلی است؛ تعرفه، پرداخت و سایت زنده دست‌نخورده‌اند.
### ۲۰۲۶-۱۲-۰۸ | کنسول: توضیح فارسی شناسهٔ غایب در جزئیات ورود یکپارچه

- در نمای فقط‌خواندنی admin_sso_detail.html، شناسهٔ خالی یا صرفاً فاصله با متن فارسی مشخص می‌شود؛ شناسهٔ واقعی همچنان عیناً و چپ‌به‌راست و escaped نمایش داده می‌شود. شناسهٔ ثبت، جست‌وجو، تأیید حذف، داده و مسیرها تغییر نکرده‌اند.
- آزمون Askama در console_render/main.rs شناسهٔ خالی، فاصله، و شناسهٔ حاضر با نشانه‌های ویژه را بررسی می‌کند. CI روی همان SHA بررسی می‌شود؛ ورود یا انتشار زنده انجام نشده است.
### ۲۰۲۶-۱۲-۰۸ | نسخهٔ نصبی: کپی خلاصهٔ مرور اسپرینت

- معادل بخشی از کپی مرور وب: با کلیک کاربر، تعداد تسک‌های نتایج فعلی به تفکیک اسپرینت و بک‌لاگ کپی می‌شود. بدون عنوان تسک، شناسه، خواندن تازه یا تغییر برنامه. تاریخ و جزئیات نتیجهٔ بستن همانند خروجی وب هنوز در متن کپی نمی‌شوند.
- آزمون ویجت sprint_visible_review_test.dart با کلیپ‌بورد ساختگی، اعمال جست‌وجو، حذف اسپرینت غایب و بک‌لاگ نامنطبق، نداشتن خروجی خودکار و عدم تغییر داده را می‌سنجد. CI نصبی روی SHA این تغییر بررسی می‌شود؛ دستگاه و نصب‌کننده تأیید نشده‌اند.
### ۲۰۲۶-۱۲-۰۸ | وب: نگه‌داشتن انتخاب اقدام‌ها هنگام مرور منبع جلسه

- انتخاب‌های محلیِ اقدام‌ها هنگام جابه‌جایی بین خلاصه و رونویسی/یادداشت حفظ می‌شوند؛ تغییر خلاصهٔ ذخیره‌شده، حتی در تب دیگر، انتخاب قبلی را نامعتبر می‌کند. کپی تنها با کلیک کاربر است؛ هیچ تسک، نوشتن خلاصه یا فراخوان مدل اضافه نشده است.
- آزمون رندر AIMeetingBlock.summary.test.tsx رفت‌وبرگشت تب و ویرایش خلاصه در تب دیگر را با سند ساختگی Yjs بررسی می‌کند. رفتار مرجع: [عرضهٔ Notion Notetaker](https://www.notion.com/releases/2026-12-01). CI روی SHA این تغییر بررسی می‌شود؛ حساب و سرویس زنده بررسی نشده‌اند.
### ۲۰۲۶-۱۲-۰۸ | وب: نبود نقشهٔ سلول‌های کارت با سلول خالی یکی نیست

- محاسبهٔ ستون برد تا رسیدن نقشهٔ سلول‌های ردیف، مقدار ناقص نشان نمی‌دهد؛ نقشهٔ خالیِ معتبر همچنان به معنی سلول خالی است. زمان‌های خودکار از خود ردیف خوانده می‌شوند و تغییر نمی‌کنند. هیچ داده‌ای نوشته نمی‌شود. مرجع رفتار محاسبهٔ ستون: [راهنمای برد Notion](https://www.notion.com/help/boards#calculations).
- رگرسیون مسیر رندر Group.loading.test.tsx: جمع ۳۰، حذف نقشه و نمایش خالی، بازگشت نقشهٔ خالی و جمع ۱۰، جایگزینی با مقدار ۵۰ و جمع ۶۰. تغییر خواندن در useBoardGroupCalculations.ts است. اجرای CI روی همان SHA بررسی می‌شود؛ مرورگر و Cloud جدا هستند.
## وب — پیش‌نمایش نتیجهٔ تغییرهای انتخابی نویسندهٔ هوش مصنوعی
- از روی مقایسهٔ کامل، هر تفاوت جدا انتخاب می‌شود و نتیجهٔ ترکیب تغییرهای انتخاب‌شده کنار متن اصلی و پیشنهاد دیده می‌شود. بدون انتخاب، نتیجه همان متن اصلی است و با پیشنهاد جدید انتخاب‌ها بازنشانی می‌شوند. فقط پیش‌نمایش محلی است؛ هیچ چیزی در سند نوشته نمی‌شود و مدل فراخوانی نمی‌شود. آزمون هدف `writer-original-review.test.tsx` با متن ساختگی. اعمال موردبه‌مورد هنوز باز است.
## نصبی — پاک‌سازی مکانیکی ویرگول‌های ویرایشگر
- تحلیل `47845940202` پس از حذف تنظیم تکراری فهرست به ۸۶۰ پیام اطلاعاتی لینوکس و ۹۱۳ ویندوز، بدون اخطار یا خطای کامپایل، برگشت. روی `develope` ده ویرگول انتهایی گزارش‌شده در هفت فایل رابط ویرایشگر اضافه شد. آزمون معکوس برابری متن پس از برداشتن همان ویرگول‌ها را بررسی کرد؛ تحلیل دوباره برای تأیید شمار نهایی و فایل نصب هنوز باز است.
## کنسول — پیمایش جدول قالب‌ها با صفحه‌کلید
- جدول دارای داده به بخش فوکوس‌پذیر و راهنمای فارسی مشروط به سرریز تبدیل شد. حالت خالی وارد ترتیب Tab نمی‌شود؛ لینک قبلی اپ و عملکرد ردیف‌ها حفظ شدند. آزمون مرورگر با دادهٔ ساختگی فوکوس و اسکرول RTL را بررسی می‌کند. مسیر یا سرور زنده تغییر نکرده است.
## وب — کپی متن حاصل از تغییرهای انتخابی AI
- با انتخاب دست‌کم یک تغییر، کاربر می‌تواند متن نهاییِ پیش‌نمایش را صریحاً کپی کند. خروجی خالی قابل کپی نیست و خطای کلیپ‌بورد انتخاب‌ها را پاک نمی‌کند. آزمون هدف موفقیت و خطا را با متن ساختگی بررسی می‌کند؛ مدل و سند تغییر نمی‌کنند و درج جداگانه هنوز اضافه نشده است.
## وب — پاک‌کردن جست‌وجوی اسپرینت بدون تغییر دامنه
- جست‌وجوی نام با دکمهٔ پاک‌کردن یا Escape خالی می‌شود و فوکوس ورودی، ترتیب و حالت مرور باقی می‌مانند. Escape هنگام ترکیب متن فارسی/چندزبانه عمل نمی‌کند. آزمون هدف `GridSprintOverview.test.tsx` محدود ماندن نتیجه به اسپرینت‌های همان حالت را هم بررسی می‌کند. هیچ داده یا تاریخ اسپرینت تغییر نمی‌کند.
## نصبی — پاک‌کردن جست‌وجوی اسپرینت مانند وب
- دکمهٔ پاک‌کردن یا Escape متن جست‌وجو را خالی می‌کند، نه حالت مرور یا ترتیب را. فوکوس ورودی حفظ می‌شود و هنگام ترکیب متن Escape نادیده گرفته می‌شود. آزمون ویجت دکمه، Escape و فوکوس را بررسی می‌کند؛ فایل نصب و دستگاه واقعی تأیید نشده است.
## وب — جست‌وجوی عنوان تسک در یک دورهٔ اسپرینت
- جست‌وجو در یک بخش باز، عنوان تسک‌های بارگیری‌شدهٔ همان نما و نتیجهٔ انتخاب‌شدهٔ پایان اسپرینت را می‌خواند. نویسه و رقم فارسی/عربی عادی‌سازی می‌شوند؛ دادهٔ پنهان، ردیف بارگیری‌نشده و نام سایر دوره‌ها وارد نتیجه نمی‌شوند. هیچ سند جدیدی بارگیری یا تغییر داده نمی‌شود. آزمون هدف `GridSprintOverview.test.tsx` با Yjs ساختگی؛ QA حساب زنده باز است.
## وب — نمایش وضعیت فعلی تسک در مرور اسپرینت
- در اسپرینت فعال یا برنامه‌ریزی‌شده، وضعیت فعلی تسک از چک‌باکس معتبر همان دیتابیس به‌صورت فقط‌نمایشی خوانده می‌شود؛ دادهٔ ناقص نامشخص است. دوره‌های بسته فقط نتیجهٔ ثبت‌شدهٔ زمان بستن را نگه می‌دارند. منطق نوشتن، انتقال و دسترسی تغییر نکرد. آزمون هدف `GridSprintOverview.test.tsx`؛ وضعیت چندگزینه‌ای و تأیید حساب زنده بازند.
## وب — دیده‌شدن تغییرهای فاصله و خط در پیش‌نمایش AI
- تغییری که فقط فاصله، تب یا شکست خط دارد در انتخاب تغییرها با علامت و توضیح صفحه‌خوان نمایش داده می‌شود. نتیجه و متن کپی‌شده همان نویسه‌های واقعی را حفظ می‌کنند. آزمون هدف تبدیل فاصله به خط تازه با متن ساختگی است؛ سند و مدل تغییری نمی‌کنند.
## وب — فیلتر وضعیت کنونی تسک در مرور اسپرینت
- در بخش بازِ دورهٔ فعال یا برنامه‌ریزی‌شده، وضعیت فعلی چک‌باکس با جست‌وجوی عنوان ترکیب می‌شود. ردیف بارگیری‌نشده یا مقدار نامعتبر «نامشخص» است، نه «ناتمام». سند دیگری بارگیری نمی‌شود؛ نتیجهٔ تاریخی دورهٔ بسته و داده‌ها تغییر نمی‌کنند. آزمون هدف `GridSprintOverview.test.tsx` دادهٔ ساختگی Yjs و به‌روزرسانی وضعیت را بررسی می‌کند. پشتیبانی Status/Select و آزمون زنده بازند.
## وب — شمارش و پاک‌کردن انتخاب‌های پیش‌نمایش نویسندهٔ هوش مصنوعی
- شمار انتخاب‌ها با رقم زبان فعال اعلام می‌شود. دکمهٔ پاک‌کردن، بدون جابه‌جایی فوکوس، خروجی محلی را به متن اصلی برمی‌گرداند؛ هیچ سندی ذخیره یا چیزی کپی و برای مدل ارسال نمی‌شود. آزمون هدف `writer-original-review.test.tsx` شمار فارسی و رفتار بازنشانی را بررسی می‌کند. اعمال موردبه‌مورد در سند و QA زنده همچنان بازند.
## نصبی — جست‌وجوی عنوان واقعی تسک در مرور اسپرینت
- مثل وب، جست‌وجوی عنوان روی متن ذخیره‌شده انجام می‌شود، نه برچسب نمایشی «بدون عنوان». تسک بی‌عنوان یا بارگیری‌نشده بدون جست‌وجو دیده می‌شود؛ تسکی که واقعاً همین نام را دارد در جست‌وجو پیدا می‌شود. هیچ داده‌ای تغییر یا ردیفی اضافه خوانده نمی‌شود. آزمون هدف `sprint_visible_review_test.dart`؛ فایل نصب تأیید نشده است.
## کنسول — راهنمای پیمایش متن بلند ورود یکپارچه
- فقط وقتی XML یا نگاشت ویژگی‌ها در کادر جا نمی‌شود، راهنمای فارسی کلیدهای بالا/پایین به همان کادر متصل است. متن خام همان‌طور چپ‌به‌راست و فقط‌خواندنی می‌ماند. آزمون Chrome با دادهٔ ساختگی، نمایش راهنما برای کادر بلند، نبود آن برای کادر کوتاه و پیمایش با صفحه‌کلید را هدف می‌گیرد؛ هیچ پنل زنده‌ای بررسی نشده است.
## سایت — راهنمای پیدا کردن کار ناتمام در اسپرینت فعال
- از راهنمای اولین پروژه به توضیح فارسی فیلتر وضعیت کنونی و جست‌وجوی عنوان در دورهٔ فعال یا برنامه‌ریزی‌شده پیوند داده شد. «نامشخص» با ناتمام یا نتیجهٔ دورهٔ بسته یکی نیست؛ وجود این قابلیت به نسخهٔ فضای کار و چک‌باکس تکمیل وابسته است. آزمون هدف Cypress پیوند موبایل و متن راهنما؛ هیچ انتشار زنده‌ای انجام نشده است.
## وب — پاک‌کردن جست‌وجوی تسک در یک دورهٔ اسپرینت
- دکمهٔ پاک‌کردن یا Escape متن جست‌وجوی عنوان همان بخش را پاک می‌کند و فوکوس و فیلتر وضعیت کنونی باقی می‌مانند. Escape هنگام ترکیب متن جست‌وجو را پاک نمی‌کند. آزمون هدف `GridSprintOverview.test.tsx`؛ هیچ داده‌ای نمی‌نویسد و بررسی روی حساب زنده باز است.
## نصبی — پاک‌سازی هشدارهای قالب‌بندی رابط
- 15 جای دقیق کامای پایانی در رابط موبایل، نماهای تصویر، پیش‌نمایش پیوند و کنترل‌های ویرایشگر از گزارش Flutter بررسی و اصلاح شد. فقط کاما اضافه شد؛ قاعدهٔ تحلیلگر همچنان فعال است. این کار به‌تنهایی ساخت فایل نصب را تأیید نمی‌کند.
## وب — شمار نتیجه‌های جست‌وجو و فیلتر تسک اسپرینت
- شمار تطابق‌ها در بخش باز بعد از فیلتر وضعیت کنونی، نتیجهٔ تاریخی یا جست‌وجوی عنوان نشان داده می‌شود. عدد شمار کل این نتیجه‌هاست، نه فقط ردیف‌های صفحهٔ اول؛ شمار کل دوره و خلاصهٔ قابل‌کپی تغییر نمی‌کنند. آزمون هدف `GridSprintOverview.test.tsx` شمار فارسی و ترکیب جست‌وجو با فیلتر را بررسی می‌کند. نوشتن داده یا تأیید زنده انجام نشده است.
## سایت — جایگزین تصویر سازندهٔ قالب در صورت بارگیری ناموفق
- اگر تصویر پروفایل سازنده در کاتالوگ قالب‌ها بار نشود، حرف اول نام نمایش داده می‌شود و پیوند و نام قالب در دسترس می‌مانند. متن جایگزین تصویر در حالت هم‌بافت فارسی است؛ حالت کاتالوگ AppFlowy حفظ شد. آزمون هدف Cypress با پاسخ ساختگی ۴۰۴؛ تصاویر دیگر یا وضعیت سایت زنده تأیید نشده‌اند.
## کنسول — توضیح فارسی نقش احراز هویت در حساب من
- نقش‌های شناخته‌شده با توضیح فارسی کنار کد اصلی دیده می‌شوند؛ نقش ناآشنا ترجمهٔ حدسی ندارد. کنسول تفاوت این کد با دسترسی فضای کاری را توضیح می‌دهد. کنترل دسترسی، مقدار ذخیره‌شده و نمای انگلیسی دست‌نخورده‌اند. آزمون هدف Askama و Chrome با حساب ساختگی؛ منتشر نشده است.
## وب — جست‌وجوی عنوان در اسپرینت تک‌تسکی
- اگر فیلترهای نما فقط یک تسک باقی بگذارند، ورودی جست‌وجوی عنوان و امکان پاک‌کردن آن پنهان نمی‌شود. آزمون هدف `GridSprintOverview.test.tsx` تغییر عضویت نما، فوکوس و دیده‌نشدن تسک خارج از نما را پوشش می‌دهد. مسیر ذخیره‌سازی و دادهٔ واقعی تغییر نکرد؛ نتیجهٔ CI و انتشار زنده جدا بررسی می‌شوند.
## کنسول — تشخیص توقف آزمون مرورگر
- خطای ارتباط آزمون ChromeDriver اکنون مرحلهٔ درخواست را بدون شناسهٔ نشست یا بدنهٔ درخواست نشان می‌دهد. مهلت و همهٔ بررسی‌های دسکتاپ و موبایل حفظ شده‌اند. دو اجرای قبلی پیش از اولین تأیید مرورگر متوقف شدند؛ نتیجهٔ جدید و علت اصلی هنوز بازند.
## وب — حفظ شاخه‌های جمع‌شده موقع تغییر حالت فهرست
- در نمای List وب، رفتن از نمایش درختی به نمایش تخت و برگشتن، جمع‌شدگی همان شاخه در همان گروه و نمای فعلی را نگه می‌دارد. نمایش تخت ردیف‌های مجاز را همچنان نشان می‌دهد؛ ردیف خارج از نما بازنمی‌گردد و داده‌ای ذخیره نمی‌شود. آزمون هدف `List.test.tsx` با والد تکراری در دو گروه؛ رفتار زنده و هم‌زمانی تأیید نشده‌اند.
## وب، هوش مصنوعی — بازنشانی نمایش فقط تغییرات برای پیشنهاد تازه
- اگر پیشنهاد تازه بعد از پیشنهاد دیگری دوباره همان متن قبلی را داشته باشد، حالت «فقط تغییرات» به‌صورت خودکار برنمی‌گردد؛ متن کامل ابتدا دیده می‌شود. آزمون هدف `writer-original-review.test.tsx` گذار A → B → A را بررسی می‌کند. این فقط تنظیم محلی پیش‌نمایش است و نه ثبت تغییر سند یا اجرای مدل.
## کنسول — اجرای آزمون Chrome در نشست جداگانه
- برای بررسی توقف `POST /session` پیش از بازکردن صفحه، ارتباط ChromeDriver با Chrome اختصاصیِ آزمون به pipe منتقل شد. مهلت، بررسی‌های دسکتاپ و موبایل، و مسیر اجرای کنسول دست‌نخورده‌اند. [راهنمای پیاده‌سازی Chromium](https://chromium.googlesource.com/chromium/src/+/main/chrome/test/chromedriver/chrome_launcher.cc). نتیجهٔ اجرای جدید جدا بررسی می‌شود.
## سایت — فوکوس صفحه‌کلید در کارت قالب
- پیش‌نمایش تصویری کارت دیگر مقصد جداگانهٔ Tab یا صفحه‌خوان نیست؛ پیوندِ دارای نام و مسیرِ صفحهٔ قالب همچنان قابل فوکوس است. پیش‌نمایش تعاملی صفحهٔ جزئیات عوض نشد. آزمون هدف Cypress در کاتالوگ جداگانهٔ ساختگی؛ انتشار زنده باز است.
## کنسول — توضیح ایمیل و تلفن ثبت‌نشده در حساب من
- جای خالی ایمیل یا شمارهٔ تلفن (از جمله مقدار فقط‌فاصله) در فارسی توضیح روشن دارد. مقادیر موجود بدون تغییر و در جهت نوشتار مناسب می‌مانند؛ رفتار نسخهٔ انگلیسی و قرارداد سرور دست‌نخورده‌اند. آزمون هدف Askama و Chrome دسکتاپ و موبایل با حساب ساختگی؛ منتشر نشده است.
## سایت — راهنمای دیدن زیرتسک‌ها در وب
- از راهنمای اولین پروژه می‌توان به راهنمای فارسی نمای فهرست تخت و تودرتو رسید. واژه‌ها از UI فعلی و رفتار حفظ جمع‌شدگی از آزمون وب `47919105376` گرفته شده‌اند؛ نسخهٔ نصبی و فضای زنده تضمین نمی‌شوند. آزمون هدف Cypress پیوند موبایل، مقصد و متن را بررسی می‌کند.
## وب — فوکوس صفحه‌کلید پس از نمایش کارت‌های بیشتر در گالری
- با فعال‌کردن دکمهٔ «نمایش بیشتر»، اگر فوکوس روی همان دکمه باشد، به نخستین کارت تازه در همان گروه یا گالری می‌رود؛ حتی اگر دکمه در صفحهٔ آخر حذف شود. بارگیری با اسکرول، ردیف‌های خارج از نما، ترتیب و داده دست‌نخورده‌اند. آزمون هدف `Gallery.test.tsx` حالت فیلترشدهٔ فقط‌خواندنی و گروه مستقل را پوشش می‌دهد؛ مرورگر زنده تأیید نشده است.
## وب، هوش مصنوعی — فوکوس در صفحه‌بندی رونوشت جلسه
- با «نمایش نتیجه‌های بیشتر»، اگر فوکوس روی دکمه باشد، به نخستین نتیجهٔ تازه می‌رود؛ حتی اگر دکمه در آخرین صفحه حذف شود. فیلترها و دامنهٔ خروجی TXT حفظ می‌شوند؛ نه سند تغییر می‌کند و نه داده به مدل فرستاده می‌شود. آزمون هدف `AIMeetingBlock.summary.test.tsx` با رونوشت ساختگی، فوکوس و محتوای فایل را بررسی می‌کند.
## نصبی — حفظ جمع‌شدگی فهرست بین حالت تخت و تودرتو
- در List نسخهٔ نصبی، تغییر حالت فقط نمایش را عوض می‌کند و جمع‌شدگی همان شاخه در گروه را فراموش نمی‌کند. نما، کنترل‌کننده، فضای کاری یا حساب دیگر با حالت تخت شروع می‌شود. هیچ داده‌ای نوشته نمی‌شود. آزمون هدف `list_nested_sub_item_test.dart` با کنترل واقعی Flutter و نماهای ساختگی؛ دستگاه و نصب تأیید نشده‌اند.
## کنسول — توضیح فارسی کد مدیر سامانه
- برای کد شناخته‌شدهٔ `supabase_admin` در «جزئیات کاربر» و «حساب من»، عنوان فارسی کنار کد اصلی دیده می‌شود. هیچ مجوز یا عضویت فضای کاری از این برچسب نتیجه گرفته نمی‌شود و منطق دسترسی عوض نشده است. آزمون هدف Askama و Chrome با دادهٔ ساختگی؛ منتشر نشده است.
## وب — فوکوس صفحه‌کلید پس از نمایش کارت‌های بیشتر فید
- فوکوس دکمهٔ «نمایش بیشتر» به اولین کارت تازهٔ همان نتیجه می‌رود، حتی اگر در آخرین صفحه خود دکمه حذف شود. پیش‌نویس پنهان، جست‌وجو، فیلتر و داده‌ها تغییر نمی‌کنند. آزمون هدف `Feed.test.tsx` حرکت از ۲۰ به ۳۰ و سپس ۳۵ کارت را بررسی می‌کند. آزمون زنده باز است.
## سایت — اعلام صفحهٔ جاری در منوی فارسی
- پیوندهای مستقیم منوی اصلی در دسکتاپ و موبایل وقتی مسیر دقیق همان صفحه است، وضعیت صفحهٔ جاری را به صفحه‌خوان می‌دهند. پیوند بیرونی یا مقصد صفحهٔ دیگر انتخاب‌شده معرفی نمی‌شود؛ مقصد لینک و رفتار بازشدن منو عوض نشده است. آزمون هدف Cypress روی مسیر تعرفه؛ خرید فعال نشده و انتشار زنده باز است.
## نصبی — پاک‌سازی دو پیام تحلیل نمای فهرست
- دو آرگومان قالب‌بندی‌شدهٔ محدودهٔ فهرست (`gallery_page.dart`) از روی گزارش دقیق Flutter-CI به رکورد محلی تبدیل شدند؛ مقایسهٔ محدوده و رفتار حفظ جمع‌شدگی تغییری نکرد. اجرای قبلی تحلیل با ۸۳۸ پیام اطلاعاتی لینوکس/مک و ۸۹۱ ویندوز، بدون خطا یا هشدار، گیت ساخت را رد نکرد. نتیجهٔ اجرای جدید جدا بررسی می‌شود؛ قاعده‌ای خاموش نشده است.
## کنسول — نتیجهٔ تأییدنشده به‌جای اعلام موفقیت
- اگر پاسخ یک اقدام در کنسول فارسی ظاهراً موفق باشد اما پیام معتبر سرور نداشته باشد، کنسول می‌گوید نتیجه تأیید نشده و قبل از تکرار باید وضعیت بررسی شود. متن خام غیرمنتظره نمایش داده نمی‌شود؛ موفقیت معتبر و خطاهای HTTP قبلی دست‌نخورده‌اند. آزمون هدف Node و Chrome با دادهٔ ساختگی؛ منتشر نشده و مسیر سرور تغییر نکرده است.
## نصبی — پاک‌سازی قالب‌بندی رابط ویرایشگر
- شش کامای پایانی از گزارش تحلیل قبلی در بازخورد کشیدن، زیرنویس تصویر و چیدمان صفحه اضافه شد؛ هیچ منطق یا تنظیم تحلیلگر تغییر نکرد. گزارش قبلی ۸۳۶ پیام اطلاعاتی لینوکس/مک و ۸۸۹ ویندوز، بدون خطا یا هشدار، گیت ساخت را نمی‌گذراند. اجرای جدید و فایل نصب جدا تأیید می‌شوند.
## وب — آزمون سه‌ماهه در فرمول تاریخ
- آزمون فرمول، محدودشدن تاریخ به آخر ماه هنگام افزودن سه‌ماهه، عبور از مرز سال هنگام کم‌کردن و شمارش سه‌ماهه‌های کامل در سلول‌های Yjs بدون ساعتِ نمایشی را پوشش می‌دهد. تاریخ‌های مورد انتظار ثابت‌اند و از همان تابع محاسبه نمی‌شوند. این تغییر فقط آزمون است؛ موتور فرمول، ذخیره‌سازی و وضعیت تطابق تغییر نکرد. [راهنمای توابع تاریخ Notion](https://www.notion.com/help/formula-syntax). نتیجهٔ CI جدا بررسی می‌شود.
## وب، هوش مصنوعی — بازخورد کپی مختص همان پیش‌نمایش
- نتیجهٔ دیررس کپی، بعد از تغییر انتخاب‌ها یا عوض‌شدن پیشنهاد، برای پیش‌نمایش تازه پیام موفقیت یا خطا نشان نمی‌دهد. درخواست قبلی کلیپ‌بورد لغو نمی‌شود؛ دکمه تا پایان آن درخواست برای جلوگیری از تداخل غیرفعال است. آزمون هدف `writer-original-review.test.tsx` با کلیپ‌بورد ساختگی؛ بدون نوشتن سند یا فراخوانی مدل.
## کنسول — خوانایی نام و توضیح قالب فارسی‌ـ‌لاتین
- در فهرست مدیریت قالب، نام و توضیح هر قالب جهت متن خود را مستقل از جدول راست‌چین می‌گیرد. متن سازنده، escape، اتصال پیوندها و جدول تغییری نکردند. آزمون هدف Askama و Chrome با عنوان انگلیسی‌اول و توضیح فارسی‌اول ساختگی؛ منتشر نشده است.
## سایت — نام فارسی پیوندهای سازندهٔ قالب
- در نسخهٔ فارسی صفحهٔ قالب، نام پیوندهای سازنده برای صفحه‌خوان با نام شناخته‌شدهٔ شبکه یا توضیح فارسیِ پیوند ناشناخته خوانده می‌شود. نام سازنده، مقصد پیوند و کاتالوگ بالادست تغییر نکردند. آزمون هدف Cypress روی قالب ساختگی در موبایل و دسکتاپ؛ منتشر نشده است.
## وب — مرتب‌کردن اسپرینت‌های همین نما بر اساس نام
- مرور اسپرینت می‌تواند نام اسپرینت‌های نمایان را در دو جهت الفبایی مرتب کند و عدد داخل نام را طبیعی بخواند (`پکیج ۲` پیش از `پکیج ۱۲`). دامنهٔ نمای فعلی، ترتیب تسک‌های داخل اسپرینت و جای بک‌لاگ ثابت‌اند؛ خلاصهٔ قابل‌کپی همان ترتیب صفحه را دارد. ترتیب پیش‌فرض و داده‌های ذخیره‌شده تغییر نکردند. آزمون هدف `GridSprintOverview.test.tsx`؛ محیط زنده تأیید نشده. [مرجع عمومی مرتب‌سازی در Notion](https://www.notion.com/help/views-filters-and-sorts).
## نصبی — ترتیب نام اسپرینت‌ها در مرور تسک‌های همین نما
- ترتیب الفبایی صعودی و نزولی نسخهٔ وب به مرور اسپرینت نصبی رسید. مرتب‌سازی طبیعی فارسی (۲ قبل از ۱۲) از همان مقایسه‌گر فهرست وابستگی‌ها استفاده می‌کند؛ تسک‌های هم‌نام ترتیب نسبی و بک‌لاگ جای آخر را حفظ می‌کنند. عضویت، وضعیت و دادهٔ ذخیره‌شده عوض نشده‌اند. آزمون هدف Flutter برای مرور اسپرینت و وابستگی؛ خروجی نصب و دستگاه جدا هستند.
## کنسول — ایمیل ثبت‌نشده در جزئیات کاربر
- در بخش اطلاعات کاربر، ایمیل خالی یا صرفاً فاصله دیگر به شکل سطر خالی دیده نمی‌شود؛ نشانی موجود همان متن اصلی و چپ‌به‌راست است. فرم، پیوند دعوت، مسیرها و قرارداد سرور دست‌نخورده‌اند. آزمون هدف Askama و Chrome با حساب‌های ساختگی؛ منتشر نشده است.
## سایت — راهنمای ترتیب نام اسپرینت در نسخهٔ وب
- راهنمای پروژه، نام واقعی منو، ترتیب طبیعی ۲ و ۱۲، جای بک‌لاگ و ترتیب خلاصه را طبق آزمون وب `47963876313` توضیح می‌دهد. دسترسی منو مشروط است؛ نسخهٔ زنده تضمین نشده. آزمون هدف Cypress مسیر خبر تا راهنما در موبایل را بررسی می‌کند.
## وب، هوش مصنوعی — انتخاب یک‌جای پیشنهادها برای مرور محلی
- انتخاب همهٔ تغییرهای یک پیش‌نمایش کامل، متن پیشنهادی را در پیش‌نمایش محلی نشان می‌دهد تا کاربر فقط موردهای نامطلوب را بردارد. شمار فارسی و فوکوس حفظ می‌شوند؛ چیزی کپی، در سند اعمال یا برای مدل ارسال نمی‌شود. آزمون هدف `writer-original-review.test.tsx` با متن ساختگی. اعمال موردبه‌مورد در سند و QA زنده جدا هستند.
## وب — ترتیب عنوان تسک‌های اسپرینت باز
- در مرور اسپرینت، می‌توان تسک‌های فعلاً قابل‌مشاهدهٔ همان بخش را بر اساس عنوان بارگیری‌شده صعودی یا نزولی مرتب کرد. عنوان خالی یا بارگیری‌نشده در هر دو جهت آخر می‌ماند؛ ردیف خارج از نما، وضعیت زمان بستن و ترتیب ذخیره‌شده عوض نمی‌شوند. آزمون هدف `GridSprintOverview.test.tsx` با دادهٔ Yjs ساختگی؛ نسخهٔ زنده تأیید نشده. [مرجع عمومی مرتب‌سازی در Notion](https://www.notion.com/help/views-filters-and-sorts).
## نصبی — اصلاح قالب‌بندی مرور اسپرینت
- کامای پایانیِ فراخوانی افزودن ردیف نمایان، طبق پیام دقیق Flutter-CI در لینوکس، مک و ویندوز اضافه شد. مقایسهٔ قبل و بعد فقط همین نویسه را نشان می‌دهد. آزمون هدفمند ویژگی قبلی پاس شده بود؛ اجرای جدید و خروجی نصب جدا بررسی می‌شوند.
## سایت — اشتراک‌گذاری قالب و نتیجهٔ واقعی کپی
- کنترل‌های اشتراک‌گذاری قالب در صفحهٔ فارسی نام فارسی دارند. موفقیت فقط پس از تأیید Clipboard اعلام می‌شود و در صورت ردشدن، پیام خطا و تلاش دوباره در همان بخش دیده می‌شود. مقصد اشتراک‌گذاری و متن و مالکیت قالب عوض نشده‌اند. آزمون هدف Cypress رد و قبول کپی را با دادهٔ ساختگی بررسی می‌کند؛ منتشر نشده است.
## وب — تفاوت رول‌آپ مستقیمِ رول‌آپ با ترکیب فرمول و رول‌آپ
- طبق [راهنمای رسمی Notion](https://www.notion.com/help/relations-and-rollups)، انتخاب مستقیم یک Rollup به‌عنوان ورودی Rollup دیگر در Notion پشتیبانی نمی‌شود. این قابلیت، اگر برای هم‌بافت ساخته شود، توسعهٔ مستقلِ محصول است نه مورد لازم برای برابری با Notion. در وب هم‌بافت، مسیر جداگانهٔ ارزیابی Formula مقصد که از Rollup استفاده می‌کند وجود دارد و `rollup-formula-combinations.test.ts` به‌روزرسانی منبع و چرخه را بررسی می‌کند. این آزمون، هدف مستقیم Rollup→Rollup یا پایداری روی حساب زنده را تأیید نمی‌کند. هیچ وضعیتی در فهرست امکانات تغییر نکرد و کد محصول دست‌نخورده است.
## سایت — آماده‌شدن دکمهٔ اشتراک پیش از کلیک
- دکمه‌ها تا اتصال رفتار مرورگر غیرفعال‌اند تا ظاهرِ آماده پیش از کارکرد واقعی دیده نشود. آزمون Cypress پس از فعال‌شدن کلیک می‌کند و تعداد فراخوانی Clipboard، خطای قابل‌مشاهده و موفقیتِ تلاش دوم را جدا می‌سنجد. فراخوانی و مقصد اشتراک تغییر نکرد. نتیجهٔ اجرای جدید جدا بررسی می‌شود.
## نصبی — ترتیب عنوان تسک در جایگاه‌های همان اسپرینت
- مرور تخت نسخهٔ نصبی می‌تواند عنوان‌های بارگیری‌شده را در جایگاه‌های متعلق به همان دوره مرتب کند. جای سطرهای اسپرینت‌های دیگر و بک‌لاگ نسبت به دوره ثابت است و بک‌لاگ فقط در جایگاه‌های خودش مرتب می‌شود. عنوان ناموجود در انتهای همان مجموعه می‌ماند؛ مجوز، فیلتر و دادهٔ ذخیره‌شده عوض نشده‌اند. آزمون هدف Flutter؛ نصب و دستگاه جدا هستند.
## وب — فیلتر وضعیت فعلی در بک‌لاگ اسپرینت
- بک‌لاگ هم با ستون Checkbox از قبل تعیین‌شده، وضعیت فعلی و فیلتر ناتمام/انجام‌شده/نامشخص را نشان می‌دهد. فقط ردیف‌های قابل‌مشاهدهٔ همین نما بررسی می‌شوند؛ ردیف بارگیری‌نشده ناتمام فرض نمی‌شود و فیلتری برای نوع نامعتبر نمایش داده نمی‌شود. آزمون هدف `GridSprintOverview` با Yjs محلی، بدون تغییر داده، مجوز یا گزارش پایان دوره. این بهبود گردش عادی بک‌لاگ است و معادل قرارداد Status و انتساب Notion نیست؛ حساب زنده بررسی نشده است.
## سایت — راهنمای پیدا کردن کارهای ناتمامِ بک‌لاگ
- راهنمای فارسی از بخش پروژهٔ مرکز راهنما مستقیماً به مراحل «فقط بک‌لاگ» و شرط پیکربندی ستون تیک می‌رود. ردیف بارگیری‌نشده و دامنهٔ همین نما توضیح داده می‌شوند؛ وجود قابلیت در همهٔ نصب‌ها وعده داده نمی‌شود. مرجع اپ وب `cebea421` با آزمون `47983808461`، آزمون سایت برای لینک و متن در موبایل؛ انتشار زنده انجام نشده است.
## نصبی — بررسی صریح عمر پنجرهٔ اسپرینت بعد از انتظار
- مسیر بازکردن ردیف و پنجره‌های پایان دوره، پیش از استفاده از `BuildContext` بررسی `mounted` را صریح می‌کنند. شرط قبلی اعتبار کنترلر و نما باقی است و خودش از قبل `mounted` را می‌سنجید؛ نتیجه و مجوز نوشتن تغییر نکرده‌اند. تحلیل قبلی `47981329925` روی لینوکس/مک ۸۳۰ و ویندوز ۸۸۳ پیام اطلاعاتی، بدون خطا/هشدار و بدون بستهٔ نصب؛ شمار جدید فقط پس از تحلیل همین کامیت تأیید می‌شود.
## وب، هوش مصنوعی — آزمون تغییر قالب در انتخابِ پیشنهاد
- آزمون Slate شبیه‌سازی می‌کند که حین انتظار، متن ثابت است ولی قالب انتخاب تغییر می‌کند؛ نگهبان موجود اجازهٔ جایگزینی نمی‌دهد. این فقط آزمون مسیر فعلی است و درج جداگانهٔ تغییرها، سند زنده و فراخوانی مدل را اضافه یا تأیید نمی‌کند.
## کنسول — ایمیل ثبت‌نشده در فهرست کاربران
- ردیف بی‌ایمیل در فارسی به‌روشنی مشخص است. جست‌وجو همچنان فقط خود ایمیل را می‌خواند و در هر دو جهت مرتب‌سازی، ایمیل ناموجود آخر می‌ماند. نشانی واقعی، قرارداد اقدام‌ها و فهرست SSO تغییر نکرده‌اند. آزمون مرورگر روی کاربر ساختگی، بدون ورود به پنل زنده.
## نصبی — پاک‌سازی تحلیل اسپرینت و زیرتسک
- فقط ترتیب اعلان سه سازندهٔ Sprint و SprintPlan و بلوک صریح دو شرط `mounted` در پیام خطای زیرتسک اصلاح شد. هیچ قاعدهٔ اسپرینت، پیام، مجوز یا ذخیره تغییر نکرد. مبنای تحلیل ۸۲۳ در مک/لینوکس و ۸۷۶ در ویندوز، بدون فایل نصب؛ تأیید کاهش تازه فقط از تحلیل همین کامیت.
## وب — جلوگیری از برگشت فیلتر وضعیت قدیمی اسپرینت
- اگر ستون تیکِ وضعیت معتبر نباشد یا به ستون دیگری تغییر کند، انتخاب محلیِ همان فیلتر کنار می‌رود. برگشت ستون قبلی دیگر ردیف‌ها را با فیلتر پنهان قبلی مخفی نمی‌کند؛ هیچ فیلتر ذخیره‌شده یا تسکی تغییر نمی‌کند. آزمون هدف `GridSprintOverview` گذار Checkbox، نوع نامعتبر و برگشت Checkbox را روی بک‌لاگ می‌سنجد؛ بدون حساب زنده.
## کنسول مدیریت — توضیح حساب من برای صفحه‌خوان (۲۰۲۶-۱۲-۰۸)

- نشانی حساب مدیر با جهت چپ‌به‌راست به‌عنوان توضیح دکمهٔ «حساب من» خوانده می‌شود. بدون ایمیل، خود دکمه در دسترس می‌ماند و توضیح خالی ندارد. مقصد دکمه و رفتار دسترسی تغییری نکردند.
- آزمون رندر Askama برای ایمیل Escape‌شده و ایمیل خالی و آزمون Chrome آزمایشی برای اتصال توضیح اضافه شد؛ نتیجه با CI همان کامیت ثبت می‌شود. پنل زنده و صفحه‌خوان واقعی آزمایش نشده‌اند.
## سایت فروش — بررسی نمونهٔ فاکتور پیش از استفادهٔ واقعی (۲۰۲۶-۱۲-۰۸)

- راهنمای فارسی فاکتور توضیح می‌دهد که ماندگاری مبلغ و تفکیک دو فاکتور را در نسخه‌ای که کاربر دارد با دادهٔ آزمایشی بسنجیم؛ جمع فرمول و Rollup جدا از جمع زیرجدول بررسی می‌شود. دانلود CSV و مسیرهای وب دست نخورده‌اند.
- آزمون Cypress در عرض ۳۹۰ پیکسل متن، RTL و دانلود را می‌سنجد، نه محاسبه و ماندگاری در اپ وب یا انتشار زنده.
## وب — محاسبهٔ ستون برد پس از آماده‌شدن دادهٔ ردیف (۲۰۲۶-۱۲-۰۸)

- موقع بازیابی گروه‌بندی، ردیفِ هنوز بارگیری‌نشده با سلول خالیِ یک ردیف آماده یکی نیست. محاسبهٔ ستون ناقص نمایش داده نمی‌شود؛ ستون آماده و شمار معمول کارت‌ها مستقل می‌مانند. صفحه پس از آماده‌شدن داده همان محاسبه را به‌روز می‌کند، بدون درخواست تازه یا تغییر داده.
- آزمون Yjs در `useBoardGroupCalculations.test.tsx` دادهٔ غایب، سند بدون ردیف، سلول واقعاً خالی و ستون مستقل را می‌سنجد. مرورگر زنده و کلاد تأیید نشده‌اند.
## نسخهٔ نصبی — پاک‌سازی تحلیل محدودهٔ بلوک‌ها (۲۰۲۶-۱۲-۰۸)

- به ۱۲ شرطِ خروجِ موجود در `notion_block_range.dart` آکولاد اضافه شد؛ انتخاب، جابه‌جایی، ساخت تراکنش و نگهبان‌های ساختار عوض نشده‌اند. پیام‌های متناظر از Flutter-CI قبلی لینوکس استخراج شدند.
- شمار پیام‌های مک، لینوکس و ویندوز، گذر از دروازهٔ تحلیل و فایل نصب فقط با CI همین کامیت روشن می‌شوند. تنظیمات تحلیل عوض نشدند.
## وب — آزمون جمع ستون برد در مسیر رندر گروه

- پوشش مسیر گروهِ رندرشده در `Group.loading.test.tsx` هم اضافه شد: ستونِ بازیابی‌شده نمایان می‌ماند اما جمع جزئی نشان نمی‌دهد؛ پس از آمدن ردیف دوم، نتیجهٔ کامل نشان داده می‌شود. در گردونهٔ وب، این فایل از قبل برای اجرا انتخاب شده است.
## وب — استفاده از نوع واقعی فیلد در آزمون برد

- اجرای `48041430346` قبل از رسیدن به بررسی جمع برد به‌دلیل نبودن `FieldType` در شبیه‌ساز آزمون متوقف شد. آزمون حالا enum واقعی همان ماژول داده را می‌گیرد؛ کد محصول، رفتار مورد انتظار و تنظیمات CI تغییر نکردند. نتیجهٔ اجرای تازه هنوز جداگانه بررسی می‌شود.
## وب — تازه‌سازی جمع ستون پس از تعویض مجموعهٔ سلول‌های ردیف (۲۰۲۶-۱۲-۰۸)

- وقتی همگام‌سازی مجموعهٔ سلول‌های یک ردیف را یک‌جا جایگزین می‌کند، جمع ستون برد هم دوباره محاسبه می‌شود. هیچ داده یا تنظیمی از طرف برد نوشته نمی‌شود و تغییر سلول نامرتبط همچنان مسیر محاسبه را فعال نمی‌کند.
- آزمون رندر `Group.loading.test.tsx` یک سند واقعی Yjs را در همان نمای برد تغییر می‌دهد و جمع جدید را بررسی می‌کند. آزمون حساب زنده یا همگام‌سازی سرور نیست.
## هوش مصنوعی وب — انتخاب یک‌جای اقدام‌های نمایش‌داده‌شدهٔ جلسه (۲۰۲۶-۱۲-۰۸)

- دکمهٔ فارسی و انگلیسی فقط اقدام‌های حاضر در پیش‌نمایش همان خلاصه را انتخاب می‌کند؛ با انتخاب همه، پاک‌کردن انتخاب را نشان می‌دهد. انتخاب، اقدام پنهان را در بر نمی‌گیرد و به‌تنهایی چیزی کپی، ذخیره یا برای مدل ارسال نمی‌کند. راهنمای [Notion Notetaker](https://www.notion.com/releases/2026-12-01) از ساخت وظیفه می‌گوید؛ این مسیر پیش‌نمایش، وظیفه نمی‌سازد.
- آزمون `AIMeetingBlock.summary.test.tsx` انتخاب و پاک‌کردن، رد یک مورد و کپی صریح چک‌لیستِ باقی‌مانده را با خلاصهٔ ساختگی می‌سنجد. حساب و سرویس زنده آزمایش نشده‌اند.
## نسخهٔ نصبی — پاک‌سازی تحلیل دستورهای ساختاری و بلوک همگام (۲۰۲۶-۱۲-۰۸)

- به ۱۲ شرطِ خروجِ موجود در میان‌برهای ساختاری و بلوک همگام آکولاد اضافه شد. ترتیب شرط‌ها، guard دسترسی و خروج زودهنگام، ویرایش یا همگام‌سازی تغییر نکردند. موارد از گزارش تحلیل لینوکس همان شاخه استخراج شدند.
- نتیجهٔ بیلد هر سکو و امکان ساخت فایل نصب باید از CI این کامیت بررسی شود؛ تنظیمات تحلیل عوض نشدند.
## سایت فروش — راهنمای چک‌لیست اقدام‌های جلسه (۲۰۲۶-۱۲-۰۸)

- راهنمای فارسی پیگیری جلسه نحوهٔ انتخاب یک‌جای اقدام‌های نمایش‌داده‌شده و کپی چک‌لیست منتخب را در نسخه‌ای که این کنترل را دارد توضیح می‌دهد. انتخاب، کپی خودکار یا ایجاد تسک نیست؛ مسئول و موعد دستی‌اند. فایل CSV و صفحهٔ تعرفه‌ها تغییر نکردند.
- آزمون مرورگر در ۳۹۰ پیکسل متن، محدودیت قابلیت و پیوند CSV موجود را بررسی می‌کند. این بررسی اثبات انتشار سایت یا نسخهٔ زندهٔ اپ وب نیست.
## نسخهٔ نصبی — رفع هفت پیام تحلیل‌گر در نمای موبایل

- در `more_bottom_sheet.dart`، `bottom_sheet_view_item.dart`، `database_view_list.dart`، `mobile_space.dart` و `mobile_space_tab.dart` فقط آکولاد هفت شرط تک‌دستور افزوده شد؛ شرط‌ها، ترتیب بررسی و رفتار رابط تغییر نکردند. مبنا تشخیص‌های قانون `curly_braces_in_flow_control_structures` در Flutter CI شمارهٔ `48057920538` است. اجرای CI این تغییر و ساخت نصاب هنوز تأیید نشده‌اند.
## کنسول هم‌بافت — نام قالب کنار پیوندهای ردیف برای صفحه‌خوان

- پیوندهای «پیش‌نمایش» و «ویرایش اطلاعات قالب» در فهرست مدیریت قالب، نام موجود همان ردیف را با `aria-describedby` و جهت مستقل `bdi` توصیف می‌کنند. نام خالی توصیف معلق ندارد. نشانی‌ها، عملیات و مجوزها دست نخورده‌اند. بررسی Askama و Chrome با دادهٔ ساختگی اضافه شد؛ نتیجهٔ CI، صفحه‌خوان واقعی و کنسول زنده هنوز تأیید نشده‌اند.
## سایت فروش هم‌بافت — پیدا کردن راهنمای پیگیری جلسه از جست‌وجوی کمک

- جست‌وجوی فارسی راهنما، موضوع «پیگیری جلسه» را پیدا می‌کند و دو راهنمای موجود فیلتر زمانی متن و کپی چک‌لیست را جدا نشان می‌دهد. قابلیت اپ تغییر نکرد و ساخت خودکار تسک یا یادآوری ادعا نمی‌شود. آزمون ۳۹۰ پیکسلی مسیر جست‌وجو تا بخش دقیق راهنما را بررسی می‌کند؛ CI و انتشار زنده هنوز تأیید نشده‌اند.
## وب — تاریخ نامعتبر در محاسبهٔ ستون برد

- محاسبهٔ تاریخ ستون برد، زمان خالی یا خارج از بازهٔ قابل‌نمایش JavaScript را کنار می‌گذارد تا یک تاریخ خراب باعث خطای نمایش ستون نشود. اعداد و تاریخ‌های معتبر دست نخورده‌اند. آزمون رندر `Group` با ردیف ساختگی، خروجی خالی و به‌روزشدن با تاریخ معتبر را بررسی می‌کند. نتیجهٔ CI و انتشار زنده هنوز تأیید نشده‌اند.
## هوش مصنوعی وب — عنوان‌های فارسی فهرست اقدام‌های جلسه

- پیش‌نمایش، فهرست زیر عنوان‌های صریح «اقدام‌ها»، «اقدام‌های جلسه»، «اقدامات جلسه» و «موارد پیگیری» را هم می‌خواند، از جمله نگارش با ی عربی. متن عادی، فهرست زیر عنوان‌های دیگر و ارجاع‌ها وارد پیش‌نمایش نمی‌شوند. آزمون رندر خلاصهٔ ساختگی برای هر عنوان اضافه شد؛ بدون ساخت تسک، نوشتن سند یا درخواست مدل. نتیجهٔ CI و انتشار زنده هنوز تأیید نشده‌اند.
## نسخهٔ نصبی — رفع پانزده پیام تحلیل‌گر نماهای دیتابیس

- در `feed_page.dart`، `timeline_page.dart` و `row_document_preview.dart` آکولاد پانزده شرطی اضافه شد که Flutter CI شمارهٔ `48079428844` گزارش کرده بود. شرط‌ها، ترتیب، اجرا و دسترسی‌ها تغییری نکردند. نتیجهٔ اجرای تازه و فایل نصب هنوز تأیید نشده‌اند.
## کنسول هم‌بافت — نمایش فارسی عنوان و توضیح ثبت‌نشدهٔ قالب

- اگر عنوان یا توضیح یک قالب واقعاً خالی یا فقط فاصله باشد، فهرست کنسول پیام فارسی جدا نمایش می‌دهد. نام واقعی همچنان جهت مستقل دارد و جای‌خالی به‌عنوان نام قالب به پیوندها نسبت داده نمی‌شود. آزمون رندر Askama وضعیت خالی و نام واقعی را می‌سنجد؛ مسیرها، داده و عملیات تغییری نکردند. CI و انتشار زنده هنوز تأیید نشده‌اند.
## سایت فروش هم‌بافت — گونه‌های رایج جست‌وجوی راهنمای جلسه

- جست‌وجوی فارسی راهنما «چکلیست» بدون فاصله، «مارکداون» و واژه‌های Markdown و transcript را به همان موضوع پیگیری جلسه می‌رساند؛ متن صفحه فارسی و مسیرها ثابت‌اند. آزمون موبایل دو نگارش را آزمایش می‌کند. نتیجهٔ CI و انتشار زنده هنوز تأیید نشده‌اند.
## نسخهٔ نصبی — رفع پانزده پیام تحلیل‌گر مسیر نظرهای سند

- در `document_comments.dart`، `document_discussion_markers.dart`، `discussion_text_anchor.dart` و `document_discussion_navigation.dart` فقط آکولاد پانزده شرط گزارش‌شده در Flutter CI شمارهٔ `48103474263` اضافه شد. بررسی دسترسی، ترتیب اجرا، مسیر نظرها و تنظیم تحلیل‌گر تغییری نکردند. نتیجهٔ اجرای تازه و فایل نصب هنوز تأیید نشده‌اند.
## هوش مصنوعی وب — شمار اقدام‌های انتخاب‌شدهٔ جلسه

- پیش‌نمایش، شمار انتخاب‌شده‌ها از موارد قابل‌مشاهدهٔ همین خلاصه را با عدد محلی و `role=status` نشان می‌دهد. انتخاب، پاک‌کردن و حذف یک مورد عدد را تازه می‌کنند؛ مورد پنهان، ارسال مدل، نوشتن سند یا ساخت تسک اضافه نشده. آزمون رندر ساختگی صفر، انتخاب همه و حذف یک مورد را بررسی می‌کند؛ CI و انتشار زنده هنوز تأیید نشده‌اند.
