# فهرست شکاف قابلیت‌های Notion و AppFlowy

تاریخ ممیزی: ۲۶ نوامبر ۲۰۲۶
مبنای کد: `upstream/main` در commit `8fcee27`، به‌علاوهٔ تغییرهای شخصی ثبت‌شده روی `main`.

این فهرست قابلیت‌های کاربرمحور Notion را بر اساس ماژول گروه‌بندی می‌کند. فهرست رسمی Notion اکنون ۳۲۶ ورودی ریز دارد؛ بعضی ورودی‌ها تنظیمات طرح تجاری، جزئیات رابط یا کنترل‌های مدیریتی‌اند. این register آن‌ها را به قابلیت‌های قابل‌ساخت در محصول دسته‌بندی می‌کند و بین «محصول رسمی AppFlowy» و «کد موجود در این checkout» فرق می‌گذارد.

## وضعیت‌ها

- **موجود در کد پایه:** در checkout بررسی شد.
- **اضافه‌شده به شاخهٔ شخصی:** در commitهای شخصی همین مخزن پیاده شده است.
- **غایب از کد پایه:** در مدل یا مسیر اجرای همین checkout پشتیبانی نمی‌شود.
- **ناقص/نیازمند ممیزی:** بخشی از جریان وجود دارد یا نبود کامل آن هنوز با بررسی کد اثبات نشده است.
- **قابلیت محصول رسمی با کد مفقود:** در اطلاعیهٔ رسمی AppFlowy منتشر شده، اما پیاده‌سازی متناظر در checkout متن‌باز حاضر نیست؛ باید API، cloud و client با هم بررسی یا backport شوند.

## ۱. سند، دانش و همکاری

| قابلیت | وضعیت در شاخهٔ شخصی | جزئیات |
|---|---|---|
| سند بلوکی، قالب‌بندی متن، بلوک‌های پایه، زیرصفحه و ساختار سلسله‌مراتبی | موجود در کد پایه | پایهٔ اصلی editor و page tree در AppFlowy است. |
| ذکر و پیوند صفحه، ویرایش هم‌زمان، حضور همکاران و نظرها | موجود در کد پایه | پیوند صفحه و نظر inline در checkout وجود دارد. |
| جست‌وجوی صفحه و نمای اخیرها | موجود در کد پایه | جست‌وجوی داخلی و فهرست صفحه‌های اخیر در برنامه وجود دارد. |
| وضعیت Verified و مشخصات بازبینی | اضافه‌شده به شاخهٔ شخصی | با ثبت‌کننده و زمان؛ کنترل صفحهٔ قفل‌شده و دسترسی را رعایت می‌کند. |
| Backlinks: فهرست صفحه‌هایی که به صفحهٔ فعلی پیوند دارند | اضافه‌شده به شاخهٔ شخصی، نسخهٔ اولیه | پنل بسته در سربرگ، هنگام بازشدن سندهای Document قابل دسترس را بر اساس شناسهٔ mention اسکن می‌کند و به صفحهٔ ارجاع‌دهنده می‌رود. شاخص پایدار backend ندارد، پس در workspaceهای بزرگ ممکن است کند باشد؛ صفحه‌های غیرقابل‌خواندن هم به‌عنوان نتیجهٔ احتمالی ناقص گزارش می‌شوند. |
| Synced blocks: یک محتوای مشترک در چند سند | غایب از کد پایه | مدل بلوک مشترک و همگام‌سازی ویرایش میان سندها در مسیرهای بررسی‌شده پیدا نشد. |
| Suggested edits و تاریخچه/بازیابی نسخهٔ سند | ناقص/نیازمند ممیزی | نظرها و undo جایگزین پیشنهاد تغییر چندکاربره یا version history قابل‌بازیابی نیستند. |
| اعلان منقضی‌شدن محتوای تأییدشده و مسئول بازبینی | ناقص | نشان Verified اضافه شده؛ سیاست انقضا، یادآوری و اعلان هنوز نیست. |

## ۲. دیتابیس، فرم و گردش‌کار

### آنچه مدل همین checkout پشتیبانی می‌کند

