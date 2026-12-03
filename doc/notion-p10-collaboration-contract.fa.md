# قرارداد پیشنهادی backend برای همکاری P10

## وضعیت checkout

- comment محلی موجود به ردیف دیتابیس وصل است؛ Document UI اکنون discussion صفحه‌ای Local با پاسخ، ویرایش/حذف پیام خود کاربر و resolve/reopen دارد و فایل را به حساب/workspace/document محدود می‌کند. ویرایش/حذف با revision check در قفل فایل fail-on-conflict است؛ حذف root با تأیید، پاسخ‌های وابسته را cascade می‌کند. بحث صفحه هنوز به selection یا بلوک وصل نمی‌شود و sync ندارد. افزونهٔ خصوصی `private-row-comments` فقط view و row را در مسیر می‌گیرد و برای comment سند API ندارد.
- editor mention صفحه و تاریخ دارد، نه شناسهٔ شخص. `DocumentAwarenessMetadata` نام، avatar و رنگ cursor/selection را حمل می‌کند؛ شناسهٔ کاربر در metadata نمایش داده‌شده نیست و state آن ephemeral است.
- مرکز reminder موجود، inbox فعالیت comment/mention نیست. در checkout مسیر append-only audit log برای این رخدادها پیدا نشد.
- این سند قرارداد اجرایی لازم را تعریف می‌کند؛ endpointهای زیر در backend فعلی پیاده نشده‌اند. تا استقرار آن‌ها، Cloud UI نباید با دادهٔ Local یا fallback نمایشی کاربر را گمراه کند.

## مرز مشترک دسترسی

هر درخواست با token معتبر، principal را از سرور تعیین می‌کند و workspace و object هدف را صریح می‌گیرد. سرور در همان عملیات ACL سند را بررسی می‌کند؛ `is_open`، cache کلاینت، ancestorهای واکشی‌شده یا شناسهٔ user فرستاده‌شده از Flutter مجوز نیستند. target غیرمجاز و ناموجود پاسخ هم‌شکل بدهند. Guest مستقیم و share ارثی فقط وقتی مجازند که ACL همان سند این سطح را اجازه دهد. revoke باید روی درخواست بعدی اعمال شود؛ هیچ fallback محلی برای Cloud وجود ندارد.

مجوزها از هم جدا باشند: `read`, `comment`, `write`, `moderate`, و `read_audit`. `comment` اجازهٔ تغییر بدنهٔ سند نمی‌دهد. قفل سند و membership/share باید در هر mutation دوباره بررسی شوند. کلیدها و foreign keyها حداقل `(workspace_id, document_id, thread_id)` را مقید کنند.

## سند نظر و anchor

Thread روی `(workspace_id, document_id)` ساخته شود و anchor آن یکی از این دو نوع باشد:

1. `block`: شناسهٔ پایدار بلوک؛ اگر بلوک حذف یا از سند جدا شد، thread orphan می‌ماند و خودکار به بلوک دیگری وصل نمی‌شود.
2. `text_range`: شناسهٔ بلوک به‌علاوهٔ relative positionهای CRDT/Yrs در revision مشخص. offset عددی ساده بدون revision/relative-position برای anchor انتخاب متن کافی نیست، چون با edit جابه‌جا می‌شود.

سرور quote کوتاه و hash اختیاری را فقط برای بازنمایی/ترمیم anchor نگه دارد؛ quote جای ACL یا anchor پایدار نیست. اگر relative position در نسخهٔ فعلی قابل‌تفسیر نباشد، UI باید thread را «anchor نیازمند بازبینی» نشان دهد، نه آنکه بی‌صدا آن را به محتوای تازه وصل کند.

```text
GET    /api/workspaces/{workspace_id}/documents/{document_id}/threads?cursor=…&resolved=…
POST   /api/workspaces/{workspace_id}/documents/{document_id}/threads
POST   /api/workspaces/{workspace_id}/documents/{document_id}/threads/{thread_id}/comments
PATCH  /api/workspaces/{workspace_id}/documents/{document_id}/comments/{comment_id}
PUT    /api/workspaces/{workspace_id}/documents/{document_id}/threads/{thread_id}/resolution
```

