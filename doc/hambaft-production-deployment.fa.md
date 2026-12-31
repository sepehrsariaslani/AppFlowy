## انتشار بارگذاری جداگانهٔ صفحه‌های کنسول — ۲۰۲۶-۱۲-۳۱

- commit `5f9c6ceae16fbbd3c2ced4a3ed8448d7bb9e1e4d` روی `main` و `origin/main` منتشر شد. image فعال `hambaft/admin-frontend:main-5f9c6ceae1-console` با شناسهٔ `sha256:63e27ed7e75b52e492c7e6c9c5cacb5932671efb2c5d4eb5b4929099c973c767` است. با Buildx `v0.37.2` و BuildKit `v0.26.2` از `services/cloud-legacy/admin_frontend/Dockerfile.monorepo` ساخته شد؛ build کامل release به‌علت LTO حدود ۱۹ دقیقه و ۳۵ ثانیه طول کشید. SHA-256 باینری `admin_frontend` برابر `65b18ef5163bb5870c96063fcca7d4402b88dee89af22eb84d96d1ce0e79dd4f` است.
- خروجی داخل image با `console-ui/dist` بایت‌به‌بایت تطبیق دارد: ۴۱ فایل. فقط `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شد؛ هیچ migration یا تغییر Cloud/داده انجام نشد. هشدار orphan مربوط به `hambaft_file_explorer` بود و این کانتینر حذف یا بازسازی نشد.
- پیش از تغییر، override و stage در `/root/.local/state/hambaft/console-release-main-5f9c6ceae1/` با پوشه `0700` و فایل `0600` پشتیبان شدند. hash override پیشین `0efc79e673d00e97d19b88c3109697679127e085a89b76ed6f477c411a3f3000` و فعال `d8eabd7b3aaa4f0739e70e50a411e25bb93487f7f36cb7f197b8611a9e4505cc` است؛ stage پیشین و فعلی هر دو `fe08fe2bb175619f72265c4fc31553db924ee45927f60603aeeb88f1c918d946` است. `config --quiet` و dry-run موفق شدند و تنها سرویس کنسول را برای recreate نشان دادند.
- بررسی زنده: `https://console.hambaft.ir/console/web/login` برابر `200` و فارسی/RTL است؛ `/console/web/admin/home` بدون نشست به ورود `303` می‌دهد. همهٔ ۴۱ فایل در `/console/assets/console-ui/` با فایل محلی برابرند. کانتینر کنسول running با restart صفر است؛ Core و MinIO healthy با restart صفر ماندند. image مستقیم قبلی `hambaft/admin-frontend:main-361e8bdab5-console` برای rollback حفظ شد.
- بررسی کد: `pnpm test` برابر UI `66/66` و Node `4/4`؛ `pnpm typecheck`؛ `pnpm build` با ۳٬۰۸۶ ماژول؛ `git diff --check` موفق‌اند. chunk `console-page.js` برابر `245.44 kB`، `console-TextInput.js` برابر `30.87 kB` و `console-app.js` برابر `293.71 kB` است. نشست واقعی مدیر و نمای ۳۹۰px با مرورگر مجزا در دسترس نبودند.
- rollback: در `/root/hambaft-deployment/cloud`، فایل override را از `/root/.local/state/hambaft/console-release-main-5f9c6ceae1/hambaft.override.yml.before` برگردانید، سپس `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` و `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml up -d --no-deps --force-recreate --pull never hambaft_admin_frontend` را اجرا کنید. image قبلی بالا موجود است؛ stage و داده‌ها را بازنگردانید.

## انتشار خوانایی نوار کنسول موبایل — ۲۰۲۶-۱۲-۳۱

- commit `361e8bdab5df488240f8b1881e03c3035cf5d22e` از `main` منتشر شد. image فعال `hambaft/admin-frontend:main-361e8bdab5-console` با شناسهٔ `sha256:a2ecb5c6d477157a24cb78fea11ec2c43b3a5a32e700a6590fc5aaae1aeccff8` از image قبلی `main-95e794ea4e-console` و bundle Vite همان commit ساخته شد؛ فقط `hambaft_admin_frontend` بازسازی شد. Core و MinIO healthy ماندند و orphan `hambaft_file_explorer` حفظ شد.
- Compose پیش از انتشار در `/root/.local/state/hambaft/console-release-main-361e8bdab5/` پشتیبان شد؛ پوشه `0700` و فایل‌های override/stage `0600` هستند. hash override قبلی `9990967456c65830f2b0ca5848859974b63f5c8a91b485940d21eb80ba26160b`، hash stage پیشین و فعلی `fe08fe2bb175619f72265c4fc31553db924ee45927f60603aeeb88f1c918d946` و hash override فعال `0efc79e673d00e97d19b88c3109697679127e085a89b76ed6f477c411a3f3000` است. `docker compose config --quiet` و dry-run موفق شدند؛ dry-run فقط همین سرویس را برای بازسازی نشان داد.
- ورود عمومی `200` با `<html lang="fa" dir="rtl">`، صفحهٔ محافظت‌شدهٔ خانه بدون نشست `303` به login و همهٔ ۳۳ فایل زیر `/console/assets/console-ui/` بایت‌به‌بایت برابر build محلی‌اند. container running با restart صفر است.
- آزمون UI `66/66`، Node `4/4`، `pnpm typecheck`، build با ۳٬۰۸۳ ماژول و `git diff --check` موفق‌اند. نشست مدیر و Chrome مجزای آزمایشی فراهم نبود؛ نمای ۳۹۰px و خطاهای fragment در نشست واقعی پس از انتشار end-to-end تأیید نشده‌اند.
- rollback: override را از `/root/.local/state/hambaft/console-release-main-361e8bdab5/hambaft.override.yml.before` به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، Compose را با `config --quiet` بررسی و فقط `hambaft_admin_frontend` را با `hambaft/admin-frontend:main-95e794ea4e-console` بازسازی کنید. فایل stage و داده‌ها را بازنگردانید.

## انتشار بوم شاخه‌ای نمای ذهن‌نقشهٔ صفحه — ۲۰۲۶-۱۲-۳۱

- commit `6eefea731b54c2798feaef808d875218cddf9d86` روی `main` منتشر شد. نسخهٔ فعال در `/srv/hambaft/web-main-6eefea731b-page-mindmap-canvas` است؛ build تازه ۳٬۰۳۵ فایل داشت و با دارایی‌های release پیشین `/srv/hambaft/web-main-0b2bd0b13d-help-retry` ترکیب شد تا تب‌های باز assetهای قبلی را هم داشته باشند. inventory کامل ۸٬۳۱۳ فایل و ۳۸۲٬۵۶۶٬۵۳۸ بایت در `/root/.local/state/hambaft/web-inventories/6eefea731b-page-mindmap-canvas.json` ثبت شد.
- پیش از انتشار، `hambaft.stage.yml` در `/root/.local/state/hambaft/page-mindmap-canvas-release-6eefea731b/hambaft.stage.yml.before` با مجوز فایل `0600` پشتیبان شد. hash قبلی `aacb166f019c6f05e6afdde09e06b394934d1b074dde9c5d5208749591d32ef1` و hash فعال `fe08fe2bb175619f72265c4fc31553db924ee45927f60603aeeb88f1c918d946` است. Compose `config --quiet` و dry-run موفق شدند؛ فقط `appflowy_web` با `--no-deps --force-recreate --pull never` بازسازی شد. Core و Agent دست‌نخورده ماندند و orphan `hambaft_file_explorer` حفظ شد.
- Jest متمرکز `18/18`، ترجمهٔ فارسی `2/2`، Prettier، `git diff --check` و build کامل وب موفق‌اند. ESLint متمرکز به سقف ۱۸۰ ثانیه رسید؛ اجرای کامل `NODE_OPTIONS=--max-old-space-size=4096 pnpm type-check` با exit `137` به‌علت محدودیت حافظهٔ میزبان کشته شد. صفحهٔ اصلی و worker studio، file explorer، print editor و agent studio همگی HTTPS `200` دادند؛ bundle اصلی و فایل‌های fa/en با hash build محلی برابرند. نشست واقعی کاربر برای پذیرش تعاملی در دسترس نبود.
- rollback: فایل پشتیبان بالا را به `/root/hambaft-deployment/cloud/hambaft.stage.yml` برگردانید، Compose را با `config --quiet` بررسی کنید و فقط `appflowy_web` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. release قبلی و دارایی‌هایش حفظ شده‌اند.

## انتشار بازیابی خطای درخواست پشتیبانی کاربر — ۲۰۲۶-۱۲-۳۱

- commit نهایی `0b2bd0b13d78aaf61b8ee78855bb27d049c4a4b2` روی `origin/main` است. build از snapshot کد commit `bd48995cd1` انجام شد؛ commit نهایی فقط مستندات را نسبت به کد build تغییر می‌دهد. release در `/srv/hambaft/web-main-0b2bd0b13d-help-retry` ساخته شد؛ inventory شامل ۷٬۷۳۳ فایل و ۳۵۲٬۶۳۷٬۹۹۵ بایت است. دارایی‌های قبلی برای تب‌های باز حفظ شدند.
- پیش از تغییر، `hambaft.stage.yml` در `/root/.local/state/hambaft/0b2bd0b13d-help-retry/hambaft.stage.yml.before` با پوشهٔ `0700` و فایل `0600` پشتیبان شد؛ hash قبلی `93affba0991559d9eef7d38e78b90e1435e4989cd66c0d75854993bfd850c412` و hash فعال `aacb166f019c6f05e6afdde09e06b394934d1b074dde9c5d5208749591d32ef1` است. Compose `config --quiet` و dry-run موفق شدند و فقط `appflowy_web` با `--no-deps --force-recreate --pull never` بازسازی شد. Core، Agent و داده‌ها تغییر نکردند؛ orphan `hambaft_file_explorer` حفظ شد.
- `appflowy_web` running و بدون restart است. `/`، worker studio، file explorer، print editor و agent studio با HTTPS پاسخ `200` دادند. index، JS/CSS ورودی، AppRouter و ترجمه‌های fa/en با release بایت‌به‌بایت برابرند. نشست احرازشده برای آزمون واقعی ارسال یا بازیابی تیکت در دسترس نبود.
- بررسی‌های کد: آزمون Help `4/4`، پوشش ترجمهٔ فارسی `2/2`، Prettier فایل آزمون و build کامل موفق‌اند. type-check با سقف پیش‌فرض OOM شد و تلاش ۳ گیگابایتی با کد `143` متوقف شد؛ ESLint متمرکز نیز بدون خروجی متوقف شد. محدودیت‌ها به‌عنوان چک ناموفق ثبت شده‌اند.

## انتشار سبک‌سازی chunkهای کنسول — ۲۰۲۶-۱۲-۳۱

- commit `95e794ea4ec0ad7ce84f84267ab810c5f0c55676` از `main` منتشر شد. image فعال `hambaft/admin-frontend:main-95e794ea4e-console` با ID `sha256:b59e9d1b2887b8a0afe72556ed4e858d5bd43a6cdff5827009afc78e05c873fd` است و از base قبلی `main-20c2498648-console` به‌همراه `dist` همین commit ساخته شد. فقط `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شد؛ Core، Cloud، MinIO، وب اصلی و داده‌ها تغییر نکردند.
- فایل‌های Compose پیش از تغییر در `/root/.local/state/hambaft/console-release-main-95e794ea4e/` با پوشهٔ `0700` و فایل‌های `0600` پشتیبان شدند. hash override پیشین `c4276d051690ee4d46755efce0af7773326d759ef47b8a2209a612445e810852` و stage `93affba0991559d9eef7d38e78b90e1435e4989cd66c0d75854993bfd850c412` است؛ override فعال `9990967456c65830f2b0ca5848859974b63f5c8a91b485940d21eb80ba26160b` شد و stage تغییر نکرد. Compose `config --quiet` و dry-run موفق‌اند؛ dry-run فقط کنسول را برای recreate نشان داد و orphan `hambaft_file_explorer` حفظ شد.
- بررسی زنده: login عمومی `200` با فارسی/RTL، خانه بدون نشست `303` به login، و هر ۳۳ فایل زیر `/console/assets/console-ui/` بایت‌به‌بایت با `console-ui/dist` تطبیق دارند. با درخواست `Accept-Encoding: gzip`، `console-page.js`، `console-page3.js` و `console-TextInput.js` پاسخ `200` و Content-Length کامل `342077`، `67706` و `465747` بایت دارند و `Content-Encoding` نمی‌فرستند. پنل running با restart صفر، Core و MinIO healthy هستند.
- بررسی کد: `pnpm test` در اجرای عادی React `66/66` و Node `4/4`، `pnpm typecheck`, `pnpm build` (۳٬۰۸۳ ماژول) و `git diff --check` موفق‌اند. chunk ورودی از `558.47 kB` به `342.07 kB` کاهش یافته است. نشست مدیر در دسترس نبود؛ پذیرش واقعی صف/رخداد/تحلیل و نمای موبایل انجام نشده است.
- rollback: `hambaft.override.yml` را از `/root/.local/state/hambaft/console-release-main-95e794ea4e/hambaft.override.yml.before` به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، Compose را با `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` بررسی کنید و فقط `hambaft_admin_frontend` را با `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml up -d --no-deps --force-recreate --pull never hambaft_admin_frontend` بازسازی کنید. image قبلی `hambaft/admin-frontend:main-20c2498648-console` محفوظ است؛ stage و داده‌ها را بازنگردانید.

## انتشار خلاصهٔ آمار داشبورد کنسول — ۲۰۲۶-۱۲-۳۱

- commit `20c24986482ea9a55b2822bc616bbd0fc94217b5` با image `hambaft/admin-frontend:main-20c2498648-console` (`sha256:5238ea28d9fc6a7fe3f15edb64fb9d03bf381d5c6c5513b240d54f2ec58b1c39`) روی `console.hambaft.ir` فعال شد. چون فقط bundle React/CSS کنسول تغییر کرده بود، `dist` build‌شده از commit جدید روی image پیشین `main-569e09f1ef-console` لایه‌بندی شد؛ فقط `hambaft_admin_frontend` بازسازی شد.
- backup در `/root/.local/state/hambaft/console-release-main-20c2498648/` با پوشهٔ `0700` و فایل‌های `0600` است. hash override پیشین `44c3589fe475c9cde1ac1531a3127c69aded9ea93fafeccc265fa5dcc796b185`، hash stage `93affba0991559d9eef7d38e78b90e1435e4989cd66c0d75854993bfd850c412` و hash override فعال `c4276d051690ee4d46755efce0af7773326d759ef47b8a2209a612445e810852` است. Compose config و dry-run موفق شدند؛ orphan `hambaft_file_explorer` حفظ شد.
- login عمومی `200` و `<html lang="fa" dir="rtl">` است؛ مسیرهای محافظت‌شدهٔ workspace usage/imports/commerce/analytics بدون نشست `303` به ورود می‌روند. `console-app.js` با اندازهٔ `293680` بایت و SHA-256 `a462681a809729709b4de34c2eb06954ba2ac03c00760b0ec296545e27dd029c` و CSS با اندازهٔ `396099` بایت و SHA-256 `8b1c10e245f8478bfb0818a28d9a856268313ee9f4fd4d358d4e01d8d25bcd97` با فایل‌های داخل image برابرند؛ هر دو بدون `Content-Encoding` کامل پاسخ می‌دهند. کانتینر running با restart صفر است.
- rollback: `hambaft.override.yml` را از `/root/.local/state/hambaft/console-release-main-20c2498648/hambaft.override.yml.before` برگردانید، Compose را با `config --quiet` بررسی کنید و فقط `hambaft_admin_frontend` را با image حفظ‌شدهٔ `hambaft/admin-frontend:main-569e09f1ef-console` بازسازی کنید. فایل `hambaft.stage.yml` و داده‌ها را بازنگردانید.

## رفع خطاهای صفحه‌های مدیریت و داشبورد موبایل کنسول — ۲۰۲۶-۱۲-۳۱

- commit `414786ea26` از `main` روی `origin/main` منتشر شد. image فعال کنسول `hambaft/admin-frontend:main-414786ea26-console` با شناسهٔ `sha256:7f6645b877f82a09619349db13c680b4c0d229f231ba8e28e91391f58345da27` است؛ image قبلی `main-0ace607522-console` با شناسهٔ `sha256:e0a188dd31fbfb7fe239ebbe0c0496741da8985fe9fa06caa7ce9f222080021e` برای rollback حفظ شده است. فقط `hambaft_admin_frontend` بازسازی شد؛ Core healthy ماند، migration/تغییر داده‌ای انجام نشد و orphan `hambaft_file_explorer` حفظ شد. image از سورس commit ساخته شد؛ build profile release با `opt-level=3` و LTO خاموش بود چون LTO روی میزبان بیش از حد کند شد.
- پشتیبان override و stage پیش از انتشار در `/root/.local/state/hambaft/console-release-main-414786ea26` با پوشهٔ `0700` و فایل‌های `0600` ذخیره شد. hashهای پیش از انتشار به‌ترتیب `0f8a60ef7bab5f9456ebd0f212c08ae14c4a6d8c9fcc5da36db0392ff45bb326` و `778de76cbf230eff6bbedbf9a1b096c9e4e2317aeea6cdb46da197f3a02a960b` بودند؛ hash override فعال `a7e576bfd650c9d3a90bd3cc34fe8e52379e3a2600fefd0b3ab8ed20a19678ca` است. هم‌زمان یک انتشار مستقل وب فایل `hambaft.stage.yml` را عوض کرد و hash فعلی آن `f59e55189604aca1c6bd8857d73d7037f749ed85b2f15a97c5a2e7c267ccfa09` است؛ برای rollback کنسول، stage فعلی را بازگردانی نکنید. Compose `config --quiet` موفق شد و dry-run فقط کنسول را برای recreate نشان داد.
- بررسی HTTPS: `/` برابر `302` به `/console`، `/console` برابر `308` به `/console/web`، ورود `200` با `<html lang="fa" dir="rtl">`; `/console/web/home` و fragmentهای workspace-usage/imports/commerce بدون نشست `303` به ورود می‌دهند. هر ۲۴ فایل `console-ui/dist` (index و assetها، شامل فونت‌ها) با پاسخ عمومی دامنه بایت‌به‌بایت برابرند و هیچ اختلافی در طول پاسخ نبود. Container running با restart count صفر است؛ Core healthy است.
- بررسی‌ها: پنل React `64/64`، قالب/ترجمهٔ Node `4/4`، Rust `41/41` و رندر `37/37`، `pnpm typecheck`, `pnpm build`, rustfmt هدفمند، JSON و `git diff --check` موفق‌اند. هشدار Vite برای chunk بزرگ‌تر از `500 kB` باقی است. نشست مدیر production موجود نبود؛ پاسخ داخل صفحه و چیدمان پس از ورود واقعی پذیرفته نشد. شکست Cloud APIهای upstream برطرف نشده و BFF آن‌ها را به وضعیت fail-soft فارسی تبدیل می‌کند.
- rollback: مقدار `hambaft_admin_frontend.image` را از `/root/.local/state/hambaft/console-release-main-414786ea26/hambaft.override.yml` برگردانید تا روی `hambaft/admin-frontend:main-0ace607522-console` باشد؛ فایل `hambaft.stage.yml` را دست نزنید. سپس `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` و `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml up -d --no-deps --force-recreate --pull never hambaft_admin_frontend` را اجرا کنید.

## انتشار بلوک قابل‌ویرایش نقشهٔ ذهنی — ۲۰۲۶-۱۲-۳۱

- commit `d5a3cd330a939e5bad94d311218f26a7c7a531bc` از `main` روی `https://app.hambaft.ir` منتشر شد. build کامل از همین commit ساخته و در `/srv/hambaft/web-main-d5a3cd330a-mindmap-block` فعال شد. inventory شامل ۵٬۴۲۸ فایل و ۲۳۶٬۹۷۹٬۸۷۰ بایت در `/root/.local/state/hambaft/web-inventories/d5a3cd330a-mindmap-block.json` است؛ assetهای مسیر قبلی `/srv/hambaft/web-main-bd7a34ddf6-print-rowdoc` برای تب‌های باز حفظ شدند.
- پیش از تغییر mount، `hambaft.stage.yml` در `/root/.local/state/hambaft/mindmap-block-release-d5a3cd330a/hambaft.stage.yml` با مجوز `0600` پشتیبان شد؛ hash پیشین `f59e55189604aca1c6bd8857d73d7037f749ed85b2f15a97c5a2e7c267ccfa09` و hash فعال `793526df3e01b948d07beac473d7d57d7e1349ce006445b2f21623983356aa51` است. Compose `config --quiet` موفق شد و فقط `appflowy_web` بازسازی شد؛ orphan `hambaft_file_explorer` حفظ شد. Core و Agent سالم ماندند و restart count آن‌ها صفر است؛ migration یا تغییر داده نداشتیم.
- صفحهٔ اصلی، ورودی JS، قطعهٔ lazy-load و فایل‌های ترجمهٔ فارسی/انگلیسی از HTTPS عمومی پاسخ `200` دادند و byte-for-byte با release تطبیق کردند. `worker-studio`, `astryx-file-explorer`, `astryx-print-editor` و `agent-studio` هم `200` هستند.
- آزمون متمرکز `5/5` suite و `66/66` تست، پوشش ترجمهٔ فارسی `2/2`، `git diff --check` و build کامل وب موفق‌اند. هشدارهای build دربارهٔ configLoader، فونت runtime، chunkهای بزرگ و importهای کم‌اثر باقی‌اند. نوع‌سنجی محدود فقط خطاهای موجود در ماژول‌های نامرتبط را گزارش کرد؛ نوع‌سنجی کامل با exit 137 از فشار حافظه متوقف شد و ESLint متمرکز هم به‌علت مصرف منابع تکمیل نشد.
- rollback: پشتیبان stage را به `/root/hambaft-deployment/cloud/hambaft.stage.yml` برگردانید، Compose `config --quiet` را بررسی و فقط `appflowy_web` را بازسازی کنید. مسیر قبلی و assetهایش تا پایان پذیرش نگه‌داری می‌شوند. پذیرش با سند و نشست واقعی کاربر، همگام‌سازی هم‌زمان دو کاربر و آزمون موبایل در این انتشار انجام نشده است.

## اصلاح چاپ زیرجدول و ردیف‌های فاکتور — ۲۰۲۶-۱۲-۳۱

- commit `bd7a34ddf69e25f3bfb674d1d1dbe20b24a3e1da` در `/srv/hambaft/web-main-bd7a34ddf6-print-rowdoc` فعال است. خروجی از snapshot همان commit ساخته شد و assetهای release قبلی برای تب‌های باز حفظ شدند. inventory کامل `/root/.local/state/hambaft/web-inventories/bd7a34ddf6-print-rowdoc.json`، ۴٬۸۴۸ فایل دارد.
- `docker compose config --quiet` موفق بود و فقط `appflowy_web` بازسازی شد. `/`، bundle `Database-BV00ywOL.js`، `AppRouter-xoBbJlxz.js`، CSS/ترجمه و ورودی چهار استودیوی چاپ/فایل/ورکر/ایجنت از HTTPS عمومی `200` و byte-for-byte با release برابر شدند. Core و Agent healthy ماندند؛ migration و تغییر داده نداشتیم.
- build کامل موفق شد؛ هشدارهای موجود دربارهٔ chunkهای بزرگ، فونت runtime، Browserslist، configLoader، CSS مبهم و importهای کم‌اثر باقی است. آزمون چاپ `6/6` موفق؛ ESLint متمرکز به‌علت مصرف حافظه کامل نشد و type-check کامل اجرا نشد. چاپ با نشست خصوصی کاربر در این انتشار پذیرفته نشده است.
- برای rollback، `/root/.local/state/hambaft/print-row-id-release-bd7a34ddf6/hambaft.stage.yml` را به `/root/hambaft-deployment/cloud/hambaft.stage.yml` برگردانید، Compose `config --quiet` را بررسی و فقط `appflowy_web` را بازسازی کنید. مسیر قبلی `/srv/hambaft/web-main-57b8d3b115-page-mindmap` نگه داشته شده است.

## انتشار نمای ذهن‌نقشهٔ صفحه — ۲۰۲۶-۱۲-۳۱

