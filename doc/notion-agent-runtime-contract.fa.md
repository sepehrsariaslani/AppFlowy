# قرارداد و وضعیت اجرای محلی Agent، OpenAI API و MCP

تاریخ: ۲ دسامبر ۲۰۲۶ — مبنای کد: `7f4d0d1` روی شاخهٔ مستقل `codex/p11-agents-siwc-7f4d0d1`.

## آنچه اکنون در کلاینت پیاده شده است

- از منوی `/` سند، پنجرهٔ Agent در desktop و mobile باز می‌شود؛ کاربر می‌تواند چند تعریف شامل نام، دستور ثابت، شناسهٔ مدل و تنظیم یک سرور MCP بسازد. تعریف‌ها فقط در تنظیمات محلی این دستگاه و بر اساس workspace نگه‌داری می‌شوند؛ در سند، Cloud یا حساب دیگر همگام نمی‌شوند.
- اجرا یک درخواست مستقیم HTTPS به `POST https://api.openai.com/v1/responses` می‌فرستد. کاربر کلید OpenAI API خودش را برای همان پنجره وارد می‌کند. کلید و توکن MCP به `SharedPreferences`، log، تعریف Agent یا درخواست AppFlowy Cloud نوشته نمی‌شوند و با بسته‌شدن پنجره از controller پاک می‌شوند؛ OS credential vault برای نگه‌داری پایدار در این تغییر افزوده نشده، بنابراین کلید باید در هر اجرای تازه دوباره وارد شود. نسخهٔ وب عمداً اجرا را غیرفعال می‌کند.
- مدل، prompt و دستور عامل همواره برای OpenAI ارسال می‌شوند. متن سند فقط با انتخاب صریح کاربر افزوده می‌شود، پس از lookup مجوز خواندن همان صفحه، فقط از سند باز جاری استخراج می‌شود و سقف ۳۰٬۰۰۰ نویسه دارد. فایل‌ها، صفحات پیوندشده و workspace به‌طور خودکار وارد prompt نمی‌شوند.
- MCP فقط به URL عمومی HTTPS با نام سرور و allowlist صریح نام ابزار وصل می‌شود؛ URL دارای userinfo، query، fragment، IP literal، localhost یا پورت غیر ۴۴۳ پذیرفته نمی‌شود. مجوز همهٔ ابزارها `require_approval: always` است؛ پیش از نمایش تأیید، label سرور و نام ابزار پاسخ API دوباره با server/allowlist پیکربندی‌شده مقایسه می‌شوند و مورد نامنطبق بدون تأیید رد می‌شود. نام و آرگومان هر فراخوانی در prompt تأیید جداگانه نمایش داده می‌شود. توکن OAuth خام از ورودی رمزدار گرفته و در فیلد `authorization` به Responses API داده می‌شود؛ کلاینت آن را ذخیره نمی‌کند. برای ادامهٔ چرخهٔ تأیید از `previous_response_id` استفاده و همان ابزار/توکن دوباره فرستاده می‌شود.
- برای ادامهٔ MCP، `store: true` در Responses API استفاده می‌شود. UI پیش از اجرا دربارهٔ ارسال prompt، وضعیت ذخیره‌شدهٔ Response و مصرف API جداگانه از ChatGPT به کاربر اطلاع می‌دهد.
- پس از پاسخ کامل، پیش‌نمایش نمایش داده می‌شود؛ درج در سند فقط با کلیک جداگانه انجام می‌شود و مسیر موجود `ChatEditDocumentService.addMessagesToPage` مجوز/قفل را دوباره بررسی می‌کند. «accepted» فقط یعنی ویرایشگر شناسهٔ بلوک‌ها را در سند باز خواند؛ ذخیرهٔ پایدار، sync یا atomic append اثبات نمی‌شود. پس از نتیجهٔ نامشخص، UI از retry خودکار جلوگیری می‌کند و پیش از اجرای تازه به بررسی سند و مصرف API هشدار می‌دهد.
- timeout، خطای شبکه پس از آغاز درخواست و پاسخ ۵xx «نامشخص» هستند و همان درخواست تکرار نمی‌شود. خطای صریح ۴xx ردشده نمایش داده می‌شود. شناسهٔ `X-Client-Request-Id` فقط برای عیب‌یابی است، تضمین idempotency نیست.

