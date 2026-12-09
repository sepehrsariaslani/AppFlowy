# ممیزی تاریخی نمای پیوندی

این گزارش مربوط به ۱ دسامبر ۲۰۲۶ است؛ وضعیت فعلی را در نقشهٔ راه بررسی کنید.

### ممیزی P04.05 — Linked view of data source (۱ دسامبر ۲۰۲۶)

- ردیف CSV ۱۶۴ هنوز partial است. درج لینک دسکتاپ در `insert_page_command.dart` و موبایل در `mobile_database_insertion.dart` هر دو `createDatabaseLinkedView` را صدا می‌زنند. `database_id` در `ViewPB.meta` قرار می‌گیرد؛ دسکتاپ `extra` نمی‌فرستد، ولی موبایل کل `source.extra` را بدون فیلتر کپی می‌کند.
- کپی خام قرارداد امنی نیست: `ViewPB.extra` ممکن است marker آرشیو، metadata فرم/قالب، Formula/Rollup، Dashboard/Chart، تنظیمات rendererهای دیگر، row-page layout، Sub-items، dependencyها، sprint و Wiki را داشته باشد. فعلاً هیچ کلیدی از extra مجاز انتقال نیست. marker نوع view و settings دقیق همان renderer/layout فقط candidate آینده پس از تعریف رفتار مقصد و آزمون منفی‌اند؛ archive، form/template، Formula/Rollup، Dashboard/Chart نامرتبط و کلید ناشناخته ممنوع‌اند.
- مسیر Rust در `folder_deps_database_impl.rs` Database موجود را به view/layout تازه وصل می‌کند. resolver برای Grid تنظیم layoutی از source کپی نمی‌کند و برای Board/Calendar dependencyهای layout را با قواعد همان layout resolve می‌کند. فیلتر/Sort/group و سازگاری چندمنبعی نیازمند بررسی Collab و Cloud مستقل هستند؛ هیچ‌کدام با انتقال `extra` حل نمی‌شوند.
- linked widgetهای Dashboard در `dashboard_source.dart` مسیر جداگانهٔ P04.04 هستند و معادل linked database داخل سند نیستند. به دلیل نامشخص‌بودن قرارداد inherit، این نوبت فقط audit مستند شد و کد تغییر نکرد؛ allowlist، regression test منفی، ACL و QA desktop/mobile/RTL همچنان بازند.