- commit `57b8d3b1159ad8afb0911d04b9cc104dcdcd99e7` از `main` روی `https://app.hambaft.ir` منتشر شد. build از همین commit و submodule ثبت‌شدهٔ Astryx موفق شد. خروجی فعال `/srv/hambaft/web-main-57b8d3b115-page-mindmap` و inventory آن `/root/.local/state/hambaft/web-inventories/57b8d3b115-page-mindmap.json` است. ۳٬۰۳۴ فایل build با محتوا تطبیق دارند؛ inventory نهایی ۴٬۲۴۴ فایل دارد و assetهای release قبلی برای تب‌های باز حفظ شدند.
- پیش از تغییر، `hambaft.stage.yml` در `/root/.local/state/hambaft/page-mindmap-release-57b8d3b115/hambaft.stage.yml` با mode پوشه `0700` و فایل `0600` پشتیبان شد؛ hash پیشین `731e3eea21d851e38667b3e4968fd6427ecad36e7910d13d97a8a0c5582841c5` و hash فعال `778de76cbf230eff6bbedbf9a1b096c9e4e2317aeea6cdb46da197f3a02a960b` است. Compose `config --quiet` موفق شد؛ فقط `appflowy_web` بازسازی شد. هشدار orphan مربوط به `hambaft_file_explorer` بود و کانتینر حفظ شد. Agent، Core، Cloud و پایگاه داده تغییر نکردند؛ migration لازم نبود.
- بررسی HTTPS با cache-buster: `/`, `/worker-studio/index.html`, `/astryx-file-explorer/index.html`, `/astryx-print-editor/index.html` و `/agent-studio/index.html` همگی `200` و بایت‌به‌بایت برابر build هستند. ورودی‌های JS/CSS بخش‌ها و دارایی فارسی دارای برچسب «نقشهٔ ذهنی» تطبیق شدند. `appflowy_web` running با restart صفر؛ Agent و Core healthy با restart صفر؛ سلامت عمومی Core و سلامت داخلی Agent هر دو `200`.
- build با هشدار اندازهٔ chunkهای بزرگ، Browserslist قدیمی، کلاس‌های CSS مبهم، فونت‌های runtime و dynamic importهای ناکارآمد تمام شد. آزمون‌های تغییر `10/10`, ترجمهٔ فارسی `2/2`, lint متمرکز و Prettier موفق‌اند؛ type-check کامل اجرا نشد. پذیرش تعاملی نقشه در سند واقعی با نشست کاربر هنوز باقی است.
- rollback: فایل stage را از `/root/.local/state/hambaft/page-mindmap-release-57b8d3b115/hambaft.stage.yml` به `/root/hambaft-deployment/cloud/hambaft.stage.yml` برگردانید؛ `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و فقط `appflowy_web` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. مسیر قبلی `/srv/hambaft/web-main-307a1d94aa-graph` نگه داشته شده است.

## انتشار تلاش دوباره برای فهرست‌های کنسول — ۲۰۲۶-۱۲-۳۱

- commit `908fe07e7bddd5b287d5b6ecad43bfbf08f49582` روی `main` و `origin/main` است. image فعال کنسول `hambaft/admin-frontend:main-908fe07e7b-console` با ID `sha256:c5bb2a851c4756ccb52e3a97d70593c2112e91fd6573495eafe6eea76a6b1d56` است؛ image قبلی `main-3fc81c2721-email-health` با ID `sha256:3da8d2d70f881d4ba58fce3b84bfbc3dd632e15926b57ea3631e9691112b2961` برای rollback حفظ شد. چون commit فقط React کنسول را تغییر می‌داد، image جدید از bundle ساخته‌شده و باینری Rust بدون تغییر image قبلی ساخته شد؛ فقط `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شد. Core، PostgreSQL، Agent و وب اصلی تغییر نکردند.
- پشتیبان تنظیمات پیش از تغییر در `/root/.local/state/hambaft/console-release-main-908fe07e7b` با مجوز پوشه `0700` و فایل‌ها `0600` است. hash پیش از تغییر override برابر `f62550b17ed765028d83486c167252fe4e0bb3fd5ecd424e1cbecf424b0b4c92` و stage برابر `c0802065a6a5612b514eda73d2600e79bbe1c7f09bec7195a2d4beaa8a1bee5f` است؛ پس از تغییر hash override `8f72c728909f3f8b9cf992f241de31e46ab78fa5efda62ee9353ac92b962462e` شد. `docker compose config --quiet` و dry-run موفق بودند. هشدار orphan مربوط به `hambaft_file_explorer` بود و این سرویس حفظ شد.
- بررسی زنده: container جدید `running` با restart count صفر؛ Core healthy. `/console/web/login` با `200` و `<html lang="fa" dir="rtl">` پاسخ داد؛ fragmentهای workspaces، invitations و guests بدون نشست `303` به ورود رفتند. هر ۲۴ فایل `console-ui/dist` (۲۳ فایل زیر `assets/` و `index.html`) با URL عمومی بایت‌به‌بایت برابر بودند و طول پاسخ هم با `Content-Length` تطبیق داشت. نشست مدیر production فراهم نبود، پس کلیک واقعی تلاش دوباره پس از ورود بررسی نشد.
- آزمون‌ها: `pnpm test` برابر UI `58/58` و قرارداد login/template/translation `4/4`، `pnpm typecheck`، `pnpm build` و `git diff --check` موفق‌اند. هشدار اندازهٔ chunk بالای `500 kB` در Vite باقی است.
- rollback: `hambaft.override.yml` و `hambaft.stage.yml` را از پوشهٔ backup بالا به `/root/hambaft-deployment/cloud` برگردانید؛ `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و سپس فقط `hambaft_admin_frontend` را با image حفظ‌شدهٔ `hambaft/admin-frontend:main-3fc81c2721-email-health` بازسازی کنید.

## انتشار وضعیت SMTP و ارسال آزمایشی ایمیل — ۲۰۲۶-۱۲-۳۰

- commit `3fc81c2721b10f357eb427f397283ca7b59b50cd` روی `main` و `origin/main` است. Console با image `hambaft/admin-frontend:main-3fc81c2721-email-health` و ID `sha256:3da8d2d70f881d4ba58fce3b84bfbc3dd632e15926b57ea3631e9691112b2961` فعال است؛ image قبلی `main-26a53c03fa-commerce-pagination` حفظ شد. فقط `hambaft_admin_frontend` بازسازی شد؛ Core، PostgreSQL و وب اصلی تغییر نکردند.
- backup تنظیمات در `/root/.local/state/hambaft/console-release-main-3fc81c2721`، پوشه `0700` و فایل‌ها `0600` است. SHA-256 نسخهٔ پیشین override برابر `a68ae38bab198e121583fba6f86ef0197a68368c24fde792bec361de87a8964d` و stage برابر `c0802065a6a5612b514eda73d2600e79bbe1c7f09bec7195a2d4beaa8a1bee5f` است. migration یا backup پایگاه لازم نبود؛ config و dry-run Compose موفق شدند و orphan file-explorer حفظ شد.
- بررسی HTTPS: login با `200` و فارسی/RTL؛ fragment سلامت بدون نشست `303` به ورود؛ ارسال تست ایمیل بدون نشست نیز `303` به ورود است و Core integrations بدون bearer `401` می‌دهد. Core healthy و restart count پنل/Core صفر؛ همهٔ ۲۴ دارایی عمومی با `dist` همین commit byte-for-byte برابرند. نشست مدیر production موجود نبود، بنابراین ایمیل آزمایشی واقعی ارسال نشد.
- آزمون‌ها: health UI `3/3`, کل React console `55/55`, template/translation `4/4`, typecheck/build و JSON/diff-check موفق؛ Vite هشدار chunk بالای `500 kB` دارد.
- rollback: Compose را از `/root/.local/state/hambaft/console-release-main-3fc81c2721` برگردانید، فایل Compose با مجوز `0644` و `.env*` با `0600`؛ پس از `config --quiet` فقط `hambaft_admin_frontend` را با image حفظ‌شدهٔ `hambaft/admin-frontend:main-26a53c03fa-commerce-pagination` بازسازی کنید.

## انتشار صفحه‌بندی فروش و هزینه‌ها — ۲۰۲۶-۱۲-۳۰

- commit `26a53c03fa35b20bf9ad097d0804b7e43d5339ff` روی `main` و `origin/main` است. Console با image `hambaft/admin-frontend:main-26a53c03fa-commerce-pagination` و ID `sha256:bcb65b2d86bf379278cae0bb699e1fbc3d769601f1f5e0d3b73689443a3be9d3` فعال است. image قبلی `main-801bb9268a-console` حفظ شد. فقط `hambaft_admin_frontend` بازسازی شد؛ Core، PostgreSQL و وب اصلی تغییر نکردند.
- backup تنظیمات در `/root/.local/state/hambaft/console-release-main-26a53c03fa`، پوشه `0700` و فایل‌ها `0600` است. SHA-256 نسخهٔ پیشین override برابر `596f7131fb06cc0dec2431a05029a11b79811dbeb7e9bff4770644166f73db34` و stage برابر `c0802065a6a5612b514eda73d2600e79bbe1c7f09bec7195a2d4beaa8a1bee5f` است. migration یا backup پایگاه لازم نبود؛ `config --quiet` و dry-run موفق شدند. هشدار orphan مربوط به file-explorer بود و سرویس حذف نشد.
- بررسی HTTPS: login با `200` و فارسی/RTL؛ fragment مالی `/console/web/components/admin/commerce` بدون نشست `303` به ورود؛ Core healthy و analytics بدون bearer `401`. هر ۲۴ دارایی عمومی کنسول byte-for-byte با `dist` همین commit تطبیق دارد؛ mismatch صفر. پنل و Core restart count صفر هستند. نشست مدیر production موجود نبود و صفحهٔ مالی پس از ورود تعاملی پذیرفته نشد.
- آزمون‌ها: تست متمرکز commerce `3/3`، کل React console `54/54`، template/translation `4/4`, typecheck/build و diff-check موفق؛ Vite هشدار chunk بالای `500 kB` دارد.
- rollback: Compose را از `/root/.local/state/hambaft/console-release-main-26a53c03fa` برگردانید، فایل Compose با مجوز `0644` و `.env*` با `0600`؛ پس از `config --quiet` فقط `hambaft_admin_frontend` را با image حفظ‌شدهٔ `hambaft/admin-frontend:main-801bb9268a-console` بازسازی کنید.

## انتشار گزارش کلیک کنترل بر اساس صفحه — ۲۰۲۶-۱۲-۳۰

- commit `801bb9268ab6041922df43bb5eb1785c75490d37` روی `main` و `origin/main` است. Core با `hambaft/hambaft-core:main-801bb9268a-analytics-route-target` و ID `sha256:c11d6af6e5e308719b044e3cccf101164d0e8df0a2ee499634796cdf1d876a51` و کنسول با `hambaft/admin-frontend:main-801bb9268a-console` و ID `sha256:c4eae1527e39f283dd6f7a31c6fcc12b23530d9925a7f60cc9d2789d847d20a8` فعال‌اند.
- تنظیمات فعال پیش از تغییر در `/root/.local/state/hambaft/console-release-main-801bb9268a` با پوشهٔ `0700` و فایل‌های `0600` نگه‌داری شدند. SHA-256 نسخهٔ قبلی `hambaft.override.yml` برابر `146950f6e4081d1320e5256c97dee9e21ee5d1f118ff536faf9cad245f6fd6e6` و `hambaft.stage.yml` برابر `8944239715fc9c8591e9d146f79058a9865ad4f03d8c6e39dd19c1e57f1295ac` است. migration یا تغییر دادهٔ پایگاه لازم نبود. `docker compose config --quiet` و dry-run موفق شدند؛ فقط `hambaft_core` و `hambaft_admin_frontend` بازسازی شدند. وب اصلی و PostgreSQL دست‌نخورده‌اند؛ هشدار orphan مربوط به file-explorer بود و کانتینر آن حفظ شد. Core healthy و restart count دو کانتینر جدید صفر است.
- بررسی عمومی: `/console/web/login` با `200` و `lang=fa`, `dir=rtl`; `/console/web/admin/analytics?days=7&group=route-target` بدون نشست `303` به ورود می‌رود. `GET /healthz` داخلی Core برابر `200` و admin analytics بدون bearer برابر `401` است. همهٔ ۲۴ فایل `dist` کنسول با مسیرهای عمومی `/console/assets/console-ui/` byte-for-byte تطبیق داده شدند؛ mismatch صفر. نشست مدیر production در دسترس نبود و پذیرش گزارش خصوصی ممکن نشد.
- آزمون‌ها: Core/PostgreSQL `62/62`; React console `53/53`; آزمون template/translation `4/4`; آزمون هدفمند analytics `1/1`; console typecheck/build و `git diff --check` موفق‌اند. Build فقط هشدار chunk بالای `500 kB` دارد.
- rollback: فایل‌های Compose را از `/root/.local/state/hambaft/console-release-main-801bb9268a` به مسیر فعال برگردانید، مجوز Compose را `0644` نگه دارید و `.env*` را `0600`؛ سپس همان Compose با `config --quiet` بررسی و فقط `hambaft_core` و `hambaft_admin_frontend` را بازسازی کنید. imageهای قبلی `hambaft/hambaft-core:main-c17c87a8fa-analytics-targets` و `hambaft/admin-frontend:main-c17c87a8fa-console` روی میزبان حفظ شده‌اند.

## انتشار آمار مسیرها و کنترل‌های مشخص — ۲۰۲۶-۱۲-۳۰

- commit `c17c87a8fa10a33ef94a6f8d927770b083b3e2fe` روی `main` و `origin/main` است. Core با image `hambaft/hambaft-core:main-c17c87a8fa-analytics-targets` و شناسهٔ `sha256:0f2d0edb5d10a2ddcdd3e35f038a066441bb3fffff678e8d626dfc8bc7e6c1e9`، کنسول با image `hambaft/admin-frontend:main-c17c87a8fa-console` و شناسهٔ `sha256:80154da0d1b00616142a0c0d0790afdbfc351119d53a2c1c929058ffdb6d2c44` فعال‌اند. خروجی وب در `/srv/hambaft/web-main-c17c87a8fa-analytics-targets` است و inventory آن `/root/.local/state/hambaft/web-inventories/c17c87a8fa-analytics-targets.json`، شامل ۳۰۳۴ فایل است. مسیر قبلی `/srv/hambaft/web-main-16fa5ffb1e-support` حفظ شد.
- پیش از migration، `docker-compose.yml`, `hambaft.override.yml`, `hambaft.stage.yml`, `.env.stage`, `.env.haf-core` و `.env.haf-db` در `/root/.local/state/hambaft/console-release-main-c17c87a8fa` با مجوز پوشهٔ `0700` و فایل‌های `0600` پشتیبان شدند. dump مستقل Core با `pg_dump -Fc`، ۸۰٬۹۲۹ بایت و SHA-256 `72b11354a61d477df827ceda5c517d4143789f57713a02d2b5b551ada1203322` است؛ `pg_restore -l` داخل کانتینر PostgreSQL موفق شد.
- `docker compose ... config --quiet` و dry-run موفق بودند. پیش از migration جدول `analytics_daily` دوازده ردیف داشت و جدول کنترل‌های نام‌دار وجود نداشت. `npm run migrate` موفق شد، جدول `analytics_click_targets_daily` و قید `analytics_daily_route_key_allowlisted` حاضر شدند و شمار دوازده‌ردیفی حفظ شد. فقط `hambaft_core`, `hambaft_admin_frontend` و `appflowy_web` با image/مسیر تازه بازسازی شدند؛ Core healthy و هر سه restart count برابر صفر است. orphan `hambaft_file_explorer` و imageهای قبلی دست‌نخورده ماندند.
- بررسی HTTPS: خانهٔ `app.hambaft.ir` و سلامت Core هر دو `200`; login کنسول `200` با `lang=fa` و `dir=rtl`; گزارش آمار بدون نشست `303` به ورود و Core admin analytics بدون bearer `401`. هر ۲۳ asset کنسول و سه bundle وب که collector آمار را دربر دارند byte-for-byte با build همان commit تطبیق کردند. ریشهٔ `/minio/` برابر `200` و دو مسیر واقعی `static/js/main.bb7c7604.js` و `images/background-wave-orig2.svg` هرکدام در پنج درخواست `200` با `Content-Length` درست، بدون `Content-Encoding` یا `Transfer-Encoding` و با hash کامل قبلی آمدند؛ خطای مرورگر این نوبت بازتولید نشد.
- آزمون‌ها: Core با PostgreSQL آزمایشی `61/61`; console `53/53` و قالب/ترجمه `4/4`; console typecheck/build؛ وب Jest `3/3`, ESLint فایل‌های تغییرکرده و production build موفق‌اند. typecheck کامل وب با سقف پیش‌فرض Node حدود ۲ گیگابایت OOM شد؛ buildها هشدار chunk بزرگ دارند. نشست مدیر production در دسترس نبود، بنابراین گزارش آمار خصوصی و خطاهای صف با نشست واقعی پذیرفته نشدند.
- برای rollback، از `/root/.local/state/hambaft/console-release-main-c17c87a8fa` فایل‌های `hambaft.override.yml` و `hambaft.stage.yml` را برگردانید و با همان Compose دستور `config --quiet` را بررسی کنید؛ سپس فقط سه سرویس بالا را بازسازی کنید. مسیر وب قبلی و imageهای Core `main-915b8bf0d2-support` و کنسول `main-915b8bf0d2-console` نگه‌داری شده‌اند. migration افزایشی را برنگردانید و dump را حفظ کنید.

## انتشار جست‌وجو و صفحه‌بندی صف Helpdesk — ۲۰۲۶-۱۲-۳۰

- commit `915b8bf0d220517957d6eaafcae6cbe1278c7c86` روی `main` و `origin/main` است. Core با image `hambaft/hambaft-core:main-915b8bf0d2-support` (`sha256:4742c0c6808af1774874b05ef0a38d274f831e8191352a272b0b99edeb102bd9`) و کنسول با `hambaft/admin-frontend:main-915b8bf0d2-console` (`sha256:37c7473ec54d28141192d15a90edbeb8ccb8786466364ee6922bb8b452cd69ac`) فعال‌اند. هر دو image از runtime commit `139a7b24d4` با کد/bundle همین commit ساخته شدند؛ در Core فقط `server.js` و `support.js` جایگزین شدند.
- پیش از تغییر، `hambaft.override.yml` و `hambaft.stage.yml` در `/root/.local/state/hambaft/console-release-main-915b8bf0d2` با پوشهٔ `0700` و فایل‌های `0600` پشتیبان شدند؛ SHA-256 به‌ترتیب `21d96c183c3330d5ab2931cb21d59fd77ed739d7a67d90bab685eb409e7d3e2c` و `83cc5c187ba1c070e55f86aee33aa6243c0efadba8b0a89f5e6acc7ef6b1fc81` است. `docker compose ... config --quiet` موفق شد و فقط `hambaft_admin_frontend` و `hambaft_core` بازسازی شدند. migration یا تغییر داده انجام نشد؛ imageهای پیشین `main-139a7b24d4-console` و `main-139a7b24d4-support` حفظ شده‌اند.
- بررسی HTTPS: login برابر `200` و فارسی/RTL؛ BFF صف بدون نشست `303` به login و API صف Core بدون bearer `401` داد. Core پس از بازسازی healthy است. ۲۴ فایل زیر `/console/assets/console-ui/` byte-for-byte با Vite `dist` همان commit برابرند. `/minio/`، `main.bb7c7604.js` و `background-wave-orig2.svg` هرکدام در پنج درخواست `200` و بدنهٔ کامل (`1315`, `2419831`, `663820` بایت) داشتند؛ `Content-Encoding` و `Transfer-Encoding` نداشتند.
- آزمون‌ها: Core `58` موفق و یک integration بدون `HAF_TEST_DATABASE_URL` skip؛ UI `52/52`, template/translation `4/4`, typecheck, Vite build, syntax checks و `git diff --check` موفق‌اند. Vite هشدار chunk بالای `500 kB` دارد. نشست مدیر production در دسترس نبود؛ جست‌وجوی صف با نشست واقعی پذیرفته نشد.
- برای rollback، از `/root/hambaft-deployment/cloud` فایل‌های `hambaft.override.yml` و `hambaft.stage.yml` را از پوشهٔ پشتیبان بالا برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و فقط `hambaft_core` و `hambaft_admin_frontend` را با imageهای پیشین `hambaft/hambaft-core:main-139a7b24d4-support` و `hambaft/admin-frontend:main-139a7b24d4-console` بازسازی کنید.

## انتشار اولویت، واگذاری و تاریخچهٔ Helpdesk — ۲۰۲۶-۱۲-۳۰

- commit `139a7b24d4f1988b20f77a7b1612a6fad62789a1` از `main` روی `origin/main` منتشر شد. image Core `hambaft/hambaft-core:main-139a7b24d4-support` با شناسهٔ `sha256:f6a885586584f9b55fa46297ab8a1f3f4ee6a9d827c0b16ea1cfd94f6976387b` و image کنسول `hambaft/admin-frontend:main-139a7b24d4-console` با شناسهٔ `sha256:5a322d13ca8085b50e366b4ae7c16766aa1f4374695600bc61574485549dc6ff` فعال‌اند. hash باینری Rust release و داخل image برابر `5b10f75d221f65d16a6dd995b2aeb0e83cb40b1a6d72ef61a37d377138eaafc9` است.
- پیش از تغییر، `docker-compose.yml`, `hambaft.override.yml`, `hambaft.stage.yml`, `.env.stage`, `.env.haf-core` و `.env.haf-db` در `/root/.local/state/hambaft/console-release-main-139a7b24d4` ذخیره شدند؛ پوشه `0700` و فایل‌ها `0600` هستند. SHA-256 فایل‌های Compose به‌ترتیب `df74b059a6d6c68ed0844f006cb9dac9f152bf41308aae3f8f7cc2d2c3f93bde` و `c8e7cbe947f31f7f71b8afdef1597b73ab6eafdb22a1820c046bee6e91807475` است. dump پایگاه مستقل Core با `pg_dump -Fc` ساخته و `pg_restore -l` بررسی شد؛ اندازه `77420` بایت و SHA-256 آن `d4bc64e2eb26d826696c0b767bf63944d8e29988cdfa79417670788e9fb79a0a` است. شمار تیکت پیش از migration صفر بود.
- `docker compose ... config --quiet` موفق شد و dry-run فقط `hambaft_core` و `hambaft_admin_frontend` را برای بازسازی نشان داد. migration افزایشی با image جدید Core اجرا شد؛ شمار تیکت همچنان صفر، جدول `support_ticket_updates` حاضر و دو constraint اولویت/مسئول فعال‌اند. فقط Core و کنسول با `--no-deps --force-recreate --pull never` بازسازی شدند؛ Core healthy، کنسول running و restart count هر دو صفر است. orphan `hambaft_file_explorer` حذف نشد و imageهای rollback قبلی حفظ شدند: Core `main-ba24b5713d-email`, console `main-ba24b5713d-console`.
- بررسی HTTPS: `/console/web/login` برابر `200`؛ BFF صف بدون نشست `303` به صفحهٔ ورود؛ Core `/hambaft-core/api/admin/support/tickets` بدون bearer `401`؛ `/minio/` برابر `200`. هر ۲۳ asset کنسول زیر `/console/assets/console-ui/assets/` byte-for-byte با build commit برابرند. JS و SVG گزارش‌شدهٔ MinIO با `200` و بدنهٔ کامل (`2419831` و `663820` بایت؛ صفحه `1315` بایت) رسیدند؛ `Content-Encoding` و `Transfer-Encoding` ندارند.
- آزمون‌ها: Core روی PostgreSQL موقت `59/59`، React `51/51`، template/translation `4/4`، Rust `36+37`, typecheck, Vite build, release build, `node --check`, JSON ترجمه‌ها و `git diff --check` موفق‌اند. build UI هشدار اندازهٔ chunk بالای `500 kB` دارد. نشست مجاز مدیر production در دسترس نبود و عملیات تیکت با حساب واقعی بررسی نشد؛ ایمیلی ارسال نشد.
- برای rollback، فقط `hambaft.override.yml` و `hambaft.stage.yml` را از پوشهٔ پشتیبان بالا برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و سرویس‌های `hambaft_core` و `hambaft_admin_frontend` را با imageهای پیشین بالا بازسازی کنید. dump و migration افزایشی را نگه دارید؛ schema یا volume را به نسخهٔ قدیمی برنگردانید.

## انتشار وضعیت SMTP و ایمیل آزمایشی کنسول — ۲۰۲۶-۱۲-۳۰

- commit `ba24b5713d33594d61ee93adbfcaa1ca0e456797` روی `main` و `origin/main` است. Core با `hambaft/hambaft-core:main-ba24b5713d-email` (`sha256:2ddb279dbf5801045762b51c2130723110d2956dea1e623706beaa7500ddcb60`) و پنل با `hambaft/admin-frontend:main-ba24b5713d-console` (`sha256:4893342ca4f2a675de6f1b7acfefa936d73743e0c5c917f918ff3f9199afbad3`) فعال‌اند. باینری release Rust و باینری داخل image hash یکسان `e4de75e9bb5078e02b96bab01df2521c2e25a11018e71f8807adb8dcf3c54850` دارند.
- پشتیبان‌های Compose پیش از تغییر در `/root/.local/state/hambaft/console-release-main-ba24b5713d` با mode پوشه `0700` و فایل `0600` نگه‌داری شدند: override با SHA-256 `2a7fafe8afc98dd4788bb07bbf16d3d5539d582b0e7d0c341084ab01f70a6161` و stage با `bacccd0473f9c3d19289373d986d4d947c67d5dcb956306e16dc2cea6a7f0753`. hash فایل‌های فعال پس از تغییر به‌ترتیب `df74b059a6d6c68ed0844f006cb9dac9f152bf41308aae3f8f7cc2d2c3f93bde` و `c8e7cbe947f31f7f71b8afdef1597b73ab6eafdb22a1820c046bee6e91807475` است.
- `docker compose ... config --quiet` موفق بود و dry-run فقط `hambaft_core` و `hambaft_admin_frontend` را برای بازسازی نشان داد. همین دو سرویس با `--no-deps --force-recreate --pull never` بازسازی شدند؛ Core healthy و پنل running است. هیچ migration یا نوشتن داده‌ای انجام نشد و orphan `hambaft_file_explorer` حذف نشد. imageهای rollback قبلی همچنان روی میزبان‌اند: Core `hambaft/hambaft-core:main-7992679205-incidents` (`sha256:f130807640d3535ae19a5a5a8eb55f302535ef01e724c29c3fbc5cca1c8017cf`) و console `hambaft/admin-frontend:main-beb7cbf384-console` (`sha256:6597dbf66d875df94fb38d8b5ef93431c11a8c9722a4f695bf9197dc8234550c`).
- بررسی زنده: login کنسول `200`؛ صفحهٔ سلامت و ارسال ایمیل بدون نشست `303` به ورود؛ Core `/api/admin/integrations` بدون bearer `401`. فقط وجود تنظیم SMTP و URL GoTrue با نتیجهٔ بولی بررسی شد و مقدار secret خوانده/نمایش داده نشد. ایمیل آزمایشی ارسال نشده چون نشست مدیر production در دسترس نبود. `/minio/`, `main.bb7c7604.js` و `background-wave-orig2.svg` پاسخ `200` با بایت کامل (`1315`, `2419831`, `663820`) و بدون encoding/chunked دارند.
- بررسی‌ها: Core `56` موفق و `1` تست integration بدون `HAF_TEST_DATABASE_URL` skip؛ Rust console `36` واحد و `37` رندر موفق؛ `node --check`, JSON fa/en، `git diff --check` و release build موفق. `rustfmt --check` همچنان به‌خاطر قالب‌بندی قدیمی در فایل‌های Rust تغییرکرده اختلاف دارد. آزمون نشست‌دار مدیر و دریافت واقعی ایمیل هنوز انجام نشده؛ SMS و Zibal API backend ندارند.
- Rollback بدون دست‌زدن به پایگاه: در `/root/hambaft-deployment/cloud` فایل‌های `hambaft.override.yml` و `hambaft.stage.yml` را از مسیر پشتیبان بالا برگردانید، سپس دستور Compose با env و هر سه فایل بالا را با `config --quiet` بررسی کنید و فقط `hambaft_core` و `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. هیچ جدول یا volume جدیدی برای این release ساخته نشده است.

## انتشار صفحه‌بندی مالی کنسول — ۲۰۲۶-۱۲-۳۰

- commit `beb7cbf3840f2703e85e965d98d6b8807c4606e7` از `main` روی `origin/main` منتشر شد. باینری release با Rust `1.85.1` ساخته شد؛ SHA-256 artifact و باینری کانتینر `b6f33ee2039f38133de577d93c35b33f48c5af42e020467bfbe938359432518f` است. image تازه `hambaft/admin-frontend:main-beb7cbf384-console` با شناسهٔ `sha256:6597dbf66d875df94fb38d8b5ef93431c11a8c9722a4f695bf9197dc8234550c` فعال است؛ image قبلی `main-7992679205-console` برای rollback باقی ماند.
- پیش از تغییر، `/root/hambaft-deployment/cloud/hambaft.override.yml` و `hambaft.stage.yml` با mode `0600` در `/root/.local/state/hambaft/console-release-main-beb7cbf384` پشتیبان شدند؛ hashها به‌ترتیب `c6bfd95cbd424b89237e5e3254e3107343081d2cae05ba90b770d67105420d10` و `bacccd0473f9c3d19289373d986d4d947c67d5dcb956306e16dc2cea6a7f0753` هستند. `docker compose config --quiet` موفق شد و فقط `hambaft_admin_frontend` بازسازی شد. Core، Agent، Cloud، داده و migration تغییر نکردند؛ orphan `hambaft_file_explorer` حذف نشد.
- بررسی HTTPS: `/console/web/login` برابر `200`؛ جدول مالی بدون نشست `303` به login-v2 می‌رود. `/minio/`, فایل JS با طول `2419831` و SVG با طول `663820` هر سه `200` و بایت کامل دارند. هش باینری داخل کانتینر با artifact release برابر است.
- نشست مدیر production در دسترس نبود؛ تغییر صفحهٔ سفارش/هزینه با نشست واقعی تأیید نشد. آزمون قالب مالی `5/5`، رندر کنسول `37/37`، `rustfmt` هدفمند، `git diff --check` و release build موفق‌اند. آزمون OAuth انتهابه‌انتها به سرور محلی روی پورت `3000` وصل نشد. برای rollback، image service را در `hambaft.override.yml` به `hambaft/admin-frontend:main-7992679205-console` برگردانید و فقط همین سرویس را با Compose همان بالا بازسازی کنید.