ایجاد/reply/edit/resolve باید `idempotency_key` بگیرد؛ author و زمان را سرور از token بسازد. کاربر فقط comment خود را ویرایش یا حذف نرم کند؛ moderator مجاز می‌تواند thread را resolve کند. حذف، comment یا audit را hard-delete نکند. فهرست cursor-based، صفحه‌بندی محدود، بدنهٔ محدود و فقط برای سند مجاز باشد.

## mention و inbox

درخواست comment، `mentioned_user_ids` را به‌عنوان user IDهای پایدار workspace می‌گیرد؛ نام نمایشی به‌تنهایی mention نیست. سرور membership/share جاری هر گیرنده را بررسی کند و comment و activity event را در یک transaction ثبت کند. گیرنده‌ای که دیگر target را نمی‌خواند نباید متن یا وجود thread را از inbox ببیند.

```text
GET   /api/me/inbox?cursor=…&unread_only=…
PATCH /api/me/inbox/{activity_id}   { "read": true }
```

Activity حداقل `activity_id`, `kind`, `actor_id`, `target_workspace_id`, `target_document_id`, `thread_id`, `created_at`, و `read_at` دارد؛ محتوای کامل سند در notification کپی نشود. هنگام بازکردن مقصد، client و backend دسترسی را دوباره بررسی کنند. pagination و read receipt برای هر principal جدا باشند و retry با همان idempotency key notification تکراری نسازد.

## presence و audit

Presence موقت است: heartbeat احراز‌شده برای workspace/document و expiry سمت سرور (TTL کوتاه)، dedupe بر اساس `(principal, device)`, rate limit، حذف خودکار و پایان session. فهرست presence فقط برای کاربری برگردد که همان سند را اکنون می‌خواند؛ presence در audit history یا notification پایدار ذخیره نشود. شناسهٔ principal از سرور بیاید، نه `DocumentAwarenessMetadata`.

Audit log append-only و server-generated باشد: actor, workspace, target, action, timestamp, request/idempotency id و revision قبل/بعد. رخدادهای ACL/share/revoke، restore، resolve/moderate و پذیرش پیشنهاد ثبت شوند. body متن سند/comment و token/secret در event عمومی قرار نگیرد. خواندن log به مجوز `read_audit` و cursor محدود نیاز دارد؛ retention و export سمت سرور تعریف شود.

## suggested edits و restore

پیشنهاد تغییر، محتوای فعلی را مستقیماً عوض نکند. proposal باید target، block/relative anchor، expected document revision، delta پیشنهادی، author و status را ثبت کند. پذیرش فقط با write ACL تازه و compare-and-swap همان revision انجام شود؛ stale revision بدون تغییر داده رد شود و پذیرش، restore یا ردکردن audit event بسازد. Restore تاریخچه نیز همان write ACL + CAS و safety snapshot اتمیک را لازم دارد؛ read ACL یا Local confirmation برای Server write کافی نیست.

## شرط فعال‌سازی client

Cloud UI را فقط وقتی فعال کن که schema/migration و endpointها روی backend هدف deploy شده باشند و integration QA این حالات را پوشش دهد: دو principal همزمان، writer/comment-only/guest، share مستقیم و ارثی، revoke هنگام بازبودن سند، workspace switch، anchor پس از edit/delete block، retry/idempotency، stale revision، عدم نشت بین workspace و پاسخ هم‌شکل برای target غیرمجاز/ناموجود. تا آن زمان Local row comments فقط در دامنهٔ فعلی خود باقی می‌مانند و ویژگی‌های document comment، people mention، collaboration inbox، workspace presence و audit به‌عنوان gap گزارش می‌شوند.