## چرخهٔ اجرا و تاریخچهٔ محلی — ۲ دسامبر ۲۰۲۶

- دکمهٔ لغو، `http.Client` درخواست فعال را می‌بندد. اگر لغو پیش از ارسال هر درخواست باشد، اجرا لغوشده است؛ اگر دست‌کم یک درخواست آغاز شده باشد، پاسخ نهایی نامشخص ثبت می‌شود، زیرا ممکن است سرویس درخواست/هزینه/اثر ابزار را دریافت کرده باشد. برای این حالت retry خودکار یا query نتیجه وجود ندارد و UI تا بازبینی کاربر اجرای تازه را مسدود می‌کند. پنجرهٔ تأیید MCP هم مسیر «لغو اجرا» دارد.
- تاریخچه با کلید workspace در تنظیمات محلی همین دستگاه نگه‌داری می‌شود: حداکثر ۱۰۰ اجرا برای workspace و ۲۰ اجرا برای هر agent. دادهٔ پایدار به نسخهٔ قالب، شناسهٔ عملیات، شناسهٔ عامل، وضعیت، زمان، پاسخ و نشانگر کوتاه‌شدن پاسخ محدود شده است؛ نام عامل و کد HTTP نوشته نمی‌شوند. رکوردهای قدیمی v1 با فیلدهای اضافی همچنان خوانده می‌شوند و آن فیلدها در نخستین append/delete موفق کنار گذاشته می‌شوند. پاسخ حداکثر ۲۰٬۰۰۰ نویسه نگه داشته می‌شود و پیش‌نمایش به صفحه‌های ۵٬۰۰۰ نویسه‌ای تقسیم شده است؛ خروجی کوتاه‌شده کامل نیست و درج آن غیرفعال است. task، متن سند، دستور عامل، API key، MCP authorization، آرگومان ابزار و payload خام Response ذخیره نمی‌شوند؛ متن دقیق task/دستور/سند و رخدادهای دقیق credential از پاسخ پیش از ذخیره جایگزین می‌شوند. پاسخ ممکن است اطلاعات حساس دیگری داشته باشد و محلی می‌ماند.
- رابط حذف یک اجرای انتخاب‌شده یا همهٔ اجراهای عامل انتخاب‌شده را با تأیید جداگانه فراهم می‌کند؛ حذف در همان workspace و با زوج شناسهٔ agent/operation محدود می‌شود. نام عامل از تعریف محلی فعلی خوانده می‌شود و در رکورد اجرا نوشته نمی‌شود. ورودی قبلی فقط تا وقتی dialog باز است در حافظه می‌ماند؛ پس از بستن، task ذخیره نشده و کاربر باید درخواست تازه وارد کند.
- «آماده‌سازی اجرای تازه» هرگز درخواست API را خودکار نمی‌فرستد: اگر task هنوز در حافظهٔ همان dialog باشد آن را موقت بازیابی می‌کند؛ در غیر این صورت ورودی قبلی پاک می‌شود و کاربر باید متن تازه وارد کند. برای هر آماده‌سازی، تأیید ارسال داده دوباره لازم است و توکن MCP باید دوباره وارد شود. هر اجرا درخواست تازه و بالقوه مشمول هزینه است.
- اگر ذخیرهٔ تاریخچه خراب/ناموفق باشد، متن درخواست یا secret جایگزین آن نمی‌شود؛ رابط خطای history را نشان می‌دهد. history فقط log محلی اجراهای دستی است و به Cloud یا دستگاه‌های دیگر sync نمی‌شود؛ API تاریخچهٔ server-side، trigger، صف پایدار، اجرای پس‌زمینه، زمان‌بندی، retry policy یا اشتراک‌گذاری عامل وجود ندارد.

## P13.03 — ویرایش AI بازبینی‌شده در سند، فقط client-side

