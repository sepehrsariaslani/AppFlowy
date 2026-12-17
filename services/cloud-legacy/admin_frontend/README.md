# Admin Frontend

## Docker build from the AppFlowy monorepo

Use the repository root as the build context with `admin_frontend/Dockerfile.monorepo`. This keeps the Rust workspace under `services/cloud-legacy` and makes the Persian and English translation JSON files under `frontend/resources/translations` available to the compile-time includes.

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

- The Cloud admin sidebar includes **مدیریت قالب‌ها**. It lists published template entries and opens the existing AppFlowy web app form for metadata edits; template content remains in its published source view.
- Access requires a verified GoTrue `supabase_admin` account assigned by the self-hosted auth service. No `@appflowy.io` identity receives special access. Template, category, creator, and creator-avatar writes are checked again by the Cloud API.
- Set `ADMIN_FRONTEND_HAMBAFT_APP_URL` to the deployed app origin if it is not `https://app.hambaft.ir`. Rebuild both `admin_frontend` and `appflowy_cloud` images before release; there is no database migration for this change.



در «حساب من»، زمان ایجاد و به‌روزرسانیِ ثبت‌نشده مانند سایر تاریخ‌ها پیام فارسی نشان می‌دهد؛ قالب مشترک در پوستهٔ انگلیسی خط تیره و برای تاریخ ثبت‌شده همان مقدار اصلی را حفظ می‌کند. آزمون رندر فقط دادهٔ ساختگی دارد.
