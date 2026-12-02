# دامنه و وضعیت نمای Map — P07

تاریخ: ۲ دسامبر ۲۰۲۶. مبنای این شاخه: `7f4d0d1c02e8ce43eead3ff6e67f41f211b27443`. شاخه اکنون تعاملات محلی Map را دارد، اما هنوز ادغام، build یا QA نشده است.

## قابلیت‌هایی که در این شاخه وصل شده‌اند

| بخش | رفتار فعلی | محدودیت |
|---|---|---|
| ساخت Map view | گزینهٔ Map در ساخت view دسکتاپ و موبایل؛ metadata افزایشی روی همان Grid view | وابسته به Flutter، قفل/مجوز و ذخیرهٔ metadata است؛ runtime تأیید نشده |
| Place field | فیلد Place هنگام بازکردن Map خودکار ساخته نمی‌شود؛ دکمهٔ صریح ساخت، انتخابگر Map by و ذخیرهٔ per-view وجود دارد | FieldType بومی Location نیست؛ FieldPB همچنان URL است؛ انتخابگر Map by گزینه‌های URL را نشان می‌دهد تا دادهٔ موجود صریحاً انتخاب شود |
| ذخیرهٔ Place در ردیف | ویرایش نام/نشانی و جفت مختصات؛ مختصات با بازهٔ جغرافیایی اعتبارسنجی می‌شوند؛ مقدار در URL cell همان ردیف ذخیره می‌شود | wire سازگار با نسخهٔ Collab فعلی است، اما کلاینت‌های قدیمی آن را URL می‌بینند؛ migration به CellPB نوع Location انجام نشده |
| سازگاری مقدار | مختصات/نشانی به URL استاندارد OpenStreetMap تبدیل می‌شوند؛ `map_place_codec.dart` مقدار را به `Location` می‌خواند؛ parserهای Google Maps، OSM و `geo:` نیز قابل‌خواندن‌اند | URLهای معمولی که مختصات پشتیبانی‌شده ندارند، marker نمی‌شوند؛ مقدار URL خامی که کاربر map-by می‌کند فقط با انتخاب صریح تفسیر می‌شود |
| نقشه و marker | FlutterMap با کاشی‌های `tile.openstreetmap.org`؛ pin فقط از مختصات صریح می‌آید؛ pan/zoom، zoom controls، fit اولیه و حداکثر ۱۰۰ ردیف. فهرست محلی نام/نشانی/مختصات را جست‌وجو می‌کند؛ انتخاب مکان مختصات‌دار نقشه را به آن می‌برد؛ ردیف جدید هم از Map ساخته می‌شود | نشانی تنها geocode نمی‌شود و pin نمی‌سازد؛ بیش از ۱۰۰ ردیف نمایش داده نمی‌شود؛ distance calculation وجود ندارد |
| موبایل/بارگیری | در عرض کم، Map و Places به دو پنل تمام‌ارتفاع قابل‌تعویض تبدیل می‌شوند؛ spinner، خطای قابل‌تلاش‌مجدد و هشدار بارگیری ناقص دارند | layout، کنتراست، مقیاس متن و screen reader هنوز QA نشده‌اند |
| بازکردن صفحه | انتخاب marker، عنوان ردیف را از primary RichText/URL می‌خواند و مسیر Row detail دسکتاپ/موبایل موجود را باز می‌کند | حالت‌های بازشدن اختصاصی Map (center/side/full page) و صفحهٔ جزئیات اختصاصی marker هنوز ندارند |
| OpenStreetMap | attribution پیوسته و قابل‌کلیک؛ در native User-Agent برنامه، cache tile با Cache-Control/Expires و ETag در session، fallback هفت‌روزه؛ web از cache مرورگر استفاده می‌کند | tileها شبکه می‌خواهند؛ آفلاین‌مپ، prefetch، cache تضمین‌شدهٔ هفت‌روزه زیر فشار eviction، و geocoder وجود ندارد؛ browser User-Agent قابل‌تنظیم نیست |
| fa/en، RTL و تم | رشته‌های نمای Map در en-US/fa؛ layout واکنش‌گرا با start/end؛ رنگ‌های semantic Material و radius/spacing از AppFlowy theme | QA تصویری، contrast/text scaling، صفحه‌کلید/screen reader و light/dark هنوز اجرا نشده‌اند |
| حریم خصوصی و دسترسی | هر نوشتن field/cell پیش از عمل با guard تازهٔ view و دسترسی/قفل بازبینی می‌شود؛ UI تصریح می‌کند tile request محدودهٔ نقشه را برای OSM آشکار می‌کند | درخواست کاشی‌ها به شبکهٔ OSM وابسته است؛ جست‌وجو فقط در داده‌های محلیِ بارگیری‌شده است و geocoding آدرس فعال نیست؛ مجوز و «مکان فعلی» افزوده نشده‌اند |