## انتشار مدیریت رخدادهای کنسول — ۲۰۲۶-۱۲-۳۰

- commit `799267920500fb0c5ace05352b062afcc1f6eecc` از `main` منتشر شد. Core با image `hambaft/hambaft-core:main-7992679205-incidents` و شناسهٔ `sha256:f130807640d3535ae19a5a5a8eb55f302535ef01e724c29c3fbc5cca1c8017cf` و کنسول با image `hambaft/admin-frontend:main-7992679205-console` و شناسهٔ `sha256:0fa720db4c29bd469bd885bcc31c096b0aa6a1194f579e65942397ab0485b46c` ساخته و فعال شدند. باینری Rust `1.85.1` از release artifact همان commit ساخته شد؛ hash باینری `ec7f1a5d53447cbc9afc18c4a1905f2866bec60dceeae03669e07f2671046fce` است. hash JS/CSS در image و build نیز برابرند: `ddfa4013f44f4667affb6bcd9d863d6ea160da2712df11fc49c28feae8b9c036` و `457158fdeb3f846b2fa5b56a72dac0e482a4865250a90c71fc802160c0b30882`.
- پیش از migration، پوشهٔ `/root/.local/state/hambaft/console-incidents-before-release-7992679205` با mode `0700` ساخته شد. نسخهٔ تنظیمات `hambaft.override.yml`, `hambaft.stage.yml`, `.env.stage`, `.env.haf-core` و `.env.haf-db` با mode `0600` ذخیره شد؛ SHA-256 فایل‌های Compose به‌ترتیب `663086457a4513d16dd2a6adf416e374c5dc14373a614cc6f8fb51aa351c9c13` و `f9c6d3028a77d4445c6f8605ffc55c498f5ff0931ee13671bef6df845e634748` است. dump پایگاه Core با `pg_dump -Fc`، اندازهٔ `71775` بایت و hash `cfb9158dea3862619497d9e81e0852ed9e95057dcd6ad7b6e425f549dd45b125` دارد؛ `pg_restore -l` موفق شد.
- Compose `config --quiet` موفق بود. `node migrate.js` با image جدید موفق شد و جدول‌های `hambaft_core.incidents` و `hambaft_core.incident_updates` حاضرند؛ شمار اولیهٔ رخدادها `0` بود. فقط `hambaft_core` و `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شدند. هر دو بالا هستند و Core healthy است. سرویس‌های دیگر و orphan `hambaft_file_explorer` دست‌نخورده ماندند.
- بررسی HTTPS: `/console/web/login` برابر `200`; BFF رخداد بدون نشست به login-v2 با `303`; Core `/hambaft-core/api/admin/incidents` بدون bearer با `401`; `/minio/` برابر `200`. دو asset گزارش‌شدهٔ MinIO یعنی `static/js/main.bb7c7604.js` و `images/background-wave-orig2.svg` هم با `200` و طول دقیق `2419831` و `663820` بایت رسیدند؛ پاسخ‌ها `Content-Length` درست و بدون `Content-Encoding` یا `Transfer-Encoding` دارند. هر ۲۳ فایل عمومی زیر `/console/assets/console-ui/assets/` byte-for-byte با `console-ui/dist/assets` همین commit برابر شدند و `Content-Length` با بایت‌های دریافتی برابر بود.
- نشست مدیر واقعی در دسترس نبود؛ بنابراین ایجاد/تغییر/واگذاری رخداد با نشست واقعی production بررسی نشد. رفتار آن‌ها با آزمون‌های Core، React و BFF بررسی شده است. migration افزایشی است؛ برای rollback، `hambaft.override.yml` و `hambaft.stage.yml` را از پوشهٔ backup بالا برگردانید، Compose `config --quiet` را بررسی کنید و فقط دو سرویس بالا را با imageهای قبلی `hambaft/admin-frontend:main-a51b72dded-console` و `hambaft/hambaft-core:main-919286df3c-auth401` بازسازی کنید. جدول‌های افزایشی و داده‌های تازهٔ رخداد را حذف یا با dump قدیمی overwrite نکنید.

## انتشار مدیریت سازنده و فرادادهٔ قالب‌ها — ۲۰۲۶-۱۲-۳۰

- commit `a51b72ddedac07f4e0f3ebe129c964d8e1bc9620` از `main` روی `origin/main` منتشر شد. image فعال `hambaft/admin-frontend:main-a51b72dded-console` با شناسهٔ `sha256:c2a9ba56a1e4b3d96729ff8228ac8ab31e68c10cf383c337e238243903767308` است. باینری release با Rust `1.85.1` ساخته شد؛ SHA-256 باینری داخل image و artifact برابر `13a0e88fc02e24edde826238296f89809669d4129023f346b5528b53bd6f2236` است.
- پیش از تغییر تنظیم فعال، `/root/hambaft-deployment/cloud/hambaft.override.yml` با مجوز `0600` در `/root/.local/state/hambaft/console-release-main-a51b72dded/hambaft.override.yml` پشتیبان شد؛ SHA-256 برابر `be974f6e8f643c558d43a96a5d3a257f316350ec709af120e1af9eefc731956e` است. Compose `config --quiet` موفق شد و فقط `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شد. migration، Core، Agent، وب اصلی و داده‌ها تغییر نکردند. image قبلی `main-7c9858c402-console` برای rollback باقی است.
- بررسی زنده: کانتینر با image بالا `running` و restart count صفر است؛ `/` پاسخ ۳۰۲، `/console` پاسخ ۳۰۸ به `/console/web` و login پاسخ ۲۰۰ با `<html lang="fa" dir="rtl">` داد. خانه و `/console/web-api/admin/template-creators` بدون نشست ۳۰۳ به ورود هدایت می‌شوند. هر ۲۷ فایل JavaScript/CSS/font عمومی زیر `/console/assets/console-ui/assets/` byte-for-byte با `console-ui/dist/assets` همین commit برابرند. پذیرش ویرایش قالب/سازنده با نشست مدیر در دسترس نبود.
- پس از گزارش خطای MinIO از سوی کاربر، JS `main.bb7c7604.js` و `background-wave-orig2.svg` هرکدام در ۱۰ درخواست پیاپی با query تازه ۲۰۰ شدند؛ اندازهٔ body دقیقاً با `Content-Length` (`2419831` و `663820`) برابر بود و encoding فشرده ارسال نشد. پس از انتشار نیز JS با همان طول و hash `23d0c0cd931740b7ff5df6b4a82dd1c4f6cd141c85d6e1d472a2e6f29769e3f6` پاسخ داد؛ خطای ناقص دیگر بازتولید نشد.
- خروجی release Cargo که فقط برای همین image ساخته شده بود پس از انتشار پاک شد (`737.8 MiB`) و فضای آزاد میزبان به ۱۳ گیگابایت برگشت. هدف قبلی ۳۰ گیگابایت هنوز حاصل نشده؛ داده‌های volumeهای بی‌اتصال حذف نشدند.
- برای rollback، پشتیبان Compose را به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، دستور `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید، سپس فقط `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. image قبلی در میزبان حاضر است.

## اصلاح بارگذاری MinIO Console — ۲۰۲۶-۱۲-۳۰

- در `/root/hambaft-deployment/cloud/docker/nginx/nginx.conf`، مسیر `/minio/` هدر `Connection` را با `$connection_upgrade` تنظیم می‌کند، `Accept-Encoding` upstream را خالی می‌فرستد، gzip را خاموش و `Cache-Control: no-store` را اضافه می‌کند. فایل پیشین در `/root/.local/state/hambaft/minio-console-recovery-20261230/nginx.conf` با mode `0600` و پوشهٔ `0700` نگه‌داری می‌شود؛ SHA-256 قبلی `765d232b883be5ecbead2f9483f770170cc0937d888763e4f3dd76775abe18e8` و فعال `cdae249bb62fe18dc50d48d4e82d8f15f725d3fa99399af4271344b908ef0ba7` است.
- Nginx بیرونی میزبان در `/etc/nginx/sites-available/hambaft-console` نیز مسیر مشخص `^~ /minio/` دارد و gzip/encoding را خاموش می‌کند. فایل قبل از ویرایش در `/root/.local/state/hambaft/minio-edge-recovery-20261230/hambaft-console` با mode `0600` و پوشهٔ `0700` پشتیبان شد؛ SHA-256 پشتیبان `c3a73d2179c8e2f85f0d5fd697e3147ee29bbceeacafe6f132b66f36cd615fc4` و فعال `1d7535090df2d12dbcd0983b023a77d4f755e4fd89a66fb6e4ddeff90f99b19c` است. `nginx -t` و reload میزبان و پراکسی Docker موفق شدند.
- با هدر مرورگر، `/minio/`, `main.bb7c7604.js` و `background-wave-orig2.svg` هرکدام در ۵ دریافت پیاپی ۲۰۰ شدند؛ طول واقعی به‌ترتیب `1315`، `2419831` و `663820` بایت و برابر `Content-Length` بود و `Content-Encoding`/`Transfer-Encoding` نداشتند. `Cache-Control: no-store` فعال است. کانتینر MinIO همچنان `running/healthy` است؛ image و داده تغییر نکردند.
- برای rollback پراکسی میزبان، پشتیبان را به `/etc/nginx/sites-available/hambaft-console` برگردانید، سپس `nginx -t` و `systemctl reload nginx` را اجرا کنید. برای پراکسی Docker، فایل را از `/root/.local/state/hambaft/minio-console-recovery-20261230/nginx.conf` به `/root/hambaft-deployment/cloud/docker/nginx/nginx.conf` برگردانید، سپس `docker exec hambaftstage-nginx-1 nginx -t` و reload همان کانتینر را انجام دهید. بعد از اصلاح پراکسی داخلی و کنسول، hash فایل Nginx Docker `cdae249bb62fe18dc50d48d4e82d8f15f725d3fa99399af4271344b908ef0ba7` است.

## اصلاح پراکسی و ورودی کنسول — ۲۰۲۶-۱۲-۳۰

- `/root/hambaft-deployment/cloud/docker/nginx/nginx.conf` برای `/console` هدر `Connection` را با map موجود `$connection_upgrade` تنظیم می‌کند، `Accept-Encoding` upstream را خالی می‌فرستد، gzip را خاموش می‌کند و پاسخ‌ها را `no-store` می‌کند. فایل پیشین با SHA-256 `c2de1d4be238c78d301e892c6314ba3adee8d4fcc1e68f0d87ab1ea97956b1af` در `/root/.local/state/hambaft/console-nginx-recovery-20261230/nginx.conf` با مجوز `0600` نگه‌داری می‌شود؛ hash نسخهٔ فعال `765d232b883be5ecbead2f9483f770170cc0937d888763e4f3dd76775abe18e8` است.
- `docker exec hambaftstage-nginx-1 nginx -t` و reload موفق شدند. با درخواست دارای `Accept-Encoding: gzip`، JS کنسول `200` و `Content-Length: 465751` و فونت `Peyda-Medium.ttf` برابر `200` و `Content-Length: 202328` گرفت؛ پاسخ‌ها `Content-Encoding` ندارند و hash فایل‌های عمومی با `console-ui/dist` و asset محلی فونت یکسان است. `/console` همچنان به `/console/web` می‌رود؛ تغییر کد برای فرستادن مدیر به داشبورد پس از push و انتشار کنسول فعال می‌شود.
- برای بازگشت فقط پس از بررسی، فایل Nginx را از مسیر پشتیبان بازیابی، `nginx -t` را اجرا و سپس reload کنید. تنظیم Compose یا سرویس Nginx بازسازی نشده است.

## انتشار رفع مسیر ورود مدیر و خطاهای فهرست — ۲۰۲۶-۱۲-۳۰

- commit `7c9858c4024d979d294872339ccf571fddb04e1d` از `main` به `origin/main` با push عادی رسید. image فعال `hambaft/admin-frontend:main-7c9858c402-console` با ID `sha256:89e2f5a4f5c4bd8055fd1ef5bcdbcd76799d3ecde4aeb9e721e42582a5c33fca` است. باینری Rust release با `rustc 1.85.1` و `cargo build --release --bin admin_frontend -j 2` ساخته و روی image مستقیم قبلی `main-4d81b1585d-console` قرار گرفت؛ UI/translation این commit تغییر نداشت. hash باینری image زنده و artifact ساخت `c9ce1cb8affff5b9af391261d76c6960eb2e48efc604b59fdf6184ba6d249adf` است.
- پیش از تغییر، `/root/hambaft-deployment/cloud/hambaft.override.yml` با mode `0600` و پوشهٔ `0700` در `/root/.local/state/hambaft/console-release-main-7c9858c402/hambaft.override.yml` پشتیبان شد؛ SHA-256 آن `80a9423b40ed1eb9557c17a0535403ea1dbf5ea9fefc627349eb6f09df2f32a3` است. Compose `config --quiet` موفق شد و فقط `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شد. migration، Core، Agent و وب اصلی تغییر نکردند. image مستقیم قبلی `hambaft/admin-frontend:main-4d81b1585d-console` برای rollback باقی است.
- بررسی زنده: کانتینر `running` است؛ `/` برابر ۳۰۲ به `/console`، `/console` برابر ۳۰۸ به `/console/web`، login برابر ۲۰۰ و `<html lang="fa" dir="rtl">`. صفحهٔ خانه و endpointهای دعوت/مهمان بدون نشست ۳۰۳ به login می‌روند. JS موردگزارش با `Content-Length: 465751` و Peyda با `Content-Length: 202328` پاسخ ۲۰۰، بدون `Content-Encoding` و با `Cache-Control: no-store` دادند؛ hash هر دو با build محلی برابر است. نشست مدیر در دسترس نبود، پس route با نشست واقعی در مرورگر پذیرفته نشد.
- برای rollback، پشتیبان Compose را با `install -m 0644 /root/.local/state/hambaft/console-release-main-7c9858c402/hambaft.override.yml /root/hambaft-deployment/cloud/hambaft.override.yml` بازیابی کنید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید، سپس فقط `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. اگر لازم شد تنظیم Nginx نیز از پشتیبان بخش قبل برگردانده و بعد از `nginx -t` reload شود.

## انتشار مدیریت دسته‌بندی قالب‌های کنسول — ۲۰۲۶-۱۲-۳۰

- commit `4d81b1585d` از `main` روی `origin/main` منتشر شد. image فعال `hambaft/admin-frontend:main-4d81b1585d-console` با شناسهٔ `sha256:af4e0cbc6fbad423c688c07c4be5dcfae6ab296671bd2ca0f7dff3d254d2294b` است. این image از snapshot commit ساخته شد؛ bundle Vite `8.4.6` و باینری Rust release هر دو داخل آن هستند.
- پیش از تغییر، `/root/hambaft-deployment/cloud/hambaft.override.yml` با مجوز `0600` در `/root/.local/state/hambaft/console-release-main-4d81b1585d/hambaft.override.yml` پشتیبان شد؛ SHA-256 برابر `1184aae551065e79e8b86342ccdbd91e60b494a56f86e4686e8f29da77f39afa` است. Compose `config --quiet` موفق شد و فقط `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شد. migration، Cloud، Core، Agent و وب اصلی تغییر نکردند.
- بررسی زنده: `/` برابر ۳۰۲ به `/console`، `/console` برابر ۳۰۸ به `/console/web`، `/console/web/login` برابر ۲۰۰ با `<html lang="fa" dir="rtl">`؛ مسیر `/console/web/home` و BFF دسته‌بندی بدون نشست به‌ترتیب ۳۰۳ به ورود هستند. هر ۲۷ فایل عمومی JavaScript/CSS/font زیر `/console/assets/console-ui/assets/` با `console-ui/dist/assets` همین commit byte-for-byte تطبیق دارند. کانتینر با image جدید در حال اجراست.
- image مستقیم قبلی `hambaft/admin-frontend:main-3f4b02fe6a-console` برای rollback حفظ شد؛ image قدیمی‌تر `main-16fa5ffb1e-console` چون یک نسخهٔ دیگر عقب‌تر بود و کانتینری به آن ارجاع نداشت پاک شد. cacheهای BuildKit غیرقابل‌استفاده نیز پاک شدند؛ در جریان انتشار خود کنسول هیچ volume یا image سرویس دیگری حذف نشد.
- نشست مدیر production در دسترس نبود؛ CRUD دسته‌بندی با حساب مجاز در سایت زنده آزمایش نشد. برای rollback، پشتیبان Compose بالا را با مجوز `0644` به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، دستور `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید، سپس فقط `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. image قبلی در میزبان حاضر است.
- پاک‌سازی دیسک جداگانه در همان میزبان: build محلی Rust به‌اندازهٔ ۳٫۴ گیگابایت، وابستگی‌های نصب‌شدهٔ سایت غیرفعال به‌اندازهٔ ۱٫۶ گیگابایت، cache npm قدیمی به‌اندازهٔ ۱٫۳ گیگابایت، cacheهای محلی و موقت‌های تست قدیمی و دو image بلااستفاده پاک شدند. نشست Codex قدیمیِ بدون پردازه حذف شد؛ preview فعال پورت ۸۰۰۳، نشست Codex باز، داده‌های پروژه و همهٔ volumeهای پایگاه داده/MinIO حفظ شدند. فضای آزاد اکنون ۱۶ گیگابایت است؛ برای هدف ۳۰ گیگابایت، باقی‌ماندهٔ reclaimable Docker عمدتاً volumeهای بی‌اتصال با داده است و بدون تشخیص مطمئنِ تستی بودن آن‌ها حذف نشد.

## رفع 401های کاتالوگ خطا و اعلان سازنده — ۲۰۲۶-۱۲-۳۰

- commit `919286df3c149aad5c3e6baa8a1e2fbf91fa0e74` روی `origin/main` منتشر شد. imageهای `hambaft/hambaft-core:main-919286df3c-auth401` (`sha256:c523c87068ae78c1f0b86e33f38f83dbfd2743dcc06b1db2a735f904653d9f84`) و `hambaft/agents:main-919286df3c` (`sha256:dd31720b0d98fc548f004fda5ff13a516b97773975c8e8d957d8ef43c2da3e0a`) از همان commit ساخته و فعال شدند. فایل‌های `server.js` و `auth.js` داخل image با سورس commit تطبیق داده شدند.
- پیش از تغییر تصویرها، `hambaft.stage.yml` با mode `0600` در `/root/.local/state/hambaft/auth-401-release-20261230T130000Z/hambaft.stage.yml` پشتیبان شد؛ SHA-256 پشتیبان `f66ea574cd99f8163c932e639defd5cd0d46f9f789b6eba9070466eeed9e386d` است. Compose `config --quiet` موفق شد و فقط `hambaft_core` و `hambaft_agents` بازسازی شدند. Core همچنان روی شبکهٔ egress و Agent روی شبکهٔ داخلی مشترک است؛ migration یا تغییر داده انجام نشد. صف اجرا و leaseهای فعال پیش از بازسازی صفر بودند.
- بررسی HTTPS: `/hambaft-core/api/error-messages` برابر `204`، صفحهٔ اصلی `200`؛ Core `/healthz` و Agent `/health` داخلی هر دو `200`. درخواست ناشناس به `builder-notifications` با `401` رد می‌شود و تماس Agent به Core بدون توکن `401` می‌گیرد؛ این‌ها رفتار مورد انتظارِ fail-closed هستند. providerهای `email` و `google` همچنان حاضرند. آزمون نشست واقعی کاربر برای اعلان سازنده انجام نشد و باید پس از تازه‌سازی صفحه بررسی شود.
- برای rollback، فایل پشتیبان مرحله را به `/root/hambaft-deployment/cloud/hambaft.stage.yml` برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و فقط `hambaft_core` و `hambaft_agents` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. imageهای قبلی `hambaft/hambaft-core:main-16fa5ffb1e-support` و `hambaft/agents:main-a16a70a09` باقی‌اند.

## رفع خطای fragment فضاهای کاری کنسول — ۲۰۲۶-۱۲-۳۰

- commit `3f4b02fe6a` از `main` روی `origin/main` منتشر شد. image کنسول `hambaft/admin-frontend:main-3f4b02fe6a-console` با digest `sha256:a4fccc7113bb1f1d4d8875fb06d5fffd4a6daeec9fb96a785dd83fc3ebb83f9b` فعال است. پشتیبان تنظیم پیش از انتشار در `/root/.local/state/hambaft/console-release-main-3f4b02fe6/hambaft.override.yml` با mode `0600` و SHA-256 `b9c97d6ffb1f6889505561594955ff52f32a58365fcfa5a60568c3f7ff145ca3` ذخیره شده است.
- باینری Rust release و bundle Vite `8.4.6` از سورس همان commit ساخته و در runtime base ثبت‌شدهٔ `Dockerfile.monorepo` بسته‌بندی شدند. build release با `rustc 1.85.1` موفق بود. Compose `config --quiet` موفق بود و فقط `hambaft_admin_frontend` بازسازی شد؛ migration و تغییر پایگاه/Cloud یا وب انجام نشد.
- بررسی زنده: ریشه `302`، `/console` `308`، login `200` و `<html lang="fa" dir="rtl">`؛ صفحهٔ محافظت‌شده و endpoint workspace بدون نشست `303`. container با image بالا و بدون restart است. ۲۱ فایل asset عمومی `console-ui` byte-for-byte با build محلی برابرند. image قبلی `hambaft/admin-frontend:main-16fa5ffb1e-console` برای rollback باقی است.
- آزمون Rust `26` واحد و `37` رندر و `rustfmt --check` هدفمند موفق‌اند. نشست مدیر در دسترس نبود، پس بازپخش signed-in workspace/invite و دیدن پیام داخل صفحه در production انجام نشد. API workspace خود Cloud همچنان ممکن است خطا بدهد؛ این تغییر پاسخ ۵۰۲ را در پوستهٔ کنسول fail-soft می‌کند، نه آنکه Cloud را تعمیر کند.
- برای rollback، `hambaft.override.yml` را از پشتیبان بالا با mode `0644` به مسیر deployment برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و فقط `hambaft_admin_frontend` را با `--no-deps --force-recreate --pull never` بازسازی کنید. image قبلی در میزبان حاضر است.

## انتشار مرکز پشتیبانی واقعی — ۲۰۲۶-۱۲-۳۰

- commit `16fa5ffb1e` از `main` روی `origin/main` منتشر شد. image هسته `hambaft/hambaft-core:main-16fa5ffb1e-support` با digest `sha256:e9b8b800b7596f96c3c322bbea7088d92090542e434c27f5e9338aeb1165d9c7` و image کنسول `hambaft/admin-frontend:main-16fa5ffb1e-console` با digest `sha256:f373ed2e2c0310e4936f7409d4c6f29b02855377a6e9e48bf27ce0d36a07bc07` ساخته و فعال شدند.
- وب از build همان commit در `/srv/hambaft/web-main-16fa5ffb1e-support` منتشر شد؛ فهرست فایل‌ها `/root/.local/state/hambaft/web-inventories/16fa5ffb1e-support.json` است. نسخهٔ قبلی `/srv/hambaft/web-main-51ff03da3c88-analytics` حفظ شد.
- پیش از تغییر، تنظیمات Compose و envها در `/root/.local/state/hambaft/console-support-before-release-16fa5ffb1e` با مجوز پوشهٔ `0700` و فایل‌های `0600` پشتیبان شدند. dump پایگاه `hambaft_core` در همان مسیر، ۶۳٬۵۰۸ بایت و SHA-256 `8aa7b1116ab6717e390dd4c7bcaf34d8c092373f892029278f6c1c895c4aa26f` دارد؛ `pg_restore -l` موفق بود. فایل پشتیبان را برای rollback migration نگه دارید.
- Compose `config --quiet` موفق شد. migration افزایشی `node migrate.js` جدول‌های `support_tickets` و `support_ticket_messages` را ساخت و شمار اولیهٔ تیکت‌ها صفر بود. فقط `hambaft_core`, `hambaft_admin_frontend`, `appflowy_web` بازسازی شدند؛ سرویس‌های دیگر و orphan دست‌نخورده ماندند.
- Core healthy است. `https://console.hambaft.ir/console/web/login` با ۲۰۰ و `lang=fa`, `dir=rtl` پاسخ داد؛ BFF مدیر و API کاربر بدون نشست به‌ترتیب redirect ورود و ۴۰۱ می‌دهند. صفحهٔ اصلی `https://app.hambaft.ir/` برابر ۲۰۰ است. ۲۱ asset کنسول و bundle اصلی وب byte-for-byte با release مقایسه شدند.
- آزمون تعاملی با نشست معتبر مدیر در دسترس نبود؛ بنابراین پذیرش ارسال/پاسخ تیکت با نشست واقعی هنوز باز است. پاسخ ۵۰۲ endpoint workspace از Cloud upstream و خارج از این انتشار است.
- برای بازگشت، تنظیمات Compose را از مسیر پشتیبان بالا بازیابی کنید، `config --quiet` را بررسی و فقط سه سرویس بالا را با imageهای قبلی بازسازی کنید. وب را به مسیر قبلی برگردانید. جدول‌های افزایشی را حذف نکنید؛ dump پیش از انتشار برای بازیابی اضطراری داده محفوظ است و نباید بدون بررسی داده‌های جدید restore شود.

## انتشار آمار first-party و کنسول Astryx — ۲۰۲۶-۱۲-۳۰

