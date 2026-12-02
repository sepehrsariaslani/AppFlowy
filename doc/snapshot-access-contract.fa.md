# قرارداد دسترسی تاریخچهٔ snapshot

## رفتار موجود در این شاخه

- کلید دادهٔ محلی snapshot برابر `(document_id, snapshot_id)` است. query فهرست با `document_id` محدود می‌شود و query اندازه/داده هر دو شناسه را هم‌زمان تطبیق می‌دهد؛ preview نیز `object_id` خوانده‌شده را با سند درخواست‌شده برابر می‌سنجد. SQLite فعلی `workspace_id` را در ردیف snapshot ذخیره نمی‌کند؛ UUID سند مرز داده است و provenance فضای کاری هنگام ایجاد نسخه ثبت نمی‌شود.
- در workspace محلی، هر درخواست تاریخچه workspace فعال را با ریشهٔ Folder تطبیق می‌دهد، نوع سند و مسیر Folder تا ریشه را کنترل می‌کند، trash و بخش خصوصی دیگران را رد می‌کند و workspace را پس از بررسی دوباره می‌خواند. Folder cache از workspace دیگر مجوز نمی‌دهد.
- در workspace سروری، هر درخواست ابتدا workspace فعال و نوع auth را با ServerProvider تطبیق می‌دهد، سپس `open_workspace(workspace_id)` را از UserService سرور تازه فراخوانی می‌کند و workspace/type/role پاسخ را بررسی می‌کند. پس از آن `get_document_doc_state(document_id, workspace_id)` یک `get_collab` احراز‌شده با `CollabType::Document` می‌فرستد؛ خطا، workspace اشتباه یا role ناموجود به معنی رد درخواست است. شناسهٔ workspace پس از RPC نیز دوباره کنترل می‌شود.
- DocumentManager این guard را پیش از خواندن metadata/داده و پیش از اندازه‌گیری preview اجرا می‌کند؛ پس از خواندن metadata و بایت raw، پس از query اندازهٔ preview، و پس از decode preview دوباره آن را اجرا می‌کند. workspace مجازشده باید در همهٔ gateها یکسان بماند. `editable_document` همچنان شرط بازبودن سند است، اما منبع ACL نیست.
- درخواست سروری عمداً فقط شناسهٔ همان سند را می‌فرستد؛ FolderManager cache، فهرست shareشدهٔ cacheشده و ancestry والدها در تصمیم Guest/server دخالت ندارند. این اجازه می‌دهد backend دسترسی مستقیم صفحهٔ تو‌در‌تو را خودش تصمیم بگیرد، بدون آنکه client لازم باشد والد غیرقابل‌خواندن را واکشی کند.
- UI محلی اکنون فهرست و preview محدود، مقایسهٔ متن خطی دو preview کامل (حداکثر ۲۵۶ خط در هر نسخه) و restore تأییدشده را دارد. restore فقط در workspace محلی، برای سند باز، قابل‌مشاهده و بدون قفل مجاز است؛ editor writeهای در صف را پشت عملیات می‌گذارد، collab جاری را پیش از reset به‌عنوان safety snapshot ذخیره می‌کند و سپس editor را sync می‌کند. snapshot بیش از ۶۴ MiB رد می‌شود. درج safety snapshot همان سقف پنج‌تایی SQLite را اعمال می‌کند و ممکن است قدیمی‌ترین ردیف را حذف کند؛ فایل‌های رسانه‌ای جدا از collab در نسخه نیستند.
- Restore در Server عمداً fail-closed است: `get_document_doc_state` تنها read ACL را ثابت می‌کند، نه اجازهٔ نوشتن، و backend اکنون revision/CAS یا endpoint اتمیک restore ندارد. فهرست و مقایسهٔ Server در صورت عبور از guard تازه، فقط snapshot محلی موجود روی همان دستگاه را می‌خوانند.

## آنچه هنوز از قرارداد سرویس اثبات نشده