- از toolbar دسکتاپ، toolbar متن موبایل یا منوی `/` در desktop/mobile، action روی انتخاب متن یا محل مکان‌نمای صریح باز می‌شود. انتخاب باید شامل بلوک‌های متنی هم‌والد و پیوسته باشد؛ حداکثر ۶۴ بلوک و ۲۵۶ بخش متن قالب‌بندی‌شده پذیرفته می‌شود. جدول، بلوک تودرتو، ساختار غیرمتنی، newline درون بلوک و attribute قالب‌بندی پشتیبانی‌نشده پیش از ارسال fail-closed رد می‌شوند.
- snapshot فقط در حافظه است و selection/anchor، ID و مسیر به‌ترتیب هر بلوک، نوع، attributeهای بلوک و Delta کامل را نگه می‌دارد. درست پیش از ارسال و دوباره درست پیش از apply، مجوز write، workspace جاری، قفل، selection/anchor و هویت/مسیر/محتوا/قالب‌بندی هر بلوک بررسی می‌شود؛ تغییر یا جابه‌جایی هدف هیچ writeی انجام نمی‌دهد.
- درخواست و دستور عامل برای OpenAI می‌روند. برای selection، فقط متن دقیق انتخاب و label قالب‌بندی هر run فرستاده می‌شود؛ مقدار لینک یا attribute خام ارسال نمی‌شود. checkbox زمینه فقط متن کامل همان بلوک‌های انتخاب‌شده را می‌افزاید و هرگز بلوک مجاور را نمی‌خواند. در cursor بدون opt-in متن سند فرستاده نمی‌شود؛ با opt-in فقط همان بلوک cursor خوانده می‌شود. سقف payload زمینه ۳۰٬۰۰۰ نویسه است. remote MCP و tool call در این flow غیرفعال‌اند.
- در selection تک-run پاسخ متن ساده است؛ selection چندبلوکی یا چند-run پاسخ JSON با همان تعداد و ترتیب بلوک‌ها و runها می‌خواهد. ساختار ناهماهنگ یا متن چندخطی رد می‌شود. preview پیش/پس، ترتیب بلوک‌ها و ظاهر اصلی قالب‌بندی/پیوند را نشان می‌دهد. Apply با یک `Transaction` ویرایشگر، فقط محدوده‌های منتخب هر بلوک را جایگزین می‌کند و attributeهای اصلی هر run شامل لینک را نگه می‌دارد؛ cursor با `insertText` درج می‌شود. یک بار `EditorState.apply` انجام می‌شود و واگرد عادی editor فعال است.
- این مسیر `LocalAgentRunHistoryStore` را صدا نمی‌زند: task، متن سند، API key، response و URLهای پیوند در history/log این flow ذخیره یا برای ساختار پاسخ به مدل فرستاده نمی‌شوند. کلید controller موقت است و با بستن پنجره پاک می‌شود. لغو درخواست پس از ارسال ممکن است نامشخص باشد؛ retry خودکار وجود ندارد و خطای apply نیازمند بررسی سند است.
- این flow دستی، BYOK و client-side است. وب، scheduling/trigger، shared Agent/history، secret vault پایدار، API atomicity، server ACL تازه و تضمین persistence/sync در این slice نیستند. QA provider/UI، تست، analyze و build اجرا نشده‌اند؛ پوشش telemetry/log خارج از این مسیر نیز ممیزی کامل نشده است.
- فایل‌ها: `frontend/appflowy_flutter/lib/plugins/ai_chat/application/local_agent_edit_target.dart`, `local_agent_runtime.dart`, `presentation/local_agent_edit_dialog.dart`, `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/ai/local_agent_edit_toolbar_item.dart` و slash item/builder؛ رشته‌های جدید `agentEdit` در fa/en.

## مرزهای مهم و کار باز