- commit `51ff03da3c88e5e33357c6ba7dca98224c831516` از `main` روی `origin/main` تأیید شد. Core با image `hambaft/hambaft-core:main-51ff03da3c-analytics` و digest `sha256:432716f22c9291736dcc7c7f4a918074e2db07359e4b4c2305fa305e1d048430`، کنسول با image `hambaft/admin-frontend:main-51ff03da3c-console` و digest `sha256:63b6a3ca48f93edd098429c24ce6536b1e556850670a6d44e2f641409a8762f1` فعال‌اند.
- از خروجی اجباری `NODE_OPTIONS=--max-old-space-size=3072 pnpm run build --force` وب، release در `/srv/hambaft/web-main-51ff03da3c88-analytics` ساخته شد. inventory در `/root/.local/state/hambaft/web-inventories/51ff03da3c88-analytics.json` قرار دارد و مسیر قبل `/srv/hambaft/web-main-1dd219430d-signup` برای بازگشت حفظ شده است. bundle عمومی `MainAppRoutes-Du0DQLUA.js` حاوی collector است و byte-for-byte با نسخهٔ release برابر شد.
- پیش از migration، تنظیمات Compose و envها در `/root/.local/state/hambaft/console-analytics-before-release-f3be7cf9` (پوشهٔ `0700`، فایل‌ها `0600`) و dump دیتابیس Core در همان پوشه پشتیبان شد. dump با `pg_restore -l` معتبر است، ۶۰٬۷۰۴ بایت و SHA-256 آن `9b90fe3fcc001355db161dc5fbd688db48f3eabf7d364eceac1784d808c9b5c0` است. `node migrate.js` موفق بود؛ جدول `hambaft_core.analytics_daily` ساخته شد و شمارش اولیه صفر بود.
- Compose `config --quiet` موفق شد و فقط `hambaft_core`, `hambaft_admin_frontend`, `appflowy_web` بازسازی شدند؛ orphan `hambaft_file_explorer` دست‌نخورده ماند. سه کانتینر با image/مسیر جدید در حال اجرا هستند.
- بررسی عمومی: Core healthy و `/hambaft-core/healthz` برابر ۲۰۰؛ گزارش بدون نشست ۴۰۱؛ collector با payload نامعتبر ۴۰۰ و Origin نامجاز ۴۰۳. کنسول login برابر ۲۰۰ با `lang=fa`, `dir=rtl`؛ `/console/web/home` و BFF بدون نشست ۳۰۳ به login؛ صفحهٔ اصلی وب ۲۰۰. JavaScript و CSS ورود کنسول با bundle محلی تطبیق داده شدند.
- پذیرش صفحهٔ analytics با نشست مدیر انجام نشد چون نشست مجاز در دسترس نبود. هیچ رویداد آزمایشی معتبر ثبت نشد؛ شمارنده‌ها با ترافیک واقعی پر می‌شوند. پاسخ ۵۰۲ endpoint فضاهای Cloud هنوز upstream است؛ خطای دادهٔ fragment دعوت با مدیریت fail-soft کنترل می‌شود ولی API Cloud در این تغییر اصلاح نشده.
- برای rollback، فایل‌های `hambaft.stage.yml`, `hambaft.override.yml`, `.env.stage` و `.env.haf-core` را از پوشهٔ پشتیبان بالا با مجوز `0600` برگردانید. `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید، سپس فقط `hambaft_core`, `hambaft_admin_frontend`, `appflowy_web` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. imageهای پیشین `hambaft/hambaft-core:main-dd2078b3b1` و `hambaft/admin-frontend:main-71a98dfb13-console` و مسیر وب پیشین تا پذیرش حفظ شده‌اند. جدول آماری افزایشی است و برای rollback نیازی به بازگرداندن dump نیست.

## انتشار هم‌راستاسازی مجوز قالب‌های کنسول — ۲۰۲۶-۱۲-۳۰

- commit `71a98dfb13cbe0f135fbf4d9ffe2fa09a79ef701` از `main` منتشر شد. image کامل `hambaft/admin-frontend:main-71a98dfb13-console` با شناسهٔ `sha256:bf2d80b040ee92869f2aee34323f61b3d741459c08048c75a50a382e9046326b` از Dockerfile.monorepo همان commit ساخته شد؛ باینری Rust و bundle React هر دو داخل image هستند.
- پیش از تغییر Compose، `/root/hambaft-deployment/cloud/hambaft.override.yml` با مجوز `0600` در `/root/.local/state/hambaft/console-release-main-71a98dfb13/hambaft.override.yml` پشتیبان شد؛ SHA-256 آن `6faa43ca57a12cbbafc80b4c28f249eb9c27b93815958cad3c6f2b44a006eb75` است. `docker compose ... config --quiet` موفق شد و فقط `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شد. migration، تغییر Cloud و بازسازی سرویس دیگر انجام نشد؛ orphan `hambaft_file_explorer` دست‌نخورده ماند.
- کانتینر با image تازه در حال اجراست. `/` پاسخ ۳۰۲ به `/console`، `/console` پاسخ ۳۰۸ به `/console/web` و login پاسخ ۲۰۰ با `<html lang="fa" dir="rtl">` داد. `/console/web/home` بدون نشست ۳۰۳ به login رفت. هر ۱۳ فایل JavaScript/CSS عمومی byte-for-byte با `services/cloud-legacy/admin_frontend/console-ui/dist/assets` برابرند.
- image قبلی `hambaft/admin-frontend:main-6511271ec1-console` حفظ شده است. برای rollback، پشتیبان Compose را با `install -m 0644 /root/.local/state/hambaft/console-release-main-71a98dfb13/hambaft.override.yml /root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و فقط سرویس `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید.
- پس از تأیید انتشار، ۱٫۵۶۳ گیگابایت cache خصوصی Buildx و image کنسول قدیمی‌تر `main-4c79646310-console` پاک شدند؛ rollback مستقیم `main-6511271ec1-console` حفظ شد. فضای آزاد ریشه از ۹ به ۱۱ گیگابایت رسید؛ volumeهای پایگاه داده و imageهای متصل به سرویس‌ها دست‌نخورده ماندند.
- نشست مدیر برای پذیرش صفحهٔ قالب‌ها در دسترس نبود. پاسخ ۵۰۲ فضای کاری همچنان از upstream Cloud می‌آید؛ این انتشار فقط مجوز رابط قالب‌ها را هم‌راستا کرد و APIهای لازم برای باقی بخش‌های کنسول را اضافه نمی‌کند.

## انتشار اصلاح fragment دعوت و مالی کنسول — ۲۰۲۶-۱۲-۳۰

- commit `6511271ec1cb45d237bb3cdaabc012a19b1ad3dc` از `main` منتشر شد. image `hambaft/admin-frontend:main-6511271ec1-console` با digest `sha256:b3cdc5679c335c321cd4d8ccd332218af897c5291ba35f88e0df583488803250` از همان commit ساخته شد؛ باینری Rust و bundle React کنسول هر دو در image هستند.
- build با Docker Buildx `v0.37.2` و BuildKit انجام شد. DNS شبکهٔ bridge برای دریافت GitHub/Crates کار نمی‌کرد؛ build موفق با `--network=host --allow network.host` اجرا شد. image با `test -x /usr/local/bin/admin_frontend` و وجود `assets/console-ui/index.html` بررسی شد.
- پیش از ویرایش Compose، `/root/hambaft-deployment/cloud/hambaft.override.yml` با مجوز `0600` در `/root/.local/state/hambaft/console-release-main-6511271ec1/hambaft.override.yml` پشتیبان شد؛ SHA-256 آن `46cd5b196eaa221c7fd727a72346afdeed0bd033947f3d423036cd2db4522f91` است. فقط image سرویس `hambaft_admin_frontend` تغییر کرد. Compose `config --quiet` موفق شد و فقط همین سرویس با `--no-deps --force-recreate --pull never` بازسازی شد؛ migration یا تغییر Cloud انجام نشد. orphan `hambaft_file_explorer` دست‌نخورده ماند.
- سرویس زنده با image تازه بالا است. `/` پاسخ ۳۰۲ به `/console`، `/console` پاسخ ۳۰۸ به `/console/web` و `/console/web/login` پاسخ ۲۰۰ با فارسی و RTL داد. `/console/web/home` و `/console/web/admin/home` بدون نشست ۳۰۳ به ورود رفتند. هر ۱۳ فایل JS/CSS عمومی byte-for-byte با `console-ui/dist/assets` تطبیق داده شدند. hashهای اصلی: `console-app.js` برابر `a39ee97782ea5dfbbd8310d5727b788d70f5e060ecd97b208d2ef6ca9be46648`، `console-app.css` برابر `6607e0a0b34f5b56786f24ebee84d6a58cf9bc387fceee41b30760695a637cbb` و `console-page.js` برابر `843a8536f4e27e0b2b021156cc3ac5cf5e1b085416e7c98754e46fd04cdfab5b` هستند.
- image قبلی مستقیم `hambaft/admin-frontend:main-4c79646310-console` برای rollback حفظ شد؛ نسل قدیمی‌تر `main-a8ced6b532-console` که کانتینری به آن وصل نبود پاک شد. برای rollback، پشتیبان Compose بالا را با مجوز `0644` به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و فقط `hambaft_admin_frontend` را با همان Compose و `up -d --no-deps --force-recreate --pull never` بازسازی کنید.
- نشست مدیر برای بررسی صفحه‌های محافظت‌شده در دسترس نبود. پاسخ ۵۰۲ endpoint فضای Cloud upstream است و با این انتشار اصلاح نشد؛ تغییر در fragment دعوت فقط از ۵۰۰ محلی هنگام شکست API جلوگیری می‌کند و خطای backend را پنهان نمی‌کند.

## انتشار ثبت‌نام مستقل هم‌بافت — ۲۰۲۶-۱۲-۳۰

- وب build کد `1dd219430d` در `/srv/hambaft/web-main-1dd219430d-signup` فعال شد؛ runtime config عمومی `HAMBAFT_CORE_BASE_URL=https://app.hambaft.ir/hambaft-core` دارد. ورودی پیشین `/srv/hambaft/web-main-2055902fc-print-20261229` برای بازگشت حفظ شده است.
- image فعال `hambaft/hambaft-core:main-dd2078b3b1` با PostgreSQL 16 مستقل اجرا می‌شود. volume داده `hambaftstage_hambaft_core_registration_data` است. پیش از اجرای migration، از دیتابیس تازه dump گرفته و اعتبار archive بررسی شد؛ سپس `npm run migrate` موفق بود. Cloud PostgreSQL و GoTrue دست‌نخورده ماندند.
- تنظیم مرحله و gateway و فایل‌های env با مجوز `0600` در `/root/.local/state/hambaft/signup-backend-release-1dd219430d` پشتیبان شده‌اند. envهای زنده `.env.haf-core` و `.env.haf-db` نیز `0600` هستند؛ secretها در Git ثبت نشدند.
- `docker compose ... config --quiet` و `nginx -t` موفق شدند. Core و پایگاه healthy هستند؛ Nginx فقط مسیر `/hambaft-core/` را به Core می‌فرستد. `/`, `/hambaft-core/healthz`, `/hambaft-core/api/server-info` و `/hambaft-core/api/server-info/auth-providers` از HTTPS عمومی پاسخ ۲۰۰ دادند. provider ایمیل فعال و `signup_disabled=false` است. POST ثبت‌نام ناقص بدون ساخت کاربر، پاسخ اعتبارسنجی ۴۲۲ داد.
- root `/api/server-info` هنوز Cloud قدیمی و `max_users=1` را گزارش می‌کند؛ ثبت‌نام تازه با runtime config وب از Core استفاده می‌کند. نشست Cloud قبلی تغییر نکرد و انتقال داده انجام نشد. SMTP با STARTTLS اجباری، IP داخلی و نام TLS relay تنظیم شده و `nodemailer.verify()` از Core زنده موفق شد؛ هیچ ایمیل آزمایشی نفرستادیم. **Google OAuth** با Client ID/Secret و callback `https://app.hambaft.ir/hambaft-core/gotrue/callback` فعال است. پس از خطای token exchange، Core به شبکهٔ `agents_egress` وصل شد تا به endpointهای Google دسترسی خروجی داشته باشد؛ اتصال `default` برای دیتابیس باقی ماند. Container از Core به Google token endpoint اکنون پاسخ می‌گیرد؛ تکمیل ورود تعاملی با حساب واقعی هنوز پذیرش می‌خواهد. پشتیبان stage config در `/root/.local/state/hambaft/google-oauth-egress-20261230T121423Z/hambaft.stage.yml` است.
- بازگشت اضطراری فقط پس از حفظ volume Core و بررسی حساب‌های ساخته‌شده انجام شود. تنظیم stage و gateway را از پشتیبان بالا بازیابی کنید و سرویس وب را با نسخهٔ قبلی بازسازی کنید؛ volume را حذف نکنید. اگر کاربران تازه در Core ثبت‌نام کرده‌اند، Core و route آن باید روشن بمانند تا دادهٔ آنان از دسترس خارج نشود.

## انتشار فرم‌های Astryx کنسول — ۲۰۲۶-۱۲-۳۰

- commit `4c79646310a11c881dadf428f5e6ec80a128402b` از `main` منتشر شد. image `hambaft/admin-frontend:main-4c79646310-console` از bundle Vite همان commit روی image قبلی `main-a8ced6b532-console` ساخته شد؛ باینری Rust تغییر نکرد.
- تنظیم پیش از انتشار در `/root/.local/state/hambaft/console-release-main-4c79646310/hambaft.override.yml` با مجوز `0600` نگه‌داری شد؛ SHA-256 آن `f987e5ba20a668506cf7fd59e540297e6a4241c927c3a9c8b4f9612b849cbca0` است. `docker compose ... config --quiet` موفق بود و فقط `hambaft_admin_frontend` با `--no-deps --force-recreate --pull never` بازسازی شد. migration یا ارسال ایمیل نداشتیم. orphan `hambaft_file_explorer` دست‌نخورده ماند.
- پس از انتشار `/` به `/console` با ۳۰۲ و `/console` به `/console/web` با ۳۰۸ رفت؛ `/console/web/login` با ۲۰۰ و فارسی/RTL پاسخ داد. `/console/web/home` بدون نشست ۳۰۳ به login و `/console/web/admin/home` به login-v2 رفت. هر ۱۳ فایل عمومی JS/CSS با build محلی byte-for-byte برابرند و container با image جدید بالا است.
- SHA-256 فایل‌های اصلی: `console-app.js` برابر `a39ee97782ea5dfbbd8310d5727b788d70f5e060ecd97b208d2ef6ca9be46648`، `console-app.css` برابر `6607e0a0b34f5b56786f24ebee84d6a58cf9bc387fceee41b30760695a637cbb` و `console-page.js` برابر `843a8536f4e27e0b2b021156cc3ac5cf5e1b085416e7c98754e46fd04cdfab5b` هستند.
- نشست مدیر برای پذیرش تعاملی فرم‌ها در دسترس نبود. خطاهای Cloud/profile قبلی همچنان بازند: workspace و چند fragment مدیریتی ۵۰۲ و دعوت کاربر ۵۰۰ دارند؛ این image آن خطاهای backend را رفع نمی‌کند.
- بازگشت: تنظیم را با `install -m 644 /root/.local/state/hambaft/console-release-main-4c79646310/hambaft.override.yml /root/hambaft-deployment/cloud/hambaft.override.yml` بازیابی کنید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و فقط `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. image قبلی `hambaft/admin-frontend:main-a8ced6b532-console` روی میزبان حفظ شده است.

## انتشار آیکون دکمه‌های فرم و جزئیات کنسول — ۲۰۲۶-۱۲-۳۰

- commit `a8ced6b532c2b62f467091ec28e05018105f7874` از `main` منتشر شد. image `hambaft/admin-frontend:main-a8ced6b532-console` از خروجی Vite همین commit و base قبلی `main-b85ba034cb-console` ساخته شد؛ باینری Rust تغییر نکرد.
- تنظیم Compose پیش از تغییر در `/root/.local/state/hambaft/console-release-main-a8ced6b532/hambaft.override.yml` با مجوز `0600` پشتیبان شد؛ `config --quiet` موفق بود. تنها `hambaft_admin_frontend` با `--no-deps` بازسازی شد. migration و ارسال ایمیل نداشتیم. orphan `hambaft_file_explorer` دست‌نخورده ماند.
- login عمومی ۲۰۰ و فارسی/RTL است، ریشه ۳۰۲ می‌دهد، مسیر محافظت‌شده بدون نشست ۳۰۳ می‌دهد. هر ۱۳ فایل عمومی JS/CSS byte-for-byte با build محلی برابرند. image قبلی `main-b85ba034cb-console` برای rollback باقی ماند؛ نشست مدیر در دسترس نبود.
- SHA-256 فایل‌های اصلی: `console-app.js` برابر `f60908baa22416b28d20400c01983fd7fbcd3982ae92894ac1f20b0591017cb3`، `console-app.css` برابر `6607e0a0b34f5b56786f24ebee84d6a58cf9bc387fceee41b30760695a637cbb` و `console-page.js` برابر `4d11ba668e067e50594523863bc016f1bf125cd09197c84060f2f714c6ba84e8` است. برای rollback، image کنسول را در پشتیبان به `main-b85ba034cb-console` برگردانید و فقط همین سرویس را با Compose مربوط به انتشار آیکون عملیات بازسازی کنید.

## انتشار تلاش دوبارهٔ خطای ناوبری کنسول — ۲۰۲۶-۱۲-۳۰

- commit `b85ba034cbb98e1aa22afe34f3398e3e3cd83cf2` از `main` منتشر شد. image `hambaft/admin-frontend:main-b85ba034cb-console` با bundle ساخته‌شده از همین commit و base قبلی `main-00261cc07b-console` ساخته شد؛ باینری Rust تغییر نکرد.
- پیش از تغییر Compose، تنظیم فعلی در `/root/.local/state/hambaft/console-release-main-b85ba034cb/hambaft.override.yml` با مجوز `0600` پشتیبان شد و `docker compose ... config --quiet` موفق بود. فقط `hambaft_admin_frontend` با `--no-deps` بازسازی شد؛ هیچ migration یا ارسال ایمیلی انجام نشد. Compose فقط orphan موجود `hambaft_file_explorer` را گزارش کرد؛ حذف یا بازسازی نشد.
- login عمومی ۲۰۰ و فارسی/RTL است، ریشه ۳۰۲ می‌دهد، و مسیر محافظت‌شده بدون نشست ۳۰۳ به login می‌رود. هر ۱۳ فایل JS/CSS عمومی با bundle محلی byte-for-byte برابرند. image قبلی `hambaft/admin-frontend:main-00261cc07b-console` برای rollback باقی ماند. نشست مدیر پس از انتشار بررسی نشد.
- SHA-256 فایل‌های اصلی: `console-app.js` برابر `f60908baa22416b28c20400c01983fd7fbcd3982ae92894ac1f20b0591017cb3` و `console-app.css` برابر `2316c29456d769cf4b478441b70240ebbac6075b53229d80b0b067f373b7f3eb` است. rollback با برگرداندن image به `main-00261cc07b-console` در تنظیم پشتیبان و اجرای Compose همانند بخش انتشار آیکون عملیات انجام می‌شود.

## انتشار اصلاح آیکون لغو دعوت — ۲۰۲۶-۱۲-۳۰

- commit `00261cc07b48ccbb14a8bb4b8b5601fa54e5978b` از `main` منتشر شد. image `hambaft/admin-frontend:main-00261cc07b-console` از خروجی Vite همین commit و base قبلی `main-1c3b1d8e19-console` ساخته شد؛ باینری Rust تغییر نکرد.
- پیش از تغییر تنظیم Compose در `/root/.local/state/hambaft/console-release-main-00261cc07b/hambaft.override.yml` با مجوز `0600` پشتیبان شد. فقط `hambaft_admin_frontend` بازسازی شد؛ image پیشین و Cloud/GoTrue/Redis دست‌نخورده ماندند. migration یا ارسال ایمیل انجام نشد.
- Compose با `config --quiet` معتبر بود. دامنه root را با ۳۰۲ به `/console` می‌فرستد، login زنده ۲۰۰ و فارسی/RTL است و مسیر محافظت‌شده بدون نشست ۳۰۳ به login می‌رود. هر ۱۳ فایل JavaScript/CSS دارای پیشوند `console-` byte-for-byte با bundle محلی برابرند؛ سرویس با image تازه بالا است.
- Compose یک container جداگانهٔ `hambaft_file_explorer` را orphan گزارش کرد؛ حذف یا بازسازی نشد. نشست مدیر پس از انتشار بررسی نشد. آزمون React ۴۲/۴۲، Node قالب/ترجمه ۴/۴، typecheck و build موفق‌اند.
- بازگشت: تنظیم قبلی در مسیر پشتیبان بالا محفوظ است. image خط `hambaft_admin_frontend` را به `hambaft/admin-frontend:main-1c3b1d8e19-console` برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و سپس همان Compose ورودی را با `up -d --no-deps --force-recreate --pull never hambaft_admin_frontend` بازسازی کنید.

## انتشار آیکون عملیات کنسول — ۲۰۲۶-۱۲-۳۰

- commit `1c3b1d8e19a340c3666b27475a9572e087dcd11a` از `main` منتشر شد. image `hambaft/admin-frontend:main-1c3b1d8e19-console` از خروجی Vite همین commit و base قبلی `main-32d07108e8-console` ساخته شد؛ باینری Rust تغییر نکرد.
- پیش از تغییر تنظیم Compose در `/root/.local/state/hambaft/console-release-main-1c3b1d8e19/hambaft.override.yml` با مجوز `0600` پشتیبان شد. فقط `hambaft_admin_frontend` بازسازی شد؛ image پیشین و Cloud/GoTrue/Redis دست‌نخورده ماندند. migration یا ارسال ایمیل انجام نشد.
- Compose با `config --quiet` معتبر بود. دامنه root را با ۳۰۲ به `/console` می‌فرستد، login زنده ۲۰۰ و فارسی/RTL است و مسیر محافظت‌شده بدون نشست ۳۰۳ به login می‌رود. هر ۱۳ فایل JavaScript/CSS دارای پیشوند `console-` byte-for-byte با bundle محلی برابرند؛ سرویس با image تازه بالا است.
- Compose یک container جداگانهٔ `hambaft_file_explorer` را orphan گزارش کرد؛ حذف یا بازسازی نشد. نشست مدیر پس از انتشار بررسی نشد. آزمون React ۴۱/۴۱، typecheck و build موفق‌اند.
- بازگشت: تنظیم قبلی در مسیر پشتیبان بالا محفوظ است. image خط `hambaft_admin_frontend` را به `hambaft/admin-frontend:main-32d07108e8-console` برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و سپس همان Compose ورودی را با `up -d --no-deps --force-recreate --pull never hambaft_admin_frontend` بازسازی کنید.

## انتشار پیام کد HTTP کنسول — ۲۰۲۶-۱۲-۳۰

- commit `32d07108e8b8cc3961b4c7a0d9c75166b417c0da` از `main` منتشر شد. image `hambaft/admin-frontend:main-32d07108e8-console` از خروجی Vite همین commit و base قبلی `main-2d1e51ebd8-console` ساخته شد؛ باینری Rust تغییر نکرد.
- پیش از تغییر تنظیم Compose در `/root/.local/state/hambaft/console-release-main-32d07108e8/hambaft.override.yml` با مجوز `0600` پشتیبان شد. فقط `hambaft_admin_frontend` بازسازی شد؛ image پیشین و Cloud/GoTrue/Redis دست‌نخورده ماندند. migration یا ارسال ایمیل انجام نشد.
- Compose با `config --quiet` معتبر بود. دامنه root را با ۳۰۲ به `/console` می‌فرستد، login زنده ۲۰۰ و فارسی/RTL است و مسیر محافظت‌شده بدون نشست ۳۰۳ به login می‌رود. فایل‌های عمومی `console-app.js` و `console-app.css` byte-for-byte با bundle محلی برابرند؛ سرویس با image تازه بالا است.
- Compose یک container جداگانهٔ `hambaft_file_explorer` را orphan گزارش کرد؛ حذف یا بازسازی نشد. نشست مدیر پس از انتشار بررسی نشد. آزمون React ۴۱/۴۱، Node قالب/ترجمه ۴/۴، typecheck و build موفق‌اند؛ خطای backend همچنان وجود دارد و فقط کد HTTP آن در UI نمایش داده می‌شود.
- بازگشت: تنظیم قبلی در مسیر پشتیبان بالا محفوظ است. image خط `hambaft_admin_frontend` را به `hambaft/admin-frontend:main-2d1e51ebd8-console` برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را اجرا کنید و سپس همان Compose ورودی را با `up -d --no-deps --force-recreate --pull never hambaft_admin_frontend` بازسازی کنید.

## انتشار اصلاح بخش دعوت کنسول — ۲۰۲۶-۱۲-۳۰

- commit `2d1e51ebd893ae08fdae3770ecb6f8bf5d6f028e` از `main` منتشر شد. image تازه `hambaft/admin-frontend:main-2d1e51ebd8-console` از خروجی Vite همان commit و base قبلی `main-8a15d0ee1c-console` ساخته شد؛ باینری Rust تغییر نکرد.
- پیش از تغییر تنظیم Compose در `/root/.local/state/hambaft/console-release-main-2d1e51ebd8/hambaft.override.yml` با مجوز `0600` پشتیبان شد. فقط `hambaft_admin_frontend` بازسازی شد؛ image پیشین و Cloud/GoTrue/Redis دست‌نخورده ماندند. migration یا ارسال ایمیل انجام نشد.
- Compose با `config --quiet` معتبر بود. `https://console.hambaft.ir/` به `/console` با ۳۰۲ می‌رود؛ صفحهٔ ورود ۲۰۰ و فارسی/RTL است؛ مسیر محافظت‌شده بدون نشست ۳۰۳ به ورود می‌رود. فایل‌های عمومی `console-app.js` و `console-app.css` byte-for-byte با bundle محلی برابرند. سرویس فعال با image تازه بالا است.
- هنگام بازسازی Compose یک container جداگانهٔ `hambaft_file_explorer` را orphan گزارش کرد؛ حذف یا بازسازی نشد. نشست مدیر و خود صفحهٔ دعوت پس از انتشار با مرورگر نشست‌دار آزموده نشدند. آزمون محلی React ۴۰/۴۰، Node قالب/ترجمه ۴/۴، typecheck و build موفق‌اند؛ endpoint ایمیل هم عمداً فراخوانی نشد.
- بازگشت: فقط image خط `hambaft_admin_frontend` در `hambaft.override.yml` را به `hambaft/admin-frontend:main-8a15d0ee1c-console` برگردانید و همان سرویس را با فرمان Compose بخش قبل بازسازی کنید. تنظیم پیشین در مسیر پشتیبان بالا محفوظ است.

## انتشار پوستهٔ آیکون‌دار کنسول — ۲۰۲۶-۱۲-۳۰

