# قرارداد پیشنهادی درج پاسخ AI در سند موجود

مبنا: `b257e4a`، بازبینی ایستای محلی. این سند طراحی است؛ event، API، lease و تضمین‌های زیر در checkout فعلی پیاده‌سازی یا تأیید نشده‌اند. مسیر فعلی و رابط آن همچنان فعال‌اند و نباید معادل این قرارداد تلقی شوند. محدوده درج صریح پیام‌های انتخاب‌شدهٔ کاربر است؛ اجرای مستقل agent یا automation نیست.

## شاهد و مرز فعلی

- `chat_edit_document_service.dart` قفل و مجوز را در Flutter دوبار می‌خواند، اما snapshot قبل از بررسی دوم گرفته می‌شود؛ `prevId` ممکن است هنگام write کهنه شود. readback فعلی صرفاً وجود ID بلوک‌ها را در سند باز می‌سنجد و نتیجهٔ `accepted` آن موقعیت هنگام write، ذخیرهٔ پایدار یا sync را اثبات نمی‌کند.
- `editor_transaction_adapter.dart` برای متن‌ها چند `createExternalText` و سپس یک `applyAction` می‌فرستد؛ `flowy-document/src/event_handler.rs` هر handler را جداگانه قفل می‌کند. در کد بررسی‌شده عملیات مشترکی برای بررسی anchor و مجوز و ایجاد متن/بلوک وجود ندارد. خطای میانی می‌تواند وضعیت بخشی بسازد.
- `DocumentManager.open_document` نشست را با شناسهٔ سند به اشتراک می‌گذارد و `close_document` آن را از map خارج و awareness را پاک می‌کند؛ `DocumentBloc.findOpen` مالکیت همهٔ مصرف‌کنندگان را نشان نمی‌دهد. کلاینت با refcount خصوصی، snapshot یا readback نمی‌تواند close مسیر دیگر یا نوشتن هم‌زمان دستگاه دیگر را مهار کند.
- دادهٔ اشتراک ممکن است ابتدا از cache محلی خوانده شود. بررسی Flutter به‌تنهایی اثبات مجوز لحظهٔ write در Cloud نیست. race مجوز، قفل، anchor و session در نسخهٔ فعلی باز است.

## قرارداد فراخوانی پیشنهادی

نام‌های زیر مفهومی‌اند و باید پس از طراحی protobuf و مهاجرت تثبیت شوند:

1. `AcquireDocumentLease(workspace_id, document_id, client_instance_id)` یک handle غیرقابل جعل و scoped و snapshot/context برای عملیات می‌دهد. backend باید workspace و هویت را از context معتبر بررسی کند؛ شناسهٔ ارسالی client مدرک هویت نیست. snapshot حداقل `document_id`، `root_id`، revision/epoch معنادار برای مرجع تصمیم‌گیر و آخرین child ID یا sentinel صریح ریشهٔ خالی را دارد. ترتیب و revision در Cloud باید از مرجعی بیاید که تعارض چند دستگاه را واقعاً تشخیص می‌دهد؛ state vector محلی به‌تنهایی چنین قولی نیست.
2. `AppendChatContent(lease, operation_id, expected_context, content)` فقط با اقدام صریح کاربر فراخوانی می‌شود. `expected_context` شامل root، revision و last-child مورد انتظار است؛ ساختار بلوک و متن باید اعتبارسنجی، محدود و با schema نسخه‌دار منتقل شود. محتوای AI، نام ابزار، ID، permission و payload نمی‌توانند به‌تنهایی مجوز ایجاد کنند. lease قابل استفاده در workspace، سند یا نشست دیگر نیست.
3. مرجع معتبر باید هویت، عضویت و حق نوشتن فعلی، قفل، وجود سند/والد و `expected_context` را **هنگام commit** بررسی کند. بررسی Flutter یک پیش‌نمایش است. اگر هر شرط برقرار نیست، بدون ایجاد متن، بلوک، اثر فرعی یا تغییر قبلی عملیات را رد کند. قفل سطح wrapper کافی نیست مگر ثابت شود تمام writerها، تغییرات هم‌زمان و همگام‌سازی در همان مرز سازگار شرکت می‌کنند.
4. فقط پس از اعتبارسنجی، کل متن‌ها، بلوک‌ها، ترتیب اتصال و رکورد نتیجهٔ idempotency در یک مرز اتمیک و پایدار برای مرجع مربوط ثبت شوند. این نیازمند بررسی واقعی تراکنش Collab و storage است؛ بازگرداندن خطا پس از چند درخواست موجود rollback محسوب نمی‌شود. نتیجه باید IDهای درج‌شده، revision مرجع، شناسهٔ عملیات و سطح تأیید را بدون انعکاس محتوای حساس داشته باشد.