- layoutهای دیتابیس در `frontend/rust-lib/flowy-database2/src/entities/setting_entities.rs` فقط `Grid`، `Board` و `Calendar` هستند.
- `ViewLayoutPB` برنامه در `frontend/appflowy_flutter/packages/appflowy_backend/lib/protobuf/flowy-folder/view.pbenum.dart` شامل Document، Grid، Board، Calendar و Chat است؛ Form، Timeline، Gallery، List، Feed، Chart و Map در این enum نیستند.
- `FieldType` در `frontend/rust-lib/flowy-database2/src/entities/field_entities.rs` انواع متنی، عددی، تاریخ، انتخاب، چک‌باکس، URL، Checklist، زمان‌های خودکار، Relation، Summary، Translate، Time و Media را دارد. در این enum نوع Formula یا Rollup وجود ندارد. Summary در مسیر `SummaryRowBloc` خلاصه‌سازی AI است و به معنی Rollup نیست.

| قابلیت | وضعیت در شاخهٔ شخصی | جزئیات |
|---|---|---|
| Grid، Board و Calendar با فیلتر، sort، group و relation | موجود در کد پایه | هر view دادهٔ دیتابیس AppFlowy را مصرف می‌کند. |
| فیلدهای پایه و محاسبات footer | موجود در کد پایه | محاسبات footer با فیلد Formula فرق دارد. |
| Form داخلی متصل به دیتابیس | اضافه‌شده به شاخهٔ شخصی | تنظیم فیلدهای قابل‌نمایش و اجباری‌بودن؛ پاسخ به شکل ردیف واقعی ذخیره می‌شود. |
| Conditional questions | اضافه‌شده به شاخهٔ شخصی | شرط نمایش بر اساس Single Select یا Checkbox؛ فقط سؤال‌های قابل‌نمایش اعتبارسنجی و ذخیره می‌شوند. |
| قالب‌های ردیف دیتابیس با مقادیر پیش‌فرض | اضافه‌شده به شاخهٔ شخصی | ساخت/ویرایش/حذف قالب و ساخت ردیف از روی آن در Grid، Board، Calendar و موبایل؛ برای متن، عدد، تاریخ، انتخاب تکی/چندگانه، چک‌باکس و URL. قالب‌ها در فرادادهٔ view ذخیره می‌شوند. |
| محتوای صفحهٔ قالب و قالب تکرارشونده با زمان‌بندی | غایب از پیاده‌سازی شخصی فعلی | قالب فعلی فقط مقدار propertyهای ردیف را اعمال می‌کند؛ بدنهٔ صفحه، بلوک‌های آماده، recurrence و زمان‌بندی ندارد. انتخاب‌گر تاریخ قالب هم در این مرحله Gregorian است. |
| فرم عمومی با لینک، پاسخ بدون حساب، anonymity و هویت پاسخ‌دهنده | قابلیت محصول رسمی با کد مفقود | اطلاعیهٔ رسمی AppFlowy برای نسخهٔ 0.14.3 این موارد را اعلام می‌کند؛ پیاده‌سازی متن‌باز متناظر در checkout حاضر پیدا نشد. فرم شخصی فعلی عمومی نیست. |
| پاسخ فایل/تصویر، پیام و branding فرم، و automation پس از پاسخ | ناقص/غایب | فرم داخلی فعلی سؤال‌های Text، Number، Date، Select، Checkbox و URL را پوشش می‌دهد. |
| Timeline، Gallery، List، Feed، Chart، Dashboard، Map و Multi-source database | غایب از مدل view این checkout | برای افزودن این نماها فقط widget کافی نیست؛ مدل view، storage، فیلتر، sync و migration باید پشتیبانی شوند. |
| Formula properties و Rollups | غایب از FieldType کد پایه | اطلاعیه‌های رسمی AppFlowy انتشار Formula/Rollup را می‌گویند، ولی enum و مسیرهای محلی همین checkout آن‌ها را ندارند. |
| Database buttons و automationهای trigger/condition/action | غایب از مسیرهای بررسی‌شده | ساخت action امن، اجرا در cloud، مجوزها، history و retry لازم است. |
| قالب‌های ردیف با مقدار پیش‌فرض property | اضافه‌شده به شاخهٔ شخصی | روی Grid/Board/Calendar و موبایل در دسترس است؛ برای فیلدهای متنی، عددی، تاریخ، انتخاب‌ها، چک‌باکس و URL. تنظیمات در `ViewPB.extra` نگهداری می‌شوند. |
| قالب بدنهٔ صفحه، بلوک‌های از پیش‌ساخته و قالب تکرارشونده | غایب از پیاده‌سازی شخصی فعلی | قالب جدید هنوز محتوای سند یا schedule تولید نمی‌کند؛ تاریخ قالب نیز فعلاً با انتخاب‌گر Gregorian تنظیم می‌شود. |
| Bulk edit، رنگ شرطی ردیف‌ها و قفل مستقل view | ناقص/نیازمند ممیزی | page lock موجود است، اما معادل قفل view که ویرایش داده را باز بگذارد در این ممیزی تأیید نشد. |
| تاریخچه و restore دیتابیس | قابلیت محصول رسمی با کد مفقود/نیازمند بررسی Cloud | release note رسمی AppFlowy، database history را server-backed توصیف می‌کند؛ قابلیت checkout و Cloud متصل باید جداگانه بررسی شود. |