- commit `8a15d0ee1cd08742bf0cb7ea8d38a5d8ad953ce0` روی `main` push و SHA شاخهٔ دوردست با آن تطبیق داده شد. تست کامل رابط ۳۹/۳۹ و قالب/ترجمه ۴/۴، تست نهایی پوسته ۱۴/۱۴، typecheck و build موفق‌اند.
- تنها `hambaft_admin_frontend` بازسازی شد: image `hambaft/admin-frontend:main-8a15d0ee1c-console`. چون تغییرهای این commit فقط package و React کنسول‌اند، bundle تولیدی Vite از همین سورس روی image قبلی کنسول `main-18f252ab8-console` در یک image تازه قرار گرفت؛ باینری Rust تغییر نکرد. image قدیمی و تنظیمات پیشین حفظ شدند. پشتیبان تنظیمات: `/root/.local/state/hambaft/console-release-main-8a15d0ee1c/hambaft.override.yml`.
- build کامل `Dockerfile.monorepo` روی میزبان فقط legacy Docker builder داشت و BuildKit/buildx در دسترس نبود. دریافت image سازندهٔ Rust فضای آزاد را تا ۶۹۴ MiB پایین آورد؛ ساخت متوقف و intermediate imageهای همان تلاش پاک شدند. سپس build سبک image از bundle منبع‌ساخته با موفقیت انجام شد. پس از انتشار حدود ۱٫۴ GiB فضای ریشه آزاد بود.
- `/` به `/console` هدایت می‌شود، صفحهٔ login پاسخ ۲۰۰ و `<html lang="fa" dir="rtl">` دارد، صفحهٔ محافظت‌شده بدون نشست به login برمی‌گردد. SHA فایل‌های عمومی `console-app.js` و `console-app.css` به‌ترتیب با bundle محلی برابرند: `ba8944e4325680cbb64ea0a35b4f637f6e035f567fad9d7e6c775042974b0b25` و `08a66c4a6af89ef5d95093e101f311918d7ca3f83721a6a432211b60971bdb1d`.
- بررسی نشست‌دار فقط خواندنی پس از انتشار: sign-in و admin home پاسخ ۲۰۰ دادند. `user/invite` و `user/workspace-usage` پاسخ ۵۰۰؛ `admin/commerce`, `admin/imports`, `admin/workspaces`, `admin/invitations` و `admin/guests` پاسخ ۵۰۲ دادند. مسیرهای دیگر بررسی‌شده پاسخ ۲۰۰ دادند. این خطاها در لایهٔ API/profile Cloud باقی‌اند و انتشار پوسته آن‌ها را رفع نکرده است. فقط GETها به مسیرهای پنل فراخوانی شدند و نشست در پایان بسته شد؛ هیچ داده‌ای تغییر نکرد.
- بازگشت: فایل پشتیبان تنظیمات را به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید و فقط `hambaft_admin_frontend` را با همان فرمان Compose runbook بازسازی کنید. image قبلی `hambaft/admin-frontend:main-18f252ab8-console` محلی نگه داشته شده است.

## انتشار بازطراحی کنسول مدیریت — ۲۰۲۶-۱۲-۲۹

- سورس رابط از commit `18f252ab86634a8903c821987125c9306e11bde5` ساخته شد. `pnpm run build` در `services/cloud-legacy/admin_frontend/console-ui` و build release باینری `admin_frontend` موفق بودند. image فعال `hambaft/admin-frontend:main-18f252ab8-console` است؛ فقط سرویس `hambaft_admin_frontend` بازسازی شد.
- پیش از تغییر، تنظیم Compose در `/root/.local/state/hambaft/console-release-main-18f252ab8/hambaft.override.yml` نگه‌داری شد. تصویر قبلی `hambaft/admin-frontend:2026-12-12-r4` هنوز برای rollback موجود است. Cloud، GoTrue و Redis بازسازی نشدند؛ migration یا تغییر داده انجام نشد.
- `https://console.hambaft.ir/` پس از redirect به صفحهٔ ورود فارسی/RTL با ۲۰۰ پاسخ داد. فایل‌های JavaScript و CSS عمومی byte-for-byte با خروجی commit برابرند. مرورگر headless، login-card را روی desktop و viewport موبایل بدون خطای JavaScript نمایش داد؛ `/console/web/home` بدون نشست به login برمی‌گردد.
- پذیرش dashboard و عملیات پس از ورود با نشست واقعی مدیر انجام نشد. APIهای helpdesk، آمار first-party، مدیریت قیمت/Zibal و SMS/email همچنان در UI غیرفعال می‌مانند تا قرارداد و مجوز سمت سرور فراهم شود.

## انتشار ابزارهای داخلی قالب چاپ Agent — ۲۰۲۶-۱۲-۲۹

- از commit `a16a70a09` image `hambaft/agents:main-a16a70a09` ساخته و فقط `hambaft_agents` بازسازی شد. MCP `hambaft/local-mcp:main-2055902fc` و وب `/srv/hambaft/web-main-2055902fc-print-20261229` تغییری نکردند. image پیشین Agent `main-99bfe9161` و پشتیبان تنظیم مرحله `/root/.local/state/hambaft/agent-print-ai-release-a16a70a09/hambaft.stage.yml` برای بازگشت نگه داشته شدند.
- پیش از بازسازی صف اجرای Agent و ورکر خالی بود؛ migration تازه‌ای لازم نشد. Agent و MCP پس از بازسازی healthy و `/health` هر دو ۲۰۰ هستند. image فعال Agent هر پنج ابزار داخلی چاپ را در `toolCatalog` دارد.
- اجرای نهایی ترکیبی MCP/Agent برابر ۵۹/۵۹ موفق بود. بازآزمایی هدفمند این نوبت ۲۰/۲۰ برای MCP/Agent قالب چاپ، ۱۷/۱۷ برای وب قالب/داده/PDF/editor و ۲/۲ برای تولید واقعی PDF با pdfme (چندصفحه، جدول، شکل و تصویر) موفق شد. `tools/list` زنده در MCP کامل و مدیریت به‌ترتیب ۳۷۸ و ۳۰۶ ابزار دارد و هر پنج ابزار چاپ حاضرند؛ کاتالوگ Agent داخل کانتینر نیز هر پنج ابزار داخلی را دارد. ورودی‌های عمومی وب با دارایی‌های نسخهٔ فعال تطبیق داده شده‌اند.
- علت 404 عملیات `8ad0be630b4a85b164dfed1dfa42fd810124280d44c6138e72a554c16c1e146d` قطعی شد: MCP پیشوند `workers/` را از مسیر `mcp-component-drafts` جا انداخته بود. عملیات در `2026-12-26T14:22:04Z` ثبت شد و commit اصلاح مسیر `4a720cd1b` در `14:25:52Z` ساخته شد. image فعال MCP یعنی `main-2055902fc` این اصلاح را شامل می‌شود؛ hash فایل داخل کانتینر با سورس برابر است و Agent endpoint را دارد. آزمون‌های محلی MCP/Agent برای مسیر ۲۷/۲۷ موفق شدند؛ آزمون PostgreSQL جداگانه به‌دلیل نبودن پایگاه تست skip شد. CTE نیز با نقش runtime در تراکنش rollback‌شده draft و نسخه را ساخت. store زنده پس از اصلاح ۳۴ تولید را نشان داد (۲۲ موفق، ۱۲ شکست در generation، صفر شکست `save_draft`)؛ این آمار را نمی‌توان به workspace کاربر نسبت داد و preview/install را ثبت نمی‌کند.
- ساخت و ویرایش قالب با نشست واقعی یا نصب Custom View روی workspace آزمایشی انجام نشد؛ این میزبان ابزار انتشار نشست کاربر ندارد و دادهٔ واقعی کاربر برای آزمون تغییر داده نشد. همین آزمون نشست‌دار گام بعد پذیرش است.

## انتشار قالب‌های چاپ MCP و وب — ۲۰۲۶-۱۲-۲۹

- از `main` نسخهٔ `2055902fc` منتشر شد. سرویس MCP با `hambaft/local-mcp:main-2055902fc`، Agent با `hambaft/agents:main-99bfe9161` و وب در `/srv/hambaft/web-main-2055902fc-print-20261229` فعال‌اند. تصویر قبلی MCP `main-4a720cd1b`، تصویر قبلی Agent `main-09b09101d` و وب قبلی `/srv/hambaft/web-main-09b09101d-mobile-nav-20261229` نگه داشته شدند.
- پشتیبان خصوصی تنظیمات و schema در `/root/.local/state/hambaft/print-templates-release-da595df25` است. پیش از تغییر سرویس، صف Agent و ورکر خالی بود. مهاجرت افزایشی `hambaft_workers.print_templates` و index آن اجرا شد؛ نقش runtime واقعی `hambaft_agents` مجوزهای `SELECT, INSERT, UPDATE, DELETE` را دارد. Cloud و کنسول بازسازی نشدند.
- سلامت داخلی Agent و MCP هر دو ۲۰۰ و healthy است. `initialize` و `tools/list` در `/mcp`, `/mcp/manage` و `/mcp/agent` پاسخ ۲۰۰ دادند: به‌ترتیب ۳۷۸، ۳۰۶ و ۲۷ گروه ابزار. ابزارهای چاپ و Custom View در profile مدیریت/کامل مستقیم، و در profile agent داخل گروه‌های `automation_*`, `database_*`, `worker_*` حاضرند. پنج ورودی اصلی وب پاسخ ۲۰۰ دادند و SHA-256 آن‌ها با نسخهٔ فعال یکسان است؛ endpoint چاپ بدون نشست ۴۰۱ داد.
- آزمون‌های MCP مسیر Worker و قالب چاپ ۳۱/۳۱، Agent CRUD و Runtime قبلی، دو suite وب و ترجمه در بیلد قبلی موفق‌اند. عملیات ساخت/ویرایش چاپ و نصب Custom View با نشست واقعی اجرا نشد، چون نشست یا workspace آزمایشی مجاز در دسترس ابزار انتشار نیست؛ دادهٔ workspace کاربر تغییر نکرد.
- ابزارهای مستقیم قالب چاپ برای هوش مصنوعی داخلی Agent پس از این انتشار به سورس اضافه شده‌اند و انتشار تصویر تازهٔ Agent در گام بعد ثبت می‌شود. build کامل TypeScript و lint وب در این نوبت نگذشتند/کامل نشدند؛ lint هدفمند به سقف حافظه رسید و بررسی نوع از اجرای پیشین با خطای داخلی TypeScript متوقف شده بود.

## رفع خطای بازشدن فضای کاری موبایل — ۲۰۲۶-۱۲-۲۷

- وب `238631bea0e6bd41f7c08679c50ac76030079a68` از `/srv/hambaft/web-main-238631bea-mobile` منتشر شد. خطای React #130 در آزمون ساخت production با اجزای کشویی بازتولید و رفع شد؛ آزمون مرورگری با مشخصات Android و ۵۲ آزمون متمرکز موفق‌اند. کاربر بازشدن فضای کاری در Chrome گوشی را تأیید کرد.
- فقط وب بازسازی شد؛ Agent روی `hambaft/agents:main-38b810933` ماند و داده یا schema تغییر نکرد. خروجی پنج بخش، فایل اصلی و chunk نوار موبایل با سایت عمومی برابرند؛ endpointهای عمومی و سلامت Agent بررسی شدند. پشتیبان `/root/.local/state/hambaft/mobile-130-release-238631bea-wqfnkh4b` و نسخهٔ وب `/srv/hambaft/web-main-38b810933-mobile` برای بازگشت حفظ شدند؛ manifest جدید `/root/.local/state/hambaft/web-inventories/238631bea-mobile.json` است.
- در تلاش اول بررسی خودکار فایل عمومی به timeout خورد و انتشار خودکار بازگردانده شد؛ تلاش دوم با همان خروجی و کنترل همهٔ فایل‌ها موفق شد. پذیرش ویرایش و دیتابیس با حساب کاربر هنوز باقی است.

## انتشار ویرایش و ناوبری موبایل — ۲۰۲۶-۱۲-۲۷

- وب `38b810933e075e34ae9624258a9d7df819edd417` از `/srv/hambaft/web-main-38b810933-mobile` و Agent از image `hambaft/agents:main-38b810933` فعال‌اند. بیلد وب و image از آرشیو پاک همین commit موفق شد. پنج ورودی وب، فایل اصلی JavaScript، endpointهای عمومی، سلامت Agent و رد درخواست بدون نشست بررسی شدند. schema تغییری نداشت و migration انجام نشد.
- پشتیبان تنظیمات و schema در `/root/.local/state/hambaft/mobile-release-38b810933-q5v7cg2r` است. برای بازگشت زیر قفل انتشار، مسیر وب `/srv/hambaft/web-main-a71724d80-mobile` و image `hambaft/agents:main-44a5e167d` را بازگردانید و فقط وب و Agent را بازسازی کنید. manifest جدید `/root/.local/state/hambaft/web-inventories/38b810933-mobile.json` است.
- تلاش اول به‌علت دسترسی پوشهٔ عمومی پاسخ ۵۰۰ داد و خودکار بازگردانده شد؛ پس از اصلاح دسترسی پوشه‌ها، انتشار دوم و تطبیق فایل‌ها موفق شد. هنگام ساخت انتشار، دسترسی خواندن و پیمایش nginx به همهٔ پوشه‌های خروجی را پیش از بازسازی وب بررسی کنید. پذیرش واقعی Android Chrome هنوز انجام نشده است.

## انتشار نسخهٔ وب برای بررسی خطای Android Chrome — ۲۰۲۶-۱۲-۲۶

- از سورس تمیز کامیت `a71724d8046f5dd42e390ecc5c73cbd7ae6c53b3` بیلد وب موفق ساخته شد. مسیر فعال `/srv/hambaft/web-main-a71724d80-mobile` و manifest آن `/root/.local/state/hambaft/web-inventories/a71724d80-mobile.json` است.
- پیش از تغییر تنظیم، نسخهٔ قبلی `hambaft.stage.yml` در `/root/.local/state/hambaft/mobile-web-release-a71724d80/hambaft.stage.yml` نگهداری شد. خروجی پیشین `/srv/hambaft/web-main-e70208636-compact` و manifest آن حفظ شدند.
- فقط `appflowy_web` بازسازی شد. صفحهٔ اصلی، Worker Studio، Agent Studio، مرورگر فایل و ویرایشگر چاپ و ورودی‌های JS/CSS با بیلد برابرند؛ همهٔ مسیرها، `/api/server-info`، `/api/server-info/auth-providers` و `/gotrue/settings` پاسخ ۲۰۰ دادند. هیچ migration یا تغییری در داده انجام نشد.
- پذیرش واقعی روی Android Chrome انجام نشده چون نشست و تصویر خطا در دسترس نبود. کاربر باید پس از بازکردن دوبارهٔ سایت، همان عمل را امتحان کند؛ اگر خطا باقی است، URL، عمل دقیق و تصویر آن برای تشخیص لازم‌اند. برای بازگشت، mount را به مسیر قبلی برگردانید و فقط `appflowy_web` را بازسازی کنید.

## رفع RESOURCE_NOT_FOUND در ساخت Custom View — ۲۰۲۶-۱۲-۲۶

علت قطعی خطای عملیات ۱۲۵۲۰۱ میلی‌ثانیه‌ای، مسیر compiler در Agent بود: بعد از تولید مدل `workers.handle` با `['build']` فراخوانی می‌شد، درحالی‌که مسیر مجاز `['projects','build']` است. پاسخ 404 به `RESOURCE_NOT_FOUND` تبدیل می‌شد و پیش‌نویس ذخیره نمی‌شد. مسیر اصلاح شد و آزمون regression آن به مجموعه افزوده شد.

commit `7b53fdd36` به `origin/main` فرستاده شد. image `hambaft/agents:main-7b53fdd36` از آرشیو پاک همین commit ساخته و فقط `hambaft_agents` بازسازی شد؛ MCP روی `hambaft/local-mcp:main-19c50245a` باقی ماند. صف Agent، گردش‌کارهای استودیو، تیم، اجرای ورکر، leaseها و وب‌هوک‌های در حال اجرا پیش از بازسازی صفر بودند. هیچ migration یا تغییری در داده انجام نشد.

۵۱ آزمون هدفمند Worker/MCP/Agent موفق شدند. Agent و MCP سالم‌اند؛ `/health` داخلی هر دو ۲۰۰ داد. hash فایل‌های `server.js` و `worker-generation.js` در image با commit تطبیق دارد. `initialize` و `tools/list` روی `/mcp/manage` موفق‌اند و هر شش ابزار Custom View حاضرند. تولید با نشست واقعی هنوز انجام نشده چون در workspace پیش‌نویس می‌نویسد؛ کاربر باید پس از تازه‌سازی اتصال MCP در Appflow و گفت‌وگوی جدید، یک عملیات تازه امتحان کند.

پشتیبان تنظیم مرحله در `/root/.local/state/hambaft/worker-build-route-release-7b53fdd36/hambaft.stage.yml` است. برای rollback، پشتیبان را برگردانید و فقط `hambaft_agents` را با image پیشین `hambaft/agents:main-19c50245a` بازسازی کنید. پس از پاکسازی cacheها، کانتینرهای متوقف، imageهای بی‌برچسب و سه کپی build قدیمی، ۵٫۹ گیگابایت فضا آزاد است و دیسک ۹۳٪ پر است؛ volumeها و پشتیبان‌های نگهداری حفظ شدند.

## انتشار اصلاح timeout ساخت مؤلفهٔ سفارشی MCP — ۲۰۲۶-۱۲-۲۶

commit `19c50245a` به `origin/main` فرستاده شد. imageهای `hambaft/local-mcp:main-19c50245a` و `hambaft/agents:main-19c50245a` از آرشیو همان commit ساخته شدند. فقط `appflowy_mcp` و `hambaft_agents` بازسازی شدند؛ صف Agent، گردش‌کار استودیو، اجرای ورکر، leaseها و وب‌هوک‌های در حال اجرا پیش از بازسازی صفر بودند. migration یا تغییر داده انجام نشد.

هر دو سرویس سالم‌اند و `/health` داخلی ۲۰۰ داد. SHA-256 فایل‌های `worker-components.js`، `workspace-tools.js`، `runtime.js` و `server.js` داخل image با commit تطبیق دارد. `initialize` و `tools/list` عمومی روی `/mcp/manage` موفق‌اند؛ فهرست ۳۰۱ ابزار دارد و شش ابزار ساخت نمای سفارشی، تولید، پیش‌نمایش، دریافت پیش‌نویس و انتشار حاضرند. آزمون‌های MCP برابر ۱۸/۱۸ و Runtime Agent برابر ۱۰/۱۰ موفق شدند. آزمون نوشتنی تولید با نشست واقعی اجرا نشد، چون پیش‌نویس در دادهٔ workspace ذخیره می‌شود و هنوز workspace آزمایشی مجاز برای پذیرش زنده فراهم نشده است.

پشتیبان محدود به مالک تنظیم مرحله در `/root/.local/state/hambaft/worker-timeout-release-19c50245a/hambaft.stage.yml` نگهداری می‌شود. تصویرهای قبلی `hambaft/local-mcp:main-42ee4d8d0` و `hambaft/agents:main-42ee4d8d0` برای بازگشت حفظ شدند. برای rollback، پشتیبان تنظیم مرحله را برگردانید و فقط `appflowy_mcp` و `hambaft_agents` را بازسازی کنید. فضای آزاد دیسک پس از پاکسازی cacheهای قابل‌بازسازی، imageهای بی‌برچسب، کانتینرهای متوقف و خروجی‌های `dist` قدیمی از حدود ۲٫۱ به ۴٫۲ گیگابایت رسید؛ volumeها و پشتیبان‌های نگهداری حفظ شدند.

## انتشار ستون‌های پویای کتابخانه — ۲۰۲۶-۱۲-۲۴

کامیت `e702086364abae891a4a5d71f141aa1b3e9517f6` روی `main` فرستاده و منتشر شد. ساخت کامل وب از این کامیت موفق است و تصویر `hambaft/agents:main-e70208636` از همان سورس ساخته شد؛ ورود ماژول‌های `server.js` در تصویر موفق بود. فهرست ۳۰۱۷ دارایی در `/root/.local/state/hambaft/web-inventories/e70208636-compact.json` ثبت شده و وب در `/srv/hambaft/web-main-e70208636-compact` فعال است. فایل `/static/js/useOpenDatabaseAsPage-BAvcNz4n.js` با SHA-256 برابر `58fe4effc3c1fc38d0353e11e875b92ad4d9b914e4fdb9851bc2110c292f130a` با نسخهٔ عمومی یکسان است.

صفحهٔ اصلی، Worker Studio، مرورگر فایل، ویرایشگر چاپ و پیش‌نمایش زندهٔ پورت ۸۰۰۳ پاسخ ۲۰۰ دادند. Agent داخلی `/health` پاسخ ۲۰۰ و مسیر جزئیات بدون نشست پاسخ ۴۰۱ داد. Agent و وب سالم‌اند؛ Cloud و MCP سالم ماندند. فقط `appflowy_web` و `hambaft_agents` بازسازی شدند؛ مهاجرت یا تغییر داده انجام نشد. هیچ اجرای Agent، جریان استودیو، تیم یا ورکرِ فعال پیش از بازسازی نبود.

پشتیبان محدود به مالک در `/root/.local/state/hambaft/library-dynamic-details-e70208636.EnEcyd` شامل `hambaft.stage.yml`، فایل محیط Agent و خروجی schema-only برای `hambaft_agents` و `hambaft_workers` است. برای بازگشت، زیر قفل انتشار مسیر وب را به `/srv/hambaft/web-main-636331c33-compact` برگردانید و تصویر Agent را به `hambaft/agents:main-0c4f8cd02` تنظیم کنید؛ فقط همان دو سرویس را بازسازی کنید. نسخه‌ها و پشتیبان نگه داشته شوند.

۱۴ آزمون سرویس کتابخانه و پنج آزمون رابط موفق شدند. بررسی نوع کامل با حافظهٔ پیش‌فرض به OOM خورد و اجرای ۴ گیگابایتی با خطای داخلی TypeScript 5.0.4 (`RangeError: Map maximum size exceeded`) پایان یافت. ESLint متمرکز پس از حدود یک دقیقه بدون خروجی قطع شد. پذیرش تعاملی با نشست واقعی کاربر باقی است.

## انتشار اصلاح چیدمان مشخصات دیتابیس — ۲۰۲۶-۱۲-۲۴

کامیت `636331c338399ce3d6e8283b4d6fff5d595b3fc0` از سورس تمیز ساخته و در https://app.hambaft.ir منتشر شد. وب در `/srv/hambaft/web-main-636331c33-compact` و فهرست دارایی‌ها در `/root/.local/state/hambaft/web-inventories/636331c33-compact.json` فعال است. صفحهٔ عمومی پاسخ ۲۰۰ داد؛ فایل `static/js/useOpenDatabaseAsPage-CE57W4_w.js` با هش `786b55cb64da988aedbe0410ff87491a2ca64740ca7c61c9895cf95091b7ee68` با خروجی محلی یکسان است. پیش‌نمایش Vite پورت ۸۰۰۳ هم پاسخ ۲۰۰ داد.

فقط کانتینر `appflowy_web` بازسازی شد. Agent، MCP، Cloud و داده‌ها تغییر نکردند و مهاجرتی اجرا نشد. مسیر قبلی `/srv/hambaft/web-main-0c4f8cd02` حفظ شده است. پشتیبان تنظیم مرحله در `/root/.local/state/hambaft/row-layout-release-636331c33-TuD8bX3m/hambaft.stage.yml` است. برای بازگشت، زیر قفل انتشار مسیر قبلی را در تنظیم مرحله برگردانید و فقط سرویس وب را بازسازی کنید.

## انتشار منوی صفحه و چیدمان تب‌های ردیف — ۲۰۲۶-۱۲-۲۴

کامیت `2388ecb3f` از سورس تمیز ساخته و روی https://app.hambaft.ir منتشر شد. وب در `/srv/hambaft/web-main-2388ecb3f-compact` فعال است و manifest دارایی‌ها `/root/.local/state/hambaft/web-inventories/2388ecb3f-compact.json` است. فقط کانتینر `appflowy_web` بازسازی شد؛ Agent، MCP، Cloud و داده‌های پایگاه تغییر نکردند و مهاجرتی اجرا نشد.

صفحه و دارایی اصلی با پاسخ ۲۰۰ بررسی شدند. SHA-256 دارایی عمومی `/static/js/index-C9C_JTx2.js` با فایل نسخهٔ منتشرشده برابر `0d74aa1d94a57e4a55cc949f27aa4c6f15fadb8c62ca8bb9840bb1e668f5eed3` است. تنظیم مرحله و manifest نسخهٔ پیشین در `/root/.local/state/hambaft/page-actions-release-2388ecb3f` پشتیبان‌گیری شدند؛ وب قبلی `/srv/hambaft/web-main-0997b6191-compact` برای بازگشت حفظ شده است. برای rollback زیر قفل انتشار mount وب را به مسیر قبلی برگردانید و فقط `appflowy_web` را بازسازی کنید.

## انتشار کم‌حجم و بایگانی نسخه‌ها — ۲۰۲۶-۱۲-۲۳

وب `c885af2a3` از `/srv/hambaft/web-main-c885af2a3-compact` سرو می‌شود. فهرست آن `/root/.local/state/hambaft/web-inventories/c885-compact.json` است. در انتشار بعد همین مسیرها را به گزینهٔ `--previous` بدهید. از کپی کامل خروجی یا سورس نسل قبل خودداری کنید و پوشهٔ موقت ساخت را پس از بررسی انتشار پاک کنید.

پشتیبان مرحله و دادهٔ MCP در `/root/.local/state/hambaft/web-compact-c885-bj_z40d9` است. برای بازگشت، زیر قفل انتشار تنظیمات مرحله را با این پشتیبان مقایسه کنید و مسیر وب و تصویر MCP پیشین را بازگردانید. سرویس‌های مربوط را بازسازی و سایت و سلامت MCP را بررسی کنید. داده را تنها پس از بررسی تغییرهای جدید بازگردانید.

لاگ وب و MCP در `hambaft.stage.yml` با تنظیم زیر محدود شده است. این تنظیم برای سایر سرویس‌ها هنوز اعمال نشده است.

```yaml
logging:
  driver: json-file
  options:
    max-size: "10m"
    max-file: "3"
```

آرشیوهای سورس در `/root/.local/state/hambaft/maintenance/web-source-archive-Z0lVh0MT` و `/root/.local/state/hambaft/maintenance/web-source-archive-LreqnD7X` و خروجی‌های تاریخی در `/root/.local/state/hambaft/maintenance/web-runtime-archive-PTcuRbeq` هستند. آرشیوها را در پوشهٔ خالی با `tar --zstd -xpf` باز کنید. تصویرهای قدیمی در `/root/.local/state/hambaft/maintenance/docker-images-archive-lKNsK40L` هستند و با `zstd -dc images.tar.zst | docker image load` بازمی‌گردند. پیش از پاک‌سازی بعدی، شناسه‌ها، لایه‌ها، ارجاع کانتینرها و تنظیم فعال و نسخهٔ بازگشت را بررسی کنید. پاک‌سازی عمومی Docker و حذف داده‌های پایگاه انجام نشد.

## آماده‌سازی کم‌حجم انتشار وب — ۲۰۲۶-۱۲-۲۳

در هر انتشار، خروجی تمیز `dist` را از commit ثبت‌شده بسازید. برای تولید مقصد تازه از ابزار زیر استفاده کنید. فهرست خارج از پوشهٔ سرو وب نگهداری می‌شود و فقط محتوای همان بیلد را ثبت می‌کند.

```bash
node apps/web/scripts/prepare-release.mjs "$BUILD/dist" "$NEW" "$NEW_INVENTORY" \
  --previous "$OLD" "$OLD_INVENTORY"
```