## P10.02 — محافظت از داده بحث محلی
- repository به حساب و workspace نخستین نشست مقید است، پس از واکشی ancestor دوباره scope را می‌سنجد و پیش از rename فایل نیز مجوز و scope را کنترل می‌کند. این gate محلی اتمیک با تغییر ACL نیست؛ Cloud همچنان بسته است.
- حذف thread/reply با مجموعه کامل شناسه/revision پاسخ‌های وابسته که پیش از تأیید ثبت شده‌اند انجام می‌شود؛ تغییر یا اضافه‌شدن پاسخ باعث conflict بدون حذف می‌شود. حذف وابستهٔ نویسنده دیگر مجاز نیست. graph چرخه‌دار، orphan یا cross-thread رد می‌شود و فایل خراب بازنویسی نمی‌شود. retry همان create با ID/body/author/reply یکسان و revision صفر پذیرفته می‌شود.
- UI revision شروع ویرایش را نگه می‌دارد و پس از conflict draft را حفظ می‌کند؛ بحث‌ها در فهرست به‌صورت root و پاسخ‌های همان thread گروه می‌شوند. تست logic اضافه شد ولی Flutter/Dart/QA اجرا نشده‌اند. anchor و sync، API/ACL سرور و تست واقعی موبایل/RTL باز هستند؛ P10 ناقص می‌ماند.

## P10.02 — اتصال بحث Local به شناسهٔ بلوک
- ساخت thread از دکمهٔ بحث سند می‌تواند به‌صورت صریح به بلوک واحد انتخاب‌شده متصل شود؛ anchor فقط ID پایدار بلوک در سند است و reply زیر همان root می‌ماند. repository تعلق بلوک به ریشه و عضویت در children map را از DocumentDataPB می‌سنجد؛ وضعیت orphan/unavailable از هم جداست و هیچ بحثی خودکار به بلوک دیگر وصل نمی‌شود. کپی پیوند داخلی بلوک پس از بررسی دوباره مجاز است؛ پرش مستقیم/highlight و text-range CRDT هنوز پیاده نشده‌اند.
- فایل نسخه ۱ بدون anchor خوانده و حفظ می‌شود؛ با اولین anchor به schema ۲ ارتقا می‌یابد. کلاینت قدیمی نسخه ۲ را رد می‌کند تا anchor را بی‌صدا حذف نکند. نسخه ۲ پس از حذف آخرین anchor نیز حفظ می‌شود؛ rollback کلاینت قدیمی برای این فایل‌ها سازگار نیست. UI و ترجمه fa/en canonical/asset افزوده شد؛ تست serialize/reachability نوشته شد ولی Flutter/QA اجرا نشده. Cloud/sync فعال نشده‌اند.