برای workspace محلی، مرجع، storage محلی معتبر همان workspace است؛ برای Cloud، قول وضعیت مرجع و مجوز چندکاربر نیازمند backend سرور است. در حالت offline اگر آن مرجع قابل تأیید نیست، `committed_authority` اعلام نشود. محصول باید به‌طور جداگانه دربارهٔ پشتیبانی صف offline تصمیم بگیرد؛ قرارداد فعلی چنین صفی فرض نمی‌کند.

## نتیجه و سیاست retry

| نتیجهٔ پیشنهادی | شرط | رفتار client |
| --- | --- | --- |
| `rejected` | مرجع به‌طور قطعی پیش از هر اثر و ثبت commit درخواست را رد کرده است؛ دلیل می‌تواند عدم مجوز، قفل، ورودی نامعتبر یا ناسازگاری نسخه باشد. | موفقیت نشان داده نشود. برای خطای مجوز/قفل بدون رفع علت تلاش مجدد نشود. |
| `conflict` | مرجع به‌طور قطعی بدون اثر اعلام کند parent، anchor یا revision مورد انتظار تغییر کرده است. | snapshot و مجوز تازه گرفته شود و کاربر محل جدید را بازبینی کند؛ عملیات جدید ID جدید دارد. بازسازی anchor و retry خاموش مجاز نیست. |
| `committed_local` | همان مرجع محلی تعهد ثبت اتمیک را داده و مرز persistence محلی قابل اثبات است. | فقط ثبت محلی گزارش شود؛ sync یا تأیید سرور ادعا نشود. |
| `committed_authority` | مرجع معتبر Cloud به‌طور قطعی commit اتمیک، مجوز و idempotency را تأیید کرده است. | فقط سطح تأیید واقعی و revision بازگشتی گزارش شود؛ همگام‌شدن همهٔ دستگاه‌ها جداگانه است. |
| `uncertain` | timeout، قطع transport، توقف، crash یا پاسخ ناقص پس از امکان ارسال؛ یا هر حالتی که backend نتواند عدم اثر را اثبات کند. | انتخاب و متن حفظ شوند؛ موفقیت و عدم اثر قطعی گزارش نشود. وضعیت همان operation ID از مرجع پرسیده شود؛ retry با ID تازه یا درج دوباره خودکار ممنوع است. |

`operation_id` باید در محدودهٔ هویت، workspace و سند یکتا باشد و backend آن را با digest نسخه‌دار درخواست bind کند. درخواست تکراری با همان ID و payload یکسان پس از بررسی حق مشاهدهٔ وضعیت، همان نتیجه را برگرداند و effect تازه نسازد؛ payload متفاوت با همان ID خطای قطعی باشد. دو درخواست هم‌زمان با یک ID نباید هر دو commit کنند. نتیجه و رکورد dedupe باید هم‌زمان با mutation پایدار شوند؛ اگر نمی‌توانند، سیستم باید `uncertain` برگرداند و هیچ exactly-once ادعایی نکند.