فایل‌های ثابت نسل پیش برای تب‌های باز یک نسل نگهداری می‌شوند. مسیرها و SHA-256 بررسی می‌شوند و فایل‌های یکسان در صورت امکان با پیوند سخت مشترک می‌مانند. برای گذار از انتشار قدیمی فاقد فهرست، یک بار `--legacy-previous "$OLD"` را به جای دو گزینهٔ بالا بدهید. این گذار ممکن است دارایی‌های قدیمی را تا انتشار بعدی نگه دارد. پس از تأیید انتشار، مقصد قبلی و تنظیمات بازگشت را حفظ کنید. پوشهٔ کامل انتشار قبلی را به مقصد تازه کپی نکنید.

سورس ساخت را در پوشهٔ موقت جدا از نسخهٔ سرو شده بسازید و پس از موفقیت آزمون و انتشار پاک کنید. برای حذف نسخه‌های تاریخی، مراجع کانتینرها، پردازش‌ها و تنظیم فعال را بررسی کنید. آرشیو خصوصی، صحت فشرده‌سازی و فهرست مسیرها و فرادادهٔ مبدا را پیش از حذف کپی بازشده بررسی کنید. پشتیبان داده و تنظیمات و نسخهٔ بازگشت فعال را نگه دارید.

## انتشار رابط گفت‌وگو و مهارت — ۲۰۲۶-۱۲-۲۳

وب `846eb185e` در `/srv/hambaft/web-main-846eb185e` فعال شد. پشتیبان تنظیمات و داده در `/root/.local/state/hambaft/agent-chat-ui-846eb185e-p6amle2x` و وب پیشین در `/srv/hambaft/web-main-e37240f98-r1` حفظ شدند. مهاجرت اجرا نشد و تصویر Agent تغییر نکرد. برای بازگشت، زیر قفل انتشار مسیر وب قبلی را در تنظیمات مرحله بازگردانید و فقط سرویس وب را بازسازی کنید. پیش از بازگرداندن داده، تغییرهای بعد از انتشار را بررسی کنید.

# انتشار وب هم‌بافت

## انتشار تکمیلی فرم‌های دیداری — ۲۰۲۶-۱۲-۲۳

وب از daa6bb48b774e76949867dbb329d2a666f445db5 در /srv/hambaft/web-main-daa6bb48b منتشر شد. پشتیبان تنظیمات در /root/.local/state/hambaft/nocode-daa6bb48b/backup و وب پیشین در /srv/hambaft/web-main-ab5109d48 برای بازگشت حفظ شدند. فقط وب بازسازی شد و مهاجرتی لازم نبود. سلامت سرویس‌ها، پنج ورودی، ۱۰ فایل عمومی و قلم تأیید شدند. پذیرش با حساب و مدل واقعی باقی است.

## انتشار سازندهٔ بدون کد — ۲۰۲۶-۱۲-۲۳

نسخهٔ ab5109d4860076864a97018c7b13ad0ad8dab7b5 با وب /srv/hambaft/web-main-ab5109d48 و تصویر hambaft/agents:recovery-31582eb5a0 منتشر شد. کد سرویس‌های این تصویر با کامیت انتشار یکسان است. runner از /opt/hambaft-worker-runner/ab5109d48600 و تصویر خصوصی قفل‌شده استفاده می‌کند.

پشتیبان تنظیمات، محیط و واحد runner و دو شِمای پایگاه در /root/.local/state/hambaft/recovery-31582eb5a0/backup نگهداری می‌شود. فهرست بازیابی بررسی و جدول تاریخچهٔ پیش‌نویس به‌صورت افزایشی ساخته شد. وب /srv/hambaft/web-main-c606e24b6 و تصویر پیشین Agent برای بازگشت حفظ شدند. زیر قفل انتشار و پس از بررسی نبود اجرای فعال، تنظیمات پشتیبان را برای بازگشت بررسی کنید، سپس واحد runner را بازخوانی و سرویس‌های وب و Agent را بازسازی کنید. دادهٔ زنده را بدون بررسی تغییرات بعدی بازیابی نکنید.

ساخت وب، سلامت سرویس‌ها، ساخت مجاز در محیط خصوصی، رد درخواست بدون مجوز و تشخیص امن خطای ساخت موفق بودند. پنج ورودی وب، ۱۰ فایل عمومی و قلم تطبیق داشتند. مسیر سازگار Cloud در ذخیرهٔ فراداده بررسی دسترسی و نسخه دارد و بازهٔ خواندن تا نوشتن اتمی نیست. پذیرش تولید و درج با حساب و مدل واقعی باقی است.

## انتشار رابط تنظیم ایجنت — ۲۰۲۶-۱۲-۲۳

وب از کامیت `c606e24b606000b794c560adf2a7fcdc62bb06f6` منتشر شد. پشتیبان تنظیمات و شِماها در `/root/.local/state/hambaft/agent-ui-release-c606e24b6-xjfq7u6t` و وب پیشین در `/srv/hambaft/web-main-162c0d412` برای بازگشت نگهداری می‌شوند. مهاجرتی انجام نشد و Agent و MCP بازسازی نشدند. تطبیق ۲۳ فایل عمومی، سلامت سرویس‌ها و رد درخواست بدون نشست تأیید شدند.

## انتشار رابط ورکر — ۲۰۲۶-۱۲-۲۳

کامیت `162c0d412e94df3399dc0df41112810a6ad1eb33` با وب، Agent و محیط ایزوله منتشر شد. نسخهٔ پیشین `41c4f711b` و پشتیبان تنظیمات و شِماها در `/root/.local/state/hambaft/worker-profile-162c0d412/backup` برای بازگشت نگه داشته شدند. مهاجرت تازه‌ای اجرا نشد. ساخت مجاز در محیط خصوصی، رد درخواست بدون مجوز، سلامت سرویس‌ها، پنج ورودی وب، فایل‌های ثابت و قلم از سایت عمومی تأیید شدند. پذیرش تعاملی با دو حساب Cloud باقی است.

درگاه عمومی باید مسیر `/agent-api/` را به وب بفرستد و برای پاسخ‌های تولید و جریان رویدادها حداقل ۳۳۰ ثانیه منتظر بماند. الگوی مسیر در `services/workers/deploy/hambaft/nginx-agent-gateway.conf` قرار دارد. هنگام نصب آن در بخش `server` پیکربندی درگاه، مقدار `$appflowy_web_backend` باید به وب اشاره کند. پیش از بازخوانی `nginx -t` را اجرا کنید و پشتیبان پیکربندی را نگه دارید.

مقصد انتشار اپ وب `https://app.hambaft.ir` است. پروژهٔ Compose با نام `hambaftstage` در `/root/hambaft-deployment/cloud` همین سایت زنده را اجرا می‌کند. تغییر در GitHub و پیش‌نمایش محلی، انتشار سایت محسوب نمی‌شوند.

## آماده‌سازی

1. `origin` را دریافت و SHA شاخهٔ `main` را ثبت کنید. از همان SHA در پوشهٔ جدا با `git archive` خروجی بگیرید. زیرماژول `apps/web/vendor/astryx` را با SHA ثبت‌شده در همان کامیت استخراج کنید. تغییرات ثبت‌نشدهٔ نشست‌های دیگر را وارد انتشار نکنید.
2. در `apps/web` فرمان `pnpm run build` را اجرا کنید. وجود `dist/index.html` و خروجی‌های `worker-studio`، `astryx-file-explorer` و `astryx-print-editor` را بررسی کنید.
3. تصویر `services/agents/Dockerfile` را از همان خروجی بسازید. روی این میزبان تصویر پایهٔ موجود `mirror2.chabokan.net/library/node:24-alpine` است. ورود ماژول `server.js` را در تصویر بررسی کنید.
4. از `hambaft.stage.yml`، فایل خصوصی `hambaft.agents.env` و schemaهای `hambaft_agents` و `hambaft_workers` در Postgreستان پشتیبان بگیرید. فایل‌های دارای اطلاعات اتصال را با دسترسی محدود نگه دارید.

## سرویس و پایگاه

مهاجرت‌های افزایشی `services/agents/schema.sql`، `services/agents/workers-schema.sql` و `services/agents/agent-studio-schema.sql` را با نقش مالک schema اجرا کنید. نقش `hambaft_agents` به `USAGE` روی schemaها، دسترسی خواندن و نوشتن جدول‌ها، استفاده از sequenceها و اجرای `hambaft_agents.valid_session(uuid,uuid)` نیاز دارد. برای قفل‌ها مهلت کوتاه بگذارید. اعتبار index هم‌زمان `message_sender_latest` را طبق `services/agents/migrate.js` بررسی کنید.

برای ابزارهای قالب چاپ MCP، دسترسی نقش runtime به جدول تازه و جدول کلیدهای تکرارناپذیری را نیز پس از migration بررسی کنید:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON
  hambaft_workers.print_templates,
  hambaft_workers.idempotency
TO hambaft_agents;
```

قبل از بازسازی Agent، تعداد اجراهای در صف یا در حال اجرا را بررسی کنید. پس از تغییر تصویر در `hambaft.stage.yml`، با فرمان Compose زیر پیکربندی را اعتبارسنجی و فقط سرویس موردنظر را بازسازی کنید.

```sh
cd /root/hambaft-deployment/cloud
docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet
docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml up -d --no-deps --force-recreate --pull never hambaft_agents
```

سلامت داخلی `/health` و رد درخواست بدون نشست را بررسی کنید. تغییرات Cloud و کنسول برای انتشار وب لازم نیستند.

## اجرای مؤلفه‌های سفارشی

روی این میزبان، `hambaft-worker-containerd` و `hambaft-worker-docker` موتور جداگانهٔ محیط ایزوله را اجرا می‌کنند. سرویس `hambaft-worker-runner` با کاربر محدود به socket همان موتور وصل می‌شود. اجرای کد فقط با `runsc`، بدون شبکه و با محدودیت منابع انجام می‌شود. تنظیمات در `/etc/hambaft-worker` و واحدهای systemd نگهداری می‌شوند.

تصویر محیط ایزوله باید با digest ثابت در موتور خصوصی موجود باشد. نشانی TLS داخلی روی درگاه ۸۰۴۱ گوش می‌دهد تا راه‌اندازی Nginx به شبکهٔ Docker وابسته نباشد. فایروال و Nginx دسترسی را به شبکهٔ Compose محدود می‌کنند. راز مشترک در فایل‌های خصوصی تنظیمات Agent و runner قرار دارد. الگوهای واحدها، Nginx و تنظیمات موتور در [پوشهٔ استقرار](../services/workers/deploy/hambaft/README.fa.md) هستند. پس از تغییر runner، ساخت آزمایشی مجاز و رد درخواست بدون مجوز را از شبکهٔ Agent بررسی کنید.

## مرورگر خصوصی ایجنت‌ها

تصویر مرورگر و کارگزار از [راهنمای مرورگر](../services/agent-browser/README.fa.md) ساخته می‌شوند. فعال‌سازی به تصویر با digest ثابت، راز مشترک، ورودی TLS محدود و آزمون واقعی gVisor نیاز دارد. تا موفقیت آزمون‌ها متغیرهای مرورگر در Agent فعال نمی‌شوند.

## وب و بازگشت

خروجی `dist` را در پوشهٔ تازه‌ای زیر `/srv/hambaft` کپی کنید. index را از نسخهٔ جدید نگه دارید و فایل‌های asset نسخهٔ قبل را برای برگه‌های باز حفظ کنید. مسیر volume وب در `hambaft.stage.yml` را به پوشهٔ تازه تغییر دهید و فقط `appflowy_web` را با همان فرمان Compose بازسازی کنید.

صفحهٔ ورود، فایل ورودی جاوااسکریپت، `worker-studio/index.html` و فایل ورودی استودیو را روی دامنه بررسی کنید. با نشست مجاز، ساخت صفحه، انتخاب مدل، پیش‌نمایش و انتشار را بررسی کنید. برای بازگشت، تنظیمات قبلی Compose و مسیر وب و تصویر قبلی Agent را برگردانید و فقط سرویس‌های تغییرکرده را بازسازی کنید. پوشهٔ قبلی و پشتیبان پایگاه را تا پایان بررسی نگه دارید.

## انتشار ثبت‌شده در ۲۰۲۶-۱۲-۲۲

- نسخهٔ `959d21be860bd47786de5ec553a81facf029e466` از `main` روی `https://app.hambaft.ir` منتشر شد. خروجی وب در `/srv/hambaft/web-main-959d21be860b` و تصویر سرویس `hambaft/agents:main-959d21be860b` قرار دارند.
- ساخت کامل وب و تصویر Agent موفق بود. ورودی‌ها و فایل‌های جاوااسکریپت ورود، استودیو، مرورگر فایل و ویرایشگر چاپ از HTTPS عمومی دریافت و با خروجی ساخت مقایسه شدند. تنظیم Nginx معتبر بود و Agent سالم گزارش شد.
- مهاجرت‌های افزایشی و دسترسی نقش سرویس در پایگاه بررسی شدند. پیش از بازسازی Agent اجرای فعالی وجود نداشت. پشتیبان خصوصی تنظیمات و schemaها در `/root/.local/state/hambaft/custom-pages-deploy-20261222-4fNqoZ` نگهداری می‌شود.
- ساخت و اجرای آزمایشی در محیط gVisor از داخل Agent موفق بود. کارگزار اعتبارنامهٔ نامعتبر و درخواست عمومی بدون مجوز را رد کرد. تغییر در Cloud و کنسول انجام نشد.
- آزمون ساخت صفحه، انتخاب مدل و انتشار با حساب واقعی کاربر همچنان به نشست مجاز و مدل متصل نیاز دارد. این مسیر با حساب واقعی در این انتشار آزمایش نشد.

## انتشار تکمیلی تنظیمات ورکرها

- نسخهٔ وب `5f0ca4e17116f18c36afc8139f020109d19d45de` روی دامنه منتشر شد. فایل‌های ثبت‌شدهٔ وب با محتوای همین کامیت تطبیق داده شدند. کد سرویس Agent نسبت به نسخهٔ قبل تغییری نداشت و تصویر قبلی حفظ شد.
- ورودی‌ها و فایل‌های جاوااسکریپت هر چهار بخش از HTTPS عمومی با خروجی ساخت تطبیق داشتند. صفحهٔ ورود در Chromium با سه دکمه و بدون خطای صفحه نمایش داده شد.
- پشتیبان تنظیمات این انتشار در `/root/.local/state/hambaft/web-refresh-c6t97y` است. پذیرش ساخت صفحه با حساب واقعی همچنان انجام نشده است.


## انتشار اصلاح وب‌سوکت و میان‌بر

نسخهٔ `a2c6062a529ba21666148bcb110fc3b9682e51b2` با خروجی وب `/srv/hambaft/web-main-a2c6062a529b` و تصویر `hambaft/agents:main-a2c6062a529b` منتشر شد. ساخت کامل وب و تصویر سرویس موفق بود. تصویر با لایهٔ وابستگی محلی و فهرست وابستگی یکسان ساخته شد.

پشتیبان تنظیمات و داده‌ها در `/root/.local/state/hambaft/interop-release-jPRkreUN` نگهداری می‌شود. مهاجرت روی نسخهٔ جداگانهٔ پشتیبان آزمایش و سپس روی پایگاه زنده اجرا شد. پیش از بازسازی سرویس اجرای فعالی وجود نداشت. اعتبار نمایه و دسترسی نقش سرویس بررسی شدند.

سلامت Agent و ساخت آزمایشی محیط ایزوله موفق بودند. درخواست عمومی بدون مجوز رد شد. فایل‌های ورود، استودیو، مرورگر فایل و ویرایشگر چاپ از HTTPS عمومی با خروجی ساخت تطبیق داشتند. صفحهٔ ورود و میان‌بر در Chromium بدون خطای صفحه بررسی شدند. پذیرش فضای کاری با حساب واقعی کاربر همچنان باقی است.

## انتشار اصلاح نمایش فضای کاری

نسخهٔ `c5f6c7894144839dd5ff52466f77f7fee8c1c432` با خروجی `/srv/hambaft/web-main-c5f6c7894144` روی سایت منتشر شد. تصویر Agent تغییر نکرد و دادهٔ پایگاه مهاجرت نشد. تنظیمات قبلی و خروجی وب برای بازگشت نگهداری شدند. پشتیبان تنظیمات در `/root/.local/state/hambaft/workspace-fix-wLvE9eOh` قرار دارد.

ساخت کامل وب، آزمون Chromium آیکون‌ها و میان‌بر و وب‌سوکت موفق شدند. نسخهٔ ساخته‌شده در فضای کاری محلی با دادهٔ آزمایشی عنوان صفحه و نوار کناری را بدون خطای ۱۳۰ نمایش داد. ورودی‌های چهار بخش از HTTPS عمومی با ساخت تطبیق داشتند، Nginx معتبر بود و ورود عمومی بدون خطای صفحه نمایش داده شد. آزمون فضای کاری با حساب واقعی کاربر باقی است.

## انتشار وب و Agent پس از اصلاح فضای کاری

نسخهٔ `9e4a72ca491ed994ef00541b57cfee64e1f4b19d` با خروجی `/srv/hambaft/web-main-9e4a72ca491e` و تصویر `hambaft/agents:main-9e4a72ca491e` منتشر شد. ساخت تصویر با لایهٔ وابستگی محلی و همان فهرست قفل‌شده انجام شد. شِمای پایگاه تغییر نکرد و مهاجرتی اجرا نشد.

پشتیبان تنظیمات و داده‌های Agent و ورکر در `/root/.local/state/hambaft/main-9e4-zP2pR33f` نگهداری می‌شود و فهرست بازیابی آن بررسی شد. خروجی و تصویر قبلی برای بازگشت حفظ شدند. سلامت Agent، ساخت در محیط ایزوله، رد درخواست بدون مجوز، ورودی‌های چهار بخش وب و مرورگر ورود عمومی موفق بودند. فضای کاری با دادهٔ آزمایشی بدون خطای ۱۳۰ نمایش داده شد. پذیرش حساب واقعی باقی است.

## انتشار پنل بلوک سفارشی — ۲۰۲۶-۱۲-۲۲

نسخهٔ `67df72967854c01b41c5f6548a372ec207e63208` با وب `/srv/hambaft/web-main-67df72967854` و تصویر `hambaft/agents:main-67df72967854` منتشر شد. نسخه‌های بعدی شاخهٔ اصلی در این انتشار نیستند. پشتیبان تنظیمات و پایگاه در `/root/.local/state/hambaft/release-67df72967854/backup` نگهداری می‌شود و فهرست بازیابی بررسی شد. مهاجرت افزایشی جدول‌های انتشار موفق بود. نسخهٔ وب و تصویر Agent قبلی برای بازگشت حفظ شدند.

ساخت وب و تصویر، سلامت داخلی Agent، صفحهٔ ورود عمومی در Chromium و تطبیق فایل‌های ورودی عمومی وب، استودیو و ویرایشگرها موفق بودند. آزمون ساخت بلوک با حساب واقعی انجام نشده است. بررسی کامل نوع‌های وب پیش از دریافت نتیجه به دلیل رشد مصرف حافظه متوقف شد.

## اصلاح انتقال فایل‌های ثابت — ۲۰۲۶-۱۲-۲۲

تنظیم `644359a46` با بارگذاری مجدد Nginx وب منتشر شد. فایل‌های برنامه و پایگاه تغییر نکردند. ارسال فایل‌های ثابت در وب بدون sendfile انجام می‌شود. پشتیبان تنظیم قبلی در `/root/.local/state/hambaft/static-delivery-20261222/original.conf` است.

اعتبار تنظیمات، برابری بایت‌های جاوااسکریپت و فونت در پاسخ عمومی فشرده و معمولی و پنج بار بارگیری Chromium موفق بودند. خطای اولیه پیش از اصلاح نیز در این میزبان بازتولید نشد و علت قطعی مشخص نیست.

## انتقال فایل‌های ثابت در ورودی عمومی — ۲۰۲۶-۱۲-۲۲

خطای نوشتن فایل موقت در گزارش Nginx میزبان هنگام انتقال `/static/` و `/fonts/` ثبت شده بود. پیکربندی `apps/web/docker/hambaft-static-proxy.conf` در `/etc/nginx/snippets/hambaft-static-proxy.conf` نصب و در بخش HTTPS سایت `app.hambaft.ir` وارد شد. انتقال این مسیرها بدون بافر دیسکی انجام می‌شود. تنظیم پیشین میزبان در `/root/.local/state/hambaft/static-delivery-20261222/host-site-before.conf` نگهداری می‌شود.

آزمون تنظیمات و بارگذاری مجدد Nginx موفق بودند. دریافت عمومی هر دو فایل با محتوای انتشار تطبیق داشت. سه دور آزمون هم‌زمان Chromium با ۳۶ دریافت موفق پایان یافت و خطای تازهٔ فایل موقت برای این مسیرها ثبت نشد. تغییر پیشین sendfile بازگردانده شد. ساخت دوبارهٔ برنامه و مهاجرت داده لازم نبود.

## مسیر فایل‌های استودیو — ۲۰۲۶-۱۲-۲۲

نمونهٔ `apps/web/docker/hambaft-static-proxy.conf` برای فایل‌های `/worker-studio/assets/` نیز انتقال مستقیم را پوشش می‌دهد. آزمون محلی Nginx انتقال فشرده و معمولی فایل‌های استودیو و فونت را با محتوای یکسان بررسی کرد. اعمال این تغییر در ورودی عمومی هنوز انجام نشده است. هنگام انتشار تنظیم، فایل‌های واقعی استودیو و فونت را با خروجی همان انتشار مقایسه کنید.

در بررسی Chromium از محیط توسعه، دریافت فایل‌های گزارش‌شده سه بار موفق بود. صفحهٔ عمومی در زمان بررسی فایل JavaScript تازه‌تری را ارجاع می‌داد. ساخت ورکر با حساب واقعی بررسی نشده است.

## انتشار اصلاح پنل گفت‌وگو و بلوک — ۲۰۲۶-۱۲-۲۲

نسخهٔ `f500d4d33435733a7e3eb523f13574c66e838e55` با وب `/srv/hambaft/web-main-f500d4d33435` و تصویر `hambaft/agents:main-f500d4d33435` منتشر شد. پشتیبان تنظیمات و داده‌ها در `/root/.local/state/hambaft/release-f500d4d33435/backup` است. بازیابی پشتیبان و مهاجرت آزمایشی، مهاجرت افزایشی زنده و سلامت Agent موفق بودند. وب و تصویر قبلی برای بازگشت نگهداری شدند.

ورودی‌های وب و بخش‌های جداگانه، فونت و جاوااسکریپت با خروجی انتشار تطبیق داشتند. صفحهٔ ورود عمومی در Chromium بدون خطای صفحه بارگیری شد. آزمون پنل با پاسخ آزمایشی گذشت. ساخت و درج با حساب واقعی کاربر هنوز بررسی نشده است.

## انتشار پنل نمای سفارشی و منوی صفحه — ۲۰۲۶-۱۲-۲۲

نسخهٔ `9b081881021e66350e85921391f60ca4b4e7fac9` با خروجی `/srv/hambaft/web-main-9b081881021e` منتشر شد. پشتیبان تنظیم در `/root/.local/state/hambaft/release-9b081881021e/backup` است. خروجی قبلی وب حفظ شد. سرویس Agent و شِمای پایگاه تغییر نکردند.

ساخت وب، تطبیق فایل‌های عمومی با خروجی، ورود عمومی در Chromium و سلامت Agent موفق بودند. آزمون ساخت و درج با حساب واقعی کاربر باقی است.

## فعال‌سازی واقعی انتقال مستقیم فایل‌ها — ۲۰۲۶-۱۲-۲۲

بازخوانی Nginx میزبان قبلاً با خروج موفق فرمان همراه بود، اما پردازش اصلی به‌دلیل تداخل نشانی شنود تنظیم جدید را نپذیرفت. نشانی پیکربندی میزبان با شنوندهٔ موجود هماهنگ شد. پس از بازخوانی، پردازش‌های تازه فعال شدند و خطای تازهٔ فایل موقت دیده نشد. پشتیبان در `/root/.local/state/hambaft/static-reload-20261222` است.

برای تأیید انتشار تنظیم، فعال شدن پردازش‌های تازه و گزارش پردازش اصلی را همراه با دریافت کامل فایل‌های عمومی بررسی کنید. آزمون `apps/web/scripts/check-static-delivery.mjs` برای فایل جاوااسکریپت و فونت گزارش‌شده در حالت فشرده و معمولی موفق بود.

آزمون ۱۲ نشست جداگانهٔ Chromium با دریافت هم‌زمان فایل‌ها بدون خطای دریافت پایان یافت.

## انتشار گفت‌وگوی مشترک سازنده — ۲۰۲۶-۱۲-۲۲

نسخهٔ `2155f0a469d7ba382f4ee8f81004d29f7779d74c` با وب `/srv/hambaft/web-main-2155f0a469d7` و تصویر `hambaft/agents:main-2155f0a469d7` فعال شد. پشتیبان تنظیمات در `/root/.local/state/hambaft/release-2155f0a469d7/backup` است. وب و تصویر قبلی حفظ شدند. مهاجرت پایگاه لازم نبود.

ساخت وب و تصویر، سلامت Agent، تطبیق فایل‌های عمومی و ورود Chromium موفق بودند. شش آزمون مرورگر سازنده برای بلوک، نما و صفحه با پاسخ آزمایشی گذشتند. تولید با حساب واقعی مجاز هنوز بررسی نشده است.

## انتشار تبدیل فیلد و اصلاح سازنده — ۲۰۲۶-۱۲-۲۲

نسخهٔ `bbe3f26dcafc43b1746b064ff4e5123552de649a` با وب `/srv/hambaft/web-main-bbe3f26dcafc` و تصویر `hambaft/agents:main-bbe3f26dcafc` فعال شد. محتوای سرویس تصویر با نسخهٔ `6b79e2cfec64` یکسان است. مهاجرت پایگاه لازم نبود. وب و تصویر قبلی حفظ شدند. پشتیبان تنظیمات و دو شِمای داده در `/root/.local/state/hambaft/release-bbe3f26dcafc/backup` است و فهرست بازیابی بررسی شد.

ساخت وب و تصویر موفق بود. هر ۱۱ فایل استودیو، ۸ فایل مرورگر فایل و ۲۴ فایل ویرایشگر چاپ با خروجی وب تطبیق داشتند. فایل‌های ورودی، جاوااسکریپت، CSS و فونت از HTTPS در حالت معمولی و فشرده با خروجی انتشار یکسان بودند. سه نشست Chromium صفحهٔ ورود را با سه دکمه و بدون خطای صفحه نمایش دادند. سلامت داخلی Agent موفق و مسیر عمومی بدون نشست با ۴۰۱ رد شد. مسیر عمومی `/agent-api/health` پاسخ ۴۰۴ می‌دهد و برای سلامت عمومی در نظر گرفته نشده است. پذیرش با حساب واقعی و Cloud و runner همچنان باقی است.

