# Admin Frontend

## Docker build from the AppFlowy monorepo

Use the repository root as the build context with `admin_frontend/Dockerfile.monorepo`. This keeps the Rust workspace under `services/cloud-legacy` and makes the Persian and English translation JSON files under `frontend/resources/translations` available to the compile-time includes.

## بازطراحی رابط کنسول هم‌بافت

ورود، پوستهٔ مدیریت، فهرست قالب‌های منتشرشده و جدول کاربران/فضاها/اعضا/دعوت‌ها/مهمان‌ها/مصرف/واردسازی و SSO در `console-ui` با bundle جداگانهٔ React 19 و اجزای Astryx نسخهٔ ثابت `0.7.27` ساخته می‌شوند؛ سلامت، خلاصهٔ مالی و جزئیات حساب/SSO نیز کارت‌های Astryx هستند. فرم‌های ساخت کاربر، افزودن SSO و تغییر رمز و مسیرهای دعوت سراسری/فضایی در Card/Table هستند. templateهای Askama داده و routeهای موجود را می‌دهند؛ جست‌وجو روی دادهٔ بارشده انجام می‌شود و عملیات HTMX و کنترل دسترسی فعلی حفظ می‌شوند. دسته‌بندی قالب‌ها از BFF هم‌مبدأ با allowlist Cloud فهرست، ایجاد، ویرایش و حذف می‌شود؛ مدیریت سازنده و خود قالب هنوز به endpointهای امن در UI نیاز دارند. ثبت/ابطال هزینه و سفارش فقط از routeهای فعلی انجام می‌شود؛ checkout فعلی از زرین‌پال استفاده می‌کند و قیمت Plus/Business در Cloud ثابت است. کارت‌های مالی نبود API مدیریت قیمت، Zibal و invoice مستقل را اعلام می‌کنند. پنل پشتیبانی با قاب `incident-console` صف واقعی تیکت، فیلتر وضعیت، گفتگو و پاسخ را از Core می‌خواند و تغییر وضعیت را به API واقعی می‌فرستد؛ داشبورد first-party بازه و گروه‌بندی route/placement/control/event را از API تجمیعی می‌خواند و privacy رویدادها را توضیح می‌دهد؛ پنل SMS/email کانال‌ها و نبود API مدیریت provider را روشن می‌کند. پنل پیام‌رسانی دادهٔ provider، پیام، گیرنده یا ارسال نمونه نمی‌سازد و تا API و مجوز معتبر غیرفعال است. متن‌های رابط در `frontend/resources/translations/{fa,en-US}.json` نگهداری می‌شوند و build همان کلیدها را بررسی می‌کند. نمای کامل زیرساخت و گزارش تغییرها، مدیریت سازنده و خود قالب، helpdesk، جمع‌آوری آمار first-party، Zibal و مدیریت SMS/email تا فراهم‌شدن API و مجوز سمت سرور، قابلیت فعال محسوب نمی‌شوند.

در ریشهٔ مخزن، برای توسعه و بررسی رابط:

```sh
cd services/cloud-legacy/admin_frontend/console-ui
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm test
pnpm run build
```

ساخت monorepo، bundle خروجی را در مرحلهٔ Node می‌سازد و آن را به `assets/console-ui` تصویر نهایی می‌برد. فایل‌های `dist` در مخزن نگهداری نمی‌شوند. preview و انتشار سایت با این دستورهای محلی انجام نمی‌شوند.

## Partial Local Environment

- Go to source root folder of `AppFlowy-Cloud`
- Start running locally dependency servers: `docker compose --file docker-compose-dev.yml up -d`
- Start SQLX migrations `cargo sqlx database create && cargo sqlx migrate run && cargo sqlx prepare --workspace`
- Start AppFlowy-Cloud Server `cargo run`
- Go back to `AppFlowy-Cloud/admin_frontend` directory
- Run `cargo watch -x run -w .`, this watch for source changes, rebuild and rerun the app.

## Full Local Integration Environment

- Start the whole stack: `docker compose up -d`
- Go to [web server](localhost)
- After editing source files, do `docker compose up -d --no-deps --build admin_frontend`
- You might need to add `--force-recreate` flag for non build changes to take effect

## Hambaft Template Management

- The Cloud admin sidebar includes **مدیریت قالب‌ها**. It lists published templates, groups them by whether the real template row has a description, and opens the existing AppFlowy web app routes for adding, previewing, and editing metadata. Template content remains in its published source view.
- The console page requires a GoTrue `supabase_admin` role. Cloud template mutations separately require a verified JWT with that role and either `admin@hambaft.ir` or an `@appflowy.io` email. A console administrator outside that Cloud allowlist can view the page but cannot mutate templates.
- Cloud exposes public list routes for templates, categories, and creators, plus authenticated mutation routes. The current admin frontend only reads published templates and does not provide a session-backed proxy for category/creator/template CRUD or creator-avatar uploads. Do not treat those operations as available in this console until that secure server integration and authorization alignment are implemented.
- Set `ADMIN_FRONTEND_HAMBAFT_APP_URL` to the deployed app origin if it is not `https://app.hambaft.ir`. Rebuild both `admin_frontend` and `appflowy_cloud` images before release; there is no database migration for this change.



در «حساب من»، زمان ایجاد و به‌روزرسانیِ ثبت‌نشده مانند سایر تاریخ‌ها پیام فارسی نشان می‌دهد؛ قالب مشترک در پوستهٔ انگلیسی خط تیره و برای تاریخ ثبت‌شده همان مقدار اصلی را حفظ می‌کند. آزمون رندر فقط دادهٔ ساختگی دارد.