## ۳. تقویم و زمان‌بندی

| قابلیت | وضعیت در شاخهٔ شخصی | جزئیات |
|---|---|---|
| Calendar view برای فیلدهای تاریخ دیتابیس و یادآورها | موجود در کد پایه | این مورد با برنامهٔ تقویم مستقل یکی نیست. |
| تاریخ شمسی، ارقام فارسی و RTL | موجود در تغییرهای محلی قبلی | باید در هر قابلیت تازه حفظ شود؛ فرم فعلی هنوز از انتخاب‌گر Gregorian Flutter استفاده می‌کند و نیازمند تکمیل شمسی است. |
| تقویم مستقل با چند حساب Google/Outlook، چند تقویم و همگام‌سازی دوطرفه | غایب/نیازمند اتصال خارجی | صفحهٔ Calendar دیتابیس جایگزین اتصال تقویم بیرونی نیست. |
| لینک رزرو جلسه، availability sharing و چند منطقهٔ زمانی | غایب از کد پایه | نیازمند OAuth، سرویس زمان‌بندی، مدیریت تعارض و timezone است. |
| Calendar event چندروزه، نمای هفتگی و drag/drop | قابلیت محصول رسمی با کد مفقود/نیازمند بررسی | release note رسمی AppFlowy این توسعه‌ها را اعلام می‌کند؛ وضعیت این checkout باید از کد و Cloud verify شود. |

## ۴. هوش مصنوعی و agentها

| قابلیت | وضعیت در شاخهٔ شخصی | جزئیات |
|---|---|---|
| AI chat و استفاده از مدل محلی یا ابری | موجود در کد پایه | تنظیم و providerهای موجود AppFlowy حفظ می‌شوند. |
| خلاصه‌سازی و ترجمهٔ AI در دیتابیس | موجود در کد پایه | این قابلیت‌ها به‌تنهایی Formula/Agent محسوب نمی‌شوند. |
| پرسش مستند از منابع متصل مثل Slack، Drive و Jira | ناقص | sourceهای داخلی AppFlowy وجود دارند؛ enterprise search چندسرویسی در این checkout تأیید نشد. |
| Custom agent با دستور، منابع و ابزارهای مجاز | غایب از کد پایه | نیازمند scope مجوز، اتصال امن و تاریخچهٔ اجرا است. |
| Agent trigger، زمان‌بندی، action روی سرویس‌ها و توقف/بازبینی اجرا | غایب از کد پایه | هیچ automation runner پایدار و قابل‌بازیابی در client پیدا نشد. |
| Meeting recording، transcription، participant detection و summary | غایب از کد پایه | قابلیت‌های Notion در این دسته باید با سیاست حریم خصوصی و ذخیره‌سازی صوت طراحی شوند. |

## ۵. سایت و انتشار عمومی