## انتشار گفت‌وگوی سازنده و همگام‌سازی — ۲۰۲۶-۱۲-۲۳

- نسخهٔ d1e3ce4d6f46c0b6bfb989b61a7762d33f78a87b از main در /srv/hambaft/web-main-d1e3ce4d6 و تصویر hambaft/agents:component-d1e3ce4d6 منتشر شد. نسخهٔ قبلی وب و تصویر ایجنت نگه داشته شدند.
- ساخت کامل وب و تصویر ایجنت موفق بود. سلامت ایجنت، فعال بودن runner، ساخت آزمایشی مؤلفه در gVisor از داخل ایجنت و رد درخواست بدون مجوز تأیید شدند. پنج ورودی وب، ده فایل جاوااسکریپت و CSS در حالت معمولی و فشرده و فونت از سایت عمومی با خروجی ساخت تطبیق داشتند.
- فایل‌های SQL نسبت به نسخهٔ قبلی یکسان بودند. مجوزهای نقش سرویس و اعتبار شاخص پایگاه بررسی شدند. پشتیبان تنظیمات و دو schema در /root/.local/state/hambaft/component-release-d1e3ce4d6/backup با دسترسی محدود نگهداری می‌شود.
- runner از /opt/hambaft-worker-runner/b243a7962933 با تصویر ثابت خصوصی استفاده می‌کند. برای بازگشت، تنظیمات stage، فایل محیط runner و واحد systemd را از پشتیبان برگردانید، سپس systemd را بازخوانی و runner و سرویس‌های وب و ایجنت را طبق بخش بازگشت بازسازی کنید. نسخهٔ وب قبلی /srv/hambaft/web-main-7977d04b1 است.
- پذیرش تولید و درج مؤلفه با حساب واقعی و مدل متصل باقی است. آغاز خودکار سازنده از متن آزاد گفت‌وگوی عادی هنوز فعال نیست؛ ساخت از ویرایشگر گفت‌وگوی باز را به کار می‌گیرد.

## انتشار استودیو و مرورگر خصوصی — ۲۰۲۶-۱۲-۲۳

وب، Agent و MCP نسخهٔ `41c4f711b` منتشر شدند. تنظیمات، dump دو schema و دادهٔ MCP در `/root/.local/state/hambaft/workflow-release-41c4f711b-_84c8rj2` پشتیبان‌گیری شدند. مهاجرت روی پایگاه بازیابی‌شده آزمایش شد. برای بازگشت، زیر قفل انتشار، تنظیمات پشتیبان را بررسی کنید و سرویس‌ها را با تصویرهای قبلی بازسازی کنید. دادهٔ زنده را بدون بررسی تغییرات پس از انتشار بازیابی نکنید؛ ساختارهای افزایشی را می‌توان نگه داشت.

کارگزار مرورگر با تصویر خصوصی قفل‌شده و gVisor، سرویس `hambaft-agent-browser` و درگاه TLS داخلی `172.19.0.1:8043` فعال شد. قانون UFW فقط از شبکهٔ `172.19.0.0/16` روی پل مربوط به Compose به همین مقصد مجاز است. راز در فایل‌های محدود `/etc/hambaft-agent-browser/runner.env` و `hambaft.agents.env` نگهداری می‌شود. نام پل را پیش از بازسازی شبکه بررسی کنید. پشتیبان تنظیمات و قوانین در `/root/.local/state/hambaft/browser-activation-41c4f711b-avak9had` است.

برای بازگشت مرورگر، با بررسی نبود اجرای فعال، متغیرهای مرورگر را از تنظیمات Agent حذف یا از پشتیبان بازگردانید و فقط Agent را بازسازی کنید. سپس سرویس مرورگر را متوقف و غیرفعال کنید، پیکربندی Nginx مربوط به آن را بردارید و پس از بررسی، Nginx را بازخوانی کنید. قانون محدود UFW با توضیح `Hambaft agent browser internal` را حذف کنید. تصویر قبلی وب و Agent را تا پایان پذیرش نگه دارید.

## انتشار دسترسی ابزارها و زمینهٔ چت — ۲۰۲۶-۱۲-۲۳

نسخهٔ `41c4f711b` در وب و سرویس‌های Agent و MCP فعال است. MCP از نشانی داخلی Agent استفاده می‌کند. runner از `/opt/hambaft-worker-runner/41c4f711b187` و تصویر خصوصی قفل‌شده استفاده می‌کند. سلامت سرویس‌ها، اجرای مجاز در محیط ایزوله و رد درخواست بدون مجوز بررسی شدند. تطبیق فایل‌های عمومی و فونت با خروجی مستقر موفق بود.

پشتیبان تنظیمات و schemaها در `/root/.local/state/hambaft/capabilities-release-41c4f711b/supplement-backup` است. برای بازگشت، با بررسی نبود اجرای فعال و زیر قفل انتشار، تنظیمات stage، واحد و محیط runner را از پشتیبان برگردانید و runner و MCP را بازسازی کنید. دادهٔ زنده را بدون بررسی تغییرهای جدید بازیابی نکنید. پذیرش با حساب واقعی و اتصال MCP کاربر باقی است.

## انتشار ابزارهای مؤلفهٔ سفارشی در MCP — ۲۰۲۶-۱۲-۲۳

ساخت نمای آزمایشی در runner خصوصی از Agent موفق بود و درخواست بدون اعتبارنامه با ۴۰۱ رد شد. نسخهٔ `bf8f037f4` وب، Agent و MCP روی https://app.hambaft.ir فعال شد. ساخت وب و تصاویر سرویس، ۲۶ آزمون متمرکز سرویس و ۶ آزمون رابط موفق بودند. سلامت داخلی، تطبیق چهار فایل عمومی، فهرست ابزارهای MCP و رد درخواست بدون مجوز بررسی شدند. مهاجرت پایگاه لازم نبود. پذیرش با حساب و مدل واقعی باقی است.

پشتیبان تنظیمات، دادهٔ MCP و دو شِمای پایگاه در `/root/.local/state/hambaft/components-release-bf8f037f4-zkbnacly` است. برای بازگشت، پس از بررسی اجرای فعال و زیر قفل انتشار، تنظیمات stage را از پشتیبان برگردانید و وب و سرویس‌های Agent و MCP را با تصاویر قبلی بازسازی کنید. وب قبلی `/srv/hambaft/web-main-4003d758f` و تصاویر `hambaft/agents:main-4003d758f` و `hambaft/local-mcp:agents-41c4f711b` حفظ شده‌اند. دادهٔ زنده را بدون بررسی تغییرهای جدید بازیابی نکنید.

## انتشار اصلاح ساخت ردیف MCP — ۲۰۲۶-۱۲-۲۳

تصویر `hambaft/local-mcp:main-e202f0b23` از نسخهٔ ثبت‌شده ساخته و فقط سرویس MCP بازسازی شد. سلامت داخلی MCP و سایت عمومی با پاسخ ۲۰۰ و رد درخواست بدون ورود بررسی شدند. آزمون واقعی Owner اجرا نشد و هیچ مهاجرتی انجام نشد.

پشتیبان تنظیمات و دادهٔ MCP در `/root/.local/state/hambaft/mcp-release-e202f0b23-HpausO3A` نگهداری می‌شود. برای بازگشت زیر قفل انتشار، فقط تصویر MCP در `hambaft.stage.yml` را به `hambaft/local-mcp:main-47769d5f6` برگردانید و همان سرویس را بازسازی کنید. دادهٔ زنده را بدون بررسی بازگردانی نکنید.

## انتشار پایداری پیش‌نمایش و همگام‌سازی — ۲۰۲۶-۱۲-۲۳

نسخهٔ `8ee7bb6c10cefcaba16b8ff5cc337bd072284d1d` در وب و Agent منتشر شد. وب در `/srv/hambaft/web-main-8ee7bb6c1`، تصویر Agent با نام `hambaft/agents:realtime-fix-8ee7bb6c1` و runner در `/opt/hambaft-worker-runner/8ee7bb6c1` قرار دارند. MCP حفظ شد و مهاجرتی اجرا نشد. ساخت آزمایشی خصوصی، رد درخواست بدون مجوز، سلامت سرویس‌ها و تطبیق ۱۳ فایل عمومی در حالت معمولی و فشرده موفق بودند.

پشتیبان تنظیمات، واحد و محیط runner و دو شِمای پایگاه در `/root/.local/state/hambaft/realtime-preview-release-8ee7bb6c1-lpb72cs3` است. برای بازگشت پس از بررسی نبود اجرای فعال، زیر قفل انتشار تنظیمات stage و فایل‌های runner را از پشتیبان بازگردانید، systemd را بازخوانی و runner و سرویس‌های وب و Agent را بازسازی کنید. وب قبلی `/srv/hambaft/web-main-47769d5f6` و تصویر قبلی `hambaft/agents:skill-fix-8ee7bb6c1` حفظ شده‌اند. دادهٔ زنده را بدون بررسی تغییرهای جدید بازیابی نکنید.

## انتشار پیش‌فرض‌های چاپ — ۲۰۲۶-۱۲-۲۳

وب `c885af2a3` از خروجی ساخت `e36cccfb2` با محتوای اجرایی یکسان در `/srv/hambaft/web-main-c885af2a3` منتشر شد. فهرست دارایی‌ها در `/srv/hambaft/web-main-c885af2a3.assets.json` است. فقط وب بازسازی شد. سرویس‌ها و داده‌ها تغییر نکردند. پشتیبان تنظیمات در `/root/.local/state/hambaft/print-presets-release-c885af2a3-104xelea` و وب قبلی در `/srv/hambaft/web-main-8ee7bb6c1` نگهداری می‌شوند.

برای بازگشت زیر قفل انتشار، مسیر وب در تنظیمات stage را به مقدار قبلی برگردانید و فقط سرویس وب را بازسازی کنید. تنظیمات دیگر را حفظ کنید. ورودی زمان اجرا، فایل‌های عمومی و سلامت سرویس‌ها بررسی شدند. آزمون چاپ با حساب واقعی باقی است.

## ثبت انتشار نوار کناری — ۲۰۲۶-۱۲-۲۳

کامیت `2bc983671c992118c85e19d0de646b677cffe022` در `https://app.hambaft.ir` منتشر شد. خروجی `/srv/hambaft/web-main-2bc983671-compact` و فهرست `/root/.local/state/hambaft/web-inventories/2bc983671-compact.json` هستند. فقط سرویس وب بازسازی شد. سرویس‌های Cloud، کنسول و Agent و داده‌های آن‌ها تغییر نکردند. مهاجرتی اجرا نشد.

پشتیبان تنظیمات در `/root/.local/state/hambaft/sidebar-release-2bc983671-6A3GT2rb` و نسخهٔ قبلی در `/srv/hambaft/web-main-c885af2a3-compact` برای بازگشت نگهداری شدند. برای بازگشت، زیر قفل انتشار مسیر وب قبلی را در تنظیمات مرحله بازگردانید و فقط سرویس وب را بازسازی کنید.

ساخت کامل وب موفق بود. ورودی عمومی، پنج فایل جاوااسکریپت و CSS ورودی و قلم، و چهار ورودی استودیو و ویرایشگر با خروجی انتشار تطبیق داشتند. ورود عمومی در Chromium بدون خطای صفحه یا دریافت فایل نمایش داده شد. سلامت Cloud، MCP و Agent تأیید شد. آزمون نوار کناری با حساب واقعی هنوز انجام نشده است.

اقدام بعدی بررسی زبانه‌ها و باز کردن صفحه در فضای کاری یک حساب واقعی است. بررسی نوع‌ها همچنان ۱۷ خطا در فایل‌های خارج از تغییر نوار کناری گزارش می‌کند.

## ثبت انتشار کتابخانهٔ تازه — ۲۰۲۶-۱۲-۲۳

کامیت `0cab5701c5cb7dd713607e32ba4a5639ac013d44` در `https://app.hambaft.ir` منتشر شد. خروجی در `/srv/hambaft/web-main-0cab5701c-compact` و فهرست دارایی‌ها در `/root/.local/state/hambaft/web-inventories/0cab5701c-compact.json` قرار دارند. نسخهٔ پیشین `/srv/hambaft/web-main-c1d665cb1-compact` برای بازگشت حفظ شد. پشتیبان تنظیمات در `/root/.local/state/hambaft/library-type-release-0cab5701c-lwZUkxwI` است.

در نسخهٔ نهایی، نوع `fieldName` در تعریف ستون شبکه با دادهٔ موجود هماهنگ شد. بررسی نوع ۱۰ فایل تغییرکرده موفق بود. بررسی سراسری نسخهٔ مستقل در گسترش نوع ترجمهٔ فایل موجود `ButtonActionsEditor.tsx` با خطای `Map maximum size exceeded` متوقف شد. بررسی سراسری ترجمه‌ها نیز در کلید موجود `workerProjects.publishChannelCi` شکست خورد.

ساخت کامل وب و تطبیق ورودی، فایل‌های جاوااسکریپت و CSS، قلم و ورودی‌های بخش‌های جداگانه با سایت عمومی موفق بودند. فایل شامل کتابخانه در دریافت معمولی و فشرده تطبیق داشت. ورود عمومی در Chromium بدون خطای صفحه و دریافت فایل نمایش داده شد. سلامت Cloud، MCP و Agent تأیید شد. پیش‌نمایش رابط با دادهٔ نمونه و ۷۰ آزمون مرتبط موفق بودند. آزمون کتابخانه با حساب واقعی باقی است.

فقط سرویس وب بازسازی شد. سرویس‌های دیگر و داده‌ها تغییر نکردند و مهاجرتی اجرا نشد. برای بازگشت، زیر قفل انتشار مسیر وب قبلی را در تنظیمات مرحله بازگردانید و فقط سرویس وب را بازسازی کنید. پیش‌نمایش محلی Vite روی `http://127.0.0.1:8003` پاسخ داد.

## انتشار شبکه و فهرست اصلی کتابخانه — ۲۰۲۶-۱۲-۲۳

کامیت `9c2b439902fe63867bd628262ca54d6c5a3a809d` روی `https://app.hambaft.ir` منتشر شد. خروجی فعال `/srv/hambaft/web-main-9c2b43990-compact` و فهرست آن `/root/.local/state/hambaft/web-inventories/9c2b43990-compact.json` است. نسخهٔ پیشین `/srv/hambaft/web-main-0cab5701c-compact` و پشتیبان تنظیمات `/root/.local/state/hambaft/native-library-release-9c2b43990-gC1FwiUE` برای بازگشت حفظ شدند. مهاجرت انجام نشد و تنها سرویس وب بازسازی شد.

ساخت بخش‌های جداگانه موفق بود. ساخت نخست وب اصلی با کد ۱۴۳ متوقف شد و اجرای دوبارهٔ ساخت اصلی از همان سورس ثبت‌شده با کد صفر پایان یافت. فایل‌های ورودی، قلم، چهار ورودی جداگانه و پنج فایل مربوط به کتابخانه و شبکه و فهرست با سایت عمومی تطبیق داشتند. ورود عمومی در Chromium با پاسخ ۲۰۰ و بدون خطای صفحه یا فایل ناموفق باز شد. وضعیت سلامت Cloud، MCP و Agent تأیید شد.

بررسی ESLint چهار فایل ارائهٔ کتابخانه و شبکه موفق بود. اجرای اولیه روی همهٔ فایل‌های تغییرکرده خطاهای قالب‌بندی داشت. خطاهای تازهٔ ارائه اصلاح شدند و مقایسهٔ قواعد قالب‌بندی تنظیمات فهرست و `List.tsx` با نسخهٔ پیشین، افزایش خطا نشان نداد. خطاهای پیشین در فایل تنظیمات فهرست باقی‌اند. بررسی کتابخانه با دادهٔ آزمایشی در مرورگر انجام شد. گام بعد پذیرش نهایی با فضای کاری و نشست واقعی کاربر است.

برای بازگشت، زیر قفل انتشار مسیر وب را از پشتیبان تنظیمات مرحله بازگردانید و فقط سرویس وب را بازسازی کنید. پیش از بازگشت، تغییر هم‌زمان تنظیمات را بررسی کنید.

## انتشار نمایه‌سازی سریع دیتابیس‌های وب — ۲۰۲۶-۱۲-۲۳

- نسخهٔ `6ac7cd7d6` وب روی https://app.hambaft.ir منتشر شد. خروجی فعال `/srv/hambaft/web-main-6ac7cd7d6-compact` و فهرست دارایی‌ها `/root/.local/state/hambaft/web-inventories/6ac7cd7d6-compact.json` است.
- پشتیبان تنظیمات در `/root/.local/state/hambaft/database-index-release-6ac7cd7d6-0bd5ym3Y` و نسخهٔ قبلی وب در `/srv/hambaft/web-main-9c2b43990-compact` برای بازگشت حفظ شدند. داده‌ها و سرویس‌های Cloud تغییر نکردند.
- ساخت وب و ۸۲ آزمون متمرکز موفق شدند. تطبیق فایل‌های عمومی، از جمله فایل `NotFound-B96n2V6J.js` حاوی کد نمایه، موفق بود. سرویس‌های Cloud، جست‌وجو، PostgreSQL، Redis و Agent سالم بودند. درخواست فهرست بدون نشست با ۴۰۱ رد شد.
- صفحهٔ ورود فارسی در Chromium آزمایشی با پاسخ ۲۰۰ و بدون خطای صفحه یا دارایی باز شد. بررسی کتابخانه و زمان نمایش دیتابیس تازه با حساب واقعی، به‌ویژه در فضای کاری بزرگ، باقی است. گام بعد اندازه‌گیری با همان حساب و بررسی دسترسی پس از تغییر مجوز است.

## انتشار جدول بومی کتابخانه — ۲۰۲۶-۱۲-۲۴

نسخهٔ `9ba3bea6a6b55c0326bb25fdb60b656bb73e9541` با وب `/srv/hambaft/web-main-9ba3bea6a-compact` و تصویر `hambaft/agents:main-9ba3bea6a6b5` روی `app.hambaft.ir` منتشر شد. نسخهٔ پیشین وب `/srv/hambaft/web-main-6ac7cd7d6-compact` و تصویر `hambaft/agents:skill-fix-a55b2d326` برای بازگشت حفظ شدند.

پشتیبان داده و تنظیمات Agent در `/root/.local/state/hambaft/library-native-release-9ba3bea6a6b5-a0WJ7S7e` و تنظیمات انتشار وب در `/root/.local/state/hambaft/library-native-release-9ba3bea6a-ODps3Env` نگهداری می‌شوند. فهرست پشتیبان PostgreSQL بررسی شد. مهاجرت افزایشی ابتدا با بازگردانی تراکنش آزمایش شد و سپس دو جدول و مجوزهای نقش Agent اعمال شدند.

ساخت وب و تصویر سرویس، ورود عمومی در Chromium، سلامت Agent و Cloud، دریافت فایل‌های عمومی وب و استودیو و تطبیق فایل جاوااسکریپت کتابخانه با انتشار موفق بودند. درخواست بدون نشست به مسیر کتابخانه با پاسخ ۴۰۱ رد شد. پیش‌نمایش زندهٔ Vite روی پورت ۸۰۰۳ پاسخ ۲۰۰ داد. ویرایش و ساخت جدول با حساب واقعی هنوز آزموده نشده است. اقدام بعدی بررسی ساخت جدول کتابخانه، ویرایش ستون و ردیف و افزودن جدول در حساب واقعی است.

## انتشار ورود مستقیم به جدول کتابخانه — ۲۰۲۶-۱۲-۲۴

کامیت `0645e9d8cec3ae33203945bb81f66ce83a624f55` با وب `/srv/hambaft/web-main-0645e9d8c-compact` و تصویر `hambaft/agents:main-0645e9d8cec3` روی `https://app.hambaft.ir` منتشر شد. خروجی وب از `999ed394f` ساخته شد و یکسان بودن درخت ثبت‌شدهٔ وب و منابع با کامیت انتشار بررسی شد. تصویر پایهٔ Agent از همان کامیت ساخته شد و فایل اصلاح‌شدهٔ تاریخ از کامیت انتشار به آن افزوده شد. SHA-256 فایل داخل تصویر با کامیت تطبیق داشت.

پشتیبان تنظیمات و شِماهای پایگاه در `/root/.local/state/hambaft/library-view-release-0645e9d8cec3-3X7bi09I` و پشتیبان تنظیمات وب در `/root/.local/state/hambaft/library-view-release-0645e9d8c-cdU3PdsM` نگهداری می‌شوند. وب `/srv/hambaft/web-main-9ba3bea6a-compact` و تصویر `hambaft/agents:main-9ba3bea6a6b5` برای بازگشت حفظ شدند. مهاجرت اجرا نشد.

ساخت وب و تصویر، ۳۸ آزمون وب، ۹ آزمون سرویس، بررسی نوع و ESLint موفق بودند. فایل‌های ورودی، استودیو، قلم، ترجمه و کد کتابخانه با سایت عمومی تطبیق داشتند. ورود عمومی در Chromium با پاسخ ۲۰۰ و بدون خطای صفحه یا فایل باز شد. سرویس‌های Cloud، Agent، MCP و پایگاه سالم بودند. درخواست کتابخانه بدون نشست با ۴۰۱ رد شد. پیش‌نمایش زندهٔ Vite روی پورت ۸۰۰۳ پاسخ ۲۰۰ داد.

پذیرش با حساب واقعی شامل ورود مستقیم به کتابخانه، ویرایش ستون و ردیف و افزودن جدول هنوز انجام نشده است. هنگام بازگشت، زیر قفل انتشار پیکربندی فعال را با پشتیبان مقایسه کنید و فقط سرویس‌های وب و Agent را بازسازی کنید. پیش از بازگرداندن داده، تغییرهای بعدی پایگاه را بررسی کنید.

## انتشار حذف سقف داخلی مصرف ایجنت — ۲۰۲۶-۱۲-۲۴

کامیت `0c4f8cd02f077b1f1413a9449b4c8fff579aa56d` با وب `/srv/hambaft/web-main-0c4f8cd02` و تصویر `hambaft/agents:main-0c4f8cd02` منتشر شد. وب قبلی `/srv/hambaft/web-main-2388ecb3f-compact` و تصویر Agent قبلی `hambaft/agents:main-0997b6191134` نگهداری شدند. پشتیبان تنظیمات، فایل‌های محیطی و schemaهای Agent و Worker در `/root/.local/state/hambaft/agent-quota-removal-0c4f8cd02` قرار دارد. پیش از بازسازی Agent هیچ اجرای فعالی نبود و مهاجرتی لازم نشد.

ساخت کامل از منبع تمیز، ۳۴ آزمون سرویس و ۳۲ آزمون رابط موفق شدند. فایل‌های عمومی وب، استودیو و ورکر با خروجی ساخت تطبیق داده شدند. Agent سالم است و درخواست بدون نشست با ۴۰۱ رد می‌شود. پذیرش استفاده با نشست و مدل واقعی باقی است؛ محدودیت حساب ارائه‌دهنده و پنجرهٔ زمینهٔ مدل از سهمیهٔ داخلی برنامه مستقل‌اند. برای بازگشت، تنظیم پشتیبان را بررسی کنید و فقط سرویس‌های Agent و وب را بازسازی کنید.

## انتشار رفع بریدگی فهرست منوی موبایل — ۲۰۲۶-۱۲-۲۸

کامیت `f60d7e0ff76e05aee20a9c3a4ef7b2674a63bd68` در `/srv/hambaft/web-main-f60d7e0ff-mobile-scroll-20261228` روی `https://app.hambaft.ir` فعال شد. فهرست دارایی‌ها `/root/.local/state/hambaft/web-inventories/f60d7e0ff-mobile-scroll.json` است. فقط `appflowy_web` بازسازی شد؛ Agent، Cloud و داده‌ها تغییر نکردند و مهاجرتی لازم نبود.

پشتیبان تنظیم مرحله در `/root/.local/state/hambaft/mobile-scroll-f60d7e0ff-retry1` و نسخهٔ وب قبلی `/srv/hambaft/web-main-599cc488d-20261228-005325` نگهداری می‌شوند. در صورت بازگشت، زیر قفل انتشار پیکربندی را با پشتیبان مقایسه کنید، mount وب را به مسیر قبلی برگردانید و فقط `appflowy_web` را بازسازی کنید.

بیلد وب، ۹ آزمون متمرکز و ESLint فایل‌های تغییرکرده موفق شدند؛ ESLint ۱۲ هشدار موجود دربارهٔ import/React دارد. SHA-256 صفحهٔ اصلی، استودیوها و قطعهٔ lazy نوار موبایل با نسخهٔ عمومی برابر است و `/api/server-info`، `/api/server-info/auth-providers` و `/gotrue/settings` پاسخ ۲۰۰ دادند. پذیرش واقعی روی Android Chrome هنوز انجام نشده است.

## تنظیم مرکزی مدل گفتار دیکته

دیکتهٔ چت و Agent به دو متغیر خصوصی در `hambaft.agents.env` وابسته است: `AGENTS_LOCAL_ASR_BASE_URL` برای نشانی داخلی سرویس ASR و `AGENTS_LOCAL_ASR_API_TOKEN` برای توکن سرویس. نشانی باید از کانتینر `hambaft_agents` روی شبکهٔ خصوصی در دسترس باشد؛ مقدار loopback در کانتینر به خود Agent اشاره می‌کند. هیچ‌یک از این مقدارها را در وب، مرورگر یا log قرار ندهید. سرویس ASR باید مدیر مدل پیش‌فرض را در `/admin` تعیین کند؛ درخواست‌های کاربران انتخاب مدل ارسال نمی‌کنند.

بدون هر دو مقدار معتبر، رابط دیکته پیام «مدل گفتار سرور هنوز تنظیم نشده» می‌دهد و سرویس مدل فراخوانی نمی‌شود. سقف `client_max_body_size` در مسیر `/agent-api/` باید دست‌کم `25m` باشد تا سقف ۲۵ MiB خود Agent قابل‌استفاده بماند. پس از نصب مدل و افزودن متغیرها، پیش از بازسازی Agent از نسخهٔ فعال فایل محیط و تنظیمات پشتیبان بگیرید؛ سپس فقط `hambaft_agents` را طبق بخش انتشار Agent بازسازی کنید و سلامت Agent، `/v1/capabilities` از داخل شبکهٔ خصوصی، و رد درخواست بدون نشست را بررسی کنید. فعال‌سازی واقعی گفتار تا آن زمان انجام‌شده محسوب نمی‌شود.

## انتشار هشدار کارمزد ناقص در صفحهٔ مالی کنسول — ۲۰۲۶-۱۲-۳۱