- این مسیر Agent دستی و تک‌درخواست است؛ لغو HTTP، تاریخچهٔ محلی محدود و حذف اجراهای محلی افزوده شده‌اند. زمان‌بندی، trigger دیتابیس/workspace، اجرای پس‌زمینه، صف پایدار، retry policy، history مشترک/Cloud، sharing، version history، handoff/orchestration، multi-agent، template/library واقعی و opt-in سطح workspace پیاده نشده‌اند. تعریف Agent صفحهٔ کتابخانه را به موتور اجرا تبدیل نمی‌کند.
- ورود با حساب ChatGPT در این runner وجود ندارد؛ کاربر کلید API سازمان خودش را وارد می‌کند. صورتحساب ChatGPT و API جداست؛ برخی طرح‌های واجد شرایط ممکن است اعتبار API داشته باشند، اما اعتبار را باید جداگانه به سازمان API پیوند/فعال کرد. کلید یا طرح ChatGPT به‌تنهایی این درخواست‌ها را مجاز نمی‌کند.
- پیاده‌سازی فعلی فقط remote MCP سازگار با HTTP/SSE یا Streamable HTTP از طریق Responses API را هدف می‌گیرد؛ MCP محلی stdio، Secure MCP Tunnel، OAuth login/refresh/revoke اتصال‌ها و secret store پایدار نداریم. API/مدل باید از MCP پشتیبانی کند؛ فهرست مدل‌ها از حساب کاربر واکشی یا پیش‌اعتبارسنجی نمی‌شود.
- بررسی URL در کلاینت، DNS rebinding، redirectهای داخلی، محتوا/داده‌ای که MCP server از مدل می‌گیرد، مجوزهای درون سرویس MCP، revoke توکن یا اعمال ACL آن سرویس را تضمین نمی‌کند. سرور باید مورد اعتماد کاربر باشد. برای URLهای redirect و private-network/SSRF باید راهکار و ضمانت رسمی سمت OpenAI connector و آزمون زنده بررسی شود؛ این checkout کنترل redirect سرور OpenAI را ندارد.
- دسترسی خواندن سند قبل از ارسال محتوا بررسی می‌شود؛ درج پاسخ از check فعلی view/lock/access عبور می‌کند، اما append امن در برابر تغییر هم‌زمان چندکلاینت، idempotency و lease/ownership سند همچنان به API اتمیک و backend نیاز دارد. نتیجهٔ `accepted` وضعیت sync سرور را گزارش نمی‌کند. وضعیت append و قرارداد لازم در [قرارداد append AI](notion-ai-append-contract.fa.md) باز است.
- اجرای واقعی API، tool approval، پلتفرم‌های مختلف، dark/light، focus و RTL/LTR در این کار انجام نشد. هیچ تست، analyze یا build اجرا نشده است؛ بررسی diff/JSON و QA در گیت بعدی برنامه انجام می‌شود.

## مسیرهای پیاده‌سازی

- Runner و Responses/MCP runtime: `frontend/appflowy_flutter/lib/plugins/ai_chat/application/local_agent_runtime.dart`
- UI و درج بازبینی‌شده: `frontend/appflowy_flutter/lib/plugins/ai_chat/presentation/local_agent_runner_dialog.dart`
- ورودی desktop/mobile: `frontend/appflowy_flutter/lib/plugins/document/presentation/editor_plugins/slash_menu/slash_menu_items/local_agent_item.dart` و `slash_menu_items_builder.dart`
- ترجمه: `frontend/appflowy_flutter/assets/translations/fa.json` و `en-US.json`

## منابع رسمی