| قابلیت | وضعیت در شاخهٔ شخصی | جزئیات |
|---|---|---|
| انتشار صفحه و تنظیمات پایهٔ Sites/دامنه | موجود در کد پایه | جریان انتشار پایه وجود دارد. |
| سایت چندصفحه‌ای با navigation، theme و branding | ناقص/نیازمند ممیزی | ساخت چند صفحه از محتوای منتشرشده و تنظیمات کامل ظاهر باید به‌صورت runtime بررسی شوند. |
| SEO title/description/indexing، analytics و مدیریت دسترسی انتشار | ناقص/نیازمند ممیزی | وضعیت هر کنترل در backend و صفحهٔ public نیاز به بررسی جدا دارد. |
| Embed و preview سرویس‌های بیرونی | موجود/ناقص | پشتیبانی هر provider باید در فهرست جداگانه ثبت شود. |

## ۶. اتصال، API و وارد/خارج‌کردن داده

| قابلیت | وضعیت در شاخهٔ شخصی | جزئیات |
|---|---|---|
| Notion import و import دادهٔ CSV | موجود در کد پایه | ورودی Notion در workspace و واردسازی CSV در backend وجود دارند. |
| اتصال‌های آمادهٔ Google Drive، Gmail، Slack، GitHub، Jira و Salesforce | ناقص/غایب | وجود login OAuth به معنی وجود connector داده نیست. |
| API پایدار، webhooks، OAuth app directory و مدیریت secret | نیازمند ممیزی | باید client، Cloud API، مجوزها و مستندات توسعه‌دهنده با هم بررسی شوند. |
| Confluence، Word/Google Docs، Trello/Monday/Asana import و export کامل workspace | ناقص/نیازمند بررسی | مسیرهای importer و حفظ ساختار هر قالب متفاوت است. |
| Mobile share extension و home-screen widgets | نیازمند بررسی پلتفرم | صرف وجود اپ موبایل این قابلیت‌ها را ثابت نمی‌کند. |

## ۷. سازمانی و امنیت

| قابلیت | وضعیت در شاخهٔ شخصی | جزئیات |
|---|---|---|
| workspace، نقش‌ها، اشتراک‌گذاری، page lock و self-host | موجود/ناقص در کد پایه | سطح دقیق کنترل هر plan یا Cloud نسخه باید جدا مشخص شود. |
| page review / Verified | اضافه‌شده به شاخهٔ شخصی | هنوز چرخهٔ انقضا، audit trail و اعلان ندارد. |
| audit log، retention policy، legal hold، export restrictions و DLP | غایب/نیازمند بررسی Cloud | عمدتاً کنترل server/admin هستند، نه widget دسکتاپ. |
| SAML SSO، SCIM، MFA enforcement، IP/network restriction و customer-managed keys | غایب از کد client این checkout | پشتیبانی باید در identity، Cloud و deployment بررسی شود. |
| permissionهای ستونی، data residency و restricted members | نیازمند بررسی عمیق Cloud | بدون مدل server-side نمی‌شود با UI محلی جایگزین کرد. |

## ترتیب کار بر اساس وابستگی

1. تکمیل register با بررسی Cloud/server و تعیین تفاوت editionهای desktop، web، self-host و hosted.
2. طراحی و پیاده‌سازی API امن برای فرم عمومی/ناشناس؛ سپس صفحهٔ standalone فرم و پشتیبانی upload و notification.
3. انتخاب یک مسیر دیتابیس کامل: Formula/Rollup یا Timeline؛ تغییر باید storage و sync را هم پوشش دهد.
4. Backlinks با شاخص ارجاع ورودی در backend، نه اسکن تمام سندها هنگام بازکردن صفحه.
5. Site builder و automation runner.
6. Calendar connectors و agentهای چندمنبعی.
7. ممیزی باقی قابلیت‌های سازمانی، import/export و موبایل.

## منابع رسمی

- [فهرست ۳۲۶ قابلیت Notion](https://www.notion.com/product/all-features)
- [معرفی اصلی قابلیت‌های Notion](https://www.notion.com/product/features)
- [ساخت و اشتراک فرم در Notion](https://www.notion.com/help/forms)
- [یادداشت‌های انتشار AppFlowy](https://github.com/AppFlowy-IO/AppFlowy/releases)
- [اعلام رسمی Database Forms در AppFlowy](https://appflowy.com/blog/appflowy-updates-database-forms-external-sharing-response-insights-and-more)