- `open_workspace` و `get_collab` endpointهای احراز‌شدهٔ موجودند، اما در این checkout endpoint مستقل `can_read_snapshot` یا API ابری snapshot وجود ندارد. بررسی سروری فعلی برای هر gate کل collab جاری سند را می‌گیرد و دور می‌ریزد؛ این راهکار پرهزینه است و قرارداد backend برای Guest، share مستقیم/nested، ارث‌بری share و revoke در زمان اجرای واقعی هنوز با Cloud آزمایش نشده است.
- کد هر role غیرخالی را می‌پذیرد، از جمله Guest؛ اجازهٔ واقعی خواندن سند را `get_collab` سمت سرور تعیین می‌کند. اگر API نقش Guest را به workspace بازنگرداند یا target مستقیم را مجاز نشمارد، مسیر fail-closed رد می‌شود. هیچ fallback به سند باز در cache یا ancestry محلی وجود ندارد.
- بررسی تازهٔ پیش و پس از خواندن پنجرهٔ دسترسی را کوتاه می‌کند، اما تراکنش اتمیک ACL+خواندن نیست: revoke بلافاصله پس از آخرین gate و پیش از تحویل پاسخ هنوز یک پنجرهٔ TOCTOU دارد. offline و خطای شبکه fail-closed هستند.
- Snapshotهای خودکار در SQLite محلی کاربر می‌مانند؛ history میان دستگاه‌ها sync نمی‌شود و server endpoint فهرست/preview snapshot وجود ندارد. چون schema provenance `workspace_id` ندارد، رفتار تاریخچه پس از انتقال همان document ID میان workspaceها باید با سیاست محصول و مهاجرت بدون افت داده روشن شود.

## قرارداد لازم پیش از تاریخچهٔ ابری، diff یا restore سروری

هر API باید principal را از token سرور بگیرد و ورودی canonical آن دقیقاً `(workspace_id, document_id, snapshot_id)` باشد. backend باید برای همان document هدف، در همان درخواست، عضویت workspace یا share فعال را بررسی کند؛ هیچ تصمیمی از `is_open`، local cache، فهرست share قدیمی یا خواندن ancestor نباید جای ACL جاری را بگیرد.

- **فهرست/metadata:** `workspace_id` و `document_id` هر دو در query اجباری باشند؛ فقط metadata مجاز همان سند برگردد. پاسخ وقتی membership، share یا سند وجود ندارد نباید وجود snapshot را افشا کند.
- **پیش‌نمایش/diff:** `snapshot_id` باید در همان workspace و همان document باشد. هر دو endpoint در هر فراخوانی ACL فعلی را بررسی کنند؛ خروجی bounded و read-only باشد و snapshot خام به Flutter نرسد. برای Guest، دسترسی مستقیم به target و semantics share تودرتو/ارثی باید سمت سرور تعریف شود؛ کلاینت parent traversal نکند.
- **لغو دسترسی:** درخواست‌های تازه پس از revoke یا تغییر membership باید رد شوند. برای حذف پنجرهٔ میان check و read، یا ACL و خواندن در یک عملیات اتمیک backend انجام شود، یا مجوز کوتاه‌عمر/lease امضاشده‌ای با دامنهٔ همین workspace/document و revoke semantics روشن برگردد.
- **restore:** تا وجود endpoint و مجوز ویرایش، UI عرضه نشود. عملیات باید ACL و lock را همان لحظه بررسی کند، `expected_document_revision` را برای compare-and-swap بگیرد، restore را اتمیک انجام دهد، snapshot/revision جدید بسازد و actor، زمان، revision قبل/بعد و idempotency key را ثبت کند. تاریخچهٔ قبلی immutable بماند و خطای revision متعارض بدون نوشتن داده برگردد.
- **سازگاری داده:** ردیف server snapshot باید workspace، document و snapshot را با foreign key/constraint یکتا مقید کند؛ مهاجرت محلی فعلی باید IDها، بایت‌ها و ترتیب retention را حفظ کند و تا وقتی provenance قدیمی قابل تعیین نیست، snapshot را به workspace دلخواه نسبت ندهد.

فهرست/preview/diff محلی و restore محلی در این شاخه پیاده شده‌اند. قرارداد بالا برای تاریخچهٔ ابری و diff/restore سروری پیشنهاد است، نه قابلیت اجراشده؛ restore سرور تا نوشتن ACL جاری و revision/CAS fail-closed می‌ماند. semantics مهمان/اشتراک مستقیم یا تودرتو، revoke در Cloud، پنجرهٔ TOCTOU و codegen/runtime هنوز QA نشده‌اند.