## سازگاری Collab و persistence

هشت crate AppFlowy-Collab هنوز روی `4dfccef` pin هستند؛ schema فعلی Location ندارد و شماره‌های احتمالی ۱۵/۱۶ در upstream برای Person/Rollup مصرف می‌شوند. تغییر FieldType یا wire تازه در این شاخه انجام نشده است. راه‌حل اولیهٔ app-level، URL field و URL cell موجود را حفظ می‌کند: URL شامل `mlat`/`mlon` و query نام/نشانی است و کلاینت قدیمی آن را به‌عنوان URL می‌خواند. metadata انتخاب property فقط در `ViewPB.extra` همان Map view ذخیره می‌شود و به سلول ردیف دست نمی‌زند.

این روش با فیلد بومی Notion Place برابر نیست: نوع فیلد در سایر نماها URL باقی می‌ماند، metadata مشترک نوع property در backend وجود ندارد، و Map view تازه ممکن است برای خودش Place field بسازد. قرارداد کامل wire، version gate، mixed-client downgrade و migration به FieldType/CellData بومی همچنان نیازمند همکاری Collab است؛ جزئیات در [قرارداد Location](p07-location-field-contract.fa.md) است.

## قابلیت‌های عمداً خارج از این نمونه

- جست‌وجو/geocoding نام و نشانی: OSM Nominatim عمومی سقف حداکثر یک درخواست در ثانیه، User-Agent/Referer شناسایی‌پذیر و محدودیت حریم خصوصی دارد؛ درخواست‌های خودکار/autocomplete ممنوع‌اند و نباید دادهٔ حساس ارسال شود. برای اپ کلاینتی چندکاربره، این شاخه provider قابل‌تعویض/proxy سمت سرور و کنترل نرخ سراسری ندارد. بنابراین آدرس فقط ذخیره و در فهرست نشان داده می‌شود و کاربر مختصات را صریحاً وارد می‌کند.
- مکان جاری: dependency و مجوز GPS موجود نیست؛ دسترسی مکانی اضافه نشده است.
- filter/sort متنی نام/نشانی مخصوص Map، visibility property، group/subgroup و page-open mode اختصاصی.
- cluster، مسیر‌یابی، فاصله‌یابی، چند basemap یا دانلود offline.

## گام‌های لازم پیش از parity/ادغام

1. Flutter 3.27.4 موجود است و `dart format` روی فایل‌های Map اجرا شد؛ `flutter pub get` برای `latlong2` با خطای مجوز در `pub.dev` متوقف شد. پس از رفع دسترسی package registry، lockfile را تولید کنید و analyze/build را اجرا کنید. تست‌ها طبق درخواست اجرا نشده‌اند.
2. QA دستی دسکتاپ و موبایل در Light/Dark، fa/RTL و en/LTR؛ pin تکراری، field حذف‌شده، ACL/قفل/اشتراک read-only، ردیف خالی، ۱۰۰/۱۰۱ ردیف، network failure، tile cache و بازکردن صفحه.
3. قرارداد Collab برای Location field/cell و version capability و migration؛ تا آن زمان این wire-compat path را موقت نگه دارید.
4. اگر geocoding یا GPS مطلوب است، تصمیم جداگانهٔ provider/proxy/consent و مجوز پلتفرم؛ آدرس یا دادهٔ شخصی را بی‌اطلاع کاربر ارسال نکنید.
5. به‌روزرسانی CSV ۳۲۶تایی پس از QA؛ ردیف ۱۷۴ در وضعیت «ناتمام یا فقط بخشی» باقی بماند.

## منابع

- [راهنمای رسمی Notion Maps](https://www.notion.com/en-gb/help/maps)
- [راهنمای رسمی Notion views, filters, sorts & groups](https://www.notion.com/en-gb/help/views-filters-and-sorts)
- [سیاست فعلی Nominatim](https://operations.osmfoundation.org/policies/nominatim/)
- [سیاست کاشی OSM](https://operations.osmfoundation.org/policies/tiles/)