`GetAppendStatus(workspace_id, document_id, operation_id)` باید مجوز فعلی برای مشاهدهٔ وضعیت را بررسی کند و فقط نتایج معتبر همان مرجع را بدهد. نتیجهٔ «یافت نشد» فقط وقتی مجوز retry با همان ID می‌دهد که مرجع غیبت را برای کل بازهٔ درخواست به‌طور معتبر اثبات کند؛ cache قدیمی، قطع ارتباط، پایان retention یا نبود رکورد نامشخص است. مدت نگهداری dedupe و tombstone و رفتار crash باید پیش از انتشار مشخص و در قرارداد اعلام شود؛ پس از انقضا re-execute خودکار ممنوع است. برای بازیابی پس از restart، شناسه و fingerprint در storage مناسب نگهداری شوند؛ محتوا و secret در log ثبت نشوند و نگهداری payload فقط با نیاز روشن و محافظت مناسب انجام شود.

## قرارداد عمر نشست

- تمام مصرف‌کنندگان `DocumentService`، از جمله editor، export، notification و عملیات chat، باید از leaseهای مالکیت‌دار در همان manager استفاده کنند. دریافت و release با عملیات هم‌زمان open/close همان سند هماهنگ شوند؛ هر handle فقط یک بار release می‌شود و release تکراری بی‌اثر است.
- backend هنگام اجرای عملیات یک reference داخلی معتبر نگه دارد. release، timeout یا مرگ client نباید سند را در میانهٔ commit ببندد؛ cleanup پس از پایان عملیات و نبود lease معتبر، با بررسی نسل workspace و جداسازی awareness هر مصرف‌کننده انجام شود. سیاست crash/expiry و جلوگیری از آزادسازی lease نشست دیگر باید مشخص و آزمایش شود.
- با قطع اتصال نتیجهٔ عملیات می‌تواند همچنان `uncertain` باشد؛ release به معنی rollback نیست. نگه‌داشتن نامحدود سند یا بستن آن صرفاً بر اساس نبود `DocumentBloc` جایگزین lease نیست.

## ترتیب اجرا و گیت‌ها

1. قرارداد storage و authority، scope مجوز/قفل و شرط revision را برای Local و Cloud مشخص کنید؛ پایداری و امکان تراکنش مشترک متن/بلوک/dedupe را قبل از انتخاب API اثبات کنید.
2. lifecycle همهٔ callerهای open/close را ممیزی و lease سازگار با لغو، crash، هم‌زمانی و نسخه‌های قدیمی طراحی و migrate کنید. هیچ مسیر مستقلی نباید بدون مالکیت session مشترک را ببندد.
3. backend و adapter را با پاسخ‌های تفکیک‌شده و status query بسازید؛ سپس client را با حفظ انتخاب، نمایش conflict/uncertain و کلید idempotency یکپارچه کنید. تا تأیید قرارداد، رفتار فعلی به‌عنوان قابلیت کامل یا دارای تضمین اتمی معرفی نشود؛ تصمیم محصول دربارهٔ فعال‌ماندن مسیر فعلی مستقل و باز است.
4. پس از مرحلهٔ کدنویسی، تست‌های race دو writer و چند device، حذف/جابجایی anchor، تغییر permission/lock هنگام commit، empty root، شکست هر گام متن/بلوک، timeout بعد از commit، retry هم‌زمان و payload متفاوت، restart و انقضای dedupe، close/release موازی، و rollback/persistence لازم‌اند. سپس QA Flutter desktop/mobile، فارسی/انگلیسی و Cloud/self-host و log redaction انجام شود. هیچ‌یک در این بررسی اجرا نشده است.

## ممیزی API و مالکیت implementation — مبنای `80dfcbe`

این بخش بررسی کد است؛ نام‌های API پیشنهادی زیر endpoint موجود نیستند. هیچ کد UI یا مسیر retry در این مرحله تغییر نکرده است.

### آنچه واقعاً وجود دارد