- commit `f2a0f4a1ca7df2c04e4a569e97f56d428d4bd20e` روی `main` و `origin/main` قرار دارد. image فعال `hambaft/admin-frontend:main-f2a0f4a1ca-console` با شناسهٔ `sha256:5d35c41e487a5c2a5c6a2071d319b8121454e3870ee3e4c35e2e35fb59bb4a22` است؛ image پیشین `hambaft/admin-frontend:main-908fe07e7b-console` (`sha256:c5bb2a851c4756ccb52e3a97d70593c2112e91fd6573495eafe6eea76a6b1d56`) برای rollback نگه داشته شد. فقط `hambaft_admin_frontend` بازسازی شد؛ container در وضعیت running و restart صفر است، Core دست‌نخورده و healthy ماند و migration یا تغییر داده‌ای انجام نشد.
- قبل از انتشار، `hambaft.override.yml` و `hambaft.stage.yml` در `/root/.local/state/hambaft/console-release-main-f2a0f4a1ca` پشتیبان‌گیری شدند؛ پوشه `0700` و هر دو فایل `0600` هستند. hash پیش از تغییر override `8f72c728909f3f8b9cf992f241de31e46ab78fa5efda62ee9353ac92b962462e` و stage `c0802065a6a5612b514eda73d2600e79bbe1c7f09bec7195a2d4beaa8a1bee5f` است. hash فعال override پس از انتشار `41cbac9b9f2099e38e67f06473fc8b6e322345275e0e34273a181038bc67f24e` است. Compose config و dry-run موفق بودند.
- بررسی HTTPS: `/console/web/login` با `200` و `lang=fa`, `dir=rtl` پاسخ داد؛ fragment مالی بدون نشست `303` به ورود هدایت می‌شود. هر ۲۴ فایل عمومی (index و ۲۳ asset) با build محلی بایت‌به‌بایت برابر و طول پاسخ کامل است. نشست مدیر در دسترس نبود، بنابراین هشدار در کارت مالی با دادهٔ واقعی از مرورگر نشست‌دار بررسی نشد.
- بررسی build: `pnpm test` در `services/cloud-legacy/admin_frontend/console-ui` با UI `60/60` و template/translation `4/4` موفق شد؛ `pnpm typecheck` و `pnpm build` هم موفق‌اند. هشدار شناخته‌شدهٔ Vite برای chunk بزرگ‌تر از `500 kB` باقی است. این تغییر فقط هشدار ترجمه‌شده برای سفارش پرداخت‌شدهٔ بدون کارمزد ثبت‌شده اضافه می‌کند؛ رقم مالی را در مرورگر دوباره محاسبه نمی‌کند.
- برای rollback فقط `hambaft.override.yml` را از پوشهٔ پشتیبان به `/root/hambaft-deployment/cloud/hambaft.override.yml` بازگردانید، Compose `config --quiet` را بررسی کنید و فقط `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بالا بیاورید. image قبلی روی میزبان موجود است؛ پایگاه و migration در این انتشار تغییر نکرده‌اند.
## انتشار بلوک گراف ارتباط‌های هم‌بافت — ۲۰۲۶-۱۲-۳۱

commit `307a1d94aaaf3fd669f44f8d44613f2d76c6cf3e` از `main` در `/srv/hambaft/web-main-307a1d94aa-graph` روی `https://app.hambaft.ir` فعال شد. فهرست SHA-256 دارایی‌ها `/root/.local/state/hambaft/web-inventories/307a1d94aa-graph.json` و پشتیبان محدوددسترسی تنظیمات مرحله `/root/.local/state/hambaft/graph-release-307a1d94aa/hambaft.stage.yml` است. وب قبلی `/srv/hambaft/web-main-c17c87a8fa-analytics-targets` حفظ شد و فایل‌های دارایی قبلی نیز برای تب‌های باز در مسیر تازه نگه‌داری شدند.

ساخت از آرشیو commit و submodule ثبت‌شدهٔ Astryx موفق بود. ۳٬۰۳۴ فایل build با خروجی نسخه‌دار تطبیق دارند. فقط سرویس `appflowy_web` بازسازی شد؛ migration، تغییر Cloud/Agent یا تغییر داده انجام نشد. Compose معتبر است، وب running و Agent healthy است. index اصلی، ورودی JS/CSS، صفحه‌های worker-studio، file-explorer و print-editor و chunkهای `useOpenDatabaseAsPage` و ترجمه‌های fa/en از دامنه با فایل‌های انتشار byte-for-byte برابرند. هنگام Compose یک هشدار orphan برای `hambaft_file_explorer` گزارش شد؛ آن کانتینر حذف یا تغییر نکرد.

برای rollback، زیر قفل انتشار پیکربندی مرحله را با `/root/.local/state/hambaft/graph-release-307a1d94aa/hambaft.stage.yml` برگردانید و فقط `appflowy_web` را بازسازی کنید؛ مسیر نسخهٔ جدید و فایل‌های آن را تا پایان بررسی نگه دارید. پذیرش تعاملی بلوک با نشست واقعی و آزمون موبایل/گراف نزدیک سقف هنوز انجام نشده است.

## انتشار تاریخ وقوع هزینه در کنسول — ۲۰۲۶-۱۲-۳۱

- commit `0ace6075226a048e87daac0a6317847096afabfb` روی `main` و `origin/main` است. image فعال `hambaft/admin-frontend:main-0ace607522-console` با ID `sha256:e0a188dd31fbfb7fe239ebbe0c0496741da8985fe9fa06caa7ce9f222080021e` است. image قبلی `hambaft/admin-frontend:main-f2a0f4a1ca-console` با ID `sha256:5d35c41e487a5c2a5c6a2071d319b8121454e3870ee3e4c35e2e35fb59bb4a22` برای rollback نگه داشته شد. فقط `hambaft_admin_frontend` بازسازی شد؛ container running با restart صفر است و Core healthy ماند. هیچ migration یا تغییر Cloud/داده‌ای انجام نشد.
- تنظیم Compose پیش از تغییر در `/root/.local/state/hambaft/console-release-main-0ace607522` با mode `0700` برای پوشه و `0600` برای فایل‌ها ذخیره شد. hash پشتیبان override `41cbac9b9f2099e38e67f06473fc8b6e322345275e0e34273a181038bc67f24e` و stage `731e3eea21d851e38667b3e4968fd6427ecad36e7910d13d97a8a0c5582841c5` است؛ hash override فعال `0f8a60ef7bab5f9456ebd0f212c08ae14c4a6d8c9fcc5da36db0392ff45bb326` است. `docker compose config --quiet` و dry-run موفق شدند و فقط سرویس کنسول را برای بازسازی نشان دادند؛ orphan `hambaft_file_explorer` حفظ شد.
- باینری release با `cargo build --release -p admin_frontend --bin admin_frontend -j 2` ساخته شد؛ اندازه `11,479,592` بایت و SHA-256 آن `3ca42eadfbd0c8e8f99c1e4b96ad70a1c9d19d8fbab2b89a89c85ca8363580b7` است. hash باینری داخل image با artifact برابر است. پس از ساخت، cache موقت `services/cloud-legacy/target` پاک شد.
- بررسی HTTPS: `/console/web/login` پاسخ `200` با `lang=fa`, `dir=rtl`؛ fragment مالی و POST هزینه بدون نشست هر دو `303` به ورود هستند. هر ۲۴ فایل عمومی (index و ۲۳ asset) byte-for-byte با build قبلی که به‌عنوان base حفظ شد برابرند. نشست مدیر در دسترس نبود و ارسال واقعی هزینه با تاریخ انتخابی در production انجام نشد.
- آزمون‌های مربوط: Rust unit `37/37` و قالب `37/37` موفق‌اند؛ `cargo build --release` موفق است. اجرای تمام `cargo test -p admin_frontend` همان ۷۴ آزمون را گذراند، اما آزمون OAuth موجود به‌دلیل اجرا نبودن localhost:3000 fail شد. `cargo fmt --check` فقط اختلاف‌های قدیمی فایل تغییرنکردهٔ `admin_frontend/tests/console_render/main.rs` را نشان داد. `git diff --check` و اعتبار JSON هر دو ترجمه موفق‌اند. با پاک‌شدن cache، فضای آزاد میزبان به `9.4 GB` رسید.
- برای rollback، `hambaft.override.yml` را از پشتیبان بالا به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، Compose `config --quiet` را بررسی کنید و فقط `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. فایل stage در این انتشار تغییر نکرد؛ پایگاه و داده را بازنگردانید.


## انتشار منوی نمای ذهنی صفحه — ۲۰۲۶-۱۲-۳۱

- commit `d86a9048eb6af09ad649263f258099cc17371274` از `main` به `origin/main` رفت و build از archive تمیز همین commit با submodule ثبت‌شدهٔ Astryx ساخته شد. مسیر فعال `/srv/hambaft/web-main-d86a9048eb-page-mindmap-menu` است؛ build تازه ۳٬۰۳۵ فایل داشت. فایل‌های release قبلی با copy بدون overwrite حفظ شدند. inventory نهایی `/root/.local/state/hambaft/web-inventories/d86a9048eb-page-mindmap-menu.json` با ۶٬۰۰۷ فایل و ۲۶۶٬۵۰۰٬۹۴۰ بایت ثبت شده است.
- پیش از تغییر، `hambaft.stage.yml` در `/root/.local/state/hambaft/page-mindmap-menu-release-d86a9048eb/hambaft.stage.yml` با پوشهٔ `0700` و فایل `0600` پشتیبان شد؛ hash پیشین `793526df3e01b948d07beac473d7d57d7e1349ce006445b2f21623983356aa51` و hash فعال `cb96a7c15aa91537cf59a11549ce052504c40892da7b9669b57e6cc78f0da0a8` است. Compose `config --quiet` و dry-run موفق شدند؛ فقط `appflowy_web` با `--no-deps --force-recreate --pull never` بازسازی شد. هشدار orphan مربوط به `hambaft_file_explorer` بود و سرویس حفظ شد؛ Core، Agent و PostgreSQL healthy و با restart count صفر ماندند. migration یا تغییر داده نداشتیم.
- آزمون‌ها: Jest صفحه/منو/مجوز `3/3` suite و `28/28` تست، پوشش ترجمهٔ فارسی `2/2`، `git diff --check` و build کامل موفق‌اند. `/`, ورودی `AppRouter` و bundleهای fa/en از HTTPS عمومی پاسخ `200` دادند و بایت‌به‌بایت با release برابر شدند. ورودی‌های worker-studio، file-explorer، print-editor و agent-studio نیز `200` دادند. هشدارهای موجود Vite دربارهٔ chunkهای بزرگ، configLoader و کلاس‌های CSS باقی است؛ آزمون دستی با نشست واردشده انجام نشد.
- بازگشت: فایل `/root/.local/state/hambaft/page-mindmap-menu-release-d86a9048eb/hambaft.stage.yml` را به `/root/hambaft-deployment/cloud/hambaft.stage.yml` برگردانید، Compose `config --quiet` را اجرا کنید و فقط `appflowy_web` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. release قبلی `/srv/hambaft/web-main-d5a3cd330a-mindmap-block` حفظ شده است.

## انتشار اصلاح چاپ ردیف و منوی موبایل — ۲۰۲۶-۱۲-۳۱

- commit `ca00e41e67da6993bcf183637eb8861d3262edce` از `main` روی `origin/main` منتشر شد. build از snapshot دقیق سورس آن commit با submodule ثبت‌شدهٔ Astryx ساخته شد. مسیر فعال `/srv/hambaft/web-main-ca00e41e67-print-row-collab` است؛ خروجی تازه ۳٬۰۳۵ فایل و ۱۰۳٬۰۴۹٬۱۶۳ بایت داشت. assetهای release قبلی `/srv/hambaft/web-main-d86a9048eb-page-mindmap-menu` برای تب‌های باز نگه داشته شدند؛ inventory کامل release جدید ۶٬۵۸۱ فایل و ۲۹۴٬۸۰۷٬۵۴۷ بایت در `/root/.local/state/hambaft/web-inventories/ca00e41e67-print-row-collab.json` است.
- پیش از تغییر، `hambaft.stage.yml` در `/root/.local/state/hambaft/print-row-collab-release-ca00e41e67/hambaft.stage.yml` با mode پوشهٔ `0700` و فایل `0600` پشتیبان شد؛ hash پیشین `cb96a7c15aa91537cf59a11549ce052504c40892da7b9669b57e6cc78f0da0a8` و hash فعال `8991d9b392ab5b05bb8aac91faaa3e7bc8d2dcd21df7c91f5d0dfd2d47577a19` است. Compose `config --quiet` و dry-run موفق شدند و فقط `appflowy_web` بازسازی شد. هشدار orphan مربوط به `hambaft_file_explorer` بود و سرویس حفظ شد؛ Core، Agent و MCP healthy و بدون restart ماندند. migration یا تغییر داده/API انجام نشد.
- بررسی HTTPS: `/`, `/worker-studio/index.html`, `/astryx-file-explorer/index.html`, `/astryx-print-editor/index.html` و `/agent-studio/index.html` همگی `200` دادند. bundle دیتابیس `/static/js/Database-CUxhSchI.js` نیز `200` و byte-for-byte با release برابر است و رشتهٔ `row-detail-print` را دارد؛ بنابراین کد گزینهٔ منوی چاپ در bundle عمومی حاضر است. container وب mount نسخهٔ تازه را نشان می‌دهد و restart count صفر است.
- آزمون‌های چاپ و منوی فقط‌خواندنی `3/3` suite و `8/8` تست، Prettier، `git diff --check` و build کامل وب موفق‌اند. هشدارهای Vite دربارهٔ configLoader، chunkهای بزرگ، فونت runtime و importهای کم‌اثر باقی‌اند. ESLint متمرکز به‌علت مصرف حافظه کامل نشد و type-check کامل اجرا نشد. لاگ production متناظر با کد ۱۰۰۸ در دسترس نبود؛ علت از ناسازگاری نوع سند و collab ردیف در سورس نتیجه شد. چاپ با نشست و دادهٔ خصوصی کاربر از این محیط قابل پذیرش نبود.
- rollback: فایل `/root/.local/state/hambaft/print-row-collab-release-ca00e41e67/hambaft.stage.yml` را به `/root/hambaft-deployment/cloud/hambaft.stage.yml` برگردانید، `docker compose -p hambaftstage --env-file .env.stage -f docker-compose.yml -f hambaft.override.yml -f hambaft.stage.yml config --quiet` را بررسی کنید و فقط `appflowy_web` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. مسیر قبلی و assetهای آن حفظ شده‌اند.

## رفع 502 قالب چاپ و تأخیر تب PDF — ۲۰۲۶-۱۲-۳۱

- commit `68c42ba1e1b4f398003997a171327335a763ca9f` از `main` روی `origin/main` منتشر شد. build وب از snapshot دقیق commit و submodule ثبت‌شده انجام شد. مسیر فعال `/srv/hambaft/web-main-68c42ba1e1-print-1079` شامل ۷٬۱۵۵ فایل و ۳۲۳٬۱۱۴٬۷۸۱ بایت است؛ inventory با hash هر فایل در `/root/.local/state/hambaft/web-inventories/68c42ba1e1-print-1079.json` ثبت شد. release قبلی `/srv/hambaft/web-main-ca00e41e67-print-row-collab` حفظ شد.
- تصویر Agent `hambaft/agents:main-68c42ba1e1-print-1079` با ID `sha256:283707344653fcfabe9ae39bc289b720e00fd572f228b2e714bbf9ef7c937111` ساخته و فعال شد. پیش از بازسازی، شمار runهای `queued/running` و leaseهای worker هر دو صفر بود. فقط `appflowy_web` و `hambaft_agents` با `--no-deps --force-recreate --pull never` بازسازی شدند؛ Agent پاسخ `/health` با `200` می‌دهد، healthy است و restart صفر دارد. Core و MCP سالم و بدون بازسازی ماندند. migration یا تغییر داده‌ای انجام نشد.
- پیش از تغییر، تنظیمات `hambaft.stage.yml` با mode پوشهٔ `0700` و فایل `0600` در `/root/.local/state/hambaft/print-1079-release-68c42ba1e1/hambaft.stage.yml.before` ذخیره شد. hash نسخهٔ پشتیبان `8991d9b392ab5b05bb8aac91faaa3e7bc8d2dcd21df7c91f5d0dfd2d47577a19` و hash فعال `93affba0991559d9eef7d38e78b90e1435e4989cd66c0d75854993bfd850c412` است. `config --quiet` موفق شد و dry-run هر بار فقط سرویس هدف را نشان داد. هشدار orphan مربوط به `hambaft_file_explorer` بود؛ آن سرویس حذف یا بازسازی نشد.
- build کامل وب موفق شد. Jest قالب، داده و منوی موبایل `4/4` suite و `11/11` تست، آزمون Agent `4/4`، Prettier و `git diff --check` موفق‌اند. درخواست HTTPS به `/`, `/worker-studio/index.html`, `/astryx-file-explorer/index.html`, `/astryx-print-editor/index.html`, `/agent-studio/index.html` همگی `200` شدند. bundleهای `Database-8wXjo75L.js`, `DocumentDatabase-aCwPWTol.js`, `database-print-pdf-UWRuysT8.js` و `useOpenDatabaseAsPage-CwT0iUun.js` byte-for-byte با خروجی release برابرند. نشست واردشده و ردیف خصوصی کاربر برای پذیرش چاپ در این محیط در دسترس نیست؛ تأیید نهایی همان چاپ پس از refresh توسط کاربر است.
- rollback: فایل `/root/.local/state/hambaft/print-1079-release-68c42ba1e1/hambaft.stage.yml.before` را به `/root/hambaft-deployment/cloud/hambaft.stage.yml` برگردانید، Compose `config --quiet` را اجرا کنید و فقط `appflowy_web hambaft_agents` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. image قبلی `hambaft/agents:main-919286df3c` و release قبلی وب حفظ شده‌اند.

## انتشار تک‌نمایی داشبورد و چیدمان موبایل کنسول — ۲۰۲۶-۱۲-۳۱

- commit `2c44593a0f553eb3973a8d3acd8146a83335a1f1` از `main` در image `hambaft/admin-frontend:main-2c44593a0f-console` با ID `sha256:84f08671b82912fb61d14151a6c772d6bfbf8a955e5898366718560583361cf4` فعال شد. فقط سرویس `hambaft_admin_frontend` بازسازی شد؛ `hambaft_file_explorer` که Compose به‌عنوان orphan گزارش کرد دست‌نخورده ماند.
- پیش از انتشار، override در `/root/.local/state/hambaft/console-release-main-2c44593a0f/hambaft.override.yml` با mode فایل `0600` نگهداری شد؛ SHA-256 نسخهٔ پشتیبان `a7e576bfd650c9d3a90bd3cc34fe8e52379e3a2600fefd0b3ab8ed20a19678ca` است. hash override فعال `fe2751eaccb6c0cfe26f91251160ca278b3935b8949a83e75c8243e2b828211b` است. `docker compose ... config --quiet` موفق بود.
- login عمومی با وضعیت فارسی/RTL پاسخ `200` داد. bundle عمومی JS با اندازهٔ `291917` بایت و CSS با اندازهٔ `395783` بایت، هر دو با hash خروجی محلی برابرند. کانتینر running و restart count آن صفر بود.
- rollback: نسخهٔ پشتیبان override را به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، همان Compose stage را با `config --quiet` بررسی کنید و فقط `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. image قبلی `hambaft/admin-frontend:main-414786ea26-console` حفظ شده است.

## انتشار دسترسی SMTP از پنل ارتباطات — ۲۰۲۶-۱۲-۳۱

- commit `2f86ba1c65` از `main` در image `hambaft/admin-frontend:main-2f86ba1c65-console` با ID `sha256:c651be5d8880800cfa328f107b7a17afc18a219eaafedf175d4001c773a7e7e9` فعال شد. تنها `hambaft_admin_frontend` بازسازی شد؛ HAF Core، Cloud، GoTrue، DB و `hambaft_file_explorer` دست‌نخورده ماندند. در Compose، orphan مربوط به file explorer حفظ شد.
- پیش از تغییر، `hambaft.override.yml` در `/root/.local/state/hambaft/console-release-main-2f86ba1c65/hambaft.override.yml` با mode پوشه `0700` و فایل `0600` پشتیبان شد؛ SHA-256 پشتیبان `fe2751eaccb6c0cfe26f91251160ca278b3935b8949a83e75c8243e2b828211b` است. Compose `config --quiet` و dry-run با تنها سرویس هدف موفق شدند.
- آزمون React پوسته `28/28`، قرارداد template/ترجمه `4/4`، typecheck، Vite build و `git diff --check` موفق‌اند. Vite هشدار موجود chunk بزرگ `console-page.js` را گزارش کرد. login عمومی `200` و کانتینر running با restart صفر است.
- JS عمومی `console-app.js` با اندازه `292162` بایت و SHA-256 `554bf7b6dbaa64e3ba20f8de7f9cb20a9830ea93038ab25f1bfa30b242c85157` و CSS با اندازه `395783` بایت و SHA-256 `e756e94141cdb3b2c76f40bba6ac8df5d92fe6975388fe672e7d10a50feb331b` با خروجی local byte-for-byte برابرند. تغییر فقط دکمهٔ پنل ارتباطات را به fragment واقعی سلامت SMTP وصل می‌کند؛ ارسال ایمیل واقعی با نشست مدیر اجرا نشد.
- rollback: پشتیبان بالا را به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، Compose `config --quiet` را اجرا کنید و فقط `hambaft_admin_frontend` را با `up -d --no-deps --force-recreate --pull never` بازسازی کنید. image قبلی `hambaft/admin-frontend:main-2c44593a0f-console` نگه‌داری شده است.

## انتشار اصلاحات workspace usage و نمای موبایل کنسول — ۲۰۲۶-۱۲-۳۱

- از commit `d1ee2a5b37cdb4d438596f2e658d2b6c6693bcdd` تصویر `hambaft/admin-frontend:main-d1ee2a5b37-console` ساخته و فقط سرویس `hambaft_admin_frontend` بازسازی شد. image فعال ID `sha256:a64216efc28280cdef4158980dbc6d32d2ac4c6e117a3e5cf62f465ac4f4cbe8` دارد. Compose `config --quiet` و dry-run موفق شدند؛ orphan مربوط به `hambaft_file_explorer` حفظ شد. کانتینر running و restart count صفر است.
- پیش از انتشار، فایل‌های `hambaft.override.yml` و `hambaft.stage.yml` در `/root/.local/state/hambaft/console-release-main-d1ee2a5b37/` با مجوز پوشه `0700` و فایل‌ها `0600` پشتیبان شدند. hash override قبلی `f504c7c462d432d73432b07abececb2638c5a2678d6d4c3cb79d4aac51f5c5f4` و hash مرحلهٔ stage `93affba0991559d9eef7d38e78b90e1435e4989cd66c0d75854993bfd850c412` است؛ hash override فعال `cd854f82cb723d6cec88ea06ade572e21b115c09546a8ce49cf6ad4152842893` شد. rollback image `main-2f86ba1c65-console` با ID `sha256:c651be5d8880800cfa328f107b7a17afc18a219eaafedf175d4001c773a7e7e9` حفظ شده است.
- HTTPS: `/console/web/login` برابر `200` و فارسی/RTL است؛ workspace usage/imports/commerce بدون نشست به login با `303` redirect می‌شوند. `console-app.js` با `292162` بایت و SHA-256 `554bf7b6dbaa64e3ba20f8de7f9cb20a9830ea93038ab25f1bfa30b242c85157`، CSS با `395783` بایت و SHA-256 `e756e94141cdb3b2c76f40bba6ac8df5d92fe6975388fe672e7d10a50feb331b` و Peyda Medium با `202328` بایت و SHA-256 `42ab30be77a37737e5f45cda3210114b6c34df966aa853b40ce7ce2c15132862` با فایل‌های کانتینر برابرند.
- آزمون‌های commit `64/64` React، `4/4` قرارداد Node و `44/44` Rust و build release موفق‌اند. نشست مدیر و Chrome/ChromeDriver در این اجرا فراهم نبود؛ پذیرش authenticated و موبایل ۳۹۰px انجام نشد. برای rollback، فایل override پیشین را از backup به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، `docker compose ... config --quiet` را اجرا کنید و فقط `hambaft_admin_frontend` را با image قبلی بازسازی کنید. داده یا migration تغییر نکرد.

## انتشار خوانایی داشبورد موبایل کنسول — ۲۰۲۶-۱۲-۳۱

- از commit `569e09f1efa25c360989fde80e1be1ec2e8af0a8`، image `hambaft/admin-frontend:main-569e09f1ef-console` با ID `sha256:ebcce525c64cc3c08cfa46826525b7bd3147793e70306341ea43066122034c5c` ساخته شد. چون تغییر فقط CSS و آزمون مرورگر بود، image از باینری release پیشین `main-d1ee2a5b37-console` و `dist` ساخته‌شده از commit جدید لایه‌بندی شد؛ build کامل Rust لازم نبود. فقط `hambaft_admin_frontend` بازسازی شد و `hambaft_file_explorer` حفظ شد.
- پشتیبان Compose در `/root/.local/state/hambaft/console-release-main-569e09f1ef/` با مجوز پوشه `0700` و فایل `0600` ثبت شد. SHA-256 override قبلی `cd854f82cb723d6cec88ea06ade572e21b115c09546a8ce49cf6ad4152842893`، stage `93affba0991559d9eef7d38e78b90e1435e4989cd66c0d75854993bfd850c412` و override فعال `44c3589fe475c9cde1ac1531a3127c69aded9ea93fafeccc265fa5dcc796b185` است. Compose config/dry-run موفق شدند و فقط سرویس کنسول تغییر کرد. image قبلی `main-d1ee2a5b37-console` نگه داشته شد.
- HTTPS عمومی: login `200` و فارسی/RTL؛ workspace usage/imports/commerce بدون نشست `303`. CSS با `395760` بایت و SHA-256 `07abf1a84dc9b3949087af81c8c72f7662b716a545776fbaee036e127e37d07d`، JS با `292162` بایت و SHA-256 `554bf7b6dbaa64e3ba20f8de7f9cb20a9830ea93038ab25f1bfa30b242c85157` و Peyda Medium با `202328` بایت و SHA-256 `42ab30be77a37737e5f45cda3210114b6c34df966aa853b40ce7ce2c15132862` با فایل‌های کانتینر byte-for-byte برابرند. قاعدهٔ تک‌ستونهٔ ۴۸۰px در CSS عمومی پیدا شد؛ کانتینر running با restart صفر است.
- آزمون React `64/64`، قرارداد Node `4/4`، typecheck، Vite build و `node --check` موفق‌اند. هشدار Vite دربارهٔ chunk بزرگ `console-page.js` باقی است. Chrome/ChromeDriver و نشست مدیر موجود نبودند؛ آزمون viewport ۳۹۰px و authenticated end-to-end اجرا نشدند.
- rollback: فایل `/root/.local/state/hambaft/console-release-main-569e09f1ef/hambaft.override.yml.before` را به `/root/hambaft-deployment/cloud/hambaft.override.yml` برگردانید، `docker compose ... config --quiet` را اجرا کنید و فقط `hambaft_admin_frontend` را با image حفظ‌شدهٔ `hambaft/admin-frontend:main-d1ee2a5b37-console` بازسازی کنید. داده یا migration تغییر نکرد.