## P10.02 — رفتن از نظر Local به بلوک سند
- `document_discussion_navigation.dart` و ثبت viewport در `editor_page.dart` به دکمهٔ «رفتن به بلوک» در `document_comments.dart` متصل شدند؛ مقصد فقط در EditorState اولیه، با شناسه یکتا و مسیر تازه، پس از واکشی مجدد بحث و بررسی Local/account/workspace/document معتبر است. در فهرست مجازی، row بالادست با لحاظ header بارگیری و بلوک واقعی با ensureVisible پیمایش می‌شود؛ selection، متن و وضعیت toggle تغییر نمی‌کند. بلوک پنهان، حذف‌شده، viewport مبهم یا پاسخ دیررس رد می‌شود. در صورت پیش‌نویس/ویرایش/پاسخ ارسال‌نشده پرش غیرفعال است؛ پس از پیمایش نیز scope و مرجع بحث پیش از بستن dialog دوباره خوانده می‌شوند.
- ترجمه‌های fa/en در assets و resources و سه تست منطقی `document_discussion_navigation_test.dart` افزوده شدند؛ چهار JSON parse شدند. Flutter SDK/checkout محلی در اتصال GitHub در دسترس نبود؛ `flutter test test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build، QA پیمایش واقعی موبایل/دسکتاپ/RTL، highlight مستقل و دسترسی اتمیک اجرا/تأیید نشده‌اند. فایل `editor_page.dart` مشترک با P03 است؛ Wiki و backend تغییر نکرده‌اند. Cloud comments/restore بسته و text-range CRDT، sync و QA بازند. قدم بعد: QA پرش/فوکوس پس از بسته‌شدن dialog، سپس anchor متن با قرارداد CRDT یا fail-closed محلی.


## P10.02 — برجسته‌سازی موقت مقصد گفت‌وگوی Local
- بعد از بسته‌شدن کامل route گفت‌وگو، همان repository مقید به account/workspace و همان EditorState دوباره بررسی می‌شوند؛ فهرست مجاز پیش و پس از پیمایش تازه خوانده می‌شود تا بازگشت focus به selection قبلی، بلوک اشتباه یا نشست منقضی باعث نشانه‌گذاری نشود. viewport تب غیرفعال (TickerMode) یا route غیرجاری رد می‌شود. بلوک با شناسه پایدار دوباره پیدا شده و outline دوثانیه‌ای با رنگ semantic theme در foreground painter همان ادیتور رسم می‌شود؛ هندسه فقط از RenderBox وابسته به همان viewport است و با حرکت/virtualization دوباره محاسبه می‌شود. هیچ selection، فرمت، schema، toggle یا دادهٔ سند تغییر نمی‌کند؛ marker تعاملی دائمی کنار همهٔ نظرات نیست.
- دکمهٔ لغو پیش‌نویس نظر اصلی اضافه شد تا pending ID پس از خطای ارسال، پرش را برای همیشه مسدود نکند؛ لغو هیچ نظر ذخیره‌شده‌ای را حذف نمی‌کند. فارسی/انگلیسی canonical و assets اضافه و چهار JSON parse شدند. تست widget هندسهٔ داخل viewport/خارج/جداشده افزوده شد؛ checkout/Flutter SDK در دسترس نبود و `flutter test test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build و QA واقعی زمان‌بندی route، keyboard، RTL، موبایل و دسکتاپ اجرا نشده‌اند. `editor_page.dart` مشترک با P03 است؛ Cloud و Wiki تغییر نکردند. گام بعد: QA پرش و highlight و قرارداد text-range پایدار؛ نظر روی بازهٔ متن، نشانگر دائمی، sync، ACL/CAS سرور و Collaboration Inbox هنوز بازند.


## P10.02 — شمارندهٔ گفت‌وگوهای باز و فیلتر بلوک
- `document_discussion_markers.dart` به blockWrapper ادیتور اصلی Local وصل شد: تعداد root باز با anchor معتبر (نه reply/resolved/orphan/unavailable)، فقط برای بلوک سطح اول نمایش داده می‌شود. کلیک با واکشی تازه، همان EditorState و repository مقید به حساب/workspace، پنل واقعی فیلترشده را باز می‌کند؛ ایجاد نظر جدید در فیلتر به همان بلوک مقید است. بازگشت به همهٔ بحث‌ها در صورت draft غیرفعال است. شمارنده پس از write موفق با سیگنال invalidation فاقد محتوا و دوره ۱۲ثانیه‌ای تازه می‌شود؛ اعلان پروفایل/workspace و view دادهٔ cache را پاک می‌کند. این ACL اتمیک نیست؛ Cloud، nested marker و متن انتخابی پوشش ندارند. نشانگر بالای بلوک در سمت انتهایی است و متن را نمی‌پوشاند. پنل در عرض >=۹۰۰ در سمت انتهایی و در موبایل وسط است؛ هنوز modal است، نه sidebar همزمان با ویرایش.
- چهار JSON ترجمه parse و دو تست شمارش در `document_discussion_markers_test.dart` اضافه شدند. Flutter SDK/checkout در اتصال GitHub در دسترس نیست؛ `flutter test test/unit_test/document_discussion_markers_test.dart test/unit_test/document_discussion_navigation_test.dart test/unit_test/document_discussion_safety_test.dart`، analyze/build و QA واقعی RTL، موبایل/desktop، virtualization و تغییر workspace اجرا نشده‌اند. فایل‌های مشترک P03: editor_page.dart؛ Wiki/backend تغییری ندارند. قدم بعد: QA marker و پنل، سپس پنل غیرmodal با lifecycle صحیح و anchor بازهٔ متن؛ P10 باز است.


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