- [Responses API: remote MCP، allowlist، approval و authorization](https://developers.openai.com/api/docs/guides/tools-connectors-mcp)
- [OpenAI API: ساخت Response](https://developers.openai.com/api/reference/resources/responses/methods/create)
- [مدل پیشنهادی فعلی و شناسهٔ GPT-6.2 Astra](https://developers.openai.com/api/docs/guides/latest-model)
- [تفکیک صورت‌حساب ChatGPT و API](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)
- [اعتبار API برای بعضی اشتراک‌ها و نحوهٔ فعال‌سازی مستقل](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions)

### ۳ دسامبر ۲۰۲۶ — P13: ایمنی ویرایش و approval
- شاخه `codex/notion-ai-agents`: رضایت ارسال در ویرایش انتخاب بعد از تغییر عامل/درخواست/زمینه و شروع هر درخواست تازه باطل می‌شود. workspace پس از lookup مجوز دوباره بررسی می‌شود؛ در نتیجه نامشخص apply، preview باطل و apply مجدد همان preview مسدود می‌شود. approval MCP نامعتبر، تکراری یا بدون MCP فعال رد می‌شود. تست parser افزوده شد؛ تست، analyze، build و اجرای واقعی provider/Cloud انجام نشدند. atomicity، ACL سروری و persistence بازند. گام بعد: سخت‌گیری runner، تاریخچه و QA.

### ۳ دسامبر ۲۰۲۶ — P13: رضایت runner و تاریخچهٔ opt-in
- `local_agent_runner_dialog.dart`: رضایت ارسال پس از تغییر ورودی/عامل/زمینه و شروع هر اجرا باطل می‌شود. workspace و اعتبار سند قبل/بعد از تأیید MCP و قبل از درج پاسخ بازخوانی می‌شوند؛ بازکردن خروجی تاریخچه هنگام اجرا/نتیجه نامشخص مسدود است. بعد از تأیید نتیجه نامشخص درج، همان preview پاک می‌شود. ذخیره متن پاسخ هر اجرای runner پیش‌فرض خاموش و نیازمند opt-in است؛ رکورد قدیمی حفظ می‌شود، خروجی تازه redacted یا کوتاه‌شده قابل درج نیست. دو کلید fa/en اضافه و JSON parse شد. این کنترل‌ها client-side هستند؛ ACL سروری، atomicity، persistence، redaction کامل، اجرای provider و QA هنوز بازند. تست Flutter، analyze و build اجرا نشدند. گام بعد: QA مجوز/undo/عدم ارسال داده و MCP، سپس autofill با preview و بررسی revision.

### ۳ دسامبر ۲۰۲۶ — P13: کتابخانهٔ قالب محلی عامل
- Runner دارای انتخاب چهار قالب عملی خلاصه، ویرایش، ترجمه و اقدام‌هاست؛ انتخاب، فرم جدید ذخیره‌نشده با دستور ترجمه‌شده ایجاد می‌کند، نه اجرا. مدل فعلی باید بازبینی شود؛ کلید، task، scope سند، توکن، ابزارها، رضایت و history کپی نمی‌شوند. ذخیره با LocalAgentDefinitionStore موجود، شناسهٔ تازه و اجرای دستی بعدی انجام می‌شود. قالب‌های اشتراکی/Cloud، واردسازی خارجی و versioning باز هستند. JSON fa/en parse شد؛ تست، analyze، build و اجرای واقعی انجام نشدند. گام بعد: Autofill محدود و بازبینی‌شده.

### ۳ دسامبر ۲۰۲۶ — P13.03: تکمیل دستی یک سلول متنی
- مسیر جدید `local_ai_autofill_dialog.dart` در row detail دسکتاپ/موبایل روی ویژگی RichText غیرprimary و غیرمحاسباتی خالی، فقط LocalW و non-web فعال است. کاربر یک property متنی از همان ردیف را انتخاب می‌کند؛ متن دقیق منبع (حداکثر ۱۰٬۰۰۰ نویسه)، درخواست (۲۰۰۰) و دستور ثابت فقط با رضایت به Responses API و کلید موقت ارسال می‌شود. هیچ MCP یا history در این مسیر نیست. preview تا ۴۰۰۰ نویسه؛ قبل از ارسال/اعمال، workspace/مجوز/قفل/هویت فیلد/وجود ردیف و مقدار منبع/مقصد بررسی می‌شوند؛ write از API موجود سلول و readback انجام می‌شود. restore تا بازبودن dialog و در صورت تطبیق مقدار جدید ممکن است؛ نتیجه نامشخص retry خودکار ندارد. CAS/atomicity/persistence تضمین نشده؛ Cloud/Web، تنظیم property autofill پایدار، trigger و اجرای گروهی غایب‌اند. JSON fa/en parse شد؛ تست، analyze، build، provider و QA اجرا نشدند.

- P13.03 follow-up: callback اعتبار target اکنون هویت controller و view و cell را ثابت نگه می‌دارد؛ تغییر widget هدف عملیات را متوقف می‌کند. نبود منبع واجد شرایط و ورودی ناقص پیام ترجمه‌شده دارد؛ پس از خواندن منبع/مقصد، permission/lock/field دوباره بررسی و مقصد بازخوانی می‌شود. CAS همچنان موجود نیست؛ این فقط سخت‌گیری client-side است. تست/build/runtime اجرا نشده‌اند.