- `flowy-document/src/event_map.rs` فقط `OpenDocument`، `CloseDocument`، `GetDocumentData`، `ApplyAction`، `CreateText` و سایر eventهای عمومی سند را ثبت می‌کند. در فهرست event و payloadهای `entities.rs`، عملیات append شرطی، وضعیت operation ID یا lease مالکیت‌دار پیدا نشد. `ApplyActionPayloadPB` فقط document ID و actions دارد، نه شرط revision/anchor یا کلید idempotency.
- `DocumentCloudService` در `flowy-document-pub/src/cloud.rs` خواندن state/data/snapshot و ایجاد collab دارد؛ عملیات conditional append و query نتیجه را تعریف نمی‌کند. دایرکتوری deployment بررسی‌شده منبع اجرای این API را نشان نداد؛ دربارهٔ قابلیت سرویس مستقر یا پروتکل خارجی ادعایی نمی‌شود.
- وابستگی دقیق `collab-document` در `Cargo.lock`، revision `4dfccefb9e4fd35240107b93fb4b5966295b452e` است. در [منبع همان revision](https://github.com/AppFlowy-IO/AppFlowy-Collab/blob/4dfccefb9e4fd35240107b93fb4b5966295b452e/collab-document/src/document.rs)، `apply_action` چند action از جمله `InsertText` و `Insert` را در یک `transact_mut` پردازش می‌کند؛ بنابراین وجود action متنی در مدل باید در طراحی دوباره استفاده/ارزیابی شود، نه اینکه نبود آن ادعا شود. با این حال حلقه می‌تواند پس از اعمال یک action با `result?` خارج شود و این API در محل بررسی‌شده rollback، شرط anchor یا idempotency و مجوز ارائه نمی‌کند. اتمی‌بودن همراه با rollback و persistence از صرف یک transaction mutable اثبات نمی‌شود.
- همان منبع در `insert_block_to_parent` وقتی `prev_id` در children پیدا نشود index را صفر می‌گیرد؛ پس anchor حذف‌شده الزاماً conflict ایجاد نمی‌کند. علاوه بر آن، `handle_apply_text_delta_action` و `apply_text_delta` خطای decode delta را به مقدار پیش‌فرض خالی تبدیل می‌کنند. preflight سخت‌گیرانه، شرط داخل همان مرز mutation و خطای قطعی پیش از اثر لازم است؛ ساختن فهرست action در Flutter این تضمین را ایجاد نمی‌کند.
- `DocumentUserService` در `flowy-document/src/manager.rs` فقط شناسهٔ کاربر/دستگاه/workspace و DB می‌دهد؛ `flowy-core/src/deps_resolve/document_deps.rs` آن را به session وصل می‌کند. این trait مجوز لحظهٔ commit یا بررسی قفل سند ندارد. `GetSharedUsers` در `flowy-folder/src/manager.rs` ابتدا دادهٔ محلی را بازمی‌گرداند و به‌روزرسانی Cloud را جداگانه شروع می‌کند؛ پاسخ cache مرجع مجوز فعلی Cloud نیست.
- `DocumentManager.documents` و `removing_documents` mapهای اشتراکی‌اند؛ `open_document` مالکیت برنمی‌گرداند، `close_document` نشست مشترک را جابه‌جا و awareness را پاک می‌کند و `FolderEventCloseView` نیز از طریق `flowy-core/.../folder_deps_doc_impl.rs` به همین close می‌رسد. فراخوان‌های editor، chat، export و notification همگی باید در طرح lease حساب شوند؛ اضافه‌کردن refcount فقط به chat کافی نیست.
- `CollabPersistenceImpl.save_collab_to_disk` خطای ارتقای weak DB و commit را برمی‌گرداند؛ `AppFlowyCollabBuilder.write_collab_to_disk` پیش‌تر وقتی weak DB از بین رفته بود بعد از log مقدار `Ok` می‌داد. این بسته helper دوم را طوری اصلاح می‌کند که آن حالت `Err` برگرداند. **دو فراخوان فعلی در `create_document` و `create_folder` همچنان خطا را log و ادامه می‌دهند** و مسیر append کنونی این helper را به‌عنوان تأیید commit فراخوانی نمی‌کند؛ پس این اصلاح تأیید persistence برای append یا تغییر تضمین آن نیست. اتمیک‌بودن رکورد operation با وضعیت Collab و rollback هنوز اثبات نشده است.

### سطح API لازم و مالک هر لایه

| مالک | سطح پیشنهادی و مسئولیت |
| --- | --- |
| `AppFlowy-Collab/collab-document` در revision آینده | primitive نسخه‌دار که در مرز یک mutation واقعی، ساختار و delta را بدون fallback خاموش validate کند، root/revision/last-child را شرط بگیرد و همهٔ متن‌ها و بلوک‌ها را با نتیجهٔ conflict بدون اثر اعمال کند. باید رفتار خطا/rollback و تغییرات remote را با تست اثبات کند؛ `ApplyAction` کنونی تعهد کافی نمی‌دهد. |
| `flowy-document` (`entities.rs`, `event_map.rs`, `event_handler.rs`, `manager.rs`) | protobuf و handler برای `AcquireDocumentLease`، `AppendChatContent`، `GetAppendStatus` و `ReleaseDocumentLease` با handle scoped، operation ID و digest و پاسخ‌های `rejected`/`conflict`/`committed_local`/`committed_authority`/`uncertain`. handler نباید از ID ارسالی client به‌عنوان احراز هویت استفاده کند. نام و شمارهٔ event هنوز رزرو نشده‌اند. |
| `flowy-core` و `flowy-folder` | اتصال مرجع هویت، workspace، مجوز نوشتن و قفل به handler سند، با تضمین بررسی معتبر هنگام commit. `DocumentUserService` کنونی API این تعهد را ندارد و دادهٔ اشتراک cacheشده جای مجوز فعلی Cloud نیست. |
| `collab-integrate` و storage | commit قابل بازیابیِ هم‌زمان داده و رکورد dedupe/tombstone برای scope مناسب؛ مشخص‌کردن مرز storage محلی و قطعیت خطا و عدم گزارش persistence با weak DB ازبین‌رفته. باید سازگاری تراکنش Collab و KV/SQLite و recovery پیش از وعدهٔ exactly-once بررسی شود. |
| `flowy-core`، folder close و همهٔ مصرف‌کنندگان سند | یک lifecycle هماهنگ برای acquire/release، open/close هم‌زمان، operation در حال اجرا، قطع client و تغییر workspace. سازگاری فراخوان‌های قدیمی باید پیش از تغییر رفتار close مشخص شود؛ lease صرفاً Flutter یا `findOpen` کافی نیست. |
| سرویس Cloud و `DocumentCloudService` | یک قابلیت نسخه‌دار سروری برای append شرطی و استعلام نتیجه با کنترل مجوز و dedupe در مرجع مشترک چند دستگاه. adapter/قابلیت‌سنجی باید پس از مشخص‌شدن API واقعی افزوده شود؛ این checkout وجود یا عدم وجود endpoint در سرویس مستقر را اثبات نمی‌کند. |
| Flutter chat | پس از قرارداد معتبر، حفظ همان operation ID و digest و وضعیت تا دریافت نتیجهٔ قطعی، عدم retry خودکار با ID تازه، و تفکیک local/authority/uncertain. مسیر و UI فعلی این بسته تغییر نکرده‌اند. |

تا اجرای این لایه‌ها، `accepted` کنونی صرفاً همان معنی محدود کد فعلی را دارد و اثبات محل در لحظهٔ write، مجوز Cloud هنگام commit، persistence یا sync نیست. timeout و خطای پس از شروع درخواست باید نامشخص باقی بماند؛ تکرار خودکار با operation ID تازه ممنوع است. گیت‌های تست هم‌زمانی، failpoint و بازیابی در بخش قبل همچنان بازند؛ در این بررسی تست یا build اجرا نشده است.
